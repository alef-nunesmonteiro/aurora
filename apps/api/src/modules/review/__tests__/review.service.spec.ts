import { beforeEach, describe, expect, it, vi } from "vitest";

import * as cardRepo from "@kan/db/repository/card.repo";
import * as cardActivityRepo from "@kan/db/repository/cardActivity.repo";
import * as plannerRepo from "@kan/db/repository/planner.repo";
import * as weekRepo from "@kan/db/repository/week.repo";
import * as permissions from "@kan/server/utils/permissions";

import type { CardService } from "../../card/card.service.js";
import { ReviewService } from "../review.service.js";

type Board = NonNullable<Awaited<ReturnType<typeof weekRepo.getBoardWeek>>>;

const cardMeta = (overrides: Record<string, unknown> = {}) => ({
  id: 5,
  createdBy: "user_1",
  archivedAt: null,
  workspaceId: 1,
  workspaceVisibility: "private" as const,
  listPublicId: "list_monday1",
  listName: "Seg 30/11",
  boardId: 2,
  boardType: "regular" as const,
  boardPublicId: "board_123456",
  boardName: "Agenda",
  ...overrides,
});

const list = (
  id: number,
  publicId: string,
  name: string,
  kind: Board["lists"][number]["kind"],
) => ({ id, publicId, name, index: id, kind, date: null });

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
    list(10, "list_inbox01", "Entrada", "inbox"),
    list(11, "list_monday1", "Seg 30/11", "day"),
    list(12, "list_tuesday", "Ter 01/12", "day"),
    list(13, "list_waiting", "Aguardando", "waiting"),
    list(14, "list_backlog", "Backlog", "backlog"),
    list(15, "list_done001", "Feito", "done"),
  ],
  ...overrides,
});

const input = {
  cardPublicId: "card_1234567",
  userId: "user_1",
  userName: "Alef",
};

let cardService: {
  update: ReturnType<typeof vi.fn>;
  archive: ReturnType<typeof vi.fn>;
};
let service: ReviewService;

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(permissions, "assertCanEdit").mockResolvedValue(undefined);
  vi.spyOn(permissions, "assertBoardAccess").mockResolvedValue(undefined);
  vi.spyOn(cardRepo, "getWorkspaceAndCardIdByCardPublicId").mockResolvedValue(
    cardMeta(),
  );
  vi.spyOn(weekRepo, "getBoardWeek").mockResolvedValue(makeBoard());
  vi.spyOn(cardActivityRepo, "create").mockResolvedValue({ id: 1 });
  vi.spyOn(cardRepo, "incrementPostponedCount").mockResolvedValue(2);
  vi.spyOn(plannerRepo, "getSchedule").mockResolvedValue(undefined);
  vi.spyOn(plannerRepo, "setSchedule").mockResolvedValue(undefined);
  vi.useFakeTimers({ toFake: ["Date"] });
  // Wednesday Dec 2nd 2026, 11:00 in Manaus.
  vi.setSystemTime(new Date("2026-12-02T15:00:00Z"));
  cardService = {
    update: vi.fn().mockResolvedValue({}),
    archive: vi.fn().mockResolvedValue({ success: true }),
  };
  service = new ReviewService(cardService as unknown as CardService);
});

describe("ReviewService.complete", () => {
  it("sets done and moves the card to the done list", async () => {
    const result = await service.complete(input);

    expect(cardService.update).toHaveBeenCalledWith({
      ...input,
      status: "done",
      listPublicId: "list_done001",
    });
    expect(result).toEqual({
      status: "done",
      list: { publicId: "list_done001", name: "Feito" },
    });
  });

  it("only sets the status on a board without a done list", async () => {
    vi.spyOn(weekRepo, "getBoardWeek").mockResolvedValue(
      makeBoard({ lists: [list(11, "list_monday1", "Seg 30/11", "day")] }),
    );

    const result = await service.complete(input);

    expect(cardService.update).toHaveBeenCalledWith({
      ...input,
      status: "done",
      listPublicId: undefined,
    });
    expect(result.list).toEqual({
      publicId: "list_monday1",
      name: "Seg 30/11",
    });
  });

  it("refuses archived cards", async () => {
    vi.spyOn(cardRepo, "getWorkspaceAndCardIdByCardPublicId").mockResolvedValue(
      cardMeta({ archivedAt: new Date() }),
    );

    await expect(service.complete(input)).rejects.toMatchObject({
      status: 400,
    });
    expect(cardService.update).not.toHaveBeenCalled();
  });
});

