import type { BoardView } from "../components/ViewToggle";
import type { PlannerCard, ScheduledCard } from "../planner/plannerUtils";
import { toScheduled } from "../planner/plannerUtils";

/** Where the block stands against the clock. */
export type BlockState = "live" | "late" | "soon";

export interface CurrentBlock {
  card: ScheduledCard;
  state: BlockState;
}

/** Where the island sits: over the board, beside the bottom island, or in it. */
export type IslandPlacement = "top" | "docked" | "merged";

/** Width the docked island needs beside the bottom island, gap included. */
export const DOCKED_WIDTH = 252;

/** Today's scheduled cards, earliest first. */
export const todayBlocks = (
  cards: PlannerCard[],
  timeZone: string,
  today: string,
): ScheduledCard[] =>
  cards
    .map((card) => toScheduled(card, timeZone))
    .filter((card): card is ScheduledCard => card?.date === today)
    .sort((a, b) => a.startMinutes - b.startMinutes);

/**
 * The block to show now: the one in progress, else the first one left behind
 * undone, else the next one. Done cards never count.
 */
export const currentBlock = (
  blocks: ScheduledCard[],
  minutes: number,
): CurrentBlock | null => {
  const pending = blocks.filter((card) => card.status !== "done");
  const live = pending.find(
    (card) => minutes >= card.startMinutes && minutes < card.endMinutes,
  );
  if (live) return { card: live, state: "live" };
  const late = pending.find((card) => card.endMinutes <= minutes);
  if (late) return { card: late, state: "late" };
  const soon = pending.find((card) => card.startMinutes > minutes);
  return soon ? { card: soon, state: "soon" } : null;
};

/** How far the clock is through a block, 0 to 1. */
export const blockProgress = (card: ScheduledCard, minutes: number) =>
  Math.min(
    1,
    Math.max(
      0,
      (minutes - card.startMinutes) / (card.endMinutes - card.startMinutes),
    ),
  );

/**
 * The day strip's span: half an hour either side of today's blocks and the
 * clock, on the half hour. An empty day shows 08:00 to 18:00.
 */
export const rulerRange = (
  blocks: ScheduledCard[],
  minutes: number,
): [number, number] => {
  const edges = blocks.flatMap((card) => [card.startMinutes, card.endMinutes]);
  if (!edges.length) return [Math.min(480, minutes), Math.max(1080, minutes)];
  const from = Math.min(...edges, minutes) - 30;
  const to = Math.max(...edges, minutes) + 30;
  return [
    Math.max(0, Math.floor(from / 30) * 30),
    Math.min(26 * 60, Math.ceil(to / 30) * 30),
  ];
};

/**
 * Where the island goes. Over the board when the board has the screen to
 * itself; beside the bottom island when something shares it; inside the
 * bottom island when there's no room beside it.
 */
export const islandPlacement = (input: {
  view: BoardView | null;
  hasSidePanel: boolean;
  viewportWidth: number;
  bottomBarWidth: number;
}): IslandPlacement => {
  const roomBeside = (input.viewportWidth - input.bottomBarWidth) / 2;
  if (roomBeside < DOCKED_WIDTH) return "merged";
  return input.view === "board" && !input.hasSidePanel ? "top" : "docked";
};

/** The first line of a card's description as plain text: what gets delivered. */
export const firstLine = (html: string | null | undefined) => {
  if (!html) return null;
  const text = html
    .replace(/<(br|\/p|\/li|\/h\d|\/div)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
  return (
    text
      .split("\n")
      .map((line) => line.trim())
      .find(Boolean) ?? null
  );
};

interface StepCard {
  status: string;
  summary?: {
    checklistItemCount: number;
    completedChecklistItemCount: number;
  } | null;
}

/**
 * Steps done across cards. A card's subtasks are its steps; a card without
 * any is one step. A delivered card counts all of its steps as done.
 */
export const stepsProgress = (cards: StepCard[]) => {
  let total = 0;
  let done = 0;
  for (const card of cards) {
    const count = card.summary?.checklistItemCount ?? 0;
    const completed = card.summary?.completedChecklistItemCount ?? 0;
    const steps = Math.max(count, 1);
    total += steps;
    done += card.status === "done" ? steps : count ? completed : 0;
  }
  return { done, total, share: total ? done / total : 0 };
};

/** One day of the routine: how many were due and how many got done. */
export interface RoutineDay {
  date: string;
  due: number;
  done: number;
}

/** Share of the routine done on a day, or null when nothing was due. */
export const dayShare = (day: RoutineDay | undefined) =>
  day && day.due > 0 ? Math.min(1, day.done / day.due) : null;

/** The grid's shade for a day: 0 for none done, up to 4 for all of it. */
export const shadeLevel = (share: number) =>
  share <= 0 ? 0 : share < 0.3 ? 1 : share < 0.55 ? 2 : share < 0.8 ? 3 : 4;

/**
 * The weekdays the routine goes best and worst, by its average share. Days
 * start on Monday, as the API lays them out; today is left out until it ends.
 * Null until two weekdays have something to compare.
 */
export const weekdayStrength = (days: RoutineDay[], today: string) => {
  const sums = Array.from({ length: 7 }, () => ({ share: 0, count: 0 }));
  days.forEach((day, index) => {
    const share = dayShare(day);
    const entry = sums[index % 7];
    if (share === null || day.date >= today || !entry) return;
    entry.share += share;
    entry.count += 1;
  });
  const averages = sums.flatMap((entry, weekday) =>
    entry.count ? [{ weekday, share: entry.share / entry.count }] : [],
  );
  if (averages.length < 2) return null;
  const sorted = [...averages].sort((a, b) => b.share - a.share);
  const best = sorted[0];
  const worst = sorted[sorted.length - 1];
  if (!best || !worst || best.share === worst.share) return null;
  return { best, worst };
};

/** This device's day for an instant, YYYY-MM-DD, as the lock-in log keeps. */
export const deviceDay = (instant: number) => {
  const date = new Date(instant);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

/** Lock-in minutes per day on this device. */
export const focusByDay = (log: { endedAt: number; focusedMs: number }[]) => {
  const minutes: Record<string, number> = {};
  for (const record of log) {
    const day = deviceDay(record.endedAt);
    minutes[day] = (minutes[day] ?? 0) + record.focusedMs / 60_000;
  }
  return minutes;
};

/** Scheduled cards grouped by their day in the board's time zone. */
export const scheduledByDay = (cards: PlannerCard[], timeZone: string) => {
  const byDay = new Map<string, ScheduledCard[]>();
  for (const card of cards) {
    const scheduled = toScheduled(card, timeZone);
    if (!scheduled) continue;
    byDay.set(scheduled.date, [
      ...(byDay.get(scheduled.date) ?? []),
      scheduled,
    ]);
  }
  return byDay;
};

/** A day's three rings, 0-1: its cards delivered, its routine, its focus. */
export const dayRings = (input: {
  cards: { status: string }[];
  routine: RoutineDay | undefined;
  focusMinutes: number;
  focusGoal: number;
}) => ({
  deliveries: input.cards.length
    ? input.cards.filter((card) => card.status === "done").length /
      input.cards.length
    : 0,
  routine: dayShare(input.routine) ?? 0,
  focus:
    input.focusGoal > 0 ? Math.min(1, input.focusMinutes / input.focusGoal) : 0,
});

/**
 * A block whose time is over and that's still open: it needs a decision.
 * Ongoing cards never count.
 */
export const isLate = (card: ScheduledCard, minutes: number) =>
  card.status !== "done" && !card.isOngoing && card.endMinutes <= minutes;
