import type { QueryClient, QueryKey } from "@tanstack/react-query";

import type { RoutineListDtoOutput } from "@kan/api-client";

/**
 * The routine list as any API version sends it: one from before the day
 * history has no days or streak, and the web can come up first on a deploy.
 */
export type AnyRoutineList = Omit<RoutineListDtoOutput, "days" | "dayStreak"> &
  Partial<Pick<RoutineListDtoOutput, "days" | "dayStreak">>;

/** 0 = Monday ... 6 = Sunday, for a YYYY-MM-DD day. */
const weekdayOf = (day: string) =>
  (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;

/**
 * Marks a routine done or not done on a day in the cached list, at once: the
 * check, today's flag the rings read, and the day's count the grid reads.
 * Streaks and rates catch up when the list reloads. Reloads in flight are cancelled first, so an older answer
 * can't undo the check on screen.
 */
export async function patchRoutineCheck(
  queryClient: QueryClient,
  queryKey: QueryKey,
  input: {
    routinePublicId: string;
    date: string;
    done: boolean;
    today: string;
  },
) {
  await queryClient.cancelQueries({ queryKey });
  queryClient.setQueryData(queryKey, (old: unknown) => {
    const response = old as { data: AnyRoutineList } | undefined;
    if (!response?.data) return old;
    const routine = response.data.routines.find(
      (item) => item.publicId === input.routinePublicId,
    );
    // The day's count moves only when the check really changes and the
    // routine was due that day.
    const step =
      routine &&
      routine.checks.includes(input.date) !== input.done &&
      input.date >= routine.startsOn &&
      routine.weekdays.includes(weekdayOf(input.date))
        ? input.done
          ? 1
          : -1
        : 0;
    return {
      ...response,
      data: {
        ...response.data,
        days: response.data.days?.map((day) =>
          step && day.date === input.date
            ? { ...day, done: Math.max(0, day.done + step) }
            : day,
        ),
        routines: response.data.routines.map((routine) =>
          routine.publicId === input.routinePublicId
            ? {
                ...routine,
                checks: input.done
                  ? [...new Set([...routine.checks, input.date])].sort()
                  : routine.checks.filter((day) => day !== input.date),
                isDoneToday:
                  input.date === input.today ? input.done : routine.isDoneToday,
              }
            : routine,
        ),
      },
    };
  });
}
