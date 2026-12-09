import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import * as cardRepo from "@kan/db/repository/card.repo";
import * as plannerRepo from "@kan/db/repository/planner.repo";
import * as weekRepo from "@kan/db/repository/week.repo";
import {
  assertBoardAccess,
  assertCanEdit,
  assertPermission,
} from "@kan/server/utils/permissions";
import {
  addDays,
  analyseDay,
  DAILY_REVIEW_TIME,
  getPlannedWeekMonday,
  getWeekMonday,
  getZonedDateParts,
  getZonedDayRange,
  getZonedTime,
  getZonedToday,
  rescheduleTitle,
} from "@kan/shared/utils";

import { publishBoardChange } from "../../common/realtime.js";
import { db } from "../../common/session.util.js";
import { CardService } from "../card/card.service.js";

/** `[Project]` at the start of a title, in the method's format. */
const PROJECT_PREFIX = /^\[([^\]]+)\]/;
/** "Seg 30/11 13:45–14:30 · " after the project, in the method's format. */
const DAY_TIME_PREFIX =
  /^(seg|ter|qua|qui|sex|s[áa]b|dom)\.?\s+\d{1,2}\/\d{1,2}(\s+\d{1,2}:\d{2}(\s*[–-]\s*\d{1,2}:\d{2})?)?\s*·\s*/i;

type Board = NonNullable<Awaited<ReturnType<typeof weekRepo.getBoardWeek>>>;
type DayCard = Awaited<ReturnType<typeof plannerRepo.getDayCards>>[number];

interface CardInput {
  cardPublicId: string;
  userId: string;
  userName: string;
}

/**
 * Time slots for cards. On week-mode boards a slot on another day moves the
 * card to that day's list, and a title in the method's format gets its day and
 * time rewritten to match. Moves and title changes go through CardService, so
 * they log the usual activities and webhooks.
 */
@Injectable()
export class PlannerService {
  constructor(private readonly cardService: CardService) {}

  async schedule(input: CardInput & { startAt: Date; endAt: Date }) {
    const { card, board } = await this.getEditableCard(input);
    const current = await plannerRepo.getSchedule(db, card.id);
    if (!current) throw new NotFoundException(`Card not found`);

    const date = getZonedDateParts(input.startAt, board.timezone).date;
    const startTime = getZonedTime(input.startAt, board.timezone);
    const endTime = getZonedTime(input.endAt, board.timezone);

    const dayList = board.weekMode
      ? board.lists.find((list) => list.kind === "day" && list.date === date)
      : undefined;
    const moveTo =
      dayList && dayList.publicId !== card.listPublicId ? dayList : undefined;
    const title = rescheduleTitle(current.title, { date, startTime, endTime });

    if (moveTo || title !== current.title)
      await this.cardService.update({
        cardPublicId: input.cardPublicId,
        ...(title !== current.title && { title }),
        ...(moveTo && { listPublicId: moveTo.publicId }),
        userId: input.userId,
        userName: input.userName,
      });

    await plannerRepo.setSchedule(db, {
      cardId: card.id,
      startAt: input.startAt,
      endAt: input.endAt,
      userId: input.userId,
      type: current.startAt
        ? "card.updated.schedule.updated"
        : "card.updated.schedule.added",
    });
    publishBoardChange(card.boardId, input.cardPublicId);

    return {
      startAt: input.startAt.toISOString(),
      endAt: input.endAt.toISOString(),
      title,
      list: moveTo
        ? { publicId: moveTo.publicId, name: moveTo.name }
        : { publicId: card.listPublicId, name: card.listName },
    };
  }

  async unschedule(input: CardInput) {
    const { card } = await this.getEditableCard(input);
    const current = await plannerRepo.getSchedule(db, card.id);
    if (!current) throw new NotFoundException(`Card not found`);

    if (current.startAt)
      await plannerRepo.setSchedule(db, {
        cardId: card.id,
        startAt: null,
        endAt: null,
        userId: input.userId,
        type: "card.updated.schedule.removed",
      });
    publishBoardChange(card.boardId, input.cardPublicId);

    return {
      startAt: null,
      endAt: null,
      title: current.title,
      list: { publicId: card.listPublicId, name: card.listName },
    };
  }

  async day(input: { boardPublicId: string; date?: string; userId: string }) {
    const board = await this.getViewableBoard(input);
    const date = input.date ?? getZonedToday(new Date(), board.timezone);
    return this.buildDay(board, date);
  }

