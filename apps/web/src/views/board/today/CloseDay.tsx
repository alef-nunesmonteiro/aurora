import type { Transition } from "framer-motion";
import type { ReactNode } from "react";
import { t } from "@lingui/core/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { HiCheck } from "react-icons/hi2";

import {
  closeBoardDay,
  getGetBoardDayQueryKey,
  getGetDayStreakQueryKey,
} from "@kan/api-client/hooks";
import { addDays } from "@kan/shared/utils";

import type { TodayData } from "./useToday";
import type { BoardDetail } from "~/utils/boardCache";
import { useLocalisation } from "~/hooks/useLocalisation";
import { toAppleHue } from "~/utils/projectHue";
import { twMerge } from "~/utils/twMerge";
import { flattenCards, minutesLabel } from "../planner/plannerUtils";
import {
  CardTitle,
  DecisionRow,
  primary,
  secondary,
  toClock,
} from "./DecisionRow";
import { TodayRings } from "./TodayRings";
import { slotLabels, useDayDecisions } from "./useDayDecisions";

const NEUTRAL = "#8e8e93";

type Step = 1 | 2 | 3;

/**
 * "Encerrar o dia": confirm what was delivered, give everything still open
 * a place (tomorrow, another day, the backlog, or drop it), then close the
 * day with its rings and a line about it. Nothing is left to think about.
 */
