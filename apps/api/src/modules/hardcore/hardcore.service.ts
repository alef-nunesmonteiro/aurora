import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import type { HardcoreSessionRow } from "@kan/db/repository/hardcore.repo";
import type { DelayReason, HardcoreTrigger } from "@kan/db/schema";
import * as hardcoreRepo from "@kan/db/repository/hardcore.repo";
import * as plannerRepo from "@kan/db/repository/planner.repo";
import * as weekRepo from "@kan/db/repository/week.repo";
import { delayReasons } from "@kan/db/schema";
import {
  assertBoardAccess,
  assertPermission,
} from "@kan/server/utils/permissions";
import {
  addDays,
  getIsoWeekday,
  getWeekMonday,
  getZonedTime,
  getZonedToday,
  zonedDateTimeToUtc,
} from "@kan/shared/utils";

import { publishBoardChange } from "../../common/realtime.js";
import { db } from "../../common/session.util.js";

/** "Estou numa reunião": the lock comes back this long after a snooze. */
export const SNOOZE_MS = 30 * 60_000;

type Session = Omit<HardcoreSessionRow, "reasons"> & {
  reasons?: HardcoreSessionRow["reasons"];
};

/**
 * Hardcore Mode: when the day falls behind, the app locks until the person
 * says why each late card is late, replans them and delivers one. The
 * reasons are kept for the week review.
 */
@Injectable()
export class HardcoreService {
  /** The day's sessions and whether one is locking the app now. */
  async day(input: { boardPublicId: string; userId: string; date?: string }) {
    const board = await this.getBoard(input, "board:view");
    const date = input.date ?? getZonedToday(new Date(), board.timezone);
    const [sessions, today, yesterday] = await Promise.all([
      hardcoreRepo.listSessions(db, {
        boardId: board.id,
        userId: input.userId,
        from: date,
        to: date,
      }),
      weekRepo.getBoardDay(db, {
        boardId: board.id,
        userId: input.userId,
        date,
      }),
      weekRepo.getBoardDay(db, {
        boardId: board.id,
        userId: input.userId,
        date: addDays(date, -1),
      }),
    ]);
    const now = new Date();
    const views = sessions.map((session) => this.toSession(session, now));
    return {
      date,
      sessions: views,
      locked: views.find((session) => session.locked) ?? null,
      snoozeUsed: sessions.some((session) => !!session.snoozedAt),
      dayClosed: !!today?.closedAt,
      yesterdayClosed: !!yesterday?.closedAt,
    };
  }

  /**
   * Locks the app for a trigger. Each trigger locks once a day; a closed
   * day never locks, and "yesterday" never locks when yesterday was closed.
   */
  async start(input: {
    boardPublicId: string;
    userId: string;
    trigger: HardcoreTrigger;
    date?: string;
  }) {
    const board = await this.getBoard(input, "board:edit");
    const date = input.date ?? getZonedToday(new Date(), board.timezone);
    const closedDay = input.trigger === "yesterday" ? addDays(date, -1) : date;
    const row = await weekRepo.getBoardDay(db, {
      boardId: board.id,
      userId: input.userId,
      date: closedDay,
    });
    if (row?.closedAt)
      throw new BadRequestException(
        input.trigger === "yesterday"
          ? "Yesterday was closed, so it doesn't lock today"
          : "The day was closed, so it doesn't lock",
      );
    const session = await hardcoreRepo.start(db, {
      boardId: board.id,
      userId: input.userId,
      date,
      trigger: input.trigger,
    });
    if (!session)
      throw new BadRequestException("Unable to start Hardcore Mode");
    publishBoardChange(board.id);
    return this.withReasons(session);
  }

  /** Saves why each late card is late. */
  async saveReasons(input: {
    boardPublicId: string;
    sessionPublicId: string;
    userId: string;
    reasons: {
      cardPublicId: string;
      reason: DelayReason;
      note?: string | null;
    }[];
  }) {
    const { board, session } = await this.getSession(input);
    const cards = await Promise.all(
      input.reasons.map(async (item) => {
        const card = await hardcoreRepo.getCard(db, item.cardPublicId);
        if (card?.boardId !== board.id)
          throw new NotFoundException(
            `Card with public ID ${item.cardPublicId} not found`,
          );
        return {
          cardId: card.id,
          reason: item.reason,
          note: item.note?.trim() || null,
        };
      }),
    );
    await hardcoreRepo.saveReasons(db, {
      sessionId: session.id,
      reasons: cards,
    });
    return this.withReasons(session);
  }

