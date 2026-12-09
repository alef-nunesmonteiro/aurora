import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import type { ListKind } from "@kan/db/schema";
import * as plannerRepo from "@kan/db/repository/planner.repo";
import * as weekRepo from "@kan/db/repository/week.repo";
import { createLogger } from "@kan/logger";
import {
  assertBoardAccess,
  assertCanEdit,
  assertPermission,
} from "@kan/server/utils/permissions";
import {
  addDays,
  formatDayListName,
  getIsoWeekday,
  getPlannedWeekMonday,
  getWeekdayDate,
  getWeekMonday,
  getZonedDateParts,
  getZonedDayRange,
  getZonedToday,
} from "@kan/shared/utils";

import { publishBoardChange } from "../../common/realtime.js";
import { db } from "../../common/session.util.js";

const log = createLogger("week");

// A card left behind this many days goes to the backlog on its own.
export const PARK_AFTER_DAYS = 14;

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

// How far back the flame looks, in weeks.
export const STREAK_WEEKS = 12;

/**
 * Days in a row closed, now and at best, over days in date order. Skipped:
 * days that don't count, and today while it's open. A day that counts and
 * wasn't closed is a miss; two misses in a row end a run.
 */
export const countClosedStreak = (
  days: { date: string; counts: boolean; closed: boolean }[],
  today: string,
) => {
  const counted = days.filter(
    (day) => day.counts && (day.closed || day.date !== today),
  );

  let current = 0;
  let misses = 0;
  for (let i = counted.length - 1; i >= 0; i -= 1) {
    const day = counted[i];
    if (!day) break;
    if (day.closed) {
      current += 1;
      misses = 0;
    } else if (++misses >= 2) break;
  }

  let best = 0;
  let run = 0;
  misses = 0;
  for (const day of counted) {
    if (day.closed) {
      run += 1;
      misses = 0;
      best = Math.max(best, run);
    } else if (++misses >= 2) run = 0;
  }

  const todayRow = days.find((day) => day.date === today);
  return {
    current,
    best: Math.max(best, current),
    todayCounts: !!todayRow?.counts,
    todayClosed: !!todayRow?.closed,
  };
};

// The rollover reads these, so a board can have only one of each.
const SINGLE_KINDS = ["inbox", "done"] as const;

type Board = NonNullable<Awaited<ReturnType<typeof weekRepo.getBoardWeek>>>;

@Injectable()
export class WeekService {
  async get(input: { boardPublicId: string; userId: string }) {
    const board = await this.getBoard(input.boardPublicId);
    await assertPermission(db, input.userId, board.workspaceId, "board:view");
    await assertBoardAccess(db, input.userId, board);

    return this.toResponse(board);
  }

  async configure(input: {
    boardPublicId: string;
    weekMode?: boolean;
    timezone?: string;
    titlePattern?: string | null;
    titlePatternHint?: string | null;
    lists?: { listPublicId: string; kind: ListKind; weekday?: number }[];
    userId: string;
  }) {
    const board = await this.getEditableBoard(input);
    const timezone = input.timezone ?? board.timezone;
    const weekStart = getPlannedWeekMonday(new Date(), timezone);

    const changes = (input.lists ?? []).map((change) => {
      const list = board.lists.find((l) => l.publicId === change.listPublicId);
      if (!list)
        throw new BadRequestException(
          `List ${change.listPublicId} is not on this board`,
        );

      if (change.kind !== "day")
        return { id: list.id, kind: change.kind, date: null };

      const date = getWeekdayDate(weekStart, change.weekday ?? 1);
      return {
        id: list.id,
        kind: change.kind,
        date,
        name: formatDayListName(date),
      };
    });

    const final = board.lists.map(
      (list) =>
        changes.find((change) => change.id === list.id) ?? {
          id: list.id,
          kind: list.kind,
          date: list.date,
        },
    );

    for (const kind of SINGLE_KINDS)
      if (final.filter((list) => list.kind === kind).length > 1)
        throw new BadRequestException(`A board can have only one ${kind} list`);

    const weekdays = final.flatMap((list) =>
      list.kind === "day" && list.date ? [getIsoWeekday(list.date)] : [],
    );
    if (new Set(weekdays).size !== weekdays.length)
      throw new BadRequestException("Each weekday can have only one day list");

    await weekRepo.configureWeek(db, {
      boardId: board.id,
      weekMode: input.weekMode,
      timezone: input.timezone,
      titlePattern: input.titlePattern,
      titlePatternHint: input.titlePatternHint,
      lists: changes,
    });
    publishBoardChange(board.id);

    return this.toResponse(await this.getBoard(input.boardPublicId));
  }

