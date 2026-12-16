import type { Transition } from "framer-motion";
import type { ReactNode } from "react";
import { useDraggable } from "@dnd-kit/core";
import { t } from "@lingui/core/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { HiCheck, HiOutlineSun, HiPlus, HiXMark } from "react-icons/hi2";

import type { LeftBehindResponseDtoOutputCardsItem } from "@kan/api-client";
import {
  getGetBoardDayQueryKey,
  planBoardDay,
  updateCard,
  useGetLeftBehindCards,
} from "@kan/api-client/hooks";
import {
  addDays,
  analyseDay,
  DEFAULT_BLOCK_MINUTES,
  getZonedTime,
  timeToMinutes,
} from "@kan/shared/utils";

import type { DayCapacity } from "../planner/AgendaGrid";
import type { PlannerCard } from "../planner/plannerUtils";
import type {
  PlannerActions,
  PlannerDragData,
} from "../planner/usePlannerActions";
import type { TodayData } from "./useToday";
import { projectColour } from "~/utils/cardProject";
import type { BoardDetail } from "~/utils/boardCache";
import { useLocalisation } from "~/hooks/useLocalisation";
import { useBoardCache } from "~/utils/boardCache";
import { toAppleHue } from "~/utils/projectHue";
import { twMerge } from "~/utils/twMerge";
import CardView from "~/views/card";
import { AgendaGrid } from "../planner/AgendaGrid";
import {
  DEFAULT_ZOOM,
  firstFreeSlot,
  flattenCards,
  freeMinutesOf,
  minutesLabel,
  splitPlannerTitle,
  ZOOM_LEVELS,
} from "../planner/plannerUtils";
import { CardTitle, primary, secondary, toClock } from "./DecisionRow";
import { FocusDeck } from "./FocusDeck";
import { slotLabels, useDayDecisions } from "./useDayDecisions";

const NEUTRAL = "#8e8e93";
/** Where the day's free time ends, as the planner counts it (22:00). */
const DAY_END = 22 * 60;
/** Below this share of the day's free time the bar stays green. */
const CAPACITY_GOAL = 0.7;

type Step = 1 | 2 | 3;

/**
 * "Planejar o dia": what was left behind gets a decision, today gets its
 * cards, each with a time, and "Começar o dia" marks the day planned.
 * Every decision is saved as it's made, so closing halfway loses nothing.
 */
