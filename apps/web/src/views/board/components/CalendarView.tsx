import type { DragEndEvent } from "@dnd-kit/core";
import type { ReactNode, WheelEvent as ReactWheelEvent } from "react";
import Link from "next/link";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { t } from "@lingui/core/macro";
import {
  addDays,
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
  subMonths,
} from "date-fns";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  HiCalendarDays,
  HiChevronLeft,
  HiChevronRight,
  HiOutlinePlusSmall,
} from "react-icons/hi2";

import { getZonedDateParts, getZonedTime } from "@kan/shared/utils";

import Button from "~/components/Button";
import LabelIcon from "~/components/LabelIcon";
import { useLocalisation } from "~/hooks/useLocalisation";
import { projectColour } from "~/utils/cardProject";
import { isPlaceholderPublicId } from "~/utils/helpers";
import { twMerge } from "~/utils/twMerge";
import { splitPlannerTitle } from "../planner/plannerUtils";
import { IslandActions } from "./IslandActions";

const MAX_CARDS_PER_DAY = 3;
const MODE_STORAGE_KEY = "kan_calendar-mode";

const TIMELINE_DAYS = 21;
/** Narrower than this, the month shows only the days, as square tiles. */
const COMPACT_WIDTH = 760;

type CalendarMode = "month" | "week" | "timeline";
const CALENDAR_MODES: CalendarMode[] = ["month", "week", "timeline"];

/** The `[Project]` title prefix, else the first label: what filters use. */
const projectOf = (card: CalendarCard) =>
  /^\[([^\]]+)\]/.exec(card.title)?.[1]?.trim() ?? card.labels[0]?.name ?? null;

interface CalendarCard {
  publicId: string;
  title: string;
  cardNumber: number | null;
  dueDate: string | null;
  /** A time on a day (an event): the card shows on that day, at that time. */
  startAt?: string | null;
  labels: { name: string; colourCode: string | null }[];
  /** "09:00" when the card has a time, filled in for the calendar. */
  time?: string | null;
}

interface DraggableCalendarCardProps {
  card: CalendarCard;
  href: string;
  ticketNumber: string | null;
  disabled: boolean;
  /** "full": the whole title on a tile, for the week columns. */
  variant?: "compact" | "full";
}

function DraggableCalendarCard({
  card,
  href,
  ticketNumber,
  disabled,
  variant = "compact",
}: DraggableCalendarCardProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: card.publicId,
      disabled,
    });

  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        opacity: isDragging ? 0 : 1,
      }}
      {...attributes}
      {...listeners}
    >
      <Link
        data-card-id={card.publicId}
        href={href}
        onClick={(e) => {
          e.stopPropagation();
          if (isPlaceholderPublicId(card.publicId)) {
            e.preventDefault();
          }
        }}
        className={twMerge(
          "group flex items-center gap-1.5 rounded-xs px-1 py-0.5 text-xs hover:bg-light-200 dark:hover:bg-dark-200",
          variant === "full" &&
            "items-start gap-2 rounded-block bg-light-100 px-2.5 py-2 hover:bg-light-200 dark:bg-dark-200 dark:hover:bg-dark-300",
          !disabled && isDragging ? "cursor-grabbing" : "cursor-pointer",
        )}
      >
        <span
          className={twMerge(
            "flex size-2 flex-none items-center",
            variant === "full" && "mt-1",
          )}
        >
          {card.labels[0] && (
            <LabelIcon colourCode={projectColour(card)} />
          )}
        </span>
        {card.time && (
          <span className="flex-none font-mono text-[11px] text-light-800 tabular-nums dark:text-dark-800">
            {card.time}
          </span>
        )}
        <span
          className={twMerge(
            "flex-auto text-light-1000 dark:text-dark-1000",
            variant === "full" ? "line-clamp-4 leading-snug" : "truncate",
          )}
          title={card.title}
        >
          {splitPlannerTitle(card.title).task || card.title}
        </span>
        {ticketNumber && variant === "compact" && (
          <span className="hidden flex-none text-light-800 xl:block dark:text-dark-800">
            {ticketNumber}
          </span>
        )}
      </Link>
    </li>
  );
}

interface DroppableDayCellProps {
  dayKey: string;
  children: ReactNode;
  className?: string;
}

function DroppableDayCell({
  dayKey,
  children,
  className,
}: DroppableDayCellProps) {
  const { setNodeRef, isOver } = useDroppable({ id: dayKey });

  return (
    <ol
      ref={setNodeRef}
      className={twMerge(
        "mt-1 min-h-0 flex-1 space-y-px rounded-xs",
        className,
        isOver && "bg-light-200 dark:bg-dark-200",
      )}
    >
      {children}
    </ol>
  );
}