  async rollover(input: { boardPublicId: string; userId: string }) {
    const board = await this.getEditableBoard(input);
    if (!board.weekMode)
      throw new BadRequestException(
        "Week mode is off for this board. Turn it on with configure_board_week first.",
      );

    return this.rolloverBoard(board, input.userId);
  }

  /** Rolls over every week-mode board whose week has turned. */
  async rolloverDueBoards() {
    const due = await weekRepo.getWeekModeBoards(db);

    for (const { publicId } of due) {
      try {
        const board = await this.getBoard(publicId);
        const result = await this.rolloverBoard(board, null);
        if (result.rolledOver)
          log.info({ boardPublicId: publicId, ...result }, "Week rolled over");
      } catch (err) {
        log.error(
          { err, boardPublicId: publicId },
          "Automatic week rollover failed",
        );
      }
    }
  }

  /**
   * What was planned for a day that has passed and is still open, oldest
   * first: each card waits for a decision (today, another day, the backlog
   * or cancel). Nothing moves on its own until it has waited
   * PARK_AFTER_DAYS days.
   */
  async leftBehind(input: { boardPublicId: string; userId: string }) {
    const board = await this.getBoard(input.boardPublicId);
    await assertPermission(db, input.userId, board.workspaceId, "board:view");
    await assertBoardAccess(db, input.userId, board);

    const { today, cards } = await this.findLeftBehind(board);
    const iso = (date: Date | null) => date?.toISOString() ?? null;
    return {
      today,
      parkAfterDays: PARK_AFTER_DAYS,
      cards: cards.map(({ id: _id, startAt, endAt, dueDate, ...card }) => ({
        ...card,
        startAt: iso(startAt),
        endAt: iso(endAt),
        dueDate: iso(dueDate),
      })),
    };
  }

  /** Whether the person planned (and closed) a day, today by default. */
  async day(input: { boardPublicId: string; date?: string; userId: string }) {
    const board = await this.getBoard(input.boardPublicId);
    await assertPermission(db, input.userId, board.workspaceId, "board:view");
    await assertBoardAccess(db, input.userId, board);

    const date = input.date ?? getZonedToday(new Date(), board.timezone);
    const row = await weekRepo.getBoardDay(db, {
      boardId: board.id,
      userId: input.userId,
      date,
    });
    return this.toDayResponse(date, row);
  }

  /** "Começar o dia": the day is planned, so the ritual stops asking. */
  async planDay(input: {
    boardPublicId: string;
    date?: string;
    userId: string;
  }) {
    const board = await this.getBoard(input.boardPublicId);
    await assertPermission(db, input.userId, board.workspaceId, "board:view");
    await assertBoardAccess(db, input.userId, board);

    const date = input.date ?? getZonedToday(new Date(), board.timezone);
    const row = await weekRepo.markDayPlanned(db, {
      boardId: board.id,
      userId: input.userId,
      date,
    });
    publishBoardChange(board.id);
    return this.toDayResponse(date, row);
  }

