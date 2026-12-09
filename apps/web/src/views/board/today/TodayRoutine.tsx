import { t } from "@lingui/core/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { HiCheck, HiFire } from "react-icons/hi2";

import type { RoutineListDtoOutput } from "@kan/api-client";
import {
  getGetRoutinesQueryKey,
  useDeleteRoutine,
  useUpdateRoutine,
} from "@kan/api-client/hooks";

import type { TodayData } from "./useToday";
import { usePopup } from "~/providers/popup";
import { twMerge } from "~/utils/twMerge";

type Routine = RoutineListDtoOutput["routines"][number];

const KEPT_STORAGE_KEY = "kan_routine-kept";
/** After "keep", the question waits this long before coming back. */
const KEPT_FOR_DAYS = 28;

const weekdayShort = () => [
  t`Mon`,
  t`Tue`,
  t`Wed`,
  t`Thu`,
  t`Fri`,
  t`Sat`,
  t`Sun`,
];

const readKept = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(KEPT_STORAGE_KEY) ?? "{}") as Record<
      string,
      string
    >;
  } catch {
    return {};
  }
};

const daysBetween = (from: string, to: string) =>
  Math.round(
    (new Date(`${to}T12:00:00Z`).getTime() -
      new Date(`${from}T12:00:00Z`).getTime()) /
      86_400_000,
  );

const toMinutes = (time: string) => {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return hours * 60 + minutes;
};

/**
 * "Rotina": today's routines to check off, each with its own streak, and the
 * question for one that keeps getting skipped: does it still make sense?
 */
