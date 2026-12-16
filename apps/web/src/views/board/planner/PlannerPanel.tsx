import { useDndMonitor, useDraggable } from "@dnd-kit/core";
import { t } from "@lingui/core/macro";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  HiCheck,
  HiChevronDown,
  HiChevronLeft,
  HiChevronRight,
  HiMinus,
  HiOutlineArrowPathRoundedSquare,
  HiOutlineArrowsPointingIn,
  HiOutlineArrowsPointingOut,
  HiOutlineArrowsUpDown,
  HiOutlineBolt,
  HiPlus,
  HiXMark,
} from "react-icons/hi2";

import {
  addDays,
  analyseDay,
  DEFAULT_BLOCK_MINUTES,
  formatDayListName,
  getWeekMonday,
  getZonedDateParts,
} from "@kan/shared/utils";

import type { DayCapacity } from "./AgendaGrid";
import type { PlannerCreator } from "./DraftBlock";
import type { PlannerCard, ScheduledCard } from "./plannerUtils";
import type { PlannerActions, PlannerDragData } from "./usePlannerActions";
import { projectColour } from "~/utils/cardProject";
import type { BoardDetail } from "~/utils/boardCache";
import { CardStatusDot } from "~/components/CardStatusBadge";
import {
  MAXIMIZE_OVERSHOOT,
  MaximizeProjection,
} from "~/components/MaximizeProjection";
import { useBoardClock } from "~/hooks/useBoardClock";
import { useBoardCache } from "~/utils/boardCache";
import { toAppleHue, withAlpha } from "~/utils/projectHue";
import { twMerge } from "~/utils/twMerge";
import { useWeekReport } from "../components/WeekReport";
import { AgendaGrid } from "./AgendaGrid";
import { createTimedCard } from "./createTimedCard";
import {
  DEFAULT_ZOOM,
  firstFreeSlot,
  flattenCards,
  freeMinutesOf,
  minutesLabel,
  splitPlannerTitle,
  toScheduled,
  visibleDays,
  ZOOM_LEVELS,
} from "./plannerUtils";
import { SubtaskList } from "./SubtaskList";
import { SunArc } from "./SunArc";
import { useRoutineDays } from "./useRoutineDays";

const PANEL_WIDTH = 420;
const MIN_PANEL_WIDTH = 320;
/** Never wider than this share of the window; past it, drag to maximize. */
const MAX_PANEL_SHARE = 0.4;
const WIDTH_STORAGE_KEY = "kan_planner-width";
const LIST_COLLAPSED_STORAGE_KEY = "kan_planner-list-collapsed";
const TRAY_WIDTH_STORAGE_KEY = "kan_planner-tray-width";
/** The expanded planner's side list: 288px, dragged between these. */
const TRAY_WIDTH = 288;
const MIN_TRAY_WIDTH = 240;
const MAX_TRAY_WIDTH = 640;

/** The docked planner's width, as the person last left it. */
export const readPlannerWidth = () => {
  try {
    const stored = Number(localStorage.getItem(WIDTH_STORAGE_KEY));
    return stored >= MIN_PANEL_WIDTH ? stored : PANEL_WIDTH;
  } catch {
    return PANEL_WIDTH;
  }
};
const ZOOM_STORAGE_KEY = "kan_planner-zoom";

/** 615 → "10:15". */
const clockTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/**
 * A card in the full-screen planner's tray: its project in its own hue, the
 * task, a line on when and how often it moved, and Fit in on the right.
 * Drags onto the grid like the day's cards.
 */