  async week(input: {
    boardPublicId: string;
    weekStart?: string;
    userId: string;
  }) {
    const board = await this.getViewableBoard(input);
    const weekStart =
      input.weekStart ?? getPlannedWeekMonday(new Date(), board.timezone);
    const days = await Promise.all(
      Array.from({ length: 7 }, (_, i) =>
        this.buildDay(board, addDays(weekStart, i)),
      ),
    );
    return { weekStart, timezone: board.timezone, days };
  }

  /**
   * How much gets delivered: per project (the `[Project]` title prefix, else
   * the first label), per weekday and per week, plus recurring activities
   * (the same task on three or more days) with how many were done.
   */
  async insights(input: {
    boardPublicId: string;
    weeks: number;
    userId: string;
  }) {
    const board = await this.getViewableBoard(input);
    const timeZone = board.timezone;
    const thisMonday = getWeekMonday(getZonedToday(new Date(), timeZone));
    const from = addDays(thisMonday, -7 * (input.weeks - 1));
    const { start } = getZonedDayRange(from, timeZone);
    const { cards, events } = await plannerRepo.getInsightData(db, {
      boardId: board.id,
      from: start,
    });

    const dayOf = (instant: Date) => getZonedDateParts(instant, timeZone).date;
    const projectOf = (card: (typeof cards)[number]) =>
      PROJECT_PREFIX.exec(card.title)?.[1]?.trim() ?? card.firstLabel ?? "—";
    const byId = new Map(cards.map((card) => [card.id, card]));

    // A card counts once, on its latest delivery, and only if still done.
    const deliveredOn = new Map<number, string>();
    const postponedByCard = new Map<number, number>();
    let postponed = 0;
    let cancelled = 0;
    for (const event of events) {
      if (event.type === "card.postponed") {
        postponed += 1;
        postponedByCard.set(
          event.cardId,
          (postponedByCard.get(event.cardId) ?? 0) + 1,
        );
      } else if (event.type === "card.cancelled") {
        cancelled += 1;
      } else if (byId.get(event.cardId)?.status === "done") {
        const day = dayOf(event.createdAt);
        const previous = deliveredOn.get(event.cardId);
        if (!previous || day > previous) deliveredOn.set(event.cardId, day);
      }
    }

    const projects = new Map<
      string,
      { delivered: number; open: number; postponed: number }
    >();
    for (const card of cards) {
      const name = projectOf(card);
      const entry = projects.get(name) ?? {
        delivered: 0,
        open: 0,
        postponed: 0,
      };
      if (deliveredOn.has(card.id)) entry.delivered += 1;
      if (card.status !== "done") entry.open += 1;
      entry.postponed += postponedByCard.get(card.id) ?? 0;
      projects.set(name, entry);
    }

    const byWeekday = Array.from({ length: 7 }, (_, weekday) => ({
      weekday,
      delivered: 0,
    }));
    const byWeek = Array.from({ length: input.weeks }, (_, i) => ({
      weekStart: addDays(from, i * 7),
      delivered: 0,
      plannedMinutes: 0,
      doneMinutes: 0,
    }));
    // Planned against done: the time blocked out in the planner each week,
    // and how much of it belonged to cards that got done.
    for (const card of cards) {
      if (!card.startAt || !card.endAt) continue;
      const minutes = Math.round(
        (card.endAt.getTime() - card.startAt.getTime()) / 60_000,
      );
      if (minutes <= 0) continue;
      const day = dayOf(card.startAt);
      const week = byWeek.find(
        (entry) => day >= entry.weekStart && day < addDays(entry.weekStart, 7),
      );
      if (!week) continue;
      week.plannedMinutes += minutes;
      if (card.status === "done") week.doneMinutes += minutes;
    }
    const byDay = Array.from({ length: input.weeks * 7 }, (_, i) => ({
      date: addDays(from, i),
      delivered: 0,
    }));
    for (const day of deliveredOn.values()) {
      const dayEntry = byDay.find((entry) => entry.date === day);
      if (dayEntry) dayEntry.delivered += 1;
      const weekday = (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
      const weekdayEntry = byWeekday[weekday];
      if (weekdayEntry) weekdayEntry.delivered += 1;
      const week = byWeek.find(
        (entry) => day >= entry.weekStart && day < addDays(entry.weekStart, 7),
      );
      if (week) week.delivered += 1;
    }

    // Recurring: the same task (title without project, day and time) on
    // three or more different days in the range.
    const groups = new Map<
      string,
      {
        name: string;
        project: string | null;
        days: Map<string, boolean>;
        times: Map<string, number>;
      }
    >();
    for (const card of cards) {
      const when = card.startAt ?? card.dueDate;
      if (!when) continue;
      const day = dayOf(when);
      if (day < from) continue;
      const prefix = PROJECT_PREFIX.exec(card.title);
      const task = card.title
        .slice(prefix?.[0].length ?? 0)
        .trimStart()
        .replace(DAY_TIME_PREFIX, "");
      const key = task.toLowerCase().replace(/\s+/g, " ").trim();
      if (!key) continue;
      const group = groups.get(key) ?? {
        name: task.trim(),
        project: prefix?.[1]?.trim() ?? null,
        days: new Map<string, boolean>(),
        times: new Map<string, number>(),
      };
      if (card.startAt) {
        const time = getZonedTime(card.startAt, timeZone);
        group.times.set(time, (group.times.get(time) ?? 0) + 1);
      }
      group.days.set(
        day,
        (group.days.get(day) ?? false) || card.status === "done",
      );
      groups.set(key, group);
    }
    const routines = [...groups.values()]
      .filter((group) => group.days.size >= 3)
      .map((group) => {
        const occurrences = [...group.days.entries()]
          .map(([date, done]) => ({ date, done }))
          .sort((a, b) => a.date.localeCompare(b.date));
        let streak = 0;
        for (let i = occurrences.length - 1; i >= 0; i -= 1) {
          if (!occurrences[i]?.done) break;
          streak += 1;
        }
        // The start time it's most often scheduled at, if any.
        const [time] = [...group.times.entries()].sort(
          (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
        )[0] ?? [null];
        return {
          name: group.name,
          project: group.project,
          time,
          occurrences,
          doneCount: occurrences.filter((occurrence) => occurrence.done).length,
          streak,
        };
      })
      .sort((a, b) => b.occurrences.length - a.occurrences.length)
      .slice(0, 12);

    // The cards pushed back the most and still not done.
    const mostPostponed = [...postponedByCard.entries()]
      .map(([cardId, count]) => ({ card: byId.get(cardId), count }))
      .filter(
        (entry): entry is { card: (typeof cards)[number]; count: number } =>
          !!entry.card && entry.card.status !== "done" && entry.count > 0,
      )
      .sort((a, b) => b.count - a.count)
      .slice(0, 5)
      .map(({ card, count }) => ({
        publicId: card.publicId,
        title: card.title,
        project: projectOf(card),
        postponed: count,
      }));

    return {
      timezone: timeZone,
      weeks: input.weeks,
      from,
      mostPostponed,
      totals: {
        delivered: deliveredOn.size,
        postponed,
        cancelled,
        open: cards.filter((card) => card.status !== "done").length,
      },
      byProject: [...projects.entries()]
        .map(([name, entry]) => ({ project: name, ...entry }))
        .filter((entry) => entry.delivered + entry.open > 0)
        .sort((a, b) => b.delivered - a.delivered || b.open - a.open),
      byWeekday,
      byWeek,
      byDay,
      routines,
    };
  }

  private async buildDay(board: Board, date: string) {
    const { start, end } = getZonedDayRange(date, board.timezone);
    const dayList = board.lists.find(
      (list) => list.kind === "day" && list.date === date,
    );
    const cards = await plannerRepo.getDayCards(db, {
      boardId: board.id,
      start,
      end,
      dayListId: dayList?.id,
    });

    const inDay = (card: DayCard) =>
      !!card.startAt && card.startAt >= start && card.startAt < end;
    const scheduled = cards.filter(inDay);
    const unscheduled = cards.filter((card) => !card.startAt);

    const capacity = analyseDay(
      scheduled.flatMap((card) =>
        card.startAt && card.endAt
          ? [{ id: card.publicId, startAt: card.startAt, endAt: card.endAt }]
          : [],
      ),
      {
        date,
        timeZone: board.timezone,
        // Scheduled cards plus the day list's cards still without a slot.
        cardCount: scheduled.length + unscheduled.length,
      },
    );

    const toAgendaCard = (card: DayCard) => ({
      publicId: card.publicId,
      title: card.title,
      status: card.status,
      isOngoing: card.isOngoing,
      postponedCount: card.postponedCount,
      startAt: card.startAt?.toISOString() ?? null,
      endAt: card.endAt?.toISOString() ?? null,
      startTime: card.startAt
        ? getZonedTime(card.startAt, board.timezone)
        : null,
      endTime: card.endAt ? getZonedTime(card.endAt, board.timezone) : null,
      list: { publicId: card.list.publicId, name: card.list.name },
      labels: card.labels,
    });

    return {
      date,
      timezone: board.timezone,
      dayList: dayList
        ? { publicId: dayList.publicId, name: dayList.name }
        : null,
      scheduled: scheduled.map(toAgendaCard),
      unscheduled: unscheduled.map(toAgendaCard),
      capacity,
      reviewTime: DAILY_REVIEW_TIME,
    };
  }

  /**
   * The week's report: every card planned for it (in one of its day lists,
   * with a slot in it, or acted on in it), where each one ended up, and the
   * reasons given for postponing or cancelling.
   */
  async weekReport(input: {
    boardPublicId: string;
    weekStart?: string;
    userId: string;
  }) {
    const board = await this.getViewableBoard(input);
    const timeZone = board.timezone;
    const monday =
      input.weekStart ?? getWeekMonday(getZonedToday(new Date(), timeZone));
    const weekDays = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
    const sunday = weekDays[6] ?? monday;
    const { start } = getZonedDayRange(monday, timeZone);
    const { start: end } = getZonedDayRange(addDays(monday, 7), timeZone);
    const data = await plannerRepo.getWeekReportData(db, {
      boardId: board.id,
      start,
      end,
    });

    const listById = new Map(data.lists.map((list) => [list.id, list]));
    const inWeek = (day: string | null | undefined) =>
      !!day && day >= monday && day <= sunday;
    const eventsByCard = new Map<number, typeof data.events>();
    for (const event of data.events)
      (
        eventsByCard.get(event.cardId) ??
        eventsByCard.set(event.cardId, []).get(event.cardId)
      )?.push(event);

    const report = data.cards.flatMap((card) => {
      const list = listById.get(card.listId);
      const events = eventsByCard.get(card.id) ?? [];
      const slotDay = card.startAt
        ? getZonedDateParts(card.startAt, timeZone).date
        : null;
      const listDay =
        list?.kind === "day" && inWeek(list.date) ? list.date : null;
      const day = inWeek(slotDay) ? slotDay : listDay;
      if (!day && !events.length) return [];

      const cancel = events.find((event) => event.type === "card.cancelled");
      if (card.archivedAt && !cancel) return [];
      const postponements = events
        .filter((event) => event.type === "card.postponed")
        .map((event) => ({
          at: event.createdAt.toISOString(),
          from:
            (event.fromListId && listById.get(event.fromListId)?.name) || null,
          to: (event.toListId && listById.get(event.toListId)?.name) || null,
          reason: event.reason ?? null,
        }));
      // Open cards with a time on the agenda are planned, postponed before
      // or not; without one they still wait to be placed.
      const outcome = cancel
        ? ("cancelled" as const)
        : card.status === "done"
          ? ("done" as const)
          : card.startAt
            ? ("scheduled" as const)
            : postponements.length
              ? ("postponed" as const)
              : ("pending" as const);

      return [
        {
          publicId: card.publicId,
          title: card.title,
          status: card.status,
          outcome,
          day: day ?? null,
          listName: list?.name ?? null,
          postponedCount: card.postponedCount,
          postponements,
          cancelReason: cancel?.reason ?? null,
        },
      ];
    });

    const count = (outcome: (typeof report)[number]["outcome"]) =>
      report.filter((card) => card.outcome === outcome).length;

    return {
      timezone: timeZone,
      weekStart: monday,
      weekEnd: sunday,
      totals: {
        planned: report.length,
        done: count("done"),
        postponed: count("postponed"),
        scheduled: count("scheduled"),
        pending: count("pending"),
        cancelled: count("cancelled"),
      },
      days: weekDays.map((date) => {
        const planned = report.filter((card) => card.day === date);
        return {
          date,
          planned: planned.length,
          done: planned.filter((card) => card.outcome === "done").length,
        };
      }),
      cards: report,
    };
  }

  private async getViewableBoard(input: {
    boardPublicId: string;
    userId: string;
  }) {
    const board = await weekRepo.getBoardWeek(db, input.boardPublicId);
    if (!board)
      throw new NotFoundException(
        `Board with public ID ${input.boardPublicId} not found`,
      );
    await assertPermission(db, input.userId, board.workspaceId, "board:view");
    await assertBoardAccess(db, input.userId, board);
    return board;
  }

  private async getEditableCard(input: {
    cardPublicId: string;
    userId: string;
  }) {
    const card = await cardRepo.getWorkspaceAndCardIdByCardPublicId(
      db,
      input.cardPublicId,
    );
    if (!card)
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );

    await assertCanEdit(
      db,
      input.userId,
      card.workspaceId,
      "card:edit",
      card.createdBy,
    );
    await assertBoardAccess(db, input.userId, {
      id: card.boardId,
      workspaceId: card.workspaceId,
      type: card.boardType,
    });

    if (card.archivedAt)
      throw new BadRequestException(
        `The card is archived. Unarchive it before scheduling it.`,
      );

    const board = await weekRepo.getBoardWeek(db, card.boardPublicId);
    if (!board)
      throw new NotFoundException(
        `Board with public ID ${card.boardPublicId} not found`,
      );

    return { card, board };
  }
}
