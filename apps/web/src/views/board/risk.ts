import { t } from "@lingui/core/macro";

import { getZonedDateParts } from "@kan/shared/utils";

import type { ScheduledCard } from "./planner/plannerUtils";
import { minutesLabel } from "./planner/plannerUtils";

/** High: it is already slipping. Medium: it will, unless something changes. */
export type RiskLevel = "high" | "medium";

export interface RiskReason {
  level: RiskLevel;
  label: string;
}

export interface CardRisk {
  level: RiskLevel;
  reasons: RiskReason[];
}

export interface RiskClock {
  /** The board's today, YYYY-MM-DD. */
  today: string;
  /** Minutes since midnight in the board's time zone. */
  minutes: number;
  timeZone: string;
}

/** The day's capacity ends here, like the planner's warnings (22:00). */
const DAY_CLOSE_MINUTES = 22 * 60;
/** A checklist step needs at least this long. */
const MINUTES_PER_STEP = 5;

const worst = (reasons: RiskReason[]): CardRisk | null =>
  reasons.length
    ? {
        level: reasons.some((reason) => reason.level === "high")
          ? "high"
          : "medium",
        reasons,
      }
    : null;

/**
 * Why a planned card is at risk of not getting done: its deadline is gone or
 * is today, its time slot passed undone, it keeps being postponed, or the
 * time left can't fit its remaining steps. Done cards are never at risk.
 */
export const cardRisk = (
  card: ScheduledCard,
  clock: RiskClock,
): CardRisk | null => {
  if (card.status === "done") return null;
  const reasons: RiskReason[] = [];

  if (card.dueDate) {
    const due = new Date(card.dueDate);
    if (due.getTime() < Date.now())
      reasons.push({ level: "high", label: t`Deadline passed` });
    else if (getZonedDateParts(due, clock.timeZone).date === clock.today)
      reasons.push({ level: "medium", label: t`Due today` });
  }

  const slotPassed =
    card.date < clock.today ||
    (card.date === clock.today && card.endMinutes <= clock.minutes);
  if (slotPassed)
    reasons.push({ level: "high", label: t`Its time passed undone` });

  if (card.postponedCount >= 2)
    reasons.push({
      level: card.postponedCount >= 3 ? "high" : "medium",
      label: t`Postponed ${card.postponedCount}x`,
    });

  const stepsLeft =
    (card.summary?.checklistItemCount ?? 0) -
    (card.summary?.completedChecklistItemCount ?? 0);
  const isLive =
    card.date === clock.today &&
    clock.minutes >= card.startMinutes &&
    clock.minutes < card.endMinutes;
  const minutesLeft = card.endMinutes - clock.minutes;
  if (isLive && stepsLeft > 0 && minutesLeft < stepsLeft * MINUTES_PER_STEP)
    reasons.push({
      level: "medium",
      label: t`${stepsLeft} steps left in ${minutesLabel(minutesLeft)}`,
    });

  return worst(reasons);
};

/**
 * Whether today's undone plan still fits before the day closes: what's left
 * of the blocks ahead, plus the ones left behind, against the time to 22:00.
 */
export const dayRisk = (
  blocks: ScheduledCard[],
  minutes: number,
): RiskReason | null => {
  const needed = blocks
    .filter((card) => card.status !== "done")
    .reduce(
      (sum, card) =>
        sum +
        (card.endMinutes <= minutes
          ? card.endMinutes - card.startMinutes
          : card.endMinutes - Math.max(card.startMinutes, minutes)),
      0,
    );
  const available = Math.max(0, DAY_CLOSE_MINUTES - minutes);
  if (needed <= available || needed === 0) return null;
  return {
    level: "high",
    label: t`Doesn't fit today: ${minutesLabel(needed)} of work, ${minutesLabel(available)} until 22:00`,
  };
};

export const RISK_COLOUR: Record<RiskLevel, string> = {
  high: "#ff453a",
  medium: "#ff9f0a",
};
