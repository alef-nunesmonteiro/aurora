import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import * as routineRepo from "@kan/db/repository/routine.repo";
import * as weekRepo from "@kan/db/repository/week.repo";
import {
  assertBoardAccess,
  assertPermission,
} from "@kan/server/utils/permissions";
import { addDays, getWeekMonday, getZonedToday } from "@kan/shared/utils";

import { publishBoardChange } from "../../common/realtime.js";
import { db } from "../../common/session.util.js";

type Routine = Awaited<ReturnType<typeof routineRepo.listForBoard>>[number];

/** How far back the routine's history goes, and the grid with it. */
const HISTORY_WEEKS = 12;
/** The recent scheduled days a routine is judged on. */
const RECENT_OCCURRENCES = 12;
/** Missed on this share of them, it's worth asking whether it still fits. */
const NEGLECTED_SHARE = 0.6;
const NEGLECTED_MIN_OCCURRENCES = 5;
/** A weekday it's done on at least this often counts as one it fits. */
const USUAL_SHARE = 0.5;

/** 0 = Monday ... 6 = Sunday, for a YYYY-MM-DD day. */
const weekdayOf = (date: string) =>
  (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;

/**
 * Routines: things done on set weekdays, checked off by day. Streaks count
 * scheduled days only, so a rest day never breaks one.
 */
@Injectable()
export class RoutineService {
  async list(input: { boardPublicId: string; userId: string }) {
    const board = await this.getBoard(input, "board:view");
    const today = getZonedToday(new Date(), board.timezone);
    const routines = await routineRepo.listForBoard(db, {
      boardId: board.id,
      fromDate: addDays(today, -7 * HISTORY_WEEKS),
    });
    const stats = routines.map((routine) =>
      this.withStats(routine, today, board.timezone),
    );
    const days = this.historyDays(stats, today);
    return {
      today,
      timezone: board.timezone,
      routines: stats,
      days,
      dayStreak: this.dayStreak(days, today),
    };
  }

  /**
   * Each day of the last twelve weeks, Monday to Sunday: how many routines
   * were due and how many of them got done. A routine counts from its first
   * day; days still to come are left at nothing due.
   */
  private historyDays(
    routines: { weekdays: number[]; startsOn: string; checks: string[] }[],
    today: string,
  ) {
    const from = addDays(getWeekMonday(today), -7 * (HISTORY_WEEKS - 1));
    const checks = routines.map((routine) => new Set(routine.checks));
    return Array.from({ length: HISTORY_WEEKS * 7 }, (_, i) => {
      const date = addDays(from, i);
      let due = 0;
      let done = 0;
      if (date <= today)
        routines.forEach((routine, index) => {
          if (date < routine.startsOn) return;
          if (!routine.weekdays.includes(weekdayOf(date))) return;
          due += 1;
          if (checks[index]?.has(date)) done += 1;
        });
      return { date, due, done };
    });
  }

  /**
   * Days in a row with the whole routine done. A day with nothing due is
   * skipped, and today only counts once it's complete.
   */
  private dayStreak(
    days: { date: string; due: number; done: number }[],
    today: string,
  ) {
    const counted = days.filter((day) => day.date <= today && day.due > 0);
    const isComplete = (day: { due: number; done: number }) =>
      day.done >= day.due;

    let count = 0;
    for (let i = counted.length - 1; i >= 0; i -= 1) {
      const day = counted[i];
      if (!day) break;
      if (isComplete(day)) count += 1;
      else if (day.date !== today) break;
    }

    let best = 0;
    let run = 0;
    for (const day of counted) {
      if (isComplete(day)) best = Math.max(best, (run += 1));
      else if (day.date !== today) run = 0;
    }
    return { count, best: Math.max(best, count) };
  }

  async create(input: {
    boardPublicId: string;
    userId: string;
    name: string;
    project?: string | null;
    weekdays: number[];
    time?: string | null;
    note?: string | null;
  }) {
    const board = await this.getBoard(input, "board:edit");
    const routine = await routineRepo.create(db, {
      boardId: board.id,
      name: input.name.trim(),
      project: input.project?.trim() || null,
      weekdays: [...new Set(input.weekdays)].sort(),
      time: input.time ?? null,
      note: input.note ?? null,
      createdBy: input.userId,
    });
    if (!routine) throw new BadRequestException("Unable to create the routine");
    publishBoardChange(board.id);
    const today = getZonedToday(new Date(), board.timezone);
    return this.withStats({ ...routine, checks: [] }, today, board.timezone);
  }

  async update(input: {
    boardPublicId: string;
    routinePublicId: string;
    userId: string;
    name?: string;
    project?: string | null;
    weekdays?: number[];
    time?: string | null;
    note?: string | null;
  }) {
    const { routine, board } = await this.getRoutine(input, "board:edit");
    await routineRepo.update(db, routine.id, {
      ...(input.name !== undefined && { name: input.name.trim() }),
      ...(input.project !== undefined && {
        project: input.project?.trim() || null,
      }),
      ...(input.weekdays !== undefined && {
        weekdays: [...new Set(input.weekdays)].sort(),
      }),
      ...(input.time !== undefined && { time: input.time }),
      ...(input.note !== undefined && { note: input.note }),
    });
    publishBoardChange(board.id);
    return { success: true };
  }

  async reorder(input: {
    boardPublicId: string;
    userId: string;
    publicIds: string[];
  }) {
    const board = await this.getBoard(input, "board:edit");
    await routineRepo.setOrder(db, {
      boardId: board.id,
      publicIds: input.publicIds,
    });
    publishBoardChange(board.id);
    return { success: true };
  }

  async remove(input: {
    boardPublicId: string;
    routinePublicId: string;
    userId: string;
  }) {
    const { routine, board } = await this.getRoutine(input, "board:edit");
    await routineRepo.softDelete(db, routine.id);
    publishBoardChange(board.id);
    return { success: true };
  }

  async check(input: {
    boardPublicId: string;
    routinePublicId: string;
    date: string;
    done: boolean;
    userId: string;
  }) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date))
      throw new BadRequestException("The date must be YYYY-MM-DD");
    const { routine, board } = await this.getRoutine(input, "board:view");
    const today = getZonedToday(new Date(), board.timezone);
    if (input.date > today)
      throw new BadRequestException("A future day can't be checked off");
    await routineRepo.setCheck(db, {
      routineId: routine.id,
      date: input.date,
      done: input.done,
    });
    publishBoardChange(board.id);
    return { success: true };
  }

  private withStats(
    routine: Omit<Routine, "checks"> & { checks: string[] },
    today: string,
    timezone: string,
  ) {
    const done = new Set(routine.checks);
    // The routine counts from the day it was created, or from its oldest
    // check when it was adopted from cards that already repeated.
    const startsOn =
      [
        getZonedToday(routine.createdAt, timezone),
        ...routine.checks,
      ].sort()[0] ?? today;
    const isScheduled = (date: string) =>
      routine.weekdays.includes(weekdayOf(date));

    // Back from today; today only counts once it's done.
    let streak = 0;
    for (let i = 0; i < 84; i += 1) {
      const date = addDays(today, -i);
      if (date < startsOn) break;
      if (!isScheduled(date)) continue;
      if (done.has(date)) streak += 1;
      else if (date !== today) break;
    }

    let scheduled = 0;
    let doneScheduled = 0;
    for (let i = 0; i < 28; i += 1) {
      const date = addDays(today, -i);
      if (date < startsOn) break;
      if (!isScheduled(date)) continue;
      if (date === today && !done.has(date)) continue;
      scheduled += 1;
      if (done.has(date)) doneScheduled += 1;
    }

    // Its last scheduled days, today only once done: how often it was
    // missed, and the weekdays it actually gets done on.
    let occurrences = 0;
    let missed = 0;
    const byWeekday = new Map<number, { due: number; done: number }>();
    for (let i = 0; i < 7 * HISTORY_WEEKS; i += 1) {
      const date = addDays(today, -i);
      if (date < startsOn) break;
      if (!isScheduled(date)) continue;
      if (date === today && !done.has(date)) continue;
      const entry = byWeekday.get(weekdayOf(date)) ?? { due: 0, done: 0 };
      entry.due += 1;
      if (done.has(date)) entry.done += 1;
      byWeekday.set(weekdayOf(date), entry);
      if (occurrences < RECENT_OCCURRENCES) {
        occurrences += 1;
        if (!done.has(date)) missed += 1;
      }
    }
    const usual = routine.weekdays
      .filter((weekday) => {
        const entry = byWeekday.get(weekday);
        return !!entry && entry.done / entry.due >= USUAL_SHARE;
      })
      .sort((a, b) => a - b);
    const suggestedWeekdays =
      usual.length > 0 && usual.length < routine.weekdays.length ? usual : null;

    return {
      publicId: routine.publicId,
      name: routine.name,
      project: routine.project,
      weekdays: routine.weekdays,
      time: routine.time,
      note: routine.note,
      checks: [...done].sort(),
      startsOn,
      isDueToday: isScheduled(today),
      isDoneToday: done.has(today),
      streak,
      rate: scheduled ? doneScheduled / scheduled : 0,
      occurrences,
      missed,
      isNeglected:
        isScheduled(today) &&
        occurrences >= NEGLECTED_MIN_OCCURRENCES &&
        missed / occurrences >= NEGLECTED_SHARE,
      suggestedWeekdays,
    };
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

  private async getRoutine(
    input: { boardPublicId: string; routinePublicId: string; userId: string },
    permission: "board:view" | "board:edit",
  ) {
    const board = await this.getBoard(input, permission);
    const routine = await routineRepo.getByPublicId(db, input.routinePublicId);
    if (routine?.boardId !== board.id)
      throw new NotFoundException(
        `Routine with public ID ${input.routinePublicId} not found`,
      );
    return { board, routine };
  }
}
