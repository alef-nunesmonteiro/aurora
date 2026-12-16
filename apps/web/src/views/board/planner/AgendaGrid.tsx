import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import { useDndMonitor, useDraggable, useDroppable } from "@dnd-kit/core";
import { t } from "@lingui/core/macro";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { HiCheck, HiOutlineExclamationTriangle, HiPlus } from "react-icons/hi2";

import type { AgendaWarning } from "@kan/shared/utils";
import {
  addDays,
  DEFAULT_BLOCK_MINUTES,
  formatDayListName,
  minutesToTime,
  timeToMinutes,
} from "@kan/shared/utils";

import type { CardRisk, RiskClock } from "../risk";
import type { Draft, PlannerCreator } from "./DraftBlock";
import type { ScheduledCard } from "./plannerUtils";
import type { RoutineOnDay } from "./useRoutineDays";
import CardReviewButtons from "~/components/CardReviewButtons";
import { CardStatusDot } from "~/components/CardStatusBadge";
import { projectColour } from "~/utils/cardProject";
import { toAppleHue, withAlpha } from "~/utils/projectHue";
import { twMerge } from "~/utils/twMerge";
import { cardRisk, dayRisk, RISK_COLOUR } from "../risk";
import { RiskMark } from "../RiskAlert";
import { BlockPreview, previewPosition } from "./BlockPreview";
import { DEFAULT_DRAFT_MINUTES, DRAFT_STEP, DraftBlock } from "./DraftBlock";
import {
  DAY_END_MINUTES,
  freeGaps,
  GRID_START_MINUTES,
  layoutLanes,
  minutesLabel,
  nearestFreeStart,
  NIGHT_MINUTES,
  SLOT_COUNT,
  SLOT_MINUTES,
  splitPlannerTitle,
} from "./plannerUtils";
import { isPlannerDragData } from "./usePlannerActions";

const RESIZE_STEP = 15;
/** The hour gutter on the left of the grid (w-12). */
const GUTTER_WIDTH = 48;

/** Days from `to` back to `from` (positive when `from` is earlier). */
const dayDiff = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );
const MIN_BLOCK_MINUTES = 15;

/** A new card stays within its day: midnight, or the grid's end after it. */
const draftEnd = (start: number) =>
  start < 24 * 60 ? 24 * 60 : DAY_END_MINUTES;

const minutesToTop = (minutes: number, slotHeight: number) =>
  ((minutes - GRID_START_MINUTES) / SLOT_MINUTES) * slotHeight;

/** The free-time bar under a day's name is full at this many minutes. */
const FREE_BAR_FULL_MINUTES = 4 * 60;

export interface DayCapacity {
  cardCount: number;
  scheduledMinutes: number;
  /** Free minutes left between 07:00 and 22:00 (from now, today). */
  freeMinutes?: number;
  warnings: AgendaWarning[];
}

function Slot({
  date,
  index,
  height,
  scope,
  isPast,
  onCreate,
}: {
  date: string;
  index: number;
  height: number;
  scope: string;
  isPast: boolean;
  /** Starts a new card at this slot's time; hover shows the button. */
  onCreate?: (minutes: number) => void;
}) {
  // Slots after midnight belong to the next calendar day.
  const minutes = GRID_START_MINUTES + index * SLOT_MINUTES;
  const time = minutesToTime(minutes);
  const slotDate = minutes >= 24 * 60 ? addDays(date, 1) : date;
  const { setNodeRef, isOver } = useDroppable({
    id: `slot:${scope}${slotDate}|${time}`,
    data: { date: slotDate, time },
  });
  return (
    <div
      ref={setNodeRef}
      data-planner-slot={isPast ? undefined : minutes}
      style={{ height }}
      className={twMerge(
        // Faint lines: the grid stays behind the cards.
        "group/slot relative border-b border-light-300/30 dark:border-white/[0.025]",
        index % 2 === 1 && "border-light-300/70 dark:border-white/[0.06]",
        isOver && "bg-blue-500/10",
      )}
    >
      {onCreate && !isPast && (
        <button
          type="button"
          onClick={() => onCreate(minutes)}
          aria-label={t`New card at ${time}`}
          className="absolute inset-x-1 inset-y-px flex items-center gap-1.5 rounded-[7px] px-2 text-[11px] leading-none font-medium text-light-900 opacity-0 transition-[opacity,background-color] duration-100 ease-out group-hover/slot:bg-light-300/60 group-hover/slot:opacity-100 hover:!bg-blue-500/15 hover:text-light-1000 focus-visible:bg-light-300/60 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500 dark:text-dark-900 dark:group-hover/slot:bg-white/[0.06] dark:hover:text-dark-1000 dark:focus-visible:bg-white/[0.06]"
        >
          <HiPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="font-mono tabular-nums">{time}</span>
        </button>
      )}
    </div>
  );
}

/** The green of a delivered block, as in Today's rings. */
const DONE_GREEN = "#30d158";

