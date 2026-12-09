import { t } from "@lingui/core/macro";
import { useEffect, useMemo, useState } from "react";
import { HiOutlineLightBulb, HiXMark } from "react-icons/hi2";

import type { InsightsDtoOutput, RoutineDtoOutput } from "@kan/api-client";
import { checkRoutine, createRoutine } from "@kan/api-client";
import { useGetBoardInsights } from "@kan/api-client/hooks";

import { usePopup } from "~/providers/popup";

type Repeated = InsightsDtoOutput["routines"][number];

const DISMISSED_STORAGE_KEY = "kan_routine-suggestions-dismissed";
const MAX_SUGGESTIONS = 3;

const weekdayShort = () => [
  t`Mon`,
  t`Tue`,
  t`Wed`,
  t`Thu`,
  t`Fri`,
  t`Sat`,
  t`Sun`,
];

/** 0 = Monday ... 6 = Sunday, for a YYYY-MM-DD day. */
const weekdayOf = (day: string) =>
  (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;

const keyOf = (name: string) => name.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * The weekdays it really runs on: those it fell on at least twice, or, with
 * too little history for that, every weekday it fell on.
 */
const inferWeekdays = (repeated: Repeated) => {
  const counts = Array.from({ length: 7 }, () => 0);
  for (const { date } of repeated.occurrences) {
    const day = weekdayOf(date);
    counts[day] = (counts[day] ?? 0) + 1;
  }
  const regular = counts.flatMap((count, day) => (count >= 2 ? [day] : []));
  return regular.length > 0
    ? regular
    : counts.flatMap((count, day) => (count > 0 ? [day] : []));
};

const readDismissed = (): string[] => {
  try {
    const raw = localStorage.getItem(DISMISSED_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
};

/**
 * Cards that keep coming back (the same task on three or more days) offered
 * as routines. Turning one into a routine keeps its history: the days it was
 * done become checks, so the streak starts where it already is.
 */
export function RoutineSuggestions({
  boardPublicId,
  existing,
  onAdopted,
  embedded = false,
}: {
  /** Inside the Today sheet: the sheet's solid plate instead of glass. */
  embedded?: boolean;
  boardPublicId: string;
  existing: RoutineDtoOutput[];
  onAdopted: () => Promise<unknown>;
}) {
  const { showPopup } = usePopup();
  const { data } = useGetBoardInsights(
    boardPublicId,
    { weeks: 8 },
    {
      query: {
        enabled: boardPublicId.length >= 12,
        select: (res) => res.data,
      },
    },
  );
  const [dismissed, setDismissed] = useState<string[]>([]);
  useEffect(() => setDismissed(readDismissed()), []);
  const [adopting, setAdopting] = useState<string | null>(null);

  const suggestions = useMemo(() => {
    if (!data) return [];
    const taken = new Set(existing.map((routine) => keyOf(routine.name)));
    return data.routines
      .filter(
        (repeated) =>
          !taken.has(keyOf(repeated.name)) &&
          !dismissed.includes(keyOf(repeated.name)),
      )
      .slice(0, MAX_SUGGESTIONS);
  }, [data, existing, dismissed]);

  const dismiss = (repeated: Repeated) => {
    const next = [...dismissed, keyOf(repeated.name)];
    setDismissed(next);
    try {
      localStorage.setItem(DISMISSED_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Not remembered.
    }
  };

  const adopt = async (repeated: Repeated) => {
    setAdopting(repeated.name);
    try {
      const created = await createRoutine(boardPublicId, {
        name: repeated.name,
        project: repeated.project,
        weekdays: inferWeekdays(repeated),
        time: repeated.time,
      });
      // Its history comes along: the days it was done become checks.
      for (const { date, done } of repeated.occurrences) {
        if (!done) continue;
        await checkRoutine(boardPublicId, created.data.publicId, date, {
          done: true,
        });
      }
      await onAdopted();
      showPopup({
        header: t`Routine created`,
        message: t`${repeated.name} is now a routine.`,
        icon: "success",
      });
    } catch {
      showPopup({
        header: t`Something went wrong`,
        message: t`The routine wasn't saved. Try again.`,
        icon: "error",
      });
    } finally {
      setAdopting(null);
    }
  };

  if (suggestions.length === 0) return null;

  return (
    <section
      className={
        embedded
          ? "rounded-panel bg-dark-100 p-5 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]"
          : "glass rounded-panel p-5"
      }
    >
      <h3 className="flex items-center gap-1.5 text-sm text-dark-900">
        <HiOutlineLightBulb className="h-4 w-4 text-amber-300" />
        {t`Looks like a routine`}
      </h3>
      <p className="mt-1 text-xs text-dark-800">
        {t`These cards keep coming back. As a routine, you check them off each day instead of making a card every time.`}
      </p>
      <ul className="mt-3 flex flex-col gap-1.5">
        {suggestions.map((repeated) => {
          const weekdays = inferWeekdays(repeated);
          const days =
            weekdays.length === 7
              ? t`every day`
              : weekdays.map((day) => weekdayShort()[day]).join(" ");
          return (
            <li
              key={repeated.name}
              className="flex items-center gap-3 rounded-concentric bg-dark-200/60 px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-dark-1000">
                  {repeated.project && (
                    <span className="mr-1.5 rounded-xs px-1 text-caption font-semibold ring-1 ring-dark-500">
                      {repeated.project}
                    </span>
                  )}
                  {repeated.name}
                </p>
                <p className="mt-0.5 text-[11px] text-dark-800">
                  {t`${repeated.occurrences.length} days`} · {days}
                  {repeated.time && (
                    <span className="font-mono tabular-nums">
                      {" "}
                      · {repeated.time}
                    </span>
                  )}
                  {repeated.doneCount > 0 &&
                    ` · ${t`${repeated.doneCount} done`}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void adopt(repeated)}
                disabled={adopting !== null}
                className="h-8 shrink-0 rounded-full bg-dark-300 px-3.5 text-xs font-semibold text-dark-1000 transition-colors hover:bg-dark-400 disabled:opacity-40"
              >
                {adopting === repeated.name ? t`Creating…` : t`Create routine`}
              </button>
              <button
                type="button"
                onClick={() => dismiss(repeated)}
                aria-label={t`Not a routine`}
                title={t`Not a routine`}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-dark-800 hover:bg-dark-300 hover:text-dark-1000"
              >
                <HiXMark className="h-4 w-4" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
