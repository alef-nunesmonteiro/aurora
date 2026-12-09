/** One day of the routine history: how many were due and how many done. */
export interface RoutineDay {
  date: string;
  due: number;
  done: number;
}

export type DotState = "done" | "today" | "missed" | "rest";

/** Every ten days in a row the flame climbs a level, up to the last. */
export const STREAK_TIER_COUNT = 6;
export const STREAK_MILESTONES = [3, 7, 14, 30, 50, 100, 200, 365];

export const streakTierOf = (days: number) =>
  Math.min(STREAK_TIER_COUNT - 1, Math.floor(Math.max(0, days) / 10));

export const nextMilestone = (days: number) =>
  STREAK_MILESTONES.find((m) => m > days) ?? days + 100;

/** The last milestone reached (0 before the first). */
export const previousMilestone = (days: number) =>
  [0, ...STREAK_MILESTONES].filter((m) => m <= days).pop() ?? 0;

/** 0 = Monday ... 6 = Sunday, for a YYYY-MM-DD day. */
export const weekdayOf = (day: string) =>
  (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;

/**
 * Days in a row with the whole routine done before today: days with nothing
 * due don't break it. Today joins only once everything due is done, which the
 * caller adds, so a check shows at once.
 */
export function countStreak(days: RoutineDay[], today: string) {
  let count = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    const day = days[i];
    if (!day || day.date >= today || day.due === 0) continue;
    if (day.done >= day.due) count++;
    else break;
  }
  return count;
}

/** This week, Monday to Sunday, as dots: done, today, missed or nothing due. */
export function weekDots(
  days: RoutineDay[],
  today: string,
  isTodayComplete: boolean,
): DotState[] {
  const index = days.findIndex((day) => day.date === today);
  const monday = index < 0 ? -1 : index - weekdayOf(today);
  return Array.from({ length: 7 }, (_, i): DotState => {
    if (monday < 0) return i === weekdayOf(today) ? "today" : "rest";
    const day = days[monday + i];
    if (!day || day.date > today) return "rest";
    if (day.date === today) return isTodayComplete ? "done" : "today";
    if (day.due === 0) return "rest";
    return day.done >= day.due ? "done" : "missed";
  });
}

export interface HistoryCell {
  date: string;
  state: "done" | "partial" | "missed" | "rest" | "today" | "future";
  /** The streak as it stood that day. */
  run: number;
}

/** Each day of the history with its state and the streak it reached. */
export function historyCells(days: RoutineDay[], today: string): HistoryCell[] {
  const cells: HistoryCell[] = [];
  let run = 0;
  for (const day of days) {
    let state: HistoryCell["state"];
    if (day.date > today) state = "future";
    else if (day.due === 0) state = "rest";
    else if (day.done >= day.due) {
      run += 1;
      state = "done";
    } else if (day.date === today) state = "today";
    else {
      run = 0;
      state = day.done > 0 ? "partial" : "missed";
    }
    cells.push({ date: day.date, state, run });
  }
  return cells;
}