function Block({
  scope,
  card,
  lane,
  lanes,
  isNow,
  nowMinutes,
  canEdit,
  slotHeight,
  onOpen,
  onResize,
  onRetime,
  onReopen,
  risk,
  preview,
}: {
  /** Moves the start (and keeps the end): the top handle. */
  onRetime?: (
    card: ScheduledCard,
    startMinutes: number,
    endMinutes: number,
  ) => void;
  /** Prefix for its drag id, so a second grid on screen doesn't clash. */
  scope: string;
  /** Opens a delivered card again; without it a delivered block has no undo. */
  onReopen?: (card: ScheduledCard) => void;
  card: ScheduledCard;
  slotHeight: number;
  /** Why this card may not get done, if it may not. */
  risk: CardRisk | null;
  /** Show the card at a glance on hover (the maximized planner). */
  preview: boolean;
  lane: number;
  lanes: number;
  isNow: boolean;
  nowMinutes: number;
  canEdit: boolean;
  onOpen: (cardPublicId: string) => void;
  onResize: (card: ScheduledCard, endMinutes: number) => void;
}) {
  const duration = card.endMinutes - card.startMinutes;
  const done = card.status === "done";
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `block:${scope}${card.publicId}`,
    data: { cardPublicId: card.publicId, source: "agenda", duration },
    disabled: !canEdit,
  });
  // While a handle is held: the span shown, and which edge moves.
  const [span, setSpan] = useState<{ start: number; end: number } | null>(null);
  const [edge, setEdge] = useState<"top" | "bottom" | null>(null);
  const resizeStart = useRef<{
    y: number;
    start: number;
    end: number;
    side: "top" | "bottom";
  } | null>(null);
  const spanRef = useRef(span);
  useEffect(() => {
    spanRef.current = span;
  });
  const keyCommit = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  useEffect(() => () => clearTimeout(keyCommit.current), []);
  // Hovering a moment shows the card at a glance beside the block.
  const [glance, setGlance] = useState<{ left: number; top: number } | null>(
    null,
  );
  const glanceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  useEffect(() => () => clearTimeout(glanceTimer.current), []);
  const hideGlance = () => {
    clearTimeout(glanceTimer.current);
    setGlance(null);
  };
  const onGlanceEnter = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!preview || event.pointerType !== "mouse") return;
    const target = event.currentTarget;
    clearTimeout(glanceTimer.current);
    glanceTimer.current = setTimeout(() => {
      if (resizeStart.current) return;
      setGlance(previewPosition(target.getBoundingClientRect()));
    }, 350);
  };

  const start = Math.max(span?.start ?? card.startMinutes, GRID_START_MINUTES);
  const end = Math.min(span?.end ?? card.endMinutes, DAY_END_MINUTES);
  const top = minutesToTop(start, slotHeight);
  const height = Math.max(minutesToTop(end, slotHeight) - top, 18);
  // Kan Aurora: the project's hue edges the block and glows from its corner.
  const colour = toAppleHue(projectColour(card));
  const compact = height < 44;
  const { project, task } = splitPlannerTitle(card.title);
  // Zoomed in: room for the whole title, the list and the labels.
  const detailed = height >= 96;

  // The new span for an edge moved to `minutes`, in 15-minute steps.
  const spanFor = (side: "top" | "bottom", minutes: number) => {
    const snapped = Math.round(minutes / RESIZE_STEP) * RESIZE_STEP;
    return side === "bottom"
      ? {
          start: card.startMinutes,
          end: Math.min(
            Math.max(snapped, card.startMinutes + MIN_BLOCK_MINUTES),
            DAY_END_MINUTES,
          ),
        }
      : {
          start: Math.max(
            Math.min(snapped, card.endMinutes - MIN_BLOCK_MINUTES),
            GRID_START_MINUTES,
          ),
          end: card.endMinutes,
        };
  };
  const commit = (next: { start: number; end: number } | null) => {
    setSpan(null);
    setEdge(null);
    if (!next) return;
    if (next.start !== card.startMinutes && onRetime)
      onRetime(card, next.start, next.end);
    else if (next.end !== card.endMinutes) onResize(card, next.end);
  };
  const onResizeDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const side = event.currentTarget.dataset.edge === "top" ? "top" : "bottom";
    resizeStart.current = {
      y: event.clientY,
      start: card.startMinutes,
      end: card.endMinutes,
      side,
    };
    hideGlance();
    setEdge(side);
    setSpan({ start: card.startMinutes, end: card.endMinutes });
  };
  const onResizeMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const from = resizeStart.current;
    if (!from) return;
    const delta = ((event.clientY - from.y) / slotHeight) * SLOT_MINUTES;
    setSpan(
      spanFor(
        from.side,
        (from.side === "bottom" ? from.end : from.start) + delta,
      ),
    );
  };
  const onResizeUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!resizeStart.current) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    resizeStart.current = null;
    commit(spanRef.current);
  };
  // Arrow keys on a handle move it by 15 minutes; it saves a moment after.
  const onHandleKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    event.stopPropagation();
    const side = event.currentTarget.dataset.edge === "top" ? "top" : "bottom";
    const current = spanRef.current ?? {
      start: card.startMinutes,
      end: card.endMinutes,
    };
    const step = event.key === "ArrowDown" ? RESIZE_STEP : -RESIZE_STEP;
    const next = spanFor(
      side,
      (side === "bottom" ? current.end : current.start) + step,
    );
    setEdge(side);
    setSpan(next);
    clearTimeout(keyCommit.current);
    keyCommit.current = setTimeout(() => commit(next), 700);
  };

  // While resizing: where the edge is, how long the block is, and the change.
  const length = end - start;
  const change = length - (card.endMinutes - card.startMinutes);
  const originalTop = minutesToTop(
    Math.max(card.startMinutes, GRID_START_MINUTES),
    slotHeight,
  );
  const originalHeight =
    minutesToTop(Math.min(card.endMinutes, DAY_END_MINUTES), slotHeight) -
    originalTop;
  const hue = done ? DONE_GREEN : (colour ?? "#8e8e93");
  const showTop = !!onRetime && height >= 30;

  return (
    <div
      ref={setNodeRef}
      data-planner-block
      data-card-zoom={card.publicId}
      {...attributes}
      {...listeners}
      role="button"
      tabIndex={0}
      onClick={() => {
        hideGlance();
        onOpen(card.publicId);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") onOpen(card.publicId);
      }}
      onPointerEnter={onGlanceEnter}
      onPointerLeave={hideGlance}
      onPointerDownCapture={hideGlance}
      style={{
        top,
        height,
        left: `calc(${(lane / lanes) * 100}% + 2px)`,
        width: `calc(${100 / lanes}% - 4px)`,
        // Tinted by its first label: the hue at 16% over surface-raised,
        // with the full hue on the edge.
        // Delivered: green, whatever its project.
        borderLeftColor: done ? DONE_GREEN : (colour ?? undefined),
        backgroundImage: done
          ? `linear-gradient(${withAlpha(DONE_GREEN, 0.1)}, ${withAlpha(DONE_GREEN, 0.1)})`
          : colour
            ? `linear-gradient(${withAlpha(colour, 0.16)}, ${withAlpha(colour, 0.16)})`
            : undefined,
        // At risk: a hairline of the risk's colour around the block.
        boxShadow:
          risk && !done
            ? `inset 0 0 0 1px ${withAlpha(RISK_COLOUR[risk.level], 0.55)}, 0 4px 12px -4px rgba(0,0,0,0.6)`
            : undefined,
      }}
      className={twMerge(
        "group/block absolute rounded-block border-l-[3px] border-fg-tertiary bg-surface-raised text-left text-footnote text-fg shadow-card transition-shadow hover:shadow-lift",
        // The block under the pointer, and the one being resized, sit above
        // their neighbours, so their handles win where two blocks touch.
        "focus-within:z-40 hover:z-40",
        edge && "z-40 shadow-lift",
        canEdit && "cursor-grab active:cursor-grabbing",
        isNow && !done && "ring-2 ring-accent",
        isDragging && "opacity-30",
      )}
    >
      <div className="absolute inset-0 overflow-hidden rounded-r-block px-2 py-1">
        <div
          className={twMerge(
            "flex gap-1.5",
            compact ? "items-center" : "items-start",
          )}
        >
          <span className={compact ? "" : "mt-1"}>
            <CardStatusDot status={card.status} quiet />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-mono text-caption text-light-900 tabular-nums dark:text-dark-900">
              {minutesToTime(card.startMinutes)}–{minutesToTime(end)}
              {isNow && (
                <span className="ml-1 font-medium text-blue-600 dark:text-blue-300">
                  · {t`now`}{" "}
                  {minutesLabel(Math.max(nowMinutes - card.startMinutes, 0))}
                </span>
              )}
              {risk && !done && (
                <RiskMark
                  level={risk.level}
                  reasons={risk.reasons}
                  className="ml-1 align-[-3px]"
                />
              )}
            </p>
            {!compact && (
              <p
                title={card.title}
                className={twMerge(
                  "leading-snug font-medium",
                  detailed ? "text-xs" : "line-clamp-2",
                  done &&
                    "text-light-900 line-through decoration-light-900/50 dark:text-dark-900 dark:decoration-dark-900/50",
                )}
              >
                {project && (
                  <span
                    className={twMerge(
                      "mr-1 inline-flex rounded-xs px-1 py-px align-[1px] text-caption font-semibold text-light-1000 dark:text-dark-1000",
                      !colour && "ring-1 ring-light-400 dark:ring-dark-500",
                    )}
                    style={
                      colour
                        ? { backgroundColor: withAlpha(colour, 0.2) }
                        : undefined
                    }
                  >
                    {project}
                  </span>
                )}
                {task}
              </p>
            )}
            {detailed && !project && card.labels.length > 0 && (
              <div className="mt-1 flex flex-wrap items-center gap-1 text-caption text-light-900 dark:text-dark-900">
                {card.labels.map((label) => (
                  <span
                    key={label.publicId}
                    className="inline-flex items-center gap-1 rounded-full px-1.5 py-px ring-1 ring-light-300 dark:ring-dark-400"
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: label.colourCode ?? undefined }}
                    />
                    {label.name}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
        {done && (
          <span className="absolute top-1 right-1 flex items-center gap-1">
            {canEdit && onReopen && !compact && (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onReopen(card);
                }}
                onPointerDown={(event) => event.stopPropagation()}
                className="rounded-full px-1.5 py-0.5 text-caption font-medium text-light-900 underline-offset-2 opacity-0 transition-opacity group-hover/block:opacity-100 hover:underline focus-visible:opacity-100 dark:text-dark-900"
              >
                {t`Reopen`}
              </button>
            )}
            <span
              className="inline-flex items-center gap-1 text-caption font-semibold"
              style={{ color: DONE_GREEN }}
            >
              <span
                aria-hidden="true"
                className="grid h-4 w-4 place-items-center rounded-full text-[#000]"
                style={{ backgroundColor: DONE_GREEN }}
              >
                <HiCheck className="h-3 w-3" />
              </span>
              {!compact && t({ message: "Delivered", context: "one card" })}
              {compact && (
                <span className="sr-only">
                  {t({ message: "Delivered", context: "one card" })}
                </span>
              )}
            </span>
          </span>
        )}
        {canEdit && !compact && !done && (
          <CardReviewButtons
            compact
            cardPublicId={card.publicId}
            cardTitle={card.title}
            className="absolute top-0.5 right-0.5 rounded-md bg-light-50/90 opacity-0 transition-opacity group-hover/block:opacity-100 focus-within:opacity-100 dark:bg-dark-200/90"
          />
        )}
      </div>
      {/* The size before the handle moved, as a dashed outline. */}
      {edge && (
        <div
          aria-hidden="true"
          style={{
            top: originalTop - top - 1,
            height: originalHeight,
            outlineColor: withAlpha(hue, 0.7),
          }}
          className="pointer-events-none absolute -inset-x-[3px] -z-10 rounded-block outline-[1.5px] -outline-offset-[1.5px] outline-dashed"
        />
      )}
      {canEdit &&
        (["top", "bottom"] as const).map((side) =>
          side === "top" && !showTop ? null : (
            <div
              key={side}
              data-edge={side}
              role="slider"
              tabIndex={0}
              aria-label={
                side === "top" ? t`Change the start` : t`Change the end`
              }
              aria-valuetext={minutesToTime(side === "top" ? start : end)}
              title={t`Drag to change how long it takes`}
              onPointerDown={onResizeDown}
              onPointerMove={onResizeMove}
              onPointerUp={onResizeUp}
              onPointerCancel={onResizeUp}
              onKeyDown={onHandleKey}
              onClick={(e) => e.stopPropagation()}
              className={twMerge(
                "group/handle absolute inset-x-0 z-30 grid h-3 cursor-ns-resize place-items-center outline-none",
                side === "top" ? "-top-1.5" : "-bottom-1.5",
              )}
            >
              <span
                aria-hidden="true"
                style={{ backgroundColor: hue }}
                className={twMerge(
                  "h-1.5 w-7 rounded-full opacity-0 shadow-[0_0_0_2px_var(--color-surface-raised)] transition-[opacity,width,height] duration-150 group-hover/block:opacity-100 group-hover/handle:h-2 group-hover/handle:w-9 group-focus-visible/handle:opacity-100 group-focus-visible/handle:ring-2 group-focus-visible/handle:ring-accent-text motion-reduce:transition-none",
                  edge === side && "h-2 w-9 opacity-100",
                )}
              />
            </div>
          ),
        )}
      {edge && (
        <span
          role="status"
          style={edge === "top" ? { top: 0 } : { top: height }}
          className="pointer-events-none absolute right-1 z-40 -translate-y-1/2 rounded-full bg-[#000] px-2 py-0.5 font-mono text-caption font-semibold whitespace-nowrap text-[#fff] tabular-nums shadow-float"
        >
          {minutesToTime(edge === "top" ? start : end)} ·{" "}
          <span style={{ color: hue }}>{minutesLabel(length)}</span>
          {change !== 0 && (
            <span className="opacity-70">
              {" "}
              ({change > 0 ? "+" : "−"}
              {minutesLabel(Math.abs(change))})
            </span>
          )}
        </span>
      )}
      {glance && !isDragging && (
        <BlockPreview card={card} risk={risk} position={glance} />
      )}
    </div>
  );
}

