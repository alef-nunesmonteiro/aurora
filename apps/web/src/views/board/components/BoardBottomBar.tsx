import type { ReactNode } from "react";
import { t } from "@lingui/core/macro";
import { useEffect, useRef, useState } from "react";
import {
  HiCalendarDays,
  HiChevronUp,
  HiFire,
  HiOutlineArrowsPointingIn,
  HiOutlineArrowsPointingOut,
  HiOutlineChartBar,
  HiOutlineClock,
  HiOutlineRectangleStack,
  HiOutlineViewColumns,
  HiXMark,
} from "react-icons/hi2";

import type { BoardView } from "./ViewToggle";
import type { CelebrateDetail } from "~/utils/celebrate";
import { DrawnCheck } from "~/components/DrawnCheck";
import { emitHaptic, HapticFlash } from "~/components/HapticFlash";
import {
  areTipsOff,
  isTourSeen,
  TIPS_OFF_EVENT,
} from "~/components/tour/tour-store";
import {
  CELEBRATE_EVENT,
  ISLAND_NOTE,
  playPeek,
  playTap,
} from "~/utils/celebrate";
import { twMerge } from "~/utils/twMerge";

const itemClass =
  "inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium text-light-900 transition-colors hover:bg-light-200 hover:text-light-1000 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent dark:text-dark-900 dark:hover:bg-dark-200 dark:hover:text-dark-1000";

const activeClass =
  "bg-light-200 text-light-1000 dark:bg-dark-200 dark:text-dark-1000";

/** How long a press must last to open a view's actions. */
const LONG_PRESS_MS = 450;

// Once a hold or a double click lands (or the hint is dismissed), the hint
// about them stops showing.
const GESTURES_KEY = "aurora.islandGesturesLearned";
const GESTURES_EVENT = "aurora:island-gestures-learned";
const markGesturesLearned = () => {
  try {
    if (localStorage.getItem(GESTURES_KEY)) return;
    localStorage.setItem(GESTURES_KEY, "1");
  } catch {
    // Storage off: the hint just goes away for this visit.
  }
  window.dispatchEvent(new Event(GESTURES_EVENT));
};

/**
 * A pill over the island, the first times: the views open their actions when
 * held and fill the page on a double click.
 */
function GestureHint({ hidden }: { hidden: boolean }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let learned: boolean;
    try {
      learned = !!localStorage.getItem(GESTURES_KEY);
    } catch {
      learned = false;
    }
    if (learned || areTipsOff()) return;
    // After the board tour, never next to it: one tip at a time.
    let timer: ReturnType<typeof setTimeout>;
    const tryShow = () => {
      if (!isTourSeen() || document.getElementById("board-tour"))
        timer = setTimeout(tryShow, 1200);
      else setShow(true);
    };
    timer = setTimeout(tryShow, 1200);
    const onLearned = () => setShow(false);
    window.addEventListener(GESTURES_EVENT, onLearned);
    window.addEventListener(TIPS_OFF_EVENT, onLearned);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(GESTURES_EVENT, onLearned);
      window.removeEventListener(TIPS_OFF_EVENT, onLearned);
    };
  }, []);
  if (!show || hidden) return null;
  return (
    <div
      role="note"
      className="follows-theme island-surface pointer-events-auto absolute bottom-full left-1/2 mb-3 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 animate-[card-modal-in_250ms_ease-out] items-center gap-3 rounded-full py-1.5 pr-1.5 pl-4 text-xs text-dark-900 shadow-float motion-reduce:animate-none"
    >
      <span className="inline-flex items-center gap-1.5">
        <HiChevronUp className="h-3 w-3 text-dark-1000" aria-hidden="true" />
        {t`Hold a view for its actions`}
      </span>
      <span aria-hidden="true" className="h-3 w-px bg-dark-400" />
      <span className="max-sm:hidden">{t`Double click to fill the page`}</span>
      <button
        type="button"
        onClick={markGesturesLearned}
        className="h-7 shrink-0 rounded-full bg-white/15 px-3 font-semibold text-dark-1000 transition-[background-color,transform] duration-150 ease-out hover:bg-white/25 active:scale-[0.97] motion-reduce:transition-none"
      >
        {t`Got it`}
      </button>
    </div>
  );
}

/**
 * One view in the island. A click opens it; a double click maximizes it;
 * holding it (or a right click, or the menu key) opens its actions.
 */
