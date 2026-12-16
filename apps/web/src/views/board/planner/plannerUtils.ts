import {
  addDays,
  AGENDA_DAY_START,
  getWeekMonday,
  getZonedDateParts,
  getZonedTime,
  timeToMinutes,
} from "@kan/shared/utils";

import type { BoardCard, BoardList } from "../types";

export const SLOT_MINUTES = 30;
/** Slot heights (px per 30 min) for each zoom step, smallest first. */
export const ZOOM_LEVELS = [20, 28, 44, 64, 96] as const;
export const DEFAULT_ZOOM = 1;
/** Where free time starts counting (07:00): capacity, fits, the free bar. */
export const DAY_START_MINUTES = timeToMinutes(AGENDA_DAY_START);
/**
 * Where the grid starts drawing: 05:00, with dawn, so a block early in the
 * morning has its own place instead of being squeezed at the top.
 */
export const GRID_START_MINUTES = 5 * 60;
/** Past midnight, the grid keeps the day going until 02:00. */
export const NIGHT_MINUTES = 2 * 60;
/**
 * The grid runs to 02:00 of the next day (26:00); capacity checks still use
 * the 07:00–22:00 day.
 */
export const DAY_END_MINUTES = 24 * 60 + NIGHT_MINUTES;
export const SLOT_COUNT = (DAY_END_MINUTES - GRID_START_MINUTES) / SLOT_MINUTES;

export interface PlannerCard extends BoardCard {
  list: Pick<BoardList, "publicId" | "name" | "kind" | "date">;
}

export interface ScheduledCard extends PlannerCard {
  date: string;
  startMinutes: number;
  endMinutes: number;
}

/** Every card on the board with its list, flattened. */
export const flattenCards = (lists: BoardList[]): PlannerCard[] =>
  lists.flatMap((list) =>
    list.cards.map((card) => ({
      ...card,
      list: {
        publicId: list.publicId,
        name: list.name,
        kind: list.kind,
        date: list.date,
      },
    })),
  );

/** Where a scheduled card sits in the board's time zone. */
export const toScheduled = (
  card: PlannerCard,
  timeZone: string,
): ScheduledCard | null => {
  if (!card.startAt || !card.endAt) return null;
  const start = new Date(card.startAt);
  const end = new Date(card.endAt);
  const startDate = getZonedDateParts(start, timeZone).date;
  const endDate = getZonedDateParts(end, timeZone).date;
  let startMinutes = timeToMinutes(getZonedTime(start, timeZone));
  let endMinutes =
    timeToMinutes(getZonedTime(end, timeZone)) +
    (endDate > startDate ? 24 * 60 : 0);
  // 00:00–02:00 belongs to the night before, at the bottom of its column.
  let date = startDate;
  if (startMinutes < NIGHT_MINUTES) {
    date = addDays(startDate, -1);
    startMinutes += 24 * 60;
    endMinutes += 24 * 60;
  }
  return {
    ...card,
    date,
    startMinutes,
    endMinutes: Math.min(endMinutes, DAY_END_MINUTES),
  };
};

/** The days the agenda shows: one, or Monday to Sunday of its week. */
export const visibleDays = (anchor: string, mode: "day" | "week") =>
  mode === "day"
    ? [anchor]
    : Array.from({ length: 7 }, (_, i) => addDays(getWeekMonday(anchor), i));

/**
 * Side-by-side lanes for overlapping blocks in one day: each block gets a lane
 * and the number of lanes in its overlap group.
 */
export const layoutLanes = (cards: ScheduledCard[]) => {
  const sorted = [...cards].sort(
    (a, b) => a.startMinutes - b.startMinutes || b.endMinutes - a.endMinutes,
  );
  const result = new Map<string, { lane: number; lanes: number }>();
  let group: ScheduledCard[] = [];
  let groupEnd = -1;
  let laneEnds: number[] = [];

  const flush = () => {
    const lanes = Math.max(laneEnds.length, 1);
    for (const card of group) {
      const entry = result.get(card.publicId);
      if (entry) entry.lanes = lanes;
    }
    group = [];
    laneEnds = [];
  };

  for (const card of sorted) {
    if (card.startMinutes >= groupEnd) flush();
    let lane = laneEnds.findIndex((end) => end <= card.startMinutes);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(card.endMinutes);
    } else {
      laneEnds[lane] = card.endMinutes;
    }
    result.set(card.publicId, { lane, lanes: 1 });
    group.push(card);
    groupEnd = Math.max(groupEnd, card.endMinutes);
  }
  flush();
  return result;
};

export type UnscheduledGroup =
  "overdue" | "today" | "week" | "inbox" | "backlog";

/**
 * Cards without a slot, in the method's buckets. Done and archived cards are
 * left out; so are lists that aren't days, the inbox or the backlog.
 */