  /** "Estou numa reunião": 30 minutes off, once a day. */
  async snooze(input: {
    boardPublicId: string;
    sessionPublicId: string;
    userId: string;
  }) {
    const { board, session } = await this.getSession(input);
    if (session.releasedAt)
      throw new BadRequestException("The app is already released");
    const sameDay = await hardcoreRepo.listSessions(db, {
      boardId: board.id,
      userId: input.userId,
      from: session.date,
      to: session.date,
    });
    if (sameDay.some((other) => !!other.snoozedAt))
      throw new BadRequestException("You already snoozed today");
    const snoozed = await hardcoreRepo.snooze(db, session.id);
    if (!snoozed) throw new BadRequestException("Unable to snooze");
    publishBoardChange(board.id);
    return this.withReasons(snoozed);
  }

  /**
   * Releases the app once a card is delivered: only a done card counts.
   * With no card, it releases only when nothing is left open for today, so
   * a lock never stays up with nothing to do.
   */
  async release(input: {
    boardPublicId: string;
    sessionPublicId: string;
    userId: string;
    cardPublicId?: string;
  }) {
    const { board, session } = await this.getSession(input);
    if (session.releasedAt) return this.withReasons(session);
    if (!input.cardPublicId) {
      const date = getZonedToday(new Date(), board.timezone);
      const open = (
        await plannerRepo.getDayCards(db, {
          boardId: board.id,
          start: zonedDateTimeToUtc(date, "00:00", board.timezone),
          end: zonedDateTimeToUtc(addDays(date, 1), "00:00", board.timezone),
        })
      ).filter((card) => card.status !== "done");
      if (open.length)
        throw new BadRequestException(
          `${open.length} card(s) still open for today: deliver one to release the app`,
        );
      const released = await hardcoreRepo.release(db, {
        sessionId: session.id,
        cardId: null,
      });
      if (!released) throw new BadRequestException("Unable to release the app");
      publishBoardChange(board.id);
      return this.withReasons(released);
    }
    const card = await hardcoreRepo.getCard(db, input.cardPublicId);
    if (card?.boardId !== board.id)
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );
    if (card.status !== "done")
      throw new BadRequestException(
        "Deliver the card first: only a finished card releases the app",
      );
    const released = await hardcoreRepo.release(db, {
      sessionId: session.id,
      cardId: card.id,
    });
    if (!released) throw new BadRequestException("Unable to release the app");
    publishBoardChange(board.id);
    return this.withReasons(released);
  }

  /** What made the week late, next to the week before, for the review. */
  async week(input: {
    boardPublicId: string;
    userId: string;
    weekStart?: string;
  }) {
    const board = await this.getBoard(input, "board:view");
    const weekStart = getWeekMonday(
      input.weekStart ?? getZonedToday(new Date(), board.timezone),
    );
    const weekEnd = addDays(weekStart, 6);
    const sessions = await hardcoreRepo.listSessions(db, {
      boardId: board.id,
      userId: input.userId,
      from: addDays(weekStart, -7),
      to: weekEnd,
    });
    return weekReport({
      sessions,
      weekStart,
      timeZone: board.timezone,
    });
  }

  private toSession(session: Session, now: Date) {
    const snoozeEndsAt = session.snoozedAt
      ? new Date(session.snoozedAt.getTime() + SNOOZE_MS)
      : null;
    return {
      publicId: session.publicId,
      date: session.date,
      trigger: session.trigger,
      startedAt: session.startedAt.toISOString(),
      snoozedAt: session.snoozedAt?.toISOString() ?? null,
      snoozeEndsAt: snoozeEndsAt?.toISOString() ?? null,
      releasedAt: session.releasedAt?.toISOString() ?? null,
      locked: !session.releasedAt && (!snoozeEndsAt || now >= snoozeEndsAt),
      reasons: (session.reasons ?? []).map((item) => ({
        cardPublicId: item.card.publicId,
        reason: item.reason,
        note: item.note,
      })),
    };
  }

  private async withReasons(session: Omit<Session, "reasons">) {
    const [full] = await hardcoreRepo
      .listSessions(db, {
        boardId: session.boardId,
        userId: session.userId,
        from: session.date,
        to: session.date,
      })
      .then((rows) => rows.filter((row) => row.id === session.id));
    return this.toSession(full ?? session, new Date());
  }

  private async getSession(input: {
    boardPublicId: string;
    sessionPublicId: string;
    userId: string;
  }) {
    const board = await this.getBoard(input, "board:edit");
    const session = await hardcoreRepo.getByPublicId(db, input.sessionPublicId);
    if (session?.boardId !== board.id || session.userId !== input.userId)
      throw new NotFoundException(
        `Hardcore session with public ID ${input.sessionPublicId} not found`,
      );
    return { board, session };
  }

  private async getBoard(
    input: { boardPublicId: string; userId: string },
    permission: "board:view" | "board:edit",
  ) {
    const board = await weekRepo.getBoardWeek(db, input.boardPublicId);
    if (!board)
      throw new NotFoundException(
        `Board with public ID ${input.boardPublicId} not found`,
      );
    await assertPermission(db, input.userId, board.workspaceId, permission);
    await assertBoardAccess(db, input.userId, board);
    return board;
  }
}