export function PlanDay({
  board,
  today,
  actions,
  canEdit,
  onClose,
}: {
  board: BoardDetail;
  today: TodayData;
  actions: PlannerActions;
  canEdit: boolean;
  onClose: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const { dateLocale } = useLocalisation();
  const queryClient = useQueryClient();
  const firstRef = useRef<HTMLButtonElement>(null);
  const timeZone = board.timezone;
  const todayDate = today.clock.today;
  const transition: Transition = reduceMotion
    ? { duration: 0 }
    : { duration: 0.2, ease: "easeOut" };

  const leftBehind = useGetLeftBehindCards(board.publicId, {
    query: { select: (res) => res.data },
  });
  const left = leftBehind.data?.cards ?? [];

  // Opens on what was left behind, or straight on today when nothing was.
  const [chosenStep, setStep] = useState<Step | null>(null);
  const step: Step | null =
    chosenStep ?? (leftBehind.data ? (left.length ? 1 : 2) : null);

  useEffect(() => {
    firstRef.current?.focus({ preventScroll: true });
  }, [step]);

  const cards = useMemo(() => flattenCards(board.lists), [board.lists]);
  // Your day: the card open beside the agenda, and the agenda's zoom.
  const [openCard, setOpenCard] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(DEFAULT_ZOOM);
  const boardCache = useBoardCache();
  const todayList = board.lists.find(
    (list) => list.kind === "day" && list.date === todayDate,
  );
  const { postpone, drop, deliver, onError } = useDayDecisions(board.publicId);
  // Into today's list, with no time: the time is yours to pick in Your day.
  const addToToday = useMutation({
    mutationFn: (cardPublicId: string) =>
      updateCard(cardPublicId, { listPublicId: todayList?.publicId ?? "" }),
    onSettled: () => boardCache.invalidate(board.publicId),
    onError,
  });
  const hueOf = (publicId: string) => {
    const card = cards.find((c) => c.publicId === publicId);
    return toAppleHue((card ? projectColour(card) : null)) ?? NEUTRAL;
  };
  const backlogList = board.lists.find((list) => list.kind === "backlog");

  const plan = useMutation({
    mutationFn: () => planBoardDay(board.publicId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: getGetBoardDayQueryKey(board.publicId),
      });
      onClose();
    },
    onError,
  });

  const dateLabel = format(new Date(`${todayDate}T12:00:00`), "EEEE, d MMM", {
    locale: dateLocale,
  });
  const dayLabel = (date: string) =>
    format(new Date(`${date}T12:00:00`), "EEE d/MM", { locale: dateLocale });

  const leftMeta = (card: LeftBehindResponseDtoOutputCardsItem) =>
    [
      t`Was for ${dayLabel(card.plannedDay)}`,
      slotLabels(card, timeZone).time,
      card.postponedCount ? t`postponed ${card.postponedCount}×` : null,
    ]
      .filter(Boolean)
      .join(" · ");

  // Today: what's left of it, and what's planned in it.
  const pending = today.blocks.filter((card) => card.status !== "done");
  const free = freeMinutesOf(today.blocks, today.clock.minutes);
  const planned = pending
    .filter((card) => card.endMinutes > today.clock.minutes)
    .reduce(
      (sum, card) =>
        sum +
        card.endMinutes -
        Math.max(
          card.startMinutes,
          Math.min(today.clock.minutes, card.endMinutes),
        ),
      0,
    );
  const span = planned + free;
  const share = span ? planned / span : 1;
  const nextSlot = firstFreeSlot(
    today.blocks,
    DEFAULT_BLOCK_MINUTES,
    today.clock.minutes,
  );
  const todayIds = new Set(today.blocks.map((card) => card.publicId));
  // Today's cards still without a time: in today's list, waiting for a slot.
  const loose = cards.filter(
    (card) =>
      !todayIds.has(card.publicId) &&
      card.status !== "done" &&
      !card.isOngoing &&
      !card.startAt &&
      card.list.kind === "day" &&
      card.list.date === todayDate,
  );
  const candidates = cards.filter(
    (card) =>
      !todayIds.has(card.publicId) &&
      card.status !== "done" &&
      !card.isOngoing &&
      card.list.kind === "backlog",
  );
  const capacity: Record<string, DayCapacity> = {
    [todayDate]: {
      ...analyseDay(
        today.blocks.flatMap((card) =>
          card.startAt && card.endAt
            ? [
                {
                  id: card.publicId,
                  startAt: new Date(card.startAt),
                  endAt: new Date(card.endAt),
                },
              ]
            : [],
        ),
        {
          date: todayDate,
          timeZone,
          cardCount: today.blocks.length + loose.length,
        },
      ),
      freeMinutes: free,
    },
  };

  const header = (
    <header className="flex items-start gap-4 px-6 pt-5 pb-3">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-dark-800 first-letter:uppercase">
          {dateLabel}
        </p>
        <h1 className="text-[26px] leading-8 font-bold tracking-tight text-dark-1000">
          {t`Plan the day`}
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
            step !== null && index <= step && "bg-dark-1000",
          )}
        />
      ))}
    </div>
  );

  let body: ReactNode = (
    <div className="mx-6 mb-6 h-40 animate-pulse rounded-2xl bg-dark-100" />
  );

  if (step === 1)
    body = (
      <>
        <div className="px-6">
          <h2 className="text-[17px] font-semibold text-dark-1000">
            {t`What was left behind`}
          </h2>
          <p className="mt-0.5 mb-3 text-[13px] text-dark-800">
            {t`Throw each card to a side. Nothing moves to today on its own.`}
          </p>
        </div>
        <FocusDeck
          cards={left.map((card) => ({
            id: card.publicId,
            title: card.title,
            hue: hueOf(card.publicId),
            meta: leftMeta(card),
            postponedCount: card.postponedCount,
            durationLabel: slotLabels(card, timeZone).duration,
          }))}
          quick={{
            label: t`Today`,
            icon: <HiOutlineSun className="h-5 w-5" />,
            hint: (deckCard) => {
              const card = left.find((item) => item.publicId === deckCard.id);
              if (!card?.startAt) return t`without a time`;
              return timeToMinutes(
                getZonedTime(new Date(card.startAt), timeZone),
              ) > today.clock.minutes
                ? t`same time`
                : t`at the next quarter hour`;
            },
          }}
          minDate={addDays(todayDate, 1)}
          hasBacklog={!!backlogList}
          disabled={!canEdit}
          onQuick={(card) =>
            postpone.mutateAsync({ cardPublicId: card.id, date: todayDate })
          }
          onOtherDay={(card, date, reason) =>
            postpone.mutateAsync({ cardPublicId: card.id, date, reason })
          }
          onBacklog={(card, reason) =>
            backlogList
              ? postpone.mutateAsync({
                  cardPublicId: card.id,
                  listPublicId: backlogList.publicId,
                  reason,
                })
              : Promise.resolve()
          }
          onDrop={(card, reason) =>
            drop.mutateAsync({ cardPublicId: card.id, reason })
          }
          onDeliver={(card) => deliver.mutateAsync(card.id)}
        />
        <footer className="flex items-center justify-end gap-3 px-6 pt-4 pb-5">
          <span className="text-xs text-dark-800">
            {left.length
              ? t`${left.length} still waiting for a decision`
              : t`All decided`}
          </span>
          <button
            ref={firstRef}
            type="button"
            disabled={left.length > 0}
            onClick={() => setStep(2)}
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
            {t`What goes in today`}
          </h2>
          <p className="mt-0.5 mb-3 text-[13px] text-dark-800">
            {t`Add from the backlog. You pick the time in the next step.`}
          </p>
          <div
            className="h-2.5 overflow-hidden rounded-full bg-dark-300"
            role="img"
            aria-label={t`${minutesLabel(planned)} planned, ${minutesLabel(free)} free until 22:00`}
          >
            <div
              className={twMerge(
                "h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none",
                share > CAPACITY_GOAL ? "bg-[#ff9f0a]" : "bg-[#30d158]",
              )}
              style={{ width: `${Math.min(100, share * 100)}%` }}
            />
          </div>
          <p className="mt-1.5 mb-3 flex justify-between text-xs text-dark-800">
            <span>{t`${minutesLabel(planned)} planned`}</span>
            <span>
              {free === 0
                ? today.clock.minutes >= DAY_END
                  ? t`It's past 22:00`
                  : t`The day is full`
                : share > CAPACITY_GOAL
                  ? t`Tight: leave some room`
                  : t`${minutesLabel(free)} free until 22:00`}
            </span>
          </p>
        </div>
        <ul className="grid max-h-[46vh] grid-cols-1 gap-1.5 overflow-y-auto px-6">
          {pending.map((card) => (
            <li
              key={card.publicId}
              className="flex items-center gap-3 rounded-[14px] bg-dark-100 px-3 py-2.5"
            >
              <span className="min-w-0 flex-1">
                <CardTitle title={card.title} hue={hueOf(card.publicId)} />
              </span>
              <span className="shrink-0 font-mono text-xs text-dark-800 tabular-nums">
                {toClock(card.startMinutes)}
              </span>
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#30d158] text-[#000]">
                <HiCheck className="h-4 w-4" aria-label={t`Today`} />
              </span>
            </li>
          ))}
          {loose.map((card) => (
            <li
              key={card.publicId}
              className="flex items-center gap-3 rounded-[14px] bg-dark-100 px-3 py-2.5"
            >
              <span className="min-w-0 flex-1">
                <CardTitle title={card.title} hue={hueOf(card.publicId)} />
              </span>
              <span className="shrink-0 text-xs text-[#ff9f0a]">
                {t`No time yet`}
              </span>
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#30d158] text-[#000]">
                <HiCheck className="h-4 w-4" aria-label={t`Today`} />
              </span>
            </li>
          ))}
          {candidates.map((card) => (
            <li
              key={card.publicId}
              className="flex items-center gap-3 rounded-[14px] bg-dark-100 px-3 py-2.5"
            >
              <span className="min-w-0 flex-1">
                <CardTitle title={card.title} hue={hueOf(card.publicId)} />
                <span className="mt-0.5 block pl-4 text-xs text-dark-800">
                  {card.list.name}
                </span>
              </span>
              <button
                type="button"
                disabled={
                  !canEdit ||
                  addToToday.isPending ||
                  (!todayList && nextSlot === null)
                }
                title={t`Add to today`}
                aria-label={t`Add to today`}
                onClick={() => {
                  // Boards without a list for today fall back to a time.
                  if (todayList) addToToday.mutate(card.publicId);
                  else if (nextSlot !== null)
                    actions.scheduleAt(card.publicId, {
                      date: todayDate,
                      time: toClock(nextSlot),
                    });
                }}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-dark-300 text-dark-1000 transition-colors hover:bg-dark-400 disabled:opacity-35"
              >
                <HiPlus className="h-4 w-4" />
              </button>
            </li>
          ))}
          {!pending.length && !loose.length && !candidates.length && (
            <li className="rounded-[14px] bg-dark-100 px-3 py-4 text-[13px] text-dark-800">
              {t`Nothing planned and nothing in the backlog. Add cards to the board, then plan.`}
            </li>
          )}
        </ul>
        <footer className="flex items-center justify-between gap-3 px-6 pt-4 pb-5">
          <button
            type="button"
            onClick={() => setStep(left.length ? 1 : 2)}
            className={twMerge(secondary, !left.length && "invisible")}
          >
            {t`Back`}
          </button>
          <button
            ref={firstRef}
            type="button"
            onClick={() => setStep(3)}
            className={primary}
          >
            {t`Continue`}
          </button>
        </footer>
      </>
    );

  if (step === 3)
    body = (
      <>
        <div className="px-6">
          <h2 className="text-[17px] font-semibold text-dark-1000">
            {t`Your day`}
          </h2>
          <p className="mt-0.5 mb-2 text-[13px] text-dark-800">
            {t`Drag a block to change its time, or its bottom edge to change how long it takes.`}
          </p>
          {loose.length > 0 && (
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              <span className="mr-0.5 text-xs font-semibold text-[#ff9f0a]">
                {t`No time yet`}
              </span>
              {loose.map((card) => (
                <LooseChip
                  key={card.publicId}
                  card={card}
                  hue={hueOf(card.publicId)}
                  canEdit={canEdit}
                  onOpen={setOpenCard}
                />
              ))}
              <span className="ml-1 text-xs text-dark-800">
                {t`Drag onto a time`}
              </span>
            </div>
          )}
        </div>
        {/* The agenda fills the sheet; a card opens beside it, on the right. */}
        <div
          className={twMerge(
            "grid min-h-0 flex-1 gap-0 px-6 transition-[grid-template-columns,gap] duration-[450ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
            openCard
              ? "grid-cols-[minmax(0,1fr)_0px] gap-0 md:grid-cols-[minmax(0,1fr)_22.5rem] md:gap-3"
              : "grid-cols-[minmax(0,1fr)_0px]",
          )}
        >
          <div className="flex min-h-0 min-w-0">
            <AgendaGrid
              scope="plan:"
              snapToFree
              days={[todayDate]}
              cardsByDay={{ [todayDate]: today.blocks }}
              capacityByDay={capacity}
              today={todayDate}
              nowMinutes={today.clock.minutes}
              timeZone={timeZone}
              canEdit={canEdit}
              slotHeight={ZOOM_LEVELS[zoom] ?? ZOOM_LEVELS[DEFAULT_ZOOM]}
              onZoom={(step) =>
                setZoom((current) =>
                  Math.min(Math.max(current + step, 0), ZOOM_LEVELS.length - 1),
                )
              }
              onOpen={setOpenCard}
              onResize={actions.resize}
              onRetime={actions.retime}
              onReopen={actions.reopen}
            />
          </div>
          <section
            aria-label={t`Card details`}
            aria-hidden={!openCard}
            className={twMerge(
              "relative flex min-w-0 overflow-hidden rounded-panel bg-dark-100 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)] transition-[opacity,transform] duration-[450ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
              // Narrow windows: the card covers the agenda instead of squeezing it.
              "max-md:absolute max-md:inset-y-0 max-md:right-6 max-md:z-10 max-md:w-[min(22.5rem,calc(100%-3rem))] max-md:shadow-float",
              openCard
                ? "translate-x-0 opacity-100"
                : "pointer-events-none translate-x-4 opacity-0",
            )}
          >
            {openCard && (
              <>
                <button
                  type="button"
                  onClick={() => setOpenCard(null)}
                  aria-label={t`Close card`}
                  title={t`Close card`}
                  className="absolute top-3 right-3 z-10 grid h-7 w-7 place-items-center rounded-full bg-dark-300 text-dark-900 transition-colors hover:bg-dark-400 hover:text-dark-1000"
                >
                  <HiXMark className="h-4 w-4" />
                </button>
                <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
                  <CardView inPanel cardPublicId={openCard} />
                </div>
              </>
            )}
          </section>
        </div>
        <footer className="flex items-center justify-between gap-3 px-6 pt-4 pb-5">
          <button
            type="button"
            onClick={() => setStep(2)}
            className={secondary}
          >
            {t`Back`}
          </button>
          <button
            ref={firstRef}
            type="button"
            disabled={plan.isPending}
            onClick={() => plan.mutate()}
            className={primary}
          >
            {t`Start the day`}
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
        aria-label={t`Plan the day`}
        className={twMerge(
          "follows-theme island-surface pointer-events-auto flex max-h-[calc(100dvh-5.75rem-var(--titlebar-height,0px))] w-full max-w-[44rem] flex-col overflow-hidden shadow-float",
          // Your day is the planner's agenda: it takes the room Today does.
          step === 3 &&
            "relative h-[calc(100dvh-5.75rem-var(--titlebar-height,0px))] max-w-[67.5rem]",
        )}
      >
        {header}
        {stepBar}
        {body}
      </motion.div>
    </div>
  );
}

