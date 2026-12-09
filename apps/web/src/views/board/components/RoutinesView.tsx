import type { DragEndEvent } from "@dnd-kit/core";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { t } from "@lingui/core/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  HiBars2,
  HiCheck,
  HiChevronLeft,
  HiChevronRight,
  HiOutlineArrowPathRoundedSquare,
  HiOutlinePencil,
  HiOutlineTrash,
  HiPlus,
} from "react-icons/hi2";

import type { RoutineDtoOutput, RoutineListDtoOutput } from "@kan/api-client";
import {
  getGetRoutinesQueryKey,
  useCheckRoutine,
  useCreateRoutine,
  useDeleteRoutine,
  useGetRoutines,
  useReorderRoutines,
  useUpdateRoutine,
} from "@kan/api-client/hooks";

import { usePopup } from "~/providers/popup";
import { celebrate } from "~/utils/celebrate";
import { patchRoutineCheck } from "~/utils/routineCache";
import { historyCells } from "~/utils/routineStreak";
import { twMerge } from "~/utils/twMerge";
import { IslandActions, useCloseIslandActions } from "./IslandActions";
import { LoadError } from "./LoadError";
import { RoutineSuggestions } from "./RoutineSuggestions";

type Routine = RoutineDtoOutput;

/** How far back the week grid goes: the API keeps twelve weeks of checks. */
const MAX_WEEKS_BACK = 11;

const weekdayShort = () => [
  t`Mon`,
  t`Tue`,
  t`Wed`,
  t`Thu`,
  t`Fri`,
  t`Sat`,
  t`Sun`,
];

// Days are YYYY-MM-DD strings in the board's time zone; noon UTC keeps the
// arithmetic clear of daylight-saving edges.
const toDate = (day: string) => new Date(`${day}T12:00:00Z`);
const addDays = (day: string, amount: number) => {
  const date = toDate(day);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
};
/** 0 = Monday ... 6 = Sunday. */
const weekdayOf = (day: string) => (toDate(day).getUTCDay() + 6) % 7;
const shortDate = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

const byTime = (a: Routine, b: Routine) =>
  (a.time ?? "99:99").localeCompare(b.time ?? "99:99");

interface Draft {
  name: string;
  project: string;
  weekdays: number[];
  time: string;
  note: string;
}

const EMPTY_DRAFT: Draft = {
  name: "",
  project: "",
  weekdays: [0, 1, 2, 3, 4],
  time: "",
  note: "",
};

/**
 * Routines: things done on set weekdays, checked off by day. Today's at the
 * top with big checks; below, the week as a grid with streaks and the share
 * done in the last four weeks.
 */