describe("ReviewService.postpone", () => {
  it("moves the card, counts it and logs a postponed activity", async () => {
    const result = await service.postpone({
      ...input,
      listPublicId: "list_tuesday",
    });

    expect(cardService.update).toHaveBeenCalledWith({
      ...input,
      listPublicId: "list_tuesday",
    });
    expect(cardRepo.incrementPostponedCount).toHaveBeenCalledWith(
      expect.anything(),
      5,
    );
    expect(cardActivityRepo.create).toHaveBeenCalledWith(expect.anything(), {
      type: "card.postponed",
      cardId: 5,
      createdBy: "user_1",
      fromListId: 11,
      toListId: 12,
    });
    expect(result).toEqual({
      list: { publicId: "list_tuesday", name: "Ter 01/12" },
      postponedCount: 2,
      startAt: null,
      endAt: null,
    });
  });

  it("accepts the backlog", async () => {
    await expect(
      service.postpone({ ...input, listPublicId: "list_backlog" }),
    ).resolves.toMatchObject({ list: { name: "Backlog" } });
  });

  it.each([
    ["the waiting list", "list_waiting"],
    ["the same list", "list_monday1"],
    ["a list on another board", "list_other12"],
  ])("refuses %s", async (_label, listPublicId) => {
    await expect(
      service.postpone({ ...input, listPublicId }),
    ).rejects.toMatchObject({ status: 400 });
    expect(cardService.update).not.toHaveBeenCalled();
    expect(cardRepo.incrementPostponedCount).not.toHaveBeenCalled();
  });

  it("allows any list when week mode is off", async () => {
    vi.spyOn(weekRepo, "getBoardWeek").mockResolvedValue(
      makeBoard({ weekMode: false }),
    );

    await expect(
      service.postpone({ ...input, listPublicId: "list_waiting" }),
    ).resolves.toMatchObject({ list: { name: "Aguardando" } });
  });
});

