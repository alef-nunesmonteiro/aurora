import { t } from "@lingui/core/macro";
import { format } from "date-fns";
import { useEffect, useRef, useState } from "react";

import { addDays } from "@kan/shared/utils";

import { useLocalisation } from "~/hooks/useLocalisation";
import { twMerge } from "~/utils/twMerge";
import { postponeReasons, primary, secondary } from "./DecisionRow";

const pill =
  "h-7 rounded-full bg-dark-300 px-3 text-xs font-medium text-dark-900 transition-colors hover:bg-dark-400 hover:text-dark-1000 aria-pressed:bg-dark-1000 aria-pressed:text-dark-50";

/** What the person picked: a day, or no day at all (the backlog). */
export type DayChoice = { date: string } | { backlog: true };

/**
 * "Para qual dia?": the next four days with the first one marked, any other
 * date, or the backlog, and an optional reason. The button says what will
 * happen. The same piece serves the card in focus and a single card's
 * Postpone.
 */
export function DayPicker({
  minDate,
  firstDate = minDate,
  note,
  hasBacklog,
  initialReason,
  disabled = false,
  onPick,
  onCancel,
}: {
  /** The earliest day it can go to (usually tomorrow). */
  minDate: string;
  /** The day marked when it opens. */
  firstDate?: string;
  /** Under the title: what moves along ("Mesmo horário (10:00) e 1h"). */
  note: string;
  hasBacklog: boolean;
  /** A reason already picked on the card, carried over. */
  initialReason?: string;
  disabled?: boolean;
  onPick: (choice: DayChoice, reason?: string) => void;
  onCancel: () => void;
}) {
  const { dateLocale } = useLocalisation();
  const [date, setDate] = useState(firstDate);
  const [backlog, setBacklog] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [reason, setReason] = useState<string | undefined>(initialReason);
  const okRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    okRef.current?.focus({ preventScroll: true });
  }, []);

  const days = [0, 1, 2, 3].map((offset) => addDays(minDate, offset));
  const label = (day: string) =>
    format(new Date(`${day}T12:00:00`), "EEE", { locale: dateLocale });
  const dayNumber = (day: string) => format(new Date(`${day}T12:00:00`), "d");
  const tomorrow = minDate;
  const target = backlog
    ? t`Send to the backlog`
    : date === tomorrow
      ? t`Move to tomorrow`
      : t`Move to ${format(new Date(`${date}T12:00:00`), "EEE d/MM", {
          locale: dateLocale,
        })}`;

  return (
    <div
      role="group"
      aria-label={t`Which day?`}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onCancel();
        }
      }}
    >
      <h4 className="text-[15px] font-semibold text-dark-1000">
        {t`Which day?`}
      </h4>
      <p className="mt-0.5 mb-2.5 text-xs text-dark-800">{note}</p>
      <div className="grid grid-cols-4 gap-1.5">
        {days.map((day) => (
          <button
            key={day}
            type="button"
            aria-pressed={!backlog && date === day}
            onClick={() => {
              setDate(day);
              setBacklog(false);
            }}
            className="rounded-xl bg-dark-300 py-2 text-center text-xs leading-4 text-dark-900 first-letter:uppercase aria-pressed:bg-dark-1000 aria-pressed:text-dark-50"
          >
            <span className="block first-letter:uppercase">
              {day === tomorrow ? t`Tomorrow` : label(day)}
            </span>
            <span className="block text-[15px] font-semibold">
              {dayNumber(day)}
            </span>
          </button>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {showAll ? (
          <>
            <label className="sr-only" htmlFor="day-picker-date">
              {t`Another date`}
            </label>
            <input
              id="day-picker-date"
              type="date"
              min={minDate}
              value={date}
              onChange={(event) => {
                if (event.target.value) setDate(event.target.value);
                setBacklog(false);
              }}
              className="h-7 rounded-full border-0 bg-dark-300 px-3 text-xs text-dark-1000"
            />
          </>
        ) : (
          <button
            type="button"
            onClick={() => setShowAll(true)}
            className={pill}
          >
            {t`Another date`}
          </button>
        )}
        {hasBacklog && (
          <button
            type="button"
            aria-pressed={backlog}
            onClick={() => setBacklog(true)}
            className={pill}
          >
            {t`No date (backlog)`}
          </button>
        )}
      </div>
      <p className="mt-3 mb-1.5 text-xs text-dark-800">{t`Why? (optional)`}</p>
      <div className="flex flex-wrap gap-1.5">
        {postponeReasons().map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={reason === option}
            onClick={() => setReason(reason === option ? undefined : option)}
            className={pill}
          >
            {option}
          </button>
        ))}
      </div>
      <div className="mt-3.5 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={secondary}>
          {t`Back`}
        </button>
        <button
          ref={okRef}
          type="button"
          disabled={disabled || (!backlog && date < minDate)}
          onClick={() => onPick(backlog ? { backlog: true } : { date }, reason)}
          className={twMerge(primary)}
        >
          {target}
        </button>
      </div>
    </div>
  );
}
