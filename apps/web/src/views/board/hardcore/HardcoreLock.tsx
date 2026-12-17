import type { ReactNode } from "react";
import { t } from "@lingui/core/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { HiCheck, HiFire, HiOutlineSun } from "react-icons/hi2";

import type { DelayReasonsDtoReasonsItemReason } from "@kan/api-client/hooks";
import {
  cancelCard,
  completeCard,
  getGetBoardDayQueryKey,
  getGetCardQueryKey,
  getGetLeftBehindCardsQueryKey,
  postponeCard,
  releaseHardcore,
  saveDelayReasons,
  scheduleCard,
  snoozeHardcore,
  updateChecklistItem,
  useGetCard,
} from "@kan/api-client/hooks";
import {
  addDays,
  getZonedTime,
  timeToMinutes,
  zonedDateTimeToUtc,
} from "@kan/shared/utils";

import type { TodayData } from "../today/useToday";
import type { HardcoreData } from "./useHardcore";
import type { BoardDetail } from "~/utils/boardCache";
import { usePopup } from "~/providers/popup";
import { getApiBadRequestMessage } from "~/utils/apiError";
import { useBoardCache } from "~/utils/boardCache";
import { projectColour } from "~/utils/cardProject";
import { toAppleHue } from "~/utils/projectHue";
import { RUSH_ENDED_EVENT, useRush } from "~/utils/rush";
import { twMerge } from "~/utils/twMerge";
import { flattenCards, minutesLabel } from "../planner/plannerUtils";
import {
  CardTitle,
  chip,
  primary,
  secondary,
  toClock,
} from "../today/DecisionRow";
import { FocusDeck } from "../today/FocusDeck";
import { nextSlots, WORKDAY_END } from "./hardcore";

const NEUTRAL = "#8e8e93";
const ORANGE = "#ff9f0a";
const PURPLE = "#bf5af2";
const GREEN = "#30d158";
const DEFAULT_MINUTES = 60;

type Reason = DelayReasonsDtoReasonsItemReason;
type Destination = "today" | "tomorrow" | "other" | "cancel";
type Step = 0 | 1 | 2 | 3 | 4 | 5;

const REASONS: Reason[] = [
  "ran_out_of_time",
  "got_stuck",
  "something_came_up",
  "underestimated",
  "tired",
  "distracted",
];

export const reasonLabel = (reason: Reason) =>
  ({
    ran_out_of_time: t`Ran out of time`,
    got_stuck: t`I got stuck`,
    something_came_up: t`Something came up`,
    underestimated: t`I underestimated the time`,
    tired: t`Tired`,
    distracted: t`I got distracted`,
  })[reason];

interface LateCard {
  publicId: string;
  title: string;
  hue: string;
  /** When it was planned, as shown under its title. */
  planned: string;
  minutes: number;
}

/**
 * Hardcore Mode: the island's countdown, then the lock. The app stays
 * behind it until the person says why each late card is late, gives each
 * one a destination and delivers one of those kept for today. In the
 * evening it starts with a minute of breathing, then goes one card at a
 * time until the day can be closed.
 */
export function HardcoreLock({
  board,
  today,
  hardcore,
  canEdit,
  onCloseDay,
}: {
  board: BoardDetail;
  today: TodayData;
  hardcore: HardcoreData;
  canEdit: boolean;
  /** Opens "Encerrar o dia", for the end of the evening flow. */
  onCloseDay: () => void;
}) {
  const [openSession, setOpenSession] = useState<{
    publicId: string;
    trigger: string;
  } | null>(null);
  const locked = hardcore.locked;

  // The lock opens with its session and stays until the person leaves the
  // "liberado" screen, even once the server has released it.
  useEffect(() => {
    if (locked)
      setOpenSession({ publicId: locked.publicId, trigger: locked.trigger });
  }, [locked]);

  if (hardcore.warning && !openSession)
    return (
      <Warning
        trigger={hardcore.warning.trigger}
        secondsLeft={hardcore.warning.secondsLeft}
        lateCount={hardcore.late.length}
      />
    );

  // The late cards are taken once, as the lock opens: wait for them.
  if (!openSession || !hardcore.ready) return null;
  const session =
    locked?.publicId === openSession.publicId
      ? locked
      : { ...openSession, reasons: [] };

  return (
    <LockFlow
      key={openSession.publicId}
      board={board}
      today={today}
      hardcore={hardcore}
      canEdit={canEdit}
      session={session}
      onLeave={() => setOpenSession(null)}
      onCloseDay={() => {
        setOpenSession(null);
        onCloseDay();
      }}
    />
  );
}

