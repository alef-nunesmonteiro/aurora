import { NotFoundException } from "@nestjs/common";
import { tool } from "ai";
import { z } from "zod";

import * as assistantRepo from "@kan/db/repository/assistant.repo";
import * as weekRepo from "@kan/db/repository/week.repo";
import {
  assertBoardAccess,
  assertPermission,
} from "@kan/server/utils/permissions";
import {
  generateUID,
  getZonedDateParts,
  getZonedDayRange,
  getZonedTime,
  getZonedToday,
} from "@kan/shared/utils";

import type { PlannerService } from "../planner/planner.service.js";
import type { StoredProposal } from "./assistant.types.js";
import { db } from "../../common/session.util.js";

export interface ToolContext {
  userId: string;
  /** The board on screen, used when the model doesn't name one. */
  boardPublicId?: string;
  /** Boards the user can see in the workspace, for name lookups. */
  boards: { publicId: string; name: string }[];
  /** Write actions the model proposed, by tool call, for the user to confirm. */
  proposals: Map<string, StoredProposal>;
}

const instant = z.iso
  .datetime({ offset: true })
  .describe("ISO 8601 with offset, e.g. 2026-12-07T08:30:00-04:00");

const boardParam = z
  .string()
  .optional()
  .describe("Board publicId. Leave empty for the board on screen.");

/** A board the user can view, by publicId or the one on screen. */
async function viewableBoard(context: ToolContext, boardPublicId?: string) {
  // Small models send "" for an argument they meant to leave out.
  const publicId =
    boardPublicId?.trim() ||
    context.boardPublicId ||
    context.boards[0]?.publicId;
  if (!publicId) throw new NotFoundException("No board to look at");
  const board = await weekRepo.getBoardWeek(db, publicId);
  if (!board) throw new NotFoundException(`Board ${publicId} not found`);
  await assertPermission(db, context.userId, board.workspaceId, "board:view");
  await assertBoardAccess(db, context.userId, board);
  return board;
}

/**
 * A title reduced to the task: no [Project] tag, weekday, date, time range,
 * "hoje"/"today" or deadline note, no accents or punctuation.
 */