export function RoutinesView({
  boardPublicId,
  canEdit,
  strongGlass = false,
  embedded = false,
}: {
  boardPublicId: string;
  canEdit: boolean;
  /** Inside the Today sheet's Routine tab: no page chrome, solid plates. */
  embedded?: boolean;
  /** Hold the glass as firm as the list columns over a moving sky. */
  strongGlass?: boolean;
}) {
  const queryClient = useQueryClient();
  const { showPopup } = usePopup();
  const closeIslandActions = useCloseIslandActions();
  const queryKey = getGetRoutinesQueryKey(boardPublicId);
  const { data, isLoading, isError, isRefetching, refetch } = useGetRoutines(
    boardPublicId,
    {
      query: {
        enabled: boardPublicId.length >= 12,
        select: (res) => res.data,
      },
    },
  );

  const refresh = () => queryClient.invalidateQueries({ queryKey });
  const onError = () =>
    showPopup({
      header: t`Something went wrong`,
      message: t`The routine wasn't saved. Try again.`,
      icon: "error",
    });

  // Checks show at once; the streaks catch up when the list reloads.
  const patchRoutines = (change: (routines: Routine[]) => Routine[]) =>
    queryClient.setQueryData(queryKey, (old: unknown) => {
      const response = old as { data: RoutineListDtoOutput } | undefined;
      if (!response?.data) return old;
      return {
        ...response,
        data: { ...response.data, routines: change(response.data.routines) },
      };
    });

  const check = useCheckRoutine({
    mutation: { onError, onSettled: () => void refresh() },
  });
  const create = useCreateRoutine({
    mutation: { onError, onSuccess: () => void refresh() },
  });
  const update = useUpdateRoutine({
    mutation: { onError, onSuccess: () => void refresh() },
  });
  const remove = useDeleteRoutine({
    mutation: { onError, onSuccess: () => void refresh() },
  });
  const reorder = useReorderRoutines({
    mutation: { onError, onSettled: () => void refresh() },
  });

  const toggleCheck = (routine: Routine, date: string, done: boolean) => {
    if (!data) return;
    void patchRoutineCheck(queryClient, queryKey, {
      routinePublicId: routine.publicId,
      date,
      done,
      today: data.today,
    });
    if (done && date === data.today)
      celebrate({ title: routine.name, note: t`Routine done` });
    check.mutate({
      boardPublicId,
      routinePublicId: routine.publicId,
      date,
      data: { done },
    });
  };

  // The editor: a new routine, or one being changed.
  const [editing, setEditing] = useState<Routine | "new" | null>(null);
  const save = (draft: Draft) => {
    const payload = {
      name: draft.name.trim(),
      project: draft.project.trim() || null,
      weekdays: draft.weekdays,
      time: draft.time || null,
      note: draft.note.trim() || null,
    };
    if (editing === "new") {
      create.mutate({ boardPublicId, data: payload });
    } else if (editing) {
      update.mutate({
        boardPublicId,
        routinePublicId: editing.publicId,
        data: payload,
      });
    }
    setEditing(null);
  };
  const deleteRoutine = (routine: Routine) => {
    patchRoutines((routines) =>
      routines.filter((item) => item.publicId !== routine.publicId),
    );
    remove.mutate({ boardPublicId, routinePublicId: routine.publicId });
    setEditing(null);
  };

  // Rows in the user's order; dragging one saves the new order.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!data || !over || active.id === over.id) return;
    const ids = data.routines.map((routine) => routine.publicId);
    const next = arrayMove(
      ids,
      ids.indexOf(String(active.id)),
      ids.indexOf(String(over.id)),
    );
    patchRoutines((routines) =>
      next
        .map((id) => routines.find((routine) => routine.publicId === id))
        .filter((routine): routine is Routine => !!routine),
    );
    reorder.mutate({ boardPublicId, data: { publicIds: next } });
  };

  // The week shown in the grid, Monday first; 0 is this week.
  const [weeksBack, setWeeksBack] = useState(0);
  const weekDays = useMemo(() => {
    if (!data) return [];
    const monday = addDays(data.today, -weekdayOf(data.today) - weeksBack * 7);
    return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  }, [data, weeksBack]);

  const dueToday = useMemo(
    () => (data?.routines ?? []).filter((r) => r.isDueToday).sort(byTime),
    [data],
  );
  const doneToday = dueToday.filter((routine) => routine.isDoneToday).length;

  // Over the sky the plates are glass; inside the solid Today sheet they are
  // the sheet's own raised blocks.
  const plate = embedded
    ? "rounded-panel bg-dark-100 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]"
    : "glass rounded-panel";

  // Inside the sheet, headings match the sheet's own blocks.
  const heading = embedded
    ? "text-[15px] font-semibold text-dark-1000"
    : "text-sm text-dark-900";

  const todaySection = data && (
    <section className={twMerge(plate, "p-5")}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className={heading}>{embedded ? t`By time of day` : t`Today`}</h3>
        <p className="text-xs text-dark-800 tabular-nums">
          {dueToday.length > 0
            ? t`${doneToday} of ${dueToday.length} done today`
            : t`Nothing due today`}
        </p>
      </div>
      <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] gap-3">
        {PERIODS.map((period) => {
          const items = dueToday.filter(
            (routine) => periodOf(routine.time) === period.key,
          );
          if (!items.length && !canEdit) return null;
          const allDone = items.length > 0 && items.every((r) => r.isDoneToday);
          return (
            <div
              key={period.key}
              className="flex flex-col rounded-concentric bg-dark-200/60 p-3"
            >
              <div className="mb-1 flex items-center gap-2 px-1">
                <span className="text-[13px] font-semibold text-dark-1000">
                  {period.label()}
                </span>
                <span className="font-mono text-[11px] whitespace-nowrap text-dark-800">
                  {period.range}
                </span>
                {allDone && (
                  <span className="ml-auto rounded-full bg-green-500/15 px-2 py-0.5 text-[11px] font-semibold text-green-400">
                    {t`Done`}
                  </span>
                )}
              </div>
              <ul className="flex flex-col">
                {items.map((routine) => (
                  <li key={routine.publicId}>
                    <button
                      type="button"
                      onClick={() =>
                        toggleCheck(routine, data.today, !routine.isDoneToday)
                      }
                      aria-pressed={routine.isDoneToday}
                      className="group flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left transition-colors hover:bg-dark-300/60"
                    >
                      <span
                        className={twMerge(
                          "flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full ring-2 transition-[background-color,box-shadow] duration-200 ring-inset",
                          routine.isDoneToday
                            ? "bg-green-500 text-[#000] ring-0"
                            : "text-transparent ring-dark-500 group-hover:text-dark-700",
                        )}
                      >
                        <HiCheck className="h-3.5 w-3.5" />
                      </span>
                      <span
                        className={twMerge(
                          "min-w-0 flex-1 truncate text-[13px] font-medium text-dark-1000",
                          routine.isDoneToday && "text-dark-800",
                        )}
                      >
                        {routine.name}
                      </span>
                      {routine.time && (
                        <span className="font-mono text-[11px] text-dark-800 tabular-nums">
                          {routine.time}
                        </span>
                      )}
                      <Streak value={routine.streak} />
                    </button>
                  </li>
                ))}
              </ul>
              {canEdit && (
                <QuickAdd
                  placeholder={period.placeholder()}
                  label={t`Add a routine to ${period.label()}`}
                  onAdd={(name) =>
                    create.mutate({
                      boardPublicId,
                      data: {
                        name,
                        project: null,
                        weekdays: [0, 1, 2, 3, 4, 5, 6],
                        time: period.time,
                        note: null,
                      },
                    })
                  }
                />
              )}
            </div>
          );
        })}
      </div>
      {dueToday.some((routine) => !routine.time) && (
        <ul className="mt-3 flex flex-col">
          {dueToday
            .filter((routine) => !routine.time)
            .map((routine) => (
              <li key={routine.publicId}>
                <button
                  type="button"
                  onClick={() =>
                    toggleCheck(routine, data.today, !routine.isDoneToday)
                  }
                  aria-pressed={routine.isDoneToday}
                  className="group flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left transition-colors hover:bg-dark-200"
                >
                  <span
                    className={twMerge(
                      "flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full ring-2 ring-inset",
                      routine.isDoneToday
                        ? "bg-green-500 text-[#000] ring-0"
                        : "text-transparent ring-dark-500",
                    )}
                  >
                    <HiCheck className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-dark-1000">
                    {routine.name}
                  </span>
                  <span className="text-[11px] text-dark-800">
                    {t`Any time`}
                  </span>
                  <Streak value={routine.streak} />
                </button>
              </li>
            ))}
        </ul>
      )}
    </section>
  );

  const weekSection = data && (
    <section className={twMerge(plate, "p-5")}>
      <div className="flex items-center justify-between gap-3">
        <h3 className={heading}>
          {weeksBack === 0
            ? t`This week`
            : t`Week of ${shortDate(weekDays[0] ?? data.today)}`}
        </h3>
        <div className="flex items-center gap-1.5">
          {embedded && canEdit && (
            <button
              type="button"
              onClick={() => setEditing("new")}
              className="mr-1.5 flex h-7 items-center gap-1 rounded-full bg-dark-300 px-3 text-xs font-semibold text-dark-1000 transition-colors hover:bg-dark-400"
            >
              <HiPlus className="h-3.5 w-3.5" />
              {t`New routine`}
            </button>
          )}
          <button
            type="button"
            onClick={() => setWeeksBack((n) => n + 1)}
            disabled={weeksBack >= MAX_WEEKS_BACK}
            aria-label={t`Previous week`}
            className="flex h-7 w-7 items-center justify-center rounded-full bg-dark-300 text-dark-1000 transition-colors hover:bg-dark-400 disabled:opacity-30"
          >
            <HiChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setWeeksBack((n) => n - 1)}
            disabled={weeksBack === 0}
            aria-label={t`Next week`}
            className="flex h-7 w-7 items-center justify-center rounded-full bg-dark-300 text-dark-1000 transition-colors hover:bg-dark-400 disabled:opacity-30"
          >
            <HiChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="mt-3 overflow-x-auto">
        <div className="min-w-[37rem]">
          <div className="grid grid-cols-[1.25rem_minmax(8rem,1fr)_repeat(7,2.25rem)_4.5rem_4.5rem] items-center gap-x-1 px-1 pb-1 text-caption text-dark-800">
            <span />
            <span />
            {weekDays.map((day) => (
              <span
                key={day}
                className={twMerge(
                  "text-center",
                  day === data.today && "font-semibold text-blue-300",
                )}
              >
                {weekdayShort()[weekdayOf(day)]}
                <span className="block font-mono tabular-nums opacity-70">
                  {day.slice(8, 10)}
                </span>
              </span>
            ))}
            <span className="text-center leading-tight">{t`Days in a row`}</span>
            <span className="text-center leading-tight">{t`Last 4 weeks`}</span>
          </div>
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={onDragEnd}
          >
            <SortableContext
              items={data.routines.map((routine) => routine.publicId)}
              strategy={verticalListSortingStrategy}
            >
              {data.routines.map((routine) => (
                <WeekRow
                  key={routine.publicId}
                  routine={routine}
                  days={weekDays}
                  today={data.today}
                  canEdit={canEdit}
                  onToggle={toggleCheck}
                  onEdit={() => setEditing(routine)}
                />
              ))}
            </SortableContext>
          </DndContext>
        </div>
      </div>
    </section>
  );

  const suggestions = canEdit && data && (
    <RoutineSuggestions
      boardPublicId={boardPublicId}
      existing={data.routines}
      onAdopted={refresh}
      embedded={embedded}
    />
  );

  return (
    // Follows the theme like the lists beside it.
    <div
      data-strong-glass={strongGlass || undefined}
      className={
        embedded
          ? "contents"
          : "follows-theme z-0 mx-3 mt-[calc(var(--titlebar-height,0px)+0.5rem)] mb-[51px] min-h-0 flex-1 overflow-y-auto md:mx-4"
      }
    >
      <div
        className={
          embedded
            ? "flex flex-col gap-3"
            : "mx-auto flex max-w-4xl flex-col gap-4 pb-4"
        }
      >
        {/* Its actions live in the island: hold Routine. */}
        {!embedded && (
          <IslandActions view="routines">
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => {
                setEditing("new");
                closeIslandActions();
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-column bg-dark-1000 px-3 py-2 text-[13px] font-semibold text-dark-50 transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              <HiPlus className="h-4 w-4" />
              {t`New routine`}
            </button>
          </IslandActions>
        )}

        {editing && (
          <RoutineEditor
            key={editing === "new" ? "new" : editing.publicId}
            routine={editing === "new" ? null : editing}
            onSave={save}
            onCancel={() => setEditing(null)}
            plate={plate}
            onDelete={
              editing === "new" ? undefined : () => deleteRoutine(editing)
            }
          />
        )}

        {!embedded && suggestions}

        {isError && !data ? (
          <LoadError
            title={t`Couldn't load your routines`}
            onRetry={() => void refetch()}
            isRetrying={isRefetching}
          />
        ) : isLoading || !data ? (
          <div className={twMerge(plate, "h-48 animate-pulse")} />
        ) : data.routines.length === 0 ? (
          <section
            className={twMerge(
              plate,
              "flex flex-col items-center gap-3 px-6 py-12 text-center",
            )}
          >
            <HiOutlineArrowPathRoundedSquare className="h-8 w-8 text-dark-800" />
            <p className="text-sm font-semibold text-dark-1000">
              {t`No routines yet`}
            </p>
            <p className="max-w-sm text-xs text-dark-900">
              {t`A routine is something you do on set days, like reading or the gym. Check it off each day.`}
            </p>
          </section>
        ) : (
          <>
            {embedded ? (
              <>
                {weekSection}
                {todaySection}
              </>
            ) : (
              <>
                {todaySection}
                {weekSection}
              </>
            )}

            {!embedded && <History days={data.days} today={data.today} />}
          </>
        )}

        {embedded && suggestions}
      </div>
    </div>
  );
}

