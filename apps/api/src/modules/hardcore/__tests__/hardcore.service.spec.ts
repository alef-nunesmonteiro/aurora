import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { HardcoreSessionRow } from "@kan/db/repository/hardcore.repo";
import * as hardcoreRepo from "@kan/db/repository/hardcore.repo";
import * as plannerRepo from "@kan/db/repository/planner.repo";
import * as weekRepo from "@kan/db/repository/week.repo";
import * as permissions from "@kan/server/utils/permissions";

import * as realtime from "../../../common/realtime.js";
import { HardcoreService, weekReport } from "../hardcore.service.js";

type Board = NonNullable<Awaited<ReturnType<typeof weekRepo.getBoardWeek>>>;
type Day = Awaited<ReturnType<typeof weekRepo.getBoardDay>>;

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

const session = (
  overrides: Partial<HardcoreSessionRow> = {},
): HardcoreSessionRow => ({
  id: 5,
  publicId: "session_0001",
  boardId: 2,
  userId: "user_1",
  date: "2026-12-08",
  trigger: "behind",
  startedAt: new Date("2026-12-08T18:20:00Z"),
  snoozedAt: null,
  releasedAt: null,
  releasedByCardId: null,
  reasons: [],
  ...overrides,
});

const reason = (
  publicId: string,
  value: HardcoreSessionRow["reasons"][number]["reason"],
  note: string | null = null,
  checklists = 0,
) => ({
  reason: value,
  note,
  createdAt: new Date("2026-12-08T18:25:00Z"),
  card: {
    publicId,
    title: `[Falcon] ${publicId}`,
    checklists: Array.from({ length: checklists }, (_, id) => ({ id })),
  },
});

const ids = {
  boardPublicId: "board_123456",
  sessionPublicId: "session_0001",
  userId: "user_1",
};
let service: HardcoreService;

