import type { ScheduledCard } from "../planner/plannerUtils";
import { isLate } from "../today/today";

export type HardcoreTrigger = "behind" | "yesterday" | "evening";

/** The workday the 70% is measured on: 08:00 to 18:00. */
export const WORKDAY_START = 8 * 60;
export const WORKDAY_END = 18 * 60;
/** Past this share of the workday, under half done locks the app. */
export const BEHIND_SHARE = 0.7;
/** This many cards past their time, none done, also locks it. */
export const LATE_CARDS = 3;

export interface HardcoreDayState {
  /** The day was closed: it never locks. */
  dayClosed: boolean;
  /** The day before was closed: "yesterday" never locks. */
  yesterdayClosed: boolean;
  /** Triggers that already locked today: each locks once a day. */
  usedTriggers: HardcoreTrigger[];
}

/**
 * Whether Hardcore Mode should lock the app now, and why.
 *
 * - yesterday: cards planned for yesterday were left undone, and yesterday
 *   wasn't closed. Checked first, as the app opens.
 * - evening: from 18:00, with cards of today still late.
 * - behind: past 70% of the workday with under half of today's cards done,
 *   or 3 cards past their time with none of them done.
 */
export const hardcoreTrigger = (input: {
  blocks: ScheduledCard[];
  minutes: number;
  yesterdayLate: number;
  state: HardcoreDayState;
}): HardcoreTrigger | null => {
  const { state } = input;
  if (state.dayClosed) return null;
  const free = (trigger: HardcoreTrigger) =>
    !state.usedTriggers.includes(trigger);

  if (free("yesterday") && !state.yesterdayClosed && input.yesterdayLate > 0)
    return "yesterday";

  const late = lateCards(input.blocks, input.minutes);
  if (input.minutes >= WORKDAY_END)
    return free("evening") && late.length ? "evening" : null;

  if (!free("behind")) return null;
  const total = input.blocks.length;
  const done = input.blocks.filter((card) => card.status === "done").length;
  const pastShare =
    input.minutes >=
    WORKDAY_START + BEHIND_SHARE * (WORKDAY_END - WORKDAY_START);
  if (pastShare && total > 0 && done < total / 2 && late.length)
    return "behind";
  if (late.length >= LATE_CARDS && done === 0) return "behind";
  return null;
};

/** Today's cards past their time and not done, earliest first. */
export const lateCards = (blocks: ScheduledCard[], minutes: number) =>
  blocks.filter((card) => isLate(card, minutes));

/**
 * The next free slots from now for the cards kept for today, in order: each
 * starts on the next quarter after the clock or the previous one, avoiding
 * the day's other blocks. Returns null for a card that doesn't fit before
 * `dayEnd`.
 */
export const nextSlots = (input: {
  durations: number[];
  minutes: number;
  busy: { startMinutes: number; endMinutes: number }[];
  dayEnd?: number;
}): ({ startMinutes: number; endMinutes: number } | null)[] => {
  const dayEnd = input.dayEnd ?? 24 * 60;
  const busy = [...input.busy].sort((a, b) => a.startMinutes - b.startMinutes);
  let cursor = Math.ceil(input.minutes / 15) * 15;
  return input.durations.map((duration) => {
    for (;;) {
      const clash = busy.find(
        (block) =>
          block.startMinutes < cursor + duration && block.endMinutes > cursor,
      );
      if (!clash) break;
      cursor = Math.ceil(clash.endMinutes / 15) * 15;
    }
    if (cursor + duration > dayEnd) return null;
    const slot = { startMinutes: cursor, endMinutes: cursor + duration };
    busy.push(slot);
    cursor = slot.endMinutes;
    return slot;
  });
};