export const groupUnscheduled = (
  cards: PlannerCard[],
  options: { today: string; weekStart: string },
) => {
  const weekEnd = addDays(options.weekStart, 7);
  const groups: Record<UnscheduledGroup, PlannerCard[]> = {
    overdue: [],
    today: [],
    week: [],
    inbox: [],
    backlog: [],
  };
  for (const card of cards) {
    if (card.startAt || card.status === "done") continue;
    const { kind, date } = card.list;
    if (kind === "inbox") groups.inbox.push(card);
    else if (kind === "backlog") groups.backlog.push(card);
    else if (kind === "day" && date) {
      if (date < options.today) groups.overdue.push(card);
      else if (date === options.today) groups.today.push(card);
      else if (date < weekEnd) groups.week.push(card);
    }
  }
  return groups;
};

export const minutesLabel = (minutes: number) => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest}min`;
  return rest ? `${hours}h${String(rest).padStart(2, "0")}` : `${hours}h`;
};

const DAY_TIME_PREFIX =
  /^(seg|ter|qua|qui|sex|s[áa]b|dom)\.?\s+\d{1,2}\/\d{1,2}(\s+\d{1,2}:\d{2}(\s*[–-]\s*\d{1,2}:\d{2})?)?\s*·\s*/i;

/**
 * A planner block's title without what the block already shows: the
 * `[Project]` prefix becomes a chip, and the day and time after it are
 * dropped (the block's position and time line say them). The card's real
 * title is unchanged.
 */
export const splitPlannerTitle = (title: string) => {
  const match = /^\[([^\]]+)\]\s*(.*)$/s.exec(title);
  const project = match?.[1] ?? null;
  const rest = (match?.[2] ?? title).replace(DAY_TIME_PREFIX, "");
  return { project, task: rest || title };
};

const FIT_STEP_MINUTES = 15;
const FIT_DAY_END_MINUTES = 22 * 60;

/** Busy stretches of a day, merged, as [start, end) in minutes. */
const busyRanges = (cards: ScheduledCard[]) => {
  const sorted = cards
    .map((card) => [card.startMinutes, card.endMinutes] as const)
    .sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [start, end] of sorted) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
};

/** Where the free part of a day starts: 07:00, or the next quarter hour today. */
const dayStartFrom = (fromMinutes?: number) =>
  fromMinutes === undefined
    ? DAY_START_MINUTES
    : Math.max(
        DAY_START_MINUTES,
        Math.ceil(fromMinutes / FIT_STEP_MINUTES) * FIT_STEP_MINUTES,
      );

/** Free minutes between 07:00 (or `fromMinutes`) and 22:00. */
export const freeMinutesOf = (cards: ScheduledCard[], fromMinutes?: number) => {
  const start = dayStartFrom(fromMinutes);
  if (start >= FIT_DAY_END_MINUTES) return 0;
  let free = FIT_DAY_END_MINUTES - start;
  for (const [a, b] of busyRanges(cards)) {
    const overlap = Math.min(b, FIT_DAY_END_MINUTES) - Math.max(a, start);
    if (overlap > 0) free -= overlap;
  }
  return Math.max(free, 0);
};

/**
 * The first free stretch of `duration` minutes in a day, between 07:00 (or
 * `fromMinutes`) and 22:00: its start in minutes, or null when none fits.
 */
export const firstFreeSlot = (
  cards: ScheduledCard[],
  duration: number,
  fromMinutes?: number,
) => {
  let cursor = dayStartFrom(fromMinutes);
  for (const [a, b] of busyRanges(cards)) {
    if (b <= cursor) continue;
    if (a - cursor >= duration) break;
    cursor = Math.max(cursor, b);
  }
  return cursor + duration <= FIT_DAY_END_MINUTES ? cursor : null;
};

/**
 * The free stretches of a day where `duration` minutes fit, from
 * `fromMinutes` (the grid's start, or now) to the grid's end, as [start, end).
 */
export const freeGaps = (
  cards: ScheduledCard[],
  duration: number,
  fromMinutes: number = GRID_START_MINUTES,
) => {
  const gaps: [number, number][] = [];
  let cursor =
    Math.ceil(Math.max(fromMinutes, GRID_START_MINUTES) / FIT_STEP_MINUTES) *
    FIT_STEP_MINUTES;
  for (const [a, b] of busyRanges(cards)) {
    if (b <= cursor) continue;
    if (a - cursor >= duration) gaps.push([cursor, a]);
    cursor = Math.max(cursor, b);
  }
  if (DAY_END_MINUTES - cursor >= duration)
    gaps.push([cursor, DAY_END_MINUTES]);
  return gaps;
};

/**
 * Where a block of `duration` minutes lands when dropped at `wanted`: there,
 * if it's free, or else at the nearest free start that holds it (the earlier
 * one on a tie), in 15-minute steps. Null when no free stretch holds it.
 */
export const nearestFreeStart = (
  cards: ScheduledCard[],
  duration: number,
  wanted: number,
  fromMinutes: number = GRID_START_MINUTES,
) => {
  const want = Math.round(wanted / FIT_STEP_MINUTES) * FIT_STEP_MINUTES;
  let best: { start: number; distance: number } | null = null;
  for (const [a, b] of freeGaps(cards, duration, fromMinutes)) {
    const start = Math.min(Math.max(want, a), b - duration);
    const distance = Math.abs(start - want);
    if (!best || distance < best.distance) best = { start, distance };
  }
  return best?.start ?? null;
};