interface CalendarViewProps {
  lists: { cards: CalendarCard[] }[];
  cardPrefix: string;
  weekStartsOn: 0 | 1 | 6;
  isTemplate: boolean;
  boardId: string;
  canEditCard: boolean;
  canCreateCard: boolean;
  cardReturnQuery: string;
  isLocked: boolean;
  upgradeUrl: string;
  onDateClick: (date: Date) => void;
  /** The board's time zone: an event's day and time are read in it. */
  timeZone: string;
  /** Opens "Novo evento" on a day, when given. */
  onNewEvent?: (date: Date) => void;
  /** Clicking a day opens the planner on it, when given. */
  onDaySelect?: (date: Date) => void;
  onCardDrop: (
    cardPublicId: string,
    dueDate: Date,
    onSettled: () => void,
  ) => void;
}

const CalendarView = ({
  lists,
  cardPrefix,
  weekStartsOn,
  isTemplate,
  boardId,
  canEditCard,
  canCreateCard,
  cardReturnQuery,
  isLocked,
  upgradeUrl,
  onDateClick,
  timeZone,
  onNewEvent,
  onDaySelect,
  onCardDrop,
}: CalendarViewProps) => {
  const { dateLocale } = useLocalisation();
  // Month, week or timeline, like Trello's calendar; the choice is remembered.
  const [mode, setMode] = useState<CalendarMode>("month");
  useEffect(() => {
    try {
      const stored = localStorage.getItem(MODE_STORAGE_KEY);
      if (stored && (CALENDAR_MODES as string[]).includes(stored))
        setMode(stored as CalendarMode);
    } catch {
      // No storage: month.
    }
  }, []);
  const changeMode = (next: CalendarMode) => {
    setMode(next);
    try {
      localStorage.setItem(MODE_STORAGE_KEY, next);
    } catch {
      // Not remembered, still applied.
    }
  };

  // The day the view is anchored on; the month view shows its month.
  const [anchor, setAnchor] = useState(() => new Date());
  const currentMonth = useMemo(() => startOfMonth(anchor), [anchor]);
  const [selectedDate, setSelectedDate] = useState(() => new Date());

  const cardHref = (cardPublicId: string) =>
    isTemplate
      ? `/templates/${boardId}/cards/${cardPublicId}${cardReturnQuery}`
      : `/cards/${cardPublicId}${cardReturnQuery}`;

  const ticketNumber = (card: CalendarCard) =>
    card.cardNumber != null ? `${cardPrefix}-${card.cardNumber}` : null;

  const [pendingMove, setPendingMove] = useState<{
    cardPublicId: string;
    dueDate: Date;
  } | null>(null);

  // Projects on the board, with a colour from one of their cards' labels.
  const projects = useMemo(() => {
    const found = new Map<string, string | null>();
    for (const list of lists)
      for (const card of list.cards) {
        const name = projectOf(card);
        if (name && !found.has(name))
          found.set(name, projectColour(card) ?? null);
      }
    return [...found.entries()]
      .map(([name, colour]) => ({ name, colour }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [lists]);
  const [hiddenProjects, setHiddenProjects] = useState<Set<string>>(
    () => new Set(),
  );
  const toggleProject = (name: string) =>
    setHiddenProjects((current) => {
      const next = new Set(current);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  const cardsByDay = useMemo(() => {
    const map = new Map<string, CalendarCard[]>();

    for (const list of lists) {
      for (const card of list.cards) {
        const project = projectOf(card);
        if (project && hiddenProjects.has(project)) continue;
        // An event sits on its day at its time; anything else on its due date.
        const startAt = card.startAt ? new Date(card.startAt) : null;
        const time = startAt ? getZonedTime(startAt, timeZone) : null;
        const key =
          pendingMove?.cardPublicId === card.publicId
            ? format(pendingMove.dueDate, "yyyy-MM-dd")
            : startAt
              ? getZonedDateParts(startAt, timeZone).date
              : card.dueDate
                ? format(new Date(card.dueDate), "yyyy-MM-dd")
                : null;
        if (!key) continue;
        const existing = map.get(key) ?? [];
        existing.push({ ...card, time });
        map.set(key, existing);
      }
    }

    // Events first, by time; the rest after them.
    for (const cards of map.values())
      cards.sort((a, b) =>
        a.time && b.time
          ? a.time.localeCompare(b.time)
          : a.time
            ? -1
            : b.time
              ? 1
              : 0,
      );

    return map;
  }, [lists, pendingMove, hiddenProjects, timeZone]);

  const days = useMemo(() => {
    const monthStart = startOfMonth(currentMonth);
    const calendarStart =
      mode === "month"
        ? startOfWeek(monthStart, { weekStartsOn })
        : startOfWeek(anchor, { weekStartsOn });
    const calendarEnd =
      mode === "month"
        ? endOfWeek(endOfMonth(currentMonth), { weekStartsOn })
        : mode === "week"
          ? endOfWeek(anchor, { weekStartsOn })
          : addDays(startOfWeek(anchor, { weekStartsOn }), TIMELINE_DAYS - 1);

    return eachDayOfInterval({ start: calendarStart, end: calendarEnd }).map(
      (date) => {
        const key = format(date, "yyyy-MM-dd");
        return {
          date,
          key,
          isCurrentMonth: mode !== "month" || isSameMonth(date, currentMonth),
          isToday: isToday(date),
          cards: cardsByDay.get(key) ?? [],
        };
      },
    );
  }, [currentMonth, cardsByDay, weekStartsOn, mode, anchor]);

  const dayHeaders = useMemo(() => {
    const weekStart = startOfWeek(new Date(), { weekStartsOn });
    return eachDayOfInterval({
      start: weekStart,
      end: new Date(weekStart.getTime() + 6 * 24 * 60 * 60 * 1000),
    }).map((date) => ({
      narrow: format(date, "EEEEE", { locale: dateLocale }),
      short: format(date, "EEE", { locale: dateLocale }),
    }));
  }, [weekStartsOn, dateLocale]);

  const selectedCards = useMemo(
    () => cardsByDay.get(format(selectedDate, "yyyy-MM-dd")) ?? [],
    [cardsByDay, selectedDate],
  );

  const goTo = (date: Date) => {
    setAnchor(date);
    const today = new Date();
    setSelectedDate(isSameMonth(date, today) ? today : startOfMonth(date));
  };
  const shift = (direction: -1 | 1) =>
    goTo(
      mode === "month"
        ? direction < 0
          ? subMonths(currentMonth, 1)
          : addMonths(currentMonth, 1)
        : addDays(anchor, direction * 7),
    );

  // Scrolling past the month's edge turns the page: down from the bottom to
  // the next month, up from the top to the one before. One turn per gesture.
  const wheelLock = useRef(0);
  const onMonthWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    if (mode !== "month" || Math.abs(event.deltaY) < Math.abs(event.deltaX))
      return;
    const element = event.currentTarget;
    const atTop = element.scrollTop <= 0;
    const atBottom =
      element.scrollTop + element.clientHeight >= element.scrollHeight - 1;
    const direction = event.deltaY > 0 ? 1 : -1;
    if ((direction > 0 && !atBottom) || (direction < 0 && !atTop)) return;
    const now = Date.now();
    if (now < wheelLock.current) return;
    wheelLock.current = now + 600;
    shift(direction);
    element.scrollTop = direction > 0 ? 0 : element.scrollHeight;
  };

  const firstDay = days[0]?.date ?? anchor;
  const lastDay = days[days.length - 1]?.date ?? anchor;
  const title =
    mode === "month"
      ? format(currentMonth, "MMMM yyyy", { locale: dateLocale })
      : `${format(firstDay, "d MMM", { locale: dateLocale })} – ${format(lastDay, "d MMM yyyy", { locale: dateLocale })}`;
  const modeLabels: Record<CalendarMode, string> = {
    month: t`Month`,
    week: t`Week`,
    timeline: t`Timeline`,
  };

  // Timeline: a row per project, its cards on their days, lanes when two
  // fall on the same day.
  const timelineRows = useMemo(() => {
    if (mode !== "timeline") return [];
    const rows = new Map<
      string,
      { cards: { card: CalendarCard; column: number; lane: number }[] }
    >();
    days.forEach((day, column) => {
      for (const card of day.cards) {
        const name = projectOf(card) ?? "—";
        const row = rows.get(name) ?? { cards: [] };
        const lane = row.cards.filter((item) => item.column === column).length;
        row.cards.push({ card, column, lane });
        rows.set(name, row);
      }
    });
    return [...rows.entries()]
      .map(([name, row]) => ({
        name,
        cards: row.cards,
        lanes: Math.max(...row.cards.map((item) => item.lane), 0) + 1,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [mode, days]);
  const canNewEvent = !!onNewEvent && canCreateCard && !isLocked;
  const dayPlus = (date: Date) =>
    onNewEvent &&
    canNewEvent && (
      <button
        type="button"
        aria-label={t`New event on ${format(date, "d MMMM", { locale: dateLocale })}`}
        title={t`New event`}
        onClick={(event) => {
          event.stopPropagation();
          onNewEvent(date);
        }}
        className="flex size-6 flex-none items-center justify-center rounded-full text-light-900 opacity-0 transition-opacity group-hover/day:opacity-100 hover:bg-light-300 hover:text-light-1000 focus-visible:opacity-100 dark:text-dark-900 dark:hover:bg-dark-300 dark:hover:text-dark-1000"
      >
        <HiOutlinePlusSmall className="h-4 w-4" aria-hidden="true" />
      </button>
    );
  const selectDay = (date: Date) =>
    onDaySelect ? onDaySelect(date) : canCreateCard && onDateClick(date);

  // The click on a day, for the keyboard too: the day's number is the button
  // (the cell itself holds links and buttons, so it can't be one).
  const dayNumber = (date: Date, time: ReactNode) => {
    if (!(onDaySelect ?? canCreateCard)) return time;
    const label = format(date, "d MMMM", { locale: dateLocale });
    return (
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          selectDay(date);
        }}
        aria-label={
          onDaySelect
            ? t`Open ${label} in the planner`
            : t`New card on ${label}`
        }
        className="-m-1 rounded-full p-1 focus-visible:outline-2 focus-visible:outline-blue-500"
      >
        {time}
      </button>
    );
  };

  const [activeId, setActiveId] = useState<string | null>(null);

  // Squeezed between the planner and the card panel, the month shows only
  // the days, as square tiles; a click opens the day in the planner.
  const rootRef = useRef<HTMLDivElement>(null);
  const [isCompact, setIsCompact] = useState(false);
  useEffect(() => {
    const element = rootRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setIsCompact(element.clientWidth < COMPACT_WIDTH),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (activeId == null) return;
    document.body.style.cursor = "grabbing";
    return () => {
      document.body.style.cursor = "";
    };
  }, [activeId]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  );

  const activeCard = useMemo(
    () =>
      activeId == null
        ? null
        : (days
            .flatMap((day) => day.cards)
            .find((card) => card.publicId === activeId) ?? null),
    [activeId, days],
  );

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    setActiveId(null);
    if (!over) return;

    const sourceDay = days.find((day) =>
      day.cards.some((card) => card.publicId === active.id),
    );
    if (!sourceDay || sourceDay.key === over.id) return;

    const targetDay = days.find((day) => day.key === over.id);
    if (!targetDay) return;

    const cardPublicId = String(active.id);
    setPendingMove({ cardPublicId, dueDate: targetDay.date });
    onCardDrop(cardPublicId, targetDay.date, () => setPendingMove(null));
  };

  const navButtonClasses =
    "flex h-8 w-8 items-center justify-center rounded-full text-light-900 hover:bg-light-200 hover:text-light-1000 dark:text-dark-900 dark:hover:bg-dark-200 dark:hover:text-dark-1000";

  return (
    // One solid panel over the sky, clear of the island at the bottom.
    <div
      ref={rootRef}
      className="follows-theme glass z-0 mx-3 mt-[calc(var(--titlebar-height,0px)+0.5rem)] mb-[51px] flex min-h-0 flex-1 flex-col overflow-hidden rounded-panel shadow-float md:mx-4"
    >
      <header className="flex items-center justify-between gap-2 border-b border-dark-1000/10 bg-dark-50/50 px-4 py-2">
        <h2 className="min-w-0 truncate text-sm font-semibold text-light-1000 capitalize dark:text-dark-1000">
          {title}
        </h2>
        <div className="flex items-center gap-0.5">
          {canNewEvent && (
            <button
              type="button"
              onClick={() => onNewEvent(selectedDate)}
              className="mr-2 flex h-8 items-center gap-1 rounded-full bg-light-1000 pr-3 pl-2 text-xs font-semibold text-light-50 transition-transform active:scale-95 motion-reduce:transition-none dark:bg-dark-1000 dark:text-dark-50"
            >
              <HiOutlinePlusSmall className="h-4 w-4" aria-hidden="true" />
              {t`Event`}
            </button>
          )}
          <button
            type="button"
            aria-label={t`Previous`}
            onClick={() => shift(-1)}
            className={navButtonClasses}
          >
            <HiChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => goTo(new Date())}
            className="h-8 rounded-full px-3 text-xs font-semibold text-light-1000 hover:bg-light-200 dark:text-dark-1000 dark:hover:bg-dark-200"
          >
            {t`Today`}
          </button>
          <button
            type="button"
            aria-label={t`Next`}
            onClick={() => shift(1)}
            className={navButtonClasses}
          >
            <HiChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </header>
      <IslandActions view="calendar">
        <div className="flex flex-col gap-2 p-1">
          <div
            role="tablist"
            aria-label={t`Calendar view`}
            className="flex items-center gap-0.5 rounded-full bg-dark-200 p-0.5"
          >
            {CALENDAR_MODES.map((option) => (
              <button
                key={option}
                type="button"
                role="tab"
                aria-selected={mode === option}
                onClick={() => changeMode(option)}
                className={twMerge(
                  "flex-1 rounded-full px-3 py-1.5 text-xs font-medium text-light-900 transition-colors hover:text-light-1000 dark:text-dark-900 dark:hover:text-dark-1000",
                  mode === option &&
                    "bg-light-50 text-light-1000 shadow-sm dark:bg-dark-400 dark:text-dark-1000",
                )}
              >
                {modeLabels[option]}
              </button>
            ))}
          </div>
          {projects.length > 1 && (
            <div
              role="group"
              aria-label={t`Filter by project`}
              className="flex w-full flex-wrap items-center gap-1"
            >
              <button
                type="button"
                onClick={() => setHiddenProjects(new Set())}
                aria-pressed={hiddenProjects.size === 0}
                className={twMerge(
                  "rounded-full px-2.5 py-1 text-[11px] font-medium text-light-900 ring-1 ring-light-300 hover:text-light-1000 dark:text-dark-900 dark:ring-dark-400 dark:hover:text-dark-1000",
                  hiddenProjects.size === 0 &&
                    "bg-light-200 text-light-1000 dark:bg-dark-300 dark:text-dark-1000",
                )}
              >
                {t`All`}
              </button>
              {projects.map((project) => {
                const isShown = !hiddenProjects.has(project.name);
                return (
                  <button
                    key={project.name}
                    type="button"
                    onClick={() => toggleProject(project.name)}
                    aria-pressed={isShown}
                    className={twMerge(
                      "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 ring-light-300 dark:ring-dark-400",
                      isShown
                        ? "text-light-1000 dark:text-dark-1000"
                        : "text-light-700 line-through dark:text-dark-700",
                    )}
                  >
                    <span
                      className="h-2 w-2 rounded-full bg-light-700 dark:bg-dark-700"
                      style={
                        project.colour && isShown
                          ? { backgroundColor: project.colour }
                          : undefined
                      }
                    />
                    {project.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </IslandActions>

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          aria-hidden={isLocked}
          className={twMerge(
            "flex min-h-0 flex-1 flex-col",
            isLocked && "pointer-events-none blur-[6px] select-none",
          )}
        >
          <div className="flex min-h-0 flex-1 flex-col">
            <div
              hidden={mode !== "month"}
              className="grid grid-cols-7 gap-2 px-3 pt-2 text-xs text-light-800 capitalize dark:text-dark-800"
            >
              {dayHeaders.map((day) => (
                <div key={day.short} className="px-1 py-1">
                  <span className="sm:hidden">{day.narrow}</span>
                  <span className="hidden sm:inline">{day.short}</span>
                </div>
              ))}
            </div>

            <DndContext
              sensors={sensors}
              onDragStart={({ active }) => setActiveId(String(active.id))}
              onDragEnd={handleDragEnd}
              onDragCancel={() => setActiveId(null)}
            >
              {mode === "week" && (
                <div className="min-h-0 flex-1 overflow-auto">
                  <div className="grid h-full min-w-[56rem] grid-cols-7 divide-x divide-light-300 dark:divide-dark-300">
                    {days.map((day) => (
                      <div
                        key={day.key}
                        onClick={() => selectDay(day.date)}
                        className={twMerge(
                          "group/day flex min-h-0 flex-col",
                          (onDaySelect ?? canCreateCard) && "cursor-pointer",
                          day.isToday && "bg-blue-500/[0.04]",
                        )}
                      >
                        <div className="flex items-center gap-1.5 border-b border-light-300 px-3 py-2 dark:border-dark-300">
                          <span className="text-xs text-light-800 capitalize dark:text-dark-800">
                            {format(day.date, "EEE", { locale: dateLocale })}
                          </span>
                          {dayNumber(
                            day.date,
                            <time
                              dateTime={day.key}
                              className={twMerge(
                                "flex size-6 items-center justify-center rounded-full text-sm font-semibold text-light-1000 dark:text-dark-1000",
                                day.isToday &&
                                  "bg-blue-600 text-[#fff] dark:text-[#fff]",
                              )}
                            >
                              {format(day.date, "d")}
                            </time>,
                          )}
                          <span className="ml-auto flex items-center gap-1">
                            {day.cards.length > 0 && (
                              <span className="font-mono text-[11px] text-light-800 tabular-nums dark:text-dark-800">
                                {day.cards.length}
                              </span>
                            )}
                            {dayPlus(day.date)}
                          </span>
                        </div>
                        <DroppableDayCell
                          dayKey={day.key}
                          className="mt-0 space-y-1.5 overflow-y-auto p-2"
                        >
                          {day.cards.map((card) => (
                            <DraggableCalendarCard
                              key={card.publicId}
                              variant="full"
                              card={card}
                              href={cardHref(card.publicId)}
                              ticketNumber={ticketNumber(card)}
                              disabled={
                                !canEditCard ||
                                isPlaceholderPublicId(card.publicId)
                              }
                            />
                          ))}
                        </DroppableDayCell>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {mode === "timeline" && (
                <div className="min-h-0 flex-1 overflow-auto">
                  <div
                    className="grid min-w-max"
                    style={{
                      gridTemplateColumns: `11rem repeat(${days.length}, minmax(3.25rem, 1fr))`,
                    }}
                  >
                    <div className="sticky top-0 left-0 z-20 border-b border-light-300 bg-light-50 px-3 py-2 text-[11px] text-light-800 dark:border-dark-300 dark:bg-dark-100 dark:text-dark-800">
                      {t`Project`}
                    </div>
                    {days.map((day) => (
                      <div
                        key={day.key}
                        className={twMerge(
                          "sticky top-0 z-10 flex flex-col items-center border-b border-l border-light-300 bg-light-50 py-1.5 dark:border-dark-300 dark:bg-dark-100",
                          day.isToday &&
                            "bg-orange-500/10 dark:bg-orange-500/10",
                        )}
                      >
                        <span className="text-caption text-light-800 capitalize dark:text-dark-800">
                          {format(day.date, "EEEEE", { locale: dateLocale })}
                        </span>
                        <span
                          className={twMerge(
                            "text-xs text-light-1000 tabular-nums dark:text-dark-1000",
                            day.isToday &&
                              "rounded-full bg-orange-500 px-1.5 font-semibold text-[#fff] dark:text-[#fff]",
                          )}
                        >
                          {format(day.date, "d")}
                        </span>
                      </div>
                    ))}
                    {timelineRows.length === 0 && (
                      <p
                        className="col-span-full px-3 py-6 text-sm text-light-900 dark:text-dark-900"
                        style={{ gridColumn: `1 / span ${days.length + 1}` }}
                      >
                        {t`No cards due in these three weeks.`}
                      </p>
                    )}
                    {timelineRows.map((row) => (
                      <div key={row.name} className="contents">
                        <div
                          className="sticky left-0 z-10 flex items-start border-b border-light-300 bg-light-50 px-3 py-2 text-xs font-medium text-light-1000 dark:border-dark-300 dark:bg-dark-100 dark:text-dark-1000"
                          style={{ gridRow: `span ${row.lanes}` }}
                        >
                          <span className="truncate">{row.name}</span>
                        </div>
                        {Array.from({ length: row.lanes }, (_, lane) =>
                          days.map((day, column) => {
                            const item = row.cards.find(
                              (entry) =>
                                entry.column === column && entry.lane === lane,
                            );
                            return (
                              <div
                                key={`${day.key}-${lane}`}
                                className={twMerge(
                                  "border-l border-light-300/60 px-0.5 py-0.5 dark:border-dark-300/60",
                                  lane === row.lanes - 1 &&
                                    "border-b border-b-light-300 dark:border-b-dark-300",
                                  day.isToday && "bg-orange-500/5",
                                )}
                                style={{ gridColumn: column + 2 }}
                              >
                                {item && (
                                  <Link
                                    href={cardHref(item.card.publicId)}
                                    title={item.card.title}
                                    className="block truncate rounded-xs px-1.5 py-1 text-caption font-medium text-[#fff] hover:brightness-110"
                                    style={{
                                      backgroundColor:
                                        projectColour(item.card) ??
                                        "#4b5563",
                                    }}
                                  >
                                    {item.card.title.replace(
                                      /^\[[^\]]+\]\s*/,
                                      "",
                                    )}
                                  </Link>
                                )}
                              </div>
                            );
                          }),
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div
                hidden={mode !== "month"}
                onWheel={onMonthWheel}
                className="hidden min-h-0 flex-1 overflow-y-auto px-3 pt-1 pb-3 lg:block"
              >
                <div
                  className={twMerge(
                    "grid min-h-full auto-rows-[minmax(6.5rem,1fr)] grid-cols-7 gap-2",
                    isCompact && "min-h-0 auto-rows-auto gap-1.5",
                  )}
                >
                  {days.map((day) => {
                    const overflowCount = day.cards.length - MAX_CARDS_PER_DAY;

                    return (
                      <div
                        key={day.key}
                        onClick={() => selectDay(day.date)}
                        className={twMerge(
                          "group/day flex min-h-0 flex-col overflow-hidden rounded-column px-2.5 py-2 transition-colors",
                          isCompact &&
                            "aspect-square items-center justify-center rounded-column p-0",
                          day.isCurrentMonth
                            ? "bg-dark-50/70"
                            : "bg-dark-50/35 opacity-60",
                          day.isToday &&
                            "bg-[#dceaff] opacity-100 ring-[#2f7de1] dark:bg-[#0b2f57] dark:ring-[#2f7de1]",
                          (onDaySelect ?? canCreateCard) && "cursor-pointer",
                        )}
                      >
                        <div className="flex items-start justify-between gap-1">
                          {dayNumber(
                            day.date,
                            <time
                              dateTime={day.key}
                              className={twMerge(
                                "flex-none text-lg leading-none font-light text-light-1000 tabular-nums dark:text-dark-1000",
                                day.isToday &&
                                  "font-semibold text-blue-700 dark:text-blue-300",
                              )}
                            >
                              {format(day.date, "d")}
                            </time>,
                          )}
                          {!isCompact && (
                            <span className="-mt-1 -mr-1.5">
                              {dayPlus(day.date)}
                            </span>
                          )}
                        </div>
                        <DroppableDayCell
                          dayKey={day.key}
                          className={isCompact ? "hidden" : undefined}
                        >
                          {day.cards.slice(0, MAX_CARDS_PER_DAY).map((card) => (
                            <DraggableCalendarCard
                              key={card.publicId}
                              card={card}
                              href={cardHref(card.publicId)}
                              ticketNumber={ticketNumber(card)}
                              disabled={
                                !canEditCard ||
                                isPlaceholderPublicId(card.publicId)
                              }
                            />
                          ))}
                          {overflowCount > 0 && (
                            <li
                              onClick={(e) => e.stopPropagation()}
                              className="px-1 text-xs text-light-800 dark:text-dark-800"
                            >
                              {t`+ ${overflowCount} more`}
                            </li>
                          )}
                        </DroppableDayCell>
                      </div>
                    );
                  })}
                </div>
              </div>
              <DragOverlay>
                {activeCard ? (
                  <div className="flex items-center gap-1.5 rounded-xs bg-light-50 px-1 py-0.5 text-xs shadow-md dark:bg-dark-50">
                    <span className="flex size-2 flex-none items-center">
                      {activeCard.labels[0] && (
                        <LabelIcon
                          colourCode={projectColour(activeCard)}
                        />
                      )}
                    </span>
                    <span className="flex-auto truncate text-light-1000 dark:text-dark-1000">
                      {activeCard.title}
                    </span>
                    {ticketNumber(activeCard) && (
                      <span className="flex-none text-light-800 dark:text-dark-800">
                        {ticketNumber(activeCard)}
                      </span>
                    )}
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>

            <div
              hidden={mode !== "month"}
              className="min-h-0 flex-1 overflow-y-auto bg-light-300 lg:hidden dark:bg-dark-300"
            >
              <div className="isolate grid min-h-full auto-rows-[minmax(3.5rem,1fr)] grid-cols-7 gap-px">
                {days.map((day) => {
                  const isSelected = isSameDay(day.date, selectedDate);

                  return (
                    <button
                      key={day.key}
                      type="button"
                      onClick={() => setSelectedDate(day.date)}
                      className={twMerge(
                        "flex min-h-14 flex-col items-center justify-start gap-1 px-1 py-1.5 focus:z-10",
                        day.isCurrentMonth
                          ? "bg-light-50 dark:bg-dark-50"
                          : "bg-light-100 dark:bg-dark-100",
                      )}
                    >
                      <time
                        dateTime={day.key}
                        className={twMerge(
                          "flex size-6 flex-none items-center justify-center rounded-full text-xs",
                          day.isCurrentMonth
                            ? "text-light-950 dark:text-dark-950"
                            : "text-light-800 dark:text-dark-700",
                          day.isToday &&
                            "font-semibold text-light-1000 dark:text-dark-1000",
                          isSelected &&
                            "bg-light-1000 font-semibold text-light-50 dark:bg-dark-1000 dark:text-dark-50",
                        )}
                      >
                        {format(day.date, "d")}
                      </time>
                      <span className="sr-only">
                        {t`${day.cards.length} cards due`}
                      </span>
                      <span className="flex flex-wrap justify-center gap-0.5">
                        {day.cards.map((card) => (
                          <span
                            key={card.publicId}
                            className="size-1.5 rounded-full bg-light-800 dark:bg-dark-700"
                          />
                        ))}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              hidden={mode !== "month"}
              className="border-t border-light-300 px-4 py-3 lg:hidden dark:border-dark-300"
            >
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-xs font-semibold text-light-900 dark:text-dark-900">
                  {format(selectedDate, "EEEE d MMMM", { locale: dateLocale })}
                </h3>
                {canCreateCard && (
                  <button
                    type="button"
                    onClick={() =>
                      onNewEvent
                        ? onNewEvent(selectedDate)
                        : onDateClick(selectedDate)
                    }
                    className="flex items-center gap-1 rounded-xs px-2 py-1 text-xs font-semibold text-light-900 hover:bg-light-200 dark:text-dark-900 dark:hover:bg-dark-200"
                  >
                    <HiOutlinePlusSmall
                      className="h-4 w-4"
                      aria-hidden="true"
                    />
                    {onNewEvent ? t`New event` : t`Add card`}
                  </button>
                )}
              </div>
              {selectedCards.length === 0 ? (
                <p className="text-sm text-light-900 dark:text-dark-900">
                  {t`No cards due`}
                </p>
              ) : (
                <ol className="divide-y divide-light-200 overflow-hidden rounded-md border border-light-200 bg-light-50 dark:divide-dark-200 dark:border-dark-200 dark:bg-dark-50">
                  {selectedCards.map((card) => (
                    <li key={card.publicId}>
                      <Link
                        data-card-id={card.publicId}
                        href={cardHref(card.publicId)}
                        onClick={(e) => {
                          if (isPlaceholderPublicId(card.publicId)) {
                            e.preventDefault();
                          }
                        }}
                        className="flex items-center gap-2 p-3 hover:bg-light-100 dark:hover:bg-dark-100"
                      >
                        <span className="flex size-2 flex-none items-center">
                          {card.labels[0] && (
                            <LabelIcon colourCode={projectColour(card)} />
                          )}
                        </span>
                        <span className="flex-auto truncate text-sm text-light-1000 dark:text-dark-1000">
                          {card.title}
                        </span>
                        {ticketNumber(card) && (
                          <span className="flex-none text-xs text-light-800 dark:text-dark-800">
                            {ticketNumber(card)}
                          </span>
                        )}
                      </Link>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        </div>

        {isLocked && (
          <div className="absolute inset-0 flex items-center justify-center bg-light-50/25 p-6 dark:bg-dark-50/25">
            <div className="w-full max-w-88 rounded-xl border border-light-600 bg-light-50 p-7 text-center shadow-lg dark:border-dark-600 dark:bg-dark-50">
              <div className="mx-auto mb-4 flex h-10 w-10 items-center justify-center rounded-xl border border-light-300 bg-light-200 text-light-1000 dark:border-dark-600 dark:bg-dark-200 dark:text-dark-1000">
                <HiCalendarDays className="h-4 w-4" />
              </div>
              <h3 className="mb-2 text-base font-bold text-light-1000 dark:text-dark-1000">
                {t`Never lose track of what's due`}
              </h3>
              <p className="mb-5 text-sm leading-relaxed text-light-900 dark:text-dark-900">
                {t`See all your cards across the month, then drag and drop to reschedule. Available on paid plans.`}
              </p>
              <Button href={upgradeUrl} fullWidth>
                {t`Upgrade`}
              </Button>
              <p className="mt-3 text-xs text-light-800 dark:text-dark-800">
                {t`14-day free trial · cancel anytime`}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default CalendarView;