/**
 * The agenda: one column per day, 30-minute slots from 05:00 to 02:00,
 * the daily review marker and the now line. Ctrl + wheel zooms around the
 * pointer; dragging an empty spot pans in both directions, and zooming in
 * widens the days, so the week scrolls sideways.
 */
export function AgendaGrid({
  scope = "",
  days,
  cardsByDay,
  capacityByDay,
  today,
  nowMinutes,
  canEdit,
  slotHeight,
  onZoom,
  onOpen,
  onResize,
  onRetime,
  onReopen,
  continuous = false,
  scrollTarget = null,
  onExtend,
  onVisibleStartChange,
  fitRequest = 0,
  onFit,
  routinesByDay,
  timeZone,
  fitMinutes = null,
  snapToFree = false,
  onCloseDay,
  creator,
}: {
  /** Click or draw on an empty, future slot to write a new card there. */
  creator?: PlannerCreator;
  /** Prefix for its drag and drop ids, when another grid is on screen. */
  scope?: string;
  /** Opens "Encerrar o dia": today's column marks it where the last block ends. */
  onCloseDay?: () => void;
  /**
   * "Planejar o dia": a card picked up shows the free stretches that hold
   * it, and where it will land (the drop slides it off other blocks).
   */
  snapToFree?: boolean;
  /** While a card is picked up: days with this much free time light up. */
  fitMinutes?: number | null;
  /** The board's time zone, for deadlines in the risk alerts. */
  timeZone: string;
  days: string[];
  cardsByDay: Record<string, ScheduledCard[]>;
  capacityByDay: Record<string, DayCapacity>;
  today: string;
  nowMinutes: number;
  canEdit: boolean;
  /** Pixels per 30-minute slot: the zoom. */
  slotHeight: number;
  /** Zoom one step in (1) or out (-1). */
  onZoom: (step: 1 | -1) => void;
  onOpen: (cardPublicId: string) => void;
  onResize: (card: ScheduledCard, endMinutes: number) => void;
  /** Moves a block's start from its top handle. */
  onRetime?: (
    card: ScheduledCard,
    startMinutes: number,
    endMinutes: number,
  ) => void;
  /** Opens a delivered card again, from its block. */
  onReopen?: (card: ScheduledCard) => void;
  /** Weeks scroll on sideways: load more at the edges, report the first day. */
  continuous?: boolean;
  /** Scroll so this day is the first column (a new nonce scrolls again). */
  scrollTarget?: { date: string; nonce: number } | null;
  onExtend?: (direction: -1 | 1) => void;
  onVisibleStartChange?: (date: string) => void;
  /** A new number asks the grid to fit the scheduled cards in view. */
  fitRequest?: number;
  /** The slot height that would fit them; the parent picks a zoom step. */
  onFit?: (slotHeight: number) => void;
  /** Routines per day; timed ones get a dashed mark at their time. */
  routinesByDay?: Record<string, RoutineOnDay[]>;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  // A new card being written on the grid, and one being drawn by dragging.
  const [draft, setDraft] = useState<Draft | null>(null);
  const [drawing, setDrawing] = useState<Draft | null>(null);
  const drawStart = useRef<{
    date: string;
    start: number;
    y: number;
    top: number;
    slotHeight: number;
  } | null>(null);
  const justDrew = useRef(false);
  const drawingRef = useRef<Draft | null>(null);
  const closeDraft = useCallback(() => setDraft(null), []);
  // Snapping in "Planejar o dia": the card held, its length, where it lands.
  const [held, setHeld] = useState<{
    cardPublicId: string;
    duration: number;
  } | null>(null);
  const [landing, setLanding] = useState<{
    date: string;
    start: number;
    wanted: number;
  } | null>(null);
  useDndMonitor({
    onDragStart: ({ active }) => {
      const data = active.data.current;
      if (!snapToFree || !isPlannerDragData(data)) return;
      setHeld({
        cardPublicId: data.cardPublicId,
        duration:
          data.source === "agenda" && data.duration
            ? data.duration
            : DEFAULT_BLOCK_MINUTES,
      });
    },
    onDragOver: ({ over }) => {
      if (!held) return;
      const id = String(over?.id ?? "");
      const prefix = `slot:${scope}`;
      if (!id.startsWith(prefix)) return setLanding(null);
      const [date = "", time = ""] = id.slice(prefix.length).split("|");
      if (!days.includes(date)) return setLanding(null);
      const wanted = timeToMinutes(time);
      const start = nearestFreeStart(
        (cardsByDay[date] ?? []).filter(
          (card) => card.publicId !== held.cardPublicId,
        ),
        held.duration,
        wanted,
        date === today ? nowMinutes : GRID_START_MINUTES,
      );
      setLanding(start === null ? null : { date, start, wanted });
    },
    onDragEnd: () => {
      setHeld(null);
      setLanding(null);
    },
    onDragCancel: () => {
      setHeld(null);
      setLanding(null);
    },
  });
  // Drawing: press on an empty slot and drag down; letting go writes it.
  useEffect(() => {
    if (!creator) return;
    // The block from where it was pressed to the pointer, in 15 min steps.
    const drawTo = (clientY: number) => {
      const from = drawStart.current;
      if (!from) return null;
      const minutes =
        GRID_START_MINUTES +
        ((clientY - from.top) / from.slotHeight) * SLOT_MINUTES;
      const end = Math.min(
        draftEnd(from.start),
        Math.max(
          from.start + DRAFT_STEP,
          Math.ceil(minutes / DRAFT_STEP) * DRAFT_STEP,
        ),
      );
      return { date: from.date, start: from.start, end };
    };
    const onMove = (event: PointerEvent) => {
      const from = drawStart.current;
      if (!from) return;
      if (!drawingRef.current && Math.abs(event.clientY - from.y) < 6) return;
      drawingRef.current = drawTo(event.clientY);
      setDrawing(drawingRef.current);
    };
    const onUp = (event: PointerEvent) => {
      const from = drawStart.current;
      // Where it was let go counts, even with no move reported before.
      const drawn =
        (drawingRef.current ??
        (from && Math.abs(event.clientY - from.y) >= 6 ? from : null))
          ? drawTo(event.clientY)
          : null;
      drawStart.current = null;
      drawingRef.current = null;
      if (!drawn) return;
      setDrawing(null);
      setDraft(drawn);
      // The click that ends the drag isn't a click on a slot.
      justDrew.current = true;
      window.setTimeout(() => (justDrew.current = false), 0);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [creator]);
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setViewportWidth(element.clientWidth),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  // The minute under the pointer when zooming, kept in place afterwards.
  const anchor = useRef<{ minutes: number; offset: number } | null>(null);
  const zoomRef = useRef({ slotHeight, onZoom });
  useLayoutEffect(() => {
    zoomRef.current = { slotHeight, onZoom };
  });

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const { slotHeight: height, onZoom: zoom } = zoomRef.current;
      const offset = event.clientY - element.getBoundingClientRect().top;
      anchor.current = {
        minutes: ((element.scrollTop + offset) / height) * SLOT_MINUTES,
        offset,
      };
      zoom(event.deltaY < 0 ? 1 : -1);
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, []);

  // Keep the anchored minute under the pointer, or the middle of the view
  // when zooming from the buttons.
  const lastHeight = useRef(slotHeight);
  // "Fit the day": the zoom that shows from the first card to the last, and
  // a scroll to the first one.
  const fitStart = useRef<number | null>(null);
  useEffect(() => {
    if (!fitRequest) return;
    const element = scrollRef.current;
    const scheduled = days.flatMap((date) => cardsByDay[date] ?? []);
    if (!element || scheduled.length === 0) return;
    const start = Math.min(...scheduled.map((card) => card.startMinutes));
    const end = Math.max(...scheduled.map((card) => card.endMinutes));
    const available = element.clientHeight - 56;
    const fitting =
      (available / Math.max(end - start, SLOT_MINUTES)) * SLOT_MINUTES;
    fitStart.current = start;
    onFit?.(fitting);
    // Same zoom: no height change will follow, so scroll now.
    requestAnimationFrame(() => {
      if (fitStart.current === null) return;
      element.scrollTop = Math.max(
        minutesToTop(fitStart.current, zoomRef.current.slotHeight) - 8,
        0,
      );
      fitStart.current = null;
    });
    // Only when asked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitRequest]);
  const lastScroll = useRef({ left: 0, width: 1 });
  useLayoutEffect(() => {
    const element = scrollRef.current;
    const previous = lastHeight.current;
    lastHeight.current = slotHeight;
    if (!element || previous === slotHeight) return;
    // After "fit the day", land on its first card instead of the anchor.
    if (fitStart.current !== null) {
      element.scrollTop = Math.max(
        minutesToTop(fitStart.current, slotHeight) - 8,
        0,
      );
      fitStart.current = null;
      anchor.current = null;
      return;
    }
    const middle = lastScroll.current.left + element.clientWidth / 2;
    element.scrollLeft =
      (middle / lastScroll.current.width) * element.scrollWidth -
      element.clientWidth / 2;
    const point = anchor.current ?? {
      minutes:
        ((element.scrollTop + element.clientHeight / 2) / previous) *
        SLOT_MINUTES,
      offset: element.clientHeight / 2,
    };
    anchor.current = null;
    element.scrollTop =
      (point.minutes / SLOT_MINUTES) * slotHeight - point.offset;
  }, [slotHeight]);

  // Open on the current hour instead of 07:00.
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    element.scrollTop = Math.max(
      minutesToTop(nowMinutes, zoomRef.current.slotHeight) - 120,
      0,
    );
    // Only on mount: later the user scrolls.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Drag an empty spot to pan, like a map.
  const pan = useRef<{
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const onPanStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.button !== 1) return;
    const target = event.target as HTMLElement;
    if (target.closest("[data-planner-block], button, a, input")) return;
    const element = event.currentTarget;
    event.preventDefault();
    element.setPointerCapture(event.pointerId);
    pan.current = {
      x: event.clientX,
      y: event.clientY,
      left: element.scrollLeft,
      top: element.scrollTop,
    };
    setIsPanning(true);
  };
  const onPanMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pan.current) return;
    const element = event.currentTarget;
    element.scrollLeft = pan.current.left - (event.clientX - pan.current.x);
    element.scrollTop = pan.current.top - (event.clientY - pan.current.y);
  };
  const onPanEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pan.current) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    pan.current = null;
    setIsPanning(false);
  };

  // One day keeps the panel's width; a week widens with the zoom. Running on
  // through the weeks, a week fills the view and the rest scrolls.
  const columnMinWidth =
    days.length === 1 ? 0 : Math.min(Math.max(slotHeight * 4.5, 120), 440);
  const columnWidth = continuous
    ? Math.max((viewportWidth - GUTTER_WIDTH) / 7, columnMinWidth)
    : columnMinWidth;
  const columnStyle = continuous
    ? { flex: `0 0 ${columnWidth}px` }
    : { flex: `1 0 ${columnMinWidth}px` };

  // Prepending or dropping days at the left edge would jump the view: shift
  // the scroll by the same number of days so the same day stays in place.
  const firstDay = useRef(days[0]);
  const isExtending = useRef(false);
  useLayoutEffect(() => {
    const element = scrollRef.current;
    const previous = firstDay.current;
    firstDay.current = days[0];
    isExtending.current = false;
    if (!continuous || !element || !previous || !days[0]) return;
    const shift = dayDiff(days[0], previous);
    if (shift !== 0) element.scrollLeft += shift * columnWidth;
  }, [days, continuous, columnWidth]);

  // Jump to a day (Today, next and previous week).
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!continuous || !element || !scrollTarget) return;
    const index = days.indexOf(scrollTarget.date);
    if (index >= 0) element.scrollLeft = index * columnWidth;
    // Only when asked: days and widths change as the user scrolls.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollTarget, continuous, columnWidth > 0]);

  // The seven days in view are live; the rest of the loaded weeks look
  // disabled, so the week you are on stands out while scrolling.
  const [firstVisible, setFirstVisible] = useState(0);
  const isOutsideView = (index: number) =>
    continuous && (index < firstVisible || index > firstVisible + 6);

  const onScrollEdge = (element: HTMLDivElement) => {
    if (!continuous || columnWidth <= 0) return;
    const firstIndex = Math.round(element.scrollLeft / columnWidth);
    if (firstIndex !== firstVisible) setFirstVisible(firstIndex);
    const first = days[Math.floor((element.scrollLeft + 1) / columnWidth)];
    if (first) onVisibleStartChange?.(first);
    if (isExtending.current) return;
    const margin = columnWidth * 3;
    if (element.scrollLeft < margin) {
      isExtending.current = true;
      onExtend?.(-1);
    } else if (
      element.scrollLeft + element.clientWidth >
      element.scrollWidth - margin
    ) {
      isExtending.current = true;
      onExtend?.(1);
    }
  };

  // The docked one-day view stays plain: no sky tint, no column borders.
  const isSingleDay = days.length === 1;
  // A card picked up: days it fits in light up, the others step back.
  const fitState = (date: string) => {
    if (fitMinutes == null) return null;
    const free = capacityByDay[date]?.freeMinutes ?? 0;
    return date >= today && free >= fitMinutes ? "fits" : "full";
  };
  // "Encerrar o dia" sits where today's last block ends, as the island
  // offers it then; with nothing on today there is nothing to close.
  const closeMinutes = (cardsByDay[today] ?? []).reduce(
    (latest, card) => Math.max(latest, card.endMinutes),
    -1,
  );
  const showClose =
    !!onCloseDay &&
    closeMinutes >= GRID_START_MINUTES &&
    closeMinutes <= DAY_END_MINUTES;
  const closeTop = minutesToTop(closeMinutes, slotHeight);
  // Between 00:00 and 02:00 the now line sits at the bottom of yesterday.
  const riskClock: RiskClock = { today, minutes: nowMinutes, timeZone };
  // Today's undone plan against the time left in the day.
  const todayRisk = dayRisk(cardsByDay[today] ?? [], nowMinutes);
  const isNight = nowMinutes < NIGHT_MINUTES;
  const nowDate = isNight ? addDays(today, -1) : today;
  const nowGridMinutes = isNight ? nowMinutes + 24 * 60 : nowMinutes;
  const showNow =
    nowGridMinutes >= GRID_START_MINUTES && nowGridMinutes <= DAY_END_MINUTES;
  // Close to the now line, the label would sit on it: it moves below then.
  const isNearClose = Math.abs(nowGridMinutes - closeMinutes) < 25;

  const warningText: Record<AgendaWarning, string> = {
    "too-many-cards": t`More than 6 cards`,
    overlap: t`Overlapping cards`,
    "no-free-hour": t`No free hour`,
  };

  return (
    <div
      className={twMerge(
        "flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg bg-light-50 dark:bg-dark-50",
        // The single day sits flush in the panel; the week gets a frame.
        isSingleDay ? "" : "ring-1 ring-light-300 dark:ring-dark-300",
      )}
    >
      <div
        ref={scrollRef}
        data-planner-scroll
        onScroll={(event) => {
          lastScroll.current = {
            left: event.currentTarget.scrollLeft,
            width: event.currentTarget.scrollWidth,
          };
          onScrollEdge(event.currentTarget);
        }}
        onPointerDown={onPanStart}
        onPointerMove={onPanMove}
        onPointerUp={onPanEnd}
        onPointerCancel={onPanEnd}
        className={twMerge(
          "min-h-0 flex-1 overflow-auto overscroll-contain",
          // Weeks snap gently: a short pause and resistance at each Monday.
          continuous && "snap-x snap-proximity scroll-pl-12",
          isPanning ? "cursor-grabbing select-none" : "cursor-grab",
        )}
      >
        {/* One day is exactly the panel's width, so long titles wrap
            instead of stretching the column past the edge. */}
        <div
          className={twMerge(
            "flex flex-col",
            days.length === 1 && !continuous ? "w-full" : "w-max min-w-full",
          )}
        >
          <div className="sticky top-0 z-40 flex border-b border-light-300 bg-light-50 dark:border-dark-300 dark:bg-dark-50">
            <div className="sticky left-0 z-30 w-12 shrink-0 bg-light-50 dark:bg-dark-50" />
            {days.map((date, dayIndex) => {
              const capacity = capacityByDay[date];
              return (
                <div
                  key={date}
                  style={columnStyle}
                  className={twMerge(
                    "min-w-0 px-2 py-1.5 transition-opacity duration-300",
                    !isSingleDay &&
                      "border-l border-light-300 dark:border-dark-300",
                    date === today && "bg-blue-500/5",
                    isOutsideView(dayIndex) && "opacity-40",
                    fitState(date) === "fits" && "bg-green-500/10",
                    fitState(date) === "full" && "opacity-40",
                  )}
                >
                  <p
                    className={twMerge(
                      "text-xs font-semibold text-neutral-900 dark:text-dark-1000",
                      date === today && "text-blue-700 dark:text-blue-300",
                    )}
                  >
                    {days.length > 1 && formatDayListName(date)}
                  </p>
                  {capacity && (
                    <p className="flex flex-wrap items-center gap-x-1.5 text-caption text-light-900 dark:text-dark-900">
                      <span>
                        {capacity.cardCount} {t`cards`} ·{" "}
                        {minutesLabel(capacity.scheduledMinutes)}
                      </span>
                      {/* "Doesn't fit today" already says there's no time. */}
                      {capacity.freeMinutes != null &&
                        date >= today &&
                        !(date === today && todayRisk) && (
                          <span
                            className={twMerge(
                              "text-green-700 dark:text-green-400",
                              capacity.freeMinutes < 60 &&
                                "text-light-800 dark:text-dark-800",
                            )}
                          >
                            {capacity.freeMinutes > 0
                              ? t`${minutesLabel(capacity.freeMinutes)} free`
                              : t`No free time`}
                          </span>
                        )}
                      {date === today && todayRisk && (
                        <span
                          title={todayRisk.label}
                          className="inline-flex items-center gap-0.5 font-medium"
                          style={{ color: RISK_COLOUR[todayRisk.level] }}
                        >
                          <HiOutlineExclamationTriangle className="h-3 w-3" />
                          {days.length === 1 && todayRisk.label}
                        </span>
                      )}
                      {capacity.warnings.map((warning) => (
                        <span
                          key={warning}
                          title={warningText[warning]}
                          className="inline-flex items-center gap-0.5 font-medium text-amber-600 dark:text-amber-400"
                        >
                          <HiOutlineExclamationTriangle className="h-3 w-3" />
                          {days.length === 1 && warningText[warning]}
                        </span>
                      ))}
                    </p>
                  )}
                  {capacity?.freeMinutes != null && date >= today && (
                    <div
                      aria-hidden="true"
                      className="mt-1 h-[3px] overflow-hidden rounded-full bg-light-300 dark:bg-dark-300"
                    >
                      <div
                        className="h-full rounded-full bg-green-500 transition-[width] duration-300 motion-reduce:transition-none"
                        style={{
                          width: `${Math.min(100, (capacity.freeMinutes / FREE_BAR_FULL_MINUTES) * 100)}%`,
                        }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex">
            <div
              className="sticky left-0 z-30 w-12 shrink-0 bg-light-50 dark:bg-dark-50"
              style={{ height: SLOT_COUNT * slotHeight }}
            >
              {Array.from({ length: SLOT_COUNT + 1 }, (_, i) =>
                i === 0 || (i % 2 === 1 && slotHeight < 44) ? null : (
                  <span
                    key={i}
                    style={{ top: i * slotHeight - 6 }}
                    className={twMerge(
                      "absolute right-2 text-caption text-light-900 tabular-nums dark:text-dark-900",
                      i % 2 === 1 && "text-caption opacity-60",
                    )}
                  >
                    {minutesToTime(GRID_START_MINUTES + i * SLOT_MINUTES)}
                  </span>
                ),
              )}
            </div>
            {days.map((date, dayIndex) => {
              const cards = cardsByDay[date] ?? [];
              const lanes = layoutLanes(cards);
              return (
                <div
                  key={date}
                  aria-disabled={isOutsideView(dayIndex) || undefined}
                  onPointerDown={
                    canEdit && creator
                      ? (event) => {
                          if (event.button !== 0) return;
                          const slot = (
                            event.target as HTMLElement
                          ).closest<HTMLElement>("[data-planner-slot]");
                          if (!slot) return;
                          const top =
                            event.currentTarget.getBoundingClientRect().top;
                          const minutes =
                            GRID_START_MINUTES +
                            ((event.clientY - top) / slotHeight) * SLOT_MINUTES;
                          let start =
                            Math.floor(minutes / DRAFT_STEP) * DRAFT_STEP;
                          // Today, it starts no earlier than now.
                          if (date === nowDate)
                            start = Math.max(
                              start,
                              Math.ceil(nowGridMinutes / DRAFT_STEP) *
                                DRAFT_STEP,
                            );
                          drawStart.current = {
                            date,
                            start,
                            y: event.clientY,
                            top,
                            slotHeight,
                          };
                        }
                      : undefined
                  }
                  className={twMerge(
                    "relative min-w-0 transition-[opacity,filter] duration-300 select-none motion-reduce:transition-none",
                    !isSingleDay &&
                      "border-l border-light-300/70 dark:border-white/[0.07]",
                    continuous && dayIndex % 7 === 0 && "snap-start",
                    isOutsideView(dayIndex) && "opacity-35 grayscale",
                    fitState(date) === "fits" &&
                      "bg-green-500/[0.06] shadow-[inset_0_0_0_1px_rgba(34,197,94,0.45)]",
                    fitState(date) === "full" && "opacity-40",
                  )}
                  style={{ ...columnStyle, height: SLOT_COUNT * slotHeight }}
                >
                  {Array.from({ length: SLOT_COUNT }, (_, i) => (
                    <Slot
                      key={i}
                      scope={scope}
                      date={date}
                      index={i}
                      height={slotHeight}
                      isPast={
                        date < nowDate ||
                        (date === nowDate &&
                          GRID_START_MINUTES + (i + 1) * SLOT_MINUTES <=
                            nowGridMinutes)
                      }
                      onCreate={
                        canEdit && creator
                          ? (minutes) => {
                              if (justDrew.current) return;
                              setDraft({
                                date,
                                start: minutes,
                                end: Math.min(
                                  minutes + DEFAULT_DRAFT_MINUTES,
                                  draftEnd(minutes),
                                ),
                              });
                            }
                          : undefined
                      }
                    />
                  ))}

                  {held &&
                    freeGaps(
                      cards.filter(
                        (card) => card.publicId !== held.cardPublicId,
                      ),
                      held.duration,
                      date === today ? nowMinutes : GRID_START_MINUTES,
                    ).map(([a, b]) => (
                      <div
                        key={a}
                        aria-hidden="true"
                        style={{
                          top: minutesToTop(a, slotHeight) + 1,
                          height:
                            minutesToTop(b, slotHeight) -
                            minutesToTop(a, slotHeight) -
                            2,
                        }}
                        className="pointer-events-none absolute inset-x-1 rounded-block bg-[repeating-linear-gradient(135deg,rgba(59,130,246,0.10)_0_8px,transparent_8px_16px)] shadow-[inset_0_0_0_1px_rgba(59,130,246,0.35)]"
                      />
                    ))}
                  {held && landing?.date === date && (
                    <>
                      {landing.start !== landing.wanted && (
                        <div
                          aria-hidden="true"
                          style={{
                            top: minutesToTop(
                              Math.min(landing.wanted, landing.start),
                              slotHeight,
                            ),
                            height: Math.abs(
                              minutesToTop(landing.start, slotHeight) -
                                minutesToTop(landing.wanted, slotHeight),
                            ),
                          }}
                          className="pointer-events-none absolute left-0 z-30 w-[3px] rounded-full bg-blue-400"
                        />
                      )}
                      <div
                        aria-hidden="true"
                        style={{
                          top: minutesToTop(landing.start, slotHeight) + 1,
                          height:
                            minutesToTop(
                              landing.start + held.duration,
                              slotHeight,
                            ) -
                            minutesToTop(landing.start, slotHeight) -
                            2,
                        }}
                        className="pointer-events-none absolute inset-x-1 z-30 rounded-block bg-blue-500/25 px-2 py-1 font-mono text-caption font-semibold text-blue-700 tabular-nums shadow-[0_12px_30px_rgba(0,0,0,0.35),inset_0_0_0_1.5px_rgba(59,130,246,0.9)] dark:text-blue-200"
                      >
                        {minutesToTime(landing.start % (24 * 60))} –{" "}
                        {minutesToTime(
                          (landing.start + held.duration) % (24 * 60),
                        )}
                      </div>
                    </>
                  )}
                  {drawing?.date === date && (
                    <div
                      aria-hidden="true"
                      style={{
                        top: minutesToTop(drawing.start, slotHeight) + 1,
                        height:
                          minutesToTop(drawing.end, slotHeight) -
                          minutesToTop(drawing.start, slotHeight) -
                          2,
                      }}
                      className="pointer-events-none absolute inset-x-1 z-30 rounded-lg bg-blue-500/15 px-2 py-1 font-mono text-[11px] leading-[14px] font-semibold text-blue-700 tabular-nums outline-[1.5px] -outline-offset-[1.5px] outline-blue-500/80 outline-dashed dark:text-blue-200"
                    >
                      {minutesToTime(drawing.start % (24 * 60))} –{" "}
                      {minutesToTime(drawing.end % (24 * 60))}
                    </div>
                  )}
                  {creator && draft?.date === date && (
                    <DraftBlock
                      key={`${draft.date}-${draft.start}`}
                      draft={draft}
                      slotHeight={slotHeight}
                      maxEnd={draftEnd(draft.start)}
                      creator={creator}
                      onResize={(end) =>
                        setDraft((current) => current && { ...current, end })
                      }
                      onClose={closeDraft}
                    />
                  )}

                  {/* Time already gone: past days, and today up to now. */}
                  {(date < nowDate || (date === nowDate && showNow)) && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 bg-black/[0.06] dark:bg-black/30"
                      style={{
                        height:
                          date < nowDate
                            ? "100%"
                            : minutesToTop(nowGridMinutes, slotHeight),
                      }}
                    />
                  )}

                  {showClose && date === today && (
                    <div
                      style={{ top: closeTop }}
                      className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-[#bf5af2]/80"
                    >
                      <button
                        type="button"
                        onClick={onCloseDay}
                        className={twMerge(
                          "pointer-events-auto absolute right-2 rounded-full bg-[#bf5af2] px-2 py-0.5 text-caption font-semibold whitespace-nowrap text-[#fff] transition-transform active:scale-95 motion-reduce:transition-none",
                          isNearClose ? "top-1" : "-top-2.5",
                        )}
                      >
                        {t`Close the day`}
                      </button>
                    </div>
                  )}

                  {/* Early-morning routines sit before the grid starts;
                      the strip above still has them. */}
                  {(routinesByDay?.[date] ?? []).map((routine) =>
                    routine.time &&
                    timeToMinutes(routine.time) >= GRID_START_MINUTES ? (
                      <div
                        key={routine.publicId}
                        aria-hidden="true"
                        style={{
                          top: minutesToTop(
                            timeToMinutes(routine.time),
                            slotHeight,
                          ),
                        }}
                        className={twMerge(
                          "pointer-events-none absolute inset-x-0 border-t border-dashed",
                          routine.done
                            ? "border-green-500/50"
                            : "border-violet-400/70",
                        )}
                      >
                        {(days.length === 1 || date === today) && (
                          <span
                            className={twMerge(
                              "absolute -top-2 left-1 max-w-[70%] truncate rounded px-1 text-caption font-medium whitespace-nowrap",
                              routine.done
                                ? "bg-green-500/15 text-green-700 line-through dark:text-green-300"
                                : "bg-violet-500/15 text-violet-700 dark:text-violet-300",
                            )}
                          >
                            ↻ {routine.name} {routine.time}
                          </span>
                        )}
                      </div>
                    ) : null,
                  )}

                  {date === nowDate && showNow && (
                    <>
                      {/* Full strength in the gaps, behind the blocks. */}
                      <div
                        aria-hidden="true"
                        style={{
                          top: minutesToTop(nowGridMinutes, slotHeight),
                        }}
                        className="pointer-events-none absolute inset-x-0 border-t-2 border-now"
                      />
                      {/* A finer line over the blocks: the time passing
                          shows across the card, the title stays legible. */}
                      <div
                        aria-hidden="true"
                        style={{
                          top: minutesToTop(nowGridMinutes, slotHeight),
                        }}
                        className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-now/70"
                      >
                        <span className="absolute -top-[3px] -left-1 h-2 w-2 rounded-full bg-now" />
                        <span className="absolute -top-2 right-1 rounded-xs bg-now px-1 font-mono text-caption font-semibold text-on-now tabular-nums">
                          {`${String(Math.floor(nowMinutes / 60)).padStart(2, "0")}:${String(nowMinutes % 60).padStart(2, "0")}`}
                        </span>
                      </div>
                    </>
                  )}

                  {cards.map((card) => {
                    const layout = lanes.get(card.publicId) ?? {
                      lane: 0,
                      lanes: 1,
                    };
                    const isNow =
                      date === nowDate &&
                      card.status === "doing" &&
                      nowGridMinutes >= card.startMinutes &&
                      nowGridMinutes < card.endMinutes;
                    return (
                      <Block
                        key={card.publicId}
                        scope={scope}
                        card={card}
                        lane={layout.lane}
                        lanes={layout.lanes}
                        isNow={isNow}
                        nowMinutes={nowMinutes}
                        canEdit={canEdit}
                        slotHeight={slotHeight}
                        onOpen={onOpen}
                        onResize={onResize}
                        onRetime={onRetime}
                        onReopen={onReopen}
                        risk={cardRisk(card, riskClock)}
                        preview={continuous}
                      />
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