function BarItem({
  label,
  tour,
  icon,
  isActive = false,
  isOpenInBackground = false,
  hasActionsOpen = false,
  badge,
  onClick,
  onDoubleClick,
  onLongPress,
  waitForDoubleClick = false,
  note,
}: {
  label: string;
  /** Marks it for the board tour. */
  tour?: string;
  icon: ReactNode;
  isActive?: boolean;
  /** Open but without focus: a dot under it instead of the pressed fill. */
  isOpenInBackground?: boolean;
  /** Its action box is open above the island. */
  hasActionsOpen?: boolean;
  /** A small count on the button (active filters). */
  badge?: number;
  onClick?: () => void;
  onDoubleClick?: () => void;
  onLongPress?: () => void;
  /**
   * A click that toggles (open/close) waits a moment for a second click, so
   * a double click doesn't toggle twice first.
   */
  waitForDoubleClick?: boolean;
  /** The note its click plays. */
  note?: number;
}) {
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Half way into a hold, a faint tick says the press is landing.
  const peekTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // A press that opened the actions doesn't also count as a click.
  const didLongPress = useRef(false);
  // Held: the button sinks. Fired: it springs back and ripples (a new key
  // each time replays the animation).
  const [isPressing, setIsPressing] = useState(false);
  const [burst, setBurst] = useState(0);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const cancelPress = () => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    if (peekTimer.current) clearTimeout(peekTimer.current);
    pressTimer.current = null;
    peekTimer.current = null;
    setIsPressing(false);
  };
  // The press lands: a tap you can hear, a pop you can see, light on the page.
  const fireLongPress = () => {
    pressTimer.current = null;
    setIsPressing(false);
    setBurst((count) => count + 1);
    playTap(note);
    markGesturesLearned();
    const rect = buttonRef.current?.getBoundingClientRect();
    if (rect)
      emitHaptic(rect.left + rect.width / 2, rect.top + rect.height / 2);
    onLongPress?.();
  };
  const clickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelClick = () => {
    if (clickTimer.current) clearTimeout(clickTimer.current);
    clickTimer.current = null;
  };
  useEffect(
    () => () => {
      cancelPress();
      cancelClick();
    },
    [],
  );

  const hints = [
    onDoubleClick && t`Double click to maximize`,
    onLongPress && t`Hold for actions`,
  ].filter(Boolean);

  return (
    <button
      ref={buttonRef}
      type="button"
      data-tour={tour}
      onPointerDown={(event) => {
        if (!onLongPress || event.button !== 0) return;
        didLongPress.current = false;
        cancelPress();
        setIsPressing(true);
        peekTimer.current = setTimeout(() => {
          peekTimer.current = null;
          playPeek(note);
        }, LONG_PRESS_MS / 2);
        pressTimer.current = setTimeout(() => {
          didLongPress.current = true;
          fireLongPress();
        }, LONG_PRESS_MS);
      }}
      onPointerUp={cancelPress}
      onPointerLeave={cancelPress}
      onPointerCancel={cancelPress}
      onClick={() => {
        if (didLongPress.current) {
          didLongPress.current = false;
          return;
        }
        // Heard at once, even when the click itself waits a moment.
        if (note) playTap(note);
        if (!waitForDoubleClick) {
          onClick?.();
          return;
        }
        // The second click of a double click: leave it to onDoubleClick.
        if (clickTimer.current) return;
        clickTimer.current = setTimeout(() => {
          clickTimer.current = null;
          onClick?.();
        }, 230);
      }}
      onDoubleClick={() => {
        cancelClick();
        if (onDoubleClick) markGesturesLearned();
        onDoubleClick?.();
      }}
      onContextMenu={(event) => {
        if (!onLongPress) return;
        event.preventDefault();
        cancelPress();
        fireLongPress();
      }}
      title={hints.length ? `${label} · ${hints.join(" · ")}` : label}
      aria-pressed={isActive || isOpenInBackground}
      aria-haspopup={onLongPress ? "dialog" : undefined}
      aria-expanded={onLongPress ? hasActionsOpen : undefined}
      className={twMerge(
        itemClass,
        "group relative touch-none select-none",
        isActive && activeClass,
        isOpenInBackground && "text-dark-1000",
        hasActionsOpen && "bg-dark-300 text-dark-1000",
        // Held: it sinks slowly, as if pressed into the glass, and lights up.
        "transition-[scale,background-color,color] duration-150 ease-out motion-reduce:transition-none",
        isPressing &&
          "scale-[0.94] bg-dark-300 text-dark-1000 duration-[450ms] motion-reduce:scale-100",
      )}
    >
      {burst > 0 && (
        <span
          key={`ripple-${burst}`}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 animate-[island-ripple_500ms_ease-out_forwards] rounded-full border border-white/60 motion-reduce:hidden"
        />
      )}
      <span
        key={`face-${burst}`}
        className={twMerge(
          "inline-flex items-center gap-1.5",
          burst > 0 &&
            "animate-[island-pop_200ms_ease-out] motion-reduce:animate-none",
        )}
      >
        {icon}
        <span className="max-sm:sr-only">{label}</span>
      </span>
      {onLongPress && (
        // A hint that the button holds more: a chevron over it on hover,
        // bright while it is held.
        <HiChevronUp
          aria-hidden="true"
          className={twMerge(
            "pointer-events-none absolute -top-1 left-1/2 h-2.5 w-2.5 -translate-x-1/2 text-dark-1000 opacity-0 transition-opacity duration-150 ease-out group-hover:opacity-50 motion-reduce:transition-none",
            (isPressing || hasActionsOpen) &&
              "opacity-100 group-hover:opacity-100",
          )}
        />
      )}
      {isOpenInBackground && (
        <span
          aria-hidden="true"
          className="absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-blue-400"
        />
      )}
      {!!badge && (
        <span
          title={t`${badge} filters on`}
          className="absolute -top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-500 px-1 text-caption leading-none font-bold text-[#fff]"
        >
          {badge}
        </span>
      )}
    </button>
  );
}

