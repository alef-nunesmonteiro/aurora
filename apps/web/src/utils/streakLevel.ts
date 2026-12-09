import { useSyncExternalStore } from "react";

/**
 * The logo grows with the routine streak: a new look at 10, 20, 50 and 100
 * days in a row. The board's streak sets the level; the logo everywhere else
 * (sidebar, assistant, tab icon) reads it, and it's kept between visits.
 */
export const LOGO_LEVEL_STARTS = [0, 10, 20, 50, 100] as const;

export const logoLevelOf = (days: number) => {
  let level = 0;
  LOGO_LEVEL_STARTS.forEach((start, i) => {
    if (days >= start) level = i;
  });
  return level;
};

const STORAGE_KEY = "aurora.logoLevel";
const listeners = new Set<() => void>();

const read = () => {
  if (typeof window === "undefined") return 0;
  const value = Number(window.localStorage.getItem(STORAGE_KEY));
  return Number.isInteger(value) &&
    value >= 0 &&
    value < LOGO_LEVEL_STARTS.length
    ? value
    : 0;
};

export function setLogoLevel(level: number) {
  if (typeof window === "undefined" || level === read()) return;
  window.localStorage.setItem(STORAGE_KEY, String(level));
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
};

/** The logo's level; 0 on the server and before the first streak. */
export const useLogoLevel = () =>
  useSyncExternalStore(subscribe, read, () => 0);

/** The tab icon for a level: the plain icon, or its grown-up look. */
export const logoIconHref = (level: number) =>
  level > 0 ? `/icon-level-${level}.svg` : "/icon.svg";
