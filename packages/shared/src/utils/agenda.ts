/**
 * Planner helpers: zoned times, the method's title format and the day's
 * capacity rules. Shared by the API, the MCP tools and the web app so they
 * agree on what a day looks like.
 */
import { formatDayListName, getZonedDateParts } from "./week";

/** The agenda's visible window and the method's limits. */
export const AGENDA_DAY_START = "07:00";
export const AGENDA_DAY_END = "22:00";
export const DAILY_REVIEW_TIME = "17:45";
export const MAX_CARDS_PER_DAY = 6;
export const MIN_FREE_GAP_MINUTES = 60;
export const DEFAULT_BLOCK_MINUTES = 60;

const pad = (value: number) => String(value).padStart(2, "0");

/** "HH:MM" of `instant` in `timeZone`. */
export const getZonedTime = (instant: Date, timeZone: string) => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "00";
  return `${get("hour")}:${get("minute")}`;
};

export const timeToMinutes = (time: string) => {
  const [hours, minutes] = time.split(":").map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
};

export const minutesToTime = (minutes: number) =>
  `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;

// Minutes `timeZone` is ahead of UTC at `instant`.
const zoneOffsetMinutes = (instant: Date, timeZone: string) => {
  const { date } = getZonedDateParts(instant, timeZone);
  const time = getZonedTime(instant, timeZone);
  const [year, month, day] = date.split("-").map(Number);
  const asUtc = Date.UTC(
    year ?? 1970,
    (month ?? 1) - 1,
    day ?? 1,
    Math.floor(timeToMinutes(time) / 60),
    timeToMinutes(time) % 60,
  );
  return Math.round((asUtc - instant.getTime()) / 60_000);
};

/** The instant a wall-clock date and time happen in `timeZone`. */
export const zonedDateTimeToUtc = (
  date: string,
  time: string,
  timeZone: string,
) => {
  const [year, month, day] = date.split("-").map(Number);
  const minutes = timeToMinutes(time);
  const guess = Date.UTC(
    year ?? 1970,
    (month ?? 1) - 1,
    day ?? 1,
    Math.floor(minutes / 60),
    minutes % 60,
  );
  // Correct twice so a DST edge between the guess and the answer settles.
  let instant = guess - zoneOffsetMinutes(new Date(guess), timeZone) * 60_000;
  instant = guess - zoneOffsetMinutes(new Date(instant), timeZone) * 60_000;
  return new Date(instant);
};

/** [start, end) of a calendar day in `timeZone`. */
export const getZonedDayRange = (date: string, timeZone: string) => {
  const start = zonedDateTimeToUtc(date, "00:00", timeZone);
  const [year, month, day] = date.split("-").map(Number);
  const next = new Date(
    Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + 1),
  )
    .toISOString()
    .slice(0, 10);
  return { start, end: zonedDateTimeToUtc(next, "00:00", timeZone) };
};

// "[Projeto] " then "Ddd DD/MM", then an optional "HH:MM" or "HH:MM–HH:MM".
const TITLE_SCHEDULE = new RegExp(
  String.raw`^(\[[^\]]+\]\s+)?(?:Seg|Ter|Qua|Qui|Sex|S[áa]b|Dom)\s+\d{2}/\d{2}(?:\s+\d{1,2}:\d{2}(?:\s*[–-]\s*\d{1,2}:\d{2})?)?`,
  "u",
);

/**
 * Rewrites the "Ddd DD/MM HH:MM–HH:MM" part of a title that follows the
 * method, e.g. "[Escola] Dom 29/11 10:50–11:50 · Revisar" moved to Monday 9h
 * becomes "[Escola] Seg 30/11 09:00–10:00 · Revisar". Other titles come back
 * unchanged.
 */
export const rescheduleTitle = (
  title: string,
  schedule: { date: string; startTime: string; endTime: string } | null,
) => {
  if (!schedule || !TITLE_SCHEDULE.test(title)) return title;
  return title.replace(
    TITLE_SCHEDULE,
    (_match, project: string | undefined) =>
      `${project ?? ""}${formatDayListName(schedule.date)} ${schedule.startTime}–${schedule.endTime}`,
  );
};

export interface AgendaBlock {
  id: string;
  startAt: Date;
  endAt: Date;
}

export type AgendaWarning = "too-many-cards" | "overlap" | "no-free-hour";

/**
 * The method's checks for one day: more than six cards, overlapping blocks,
 * or no free hour between 07:00 and 22:00. `cardCount` counts the day's cards,
 * scheduled or not.
 */
export const analyseDay = (
  blocks: AgendaBlock[],
  options: { date: string; timeZone: string; cardCount: number },
) => {
  const sorted = [...blocks].sort(
    (a, b) => a.startAt.getTime() - b.startAt.getTime(),
  );

  const overlaps: [string, string][] = [];
  for (let i = 0; i < sorted.length; i++)
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i];
      const b = sorted[j];
      if (!a || !b) continue;
      if (b.startAt.getTime() >= a.endAt.getTime()) break;
      overlaps.push([a.id, b.id]);
    }

  const windowStart = zonedDateTimeToUtc(
    options.date,
    AGENDA_DAY_START,
    options.timeZone,
  ).getTime();
  const windowEnd = zonedDateTimeToUtc(
    options.date,
    AGENDA_DAY_END,
    options.timeZone,
  ).getTime();

  let cursor = windowStart;
  let longestGap = 0;
  let busyMinutes = 0;
  for (const block of sorted) {
    const start = Math.max(block.startAt.getTime(), windowStart);
    const end = Math.min(block.endAt.getTime(), windowEnd);
    if (end <= start) continue;
    longestGap = Math.max(longestGap, start - cursor);
    busyMinutes += (end - Math.max(start, cursor)) / 60_000;
    cursor = Math.max(cursor, end);
  }
  longestGap = Math.max(longestGap, windowEnd - cursor);

  const scheduledMinutes = sorted.reduce(
    (sum, block) =>
      sum + (block.endAt.getTime() - block.startAt.getTime()) / 60_000,
    0,
  );

  const warnings: AgendaWarning[] = [];
  if (options.cardCount > MAX_CARDS_PER_DAY) warnings.push("too-many-cards");
  if (overlaps.length) warnings.push("overlap");
  if (longestGap / 60_000 < MIN_FREE_GAP_MINUTES) warnings.push("no-free-hour");

  return {
    cardCount: options.cardCount,
    scheduledMinutes: Math.round(scheduledMinutes),
    busyMinutes: Math.round(Math.max(busyMinutes, 0)),
    longestFreeMinutes: Math.round(longestGap / 60_000),
    overlaps,
    warnings,
  };
};
