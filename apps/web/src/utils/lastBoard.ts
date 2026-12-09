/** The board the person had open last, so the app can start there. */
const LAST_BOARD_KEY = "kan_last-board";

export function getLastBoard(): string | null {
  try {
    return localStorage.getItem(LAST_BOARD_KEY);
  } catch {
    return null;
  }
}

export function setLastBoard(boardPublicId: string) {
  try {
    localStorage.setItem(LAST_BOARD_KEY, boardPublicId);
  } catch {
    // Private mode or blocked storage: the app just starts on the boards.
  }
}

export function clearLastBoard() {
  try {
    localStorage.removeItem(LAST_BOARD_KEY);
  } catch {
    // Nothing to clear.
  }
}
