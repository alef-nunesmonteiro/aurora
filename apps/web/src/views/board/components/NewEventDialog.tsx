import type { Transition } from "framer-motion";
import { t } from "@lingui/core/macro";
import { useMutation } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";

import { createCard, scheduleCard } from "@kan/api-client/hooks";
import { timeToMinutes, zonedDateTimeToUtc } from "@kan/shared/utils";

import type { BoardDetail } from "~/utils/boardCache";
import { getApiBadRequestMessage } from "~/utils/apiError";
import { useBoardCache } from "~/utils/boardCache";
import { twMerge } from "~/utils/twMerge";
import { primary, secondary, toClock } from "../today/DecisionRow";

const field =
  "h-9 w-full rounded-[12px] border-0 bg-dark-200 px-3 text-[13.5px] text-dark-1000 placeholder:text-dark-700";
const fieldLabel = "mb-1 block text-xs font-medium text-dark-800";

/** One hour by default, like a block dropped in the planner. */
const DEFAULT_MINUTES = 60;

/**
 * Where a new event goes: the list of its day when the board has one, else
 * the inbox, else the backlog, else the first list.
 */
const listFor = (board: BoardDetail, date: string) =>
  board.lists.find((list) => list.kind === "day" && list.date === date) ??
  board.lists.find((list) => list.kind === "inbox") ??
  board.lists.find((list) => list.kind === "backlog") ??
  board.lists[0];

/**
 * "Novo evento": a card with a name, an optional project and a time on a
 * day. It becomes "[Projeto] Nome" with the project's label, and shows in
 * the calendar and in the planner at that time.
 */
export function NewEventDialog({
  board,
  date: initialDate,
  time: initialTime,
  onClose,
}: {
  board: BoardDetail;
  /** YYYY-MM-DD. */
  date: string;
  /** HH:MM. */
  time: string;
  onClose: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const boardCache = useBoardCache();
  const nameRef = useRef<HTMLInputElement>(null);
  const transition: Transition = reduceMotion
    ? { duration: 0 }
    : { duration: 0.18, ease: "easeOut" };

  const [name, setName] = useState("");
  const [labelPublicId, setLabelPublicId] = useState("");
  const [date, setDate] = useState(initialDate);
  const [start, setStart] = useState(initialTime);
  const [end, setEnd] = useState(() =>
    toClock(
      Math.min(timeToMinutes(initialTime) + DEFAULT_MINUTES, 23 * 60 + 59),
    ),
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  // Moving the start keeps the length, as dragging a block does.
  const changeStart = (next: string) => {
    if (next && start && end) {
      const length = timeToMinutes(end) - timeToMinutes(start);
      if (length > 0)
        setEnd(toClock(Math.min(timeToMinutes(next) + length, 23 * 60 + 59)));
    }
    setStart(next);
  };

  const label = board.labels.find((item) => item.publicId === labelPublicId);
  const title = label ? `[${label.name}] ${name.trim()}` : name.trim();
  const isValid =
    !!name.trim() &&
    !!date &&
    !!start &&
    !!end &&
    timeToMinutes(end) > timeToMinutes(start);
  const reason = !name.trim()
    ? t`Give the event a name`
    : !start || !end || timeToMinutes(end) <= timeToMinutes(start)
      ? t`The end has to come after the start`
      : null;

  const create = useMutation({
    mutationFn: async () => {
      const list = listFor(board, date);
      if (!list) throw new Error(t`This board has no list to add it to.`);
      const {
        data: { publicId },
      } = await createCard({
        title,
        description: "",
        listPublicId: list.publicId,
        labelPublicIds: label ? [label.publicId] : [],
        memberPublicIds: [],
        position: "end",
      });
      await scheduleCard(publicId, {
        startAt: zonedDateTimeToUtc(date, start, board.timezone).toISOString(),
        endAt: zonedDateTimeToUtc(date, end, board.timezone).toISOString(),
      });
    },
    onSuccess: async () => {
      await boardCache.invalidate(board.publicId);
      onClose();
    },
    onError: (failure) => {
      // The card may exist without its time: show it on the board anyway.
      void boardCache.invalidate(board.publicId);
      setError(
        getApiBadRequestMessage(failure) ??
          (failure instanceof Error && failure.message
            ? failure.message
            : t`The event wasn't created. Check your connection and try again.`),
      );
    },
  });

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-[44] bg-black/45 backdrop-blur-[3px]"
      />
      <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--titlebar-height,0px)+0.625rem)] z-[45] flex justify-center px-3">
        <motion.form
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={transition}
          style={{ borderRadius: 30 }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-event-title"
          onSubmit={(event) => {
            event.preventDefault();
            if (isValid && !create.isPending) {
              setError(null);
              create.mutate();
            }
          }}
          className="follows-theme island-surface pointer-events-auto w-full max-w-[26rem] p-5 shadow-float"
        >
          <h1
            id="new-event-title"
            className="mb-4 text-[22px] leading-7 font-bold tracking-tight text-dark-1000"
          >
            {t`New event`}
          </h1>

          <div className="grid gap-3">
            <div>
              <label htmlFor="new-event-name" className={fieldLabel}>
                {t`Name`}
              </label>
              <input
                ref={nameRef}
                id="new-event-name"
                type="text"
                maxLength={500}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={t`e.g. Meeting with the team`}
                className={field}
              />
            </div>

            <div>
              <label htmlFor="new-event-project" className={fieldLabel}>
                {t`Project (optional)`}
              </label>
              <select
                id="new-event-project"
                value={labelPublicId}
                onChange={(event) => setLabelPublicId(event.target.value)}
                className={field}
              >
                <option value="">{t`No project`}</option>
                {board.labels.map((item) => (
                  <option key={item.publicId} value={item.publicId}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-[1.4fr_1fr_1fr] gap-2">
              <div>
                <label htmlFor="new-event-date" className={fieldLabel}>
                  {t`Day`}
                </label>
                <input
                  id="new-event-date"
                  type="date"
                  required
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                  className={field}
                />
              </div>
              <div>
                <label htmlFor="new-event-start" className={fieldLabel}>
                  {t`Starts at`}
                </label>
                <input
                  id="new-event-start"
                  type="time"
                  required
                  step={300}
                  value={start}
                  onChange={(event) => changeStart(event.target.value)}
                  className={twMerge(field, "px-2 tabular-nums")}
                />
              </div>
              <div>
                <label htmlFor="new-event-end" className={fieldLabel}>
                  {t`Ends at`}
                </label>
                <input
                  id="new-event-end"
                  type="time"
                  required
                  step={300}
                  value={end}
                  onChange={(event) => setEnd(event.target.value)}
                  className={twMerge(field, "px-2 tabular-nums")}
                />
              </div>
            </div>

            <p className="text-xs text-dark-800">
              {t`It goes into the calendar and the planner at this time.`}
            </p>

            {error && (
              <p role="alert" className="text-xs font-medium text-[#ff6961]">
                {error}
              </p>
            )}
          </div>

          <footer className="mt-5 flex items-center justify-end gap-2">
            {reason && name && (
              <span className="mr-auto text-xs text-dark-800">{reason}</span>
            )}
            <button type="button" onClick={onClose} className={secondary}>
              {t`Cancel`}
            </button>
            <button
              type="submit"
              disabled={!isValid || create.isPending}
              className={primary}
            >
              {create.isPending ? t`Creating…` : t`Create event`}
            </button>
          </footer>
        </motion.form>
      </div>
    </>
  );
}
