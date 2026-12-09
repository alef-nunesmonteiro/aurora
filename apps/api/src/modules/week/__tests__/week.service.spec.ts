import { beforeEach, describe, expect, it, vi } from "vitest";

import * as plannerRepo from "@kan/db/repository/planner.repo";
import * as weekRepo from "@kan/db/repository/week.repo";
import * as permissions from "@kan/server/utils/permissions";

import { countClosedStreak, WeekService } from "../week.service.js";

type Board = NonNullable<Awaited<ReturnType<typeof weekRepo.getBoardWeek>>>;

const makeBoard = (overrides: Partial<Board> = {}): Board => ({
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
  lists: [
    {
      id: 10,
      publicId: "list_inbox01",
      name: "Entrada",
      index: 0,
      kind: "inbox",
      date: null,
    },
    {
      id: 11,
      publicId: "list_monday1",
      name: "Seg",
      index: 1,
      kind: "normal",
      date: null,
    },
    {
      id: 12,
      publicId: "list_tuesday",
      name: "Ter 01/12",
      index: 2,
      kind: "day",
      date: "2026-12-01",
    },
  ],
  ...overrides,
});

let service: WeekService;

beforeEach(() => {
  vi.restoreAllMocks();
  for (const fn of [
    "assertPermission",
    "assertBoardAccess",
    "assertCanEdit",
  ] as const)
    vi.spyOn(permissions, fn).mockResolvedValue(undefined);
  vi.spyOn(weekRepo, "getBoardWeek").mockResolvedValue(makeBoard());
  vi.spyOn(weekRepo, "configureWeek").mockResolvedValue(undefined);
  vi.useFakeTimers({ toFake: ["Date"] });
  // Wednesday Dec 2nd 2026, 11:00 in Manaus.
  vi.setSystemTime(new Date("2026-12-02T15:00:00Z"));
  service = new WeekService();
});

const configure = (lists: Parameters<WeekService["configure"]>[0]["lists"]) =>
  service.configure({ boardPublicId: "board_123456", lists, userId: "user_1" });

