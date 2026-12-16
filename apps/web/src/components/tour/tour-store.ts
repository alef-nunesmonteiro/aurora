import { getLastBoard } from "~/utils/lastBoard";

/**
 * Whether the board tour has been seen, kept on this device. The tour shows
 * once, the first time a board opens; "Show the tour again" brings it back.
 */
const TOUR_KEY = "aurora:board-tour";
/** Skipping the getting-started screen: the plain empty boards list then. */
const START_KEY = "aurora:getting-started";
export const TOUR_EVENT = "aurora:tour";

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Blocked storage: the tour may show again next time, nothing worse.
  }
};

export const isTourSeen = () => read(TOUR_KEY) === "seen";
export const markTourSeen = () => write(TOUR_KEY, "seen");

/**
 * "Não mostrar mais": the tour and the tips (the island's gesture hint) stop
 * for good on this device. "Show the tour again" in the user menu undoes it.
 */
const TIPS_KEY = "aurora:tips-off";
/** The island's gesture hint listens for this to go away. */
export const TIPS_OFF_EVENT = "aurora:tips-off";
export const areTipsOff = () => read(TIPS_KEY) === "off";
export const turnTipsOff = () => {
  write(TIPS_KEY, "off");
  markTourSeen();
  window.dispatchEvent(new Event(TIPS_OFF_EVENT));
};

export const isGettingStartedSkipped = () => read(START_KEY) === "skipped";
export const skipGettingStarted = () => write(START_KEY, "skipped");

/**
 * Shows the board tour again: on a board right away, elsewhere on the last
 * board opened (or the boards list, when there is none yet).
 */
export function replayTour(router: { push: (href: string) => void }) {
  write(TOUR_KEY, null);
  write(START_KEY, null);
  write(TIPS_KEY, null);
  if (window.location.pathname.startsWith("/boards/")) {
    window.dispatchEvent(new Event(TOUR_EVENT));
    return;
  }
  const last = getLastBoard();
  router.push(last ? `/boards/${last}` : "/boards");
}
