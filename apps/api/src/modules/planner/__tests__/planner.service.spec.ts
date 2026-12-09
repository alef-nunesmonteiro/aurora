import { beforeEach, describe, expect, it, vi } from "vitest";

import * as cardRepo from "@kan/db/repository/card.repo";
import * as plannerRepo from "@kan/db/repository/planner.repo";
import * as weekRepo from "@kan/db/repository/week.repo";
import * as permissions from "@kan/server/utils/permissions";

import type { CardService } from "../../card/card.service.js";
import { PlannerService } from "../planner.service.js";

type Board = NonNullable<Awaited<ReturnType<typeof weekRepo.getBoardWeek>>>;
type DayCard = Awaited<ReturnType<typeof plannerRepo.getDayCards>>[number];

const at = (iso: string) => new Date(iso);

const cardMeta = (overrides: Record<string, unknown> = {}) => ({
  id: 5,
  createdBy: "user_1",
  archivedAt: null,
  workspaceId: 1,
  workspaceVisibility: "private" as const,
  listPublicId: "list_sunday1",
  listName: "Dom 29/11",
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
  date: string | null = null,
) => ({ id, publicId, name, index: id, kind, date });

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
    list(11, "list_monday1", "Seg 30/11", "day", "2026-11-30"),
    list(12, "list_tuesday", "Ter 01/12", "day", "2026-12-01"),
  ],
  ...overrides,
});

const dayCard = (overrides: Partial<DayCard>): DayCard => ({
  publicId: "card_0000001",
  title: "Card",
  status: "pending",
  isOngoing: false,
  postponedCount: 0,
  startAt: null,
  endAt: null,
  dueDate: null,
  index: 0,
  list: { publicId: "list_monday1", name: "Seg 30/11", kind: "day" },
  labels: [],
  ...overrides,
});

const input = {
  cardPublicId: "card_1234567",
  userId: "user_1",
  userName: "Alef",
};

let cardService: { update: ReturnType<typeof vi.fn> };
let service: PlannerService;

beforeEach(() => {
  vi.restoreAllMocks();
  for (const fn of [
    "assertCanEdit",
    "assertBoardAccess",
    "assertPermission",
  ] as const)
    vi.spyOn(permissions, fn).mockResolvedValue(undefined);
  vi.spyOn(cardRepo, "getWorkspaceAndCardIdByCardPublicId").mockResolvedValue(
    cardMeta(),
  );
  vi.spyOn(weekRepo, "getBoardWeek").mockResolvedValue(makeBoard());
  vi.spyOn(plannerRepo, "getSchedule").mockResolvedValue({
    id: 5,
    title: "[Escola] Dom 29/11 10:50–11:50 · Revisar a ementa",
    startAt: null,
    endAt: null,
  });
  vi.spyOn(plannerRepo, "setSchedule").mockResolvedValue(undefined);
  cardService = { update: vi.fn().mockResolvedValue({}) };
  service = new PlannerService(cardService as unknown as CardService);
});

describe("PlannerService.schedule", () => {
  it("moves the card to the slot's day and rewrites the title", async () => {
    const result = await service.schedule({
      ...input,
      startAt: at("2026-11-30T13:00:00Z"), // 09:00 in Manaus
      endAt: at("2026-11-30T14:00:00Z"),
    });

    expect(cardService.update).toHaveBeenCalledWith({
      ...input,
      title: "[Escola] Seg 30/11 09:00–10:00 · Revisar a ementa",
      listPublicId: "list_monday1",
    });
    expect(plannerRepo.setSchedule).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        cardId: 5,
        type: "card.updated.schedule.added",
      }),
    );
    expect(result.list).toEqual({
      publicId: "list_monday1",
      name: "Seg 30/11",
    });
    expect(result.title).toBe(
      "[Escola] Seg 30/11 09:00–10:00 · Revisar a ementa",
    );
  });

  it("logs a reschedule when the card already had a slot", async () => {
    vi.spyOn(plannerRepo, "getSchedule").mockResolvedValue({
      id: 5,
      title: "Sem padrão",
      startAt: at("2026-11-30T13:00:00Z"),
      endAt: at("2026-11-30T14:00:00Z"),
    });
    vi.spyOn(cardRepo, "getWorkspaceAndCardIdByCardPublicId").mockResolvedValue(
      cardMeta({ listPublicId: "list_monday1", listName: "Seg 30/11" }),
    );

    await service.schedule({
      ...input,
      startAt: at("2026-11-30T15:00:00Z"),
      endAt: at("2026-11-30T16:00:00Z"),
    });

    // Same day, title without the method's format: nothing to move or rename.
    expect(cardService.update).not.toHaveBeenCalled();
    expect(plannerRepo.setSchedule).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ type: "card.updated.schedule.updated" }),
    );
  });

  it("keeps the list when the board isn't in week mode", async () => {
    vi.spyOn(weekRepo, "getBoardWeek").mockResolvedValue(
      makeBoard({ weekMode: false }),
    );

    await service.schedule({
      ...input,
      startAt: at("2026-11-30T13:00:00Z"),
      endAt: at("2026-11-30T14:00:00Z"),
    });

    expect(cardService.update).toHaveBeenCalledWith({
      ...input,
      title: "[Escola] Seg 30/11 09:00–10:00 · Revisar a ementa",
    });
  });

  it("refuses archived cards", async () => {
    vi.spyOn(cardRepo, "getWorkspaceAndCardIdByCardPublicId").mockResolvedValue(
      cardMeta({ archivedAt: new Date() }),
    );

    await expect(
      service.schedule({
        ...input,
        startAt: at("2026-11-30T13:00:00Z"),
        endAt: at("2026-11-30T14:00:00Z"),
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
});

describe("PlannerService.day", () => {
  it("splits the day and runs the capacity checks", async () => {
    vi.spyOn(plannerRepo, "getDayCards").mockResolvedValue([
      dayCard({
        publicId: "card_a",
        startAt: at("2026-11-30T12:00:00Z"), // 08:00
        endAt: at("2026-11-30T13:30:00Z"), // 09:30
      }),
      dayCard({
        publicId: "card_b",
        startAt: at("2026-11-30T13:00:00Z"), // 09:00
        endAt: at("2026-11-30T14:00:00Z"),
      }),
      dayCard({ publicId: "card_c" }),
    ]);

    const day = await service.day({
      boardPublicId: "board_123456",
      date: "2026-11-30",
      userId: "user_1",
    });

    expect(day.dayList).toEqual({
      publicId: "list_monday1",
      name: "Seg 30/11",
    });
    expect(day.scheduled.map((c) => c.publicId)).toEqual(["card_a", "card_b"]);
    expect(day.scheduled[0]).toMatchObject({
      startTime: "08:00",
      endTime: "09:30",
    });
    expect(day.unscheduled.map((c) => c.publicId)).toEqual(["card_c"]);
    expect(day.capacity).toMatchObject({
      cardCount: 3,
      overlaps: [["card_a", "card_b"]],
      warnings: ["overlap"],
    });
    expect(plannerRepo.getDayCards).toHaveBeenCalledWith(expect.anything(), {
      boardId: 2,
      start: at("2026-11-30T04:00:00Z"),
      end: at("2026-12-01T04:00:00Z"),
      dayListId: 11,
    });
  });
});
