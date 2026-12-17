import { useSyncExternalStore } from "react";

import { isoWeek } from "./lockIn";

/**
 * Rush: up to three cards, in the order the person picks, against a clock
 * they choose. One card at a time; a card only counts once its whole
 * checklist is ticked. Time left on a card carries over to the next.
 */
export interface RushCard {
  publicId: string;
  title: string;
  /** How long it usually takes; splits the time between the cards. */
  minutes: number;
}

export type RushFrom = "island" | "hardcore";

export type RushState =
  | {
      phase: "setup";
      from: RushFrom;
      boardPublicId: string;
      candidates: RushCard[];
      picked: string[];
    }
  | {
      phase: "time";
      from: RushFrom;
      boardPublicId: string;
      candidates: RushCard[];
      picked: string[];
      durationMinutes: number;
    }
  | {
      phase: "run";
      from: RushFrom;
      boardPublicId: string;
      cards: RushCard[];
      durationMinutes: number;
      index: number;
      cardStartedAt: number;
      /** Time left over from the cards before, added to this one. */
      bonusMs: number;
      done: string[];
      skipped: string[];
    }
  | {
      phase: "end";
      from: RushFrom;
      boardPublicId: string;
      cards: RushCard[];
      done: string[];
      skipped: string[];
    };

export const MAX_RUSH_CARDS = 3;
export const RUSH_DURATIONS = [30, 45, 60, 90] as const;
export const RUSH_ENDED_EVENT = "kan:rush-ended";

const STORAGE_KEY = "kan_rush";
const LOG_STORAGE_KEY = "kan_rush-log";
const CHANGE_EVENT = "kan:rush";

let lastRaw: string | null = null;
let lastState: RushState | null = null;

const read = (): RushState | null => {
  let raw: string | null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  // Same text, same object: useSyncExternalStore needs a stable snapshot.
  if (raw === lastRaw) return lastState;
  lastRaw = raw;
  try {
    const parsed = raw ? (JSON.parse(raw) as RushState) : null;
    // A rush belongs to one board; one saved before that is dropped.
    lastState = parsed?.phase && parsed.boardPublicId ? parsed : null;
  } catch {
    lastState = null;
  }
  return lastState;
};

const write = (state: RushState | null) => {
  try {
    if (state) localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private mode: the rush still runs until the page reloads.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
};

const subscribe = (onChange: () => void) => {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
};

const readLog = (): number[] => {
  try {
    const log: unknown = JSON.parse(
      localStorage.getItem(LOG_STORAGE_KEY) ?? "[]",
    );
    return Array.isArray(log) ? (log as number[]) : [];
  } catch {
    return [];
  }
};

/** Rushes started this week, on this device. */
export const rushesThisWeek = (now = new Date()) => {
  const week = isoWeek(now);
  return readLog().filter((at) => isoWeek(new Date(at)) === week).length;
};

/** The days of this week (Monday first) that had a rush. */
export const rushDaysThisWeek = (now = new Date()) => {
  const week = isoWeek(now);
  const days = new Set<number>();
  for (const at of readLog()) {
    const date = new Date(at);
    if (isoWeek(date) === week) days.add((date.getDay() + 6) % 7);
  }
  return days;
};

/** Each card's share of the time, in ms, by how long it usually takes. */
export const rushBudgets = (cards: RushCard[], durationMinutes: number) => {
  const total = cards.reduce((sum, card) => sum + card.minutes, 0) || 1;
  return cards.map(
    (card) => Math.round((durationMinutes * card.minutes) / total) * 60_000,
  );
};

export const useRush = () => {
  const state = useSyncExternalStore(subscribe, read, () => null);

  const open = (
    candidates: RushCard[],
    from: RushFrom,
    boardPublicId: string,
  ) => write({ phase: "setup", from, boardPublicId, candidates, picked: [] });

  const update = (next: RushState) => write(next);

  const start = (
    cards: RushCard[],
    durationMinutes: number,
    from: RushFrom,
    boardPublicId: string,
  ) => {
    try {
      localStorage.setItem(
        LOG_STORAGE_KEY,
        JSON.stringify([...readLog(), Date.now()].slice(-200)),
      );
    } catch {
      // Not counted, still runs.
    }
    write({
      phase: "run",
      from,
      boardPublicId,
      cards,
      durationMinutes,
      index: 0,
      cardStartedAt: Date.now(),
      bonusMs: 0,
      done: [],
      skipped: [],
    });
  };

  const close = () => {
    if (state?.phase === "end" || state?.phase === "run")
      window.dispatchEvent(
        new CustomEvent(RUSH_ENDED_EVENT, {
          detail: { done: state.done, from: state.from },
        }),
      );
    write(null);
  };

  return { state, open, update, start, close };
};