function TrayCard({
  card,
  canEdit,
  onOpen,
  meta,
  onFit,
  onHover,
}: {
  card: PlannerCard;
  canEdit: boolean;
  onOpen: (cardPublicId: string) => void;
  meta?: string;
  /** Undefined hides the button; null shows it off (no free slot left). */
  onFit?: (() => void) | null;
  onHover: (hovering: boolean) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `tray:${card.publicId}`,
    data: {
      cardPublicId: card.publicId,
      source: "day",
    } satisfies PlannerDragData,
    disabled: !canEdit,
  });
  const { project, task } = splitPlannerTitle(card.title);
  const hue = toAppleHue(projectColour(card));

  return (
    <div
      onPointerEnter={() => onHover(true)}
      onPointerLeave={() => onHover(false)}
      className={twMerge(
        "flex items-start gap-2 rounded-concentric bg-light-50 p-2 ring-1 ring-light-300 transition-shadow hover:ring-light-500 dark:bg-dark-200 dark:ring-dark-300 dark:hover:ring-dark-500",
        isDragging && "opacity-40",
      )}
    >
      <button
        type="button"
        ref={setNodeRef}
        {...attributes}
        {...listeners}
        onClick={() => onOpen(card.publicId)}
        title={card.title}
        className={twMerge(
          "flex min-w-0 flex-1 items-start gap-2 text-left",
          canEdit && "cursor-grab active:cursor-grabbing",
        )}
      >
        {project && (
          <span
            className={twMerge(
              "mt-px shrink-0 rounded-[5px] px-1.5 py-px text-caption font-medium",
              !hue &&
                "bg-light-300 text-light-1000 dark:bg-dark-300 dark:text-dark-1000",
            )}
            style={
              hue
                ? { backgroundColor: withAlpha(hue, 0.2), color: hue }
                : undefined
            }
          >
            {project}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-semibold text-neutral-900 dark:text-dark-1000">
            {task}
          </span>
          {meta && (
            <span className="mt-0.5 block truncate text-caption text-light-800 dark:text-dark-800">
              {meta}
            </span>
          )}
        </span>
      </button>
      {onFit !== undefined && canEdit && (
        <button
          type="button"
          onClick={onFit ?? undefined}
          disabled={!onFit}
          title={
            onFit
              ? t`Put it in the first free slot`
              : t`No free slot left this week`
          }
          className="h-7 shrink-0 rounded-md px-2 text-caption font-medium text-neutral-900 ring-1 ring-light-400 hover:bg-light-200 disabled:opacity-40 dark:text-dark-1000 dark:ring-dark-500 dark:hover:bg-dark-300"
        >
          {t`Fit in`}
        </button>
      )}
    </div>
  );
}

function DayCard({
  card,
  canEdit,
  onOpen,
  meta,
  onFit,
  onHover,
}: {
  card: PlannerCard;
  canEdit: boolean;
  onOpen: (cardPublicId: string) => void;
  /** A line under the title: its day, and how often it was postponed. */
  meta?: string;
  /** Puts the card in the first free slot; null when none is left. */
  onFit?: (() => void) | null;
  /** Pointer over the card (true) or gone (false): the grid shows where it fits. */
  onHover?: (hovering: boolean) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `day:${card.publicId}`,
    data: {
      cardPublicId: card.publicId,
      source: "day",
    } satisfies PlannerDragData,
    disabled: !canEdit,
  });
  const [isExpanded, setIsExpanded] = useState(false);
  const { project, task } = splitPlannerTitle(card.title);
  const itemCount = card.checklists.reduce(
    (sum, checklist) => sum + checklist.items.length,
    0,
  );
  const doneCount = card.checklists.reduce(
    (sum, checklist) =>
      sum + checklist.items.filter((item) => item.completed).length,
    0,
  );

  return (
    <div
      onPointerEnter={onHover && (() => onHover(true))}
      onPointerLeave={onHover && (() => onHover(false))}
      className={twMerge(
        "group/tray rounded-concentric bg-light-50 dark:bg-dark-200",
        isDragging && "opacity-40",
      )}
    >
      <div className="flex items-start">
        <button
          type="button"
          ref={setNodeRef}
          {...attributes}
          {...listeners}
          onClick={() => onOpen(card.publicId)}
          className={twMerge(
            "flex min-w-0 flex-1 items-start gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-neutral-900 hover:bg-white dark:text-dark-1000 dark:hover:bg-dark-300",
            canEdit && "cursor-grab active:cursor-grabbing",
          )}
        >
          <span className="mt-1 shrink-0">
            <CardStatusDot status={card.status} quiet />
          </span>
          <span className="line-clamp-2 leading-snug" title={card.title}>
            {project && (
              <span className="mr-1 inline-flex rounded-xs px-1 py-px align-[1px] text-caption font-semibold ring-1 ring-light-400 dark:ring-dark-500">
                {project}
              </span>
            )}
            {task}
            {meta && (
              <span className="mt-0.5 block text-caption text-light-800 dark:text-dark-800">
                {meta}
              </span>
            )}
          </span>
        </button>
        {onFit !== undefined && canEdit && (
          <button
            type="button"
            onClick={onFit ?? undefined}
            disabled={!onFit}
            title={
              onFit
                ? t`Put it in the first free slot`
                : t`No free slot left this week`
            }
            className="mt-1 h-6 shrink-0 rounded-md px-1.5 text-caption font-medium text-light-900 ring-1 ring-light-400 hover:bg-light-200 hover:text-light-1000 disabled:opacity-40 dark:text-dark-900 dark:ring-dark-500 dark:hover:bg-dark-300 dark:hover:text-dark-1000"
          >
            {t`Fit in`}
          </button>
        )}
        <button
          type="button"
          onClick={() => setIsExpanded((open) => !open)}
          aria-expanded={isExpanded}
          aria-label={isExpanded ? t`Hide subtasks` : t`Show subtasks`}
          title={isExpanded ? t`Hide subtasks` : t`Show subtasks`}
          className="mt-0.5 mr-0.5 flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-caption text-light-800 hover:bg-light-200 hover:text-light-1000 dark:text-dark-800 dark:hover:bg-dark-300 dark:hover:text-dark-1000"
        >
          {itemCount > 0 && (
            <span className="font-mono tabular-nums">
              {doneCount}/{itemCount}
            </span>
          )}
          <HiChevronDown
            className={twMerge(
              "h-3.5 w-3.5 transition-transform",
              !isExpanded && "-rotate-90",
            )}
          />
        </button>
      </div>
      {isExpanded && (
        <div className="border-t border-light-300 px-1.5 py-1.5 dark:border-dark-400">
          <SubtaskList card={card} canEdit={canEdit} />
        </div>
      )}
    </div>
  );
}

/**
 * The planner as a panel docked beside the board, like the card panel: the
 * board makes room for it. It shares the board's drag context, so cards drag
 * straight from the lists (or from the day's list at the top) onto a time.
 */
