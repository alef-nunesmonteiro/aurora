import { useMemo } from "react";

import type { BoardDetail } from "~/utils/boardCache";
import { useBoardClock } from "~/hooks/useBoardClock";
import { focusedMs, readLockInLog, useLockIn, useNow } from "~/utils/lockIn";
import { flattenCards } from "../planner/plannerUtils";
import { useRoutineDays } from "../planner/useRoutineDays";
import {
  currentBlock,
  focusByDay,
  rulerRange,
  scheduledByDay,
  todayBlocks,
} from "./today";

// Shared with the dashboard's focus ring, so both aim at the same goal.
const FOCUS_GOAL_STORAGE_KEY = "kan_focus-goal-minutes";
const DEFAULT_FOCUS_GOAL = 120;

const readFocusGoal = () => {
  try {
    const stored = Number(localStorage.getItem(FOCUS_GOAL_STORAGE_KEY));
    return stored > 0 ? stored : DEFAULT_FOCUS_GOAL;
  } catch {
    return DEFAULT_FOCUS_GOAL;
  }
};

// The lock-in log is kept on this device, so its day is the device's day,
// as on the dashboard.
const startOfLocalDay = () => {
  const day = new Date();
  day.setHours(0, 0, 0, 0);
  return day.getTime();
};

/**
 * Today on one board: the scheduled blocks, the one to show now, the strip's
 * span, today's routines and the three rings (deliveries, routine, focus).
 */
export function useToday(board: BoardDetail | undefined) {
  const timeZone = board?.timezone ?? "America/Manaus";
  const clock = useBoardClock(timeZone);
  const { session } = useLockIn();
  const now = useNow(!!session && !session.pausedAt);

  const days = useMemo(() => [clock.today], [clock.today]);
  const routineDays = useRoutineDays(board?.publicId ?? "", days);
  const routines = routineDays.byDay[clock.today] ?? [];

  const cards = useMemo(
    () => (board ? flattenCards(board.lists) : []),
    [board],
  );
  const blocks = useMemo(
    () => todayBlocks(cards, timeZone, clock.today),
    [cards, timeZone, clock.today],
  );
  // Past days for the consistency rings: their cards, and the focus logged
  // on this device.
  const byDay = useMemo(
    () => scheduledByDay(cards, timeZone),
    [cards, timeZone],
  );
  const current = currentBlock(blocks, clock.minutes);
  const range = rulerRange(blocks, clock.minutes);

  // Each day's lock-ins on this device, and today's plus the one running now.
  const { focusDays, focusMinutes } = useMemo(() => {
    const log = readLockInLog();
    const from = startOfLocalDay();
    let ms = 0;
    for (const record of log)
      if (record.endedAt >= from) ms += record.focusedMs;
    if (session) ms += focusedMs(session, now);
    return { focusDays: focusByDay(log), focusMinutes: ms / 60_000 };
  }, [session, now]);

  return {
    clock,
    timeZone,
    blocks,
    current,
    range,
    routines,
    routineList: routineDays.list,
    toggleRoutine: routineDays.toggle,
    byDay,
    focusDays,
    session,
    now,
    rings: {
      deliveries: {
        done: blocks.filter((card) => card.status === "done").length,
        total: blocks.length,
      },
      routine: {
        done: routines.filter((routine) => routine.done).length,
        total: routines.length,
      },
      focus: { minutes: focusMinutes, goal: readFocusGoal() },
    },
  };
}

export type TodayData = ReturnType<typeof useToday>;