  /**
   * "Encerrar o dia": every card planned for the day must be delivered,
   * postponed or cancelled first, so a closed day has nothing left open.
   */
  async closeDay(input: {
    boardPublicId: string;
    date?: string;
    note?: string;
    userId: string;
  }) {
    const board = await this.getBoard(input.boardPublicId);
    await assertPermission(db, input.userId, board.workspaceId, "board:view");
    await assertBoardAccess(db, input.userId, board);

    const timeZone = board.timezone;
    const date = input.date ?? getZonedToday(new Date(), timeZone);
    const { start, end } = getZonedDayRange(date, timeZone);
    const dayList = board.lists.find(
      (list) => list.kind === "day" && list.date === date,
    );
    const cards = await plannerRepo.getDayCards(db, {
      boardId: board.id,
      start,
      end,
      dayListId: dayList?.id,
    });
    const open = cards.filter(
      (card) => card.status !== "done" && !card.isOngoing,
    );
    if (open.length)
      throw new BadRequestException(
        `${open.length} card(s) planned for ${date} are still open: deliver, postpone or cancel them before closing the day (${open
          .slice(0, 5)
          .map((card) => `"${card.title}"`)
          .join(", ")}).`,
      );

    const row = await weekRepo.markDayClosed(db, {
      boardId: board.id,
      userId: input.userId,
      date,
      note: input.note?.trim() || null,
    });
    publishBoardChange(board.id);
    return this.toDayResponse(date, row);
  }

  /**
   * The flame: days in a row closed with "Encerrar o dia". Only days with
   * something planned count, from the first day planned or closed on; a day
   * with nothing on it is skipped. One missed
   * day doesn't break the streak, two in a row do, and today only counts once
   * it's closed.
   */
  async dayStreak(input: {
    boardPublicId: string;
    weeks?: number;
    userId: string;
  }) {
    const board = await this.getBoard(input.boardPublicId);
    await assertPermission(db, input.userId, board.workspaceId, "board:view");
    await assertBoardAccess(db, input.userId, board);

    const timeZone = board.timezone;
    const today = getZonedToday(new Date(), timeZone);
    const weeks = input.weeks ?? STREAK_WEEKS;
    const from = addDays(getWeekMonday(today), -7 * (weeks - 1));
    const [rows, starts, firstUsed] = await Promise.all([
      weekRepo.getBoardDaysInRange(db, {
        boardId: board.id,
        userId: input.userId,
        from,
        to: today,
      }),
      weekRepo.getSlotStartsInRange(db, {
        boardId: board.id,
        start: getZonedDayRange(from, timeZone).start,
        end: getZonedDayRange(addDays(today, 1), timeZone).start,
      }),
      weekRepo.getFirstUsedBoardDay(db, {
        boardId: board.id,
        userId: input.userId,
      }),
    ]);
    // Before the first day planned or closed, nothing counts: those days
    // weren't missed, the ritual just wasn't there yet. Today still counts.
    const countsFrom = firstUsed && firstUsed < today ? firstUsed : today;

    const scheduled = new Set(
      starts.map((start) => getZonedDateParts(start, timeZone).date),
    );
    const byDate = new Map(rows.map((row) => [row.date, row]));
    const days: { date: string; counts: boolean; closed: boolean }[] = [];
    for (let date = from; date <= today; date = addDays(date, 1)) {
      const row = byDate.get(date);
      days.push({
        date,
        counts:
          date >= countsFrom &&
          (scheduled.has(date) || !!row?.plannedAt || !!row?.closedAt),
        closed: !!row?.closedAt,
      });
    }

    return { today, ...countClosedStreak(days, today), days };
  }

  private toDayResponse(
    date: string,
    row:
      | { plannedAt: Date | null; closedAt: Date | null; note: string | null }
      | undefined,
  ) {
    return {
      date,
      plannedAt: row?.plannedAt?.toISOString() ?? null,
      closedAt: row?.closedAt?.toISOString() ?? null,
      note: row?.note ?? null,
    };
  }