/**
 * The box a held view opens above the island: its name and a body the view
 * fills with its own controls. Esc or a click outside closes it.
 */
function ActionsBox({
  title,
  onClose,
  bodyRef,
}: {
  title: string;
  onClose: () => void;
  bodyRef: (element: HTMLDivElement | null) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target || boxRef.current?.contains(target)) return;
      // Menus opened from the box live in their own layer: still inside.
      if (
        target.closest(
          "[data-radix-popper-content-wrapper], [role='menu'], [role='listbox'], [role='dialog']",
        )
      )
        return;
      // The island itself handles its own buttons.
      if (target.closest("[data-board-island]")) return;
      onClose();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [onClose]);

  return (
    <div
      ref={boxRef}
      role="dialog"
      aria-label={title}
      className="follows-theme island-surface pointer-events-auto absolute bottom-full left-1/2 mb-3 w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 animate-[card-modal-in_250ms_ease-out] rounded-panel p-2 text-dark-1000 shadow-float motion-reduce:animate-none"
    >
      <div className="flex items-center justify-between px-2 pt-1 pb-1.5">
        <p className="text-[11px] font-semibold tracking-[0.06em] text-dark-800 uppercase">
          {title}
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label={t`Close`}
          className="flex h-6 w-6 items-center justify-center rounded-full text-dark-800 hover:bg-dark-200 hover:text-dark-1000"
        >
          <HiXMark className="h-4 w-4" />
        </button>
      </div>
      <div ref={bodyRef} className="max-h-[60vh] overflow-y-auto" />
    </div>
  );
}

/** The week's completion as a small ring and a percentage. */
function WeekRing({
  done,
  total,
  onOpen,
}: {
  done: number;
  total: number;
  /** Opens the week report. */
  onOpen?: () => void;
}) {
  const ratio = total > 0 ? done / total : 0;
  const percent = Math.round(ratio * 100);
  const circumference = 2 * Math.PI * 7;
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={!onOpen}
      title={t`${done} of ${total} done this week. Open the week report`}
      aria-label={t`${done} of ${total} done this week. Open the week report`}
      className="inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-dark-1000 transition-colors enabled:hover:bg-dark-200 disabled:cursor-default"
    >
      <svg
        viewBox="0 0 18 18"
        className="h-4 w-4 -rotate-90"
        aria-hidden="true"
      >
        <circle
          cx="9"
          cy="9"
          r="7"
          fill="none"
          strokeWidth="2.5"
          className="stroke-dark-400"
        />
        <circle
          cx="9"
          cy="9"
          r="7"
          fill="none"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - ratio)}
          className="stroke-green-500"
        />
      </svg>
      <span className="font-mono text-green-400 tabular-nums">{percent}%</span>
      <span className="text-dark-900 max-md:sr-only">{t`of the week`}</span>
    </button>
  );
}

