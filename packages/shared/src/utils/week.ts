/**
 * Week planner dates. Every date here is a calendar date string (YYYY-MM-DD)
 * in the board's time zone, so no Date arithmetic crosses a DST or zone edge.
 */

/** The week turns over at Sunday 20:00 in the board's time zone. */
export const WEEK_ROLLOVER_HOUR = 20;

const DAY_ABBREVIATIONS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

export const isValidTimeZone = (timeZone: string) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
};

/** The calendar date and hour of `instant` in `timeZone`. */
export const getZonedDateParts = (instant: Date, timeZone: string) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "00";

  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    hour: Number(get("hour")),
  };
};

const toUtc = (date: string) => {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));
};

export const addDays = (date: string, days: number) => {
  const utc = toUtc(date);
  utc.setUTCDate(utc.getUTCDate() + days);
  return utc.toISOString().slice(0, 10);
};

/** ISO weekday: 1 = Monday … 7 = Sunday. */
export const getIsoWeekday = (date: string) => {
  const day = toUtc(date).getUTCDay();
  return day === 0 ? 7 : day;
};

export const getWeekMonday = (date: string) =>
  addDays(date, 1 - getIsoWeekday(date));

/** Today's date in `timeZone`. */
export const getZonedToday = (now: Date, timeZone: string) =>
  getZonedDateParts(now, timeZone).date;

/**
 * Monday of the week the board should show at `now`: the current week, or the
 * next one from Sunday 20:00 onwards.
 */
export const getPlannedWeekMonday = (now: Date, timeZone: string) => {
  const { date, hour } = getZonedDateParts(now, timeZone);
  const monday = getWeekMonday(date);
  return getIsoWeekday(date) === 7 && hour >= WEEK_ROLLOVER_HOUR
    ? addDays(monday, 7)
    : monday;
};

/** The date for ISO `weekday` within the week starting `monday`. */
export const getWeekdayDate = (monday: string, weekday: number) =>
  addDays(monday, weekday - 1);

/** Day list name, e.g. "Seg 30/11". */
export const formatDayListName = (date: string) => {
  const [, month, day] = date.split("-");
  return `${DAY_ABBREVIATIONS[getIsoWeekday(date) - 1]} ${day}/${month}`;
};