/**
 * The week report from the sessions of this week and the one before. Kept
 * apart from the service so it can be tested without a database.
 */
export const weekReport = (input: {
  sessions: HardcoreSessionRow[];
  weekStart: string;
  timeZone: string;
}) => {
  const weekEnd = addDays(input.weekStart, 6);
  const inWeek = (date: string) => date >= input.weekStart && date <= weekEnd;
  const current = input.sessions.filter((session) => inWeek(session.date));
  const previous = input.sessions.filter(
    (session) => session.date < input.weekStart,
  );

  const byTrigger = { behind: 0, yesterday: 0, evening: 0 };
  const byWeekday = [0, 0, 0, 0, 0, 0, 0];
  const hours = new Map<number, number>();
  for (const session of current) {
    byTrigger[session.trigger] += 1;
    const weekday = getIsoWeekday(session.date) - 1;
    byWeekday[weekday] = (byWeekday[weekday] ?? 0) + 1;
    const hour = Number(
      getZonedTime(session.startedAt, input.timeZone).slice(0, 2),
    );
    hours.set(hour, (hours.get(hour) ?? 0) + 1);
  }

  const released = current.filter((session) => session.releasedAt);
  const averageMinutesToRelease = released.length
    ? Math.round(
        released.reduce(
          (sum, session) =>
            sum +
            ((session.releasedAt?.getTime() ?? 0) -
              session.startedAt.getTime()) /
              60_000,
          0,
        ) / released.length,
      )
    : null;

  const countReasons = (sessions: HardcoreSessionRow[]) => {
    const counts = new Map<DelayReason, number>();
    for (const session of sessions)
      for (const item of session.reasons)
        counts.set(item.reason, (counts.get(item.reason) ?? 0) + 1);
    return counts;
  };
  const now = countReasons(current);
  const before = countReasons(previous);
  const reasons = delayReasons
    .map((reason) => ({
      reason,
      count: now.get(reason) ?? 0,
      previous: before.get(reason) ?? 0,
    }))
    .filter((item) => item.count || item.previous)
    .sort((a, b) => b.count - a.count || b.previous - a.previous);

  const cards = new Map<
    string,
    {
      publicId: string;
      title: string;
      count: number;
      reasons: Map<DelayReason, number>;
      hasChecklist: boolean;
    }
  >();
  const notes: {
    date: string;
    time: string;
    reason: DelayReason;
    note: string;
    cardTitle: string;
    at: number;
  }[] = [];
  for (const session of current)
    for (const item of session.reasons) {
      const entry = cards.get(item.card.publicId) ?? {
        publicId: item.card.publicId,
        title: item.card.title,
        count: 0,
        reasons: new Map<DelayReason, number>(),
        hasChecklist: item.card.checklists.length > 0,
      };
      entry.count += 1;
      entry.reasons.set(item.reason, (entry.reasons.get(item.reason) ?? 0) + 1);
      cards.set(item.card.publicId, entry);
      if (item.note)
        notes.push({
          date: session.date,
          time: getZonedTime(item.createdAt, input.timeZone),
          reason: item.reason,
          note: item.note,
          cardTitle: item.card.title,
          at: item.createdAt.getTime(),
        });
    }

  return {
    weekStart: input.weekStart,
    weekEnd,
    locks: current.length,
    previousLocks: previous.length,
    byTrigger,
    byWeekday,
    byHour: [...hours.entries()]
      .sort(([a], [b]) => a - b)
      .map(([hour, count]) => ({ hour, count })),
    snoozes: current.filter((session) => session.snoozedAt).length,
    averageMinutesToRelease,
    reasons,
    cards: [...cards.values()]
      .sort((a, b) => b.count - a.count)
      .map((card) => ({
        ...card,
        reasons: [...card.reasons.entries()]
          .sort(([, a], [, b]) => b - a)
          .map(([reason, count]) => ({ reason, count })),
      })),
    notes: notes
      .sort((a, b) => b.at - a.at)
      .map(({ at: _at, ...note }) => note),
  };
};
