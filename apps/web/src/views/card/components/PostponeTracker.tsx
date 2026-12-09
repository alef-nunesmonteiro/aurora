import { t } from "@lingui/core/macro";
import { useState } from "react";
import { HiOutlineArrowUturnRight } from "react-icons/hi2";

import { useGetCardActivities } from "@kan/api-client/hooks";

import { twMerge } from "~/utils/twMerge";

const DAY_MS = 86_400_000;

const formatShortDate = (date: Date) =>
  date.toLocaleDateString(undefined, { day: "2-digit", month: "2-digit" });

/**
 * How long a card has been pushed forward: how many times it was postponed in
 * the daily review, since when, and each postponement on a small timeline.
 * Three or more postponements suggest splitting or dropping the card.
 */
export function PostponeTracker({
  cardPublicId,
  postponedCount,
}: {
  cardPublicId: string;
  postponedCount: number;
}) {
  // Read once when the panel opens; a day count doesn't need to tick.
  const [now] = useState(() => Date.now());
  const { data: activities } = useGetCardActivities(
    cardPublicId,
    { limit: 100, order: "oldest" },
    {
      query: {
        enabled: postponedCount > 0 && cardPublicId.length >= 12,
        select: (res) => res.data.activities,
      },
    },
  );

  if (postponedCount <= 0) return null;

  const dates = (activities ?? [])
    .filter((activity) => activity.type === "card.postponed")
    .map((activity) => new Date(activity.createdAt));
  const first = dates[0];
  const days = first
    ? Math.max(Math.floor((now - first.getTime()) / DAY_MS), 0)
    : null;

  const tone =
    postponedCount >= 4 ? "high" : postponedCount >= 2 ? "medium" : "low";

  return (
    <section
      aria-label={t`Postponement tracker`}
      className={twMerge(
        "mb-6 flex max-w-2xl flex-col gap-2 rounded-card px-3.5 py-3 ring-1",
        tone === "low" &&
          "bg-light-100 ring-light-300 dark:bg-dark-200 dark:ring-dark-400",
        tone === "medium" &&
          "bg-amber-500/10 ring-amber-500/30 dark:bg-amber-400/10 dark:ring-amber-400/30",
        tone === "high" &&
          "bg-red-500/10 ring-red-500/30 dark:bg-red-400/10 dark:ring-red-400/30",
      )}
    >
      <div className="flex items-center gap-2">
        <HiOutlineArrowUturnRight
          aria-hidden="true"
          className={twMerge(
            "h-4 w-4 shrink-0",
            tone === "low" && "text-light-800 dark:text-dark-800",
            tone === "medium" && "text-amber-700 dark:text-amber-300",
            tone === "high" && "text-red-700 dark:text-red-300",
          )}
        />
        <p className="text-sm font-semibold text-neutral-900 dark:text-dark-1000">
          {postponedCount === 1
            ? t`Postponed once`
            : t`Postponed ${postponedCount} times`}
        </p>
        {first && days !== null && (
          <p className="text-xs text-light-800 dark:text-dark-800">
            {days === 0
              ? t`first on ${formatShortDate(first)}, today`
              : days === 1
                ? t`first on ${formatShortDate(first)}, 1 day ago`
                : t`first on ${formatShortDate(first)}, ${days} days ago`}
          </p>
        )}
      </div>

      {dates.length > 0 && (
        <ol
          className="flex flex-wrap items-center gap-1.5"
          aria-label={t`Postponements`}
        >
          {dates.map((date, index) => (
            <li key={date.toISOString()} className="flex items-center gap-1.5">
              {index > 0 && (
                <span
                  aria-hidden="true"
                  className="h-px w-3 bg-light-600 dark:bg-dark-600"
                />
              )}
              <span className="rounded-full bg-light-50 px-2 py-0.5 font-mono text-[11px] text-neutral-900 tabular-nums ring-1 ring-light-300 dark:bg-dark-100 dark:text-dark-1000 dark:ring-dark-400">
                {formatShortDate(date)}
              </span>
            </li>
          ))}
        </ol>
      )}

      {postponedCount >= 3 && (
        <p className="text-xs text-light-900 dark:text-dark-900">
          {t`Postponed often: split it into a smaller first step, or cancel it.`}
        </p>
      )}
    </section>
  );
}
