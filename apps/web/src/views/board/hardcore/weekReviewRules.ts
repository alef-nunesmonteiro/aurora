import type { HardcoreWeekDtoOutput } from "@kan/api-client";
import { timeToMinutes } from "@kan/shared/utils";

import { splitPlannerTitle } from "../planner/plannerUtils";

type Week = HardcoreWeekDtoOutput;
type Reason = Week["reasons"][number]["reason"];

/** The routine that opens the week review: "Revisar e planejar a semana". */
export const isWeekReviewRoutine = (name: string) =>
  /semana|week/i.test(name) && /revis|planej|review|plan/i.test(name);

/**
 * The week review routine due now: due today, its time already passed (or
 * no time set) and not done yet.
 */
export const dueWeekReview = <
  R extends { name: string; time: string | null; done: boolean },
>(
  routines: R[],
  minutes: number,
): R | null =>
  routines.find(
    (routine) =>
      isWeekReviewRoutine(routine.name) &&
      !routine.done &&
      (!routine.time || timeToMinutes(routine.time) <= minutes),
  ) ?? null;

export type WeekSuggestion =
  | { kind: "checklist"; count: number }
  | { kind: "more_time"; project: string | null; count: number }
  | { kind: "lighter_day"; weekday: number; count: number }
  | { kind: "rest"; count: number };

/**
 * What to change next week, from what made this one late: each suggestion
 * needs the pattern to show up at least twice.
 */
export const weekSuggestions = (week: Week): WeekSuggestion[] => {
  const out: WeekSuggestion[] = [];
  const count = (reason: Reason) =>
    week.reasons.find((item) => item.reason === reason)?.count ?? 0;

  // "Travei" on cards with no checklist: break them into steps first.
  const stuckWithoutChecklist = week.cards.filter(
    (card) =>
      !card.hasChecklist &&
      card.reasons.some((item) => item.reason === "got_stuck"),
  ).length;
  if (count("got_stuck") >= 2 && stuckWithoutChecklist > 0)
    out.push({ kind: "checklist", count: count("got_stuck") });

  // Underestimated: more time for the project it happens most on.
  if (count("underestimated") >= 2) {
    const byProject = new Map<string | null, number>();
    for (const card of week.cards) {
      const times =
        card.reasons.find((item) => item.reason === "underestimated")?.count ??
        0;
      if (!times) continue;
      const { project } = splitPlannerTitle(card.title);
      const key = project ?? null;
      byProject.set(key, (byProject.get(key) ?? 0) + times);
    }
    const [project, times] = [...byProject.entries()].sort(
      (a, b) => b[1] - a[1],
    )[0] ?? [null, 0];
    out.push({
      kind: "more_time",
      project: times >= 2 ? project : null,
      count: count("underestimated"),
    });
  }

  // The weekday it locked most, when it locked there at least twice.
  const most = Math.max(...week.byWeekday);
  if (most >= 2)
    out.push({
      kind: "lighter_day",
      weekday: week.byWeekday.indexOf(most),
      count: most,
    });

  if (count("tired") >= 2) out.push({ kind: "rest", count: count("tired") });
  return out;
};

/** The reason that grew most since last week, if any grew. */
export const risingReason = (week: Week) => {
  const grew = week.reasons
    .filter((item) => item.count > item.previous)
    .sort((a, b) => b.count - b.previous - (a.count - a.previous));
  return grew[0] ?? null;
};
