import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";

import {
  getGetHardcoreDayQueryKey,
  startHardcore,
  useGetHardcoreDay,
  useGetLeftBehindCards,
} from "@kan/api-client/hooks";
import { addDays } from "@kan/shared/utils";

import type { TodayData } from "../today/useToday";
import type { HardcoreTrigger } from "./hardcore";
import { hardcoreTrigger, lateCards } from "./hardcore";

/** Seconds the island warns before the app locks. */
export const WARNING_SECONDS = 10;
/** How often the day is checked again on the server. */
const REFRESH_MS = 60_000;

/**
 * Hardcore Mode on a board: whether the day should lock now, the countdown
 * before it does, and the session locking the app. The rule runs here, on
 * the board's clock; the server keeps the sessions and their reasons.
 */
export function useHardcore(input: {
  boardPublicId: string;
  today: TodayData;
  enabled: boolean;
}) {
  const { boardPublicId, today, enabled } = input;
  const queryClient = useQueryClient();
  const minutes = today.clock.minutes;
  const yesterday = addDays(today.clock.today, -1);

  const day = useGetHardcoreDay(
    boardPublicId,
    {},
    {
      query: {
        enabled,
        select: (res) => res.data,
        refetchInterval: REFRESH_MS,
      },
    },
  );
  const leftBehind = useGetLeftBehindCards(boardPublicId, {
    query: { enabled, select: (res) => res.data },
  });
  const yesterdayCards = useMemo(
    () =>
      (leftBehind.data?.cards ?? []).filter(
        (card) => card.plannedDay === yesterday && card.status !== "done",
      ),
    [leftBehind.data, yesterday],
  );

  const trigger: HardcoreTrigger | null = useMemo(() => {
    if (!enabled || !day.data || !leftBehind.data) return null;
    if (day.data.locked) return null;
    const usedTriggers = day.data.sessions.map((session) => session.trigger);
    const found = hardcoreTrigger({
      blocks: today.blocks,
      minutes,
      yesterdayLate: yesterdayCards.length,
      state: {
        dayClosed: day.data.dayClosed,
        yesterdayClosed: day.data.yesterdayClosed,
        usedTriggers,
      },
    });
    return found;
  }, [
    enabled,
    day.data,
    leftBehind.data,
    today.blocks,
    minutes,
    yesterdayCards.length,
  ]);

  const start = useMutation({
    mutationFn: (value: HardcoreTrigger) =>
      startHardcore(boardPublicId, { trigger: value }),
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: getGetHardcoreDayQueryKey(boardPublicId),
      }),
  });

  // The countdown: the island warns, then the app locks.
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!trigger || start.isPending) {
      setSecondsLeft(null);
      return;
    }
    // "yesterday" locks as the app opens: nothing to wait for.
    if (trigger === "yesterday") {
      start.mutate(trigger);
      return;
    }
    let left = WARNING_SECONDS;
    setSecondsLeft(left);
    const id = window.setInterval(() => {
      left -= 1;
      if (left <= 0) {
        window.clearInterval(id);
        setSecondsLeft(null);
        start.mutate(trigger);
      } else setSecondsLeft(left);
    }, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- start is stable enough; re-running on it would restart the countdown
  }, [trigger]);

  // A snoozed lock comes back on its own.
  const snoozeEndsAt = day.data?.sessions.find(
    (session) => !session.releasedAt && session.snoozeEndsAt,
  )?.snoozeEndsAt;
  useEffect(() => {
    if (!snoozeEndsAt) return;
    const wait = new Date(snoozeEndsAt).getTime() - Date.now();
    if (wait <= 0) return;
    const id = window.setTimeout(() => void day.refetch(), wait + 500);
    return () => window.clearTimeout(id);
  }, [snoozeEndsAt, day]);

  const locked = day.data?.locked ?? null;
  const late = useMemo(
    () => lateCards(today.blocks, minutes),
    [today.blocks, minutes],
  );

  return {
    /** Counting down before the lock, with why. */
    warning: trigger && secondsLeft !== null ? { trigger, secondsLeft } : null,
    /** The session locking the app now. */
    locked,
    /** Both the day and yesterday's cards have loaded. */
    ready: !!day.data && !!leftBehind.data,
    snoozeUsed: day.data?.snoozeUsed ?? false,
    /** Today's cards past their time. */
    late,
    /** Cards planned for yesterday and left undone. */
    yesterdayCards,
    refresh: () =>
      queryClient.invalidateQueries({
        queryKey: getGetHardcoreDayQueryKey(boardPublicId),
      }),
  };
}

export type HardcoreData = ReturnType<typeof useHardcore>;