export function TodayRoutine({
  data,
  boardPublicId,
  canEdit,
  onOpenRoutines,
}: {
  data: TodayData;
  boardPublicId: string;
  canEdit: boolean;
  /** Switches the Today sheet to its Routine tab. */
  onOpenRoutines?: () => void;
}) {
  const today = data.clock.today;
  const routines = (data.routineList?.routines ?? [])
    .filter((routine) => routine.isDueToday)
    .sort((a, b) => (a.time ?? "99:99").localeCompare(b.time ?? "99:99"));
  const doneCount = routines.filter((routine) => routine.isDoneToday).length;

  const [kept, setKept] = useState(readKept);
  const neglected = canEdit
    ? routines.find((routine) => {
        const keptOn = kept[routine.publicId];
        return (
          routine.isNeglected &&
          !(keptOn && daysBetween(keptOn, today) < KEPT_FOR_DAYS)
        );
      })
    : undefined;

  const keep = (routine: Routine) => {
    const next = { ...kept, [routine.publicId]: today };
    setKept(next);
    try {
      localStorage.setItem(KEPT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Asked again next time.
    }
  };

  return (
    <section
      aria-label={t`Routine`}
      className="rounded-panel bg-dark-100 px-4 py-3.5 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]"
    >
      <div className="flex items-baseline justify-between">
        <h3 className="text-[15px] font-semibold text-dark-1000">
          {t`Routine`}
        </h3>
        <span className="text-xs text-dark-800 tabular-nums">
          {routines.length > 0 &&
            (doneCount === routines.length
              ? t`All done`
              : t`${doneCount} of ${routines.length} done`)}
        </span>
      </div>

      {routines.length ? (
        <ul className="-mx-1 mt-1.5">
          {routines.map((routine) => {
            const isLate =
              !routine.isDoneToday &&
              !!routine.time &&
              toMinutes(routine.time) + 60 < data.clock.minutes;
            const streak = routine.streak;
            return (
              <li
                key={routine.publicId}
                className="flex items-center gap-2.5 rounded-xl px-1 py-1.5"
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={routine.isDoneToday}
                  aria-label={routine.name}
                  onClick={() =>
                    data.toggleRoutine(
                      routine.publicId,
                      today,
                      !routine.isDoneToday,
                    )
                  }
                  className={twMerge(
                    "grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 border-dark-500 text-[#000] transition-[background-color,border-color,transform] active:scale-90 motion-reduce:transition-none",
                    routine.isDoneToday && "border-[#92e82a] bg-[#92e82a]",
                  )}
                >
                  {routine.isDoneToday && <HiCheck className="h-3.5 w-3.5" />}
                </button>
                <span className="min-w-0 flex-1">
                  <span
                    className={twMerge(
                      "block truncate text-[13px] font-semibold text-dark-1000",
                      routine.isDoneToday && "text-dark-800",
                    )}
                  >
                    {routine.name}
                  </span>
                  <span className="block truncate text-[11px] text-dark-800">
                    {routine.time && (
                      <span className="mr-1.5 font-mono tabular-nums">
                        {routine.time}
                      </span>
                    )}
                    {isLate ? (
                      <span className="text-[#ff9f0a]">
                        {t`Past its time, still doable`}
                      </span>
                    ) : (
                      (routine.note ?? routine.project)
                    )}
                  </span>
                </span>
                {streak > 0 && (
                  <span
                    title={
                      streak === 1
                        ? t`1 day in a row`
                        : t`${streak} days in a row`
                    }
                    className={twMerge(
                      "inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums",
                      streak >= 7 ? "text-[#ff9f0a]" : "text-dark-800",
                    )}
                  >
                    <HiFire className="h-3.5 w-3.5" />
                    {streak}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-dark-800">
          {t`Nothing for today. Create routines in the Routine tab.`}
        </p>
      )}

      {neglected && (
        <StillMakesSense
          key={neglected.publicId}
          routine={neglected}
          boardPublicId={boardPublicId}
          onKeep={() => keep(neglected)}
        />
      )}

      {onOpenRoutines && (
        <button
          type="button"
          onClick={onOpenRoutines}
          className="mt-2 text-xs font-semibold text-blue-300 transition-colors hover:text-blue-200"
        >
          {t`Edit routines ›`}
        </button>
      )}
    </section>
  );
}

/** A routine skipped most days: keep it, move it to its real days, or archive. */
function StillMakesSense({
  routine,
  boardPublicId,
  onKeep,
}: {
  routine: Routine;
  boardPublicId: string;
  onKeep: () => void;
}) {
  const queryClient = useQueryClient();
  const { showPopup } = usePopup();
  const [confirmArchive, setConfirmArchive] = useState(false);
  const mutation = {
    onError: () =>
      showPopup({
        header: t`Something went wrong`,
        message: t`The routine wasn't saved. Try again.`,
        icon: "error" as const,
      }),
    onSettled: () =>
      void queryClient.invalidateQueries({
        queryKey: getGetRoutinesQueryKey(boardPublicId),
      }),
  };
  const update = useUpdateRoutine({ mutation });
  const remove = useDeleteRoutine({ mutation });
  const names = weekdayShort();
  const suggested = routine.suggestedWeekdays;
  const busy = update.isPending || remove.isPending;

  return (
    <div className="mt-2 rounded-xl bg-[#ff9f0a]/10 p-3 shadow-[inset_0_0_0_1px_rgba(255,159,10,0.2)]">
      <p className="text-xs text-dark-900">
        <b className="text-dark-1000">{routine.name}</b>{" "}
        {t`was skipped ${routine.missed} of the last ${routine.occurrences} times. Does it still make sense?`}
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={onKeep}
          disabled={busy}
          className="h-7 rounded-full bg-dark-300 px-3 text-xs font-semibold text-dark-1000 hover:bg-dark-400 disabled:opacity-60"
        >
          {t`Keep`}
        </button>
        {suggested && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              update.mutate({
                boardPublicId,
                routinePublicId: routine.publicId,
                data: { weekdays: suggested },
              })
            }
            className="h-7 rounded-full bg-dark-300 px-3 text-xs font-semibold text-dark-1000 hover:bg-dark-400 disabled:opacity-60"
          >
            {t`Only on ${suggested.map((day) => names[day]).join(", ")}`}
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            confirmArchive
              ? remove.mutate({
                  boardPublicId,
                  routinePublicId: routine.publicId,
                })
              : setConfirmArchive(true)
          }
          className={twMerge(
            "h-7 rounded-full px-3 text-xs font-semibold disabled:opacity-60",
            confirmArchive
              ? "bg-[#ff453a] text-[#fff]"
              : "bg-dark-300 text-[#ff6961] hover:bg-dark-400",
          )}
        >
          {confirmArchive ? t`Archive it for good?` : t`Archive`}
        </button>
      </div>
    </div>
  );
}
