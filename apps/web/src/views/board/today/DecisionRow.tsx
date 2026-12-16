import { t } from "@lingui/core/macro";
import { useState } from "react";

import { twMerge } from "~/utils/twMerge";
import { splitPlannerTitle } from "../planner/plannerUtils";

export const chip =
  "h-7 shrink-0 rounded-full bg-dark-300 px-3 text-xs font-medium text-dark-900 transition-colors hover:bg-dark-400 hover:text-dark-1000 disabled:opacity-40";
export const primary =
  "h-9 rounded-full bg-dark-1000 px-4 text-[13.5px] font-semibold text-dark-50 transition-transform active:scale-95 disabled:opacity-35 motion-reduce:transition-none";
export const secondary =
  "h-9 rounded-full bg-dark-300 px-4 text-[13.5px] font-semibold text-dark-1000 transition-colors hover:bg-dark-400";

/** 615 → "10:15". */
export const toClock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(
    minutes % 60,
  ).padStart(2, "0")}`;

export const dropReasons = () => [
  t`Not needed anymore`,
  t`Someone else did it`,
  t`Not a priority`,
];

export const postponeReasons = () => [
  t`Ran out of time`,
  t`Got stuck`,
  t`Something came up`,
];

/** A card's title as the planner shows it: project chip apart, no date. */
export function CardTitle({ title, hue }: { title: string; hue: string }) {
  const { project, task } = splitPlannerTitle(title);
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span
        aria-hidden="true"
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ backgroundColor: hue }}
      />
      {project && (
        <span className="shrink-0 text-xs font-semibold text-dark-800">
          {project}
        </span>
      )}
      <span className="truncate text-[13.5px] font-semibold text-dark-1000">
        {task}
      </span>
    </span>
  );
}

/**
 * One open card and its four ways out: the quick day (today in the morning,
 * tomorrow at night), another day at the same time, the backlog, or drop it
 * with a reason. With `askWhy`, an optional reason for moving it goes along.
 */
export function DecisionRow({
  id,
  title,
  hue,
  meta,
  quickLabel,
  quickTitle,
  quickDisabled = false,
  onDeliver,
  minDate,
  durationLabel,
  hasBacklog,
  askWhy = false,
  disabled,
  onQuick,
  onOtherDay,
  onBacklog,
  onDrop,
}: {
  id: string;
  title: string;
  hue: string;
  meta: string;
  quickLabel: string;
  quickTitle?: string;
  /** The quick way out can't be taken now (the title says why). */
  quickDisabled?: boolean;
  /** Offers "Entreguei" first, for a card that may be done after all. */
  onDeliver?: () => void;
  /** The first day "Another day" offers (and its default). */
  minDate: string;
  /** The card's length when it has a time: the new day keeps it. */
  durationLabel: string | null;
  hasBacklog: boolean;
  askWhy?: boolean;
  disabled: boolean;
  onQuick: (reason?: string) => void;
  onOtherDay: (date: string, reason?: string) => void;
  onBacklog: (reason?: string) => void;
  onDrop: (reason: string) => void;
}) {
  const [mode, setMode] = useState<"other" | "drop" | null>(null);
  const [date, setDate] = useState(minDate);
  const [why, setWhy] = useState<string | undefined>(undefined);
  const [dropWhy, setDropWhy] = useState("");

  return (
    <li className="rounded-[14px] bg-dark-100 px-3 py-2.5">
      <div className="grid gap-2">
        <span className="min-w-0">
          <CardTitle title={title} hue={hue} />
          <span className="mt-0.5 block truncate pl-4 text-xs text-dark-800">
            {meta}
          </span>
        </span>
        {askWhy && (
          <span
            className="flex flex-wrap items-center gap-1 pl-4"
            role="group"
            aria-label={t`Why it moves (optional)`}
          >
            <span className="mr-1 text-xs text-dark-800">{t`Why?`}</span>
            {postponeReasons().map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={why === option}
                onClick={() => setWhy(why === option ? undefined : option)}
                className={twMerge(
                  chip,
                  "h-6 px-2.5 text-[11px]",
                  why === option && "bg-dark-1000 text-dark-50",
                )}
              >
                {option}
              </button>
            ))}
          </span>
        )}
        <span className="flex flex-wrap gap-1 pl-4">
          {onDeliver && (
            <button
              type="button"
              disabled={disabled}
              onClick={onDeliver}
              className={twMerge(
                chip,
                "bg-[#30d158] font-semibold text-[#000] hover:bg-[#30d158] hover:text-[#000]",
              )}
            >
              {t`I delivered it`}
            </button>
          )}
          <button
            type="button"
            disabled={disabled || quickDisabled}
            onClick={() => onQuick(why)}
            title={quickTitle}
            className={chip}
          >
            {quickLabel}
          </button>
          <button
            type="button"
            disabled={disabled}
            aria-expanded={mode === "other"}
            onClick={() => setMode(mode === "other" ? null : "other")}
            className={twMerge(
              chip,
              mode === "other" && "bg-dark-1000 text-dark-50",
            )}
          >
            {t`Another day`}
          </button>
          {hasBacklog && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onBacklog(why)}
              className={chip}
            >
              {t`Backlog`}
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            aria-expanded={mode === "drop"}
            onClick={() => setMode(mode === "drop" ? null : "drop")}
            className={twMerge(
              chip,
              mode === "drop" && "bg-[#ff375f] text-[#fff] hover:bg-[#ff375f]",
            )}
          >
            {t`Drop`}
          </button>
        </span>
      </div>
      {mode === "other" && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 pl-4">
          <label className="text-xs text-dark-800" htmlFor={`day-${id}`}>
            {durationLabel ? t`Same time (${durationLabel}) on` : t`On`}
          </label>
          <input
            id={`day-${id}`}
            type="date"
            min={minDate}
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className="h-7 rounded-full border-0 bg-dark-300 px-3 text-xs text-dark-1000"
          />
          <button
            type="button"
            disabled={disabled || !date || date < minDate}
            onClick={() => onOtherDay(date, why)}
            className={twMerge(
              chip,
              "bg-dark-1000 text-dark-50 hover:bg-dark-900",
            )}
          >
            {t`Move`}
          </button>
        </div>
      )}
      {mode === "drop" && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 pl-4">
          <span className="text-xs text-dark-800">{t`Why?`}</span>
          {dropReasons().map((option) => (
            <button
              key={option}
              type="button"
              disabled={disabled}
              onClick={() => onDrop(option)}
              className={chip}
            >
              {option}
            </button>
          ))}
          <form
            className="flex items-center gap-1.5"
            onSubmit={(event) => {
              event.preventDefault();
              if (dropWhy.trim()) onDrop(dropWhy.trim());
            }}
          >
            <label className="sr-only" htmlFor={`why-${id}`}>
              {t`Another reason`}
            </label>
            <input
              id={`why-${id}`}
              type="text"
              maxLength={500}
              value={dropWhy}
              onChange={(event) => setDropWhy(event.target.value)}
              placeholder={t`Another reason`}
              className="h-7 w-40 rounded-full border-0 bg-dark-300 px-3 text-xs text-dark-1000 placeholder:text-dark-700"
            />
            <button
              type="submit"
              disabled={disabled || !dropWhy.trim()}
              className={twMerge(
                chip,
                "bg-[#ff375f] text-[#fff] hover:bg-[#ff375f]",
              )}
            >
              {t`Drop`}
            </button>
          </form>
        </div>
      )}
    </li>
  );
}