describe("WeekService.configure", () => {
  it("dates and renames a day list for the planned week", async () => {
    await configure([
      { listPublicId: "list_monday1", kind: "day", weekday: 1 },
    ]);

    expect(weekRepo.configureWeek).toHaveBeenCalledWith(expect.anything(), {
      boardId: 2,
      weekMode: undefined,
      timezone: undefined,
      lists: [{ id: 11, kind: "day", date: "2026-11-30", name: "Seg 30/11" }],
    });
  });

  it("rejects a second inbox list", async () => {
    await expect(
      configure([{ listPublicId: "list_monday1", kind: "inbox" }]),
    ).rejects.toMatchObject({ status: 400 });
    expect(weekRepo.configureWeek).not.toHaveBeenCalled();
  });

  it("rejects two day lists on the same weekday", async () => {
    await expect(
      configure([{ listPublicId: "list_monday1", kind: "day", weekday: 2 }]),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("rejects lists from another board", async () => {
    await expect(
      configure([{ listPublicId: "list_other12", kind: "backlog" }]),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("returns the week with weekdays and today in the board time zone", async () => {
    const week = await service.get({
      boardPublicId: "board_123456",
      userId: "user_1",
    });

    expect(week).toMatchObject({
      today: "2026-12-02",
      weekStart: "2026-11-30",
    });
    expect(week.lists[2]).toMatchObject({ kind: "day", weekday: 2 });
  });
});

describe("WeekService.rollover", () => {
  it("refuses boards without week mode", async () => {
    vi.spyOn(weekRepo, "getBoardWeek").mockResolvedValue(
      makeBoard({ weekMode: false }),
    );

    await expect(
      service.rollover({ boardPublicId: "board_123456", userId: "user_1" }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("explains which list is missing", async () => {
    vi.spyOn(weekRepo, "rollover").mockRejectedValue(
      new weekRepo.RolloverConfigError(["done"]),
    );

    await expect(
      service.rollover({ boardPublicId: "board_123456", userId: "user_1" }),
    ).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining("a done list") as unknown,
    });
  });

  it("rolls over to the planned week", async () => {
    vi.spyOn(weekRepo, "rollover").mockResolvedValue({
      rolledOver: true,
      movedToDone: 1,
      movedToInbox: 2,
      keptOngoing: 0,
    });

    const result = await service.rollover({
      boardPublicId: "board_123456",
      userId: "user_1",
    });

    expect(weekRepo.rollover).toHaveBeenCalledWith(expect.anything(), {
      boardId: 2,
      weekStart: "2026-11-30",
      userId: "user_1",
    });
    expect(result).toEqual({
      rolledOver: true,
      movedToDone: 1,
      movedToInbox: 2,
      keptOngoing: 0,
      weekStart: "2026-11-30",
    });
  });
});

type Candidate = Awaited<
  ReturnType<typeof weekRepo.getLeftBehindCandidates>
>[number];

let nextId = 100;
const candidate = (overrides: Partial<Candidate> = {}): Candidate => ({
  id: nextId++,
  publicId: `card_${nextId}`,
  title: "[Pessoal] Treino",
  status: "pending",
  postponedCount: 0,
  startAt: null,
  endAt: null,
  dueDate: null,
  listPublicId: "list_tuesday",
  listName: "Ter 01/12",
  listKind: "day",
  listDate: "2026-12-01",
  ...overrides,
});

describe("WeekService.leftBehind", () => {
  it("lists what was planned for a past day, oldest first, by its slot's day", async () => {
    vi.spyOn(weekRepo, "getLeftBehindCandidates").mockResolvedValue([
      // In Monday's list but moved to Thursday: not left behind.
      candidate({
        title: "moved ahead",
        startAt: new Date("2026-12-03T13:00:00Z"),
        listDate: "2026-11-30",
      }),
      // No slot, in Tuesday's list.
      candidate({ title: "tuesday" }),
      // Slot on Nov 16th, 20:30 in Manaus (00:30 UTC on the 17th).
      candidate({
        id: 7,
        title: "old slot",
        startAt: new Date("2026-11-17T00:30:00Z"),
        endAt: new Date("2026-11-17T01:30:00Z"),
        listKind: "normal",
        listDate: null,
      }),
    ]);

    const result = await service.leftBehind({
      boardPublicId: "board_123456",
      userId: "user_1",
    });

    expect(weekRepo.getLeftBehindCandidates).toHaveBeenCalledWith(
      expect.anything(),
      {
        boardId: 2,
        today: "2026-12-02",
        before: new Date("2026-12-02T04:00:00Z"),
      },
    );
    expect(result.today).toBe("2026-12-02");
    expect(result.parkAfterDays).toBe(14);
    expect(result.cards.map((card) => card.title)).toEqual([
      "old slot",
      "tuesday",
    ]);
    expect(result.cards[0]).toMatchObject({
      plannedDay: "2026-11-16",
      daysAgo: 16,
      startAt: "2026-11-17T00:30:00.000Z",
      endAt: "2026-11-17T01:30:00.000Z",
    });
    expect(result.cards[0]).not.toHaveProperty("id");
    expect(result.cards[1]).toMatchObject({
      plannedDay: "2026-12-01",
      daysAgo: 1,
    });
  });

  it("leaves out cards in a normal list without a slot", async () => {
    vi.spyOn(weekRepo, "getLeftBehindCandidates").mockResolvedValue([
      candidate({ listKind: "normal", listDate: null }),
    ]);

    const result = await service.leftBehind({
      boardPublicId: "board_123456",
      userId: "user_1",
    });

    expect(result.cards).toEqual([]);
  });
});

describe("WeekService.parkStaleLeftBehind", () => {
  beforeEach(() => {
    vi.spyOn(weekRepo, "getBoardsWithBacklog").mockResolvedValue([
      {
        id: 2,
        publicId: "board_123456",
        timezone: "America/Manaus",
        backlogListId: 50,
      },
    ]);
    vi.spyOn(weekRepo, "parkInBacklog").mockResolvedValue(0);
  });

  it("moves only cards left behind for more than 14 days", async () => {
    vi.spyOn(weekRepo, "getLeftBehindCandidates").mockResolvedValue([
      // 15 days ago.
      candidate({ id: 1, listDate: "2026-11-17" }),
      // Exactly 14 days ago: still waits for a decision.
      candidate({ id: 2, listDate: "2026-11-18" }),
      candidate({ id: 3, listDate: "2026-12-01" }),
    ]);

    await service.parkStaleLeftBehind();

    expect(weekRepo.parkInBacklog).toHaveBeenCalledWith(expect.anything(), {
      cardIds: [1],
      backlogListId: 50,
      userId: null,
    });
  });

  it("keeps going when one board fails", async () => {
    vi.spyOn(weekRepo, "getBoardsWithBacklog").mockResolvedValue([
      {
        id: 2,
        publicId: "board_aaaaaa",
        timezone: "America/Manaus",
        backlogListId: 50,
      },
      {
        id: 3,
        publicId: "board_bbbbbb",
        timezone: "America/Manaus",
        backlogListId: 60,
      },
    ]);
    vi.spyOn(weekRepo, "getLeftBehindCandidates")
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce([candidate({ id: 9, listDate: "2026-11-01" })]);

    await service.parkStaleLeftBehind();

    expect(weekRepo.parkInBacklog).toHaveBeenCalledTimes(1);
    expect(weekRepo.parkInBacklog).toHaveBeenCalledWith(expect.anything(), {
      cardIds: [9],
      backlogListId: 60,
      userId: null,
    });
  });
});

describe("WeekService.day", () => {
  it("reads today in the board time zone when no date is given", async () => {
    vi.spyOn(weekRepo, "getBoardDay").mockResolvedValue(undefined);

    const result = await service.day({
      boardPublicId: "board_123456",
      userId: "user_1",
    });

    expect(weekRepo.getBoardDay).toHaveBeenCalledWith(expect.anything(), {
      boardId: 2,
      userId: "user_1",
      date: "2026-12-02",
    });
    expect(result).toEqual({
      date: "2026-12-02",
      plannedAt: null,
      closedAt: null,
      note: null,
    });
  });

  it("marks a day planned", async () => {
    vi.spyOn(weekRepo, "markDayPlanned").mockResolvedValue({
      date: "2026-12-02",
      plannedAt: new Date("2026-12-02T12:10:00Z"),
      closedAt: null,
      note: null,
    });

    const result = await service.planDay({
      boardPublicId: "board_123456",
      userId: "user_1",
    });

    expect(result).toEqual({
      date: "2026-12-02",
      plannedAt: "2026-12-02T12:10:00.000Z",
      closedAt: null,
      note: null,
    });
  });
});

describe("WeekService.closeDay", () => {
  type DayCard = Awaited<ReturnType<typeof plannerRepo.getDayCards>>[number];
  const dayCard = (overrides: Partial<DayCard> = {}) =>
    ({
      publicId: "card_aaaaaa",
      title: "[Pessoal] Treino",
      status: "done",
      isOngoing: false,
      ...overrides,
    }) as DayCard;

  beforeEach(() => {
    vi.spyOn(weekRepo, "markDayClosed").mockResolvedValue({
      date: "2026-12-02",
      plannedAt: null,
      closedAt: new Date("2026-12-02T22:00:00Z"),
      note: "Rendeu",
    });
  });

  it("refuses while a card planned for the day is still open", async () => {
    vi.spyOn(plannerRepo, "getDayCards").mockResolvedValue([
      dayCard(),
      dayCard({ title: "[Falcon] Endpoint", status: "pending" }),
    ]);

    await expect(
      service.closeDay({ boardPublicId: "board_123456", userId: "user_1" }),
    ).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining("[Falcon] Endpoint") as unknown,
    });
    expect(weekRepo.markDayClosed).not.toHaveBeenCalled();
  });

  it("closes when everything is done or ongoing, keeping the note", async () => {
    vi.spyOn(plannerRepo, "getDayCards").mockResolvedValue([
      dayCard(),
      dayCard({ status: "doing", isOngoing: true }),
    ]);

    const result = await service.closeDay({
      boardPublicId: "board_123456",
      note: "  Rendeu  ",
      userId: "user_1",
    });

    expect(plannerRepo.getDayCards).toHaveBeenCalledWith(expect.anything(), {
      boardId: 2,
      start: new Date("2026-12-02T04:00:00Z"),
      end: new Date("2026-12-03T04:00:00Z"),
      dayListId: undefined,
    });
    expect(weekRepo.markDayClosed).toHaveBeenCalledWith(expect.anything(), {
      boardId: 2,
      userId: "user_1",
      date: "2026-12-02",
      note: "Rendeu",
    });
    expect(result).toMatchObject({ note: "Rendeu" });
  });
});

describe("countClosedStreak", () => {
  const day = (date: string, counts: boolean, closed = false) => ({
    date,
    counts,
    closed,
  });

  it("skips days with nothing planned and keeps going over one miss", () => {
    expect(
      countClosedStreak(
        [
          day("2026-11-27", true, true),
          day("2026-11-28", false),
          day("2026-11-29", false),
          day("2026-11-30", true, true),
          day("2026-12-01", true),
          day("2026-12-02", true, true),
        ],
        "2026-12-03",
      ),
    ).toMatchObject({ current: 3, best: 3 });
  });

  it("ends a run after two misses in a row", () => {
    expect(
      countClosedStreak(
        [
          day("2026-11-28", true, true),
          day("2026-11-29", true, true),
          day("2026-11-30", true),
          day("2026-12-01", true),
          day("2026-12-02", true, true),
        ],
        "2026-12-03",
      ),
    ).toMatchObject({ current: 1, best: 2 });
  });

  it("is zero after two misses at the end", () => {
    expect(
      countClosedStreak(
        [
          day("2026-11-30", true, true),
          day("2026-12-01", true),
          day("2026-12-02", true),
        ],
        "2026-12-03",
      ),
    ).toMatchObject({ current: 0, best: 1 });
  });

  it("doesn't count today against it while it's open", () => {
    expect(
      countClosedStreak(
        [
          day("2026-12-01", true),
          day("2026-12-02", true, true),
          day("2026-12-03", true),
        ],
        "2026-12-03",
      ),
    ).toEqual({ current: 1, best: 1, todayCounts: true, todayClosed: false });
  });

  it("counts today once it's closed", () => {
    expect(
      countClosedStreak(
        [day("2026-12-02", true, true), day("2026-12-03", true, true)],
        "2026-12-03",
      ),
    ).toMatchObject({ current: 2, todayClosed: true });
  });
});

describe("WeekService.dayStreak", () => {
  it("marks the days with a slot or a plan as counting", async () => {
    vi.spyOn(weekRepo, "getBoardDaysInRange").mockResolvedValue([
      {
        date: "2026-12-01",
        plannedAt: new Date("2026-12-01T12:00:00Z"),
        closedAt: new Date("2026-12-01T23:00:00Z"),
      },
    ]);
    vi.spyOn(weekRepo, "getFirstUsedBoardDay").mockResolvedValue("2026-12-01");
    // Tuesday 22:30 in Manaus is Wednesday 02:30 UTC: still Tuesday.
    vi.spyOn(weekRepo, "getSlotStartsInRange").mockResolvedValue([
      new Date("2026-12-02T02:30:00Z"),
      new Date("2026-12-02T14:00:00Z"),
    ]);

    const result = await service.dayStreak({
      boardPublicId: "board_123456",
      weeks: 1,
      userId: "user_1",
    });

    expect(result.days).toEqual([
      { date: "2026-11-30", counts: false, closed: false },
      { date: "2026-12-01", counts: true, closed: true },
      { date: "2026-12-02", counts: true, closed: false },
    ]);
    expect(result).toMatchObject({ current: 1, todayCounts: true });
  });

  it("doesn't count days before the first one planned or closed", async () => {
    vi.spyOn(weekRepo, "getBoardDaysInRange").mockResolvedValue([]);
    vi.spyOn(weekRepo, "getFirstUsedBoardDay").mockResolvedValue(null);
    // A slot on Monday and one today (Wednesday), nothing planned or closed.
    vi.spyOn(weekRepo, "getSlotStartsInRange").mockResolvedValue([
      new Date("2026-11-30T14:00:00Z"),
      new Date("2026-12-02T14:00:00Z"),
    ]);

    const result = await service.dayStreak({
      boardPublicId: "board_123456",
      weeks: 1,
      userId: "user_1",
    });

    expect(result.days).toEqual([
      { date: "2026-11-30", counts: false, closed: false },
      { date: "2026-12-01", counts: false, closed: false },
      { date: "2026-12-02", counts: true, closed: false },
    ]);
    expect(result).toMatchObject({ current: 0, best: 0 });
  });
});