/** The day split in three, each with the time a new routine gets. */
const PERIODS = [
  {
    key: "morning",
    label: () => t`Morning`,
    placeholder: () => t`Add to morning, e.g. Stretch`,
    range: "05–12h",
    time: "08:00",
  },
  {
    key: "afternoon",
    label: () => t`Afternoon`,
    placeholder: () => t`Add to afternoon, e.g. Walk`,
    range: "12–18h",
    time: "14:00",
  },
  {
    key: "night",
    label: () => t`Night`,
    placeholder: () => t`Add to night, e.g. Read`,
    range: "18–05h",
    time: "21:00",
  },
] as const;

type PeriodKey = (typeof PERIODS)[number]["key"] | "anytime";

const periodOf = (time: string | null): PeriodKey => {
  if (!time) return "anytime";
  const hour = Number(time.slice(0, 2));
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 18) return "afternoon";
  return "night";
};

/** Type a routine and press Enter; it runs every day at the period's time. */
function QuickAdd({
  placeholder,
  label,
  onAdd,
}: {
  placeholder: string;
  label: string;
  onAdd: (name: string) => void;
}) {
  const [value, setValue] = useState("");
  return (
    <input
      value={value}
      onChange={(event) => setValue(event.target.value)}
      onKeyDown={(event) => {
        // Esc clears the field first; only an empty field lets it through
        // to close the sheet around it.
        if (event.key === "Escape" && value) {
          event.preventDefault();
          setValue("");
          return;
        }
        if (event.key !== "Enter" || !value.trim()) return;
        event.preventDefault();
        onAdd(value.trim().slice(0, 255));
        setValue("");
      }}
      placeholder={placeholder}
      aria-label={label}
      className="mt-1 h-8 w-full rounded-lg border-0 bg-transparent px-2 text-[13px] text-dark-1000 outline-none placeholder:text-dark-700 hover:bg-dark-300/50 focus:bg-dark-300/60 focus:ring-1 focus:ring-blue-400"
    />
  );
}

