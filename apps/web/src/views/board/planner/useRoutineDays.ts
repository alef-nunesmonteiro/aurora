import { t } from "@lingui/core/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";

import {
  getGetRoutinesQueryKey,
  useCheckRoutine,
  useGetRoutines,
} from "@kan/api-client/hooks";

import { usePopup } from "~/providers/popup";
import { celebrate } from "~/utils/celebrate";
import { patchRoutineCheck } from "~/utils/routineCache";

/** A routine as it falls on one day. */
export interface RoutineOnDay {
  publicId: string;
  name: string;
  time: string | null;
  done: boolean;
}

/** 0 = Monday ... 6 = Sunday, for a YYYY-MM-DD day. */
const weekdayOf = (day: string) =>
  (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;

/**
 * The board's routines laid out on the given days (only the days each one
 * runs on, timed ones first), plus a check that shows at once.
 */
export function useRoutineDays(boardPublicId: string, days: string[]) {
  const queryClient = useQueryClient();
  const { showPopup } = usePopup();
  const queryKey = getGetRoutinesQueryKey(boardPublicId);
  const { data } = useGetRoutines(boardPublicId, {
    query: {
      enabled: boardPublicId.length >= 12,
      select: (res) => res.data,
    },
  });

  const byDay = useMemo(() => {
    const result: Record<string, RoutineOnDay[]> = {};
    if (!data) return result;
    for (const day of days) {
      result[day] = data.routines
        .filter((routine) => routine.weekdays.includes(weekdayOf(day)))
        .map((routine) => ({
          publicId: routine.publicId,
          name: routine.name,
          time: routine.time,
          done: routine.checks.includes(day),
        }))
        .sort((a, b) => (a.time ?? "99:99").localeCompare(b.time ?? "99:99"));
    }
    return result;
  }, [data, days]);

  const check = useCheckRoutine({
    mutation: {
      onError: () =>
        showPopup({
          header: t`Something went wrong`,
          message: t`The routine wasn't saved. Try again.`,
          icon: "error",
        }),
      onSettled: () => void queryClient.invalidateQueries({ queryKey }),
    },
  });

  const toggle = (routinePublicId: string, date: string, done: boolean) => {
    if (!data || date > data.today) return;
    void patchRoutineCheck(queryClient, queryKey, {
      routinePublicId,
      date,
      done,
      today: data.today,
    });
    if (done && date === data.today) {
      const name = data.routines.find(
        (routine) => routine.publicId === routinePublicId,
      )?.name;
      celebrate({ title: name, note: t`Routine done` });
    }
    check.mutate({ boardPublicId, routinePublicId, date, data: { done } });
  };

  return { byDay, today: data?.today ?? null, list: data, toggle };
}