export const taskKey = (title: string) =>
  title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/^\s*\[[^\]]*\]\s*/, "")
    .replace(
      /\b(seg|ter|qua|qui|sex|sab|dom|mon|tue|wed|thu|fri|sat|sun)\b\.?/g,
      " ",
    )
    .replace(/\d{1,2}\/\d{1,2}(\/\d{2,4})?/g, " ")
    .replace(/\d{1,2}(:|h)\d{2}/g, " ")
    .replace(/\b(hoje|today|prazo|entrega|ate|due)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Words of a task key, for near matches. */
const words = (key: string) =>
  new Set(key.split(" ").filter((word) => word.length > 2));

/**
 * Open cards grouped when their tasks match: the same key, or keys sharing
 * at least 80% of their words. Groups of one are left out.
 */
export function duplicateGroups<T extends { title: string }>(cards: T[]) {
  const keyed = cards.map((card) => {
    const key = taskKey(card.title);
    return { card, key, words: words(key) };
  });
  const parent = keyed.map((_, index) => index);
  const find = (i: number): number =>
    parent[i] === i ? i : (parent[i] = find(parent[i] ?? i));
  keyed.forEach((a, i) => {
    keyed.slice(i + 1).forEach((b, offset) => {
      const j = i + 1 + offset;
      let same = !!a.key && a.key === b.key;
      if (!same && a.words.size >= 2 && b.words.size >= 2) {
        const shared = [...a.words].filter((word) => b.words.has(word)).length;
        same = shared / Math.max(a.words.size, b.words.size) >= 0.8;
      }
      if (same) parent[find(j)] = find(i);
    });
  });
  const groups = new Map<number, T[]>();
  keyed.forEach(({ card }, index) => {
    const root = find(index);
    groups.set(root, [...(groups.get(root) ?? []), card]);
  });
  return [...groups.values()].filter((group) => group.length > 1);
}

const dayLabel = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

/**
 * The app's own capabilities, called in-process with the user's
 * permissions (the same services the MCP tools use). Reads run right away;
 * writes only record a proposal, which runs once the user confirms it.
 */
export function buildTools(context: ToolContext, planner: PlannerService) {
  return {
    get_day_agenda: tool({
      description:
        "Read the cards planned for one day on a board: time slots, unscheduled cards and how full the day is.",
      inputSchema: z.object({
        boardPublicId: boardParam,
        // Lenient: small models send a full date-time; its day is kept.
        date: z
          .string()
          .optional()
          .describe("YYYY-MM-DD. Leave empty for today."),
      }),
      execute: async ({ boardPublicId, date }) => {
        const board = await viewableBoard(context, boardPublicId);
        const day = await planner.day({
          boardPublicId: board.publicId,
          date: /^\d{4}-\d{2}-\d{2}/.exec(date ?? "")?.[0],
          userId: context.userId,
        });
        return {
          date: day.date,
          scheduled: day.scheduled.map((card) => ({
            publicId: card.publicId,
            title: card.title,
            status: card.status,
            start: card.startTime,
            end: card.endTime,
          })),
          unscheduled: day.unscheduled.map((card) => ({
            publicId: card.publicId,
            title: card.title,
            status: card.status,
          })),
        };
      },
    }),

    list_overdue_cards: tool({
      description:
        "List open cards that are late: due or scheduled before today and not done.",
      inputSchema: z.object({ boardPublicId: boardParam }),
      execute: async ({ boardPublicId }) => {
        const board = await viewableBoard(context, boardPublicId);
        const today = getZonedToday(new Date(), board.timezone);
        const { start } = getZonedDayRange(today, board.timezone);
        const cards = await assistantRepo.getOverdueCards(db, {
          boardId: board.id,
          before: start,
          limit: 30,
        });
        return {
          today,
          cards: cards.map((card) => ({
            publicId: card.publicId,
            title: card.title,
            list: card.listName,
            due: card.dueDate?.toISOString() ?? null,
            scheduled: card.startAt?.toISOString() ?? null,
            durationMinutes:
              card.startAt && card.endAt
                ? Math.round(
                    (card.endAt.getTime() - card.startAt.getTime()) / 60_000,
                  )
                : null,
          })),
        };
      },
    }),

    find_duplicate_cards: tool({
      description:
        "Find open cards that look like the same task: same title once the project tag, dates, times and words like 'hoje' are set aside. Use it for any question about duplicated or repeated cards.",
      inputSchema: z.object({ boardPublicId: boardParam }),
      execute: async ({ boardPublicId }) => {
        const board = await viewableBoard(context, boardPublicId);
        const cards = await assistantRepo.getOpenCards(db, {
          boardId: board.id,
          limit: 500,
        });
        const groups = duplicateGroups(cards);
        return {
          board: context.boards.find((b) => b.publicId === board.publicId)
            ?.name,
          openCards: cards.length,
          groups: groups.slice(0, 15).map((group) =>
            group.map((card) => ({
              publicId: card.publicId,
              title: card.title,
              list: card.listName,
            })),
          ),
        };
      },
    }),

    get_board_insights: tool({
      description:
        "How much got delivered recently: totals, per project and per week.",
      inputSchema: z.object({
        boardPublicId: boardParam,
        weeks: z.number().int().min(1).max(26).optional(),
      }),
      execute: async ({ boardPublicId, weeks }) => {
        const board = await viewableBoard(context, boardPublicId);
        const insights = await planner.insights({
          boardPublicId: board.publicId,
          weeks: weeks ?? 5,
          userId: context.userId,
        });
        return {
          totals: insights.totals,
          byProject: insights.byProject.slice(0, 8),
          byWeek: insights.byWeek.map((week) => ({
            weekStart: week.weekStart,
            delivered: week.delivered,
          })),
          byWeekday: insights.byWeekday,
          mostPostponed: insights.mostPostponed,
        };
      },
    }),

    schedule_cards: tool({
      description:
        "Propose moving cards to new time slots. Nothing changes until the user confirms in the app, so call this once with every card to move.",
      inputSchema: z.object({
        moves: z
          .array(
            z.object({
              cardPublicId: z.string(),
              title: z.string().describe("The card's title, as shown."),
              startAt: instant,
              endAt: instant,
            }),
          )
          .min(1)
          .max(20),
      }),
      execute: async ({ moves }, { toolCallId }) => {
        const board = await viewableBoard(context);
        const proposal: StoredProposal = {
          type: "proposal",
          actionId: generateUID(),
          kind: "schedule_card",
          status: "pending",
          canUndo: false,
          error: null,
          items: moves.map((move) => {
            const start = new Date(move.startAt);
            const { date } = getZonedDateParts(start, board.timezone);
            return {
              title: move.title,
              detail: `${dayLabel(date)} ${getZonedTime(start, board.timezone)}`,
            };
          }),
          args: { kind: "schedule_card", moves },
        };
        context.proposals.set(toolCallId, proposal);
        return {
          status: "awaiting_user_confirmation",
          cards: moves.length,
        };
      },
    }),

    create_card: tool({
      description:
        "Propose creating a card, optionally with a time slot. Nothing is created until the user confirms in the app.",
      inputSchema: z.object({
        title: z.string().min(1).max(500),
        boardPublicId: boardParam,
        startAt: instant.optional(),
        endAt: instant.optional(),
      }),
      execute: async ({ title, boardPublicId, startAt, endAt }, options) => {
        const board = await viewableBoard(context, boardPublicId);
        const start = startAt ? new Date(startAt) : null;
        const date = start
          ? getZonedDateParts(start, board.timezone).date
          : getZonedToday(new Date(), board.timezone);
        const list =
          board.lists.find((l) => l.kind === "day" && l.date === date) ??
          board.lists.find((l) => l.kind === "inbox") ??
          board.lists.find((l) => l.kind !== "done");
        if (!list) throw new NotFoundException("The board has no lists");
        // A start without an end gets half an hour.
        const slot = start
          ? {
              startAt: start.toISOString(),
              endAt:
                endAt ?? new Date(start.getTime() + 30 * 60_000).toISOString(),
            }
          : null;
        const proposal: StoredProposal = {
          type: "proposal",
          actionId: generateUID(),
          kind: "create_card",
          status: "pending",
          canUndo: false,
          error: null,
          items: [
            {
              title,
              detail: start
                ? `${dayLabel(date)} ${getZonedTime(start, board.timezone)}`
                : list.name,
            },
          ],
          args: {
            kind: "create_card",
            title,
            listPublicId: list.publicId,
            listName: list.name,
            ...(slot ?? {}),
          },
        };
        context.proposals.set(options.toolCallId, proposal);
        return { status: "awaiting_user_confirmation", list: list.name };
      },
    }),
  };
}

export const TOOL_NAMES = [
  "get_day_agenda",
  "list_overdue_cards",
  "find_duplicate_cards",
  "get_board_insights",
  "schedule_cards",
  "create_card",
] as const;