  /**
   * The safety net: on every board with a backlog list, a card left behind
   * for more than PARK_AFTER_DAYS days goes to the top of the backlog,
   * without its old slot.
   */
  async parkStaleLeftBehind() {
    const due = await weekRepo.getBoardsWithBacklog(db);

    for (const board of due) {
      try {
        const { cards } = await this.findLeftBehind(board);
        const stale = cards.filter((card) => card.daysAgo > PARK_AFTER_DAYS);
        const parked = await weekRepo.parkInBacklog(db, {
          cardIds: stale.map((card) => card.id),
          backlogListId: board.backlogListId,
          userId: null,
        });
        if (parked) {
          publishBoardChange(board.id);
          log.info(
            { boardPublicId: board.publicId, parked },
            "Cards left behind moved to the backlog",
          );
        }
      } catch (err) {
        log.error(
          { err, boardPublicId: board.publicId },
          "Moving cards left behind to the backlog failed",
        );
      }
    }
  }

  private async findLeftBehind(board: { id: number; timezone: string }) {
    const timeZone = board.timezone;
    const today = getZonedToday(new Date(), timeZone);
    const { start } = getZonedDayRange(today, timeZone);
    const rows = await weekRepo.getLeftBehindCandidates(db, {
      boardId: board.id,
      today,
      before: start,
    });

    const cards = rows
      .flatMap(({ listKind, listDate, ...card }) => {
        // The slot's day wins; without one, the day list's date.
        const plannedDay = card.startAt
          ? getZonedDateParts(card.startAt, timeZone).date
          : listKind === "day"
            ? listDate
            : null;
        if (!plannedDay || plannedDay >= today) return [];
        return [
          { ...card, plannedDay, daysAgo: daysBetween(plannedDay, today) },
        ];
      })
      .sort((a, b) => a.plannedDay.localeCompare(b.plannedDay));

    return { today, cards };
  }

  private async rolloverBoard(board: Board, userId: string | null) {
    const weekStart = getPlannedWeekMonday(new Date(), board.timezone);

    try {
      const result = await weekRepo.rollover(db, {
        boardId: board.id,
        weekStart,
        userId,
      });
      if (result.rolledOver) publishBoardChange(board.id);
      return { ...result, weekStart };
    } catch (err) {
      if (err instanceof weekRepo.RolloverConfigError)
        throw new BadRequestException(
          `Can't roll the week over: the board needs ${err.missing
            .map((kind) => (kind === "inbox" ? "an inbox list" : "a done list"))
            .join(" and ")}. Set one with configure_board_week.`,
        );
      throw err;
    }
  }

  private async getBoard(boardPublicId: string) {
    const board = await weekRepo.getBoardWeek(db, boardPublicId);
    if (!board)
      throw new NotFoundException(
        `Board with public ID ${boardPublicId} not found`,
      );
    return board;
  }

  private async getEditableBoard(input: {
    boardPublicId: string;
    userId: string;
  }) {
    const board = await this.getBoard(input.boardPublicId);
    await assertCanEdit(
      db,
      input.userId,
      board.workspaceId,
      "board:edit",
      board.createdBy ?? null,
    );
    await assertBoardAccess(db, input.userId, board);
    return board;
  }

  private toResponse(board: Board) {
    const now = new Date();
    return {
      weekMode: board.weekMode,
      timezone: board.timezone,
      titlePattern: board.titlePattern,
      titlePatternHint: board.titlePatternHint,
      today: getZonedToday(now, board.timezone),
      weekStart: getPlannedWeekMonday(now, board.timezone),
      lists: board.lists.map((list) => ({
        publicId: list.publicId,
        name: list.name,
        index: list.index,
        kind: list.kind,
        date: list.date,
        weekday:
          list.kind === "day" && list.date ? getIsoWeekday(list.date) : null,
      })),
    };
  }
}