export function PlannerPanel({
  isOpen,
  isExpanded,
  board,
  date,
  onDateChange,
  onToggleExpand,
  onClose,
  canEdit,
  onOpenCard,
  actions,
  isFocused = true,
  onFocusRequest,
  onCloseDay,
}: {
  /** Opens "Encerrar o dia", while today isn't closed. */
  onCloseDay?: () => void;
  isOpen: boolean;
  /** Full screen: the whole week by the hour, the board hidden. */
  isExpanded: boolean;
  board: BoardDetail | undefined;
  date: string | null;
  onDateChange: (date: string) => void;
  onToggleExpand: () => void;
  onClose: () => void;
  canEdit: boolean;
  onOpenCard: (cardPublicId: string) => void;
  actions: PlannerActions;
  /** False while the board has focus: the panel narrows and dims. */
  isFocused?: boolean;
  onFocusRequest?: () => void;
}) {
  const timeZone = board?.timezone ?? "America/Manaus";
  const clock = useBoardClock(timeZone);
  const day = date ?? clock.today;
  const [isMounted, setIsMounted] = useState(isOpen);
  const [isShown, setIsShown] = useState(false);
  const [showDayCards, setShowDayCards] = useState(true);
  const [panelWidth, setPanelWidth] = useState(PANEL_WIDTH);
  const [isListCollapsed, setIsListCollapsed] = useState(false);
  const [trayWidth, setTrayWidth] = useState(TRAY_WIDTH);
  const trayDrag = useRef<{ x: number; width: number } | null>(null);
  useEffect(() => {
    setPanelWidth(readPlannerWidth());
    try {
      const stored = Number(localStorage.getItem(TRAY_WIDTH_STORAGE_KEY));
      if (stored >= MIN_TRAY_WIDTH)
        setTrayWidth(Math.min(stored, MAX_TRAY_WIDTH));
    } catch {
      // Default width.
    }
    try {
      setIsListCollapsed(
        localStorage.getItem(LIST_COLLAPSED_STORAGE_KEY) === "1",
      );
    } catch {
      // Open by default.
    }
  }, []);
  const toggleListCollapsed = () =>
    setIsListCollapsed((collapsed) => {
      try {
        localStorage.setItem(LIST_COLLAPSED_STORAGE_KEY, collapsed ? "0" : "1");
      } catch {
        // Not remembered.
      }
      return !collapsed;
    });

  // Drag the right edge to resize; the board and card panel make room.
  const resizeStart = useRef<{ x: number; width: number } | null>(null);
  const [isResizing, setIsResizing] = useState(false);
  // Never wider than 40% of the window, and always leaving the board (or
  // calendar) beside it enough room to stay usable.
  const clampWidth = (width: number) =>
    Math.round(
      Math.min(
        Math.max(width, MIN_PANEL_WIDTH),
        Math.max(
          Math.min(
            window.innerWidth * MAX_PANEL_SHARE,
            window.innerWidth - 560,
          ),
          MIN_PANEL_WIDTH,
        ),
      ),
    );
  const onResizeDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeStart.current = { x: event.clientX, width: panelWidth };
    setIsResizing(true);
  };
  // Dragging on past the widest size projects the full-screen layout;
  // letting go there maximizes the planner.
  const [wantsMaximize, setWantsMaximize] = useState(false);
  const onResizeMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!resizeStart.current) return;
    const raw =
      resizeStart.current.width + event.clientX - resizeStart.current.x;
    const width = clampWidth(raw);
    setPanelWidth(width);
    setWantsMaximize(raw - width > MAXIMIZE_OVERSHOOT);
  };
  const onResizeUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!resizeStart.current) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    resizeStart.current = null;
    setIsResizing(false);
    if (wantsMaximize) {
      setWantsMaximize(false);
      onToggleExpand();
      return;
    }
    try {
      localStorage.setItem(WIDTH_STORAGE_KEY, String(panelWidth));
    } catch {
      // Not remembered.
    }
    // The card panel re-fits its width on resize.
    window.dispatchEvent(new Event("resize"));
  };
  const onResizeKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const next = clampWidth(
      panelWidth + (event.key === "ArrowRight" ? 40 : -40),
    );
    setPanelWidth(next);
    try {
      localStorage.setItem(WIDTH_STORAGE_KEY, String(next));
    } catch {
      // Not remembered.
    }
    window.dispatchEvent(new Event("resize"));
  };
  const [zoom, setZoom] = useState<number>(DEFAULT_ZOOM);

  useEffect(() => {
    try {
      const stored = Number(localStorage.getItem(ZOOM_STORAGE_KEY));
      if (
        Number.isInteger(stored) &&
        stored >= 0 &&
        stored < ZOOM_LEVELS.length
      )
        setZoom(stored);
    } catch {
      // No storage: the default zoom.
    }
  }, []);

  const changeZoom = (step: 1 | -1) =>
    setZoom((current) => {
      const next = Math.min(
        Math.max(current + step, 0),
        ZOOM_LEVELS.length - 1,
      );
      try {
        localStorage.setItem(ZOOM_STORAGE_KEY, String(next));
      } catch {
        // Not remembered, still applied.
      }
      return next;
    });
  const slotHeight = ZOOM_LEVELS[zoom] ?? ZOOM_LEVELS[DEFAULT_ZOOM];
  // "Fit the day": the largest zoom step that still shows every card.
  const [fitRequest, setFitRequest] = useState(0);
  const fitZoom = (fittingSlotHeight: number) => {
    let next = 0;
    ZOOM_LEVELS.forEach((height, index) => {
      if (height <= fittingSlotHeight) next = index;
    });
    setZoom(next);
    try {
      localStorage.setItem(ZOOM_STORAGE_KEY, String(next));
    } catch {
      // Not remembered.
    }
  };

  useEffect(() => {
    if (isOpen) {
      setIsMounted(true);
      const frame = requestAnimationFrame(() => setIsShown(true));
      return () => cancelAnimationFrame(frame);
    }
    setIsShown(false);
    const timeout = setTimeout(() => setIsMounted(false), 280);
    return () => clearTimeout(timeout);
  }, [isOpen]);

  // Full screen scrolls through weeks like a calendar: a rolling range of
  // days that grows a week at a time at either edge.
  const [range, setRange] = useState<{ start: string; end: string } | null>(
    null,
  );
  const [visibleStart, setVisibleStart] = useState<string>(day);
  const [scrollTarget, setScrollTarget] = useState<{
    date: string;
    nonce: number;
  } | null>(null);

  const goToWeekOf = (date: string) => {
    const monday = visibleDays(date, "week")[0] ?? date;
    setRange((current) =>
      current && monday >= current.start && addDays(monday, 6) <= current.end
        ? current
        : { start: addDays(monday, -7), end: addDays(monday, 13) },
    );
    setVisibleStart(monday);
    setScrollTarget((current) => ({
      date: monday,
      nonce: (current?.nonce ?? 0) + 1,
    }));
  };

  useEffect(() => {
    if (isExpanded) goToWeekOf(day);
    // goToWeekOf only sets state; re-running it on each render is not wanted.
  }, [day, isExpanded]);

  const extendRange = useCallback((direction: -1 | 1) => {
    setRange((current) => {
      if (!current) return current;
      // Keep at most ten weeks loaded: drop a week from the far side.
      const isLong = addDays(current.start, 70) <= current.end;
      return direction < 0
        ? {
            start: addDays(current.start, -7),
            end: isLong ? addDays(current.end, -7) : current.end,
          }
        : {
            start: isLong ? addDays(current.start, 7) : current.start,
            end: addDays(current.end, 7),
          };
    });
  }, []);

  // Writing a card straight on the agenda, in the panel and full screen.
  const boardCache = useBoardCache();
  const creator = useMemo<PlannerCreator | undefined>(
    () =>
      board && canEdit
        ? {
            labels: board.labels,
            create: async (input) => {
              try {
                await createTimedCard(board, input);
              } finally {
                // Even on failure: the card may exist without its time.
                await boardCache.invalidate(board.publicId);
              }
            },
          }
        : undefined,
    [board, canEdit, boardCache],
  );

  const days = useMemo(() => {
    if (!isExpanded || !range) return visibleDays(day, "day");
    const result: string[] = [];
    for (let date = range.start; date <= range.end; date = addDays(date, 1))
      result.push(date);
    return result;
  }, [day, isExpanded, range]);

  // Routines on the days shown: a strip of checks for the day, and a mark
  // at their time in the grid.
  const routines = useRoutineDays(board?.publicId ?? "", days);

  // The week on screen: what the header names and the to-fit list counts.
  const visibleWeek = useMemo(
    () =>
      isExpanded
        ? Array.from({ length: 7 }, (_, i) => addDays(visibleStart, i))
        : days,
    [isExpanded, visibleStart, days],
  );

  // Full screen: how the week on screen is going, card by card.
  const { data: weekReport, refetch: refetchWeekReport } = useWeekReport(
    isExpanded ? (board?.publicId ?? "") : "",
    getWeekMonday(visibleStart),
  );
  // Follows the board: a card done, moved or postponed shows here too.
  useEffect(() => {
    if (isExpanded) void refetchWeekReport();
  }, [board, isExpanded, refetchWeekReport]);

  const cards = useMemo(
    () => (board ? flattenCards(board.lists) : []),
    [board],
  );

  const scheduledByDay = useMemo(() => {
    const byDay: Record<string, ScheduledCard[]> = {};
    for (const card of cards) {
      const slot = toScheduled(card, timeZone);
      if (slot && days.includes(slot.date))
        (byDay[slot.date] ??= []).push(slot);
    }
    return byDay;
  }, [cards, timeZone, days]);

  // Each day's cards still without a time: its day list, plus cards due then.
  const toFitByDay = useMemo(() => {
    const byDay: Record<string, PlannerCard[]> = {};
    for (const card of cards) {
      // Sent to the backlog means off the days, due date or not.
      if (card.startAt || card.status === "done") continue;
      if (card.list.kind === "backlog") continue;
      const date =
        card.list.kind === "day" && card.list.date
          ? card.list.date
          : card.dueDate
            ? getZonedDateParts(new Date(card.dueDate), timeZone).date
            : null;
      if (date && days.includes(date)) (byDay[date] ??= []).push(card);
    }
    return byDay;
  }, [cards, timeZone, days]);

  const capacityByDay = useMemo(() => {
    const result: Record<string, DayCapacity> = {};
    for (const date of days) {
      const scheduled = scheduledByDay[date] ?? [];
      result[date] = analyseDay(
        scheduled.flatMap((card) =>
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
          date,
          timeZone,
          cardCount: scheduled.length + (toFitByDay[date]?.length ?? 0),
        },
      );
      result[date] = {
        ...result[date],
        freeMinutes: freeMinutesOf(
          scheduled,
          date === clock.today ? clock.minutes : undefined,
        ),
      };
    }
    return result;
  }, [days, scheduledByDay, toFitByDay, timeZone, clock.today, clock.minutes]);

  // While a card is picked up (or the pointer is on one in the tray), the
  // grid lights the days with room for it.
  const [fitMinutes, setFitMinutes] = useState<number | null>(null);
  useDndMonitor({
    onDragStart: ({ active }) => {
      const data = active.data.current as PlannerDragData | undefined;
      if (data?.source === "day") setFitMinutes(DEFAULT_BLOCK_MINUTES);
    },
    onDragEnd: () => setFitMinutes(null),
    onDragCancel: () => setFitMinutes(null),
  });

  /** The first free hour from the card's day (or today) on, in the loaded days. */
  const findSlot = (card: PlannerCard) => {
    const ownDay =
      card.list.kind === "day" && card.list.date ? card.list.date : clock.today;
    const from = ownDay > clock.today ? ownDay : clock.today;
    for (const date of days) {
      if (date < from) continue;
      const start = firstFreeSlot(
        scheduledByDay[date] ?? [],
        DEFAULT_BLOCK_MINUTES,
        date === clock.today ? clock.minutes : undefined,
      );
      if (start !== null) return { date, start };
    }
    return null;
  };
  const fitCard = (card: PlannerCard) => {
    const slot = findSlot(card);
    if (!slot) return;
    const hours = String(Math.floor(slot.start / 60)).padStart(2, "0");
    const minutes = String(slot.start % 60).padStart(2, "0");
    actions.scheduleAt(
      card.publicId,
      { date: slot.date, time: `${hours}:${minutes}` },
      DEFAULT_BLOCK_MINUTES,
    );
  };

  if (!isMounted) return null;

  // With the board in focus the planner steps back: a little narrower.
  const shownWidth = isFocused
    ? panelWidth
    : Math.max(MIN_PANEL_WIDTH, Math.round(panelWidth * 0.82));

  const focus = (scheduledByDay[clock.today] ?? []).find(
    (card) =>
      card.status === "doing" &&
      clock.minutes >= card.startMinutes &&
      clock.minutes < card.endMinutes,
  );
  const toFitCount = visibleWeek.reduce(
    (sum, date) => sum + (toFitByDay[date]?.length ?? 0),
    0,
  );
  const step = isExpanded ? 7 : 1;
  const weekStart = visibleWeek[0] ?? day;
  const weekEnd = visibleWeek[visibleWeek.length - 1] ?? day;

  const navButton =
    "inline-flex h-7 shrink-0 items-center justify-center rounded-md px-2 text-xs font-medium text-light-1000 hover:bg-light-200 dark:text-dark-1000 dark:hover:bg-dark-200";
  const iconButton =
    "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-light-800 hover:bg-light-200 hover:text-light-1000 dark:text-dark-800 dark:hover:bg-dark-200 dark:hover:text-dark-1000";

  // The day's routines as small checks; future days are read-only.
  const dayRoutines = routines.byDay[day] ?? [];
  const canCheckDay = routines.today !== null && day <= routines.today;
  const routineStrip =
    dayRoutines.length > 0 ? (
      <div
        role="group"
        aria-label={t`Routines`}
        className="flex flex-wrap items-center gap-1 px-0.5"
      >
        <HiOutlineArrowPathRoundedSquare
          aria-hidden="true"
          className="mr-0.5 h-3.5 w-3.5 text-violet-500 dark:text-violet-300"
        />
        {dayRoutines.map((routine) => (
          <button
            key={routine.publicId}
            type="button"
            disabled={!canCheckDay}
            onClick={() =>
              routines.toggle(routine.publicId, day, !routine.done)
            }
            aria-pressed={routine.done}
            title={
              canCheckDay ? routine.name : t`A future day can't be checked off`
            }
            className={twMerge(
              "inline-flex max-w-full items-center gap-1 rounded-full py-0.5 pr-2 pl-0.5 text-[11px] transition-colors",
              routine.done
                ? "bg-green-500/15 text-green-700 dark:text-green-300"
                : "bg-light-200 text-light-1000 hover:bg-light-300 dark:bg-dark-200 dark:text-dark-1000 dark:hover:bg-dark-300",
              !canCheckDay && "cursor-default opacity-60",
            )}
          >
            <span
              className={twMerge(
                "flex h-4 w-4 shrink-0 items-center justify-center rounded-full",
                routine.done
                  ? "bg-green-500 text-white"
                  : "ring-1 ring-light-600 dark:ring-dark-600",
              )}
            >
              {routine.done && <HiCheck className="h-2.5 w-2.5" />}
            </span>
            <span className="truncate">{routine.name}</span>
            {routine.time && (
              <span className="font-mono text-caption tabular-nums opacity-60">
                {routine.time}
              </span>
            )}
          </button>
        ))}
      </div>
    ) : null;

  // Nothing left to place: one quiet line instead of the whole box.
  const toFitList =
    toFitCount === 0 ? (
      <p className="flex items-center gap-1.5 px-1 text-[11px] text-light-800 dark:text-dark-800">
        <HiCheck className="h-3.5 w-3.5 text-green-600 dark:text-green-400" />
        {isExpanded
          ? t`Every card of the week has a time.`
          : t`Every card of the day has a time.`}
      </p>
    ) : (
      <div className="rounded-concentric bg-light-200/70 dark:bg-dark-200/60">
        <button
          type="button"
          onClick={() => setShowDayCards((open) => !open)}
          aria-expanded={showDayCards}
          className="flex w-full items-center justify-between px-2.5 py-2 text-xs font-medium text-neutral-900 dark:text-dark-1000"
        >
          <span>
            {toFitCount === 1
              ? t`1 card to fit in`
              : t`${toFitCount} cards to fit in`}
          </span>
          <HiChevronDown
            className={twMerge(
              "h-4 w-4 transition-transform",
              !showDayCards && "-rotate-90",
            )}
          />
        </button>
        {showDayCards && toFitCount > 0 && (
          <div
            className={twMerge(
              "space-y-2 overflow-y-auto px-2 pb-2",
              !isExpanded && "max-h-48",
            )}
          >
            {visibleWeek.map((date) => {
              const dayCards = toFitByDay[date] ?? [];
              if (!dayCards.length) return null;
              return (
                <div key={date} className="space-y-1">
                  {isExpanded && (
                    <p
                      className={twMerge(
                        "px-0.5 pt-1 text-caption font-semibold tracking-wide text-light-900 uppercase dark:text-dark-900",
                        date === clock.today &&
                          "text-blue-700 dark:text-blue-300",
                      )}
                    >
                      {formatDayListName(date)} · {dayCards.length}
                    </p>
                  )}
                  {dayCards.map((card) => (
                    <DayCard
                      key={card.publicId}
                      card={card}
                      canEdit={canEdit}
                      onOpen={onOpenCard}
                    />
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );

  // Full screen: one tray with everything still to place this week, the
  // most postponed first, ready to drag onto the grid or fit in at once.
  const trayCards = visibleWeek
    .flatMap((date) => toFitByDay[date] ?? [])
    .sort((a, b) => b.postponedCount - a.postponedCount);
  const trayMinutes = trayCards.length * DEFAULT_BLOCK_MINUTES;
  const weekTotals = weekReport?.totals;
  const hoverFit = (hovering: boolean) =>
    setFitMinutes(hovering ? DEFAULT_BLOCK_MINUTES : null);
  // The week's postponed and pending cards that already have a time: what
  // the tray above doesn't hold, with when they are and why they moved.
  const inTray = new Set(trayCards.map((card) => card.publicId));
  const cardById = new Map(cards.map((card) => [card.publicId, card]));
  const openOf = (outcome: "postponed" | "pending") =>
    (weekReport?.cards ?? []).flatMap((item) => {
      const card = cardById.get(item.publicId);
      if (item.outcome !== outcome || !card || inTray.has(card.publicId))
        return [];
      const slot = toScheduled(card, timeZone);
      const reason = [...item.postponements]
        .reverse()
        .find((p) => p.reason)?.reason;
      const times = item.postponements.length || card.postponedCount;
      const meta = [
        slot
          ? `${formatDayListName(slot.date)} ${clockTime(slot.startMinutes)}`
          : null,
        times ? t`postponed ${times}×` : null,
        reason ? `\u201c${reason}\u201d` : null,
      ]
        .filter(Boolean)
        .join(" · ");
      return [{ card, meta }];
    });
  const openGroups = [
    {
      outcome: "postponed",
      label: t`Postponed`,
      dot: "bg-amber-500",
      items: openOf("postponed"),
    },
    {
      outcome: "pending",
      label: t`Pending`,
      dot: "bg-light-700 dark:bg-dark-700",
      items: openOf("pending"),
    },
  ];
  const tray = isListCollapsed ? (
    <button
      type="button"
      onClick={toggleListCollapsed}
      aria-expanded={false}
      aria-label={t`Show cards to fit in`}
      title={t`Show cards to fit in`}
      className="flex w-10 shrink-0 flex-col items-center gap-2 rounded-concentric bg-light-200/70 py-3 text-light-900 hover:text-light-1000 dark:bg-dark-200/60 dark:text-dark-900 dark:hover:text-dark-1000"
    >
      <HiChevronRight className="h-4 w-4" />
      <span className="font-mono text-[11px] tabular-nums">
        {trayCards.length}
      </span>
      <span className="text-[11px] [writing-mode:vertical-rl]">
        {t`To fit in`}
      </span>
    </button>
  ) : (
    <div className="relative flex shrink-0" style={{ width: trayWidth }}>
      <section
        aria-label={t`To fit in`}
        className="flex w-full flex-col gap-2 overflow-y-auto rounded-concentric bg-light-200/70 p-2 dark:bg-dark-200/60"
      >
        <div className="flex items-baseline gap-2 px-1">
          <h3 className="text-xs font-semibold text-neutral-900 dark:text-dark-1000">
            {t`To fit in`}{" "}
            <span className="font-mono text-amber-600 tabular-nums dark:text-amber-400">
              {trayCards.length}
            </span>
          </h3>
          {trayCards.length > 0 && (
            <span className="text-caption text-light-800 dark:text-dark-800">
              {t`${minutesLabel(trayMinutes)} left`}
            </span>
          )}
          <button
            type="button"
            onClick={toggleListCollapsed}
            aria-expanded
            aria-label={t`Collapse`}
            title={t`Collapse`}
            className="ml-auto rounded-md p-0.5 text-light-800 hover:bg-light-300 hover:text-light-1000 dark:text-dark-800 dark:hover:bg-dark-300 dark:hover:text-dark-1000"
          >
            <HiChevronLeft className="h-3.5 w-3.5" />
          </button>
        </div>
        {trayCards.length === 0 ? (
          <p className="flex items-center gap-1.5 px-1 text-xs text-green-700 dark:text-green-400">
            <HiCheck className="h-4 w-4 shrink-0" />
            {t`All fitted in. The week is planned.`}
          </p>
        ) : (
          <>
            <p className="px-1 text-caption text-light-800 dark:text-dark-800">
              {t`Drag onto a day, or fit in at the first free hour.`}
            </p>
            <div className="space-y-1">
              {trayCards.map((card) => {
                const day =
                  card.list.kind === "day" && card.list.date
                    ? formatDayListName(card.list.date)
                    : null;
                const meta = [
                  day,
                  card.postponedCount > 0
                    ? t`postponed ${card.postponedCount}×`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <TrayCard
                    key={card.publicId}
                    card={card}
                    canEdit={canEdit}
                    onOpen={onOpenCard}
                    meta={meta || undefined}
                    onFit={findSlot(card) ? () => fitCard(card) : null}
                    onHover={hoverFit}
                  />
                );
              })}
            </div>
          </>
        )}
        {openGroups.map(({ outcome, label, dot, items }) =>
          items.length ? (
            <div key={outcome} className="space-y-1">
              <h4 className="flex items-center gap-1.5 px-1 pt-1 text-caption font-semibold text-light-900 dark:text-dark-900">
                <span
                  aria-hidden="true"
                  className={twMerge("h-1.5 w-1.5 rounded-full", dot)}
                />
                {label}
                <span className="font-mono font-normal tabular-nums">
                  {items.length}
                </span>
              </h4>
              {items.map(({ card, meta }) => (
                <TrayCard
                  key={card.publicId}
                  card={card}
                  canEdit={canEdit}
                  onOpen={onOpenCard}
                  meta={meta}
                  onHover={hoverFit}
                />
              ))}
            </div>
          ) : null,
        )}
        {weekTotals && weekTotals.planned > 0 && (
          <div className="mt-auto border-t border-light-300 px-1 pt-2 dark:border-dark-400">
            <div className="flex justify-between text-caption text-light-900 dark:text-dark-900">
              <span>{t`Week`}</span>
              <span className="font-mono tabular-nums">
                {t`${weekTotals.done} of ${weekTotals.planned} · ${Math.round((weekTotals.done / weekTotals.planned) * 100)}%`}
              </span>
            </div>
            <div className="mt-1 flex h-1.5 gap-0.5 overflow-hidden rounded-full">
              <div
                className="bg-green-500"
                style={{ flex: weekTotals.done }}
                title={t`Done`}
              />
              <div
                className="bg-blue-500"
                style={{ flex: weekTotals.scheduled }}
                title={t`Scheduled`}
              />
              <div
                className="bg-amber-500"
                style={{ flex: weekTotals.postponed }}
                title={t`Postponed`}
              />
              <div
                className="bg-light-600 dark:bg-dark-600"
                style={{ flex: weekTotals.pending }}
                title={t`Pending`}
              />
            </div>
          </div>
        )}
      </section>
      {/* Dragging this edge widens the list; a double click goes back. */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t`Resize the list`}
        title={t`Drag to widen the list`}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          trayDrag.current = { x: event.clientX, width: trayWidth };
        }}
        onPointerMove={(event) => {
          if (!trayDrag.current) return;
          const width = Math.round(
            Math.min(
              Math.max(
                trayDrag.current.width + event.clientX - trayDrag.current.x,
                MIN_TRAY_WIDTH,
              ),
              MAX_TRAY_WIDTH,
            ),
          );
          setTrayWidth(width);
        }}
        onPointerUp={() => {
          trayDrag.current = null;
          try {
            localStorage.setItem(TRAY_WIDTH_STORAGE_KEY, String(trayWidth));
          } catch {
            // Not remembered.
          }
        }}
        onDoubleClick={() => {
          setTrayWidth(TRAY_WIDTH);
          try {
            localStorage.removeItem(TRAY_WIDTH_STORAGE_KEY);
          } catch {
            // Nothing kept.
          }
        }}
        className="absolute top-0 -right-2 bottom-0 z-10 w-2 cursor-col-resize rounded-full transition-colors hover:bg-blue-500/30 active:bg-blue-500/40"
      />
    </div>
  );

  return (
    <aside
      aria-label={t`Planner`}
      data-planner-panel
      style={{
        width: isShown ? (isExpanded ? "100%" : shownWidth) : 0,
      }}
      className={twMerge(
        "relative order-1 h-full shrink-0 overflow-hidden transition-[width] motion-reduce:transition-none max-md:absolute max-md:inset-0 max-md:z-30 max-md:w-full!",
        isShown
          ? "duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
          : "duration-[260ms] ease-[cubic-bezier(0.4,0,1,1)]",
        isResizing && "transition-none select-none",
        // Full screen still makes room for an open card, which opens to its
        // right: the planner gives up its width instead of pushing it off.
        isExpanded && "min-w-0 shrink",
      )}
    >
      <MaximizeProjection
        isVisible={isResizing && wantsMaximize}
        label={t`Release for full screen`}
      />
      {!isExpanded && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={t`Resize planner`}
          aria-valuenow={panelWidth}
          tabIndex={0}
          onPointerDown={onResizeDown}
          onPointerMove={onResizeMove}
          onPointerUp={onResizeUp}
          onPointerCancel={onResizeUp}
          onKeyDown={onResizeKey}
          className="group/resize absolute inset-y-0 right-0 z-20 hidden w-3 cursor-col-resize justify-center md:flex"
        >
          <span
            className={twMerge(
              "my-auto h-10 w-1 rounded-full bg-light-500 opacity-0 transition-opacity group-hover/resize:opacity-100 group-focus-visible/resize:opacity-100 dark:bg-dark-600",
              isResizing && "opacity-100",
            )}
          />
        </div>
      )}
      <div
        // pb-14 keeps the last hours just clear of the island below.
        className={twMerge(
          "h-full pt-[calc(var(--titlebar-height,0px)+0.75rem)] pr-2 pb-[51px] pl-3",
          isExpanded && "pr-3",
        )}
        style={{ width: isExpanded ? "100%" : shownWidth }}
        // Taking focus widens the panel. On a control, wait for the click:
        // widening under a pressed button moved it away before the release,
        // and the click (maximize, zoom, close) was lost.
        onPointerDownCapture={(event) => {
          if (
            (event.target as HTMLElement).closest(
              "button, a, input, select, [role='slider']",
            )
          )
            return;
          onFocusRequest?.();
        }}
        onClickCapture={onFocusRequest}
      >
        <section
          className={twMerge(
            "glass-panel flex h-full flex-col gap-2 overflow-hidden rounded-panel p-3 transition-[filter] duration-500 [--r-gap:12px]",
            !isFocused && !isExpanded && "brightness-[0.75]",
            "transition-[transform,opacity] motion-reduce:transition-none",
            isShown
              ? "translate-x-0 opacity-100 delay-75 duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
              : "-translate-x-6 opacity-0 duration-[200ms]",
          )}
        >
          <header className="@container/planner-header flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                isExpanded
                  ? goToWeekOf(addDays(visibleStart, -7))
                  : onDateChange(addDays(day, -step))
              }
              aria-label={isExpanded ? t`Previous week` : t`Previous day`}
              className={navButton}
            >
              <HiChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() =>
                isExpanded ? goToWeekOf(clock.today) : onDateChange(clock.today)
              }
              className={navButton}
            >
              {t`Today`}
            </button>
            <button
              type="button"
              onClick={() =>
                isExpanded
                  ? goToWeekOf(addDays(visibleStart, 7))
                  : onDateChange(addDays(day, step))
              }
              aria-label={isExpanded ? t`Next week` : t`Next day`}
              className={navButton}
            >
              <HiChevronRight className="h-4 w-4" />
            </button>
            <h2 className="ml-1 min-w-0 truncate text-sm font-semibold text-neutral-900 dark:text-dark-1000">
              {isExpanded ? (
                `${formatDayListName(weekStart)} – ${formatDayListName(weekEnd)}`
              ) : (
                <span
                  className={twMerge(
                    day === clock.today && "text-blue-700 dark:text-blue-300",
                  )}
                >
                  {formatDayListName(day)}
                </span>
              )}
            </h2>
            {isExpanded && focus && (
              <button
                type="button"
                onClick={() => onOpenCard(focus.publicId)}
                title={focus.title}
                className="ml-2 inline-flex max-w-[24rem] items-center gap-1.5 rounded-full bg-blue-500/10 px-2.5 py-1 text-[11px] text-blue-700 ring-1 ring-blue-500/30 dark:text-blue-300"
              >
                <HiOutlineBolt className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {t`Focus now`}: {focus.title}
                </span>
              </button>
            )}
            <div className="ml-auto flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                onClick={() => setFitRequest((count) => count + 1)}
                title={t`Fit the day`}
                aria-label={t`Fit the day`}
                className={iconButton}
              >
                <HiOutlineArrowsUpDown className="h-4 w-4" />
              </button>
              {/* Zoom as one quiet group: − 100% + */}
              <div
                role="group"
                aria-label={t`Zoom`}
                className="mr-1 flex h-7 items-center rounded-full bg-light-200 px-0.5 dark:bg-dark-200"
              >
                <button
                  type="button"
                  onClick={() => changeZoom(-1)}
                  disabled={zoom === 0}
                  aria-label={t`Zoom out`}
                  title={t`Zoom out (Ctrl + wheel)`}
                  className="flex h-6 w-6 items-center justify-center rounded-full text-light-900 hover:bg-light-300 hover:text-light-1000 disabled:opacity-40 dark:text-dark-900 dark:hover:bg-dark-300 dark:hover:text-dark-1000"
                >
                  <HiMinus className="h-3.5 w-3.5" />
                </button>
                <span className="hidden w-9 text-center font-mono text-caption text-light-900 tabular-nums @[23rem]/planner-header:inline dark:text-dark-900">
                  {Math.round((slotHeight / ZOOM_LEVELS[DEFAULT_ZOOM]) * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => changeZoom(1)}
                  disabled={zoom === ZOOM_LEVELS.length - 1}
                  aria-label={t`Zoom in`}
                  title={t`Zoom in (Ctrl + wheel)`}
                  className="flex h-6 w-6 items-center justify-center rounded-full text-light-900 hover:bg-light-300 hover:text-light-1000 disabled:opacity-40 dark:text-dark-900 dark:hover:bg-dark-300 dark:hover:text-dark-1000"
                >
                  <HiPlus className="h-3.5 w-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={onToggleExpand}
                aria-label={
                  isExpanded ? t`Exit full screen` : t`Full screen week`
                }
                title={isExpanded ? t`Exit full screen` : t`Full screen week`}
                aria-pressed={isExpanded}
                className={iconButton}
              >
                {isExpanded ? (
                  <HiOutlineArrowsPointingIn className="h-[18px] w-[18px]" />
                ) : (
                  <HiOutlineArrowsPointingOut className="h-[18px] w-[18px]" />
                )}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label={t`Close planner`}
                title={t`Close planner`}
                className={iconButton}
              >
                <HiXMark className="h-[18px] w-[18px]" />
              </button>
            </div>
          </header>

          {!isExpanded && <SunArc />}

          {!isExpanded && focus && (
            <button
              type="button"
              onClick={() => onOpenCard(focus.publicId)}
              title={focus.title}
              className="flex items-center gap-1.5 rounded-md bg-blue-500/10 px-2.5 py-1.5 text-left text-[11px] text-blue-700 ring-1 ring-blue-500/30 dark:text-blue-300"
            >
              <HiOutlineBolt className="h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0 flex-1 truncate">
                {t`Focus now`}: {focus.title}
              </span>
              <span className="shrink-0 tabular-nums">
                {minutesLabel(Math.max(clock.minutes - focus.startMinutes, 0))}
              </span>
            </button>
          )}

          {isExpanded ? (
            <div className="flex min-h-0 flex-1 gap-3">
              {tray}
              <AgendaGrid
                days={days}
                cardsByDay={scheduledByDay}
                capacityByDay={capacityByDay}
                today={clock.today}
                nowMinutes={clock.minutes}
                timeZone={timeZone}
                canEdit={canEdit}
                slotHeight={slotHeight}
                onZoom={changeZoom}
                fitRequest={fitRequest}
                onFit={fitZoom}
                onOpen={onOpenCard}
                onResize={actions.resize}
                onRetime={actions.retime}
                onReopen={actions.reopen}
                routinesByDay={routines.byDay}
                onCloseDay={onCloseDay}
                creator={creator}
                continuous
                fitMinutes={fitMinutes}
                scrollTarget={scrollTarget}
                onExtend={extendRange}
                onVisibleStartChange={setVisibleStart}
              />
            </div>
          ) : (
            <>
              {routineStrip}
              {toFitList}
              <AgendaGrid
                days={days}
                cardsByDay={scheduledByDay}
                capacityByDay={capacityByDay}
                today={clock.today}
                nowMinutes={clock.minutes}
                timeZone={timeZone}
                canEdit={canEdit}
                slotHeight={slotHeight}
                onZoom={changeZoom}
                fitRequest={fitRequest}
                onFit={fitZoom}
                onOpen={onOpenCard}
                onResize={actions.resize}
                onRetime={actions.retime}
                onReopen={actions.reopen}
                routinesByDay={routines.byDay}
                onCloseDay={onCloseDay}
                creator={creator}
              />
            </>
          )}
        </section>
      </div>
    </aside>
  );
}
