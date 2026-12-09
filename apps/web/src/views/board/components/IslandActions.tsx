import type { ReactNode } from "react";
import { createContext, useContext } from "react";
import { createPortal } from "react-dom";

import type { BoardView } from "./ViewToggle";

/**
 * The island's action box: holding a view's button in the island opens a
 * box above it, and the view itself fills it through a portal, so its
 * controls keep their own state where they live.
 */
interface IslandActionsSlot {
  /** The view whose box is open, if any. */
  view: BoardView | null;
  /** The box's body, once it's on screen. */
  element: HTMLElement | null;
  close: () => void;
}

export const IslandActionsContext = createContext<IslandActionsSlot>({
  view: null,
  element: null,
  close: () => undefined,
});

/** Closes the island's action box (after an action that's done with it). */
export const useCloseIslandActions = () =>
  useContext(IslandActionsContext).close;

/** A view's controls, shown in the island's box while it's open for that view. */
export function IslandActions({
  view,
  children,
}: {
  view: BoardView;
  children: ReactNode;
}) {
  const slot = useContext(IslandActionsContext);
  if (slot.view !== view || !slot.element) return null;
  return createPortal(children, slot.element);
}