describe("ReviewService.postpone to a date", () => {
  const slot = {
    id: 5,
    title: "[Pessoal] Treino",
    // Monday 30/11, 10:30–11:30 in Manaus.
    startAt: new Date("2026-11-30T14:30:00Z"),
    endAt: new Date("2026-11-30T15:30:00Z"),
  };
  const dated = makeBoard({
    weekMode: false,
    lists: [
      { ...list(11, "list_monday1", "Seg 30/11", "day"), date: "2026-11-30" },
      { ...list(16, "list_wednes1", "Qua 02/12", "day"), date: "2026-12-02" },
      list(14, "list_backlog", "Backlog", "backlog"),
    ],
  });

  beforeEach(() => {
    vi.spyOn(weekRepo, "getBoardWeek").mockResolvedValue(dated);
    vi.spyOn(plannerRepo, "getSchedule").mockResolvedValue(slot);
  });

  it("keeps the time and length on the new day, in that day's list", async () => {
    // 08:00 in Manaus: the 10:30 slot is still ahead.
    vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
    const result = await service.postpone({ ...input, date: "2026-12-02" });

    expect(cardService.update).toHaveBeenCalledWith({
      ...input,
      listPublicId: "list_wednes1",
    });
    expect(plannerRepo.setSchedule).toHaveBeenCalledWith(expect.anything(), {
      cardId: 5,
      startAt: new Date("2026-12-02T14:30:00Z"),
      endAt: new Date("2026-12-02T15:30:00Z"),
      userId: "user_1",
      type: "card.updated.schedule.updated",
    });
    expect(cardRepo.incrementPostponedCount).toHaveBeenCalled();
    expect(result).toMatchObject({
      list: { name: "Qua 02/12" },
      startAt: "2026-12-02T14:30:00.000Z",
      endAt: "2026-12-02T15:30:00.000Z",
    });
  });

  it("moves the time along when postponed to another day's list", async () => {
    // 08:00 in Manaus, as the card's Postpone button sends it: a list only.
    vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
    const result = await service.postpone({
      ...input,
      listPublicId: "list_wednes1",
    });

    expect(plannerRepo.setSchedule).toHaveBeenCalledWith(expect.anything(), {
      cardId: 5,
      startAt: new Date("2026-12-02T14:30:00Z"),
      endAt: new Date("2026-12-02T15:30:00Z"),
      userId: "user_1",
      type: "card.updated.schedule.updated",
    });
    expect(result).toMatchObject({ list: { name: "Qua 02/12" } });
  });

  it("reads the day from a plain list named like one", async () => {
    vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
    vi.spyOn(weekRepo, "getBoardWeek").mockResolvedValue(
      makeBoard({
        weekMode: false,
        lists: [
          list(11, "list_monday1", "Seg 30/11", "normal"),
          list(17, "list_thursd1", "Qui 03/12", "normal"),
        ],
      }),
    );
    await service.postpone({ ...input, listPublicId: "list_thursd1" });

    expect(plannerRepo.setSchedule).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        startAt: new Date("2026-12-03T14:30:00Z"),
        endAt: new Date("2026-12-03T15:30:00Z"),
      }),
    );
  });

  it("takes the time away when the list is no day ahead", async () => {
    vi.spyOn(weekRepo, "getBoardWeek").mockResolvedValue(
      makeBoard({
        weekMode: false,
        lists: [
          list(11, "list_monday1", "Seg 30/11", "normal"),
          list(13, "list_waiting", "Aguardando", "waiting"),
          list(18, "list_oldwed1", "Qua 25/11", "normal"),
        ],
      }),
    );
    for (const listPublicId of ["list_waiting", "list_oldwed1"]) {
      vi.mocked(plannerRepo.setSchedule).mockClear();
      await service.postpone({ ...input, listPublicId });
      expect(plannerRepo.setSchedule).toHaveBeenCalledWith(expect.anything(), {
        cardId: 5,
        startAt: null,
        endAt: null,
        userId: "user_1",
        type: "card.updated.schedule.removed",
      });
    }
  });

  it("moves only the time when the day has no list", async () => {
    await service.postpone({ ...input, date: "2026-12-05" });

    expect(cardService.update).not.toHaveBeenCalled();
    expect(plannerRepo.setSchedule).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        startAt: new Date("2026-12-05T14:30:00Z"),
      }),
    );
  });

  it("takes the time away in the backlog", async () => {
    await service.postpone({ ...input, listPublicId: "list_backlog" });

    expect(plannerRepo.setSchedule).toHaveBeenCalledWith(expect.anything(), {
      cardId: 5,
      startAt: null,
      endAt: null,
      userId: "user_1",
      type: "card.updated.schedule.removed",
    });
  });

  it("starts at the next quarter hour when today's time has passed", async () => {
    // It's 11:00 in Manaus; the slot was at 10:30.
    const result = await service.postpone({ ...input, date: "2026-12-02" });

    expect(plannerRepo.setSchedule).toHaveBeenCalledWith(expect.anything(), {
      cardId: 5,
      startAt: new Date("2026-12-02T15:00:00Z"),
      endAt: new Date("2026-12-02T16:00:00Z"),
      userId: "user_1",
      type: "card.updated.schedule.updated",
    });
    expect(result).toMatchObject({ startAt: "2026-12-02T15:00:00.000Z" });
  });

  it("takes the time away when what's left of today can't hold it", async () => {
    // 23:30 in Manaus: an hour no longer fits before midnight.
    vi.setSystemTime(new Date("2026-12-03T03:30:00Z"));

    await service.postpone({ ...input, date: "2026-12-02" });

    expect(plannerRepo.setSchedule).toHaveBeenCalledWith(expect.anything(), {
      cardId: 5,
      startAt: null,
      endAt: null,
      userId: "user_1",
      type: "card.updated.schedule.removed",
    });
  });

  it("refuses a day that has passed", async () => {
    await expect(
      service.postpone({ ...input, date: "2026-12-01" }),
    ).rejects.toMatchObject({ status: 400 });
    expect(cardRepo.incrementPostponedCount).not.toHaveBeenCalled();
  });

  it("refuses a card without a time when the day has no list", async () => {
    vi.spyOn(plannerRepo, "getSchedule").mockResolvedValue({
      ...slot,
      startAt: null,
      endAt: null,
    });

    await expect(
      service.postpone({ ...input, date: "2026-12-05" }),
    ).rejects.toMatchObject({ status: 400 });
  });
});

describe("ReviewService.cancel", () => {
  it("archives the card and keeps the reason", async () => {
    await service.cancel({ ...input, reason: "Reunião desmarcada" });

    expect(cardService.archive).toHaveBeenCalledWith(
      expect.objectContaining({ cardPublicId: "card_1234567" }),
    );
    expect(cardActivityRepo.create).toHaveBeenCalledWith(expect.anything(), {
      type: "card.cancelled",
      cardId: 5,
      createdBy: "user_1",
      reason: "Reunião desmarcada",
    });
  });
});