/**
 * Floating bar over everything: toggles the planner panel, switches between
 * the board and calendar views, and between boards.
 */
export function BoardBottomBar({
  boardPublicId: _boardPublicId,
  view,
  onChangeView,
  isPlannerOpen,
  isPlannerFocused = true,
  onTogglePlanner,
  weekProgress = null,
  isWorkspaceOpen = false,
  onToggleWorkspace,
  onOpenToday,
  onOpenWeekReport,
  boardName,
  filterCount = 0,
  onFocusView,
  onFocusPlanner,
  onOpenPlanner,
  actionsView = null,
  onActionsViewChange,
  actionsBodyRef,
  todaySlot,
  streakSlot,
  onRush,
}: {
  boardPublicId: string;
  /** null while the full-screen planner hides both views. */
  view: BoardView | null;
  onChangeView: (view: BoardView) => void;
  isPlannerOpen: boolean;
  /** The planner is open but the board has focus: shown pressed, quieter. */
  isPlannerFocused?: boolean;
  onTogglePlanner: () => void;
  /** The workspace modal (boards, templates, members, settings) is open. */
  isWorkspaceOpen?: boolean;
  /** Opens or closes the workspace modal over the board. */
  onToggleWorkspace?: () => void;
  /** Opens Today, from the week's progress. */
  onOpenToday?: () => void;
  /** The week ring opens the week report. */
  onOpenWeekReport?: () => void;
  /** This week's cards and how many are done. */
  weekProgress?: { done: number; total: number } | null;
  /** The board's name, on the button that opens the workspace. */
  boardName?: string;
  /** Filters on: a count on the Board button. */
  filterCount?: number;
  /** A double click: this view fills the page, everything else closes. */
  onFocusView?: (view: BoardView) => void;
  /** A double click on Planner: its full-screen week, the card closed. */
  onFocusPlanner?: () => void;
  /** Holding Planner: opens it (it has no actions of its own). */
  onOpenPlanner?: () => void;
  /** The view whose actions box is open. */
  actionsView?: BoardView | null;
  onActionsViewChange?: (view: BoardView | null) => void;
  /** Where the views put their actions. */
  actionsBodyRef?: (element: HTMLDivElement | null) => void;
  /** The Today island, when it merges into this one on narrow windows. */
  todaySlot?: ReactNode;
  /** The routine streak: a flame to tick off today's routine. */
  streakSlot?: ReactNode;
  /** Rush mode: up to three of today's cards against the clock. */
  onRush?: () => void;
}) {
  // Something got done: like the Dynamic Island, the island opens into a
  // live activity (a check drawing itself and what was done), glows green,
  // then closes back into its buttons.
  const [activity, setActivity] = useState<{
    id: number;
    title?: string;
    note?: string;
    isLeaving: boolean;
  } | null>(null);
  const activityTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const dismissActivity = () => {
    activityTimers.current.forEach(clearTimeout);
    setActivity((current) =>
      current ? { ...current, isLeaving: true } : current,
    );
    activityTimers.current = [setTimeout(() => setActivity(null), 260)];
  };
  useEffect(() => {
    let next = 0;
    const onCelebrate = (event: Event) => {
      const detail = (event as CustomEvent<CelebrateDetail | undefined>).detail;
      activityTimers.current.forEach(clearTimeout);
      next += 1;
      setActivity({
        id: next,
        title: detail?.title,
        note: detail?.note,
        isLeaving: false,
      });
      activityTimers.current = [
        setTimeout(
          () =>
            setActivity((current) =>
              current ? { ...current, isLeaving: true } : current,
            ),
          2600,
        ),
        setTimeout(() => setActivity(null), 2860),
      ];
    };
    window.addEventListener(CELEBRATE_EVENT, onCelebrate);
    return () => {
      window.removeEventListener(CELEBRATE_EVENT, onCelebrate);
      activityTimers.current.forEach(clearTimeout);
    };
  }, []);
  const isCelebrating = !!activity && !activity.isLeaving;

  // The whole app in full screen, from the island.
  const [isFullscreen, setIsFullscreen] = useState(false);
  useEffect(() => {
    const sync = () => setIsFullscreen(!!document.fullscreenElement);
    sync();
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else
      void document.documentElement.requestFullscreen().catch(() => undefined);
  };

  // Holding a view opens its actions over the view itself.
  const openActions = (next: BoardView) => {
    onChangeView(next);
    onActionsViewChange?.(next);
  };
  // With the box open, a press anywhere else on the island only closes it:
  // it never opens another view's box or switches the view.
  const swallowClick = useRef(false);
  const actionsTitle: Record<BoardView, string> = {
    board: boardName ?? t`Board`,
    dashboard: t`Dashboard`,
    routines: t`Routine`,
    calendar: t`Calendar`,
  };

  return (
    // A notch grown out of the bottom edge: pure black, rounded only at the
    // top, with inverted corners where it meets the edge. `dark` keeps its
    // contents light in both themes.
    <nav
      data-board-island
      aria-label={t`Board views`}
      onPointerDownCapture={(event) => {
        if (!actionsView) return;
        if ((event.target as HTMLElement).closest("[role='dialog']")) return;
        event.stopPropagation();
        swallowClick.current = true;
        onActionsViewChange?.(null);
      }}
      onClickCapture={(event) => {
        if (!swallowClick.current) return;
        swallowClick.current = false;
        event.stopPropagation();
        event.preventDefault();
      }}
      className={twMerge(
        "follows-theme island-surface pointer-events-auto relative flex items-center gap-0.5 rounded-t-panel px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] shadow-[0_-8px_32px_-12px_rgba(0,0,0,0.6)] transition-[box-shadow,transform] duration-500 ease-out motion-reduce:transition-none",
        isCelebrating &&
          "-translate-y-0.5 shadow-[0_-10px_40px_-6px_rgba(48,209,88,0.55)]",
      )}
    >
      <HapticFlash />
      {activity && (
        <button
          key={activity.id}
          type="button"
          role="status"
          aria-live="polite"
          onClick={dismissActivity}
          className={twMerge(
            "island-surface absolute inset-0 z-20 flex items-center gap-3 rounded-t-panel px-4 text-left motion-reduce:animate-none",
            activity.isLeaving
              ? "animate-[island-close_260ms_cubic-bezier(0.4,0,1,1)_forwards]"
              : "animate-[island-open_250ms_ease-out_both]",
          )}
        >
          <DrawnCheck className="h-5 w-5" />
          <span className="min-w-0 flex-1 animate-[island-content-in_300ms_ease-out_120ms_both] motion-reduce:animate-none">
            <span className="block truncate text-[13px] leading-tight font-semibold text-dark-1000">
              {activity.title ?? t`Done`}
            </span>
            {activity.note && (
              <span className="block truncate text-[11px] leading-tight text-dark-800">
                {activity.note}
              </span>
            )}
          </span>
        </button>
      )}
      <GestureHint hidden={!!actionsView || !!activity} />
      {actionsView && actionsBodyRef && (
        <ActionsBox
          title={actionsTitle[actionsView]}
          onClose={() => onActionsViewChange?.(null)}
          bodyRef={actionsBodyRef}
        />
      )}
      <span
        aria-hidden="true"
        className="absolute bottom-0 -left-4 h-4 w-4 bg-[radial-gradient(circle_at_0_0,transparent_16px,var(--island-bg)_16.5px)]"
      />
      <span
        aria-hidden="true"
        className="absolute -right-4 bottom-0 h-4 w-4 bg-[radial-gradient(circle_at_100%_0,transparent_16px,var(--island-bg)_16.5px)]"
      />
      {/* Where I am: the board, which opens the workspace (all boards,
          templates, members and settings) as a modal over it. */}
      <button
        type="button"
        onClick={onToggleWorkspace}
        aria-haspopup="dialog"
        aria-expanded={isWorkspaceOpen}
        title={t`Workspace`}
        className={twMerge(itemClass, "w-auto", isWorkspaceOpen && activeClass)}
      >
        <HiOutlineRectangleStack className="h-4 w-4" />
        <span className="max-w-[10rem] truncate max-sm:sr-only">
          {boardName ?? t`Workspace`}
        </span>
        <HiChevronUp className="h-3 w-3 opacity-60 max-sm:hidden" />
      </button>
      <span
        aria-hidden="true"
        className="mx-0.5 h-5 w-px bg-light-300 dark:bg-dark-300"
      />
      {/* What opens beside it, first: the one used most. */}
      <BarItem
        label={t`Planner`}
        tour="planner"
        icon={<HiOutlineClock className="h-4 w-4" />}
        isActive={isPlannerOpen && isPlannerFocused}
        isOpenInBackground={isPlannerOpen && !isPlannerFocused}
        note={ISLAND_NOTE}
        onClick={onTogglePlanner}
        onDoubleClick={onFocusPlanner}
        onLongPress={onOpenPlanner}
        waitForDoubleClick
      />
      <span
        aria-hidden="true"
        className="mx-0.5 h-5 w-px bg-light-300 dark:bg-dark-300"
      />
      {/* How I see it. */}
      <BarItem
        label={t`Board`}
        icon={<HiOutlineViewColumns className="h-4 w-4" />}
        isActive={view === "board" && !(isPlannerOpen && isPlannerFocused)}
        hasActionsOpen={actionsView === "board"}
        badge={filterCount}
        note={ISLAND_NOTE}
        onClick={() => onChangeView("board")}
        onDoubleClick={() => onFocusView?.("board")}
        onLongPress={() => openActions("board")}
      />
      <BarItem
        label={t`Dashboard`}
        icon={<HiOutlineChartBar className="h-4 w-4" />}
        isActive={view === "dashboard" && !(isPlannerOpen && isPlannerFocused)}
        hasActionsOpen={actionsView === "dashboard"}
        note={ISLAND_NOTE}
        onClick={() => onChangeView("dashboard")}
        onDoubleClick={() => onFocusView?.("dashboard")}
        onLongPress={() => openActions("dashboard")}
      />
      <BarItem
        label={t`Calendar`}
        icon={<HiCalendarDays className="h-4 w-4" />}
        isActive={view === "calendar" && !(isPlannerOpen && isPlannerFocused)}
        hasActionsOpen={actionsView === "calendar"}
        note={ISLAND_NOTE}
        onClick={() => onChangeView("calendar")}
        onDoubleClick={() => onFocusView?.("calendar")}
        onLongPress={() => openActions("calendar")}
      />
      <span
        aria-hidden="true"
        className="mx-0.5 h-5 w-px bg-light-300 dark:bg-dark-300"
      />
      {/* How I'm doing, and the window. */}
      {weekProgress && (
        <>
          <WeekRing
            done={weekProgress.done}
            total={weekProgress.total}
            onOpen={onOpenWeekReport ?? onOpenToday}
          />
          <span
            aria-hidden="true"
            className="mx-0.5 h-5 w-px bg-light-300 dark:bg-dark-300"
          />
        </>
      )}
      {onRush && (
        <button
          type="button"
          onClick={onRush}
          title={t`Rush: up to 3 cards, one at a time, against the clock`}
          className="mx-0.5 inline-flex h-8 items-center gap-1 rounded-full bg-[#ff453a] px-3 text-xs font-bold text-white shadow-[0_0_14px_rgba(255,69,58,0.45)] transition-transform hover:brightness-110 active:scale-95 motion-reduce:transition-none"
        >
          <HiFire className="h-3.5 w-3.5" />
          <span className="max-sm:sr-only">{t`Rush`}</span>
        </button>
      )}
      {streakSlot && (
        <>
          {streakSlot}
          <span
            aria-hidden="true"
            className="mx-0.5 h-5 w-px bg-light-300 dark:bg-dark-300"
          />
        </>
      )}
      {todaySlot && (
        <>
          {todaySlot}
          <span
            aria-hidden="true"
            className="mx-0.5 h-5 w-px bg-light-300 dark:bg-dark-300"
          />
        </>
      )}
      <button
        type="button"
        onClick={toggleFullscreen}
        title={isFullscreen ? t`Exit full screen` : t`Full screen`}
        aria-label={isFullscreen ? t`Exit full screen` : t`Full screen`}
        aria-pressed={isFullscreen}
        className={twMerge(itemClass, "px-2.5")}
      >
        {isFullscreen ? (
          <HiOutlineArrowsPointingIn className="h-4 w-4" />
        ) : (
          <HiOutlineArrowsPointingOut className="h-4 w-4" />
        )}
      </button>
    </nav>
  );
}