/** Twelve weeks, each day with every routine done lit up. */
function History({
  days,
  today,
}: {
  days: RoutineListDtoOutput["days"];
  today: string;
}) {
  const cells = useMemo(() => historyCells(days, today), [days, today]);
  const labels = weekdayShort();
  return (
    <section className="glass rounded-panel p-5">
      <h3 className="text-sm text-dark-900">
        {t`Last 12 weeks`}{" "}
        <span className="text-xs text-dark-800">
          {t`each lit square is a day with every routine done`}
        </span>
      </h3>
      <div className="mt-3 flex gap-2.5 overflow-x-auto">
        <div className="grid grid-rows-7 gap-[3px] text-[10px] leading-[14px] text-dark-800">
          {labels.map((label) => (
            <span key={label}>{label.slice(0, 1)}</span>
          ))}
        </div>
        <div className="grid grid-flow-col grid-rows-7 gap-[3px]">
          {cells.map((cell) => (
            <span
              key={cell.date}
              title={cell.date}
              className={twMerge(
                "h-3.5 w-3.5 rounded-[4px] bg-dark-200",
                cell.state === "done" && "bg-[#30d158]",
                cell.state === "partial" && "bg-dark-400",
                cell.state === "today" &&
                  "ring-[1.5px] ring-dark-700 ring-inset",
                cell.state === "future" && "opacity-30",
              )}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

function Streak({ value }: { value: number }) {
  return (
    <span
      title={t`Scheduled days done in a row`}
      className={twMerge(
        "inline-flex shrink-0 items-center justify-center gap-0.5 text-xs tabular-nums",
        value > 0 ? "text-dark-1000" : "text-dark-700",
      )}
    >
      {value}
    </span>
  );
}

function WeekRow({
  routine,
  days,
  today,
  canEdit,
  onToggle,
  onEdit,
}: {
  routine: Routine;
  days: string[];
  today: string;
  canEdit: boolean;
  onToggle: (routine: Routine, date: string, done: boolean) => void;
  onEdit: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: routine.publicId, disabled: !canEdit });
  const done = new Set(routine.checks);
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={twMerge(
        "group/row grid grid-cols-[1.25rem_minmax(8rem,1fr)_repeat(7,2.25rem)_4.5rem_4.5rem] items-center gap-x-1 rounded-concentric px-1 py-1 hover:bg-dark-200/60",
        isDragging && "relative z-10 bg-dark-200 shadow-lg",
      )}
    >
      {canEdit ? (
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={t`Move ${routine.name}`}
          className="flex h-6 w-5 cursor-grab items-center justify-center text-dark-700 opacity-0 transition-opacity group-hover/row:opacity-100 focus-visible:opacity-100 active:cursor-grabbing"
        >
          <HiBars2 className="h-4 w-4" />
        </button>
      ) : (
        <span />
      )}
      <button
        type="button"
        onClick={onEdit}
        disabled={!canEdit}
        title={routine.note ?? routine.name}
        className="flex min-w-0 items-center gap-1.5 text-left disabled:cursor-default"
      >
        <span className="truncate text-sm text-dark-1000">{routine.name}</span>
        {routine.time && (
          <span className="shrink-0 font-mono text-caption text-dark-800 tabular-nums">
            {routine.time}
          </span>
        )}
        {canEdit && (
          <HiOutlinePencil className="h-3 w-3 shrink-0 text-dark-700 opacity-0 transition-opacity group-hover/row:opacity-100" />
        )}
      </button>
      {days.map((day) => {
        const isScheduled = routine.weekdays.includes(weekdayOf(day));
        const isDone = done.has(day);
        const isFuture = day > today;
        // Days before the routine existed are neither done nor missed.
        const isBeforeStart = day < routine.startsOn;
        if (!isScheduled)
          return (
            <span
              key={day}
              aria-hidden="true"
              className="mx-auto h-1 w-1 rounded-full bg-dark-500"
            />
          );
        return (
          <button
            key={day}
            type="button"
            disabled={isFuture || isBeforeStart}
            onClick={() => onToggle(routine, day, !isDone)}
            aria-pressed={isDone}
            aria-label={
              isDone
                ? t`${routine.name}: done on ${shortDate(day)}`
                : t`${routine.name}: not done on ${shortDate(day)}`
            }
            className={twMerge(
              "mx-auto flex h-6 w-6 items-center justify-center rounded-full transition-colors",
              isDone
                ? "bg-green-500 text-[#fff]"
                : "text-transparent ring-1 ring-dark-500 hover:text-dark-800 hover:ring-dark-700",
              (isFuture || isBeforeStart) &&
                "opacity-30 hover:text-transparent hover:ring-dark-500",
              !isDone &&
                !isFuture &&
                !isBeforeStart &&
                day < today &&
                "ring-red-400/40",
              day === today && !isDone && "ring-2 ring-blue-400/70",
            )}
          >
            <HiCheck className="h-3.5 w-3.5" />
          </button>
        );
      })}
      <span className="flex justify-center">
        <Streak value={routine.streak} />
      </span>
      <span className="text-center text-xs text-dark-900 tabular-nums">
        {Math.round(routine.rate * 100)}%
      </span>
    </div>
  );
}

function RoutineEditor({
  routine,
  onSave,
  onCancel,
  onDelete,
  plate,
}: {
  routine: Routine | null;
  onSave: (draft: Draft) => void;
  onCancel: () => void;
  onDelete?: () => void;
  /** The material of the blocks around it. */
  plate: string;
}) {
  const [draft, setDraft] = useState<Draft>(() =>
    routine
      ? {
          name: routine.name,
          project: routine.project ?? "",
          weekdays: routine.weekdays,
          time: routine.time ?? "",
          note: routine.note ?? "",
        }
      : EMPTY_DRAFT,
  );
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => nameRef.current?.focus(), []);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);

  const toggleDay = (day: number) =>
    setDraft((current) => ({
      ...current,
      weekdays: current.weekdays.includes(day)
        ? current.weekdays.filter((d) => d !== day)
        : [...current.weekdays, day].sort(),
    }));
  const canSave = draft.name.trim().length > 0 && draft.weekdays.length > 0;
  const field =
    "h-9 w-full rounded-card bg-dark-200 px-3 text-sm text-dark-1000 ring-1 ring-dark-400 outline-none placeholder:text-dark-700 focus:ring-2 focus:ring-blue-500";

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (canSave) onSave(draft);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        // Cancels the edit, and stops there: a second Esc closes the sheet.
        event.preventDefault();
        onCancel();
      }}
      className={twMerge(plate, "flex flex-col gap-3 p-5")}
    >
      <h3 className="text-sm font-semibold text-dark-1000">
        {routine ? t`Edit routine` : t`New routine`}
      </h3>
      <div className="grid gap-3 sm:grid-cols-[1fr_10rem_7rem]">
        <input
          ref={nameRef}
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          placeholder={t`What gets done (e.g. Read)`}
          aria-label={t`Name`}
          maxLength={255}
          className={field}
        />
        <input
          value={draft.project}
          onChange={(e) => setDraft({ ...draft, project: e.target.value })}
          placeholder={t`Project (optional)`}
          aria-label={t`Project`}
          maxLength={64}
          className={field}
        />
        <input
          type="time"
          value={draft.time}
          onChange={(e) => setDraft({ ...draft, time: e.target.value })}
          aria-label={t`Time (optional)`}
          className={twMerge(field, "font-mono [color-scheme:dark]")}
        />
      </div>
      <div
        role="group"
        aria-label={t`Days it runs on`}
        className="flex flex-wrap items-center gap-1.5"
      >
        {weekdayShort().map((label, day) => {
          const isOn = draft.weekdays.includes(day);
          return (
            <button
              key={label}
              type="button"
              onClick={() => toggleDay(day)}
              aria-pressed={isOn}
              className={twMerge(
                "h-8 min-w-11 rounded-full px-2.5 text-xs font-medium transition-colors",
                isOn
                  ? "bg-blue-500 text-[#fff]"
                  : "bg-dark-200 text-dark-900 hover:text-dark-1000",
              )}
            >
              {label}
            </button>
          );
        })}
        <span className="ml-1 flex gap-1 text-[11px] text-dark-800">
          <button
            type="button"
            onClick={() =>
              setDraft({ ...draft, weekdays: [0, 1, 2, 3, 4, 5, 6] })
            }
            className="rounded px-1 hover:text-dark-1000"
          >
            {t`Every day`}
          </button>
          ·
          <button
            type="button"
            onClick={() => setDraft({ ...draft, weekdays: [0, 1, 2, 3, 4] })}
            className="rounded px-1 hover:text-dark-1000"
          >
            {t`Weekdays`}
          </button>
        </span>
      </div>
      <textarea
        value={draft.note}
        onChange={(e) => setDraft({ ...draft, note: e.target.value })}
        placeholder={t`Note (optional)`}
        aria-label={t`Note`}
        maxLength={2000}
        rows={2}
        className={twMerge(field, "h-auto resize-none py-2")}
      />
      <div className="flex items-center gap-2">
        {onDelete &&
          (isConfirmingDelete ? (
            <span className="flex items-center gap-2 text-xs text-dark-900">
              {t`Delete this routine and its history?`}
              <button
                type="button"
                onClick={onDelete}
                className="rounded-full bg-red-500/15 px-3 py-1.5 font-semibold text-red-300 hover:bg-red-500/25"
              >
                {t`Delete`}
              </button>
              <button
                type="button"
                onClick={() => setIsConfirmingDelete(false)}
                className="rounded-full px-2 py-1.5 hover:text-dark-1000"
              >
                {t`Keep`}
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setIsConfirmingDelete(true)}
              aria-label={t`Delete routine`}
              className="flex h-8 w-8 items-center justify-center rounded-full text-dark-800 hover:bg-red-500/15 hover:text-red-300"
            >
              <HiOutlineTrash className="h-4 w-4" />
            </button>
          ))}
        <span className="ml-auto" />
        <button
          type="button"
          onClick={onCancel}
          className="h-8 rounded-full px-3.5 text-xs font-medium text-dark-900 hover:bg-dark-200 hover:text-dark-1000"
        >
          {t`Cancel`}
        </button>
        <button
          type="submit"
          disabled={!canSave}
          className="h-8 rounded-full bg-dark-1000 px-4 text-xs font-semibold text-dark-50 transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          {routine ? t`Save` : t`Create routine`}
        </button>
      </div>
    </form>
  );
}
