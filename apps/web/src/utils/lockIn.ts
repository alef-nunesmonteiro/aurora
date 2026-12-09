import { useEffect, useState, useSyncExternalStore } from "react";

/**
 * A strict focus session on one card. The app stays locked on the card until
 * it's done or given up; pausing is allowed but every second away is counted.
 */
export interface LockInSession {
  cardPublicId: string;
  startedAt: number;
  durationMinutes: number;
  /** When the current pause began, or null while focusing. */
  pausedAt: number | null;
  /** Time away in earlier pauses. */
  pausedMs: number;
  pauses: number;
}

/** A finished session, kept for the productivity tracker. */
export interface LockInRecord {
  cardPublicId: string;
  startedAt: number;
  endedAt: number;
  plannedMinutes: number;
  focusedMs: number;
  pausedMs: number;
  pauses: number;
  outcome: "completed" | "abandoned";
}

const STORAGE_KEY = "kan_lock-in";
const LOG_STORAGE_KEY = "kan_lock-in-log";
const CHANGE_EVENT = "kan:lock-in";

let lastRaw: string | null = null;
let lastSession: LockInSession | null = null;

const read = (): LockInSession | null => {
  let raw: string | null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  // Same text, same object: useSyncExternalStore needs a stable snapshot.
  if (raw === lastRaw) return lastSession;
  lastRaw = raw;
  try {
    const parsed = raw ? (JSON.parse(raw) as Partial<LockInSession>) : null;
    lastSession = parsed?.cardPublicId
      ? {
          cardPublicId: parsed.cardPublicId,
          startedAt: parsed.startedAt ?? Date.now(),
          durationMinutes: parsed.durationMinutes ?? 25,
          pausedAt: parsed.pausedAt ?? null,
          pausedMs: parsed.pausedMs ?? 0,
          pauses: parsed.pauses ?? 0,
        }
      : null;
  } catch {
    lastSession = null;
  }
  return lastSession;
};

const subscribe = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
};

const write = (session: LockInSession | null) => {
  try {
    if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Without storage the session lives only until the page reloads.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
};

/** Time spent away so far, the current pause included. */
export const awayMs = (session: LockInSession, now = Date.now()) =>
  session.pausedMs + (session.pausedAt ? now - session.pausedAt : 0);

/** Time actually focused so far. */
export const focusedMs = (session: LockInSession, now = Date.now()) =>
  now - session.startedAt - awayMs(session, now);

const appendLog = (record: LockInRecord) => {
  try {
    const log = JSON.parse(
      localStorage.getItem(LOG_STORAGE_KEY) ?? "[]",
    ) as LockInRecord[];
    log.push(record);
    localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(log.slice(-500)));
  } catch {
    // Not kept.
  }
};

/** Sessions finished on this device, newest last. */
export const readLockInLog = (): LockInRecord[] => {
  try {
    return JSON.parse(
      localStorage.getItem(LOG_STORAGE_KEY) ?? "[]",
    ) as LockInRecord[];
  } catch {
    return [];
  }
};

/** The running lock-in, shared by the card panel, the overlay and the island. */
export const useLockIn = () => {
  const session = useSyncExternalStore(subscribe, read, () => null);
  const finish = (outcome: LockInRecord["outcome"]) => {
    const current = read();
    if (!current) return;
    const now = Date.now();
    appendLog({
      cardPublicId: current.cardPublicId,
      startedAt: current.startedAt,
      endedAt: now,
      plannedMinutes: current.durationMinutes,
      focusedMs: focusedMs(current, now),
      pausedMs: awayMs(current, now),
      pauses: current.pauses,
      outcome,
    });
    write(null);
  };
  return {
    session,
    start: (cardPublicId: string, durationMinutes: number) =>
      write({
        cardPublicId,
        startedAt: Date.now(),
        durationMinutes,
        pausedAt: null,
        pausedMs: 0,
        pauses: 0,
      }),
    pause: () => {
      const current = read();
      if (current && !current.pausedAt)
        write({
          ...current,
          pausedAt: Date.now(),
          pauses: current.pauses + 1,
        });
    },
    resume: () => {
      const current = read();
      if (current?.pausedAt)
        write({
          ...current,
          pausedMs: current.pausedMs + Date.now() - current.pausedAt,
          pausedAt: null,
        });
    },
    complete: () => finish("completed"),
    abandon: () => finish("abandoned"),
  };
};

/** Ticks every second while a session runs, for the timers. */
export const useNow = (isRunning: boolean) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!isRunning) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [isRunning]);
  return now;
};

/** "25:00", or "+03:12" once over time. */
export const formatRemaining = (ms: number) => {
  const total = Math.floor(Math.abs(ms) / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  const clock = hours
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${pad(minutes)}:${pad(seconds)}`;
  return ms < 0 ? `+${clock}` : clock;
};

/** ISO 8601 week number, the one calendars show. */
export const isoWeek = (date: Date) => {
  const day = new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
  );
  const weekday = day.getUTCDay() || 7;
  day.setUTCDate(day.getUTCDate() + 4 - weekday);
  const yearStart = new Date(Date.UTC(day.getUTCFullYear(), 0, 1));
  return Math.ceil(
    ((day.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7,
  );
};
