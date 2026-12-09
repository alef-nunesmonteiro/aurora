import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as routineRepo from "@kan/db/repository/routine.repo";
import * as weekRepo from "@kan/db/repository/week.repo";
import * as permissions from "@kan/server/utils/permissions";

import * as realtime from "../../../common/realtime.js";
import { RoutineService } from "../routine.service.js";

type Board = NonNullable<Awaited<ReturnType<typeof weekRepo.getBoardWeek>>>;
type Routine = Awaited<ReturnType<typeof routineRepo.listForBoard>>[number];

const board = {
  id: 2,
  publicId: "board_123456",
  workspaceId: 1,
  createdBy: "user_1",
  type: "regular",
  visibility: "private",
  weekMode: true,
  timezone: "America/Manaus",
  titlePattern: null,
  titlePatternHint: null,
  lists: [],
} as unknown as Board;

const routine = (overrides: Partial<Routine> = {}): Routine => ({
  id: 7,
  publicId: "routine_0001",
  boardId: 2,
  name: "Alongar",
  project: null,
  weekdays: [0, 1, 2, 3, 4],
  time: null,
  note: null,
  index: 0,
  createdBy: "user_1",
  createdAt: new Date("2026-11-01T12:00:00Z"),
  deletedAt: null,
  checks: [],
  ...overrides,
});

const listInput = { boardPublicId: "board_123456", userId: "user_1" };
let service: RoutineService;

beforeEach(() => {
  vi.restoreAllMocks();
  // Thursday 26/11/2026, 11:00 in Manaus.
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-26T15:00:00Z"));
  vi.spyOn(permissions, "assertPermission").mockResolvedValue(undefined);
  vi.spyOn(permissions, "assertBoardAccess").mockResolvedValue(undefined);
  vi.spyOn(weekRepo, "getBoardWeek").mockResolvedValue(board);
  service = new RoutineService();
});

afterEach(() => {
  vi.useRealTimers();
});

const listOne = async (r: Routine) => {
  vi.spyOn(routineRepo, "listForBoard").mockResolvedValue([r]);
  const result = await service.list(listInput);
  const [first] = result.routines;
  if (!first) throw new Error("no routine returned");
  return first;
};

describe("RoutineService stats", () => {
  it("counts from the day the routine was created", async () => {
    // Created on Tuesday 24/11, done Tuesday and Wednesday.
    const stats = await listOne(
      routine({
        createdAt: new Date("2026-11-24T13:00:00Z"),
        checks: ["2026-11-24", "2026-11-25"],
      }),
    );
    expect(stats.startsOn).toBe("2026-11-24");
    expect(stats.rate).toBe(1);
    expect(stats.streak).toBe(2);
    expect(stats.isDueToday).toBe(true);
  });

  it("does not count the weeks before a routine created today", async () => {
    const stats = await listOne(
      routine({ createdAt: new Date("2026-11-26T14:00:00Z"), checks: [] }),
    );
    expect(stats.startsOn).toBe("2026-11-26");
    expect(stats.rate).toBe(0);
    expect(stats.streak).toBe(0);
  });

  it("keeps the history of a routine adopted from repeating cards", async () => {
    // Created today, with checks carried over from Monday 16/11 and Tuesday 17/11.
    const stats = await listOne(
      routine({
        createdAt: new Date("2026-11-26T14:00:00Z"),
        checks: ["2026-11-16", "2026-11-17"],
      }),
    );
    expect(stats.startsOn).toBe("2026-11-16");
    // Weekdays from 16/11 to 25/11 are 8; 2 were done.
    expect(stats.rate).toBe(0.25);
  });

  it("does not break the streak on rest days", async () => {
    // Monday, Wednesday and Friday; today (Thursday) is a rest day.
    const stats = await listOne(
      routine({
        weekdays: [0, 2, 4],
        checks: ["2026-11-23", "2026-11-25"],
      }),
    );
    expect(stats.streak).toBe(2);
    expect(stats.isDueToday).toBe(false);
  });

  it("uses the board's time zone for the creation day", async () => {
    // 02:00 UTC on the 25th is still the 24th in Manaus.
    const stats = await listOne(
      routine({ createdAt: new Date("2026-11-25T02:00:00Z"), checks: [] }),
    );
    expect(stats.startsOn).toBe("2026-11-24");
  });
});