export function CloseDay({
  board,
  today,
  canEdit,
  onClose,
}: {
  board: BoardDetail;
  today: TodayData;
  canEdit: boolean;
  onClose: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const { dateLocale } = useLocalisation();
  const queryClient = useQueryClient();
  const firstRef = useRef<HTMLButtonElement>(null);
  const timeZone = board.timezone;
  const todayDate = today.clock.today;
  const tomorrow = addDays(todayDate, 1);
  const transition: Transition = reduceMotion
    ? { duration: 0 }
    : { duration: 0.2, ease: "easeOut" };
  const [step, setStep] = useState<Step>(1);
  const [note, setNote] = useState("");
  const { deliver, postpone, drop, onError, busy } = useDayDecisions(
    board.publicId,
  );

  useEffect(() => {
    firstRef.current?.focus({ preventScroll: true });
  }, [step]);

  // The day's cards: those with a time today, and today's list without one.
  const cards = useMemo(() => flattenCards(board.lists), [board.lists]);
  const dayCards = useMemo(() => {
    const timed = new Set(today.blocks.map((card) => card.publicId));
    const untimed = cards.filter(
      (card) =>
        !timed.has(card.publicId) &&
        !card.startAt &&
        card.list.kind === "day" &&
        card.list.date === todayDate,
    );
    return [...today.blocks, ...untimed];
  }, [cards, today.blocks, todayDate]);
  const delivered = dayCards.filter((card) => card.status === "done");
  const open = dayCards.filter(
    (card) => card.status !== "done" && !card.isOngoing,
  );
  const hueOf = (card: (typeof cards)[number]) =>
    toAppleHue(card.labels[0]?.colourCode) ?? NEUTRAL;
  const backlogList = board.lists.find((list) => list.kind === "backlog");

  const close = useMutation({
    mutationFn: () =>
      closeBoardDay(board.publicId, note.trim() ? { note: note.trim() } : {}),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: getGetBoardDayQueryKey(board.publicId),
        }),
        queryClient.invalidateQueries({
          queryKey: getGetDayStreakQueryKey(board.publicId),
        }),
      ]);
      onClose();
    },
    onError,
  });

  const dateLabel = format(new Date(`${todayDate}T12:00:00`), "EEEE, d MMM", {
    locale: dateLocale,
  });
  const blockOf = new Map(today.blocks.map((card) => [card.publicId, card]));
  const timeOf = (publicId: string) => {
    const block = blockOf.get(publicId);
    return block
      ? `${toClock(block.startMinutes)}–${toClock(block.endMinutes)}`
      : t`No time`;
  };

  const header = (
    <header className="flex items-start gap-4 px-6 pt-5 pb-3">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-dark-800 first-letter:uppercase">
          {dateLabel}
        </p>
        <h1 className="text-[26px] leading-8 font-bold tracking-tight text-dark-1000">
          {t`Close the day`}
        </h1>
      </div>
      <button type="button" onClick={onClose} className={secondary}>
        {t`Not now`}
      </button>
    </header>
  );

  const stepBar = (
    <div className="flex gap-1.5 px-6 pb-4" aria-hidden="true">
      {[1, 2, 3].map((index) => (
        <span
          key={index}
          className={twMerge(
            "h-1 flex-1 rounded-full bg-dark-300 transition-colors",
            index <= step && "bg-dark-1000",
          )}
        />
      ))}
    </div>
  );

  let body: ReactNode = null;

  if (step === 1)
    body = (
      <>
        <div className="px-6">
          <h2 className="text-[17px] font-semibold text-dark-1000">
            {t`What you delivered`}
          </h2>
          <p className="mt-0.5 mb-3 text-[13px] text-dark-800">
            {t`Check it. If you forgot to mark something, mark it here.`}
          </p>
        </div>
        <ul className="grid max-h-[50vh] gap-1.5 overflow-y-auto px-6">
          {[...delivered, ...open].map((card) => {
            const done = card.status === "done";
            return (
              <li
                key={card.publicId}
                className="flex items-center gap-3 rounded-[14px] bg-dark-100 px-3 py-2.5"
              >
                <span className="min-w-0 flex-1">
                  <CardTitle title={card.title} hue={hueOf(card)} />
                  <span className="mt-0.5 block pl-4 text-xs text-dark-800">
                    {timeOf(card.publicId)}
                  </span>
                </span>
                {done ? (
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#30d158] text-[#000]">
                    <HiCheck className="h-4 w-4" aria-label={t`Delivered`} />
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={busy || !canEdit}
                    onClick={() => deliver.mutate(card.publicId)}
                    className="h-7 shrink-0 rounded-full bg-dark-300 px-3 text-xs font-semibold text-dark-1000 transition-colors hover:bg-[#30d158] hover:text-[#000] disabled:opacity-40"
                  >
                    {t`I delivered it`}
                  </button>
                )}
              </li>
            );
          })}
          {!dayCards.length && (
            <li className="rounded-[14px] bg-dark-100 px-3 py-4 text-[13px] text-dark-800">
              {t`Nothing was planned for today.`}
            </li>
          )}
        </ul>
        <footer className="flex items-center justify-end gap-3 px-6 pt-4 pb-5">
          <span className="text-xs text-dark-800">
            {t`${delivered.length} of ${dayCards.length} delivered`}
          </span>
          <button
            ref={firstRef}
            type="button"
            onClick={() => setStep(open.length ? 2 : 3)}
            className={primary}
          >
            {t`Continue`}
          </button>
        </footer>
      </>
    );

  if (step === 2)
    body = (
      <>
        <div className="px-6">
          <h2 className="text-[17px] font-semibold text-dark-1000">
            {t`Where what's left goes`}
          </h2>
          <p className="mt-0.5 mb-3 text-[13px] text-dark-800">
            {t`Deciding now is what takes it off your mind tonight.`}
          </p>
        </div>
        <ul className="grid max-h-[50vh] gap-1.5 overflow-y-auto px-6">
          {open.map((card) => {
            const slot = slotLabels(card, timeZone);
            return (
              <DecisionRow
                key={card.publicId}
                id={card.publicId}
                title={card.title}
                hue={hueOf(card)}
                meta={[
                  slot.time ?? t`No time`,
                  card.postponedCount
                    ? t`postponed ${card.postponedCount}×`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                quickLabel={t`Tomorrow`}
                quickTitle={slot.time ? t`Tomorrow, same time` : undefined}
                minDate={tomorrow}
                durationLabel={slot.duration}
                hasBacklog={!!backlogList}
                askWhy
                disabled={busy || !canEdit}
                onQuick={(reason) =>
                  postpone.mutate({
                    cardPublicId: card.publicId,
                    date: tomorrow,
                    reason,
                  })
                }
                onOtherDay={(date, reason) =>
                  postpone.mutate({ cardPublicId: card.publicId, date, reason })
                }
                onBacklog={(reason) =>
                  backlogList &&
                  postpone.mutate({
                    cardPublicId: card.publicId,
                    listPublicId: backlogList.publicId,
                    reason,
                  })
                }
                onDrop={(reason) =>
                  drop.mutate({ cardPublicId: card.publicId, reason })
                }
              />
            );
          })}
        </ul>
        <footer className="flex items-center justify-between gap-3 px-6 pt-4 pb-5">
          <button
            type="button"
            onClick={() => setStep(1)}
            className={secondary}
          >
            {t`Back`}
          </button>
          <span className="flex items-center gap-3">
            <span className="text-xs text-dark-800">
              {open.length
                ? t`${open.length} still waiting for a decision`
                : t`All decided`}
            </span>
            <button
              ref={firstRef}
              type="button"
              disabled={open.length > 0}
              onClick={() => setStep(3)}
              className={primary}
            >
              {t`Continue`}
            </button>
          </span>
        </footer>
      </>
    );

  if (step === 3)
    body = (
      <>
        <div className="grid justify-items-center px-6 pt-1 text-center">
          <TodayRings data={today} />
          <h2 className="mt-3 text-[22px] font-bold tracking-tight text-dark-1000">
            {t`How today went`}
          </h2>
          <p className="mt-0.5 mb-4 text-[13px] text-dark-800">
            {[
              t`${delivered.length} of ${dayCards.length} delivered`,
              today.rings.routine.total
                ? t`routine ${today.rings.routine.done} of ${today.rings.routine.total}`
                : null,
              t`${minutesLabel(Math.round(today.rings.focus.minutes))} of focus`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <label className="sr-only" htmlFor="close-day-note">
            {t`One line about today`}
          </label>
          <textarea
            id="close-day-note"
            rows={2}
            maxLength={500}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={t`One line about today (optional)`}
            className="w-full resize-none rounded-[14px] border-0 bg-dark-100 px-3 py-2.5 text-[13.5px] text-dark-1000 placeholder:text-dark-700"
          />
        </div>
        <footer className="flex items-center justify-between gap-3 px-6 pt-4 pb-5">
          <button
            type="button"
            onClick={() => setStep(open.length ? 2 : 1)}
            className={secondary}
          >
            {t`Back`}
          </button>
          <button
            ref={firstRef}
            type="button"
            disabled={close.isPending || open.length > 0}
            onClick={() => close.mutate()}
            className={primary}
          >
            {t`Close the day`}
          </button>
        </footer>
      </>
    );

  return (
    <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--titlebar-height,0px)+0.625rem)] z-[45] flex justify-center px-3">
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={transition}
        style={{ borderRadius: 34 }}
        role="dialog"
        aria-modal="true"
        aria-label={t`Close the day`}
        className="follows-theme island-surface pointer-events-auto flex max-h-[calc(100dvh-5.75rem-var(--titlebar-height,0px))] w-full max-w-[44rem] flex-col overflow-hidden shadow-float"
      >
        {header}
        {stepBar}
        {body}
      </motion.div>
    </div>
  );
}