/**
 * A card of today's list still without a time, as a chip above the agenda:
 * drag it onto a slot like the planner's day list, or click to read it.
 */
function LooseChip({
  card,
  hue,
  canEdit,
  onOpen,
}: {
  card: PlannerCard;
  hue: string;
  canEdit: boolean;
  onOpen: (cardPublicId: string) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `plan-loose:${card.publicId}`,
    data: {
      cardPublicId: card.publicId,
      source: "day",
    } satisfies PlannerDragData,
    disabled: !canEdit,
  });
  const { task } = splitPlannerTitle(card.title);
  return (
    <button
      type="button"
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onClick={() => onOpen(card.publicId)}
      title={card.title}
      className={twMerge(
        "inline-flex max-w-[16rem] items-center gap-1.5 rounded-full border border-dashed border-white/20 bg-dark-100 py-1 pr-2.5 pl-2 text-xs font-semibold text-dark-1000 transition-colors hover:border-white/45",
        canEdit && "cursor-grab active:cursor-grabbing",
        isDragging && "opacity-40",
      )}
    >
      <span
        aria-hidden="true"
        className="text-[10px] tracking-[-1px] text-dark-700"
      >
        ⋮⋮
      </span>
      <span
        aria-hidden="true"
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ backgroundColor: hue }}
      />
      <span className="truncate">{task}</span>
    </button>
  );
}
