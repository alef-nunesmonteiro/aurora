import { useSyncExternalStore } from "react";

/**
 * Whether the assistant's column is open. Shared so the board can make room
 * for it (and dim) the way it does for the card drawer.
 */
let isOpen = false;
const listeners = new Set<() => void>();

export const setAssistantOpen = (next: boolean) => {
  if (next === isOpen) return;
  isOpen = next;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useAssistantOpen = () =>
  useSyncExternalStore(
    subscribe,
    () => isOpen,
    () => false,
  );

/**
 * Floating: the panel leaves the right edge and becomes a window you can
 * drag anywhere, over the page instead of beside it. Remembered, with where
 * it was left.
 */
const FLOATING_KEY = "aurora:assistant-floating";
const POSITION_KEY = "aurora:assistant-position";

export interface FloatPosition {
  x: number;
  y: number;
}

let isFloating: boolean | null = null;
const floatListeners = new Set<() => void>();

const readFloating = () => {
  if (isFloating === null) {
    try {
      isFloating = window.localStorage.getItem(FLOATING_KEY) === "1";
    } catch {
      isFloating = false;
    }
  }
  return isFloating;
};

export const setAssistantFloating = (next: boolean) => {
  if (next === readFloating()) return;
  isFloating = next;
  try {
    window.localStorage.setItem(FLOATING_KEY, next ? "1" : "0");
  } catch {
    // Private mode: it just won't be remembered.
  }
  floatListeners.forEach((listener) => listener());
};

export const useAssistantFloating = () =>
  useSyncExternalStore(
    (listener) => {
      floatListeners.add(listener);
      return () => floatListeners.delete(listener);
    },
    readFloating,
    () => false,
  );

export const readFloatPosition = (): FloatPosition | null => {
  try {
    const saved = JSON.parse(
      window.localStorage.getItem(POSITION_KEY) ?? "null",
    ) as FloatPosition | null;
    return saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)
      ? saved
      : null;
  } catch {
    return null;
  }
};

export const saveFloatPosition = (position: FloatPosition) => {
  try {
    window.localStorage.setItem(POSITION_KEY, JSON.stringify(position));
  } catch {
    // Private mode: it just won't be remembered.
  }
};

/**
 * Asking about one card (its "Ask" button on the board): the assistant
 * opens with the card as context.
 */
const ASK_CARD_EVENT = "aurora:ask-card";

export interface CardContext {
  title: string;
  ticketNumber?: string | null;
}

export const askAboutCard = (card: CardContext) =>
  window.dispatchEvent(
    new CustomEvent<CardContext>(ASK_CARD_EVENT, { detail: card }),
  );

export const onAskAboutCard = (handler: (card: CardContext) => void) => {
  const listener = (event: Event) =>
    handler((event as CustomEvent<CardContext>).detail);
  window.addEventListener(ASK_CARD_EVENT, listener);
  return () => window.removeEventListener(ASK_CARD_EVENT, listener);
};