/** The island before the lock: why, and how long until it locks. */
function Warning({
  trigger,
  secondsLeft,
  lateCount,
}: {
  trigger: string;
  secondsLeft: number;
  lateCount: number;
}) {
  const reduceMotion = useReducedMotion();
  const why =
    trigger === "yesterday"
      ? t`Late cards from yesterday`
      : lateCount === 1
        ? t`1 late card`
        : t`${lateCount} late cards`;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--titlebar-height,0px)+0.625rem)] z-[61] flex justify-center px-3">
      <motion.div
        role="status"
        aria-live="polite"
        initial={reduceMotion ? false : { opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        className="follows-theme island-surface pointer-events-auto flex items-center gap-3 rounded-full py-2 pr-4 pl-4 shadow-float"
      >
        <span
          aria-hidden="true"
          className="h-2 w-2 rounded-full motion-safe:animate-pulse"
          style={{ backgroundColor: trigger === "evening" ? PURPLE : ORANGE }}
        />
        <span className="text-[13px] font-semibold text-dark-1000">
          {t`Hardcore Mode`}
        </span>
        <span className="text-xs text-dark-800">{why}</span>
        <span
          className="text-xs font-semibold tabular-nums"
          style={{ color: trigger === "evening" ? PURPLE : ORANGE }}
        >
          {t`locks in ${secondsLeft}s`}
        </span>
      </motion.div>
    </div>
  );
}