beforeEach(() => {
  vi.restoreAllMocks();
  // Tuesday 08/12/2026, 14:20 in Manaus.
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-08T18:20:00Z"));
  vi.spyOn(permissions, "assertPermission").mockResolvedValue(undefined);
  vi.spyOn(permissions, "assertBoardAccess").mockResolvedValue(undefined);
  vi.spyOn(weekRepo, "getBoardWeek").mockResolvedValue(board);
  vi.spyOn(weekRepo, "getBoardDay").mockResolvedValue(undefined as Day);
  vi.spyOn(realtime, "publishBoardChange").mockImplementation(() => undefined);
  service = new HardcoreService();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("HardcoreService.start", () => {
  it("doesn't lock for yesterday when yesterday was closed", async () => {
    vi.spyOn(weekRepo, "getBoardDay").mockResolvedValue({
      date: "2026-12-07",
      plannedAt: null,
      closedAt: new Date("2026-12-07T22:00:00Z"),
      note: null,
    });
    const start = vi.spyOn(hardcoreRepo, "start");
    await expect(
      service.start({ ...ids, trigger: "yesterday" }),
    ).rejects.toThrow("Yesterday was closed");
    expect(start).not.toHaveBeenCalled();
    expect(weekRepo.getBoardDay).toHaveBeenCalledWith(expect.anything(), {
      boardId: 2,
      userId: "user_1",
      date: "2026-12-07",
    });
  });

  it("locks for today's date in the board's time zone", async () => {
    const start = vi.spyOn(hardcoreRepo, "start").mockResolvedValue(session());
    vi.spyOn(hardcoreRepo, "listSessions").mockResolvedValue([session()]);
    const result = await service.start({ ...ids, trigger: "behind" });
    expect(start).toHaveBeenCalledWith(expect.anything(), {
      boardId: 2,
      userId: "user_1",
      date: "2026-12-08",
      trigger: "behind",
    });
    expect(result.locked).toBe(true);
  });
});

describe("HardcoreService.snooze", () => {
  it("snoozes once a day", async () => {
    vi.spyOn(hardcoreRepo, "getByPublicId").mockResolvedValue(
      session({ trigger: "evening" }),
    );
    vi.spyOn(hardcoreRepo, "listSessions").mockResolvedValue([
      session({ trigger: "behind", snoozedAt: new Date() }),
    ]);
    const snooze = vi.spyOn(hardcoreRepo, "snooze");
    await expect(service.snooze(ids)).rejects.toThrow("already snoozed");
    expect(snooze).not.toHaveBeenCalled();
  });

  it("comes back locked 30 minutes later", async () => {
    const snoozed = session({ snoozedAt: new Date() });
    vi.spyOn(hardcoreRepo, "getByPublicId").mockResolvedValue(session());
    vi.spyOn(hardcoreRepo, "listSessions")
      .mockResolvedValueOnce([session()])
      .mockResolvedValue([snoozed]);
    vi.spyOn(hardcoreRepo, "snooze").mockResolvedValue(snoozed);
    const result = await service.snooze(ids);
    expect(result.locked).toBe(false);
    expect(result.snoozeEndsAt).toBe("2026-12-08T18:50:00.000Z");

    vi.setSystemTime(new Date("2026-12-08T18:50:00Z"));
    const day = await service.day(ids);
    expect(day.locked?.publicId).toBe("session_0001");
  });
});

describe("HardcoreService.release", () => {
  beforeEach(() => {
    vi.spyOn(hardcoreRepo, "getByPublicId").mockResolvedValue(session());
  });

  it("only a done card releases the app", async () => {
    vi.spyOn(hardcoreRepo, "getCard").mockResolvedValue({
      id: 9,
      publicId: "card_0000001",
      title: "[Falcon] Endpoint",
      status: "doing",
      boardId: 2,
    });
    const release = vi.spyOn(hardcoreRepo, "release");
    await expect(
      service.release({ ...ids, cardPublicId: "card_0000001" }),
    ).rejects.toThrow("Deliver the card first");
    expect(release).not.toHaveBeenCalled();
  });

  it("refuses a card from another board", async () => {
    vi.spyOn(hardcoreRepo, "getCard").mockResolvedValue({
      id: 9,
      publicId: "card_0000001",
      title: "Outro",
      status: "done",
      boardId: 99,
    });
    await expect(
      service.release({ ...ids, cardPublicId: "card_0000001" }),
    ).rejects.toThrow("not found");
  });

  it("releases with no card only when nothing is open for today", async () => {
    const day = vi.spyOn(plannerRepo, "getDayCards");
    day.mockResolvedValue([{ status: "pending" }] as unknown as Awaited<
      ReturnType<typeof plannerRepo.getDayCards>
    >);
    const release = vi.spyOn(hardcoreRepo, "release");
    await expect(service.release({ ...ids })).rejects.toThrow("still open");
    expect(release).not.toHaveBeenCalled();

    day.mockResolvedValue([{ status: "done" }] as unknown as Awaited<
      ReturnType<typeof plannerRepo.getDayCards>
    >);
    const released = session({ releasedAt: new Date() });
    release.mockResolvedValue(released);
    vi.spyOn(hardcoreRepo, "listSessions").mockResolvedValue([released]);
    await service.release({ ...ids });
    expect(release).toHaveBeenCalledWith(expect.anything(), {
      sessionId: 5,
      cardId: null,
    });
  });

  it("releases with a delivered card", async () => {
    const released = session({ releasedAt: new Date(), releasedByCardId: 9 });
    vi.spyOn(hardcoreRepo, "getCard").mockResolvedValue({
      id: 9,
      publicId: "card_0000001",
      title: "[Falcon] Endpoint",
      status: "done",
      boardId: 2,
    });
    vi.spyOn(hardcoreRepo, "release").mockResolvedValue(released);
    vi.spyOn(hardcoreRepo, "listSessions").mockResolvedValue([released]);
    const result = await service.release({
      ...ids,
      cardPublicId: "card_0000001",
    });
    expect(hardcoreRepo.release).toHaveBeenCalledWith(expect.anything(), {
      sessionId: 5,
      cardId: 9,
    });
    expect(result.locked).toBe(false);
  });
});

describe("HardcoreService.day", () => {
  it("can't be used on another person's session", async () => {
    vi.spyOn(hardcoreRepo, "getByPublicId").mockResolvedValue(
      session({ userId: "user_2" }),
    );
    await expect(service.snooze(ids)).rejects.toThrow("not found");
  });
});

describe("weekReport", () => {
  it("counts this week next to the week before", () => {
    const report = weekReport({
      weekStart: "2026-12-07",
      timeZone: "America/Manaus",
      sessions: [
        // The week before.
        session({
          id: 1,
          date: "2026-12-03",
          reasons: [reason("card_a", "underestimated")],
        }),
        // Tuesday 14:20, released after 20 minutes.
        session({
          id: 2,
          date: "2026-12-08",
          releasedAt: new Date("2026-12-08T18:40:00Z"),
          reasons: [
            reason("card_a", "got_stuck", "Não sabia por onde começar"),
            reason("card_b", "underestimated", null, 1),
          ],
        }),
        // Thursday evening, snoozed, still locked.
        session({
          id: 3,
          date: "2026-12-10",
          trigger: "evening",
          startedAt: new Date("2026-12-10T22:10:00Z"),
          snoozedAt: new Date("2026-12-10T22:12:00Z"),
          reasons: [reason("card_a", "got_stuck")],
        }),
      ],
    });

    expect(report).toMatchObject({
      weekStart: "2026-12-07",
      weekEnd: "2026-12-13",
      locks: 2,
      previousLocks: 1,
      byTrigger: { behind: 1, yesterday: 0, evening: 1 },
      byWeekday: [0, 1, 0, 1, 0, 0, 0],
      byHour: [
        { hour: 14, count: 1 },
        { hour: 18, count: 1 },
      ],
      snoozes: 1,
      averageMinutesToRelease: 20,
    });
    expect(report.reasons).toEqual([
      { reason: "got_stuck", count: 2, previous: 0 },
      { reason: "underestimated", count: 1, previous: 1 },
    ]);
    expect(report.cards[0]).toEqual({
      publicId: "card_a",
      title: "[Falcon] card_a",
      count: 2,
      reasons: [{ reason: "got_stuck", count: 2 }],
      hasChecklist: false,
    });
    expect(report.cards[1]?.hasChecklist).toBe(true);
    expect(report.notes).toEqual([
      {
        date: "2026-12-08",
        time: "14:25",
        reason: "got_stuck",
        note: "Não sabia por onde começar",
        cardTitle: "[Falcon] card_a",
      },
    ]);
  });

  it("has no average when nothing was released", () => {
    const report = weekReport({
      weekStart: "2026-12-07",
      timeZone: "America/Manaus",
      sessions: [session()],
    });
    expect(report.averageMinutesToRelease).toBeNull();
  });
});