const listAll = async (rs: Routine[]) => {
  vi.spyOn(routineRepo, "listForBoard").mockResolvedValue(rs);
  return service.list(listInput);
};

describe("RoutineService day history", () => {
  it("lays out twelve weeks, Monday to Sunday, with nothing due ahead", async () => {
    const { days } = await listAll([
      routine({ checks: ["2026-11-23", "2026-11-24", "2026-11-25"] }),
    ]);
    expect(days).toHaveLength(84);
    expect(days[0]?.date).toBe("2026-09-07");
    expect(days.at(-1)?.date).toBe("2026-11-29");
    const day = (date: string) => days.find((d) => d.date === date);
    expect(day("2026-11-25")).toEqual({ date: "2026-11-25", due: 1, done: 1 });
    expect(day("2026-11-20")).toEqual({ date: "2026-11-20", due: 1, done: 0 });
    // A Sunday, a day before the routine existed, and tomorrow.
    expect(day("2026-11-22")?.due).toBe(0);
    expect(day("2026-10-30")?.due).toBe(0);
    expect(day("2026-11-27")?.due).toBe(0);
  });

  it("counts days with the whole routine done, skipping days with none due", async () => {
    const { dayStreak } = await listAll([
      routine({ checks: ["2026-11-23", "2026-11-24", "2026-11-25"] }),
      routine({
        id: 8,
        publicId: "routine_0002",
        weekdays: [0, 2],
        checks: ["2026-11-23", "2026-11-25"],
      }),
    ]);
    // Today isn't done yet, which doesn't break it; last Friday did.
    expect(dayStreak).toEqual({ count: 3, best: 3 });
  });

  it("keeps the best run when the current one is shorter", async () => {
    const { dayStreak } = await listAll([
      routine({
        checks: [
          "2026-11-16",
          "2026-11-17",
          "2026-11-18",
          "2026-11-19",
          "2026-11-20",
          "2026-11-23",
          "2026-11-25",
        ],
      }),
    ]);
    // The weekend doesn't break the run that ends on Monday the 23rd.
    expect(dayStreak).toEqual({ count: 1, best: 6 });
  });
});

describe("RoutineService neglected routines", () => {
  it("flags a routine missed on most of its last twelve days", async () => {
    const stats = await listOne(
      routine({ checks: ["2026-11-11", "2026-11-18", "2026-11-25"] }),
    );
    expect(stats.occurrences).toBe(12);
    expect(stats.missed).toBe(9);
    expect(stats.isNeglected).toBe(true);
    // Only Wednesdays get done.
    expect(stats.suggestedWeekdays).toEqual([2]);
  });

  it("waits for a few days before asking", async () => {
    const stats = await listOne(
      routine({ createdAt: new Date("2026-11-23T12:00:00Z"), checks: [] }),
    );
    expect(stats.occurrences).toBe(3);
    expect(stats.isNeglected).toBe(false);
  });

  it("suggests no weekdays when it fits the ones it has", async () => {
    const stats = await listOne(
      routine({
        weekdays: [0, 2],
        checks: ["2026-11-16", "2026-11-18", "2026-11-23", "2026-11-25"],
      }),
    );
    expect(stats.isNeglected).toBe(false);
    expect(stats.suggestedWeekdays).toBeNull();
  });
});

describe("RoutineService realtime", () => {
  it("tells the board's viewers when a routine is checked", async () => {
    vi.spyOn(routineRepo, "getByPublicId").mockResolvedValue(routine());
    vi.spyOn(routineRepo, "setCheck").mockResolvedValue(undefined);
    const publish = vi.spyOn(realtime, "publishBoardChange");

    await service.check({
      boardPublicId: "board_123456",
      routinePublicId: "routine_0001",
      date: "2026-11-26",
      done: true,
      userId: "user_1",
    });

    expect(publish).toHaveBeenCalledWith(2);
  });

  it("does not publish when a future day is rejected", async () => {
    vi.spyOn(routineRepo, "getByPublicId").mockResolvedValue(routine());
    const publish = vi.spyOn(realtime, "publishBoardChange");

    await expect(
      service.check({
        boardPublicId: "board_123456",
        routinePublicId: "routine_0001",
        date: "2026-11-27",
        done: true,
        userId: "user_1",
      }),
    ).rejects.toThrow("A future day can't be checked off");
    expect(publish).not.toHaveBeenCalled();
  });
});