function LockFlow({
  board,
  today,
  hardcore,
  canEdit,
  session,
  onLeave,
  onCloseDay,
}: {
  board: BoardDetail;
  today: TodayData;
  hardcore: HardcoreData;
  canEdit: boolean;
  session: {
    publicId: string;
    trigger: string;
    reasons: { cardPublicId: string; reason: Reason; note: string | null }[];
  };
  onLeave: () => void;
  onCloseDay: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const queryClient = useQueryClient();
  const boardCache = useBoardCache();
  const { showPopup } = usePopup();
  const panelRef = useRef<HTMLDivElement>(null);
  const timeZone = board.timezone;
  const todayDate = today.clock.today;
  const tomorrow = addDays(todayDate, 1);
  const isYesterday = session.trigger === "yesterday";
  const isEvening = session.trigger === "evening";
  const accent = isEvening ? PURPLE : ORANGE;

  const allCards = useMemo(() => flattenCards(board.lists), [board.lists]);
  const hueOf = (publicId: string) => {
    const card = allCards.find((item) => item.publicId === publicId);
    return toAppleHue(card ? projectColour(card) : null) ?? NEUTRAL;
  };

  // The late cards, as they were when the lock opened: replanning moves
  // them, and the list mustn't change under the person.
  const [cards, setCards] = useState<LateCard[]>(() => {
    if (isYesterday)
      return hardcore.yesterdayCards.map((card) => {
        const start = card.startAt ? new Date(card.startAt) : null;
        const end = card.endAt ? new Date(card.endAt) : null;
        const minutes =
          start && end
            ? timeToMinutes(getZonedTime(end, timeZone)) -
              timeToMinutes(getZonedTime(start, timeZone))
            : DEFAULT_MINUTES;
        return {
          publicId: card.publicId,
          title: card.title,
          hue: hueOf(card.publicId),
          planned: t`Planned for yesterday`,
          minutes: minutes > 0 ? minutes : DEFAULT_MINUTES,
        };
      });
    return hardcore.late.map((card) => ({
      publicId: card.publicId,
      title: card.title,
      hue: hueOf(card.publicId),
      planned: t`Planned for ${toClock(card.startMinutes)}–${toClock(card.endMinutes)}`,
      minutes: card.endMinutes - card.startMinutes || DEFAULT_MINUTES,
    }));
  });

  const [step, setStep] = useState<Step>(cards.length ? 1 : 3);
  const [reasons, setReasons] = useState<Record<string, Reason>>(() =>
    Object.fromEntries(
      session.reasons.map((item) => [item.cardPublicId, item.reason]),
    ),
  );
  const [notes, setNotes] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      session.reasons.map((item) => [item.cardPublicId, item.note ?? ""]),
    ),
  );
  const [destinations, setDestinations] = useState<Record<string, Destination>>(
    {},
  );
  const [otherDates, setOtherDates] = useState<Record<string, string>>({});
  // "Cancel it" from the card in focus, with the reason picked there.
  const [cancelWhy, setCancelWhy] = useState<Record<string, string>>({});
  // A new key brings every card back to the deck ("Redo").
  const [deckKey, setDeckKey] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [delivered, setDelivered] = useState<string[]>([]);
  const released = delivered.length > 0;
  const rush = useRush();

  const onError = (error: unknown) =>
    showPopup({
      header: t`Unable to save`,
      message:
        getApiBadRequestMessage(error) ??
        t`Please try again later, or contact customer support.`,
      icon: "error",
    });
  const refreshAll = () =>
    Promise.all([
      boardCache.invalidate(),
      hardcore.refresh(),
      queryClient.invalidateQueries({
        queryKey: getGetLeftBehindCardsQueryKey(board.publicId),
      }),
      queryClient.invalidateQueries({
        queryKey: getGetBoardDayQueryKey(board.publicId),
      }),
    ]);

  // A rush started here: what it delivered leaves the deck, counts as
  // delivered (which unlocks the app), and the rest is decided again.
  useEffect(() => {
    const onEnded = (event: Event) => {
      const { done, from } = (
        event as CustomEvent<{ done: string[]; from: string }>
      ).detail;
      if (from !== "hardcore" || done.length === 0) return;
      const left = cards.filter((card) => !done.includes(card.publicId));
      setCards(left);
      setDestinations({});
      setOtherDates({});
      setCancelWhy({});
      setDeckKey((key) => key + 1);
      setDelivered((list) => [...list, ...done]);
      if (!released && done[0])
        void releaseHardcore(board.publicId, session.publicId, {
          cardPublicId: done[0],
        })
          .catch(() => undefined)
          .finally(refreshAll);
      if (!left.length) setStep(5);
    };
    window.addEventListener(RUSH_ENDED_EVENT, onEnded);
    return () => window.removeEventListener(RUSH_ENDED_EVENT, onEnded);
  });

  // Focus: the first control of each step, and Tab stays inside the lock.
  useEffect(() => {
    const first =
      panelRef.current?.querySelector<HTMLElement>("[data-autofocus]");
    (first ?? panelRef.current)?.focus({ preventScroll: true });
  }, [step]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;
      const focusable = [
        ...panelRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex="0"]',
        ),
      ];
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      if (
        event.shiftKey &&
        (active === first || !panelRef.current.contains(active))
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (active === last || !panelRef.current.contains(active))
      ) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  // Slots for the cards kept for today, from the next quarter on.
  const keptForToday = cards.filter(
    (card) => destinations[card.publicId] === "today",
  );
  const dayEnd = today.clock.minutes < WORKDAY_END ? WORKDAY_END : 24 * 60;
  const slots = useMemo(() => {
    const ids = new Set(cards.map((card) => card.publicId));
    const found = nextSlots({
      durations: keptForToday.map((card) => card.minutes),
      minutes: today.clock.minutes,
      busy: today.blocks.filter(
        (block) => !ids.has(block.publicId) && block.status !== "done",
      ),
      dayEnd,
    });
    return new Map(
      keptForToday.map((card, index) => [card.publicId, found[index] ?? null]),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recomputed from the chosen destinations
  }, [destinations, today.blocks, today.clock.minutes, cards, dayEnd]);
  const overflow = [...slots.values()].some((slot) => slot === null);

  const saveReasons = useMutation({
    mutationFn: () =>
      saveDelayReasons(board.publicId, session.publicId, {
        reasons: cards.map((card) => ({
          cardPublicId: card.publicId,
          reason: reasons[card.publicId] ?? "ran_out_of_time",
          note: notes[card.publicId]?.trim() || null,
        })),
      }),
    onSuccess: () => setStep(2),
    onError,
  });

  const applyPlan = useMutation({
    mutationFn: async () => {
      for (const card of cards) {
        const reason = reasons[card.publicId];
        const why = reason ? reasonLabel(reason) : undefined;
        const destination = destinations[card.publicId];
        if (destination === "today") {
          const slot = slots.get(card.publicId);
          if (!slot) continue;
          await scheduleCard(card.publicId, {
            startAt: zonedDateTimeToUtc(
              todayDate,
              toClock(slot.startMinutes),
              timeZone,
            ).toISOString(),
            endAt: zonedDateTimeToUtc(
              todayDate,
              toClock(slot.endMinutes),
              timeZone,
            ).toISOString(),
          });
        } else if (destination === "tomorrow")
          await postponeCard(card.publicId, { date: tomorrow, reason: why });
        else if (destination === "other")
          await postponeCard(card.publicId, {
            date: otherDates[card.publicId] ?? tomorrow,
            reason: why,
          });
        else if (destination === "cancel")
          await cancelCard(card.publicId, {
            reason: cancelWhy[card.publicId] ?? why ?? t`Cancelled`,
          });
      }
    },
    onSuccess: () => {
      const kept = cards.filter(
        (card) => destinations[card.publicId] === "today",
      );
      setPicked(kept.length === 1 ? (kept[0]?.publicId ?? null) : null);
      setStep(3);
    },
    onError,
    onSettled: refreshAll,
  });

  const snooze = useMutation({
    mutationFn: () => snoozeHardcore(board.publicId, session.publicId),
    onSuccess: () => {
      void hardcore.refresh();
      onLeave();
    },
    onError,
  });

  // A card that was done but never checked off: done now, out of the list.
  const markDone = useMutation({
    mutationFn: (cardPublicId: string) => completeCard(cardPublicId),
    onSuccess: (_data, cardPublicId) => {
      const left = cards.filter((card) => card.publicId !== cardPublicId);
      setCards(left);
      if (!left.length) setStep(3);
    },
    onError,
    onSettled: refreshAll,
  });

  const deliver = useMutation({
    mutationFn: async (cardPublicId: string) => {
      await completeCard(cardPublicId);
      if (!released)
        await releaseHardcore(board.publicId, session.publicId, {
          cardPublicId,
        });
    },
    onSuccess: (_data, cardPublicId) => {
      setDelivered((list) => [...list, cardPublicId]);
      setPicked(null);
      setStep(5);
    },
    onError,
    onSettled: refreshAll,
  });

  // What can be picked: the cards kept for today and not yet delivered;
  // with no late cards (or none kept), the day's open blocks.
  const pickable: LateCard[] = useMemo(() => {
    const kept = cards.filter(
      (card) =>
        destinations[card.publicId] === "today" &&
        !delivered.includes(card.publicId),
    );
    if (kept.length || cards.length) return kept;
    return today.blocks
      .filter(
        (block) =>
          block.status !== "done" && !delivered.includes(block.publicId),
      )
      .map((block) => ({
        publicId: block.publicId,
        title: block.title,
        hue: hueOf(block.publicId),
        planned: t`Planned for ${toClock(block.startMinutes)}–${toClock(block.endMinutes)}`,
        minutes: block.endMinutes - block.startMinutes,
      }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hueOf reads allCards
  }, [cards, destinations, delivered, today.blocks, allCards]);

  // Nothing left to decide and nothing open for today (it was all sorted
  // out before the lock showed): the lock lets go on its own, instead of
  // holding the app with nothing to do.
  const nothingLeft = !cards.length && !pickable.length && !released;
  const releaseEmpty = useMutation({
    mutationFn: () => releaseHardcore(board.publicId, session.publicId, {}),
    onSuccess: () => {
      void refreshAll();
      onLeave();
    },
    onError,
  });
  const releaseEmptyRef = useRef(releaseEmpty);
  useEffect(() => {
    releaseEmptyRef.current = releaseEmpty;
  });
  useEffect(() => {
    if (nothingLeft && step === 3) releaseEmptyRef.current.mutate();
  }, [nothingLeft, step]);

  const reasonOf = (publicId: string) => {
    const reason = reasons[publicId];
    return reason ? reasonLabel(reason) : null;
  };
  const missingReasons = cards.filter((card) => !reasons[card.publicId]).length;
  const missingDestinations = cards.filter(
    (card) => !destinations[card.publicId],
  ).length;
  const hasToday = keptForToday.length > 0;
  const transition = reduceMotion
    ? { duration: 0 }
    : { duration: 0.25, ease: "easeOut" as const };

  const snoozeLink =
    !released && step <= 3 ? (
      <button
        type="button"
        disabled={hardcore.snoozeUsed || snooze.isPending}
        onClick={() => snooze.mutate()}
        className="rounded-full px-1 text-xs text-dark-800 underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-dark-1000 focus-visible:outline-none disabled:no-underline disabled:opacity-50"
      >
        {hardcore.snoozeUsed
          ? t`You already postponed today`
          : t`I'm in a meeting · postpone 30 min`}
      </button>
    ) : null;

  let body: ReactNode = null;

  if (step === 1)
    body = (
      <>
        <StepHead
          title={
            isYesterday
              ? cards.length === 1
                ? t`Why wasn't this card done yesterday?`
                : t`Why weren't these ${cards.length} cards done yesterday?`
              : cards.length === 1
                ? t`Why is this card late?`
                : t`Why are these ${cards.length} cards late?`
          }
          hint={
            isEvening
              ? t`Pick a reason for each card. It's not a scolding: it's so you can see what makes you late.`
              : t`Pick a reason for each card. It's saved and shows up in the week review.`
          }
        />
        <ul className="grid grid-cols-1 gap-1.5 px-6">
          {cards.map((card, index) => (
            <li
              key={card.publicId}
              className="grid grid-cols-1 gap-2 rounded-[14px] bg-dark-100 px-3 py-2.5"
            >
              <span className="flex min-w-0 items-start gap-2">
                <span className="min-w-0 flex-1">
                  <CardTitle title={card.title} hue={card.hue} />
                  <span
                    className="mt-0.5 block pl-4 text-xs"
                    style={{ color: accent }}
                  >
                    {card.planned}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={markDone.isPending}
                  onClick={() => markDone.mutate(card.publicId)}
                  title={t`It was done, I just forgot to check it off`}
                  className={twMerge(
                    chip,
                    "inline-flex shrink-0 items-center gap-1 focus-visible:ring-2 focus-visible:ring-dark-1000 focus-visible:outline-none disabled:opacity-50",
                  )}
                >
                  <HiCheck className="h-3.5 w-3.5" />
                  {t`Already done`}
                </button>
              </span>
              <span
                role="group"
                aria-label={t`Why it's late`}
                className="flex flex-wrap gap-1 pl-4"
              >
                {REASONS.map((reason, reasonIndex) => (
                  <button
                    key={reason}
                    type="button"
                    data-autofocus={
                      index === 0 && reasonIndex === 0 ? true : undefined
                    }
                    aria-pressed={reasons[card.publicId] === reason}
                    onClick={() =>
                      setReasons((all) => ({ ...all, [card.publicId]: reason }))
                    }
                    className={twMerge(
                      chip,
                      "focus-visible:ring-2 focus-visible:ring-dark-1000 focus-visible:outline-none",
                      reasons[card.publicId] === reason &&
                        "bg-dark-1000 text-dark-50 hover:bg-dark-1000 hover:text-dark-50",
                    )}
                  >
                    {reasonLabel(reason)}
                  </button>
                ))}
              </span>
              {reasons[card.publicId] && (
                <span className="pl-4">
                  <label className="sr-only" htmlFor={`note-${card.publicId}`}>
                    {t`Want to explain? (optional)`}
                  </label>
                  <input
                    id={`note-${card.publicId}`}
                    type="text"
                    maxLength={500}
                    value={notes[card.publicId] ?? ""}
                    onChange={(event) =>
                      setNotes((all) => ({
                        ...all,
                        [card.publicId]: event.target.value,
                      }))
                    }
                    placeholder={t`Want to explain? (optional)`}
                    className="h-8 w-full rounded-full border-0 bg-dark-300 px-3 text-xs text-dark-1000 placeholder:text-dark-700 focus-visible:ring-2 focus-visible:ring-dark-1000"
                  />
                </span>
              )}
            </li>
          ))}
        </ul>
        <Footer>
          {snoozeLink ?? <span />}
          <span className="flex items-center gap-3">
            <span className="text-xs text-dark-800">
              {missingReasons
                ? t`${missingReasons} left to answer`
                : t`All answered`}
            </span>
            <button
              type="button"
              disabled={missingReasons > 0 || saveReasons.isPending || !canEdit}
              onClick={() => saveReasons.mutate()}
              className={primary}
            >
              {t`Continue`}
            </button>
          </span>
        </Footer>
      </>
    );

  if (step === 2)
    body = (
      <>
        <StepHead
          title={t`When will you do each card?`}
          hint={t`At least one card has to stay for today. It goes to the next free time, and you can change it later in the planner.`}
        />
        <FocusDeck
          key={deckKey}
          cards={cards.map((card) => ({
            id: card.publicId,
            title: card.title,
            hue: card.hue,
            meta: [reasonOf(card.publicId), minutesLabel(card.minutes)]
              .filter(Boolean)
              .join(" · "),
            durationLabel: minutesLabel(card.minutes),
          }))}
          quick={{
            label: t`Today`,
            icon: <HiOutlineSun className="h-5 w-5" />,
            hint: () => t`at the next free time`,
          }}
          dropLabel={t`Cancel it`}
          minDate={tomorrow}
          hasBacklog={false}
          disabled={!canEdit}
          // Decided here; saved all at once on Continue, as before.
          onQuick={(card) => {
            setDestinations((all) => ({ ...all, [card.id]: "today" }));
            return Promise.resolve();
          }}
          onOtherDay={(card, date) => {
            setDestinations((all) => ({
              ...all,
              [card.id]: date === tomorrow ? "tomorrow" : "other",
            }));
            setOtherDates((all) => ({ ...all, [card.id]: date }));
            return Promise.resolve();
          }}
          onBacklog={() => Promise.resolve()}
          onDrop={(card, reason) => {
            setDestinations((all) => ({ ...all, [card.id]: "cancel" }));
            setCancelWhy((all) => ({ ...all, [card.id]: reason }));
            return Promise.resolve();
          }}
        />
        {missingDestinations === 0 && keptForToday.length > 0 && (
          <ul className="mx-6 mt-3 grid grid-cols-1 gap-1">
            {keptForToday.map((card) => {
              const slot = slots.get(card.publicId);
              return (
                <li
                  key={card.publicId}
                  className="flex items-center gap-3 rounded-[12px] bg-dark-100 px-3 py-2"
                >
                  <span className="min-w-0 flex-1">
                    <CardTitle title={card.title} hue={card.hue} />
                  </span>
                  <span
                    className="shrink-0 text-xs font-semibold tabular-nums"
                    style={{ color: slot ? GREEN : ORANGE }}
                  >
                    {slot
                      ? `${toClock(slot.startMinutes)}–${toClock(slot.endMinutes)}`
                      : t`Doesn't fit today`}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {missingDestinations === 0 && overflow && canEdit && (
          <div className="mx-6 mt-3 flex items-center gap-3 rounded-[14px] bg-[#ff453a]/10 px-4 py-3 ring-1 ring-[#ff453a]/35">
            <HiFire className="h-5 w-5 shrink-0 text-[#ff453a]" />
            <p className="min-w-0 flex-1 text-[13px] text-dark-900">
              <b className="block text-[14px] text-dark-1000">
                {t`Out of time? Do it anyway.`}
              </b>
              {t`Pick up to 3 cards and do them one at a time, against the clock.`}
            </p>
            <button
              type="button"
              onClick={() =>
                rush.open(
                  keptForToday.map((card) => ({
                    publicId: card.publicId,
                    title: card.title,
                    minutes: card.minutes,
                  })),
                  "hardcore",
                  board.publicId,
                )
              }
              className={twMerge(primary, "shrink-0 bg-[#ff453a] text-white")}
            >
              {t`Start a rush`}
            </button>
          </div>
        )}
        <Footer>
          <span className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setStep(1)}
              className={secondary}
            >
              {t`Back`}
            </button>
            {snoozeLink}
          </span>
          <span className="flex items-center gap-3">
            <span className="text-xs text-dark-800">
              {missingDestinations
                ? t`${missingDestinations} left to decide`
                : !hasToday
                  ? t`Keep at least one for today`
                  : overflow
                    ? t`Not enough time today: move one to another day`
                    : ""}
            </span>
            {missingDestinations === 0 && (
              <button
                type="button"
                onClick={() => {
                  setDestinations({});
                  setOtherDates({});
                  setCancelWhy({});
                  setDeckKey((key) => key + 1);
                }}
                className={secondary}
              >
                {t`Redo`}
              </button>
            )}
            <button
              type="button"
              disabled={
                missingDestinations > 0 ||
                !hasToday ||
                overflow ||
                applyPlan.isPending ||
                !canEdit
              }
              onClick={() => applyPlan.mutate()}
              className={primary}
            >
              {t`Continue`}
            </button>
          </span>
        </Footer>
      </>
    );

  if (step === 3)
    body = (
      <>
        <StepHead
          title={released ? t`What's next?` : t`Which card will you do now?`}
          hint={
            released
              ? t`The app is already unlocked. If you want, keep going: one card at a time.`
              : t`Pick one. The app unlocks when you finish it.`
          }
        />
        <ul className="grid grid-cols-1 gap-1.5 px-6" role="radiogroup">
          {pickable.map((card, index) => (
            <li key={card.publicId}>
              <button
                type="button"
                role="radio"
                aria-checked={picked === card.publicId}
                data-autofocus={index === 0 ? true : undefined}
                onClick={() => setPicked(card.publicId)}
                className={twMerge(
                  "flex w-full items-center gap-3 rounded-[14px] border border-transparent bg-dark-100 px-3 py-2.5 text-left transition-colors hover:bg-dark-200 focus-visible:ring-2 focus-visible:ring-dark-1000 focus-visible:outline-none",
                  picked === card.publicId && "border-dark-900",
                )}
              >
                <span
                  aria-hidden="true"
                  className={twMerge(
                    "h-[18px] w-[18px] shrink-0 rounded-full border-2 border-dark-400",
                    picked === card.publicId && "border-[5px] border-dark-1000",
                  )}
                />
                <span className="min-w-0 flex-1">
                  <CardTitle title={card.title} hue={card.hue} />
                  <span className="mt-0.5 block pl-4 text-xs text-dark-800">
                    {slots.get(card.publicId)
                      ? t`At ${toClock(slots.get(card.publicId)?.startMinutes ?? 0)} · ${minutesLabel(card.minutes)}`
                      : minutesLabel(card.minutes)}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {!pickable.length && (
            <li className="rounded-[14px] bg-dark-100 px-3 py-4 text-[13px] text-dark-800">
              {nothingLeft
                ? t`Nothing is left for today. Unlocking the app.`
                : t`No card left for today.`}
            </li>
          )}
        </ul>
        <Footer>
          {released ? (
            <button type="button" onClick={onLeave} className={secondary}>
              {t`Stop here`}
            </button>
          ) : cards.length ? (
            <span className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setStep(2)}
                className={secondary}
              >
                {t`Back`}
              </button>
              {snoozeLink}
            </span>
          ) : (
            (snoozeLink ?? <span />)
          )}
          <button
            type="button"
            disabled={!picked}
            onClick={() => setStep(4)}
            className={primary}
          >
            {t`Start`}
          </button>
        </Footer>
      </>
    );

  if (step === 4 && picked) {
    const card =
      pickable.find((item) => item.publicId === picked) ??
      cards.find((item) => item.publicId === picked);
    body = card ? (
      <Focus
        card={card}
        released={released}
        canEdit={canEdit}
        delivering={deliver.isPending}
        onBack={() => setStep(3)}
        onDeliver={() => deliver.mutate(card.publicId)}
      />
    ) : null;
  }

  if (step === 5) {
    const last = [...cards, ...pickable].find(
      (card) => card.publicId === delivered[delivered.length - 1],
    );
    const more = pickable.length > 0;
    const count = (...values: Destination[]) =>
      cards.filter((card) => {
        const destination = destinations[card.publicId];
        return !!destination && values.includes(destination);
      }).length;
    if (isEvening && !more)
      body = (
        <div className="grid justify-items-center px-6 pt-6 pb-5 text-center">
          <span
            className="grid h-16 w-16 place-items-center rounded-full text-[#000]"
            style={{ backgroundColor: GREEN }}
          >
            <HiCheck className="h-8 w-8" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-[26px] font-bold tracking-tight text-dark-1000">
            {t`That's it for today.`}
          </h2>
          <p className="mt-1 max-w-sm text-[13px] text-dark-800">
            {delivered.length === 1
              ? t`You did 1 card after 6 pm. Close the day and go rest.`
              : t`You did ${delivered.length} cards after 6 pm, one at a time. Close the day and go rest.`}
          </p>
          <div className="mt-6 flex w-full items-center justify-between gap-3">
            <button type="button" onClick={onLeave} className={secondary}>
              {t`Back to the app`}
            </button>
            <button
              type="button"
              data-autofocus
              onClick={onCloseDay}
              className={twMerge(primary, "bg-[#30d158] text-[#000]")}
            >
              {t`Close the day`}
            </button>
          </div>
        </div>
      );
    else
      body = (
        <div className="grid justify-items-center px-6 pt-6 pb-5 text-center">
          <motion.span
            initial={reduceMotion ? false : { scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={
              reduceMotion
                ? { duration: 0 }
                : { type: "spring", stiffness: 420, damping: 18 }
            }
            className="grid h-16 w-16 place-items-center rounded-full text-[#000]"
            style={{ backgroundColor: GREEN }}
          >
            <HiCheck className="h-8 w-8" aria-hidden="true" />
          </motion.span>
          <h2 className="mt-4 text-[26px] font-bold tracking-tight text-dark-1000">
            {delivered.length === 1 ? t`App unlocked.` : t`One more card done.`}
          </h2>
          {last && (
            <p className="mt-1 text-[13px] text-dark-800">
              {delivered.length === 1
                ? t`${last.title} delivered. You can use the app normally.`
                : t`${last.title} delivered.`}
            </p>
          )}
          {cards.length > 0 && (
            <p className="mt-4 rounded-[14px] bg-dark-100 px-4 py-3 text-left text-[13px] text-dark-800">
              <span className="block">
                <b className="text-dark-1000">{t`${cards.length} reasons`}</b>{" "}
                {t`saved for the week review`}
              </span>
              <span className="block">
                {t`${count("today")} for today · ${count("tomorrow", "other")} for another day · ${count("cancel")} cancelled`}
              </span>
            </p>
          )}
          <div className="mt-6 flex w-full items-center justify-between gap-3">
            <button
              type="button"
              data-autofocus
              onClick={onLeave}
              className={more ? secondary : primary}
            >
              {t`Back to the app`}
            </button>
            {more && (
              <button
                type="button"
                onClick={() => setStep(3)}
                className={primary}
              >
                {t`Do the next one`}
              </button>
            )}
          </div>
        </div>
      );
  }

  return (
    <>
      <div
        aria-hidden="true"
        className="fixed inset-0 z-[59] bg-black/55 backdrop-blur-md motion-reduce:backdrop-blur-none"
      />
      <div className="fixed inset-0 z-[60] overflow-y-auto px-3 py-[calc(var(--titlebar-height,0px)+1.5rem)]">
        <motion.div
          ref={panelRef}
          tabIndex={-1}
          initial={reduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={transition}
          style={{ borderRadius: 34 }}
          role="dialog"
          aria-modal="true"
          aria-label={t`Hardcore Mode`}
          className="follows-theme island-surface mx-auto flex w-full max-w-[44rem] flex-col shadow-float outline-none"
        >
          {step !== 5 && (
            <>
              <header className="px-6 pt-5 pb-3">
                <p
                  className="text-xs font-semibold tracking-wide uppercase"
                  style={{ color: accent }}
                >
                  {t`Hardcore Mode`} · {toClock(today.clock.minutes)}
                </p>
                <h1 className="text-[26px] leading-8 font-bold tracking-tight text-dark-1000">
                  {isYesterday
                    ? t`Late cards from yesterday`
                    : isEvening
                      ? t`The day is ending late`
                      : t`Your day is late`}
                </h1>
              </header>
              <div className="flex gap-1.5 px-6 pb-4" aria-hidden="true">
                {[1, 2, 3].map((index) => (
                  <span
                    key={index}
                    className={twMerge(
                      "h-1 flex-1 rounded-full bg-dark-300 transition-colors",
                      index <= Math.min(step, 3) && "bg-dark-1000",
                    )}
                  />
                ))}
              </div>
            </>
          )}
          {body}
        </motion.div>
      </div>
    </>
  );
}

function StepHead({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="px-6">
      <h2 className="text-[17px] font-semibold text-dark-1000">{title}</h2>
      <p className="mt-0.5 mb-3 text-[13px] text-dark-800">{hint}</p>
    </div>
  );
}

function Footer({ children }: { children: ReactNode }) {
  return (
    <footer className="flex flex-wrap items-center justify-between gap-3 px-6 pt-4 pb-5">
      {children}
    </footer>
  );
}

/** One card on screen: a timer, its checklist, and "Entreguei". */
function Focus({
  card,
  released,
  canEdit,
  delivering,
  onBack,
  onDeliver,
}: {
  card: LateCard;
  released: boolean;
  canEdit: boolean;
  delivering: boolean;
  onBack: () => void;
  onDeliver: () => void;
}) {
  const queryClient = useQueryClient();
  const [startedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const seconds = Math.floor((now - startedAt) / 1000);
  const timer = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(
    seconds % 60,
  ).padStart(2, "0")}`;

  const detail = useGetCard(card.publicId, {
    query: { select: (res) => res.data },
  });
  const items = (detail.data?.checklists ?? []).flatMap(
    (checklist) => checklist.items,
  );
  const toggle = useMutation({
    mutationFn: (item: { publicId: string; completed: boolean }) =>
      updateChecklistItem(item.publicId, { completed: item.completed }),
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: getGetCardQueryKey(card.publicId),
      }),
  });
  const allChecked = items.every((item) => item.completed);

  return (
    <>
      <div className="grid justify-items-center px-6 text-center">
        <p className="text-xs font-semibold tracking-wide text-dark-800 uppercase">
          {t`Focus on this card`}
        </p>
        <h2 className="mt-1 text-[22px] font-bold tracking-tight text-dark-1000">
          <CardTitle title={card.title} hue={card.hue} />
        </h2>
        <p
          className="mt-3 text-[56px] leading-none font-extralight tracking-tight text-dark-1000 tabular-nums"
          aria-label={t`Time on this card`}
        >
          {timer}
        </p>
        <p className="mt-2 text-xs text-dark-800">
          {released
            ? t`The app is already unlocked. You chose to keep going.`
            : t`The app unlocks when you finish`}
        </p>
        {items.length > 0 && (
          <ul className="mt-4 grid w-full max-w-sm gap-1.5 text-left">
            {items.map((item, index) => (
              <li key={item.publicId}>
                <label className="flex cursor-pointer items-center gap-3 rounded-[14px] bg-dark-100 px-3 py-2.5 text-[13.5px] text-dark-1000 focus-within:ring-2 focus-within:ring-dark-1000">
                  <input
                    type="checkbox"
                    data-autofocus={index === 0 ? true : undefined}
                    checked={item.completed}
                    disabled={!canEdit || toggle.isPending}
                    onChange={(event) =>
                      toggle.mutate({
                        publicId: item.publicId,
                        completed: event.target.checked,
                      })
                    }
                    className="h-5 w-5 shrink-0 rounded-full border-2 border-dark-400 text-[#30d158] focus:ring-0"
                  />
                  <span
                    className={twMerge(
                      item.completed && "text-dark-700 line-through",
                    )}
                  >
                    {item.title}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Footer>
        <button type="button" onClick={onBack} className={secondary}>
          {t`Change card`}
        </button>
        <span className="flex items-center gap-3">
          {items.length > 0 && !allChecked && (
            <span className="text-xs text-dark-800">
              {t`Check the checklist`}
            </span>
          )}
          <button
            type="button"
            data-autofocus={items.length ? undefined : true}
            disabled={!allChecked || delivering || !canEdit}
            onClick={onDeliver}
            className={twMerge(
              primary,
              "bg-[#30d158] text-[#000] focus-visible:ring-2 focus-visible:ring-dark-1000 focus-visible:outline-none",
            )}
          >
            {t`I delivered it`}
          </button>
        </span>
      </Footer>
    </>
  );
}
