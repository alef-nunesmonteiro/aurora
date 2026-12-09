import { useEffect, useState } from "react";

import type { BoardView } from "../components/ViewToggle";
import type { IslandPlacement } from "./today";
import { islandPlacement } from "./today";

/**
 * Where the Today island goes right now. It measures the window and the
 * bottom island, so it docks beside the bottom island only when it fits and
 * merges into it otherwise. Merging widens the bottom island, which keeps the
 * island merged until there's clearly room again: no flicker at the edge.
 */
export function useIslandPlacement(input: {
  view: BoardView | null;
  hasSidePanel: boolean;
  /** The bottom island is on screen. */
  isReady: boolean;
}): IslandPlacement {
  const [size, setSize] = useState({ viewport: 0, bottomBar: 0 });

  useEffect(() => {
    if (!input.isReady) return;
    // The bottom island can be replaced while the board re-renders, so it is
    // looked up again on every measure. Watching the page as well catches
    // width changes that don't fire a resize event.
    let observed: Element | null = null;
    const observer = new ResizeObserver(() => measure());
    function measure() {
      const bar = document.querySelector("[data-board-island]");
      if (bar !== observed) {
        if (observed) observer.unobserve(observed);
        if (bar) observer.observe(bar);
        observed = bar;
      }
      setSize({
        viewport: document.documentElement.clientWidth,
        bottomBar: bar?.getBoundingClientRect().width ?? 0,
      });
    }
    observer.observe(document.documentElement);
    measure();
    return () => observer.disconnect();
  }, [input.isReady]);

  return islandPlacement({
    view: input.view,
    hasSidePanel: input.hasSidePanel,
    viewportWidth: size.viewport || 1440,
    bottomBarWidth: size.bottomBar,
  });
}
