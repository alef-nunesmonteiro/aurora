import type { PointerEvent as ReactPointerEvent } from "react";
import { t } from "@lingui/core/macro";
import { useEffect, useRef, useState } from "react";

import { addDays, minutesToTime, projectOfTitle } from "@kan/shared/utils";

import type { TimedCardInput } from "./createTimedCard";
import {
  ProjectSuggestions,
  useProjectSuggestions,
} from "~/components/ProjectSuggestions";
import { getApiBadRequestMessage } from "~/utils/apiError";
import { projectFromTitle } from "./createTimedCard";
import { GRID_START_MINUTES, minutesLabel, SLOT_MINUTES } from "./plannerUtils";

/** What the agenda needs to create a card where you click or draw. */
export interface PlannerCreator {
  labels: { publicId: string; name: string }[];
  create: (input: TimedCardInput) => Promise<unknown>;
}

/** A block being written: its day and its span in grid minutes. */
export interface Draft {
  date: string;
  start: number;
  end: number;
}

export const DRAFT_STEP = 15;
export const DEFAULT_DRAFT_MINUTES = 60;

const top = (minutes: number, slotHeight: number) =>
  ((minutes - GRID_START_MINUTES) / SLOT_MINUTES) * slotHeight;

/** Grid minutes past midnight belong to the next day. */
const toDayTime = (date: string, minutes: number) =>
  minutes >= 24 * 60
    ? { date: addDays(date, 1), time: minutesToTime(minutes - 24 * 60) }
    : { date, time: minutesToTime(minutes) };

/**
 * A new card written straight on the agenda: the name, an optional project,
 * Enter creates it at that time, Esc lets it go. The bottom edge stretches
 * it, as a block's does.
 */
export function DraftBlock({
  draft,
  slotHeight,
  maxEnd,
  creator,
  onResize,
  onClose,
}: {
  draft: Draft;
  slotHeight: number;
  /** Where the block can stretch to (the end of its day). */
  maxEnd: number;
  creator: PlannerCreator;
  onResize: (end: number) => void;
  onClose: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [labelPublicId, setLabelPublicId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isResizing, setIsResizing] = useState(false);

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, [draft.date, draft.start]);

  // A click elsewhere lets an empty block go; a named one stays.
  const nameRef = useRef(name);
  useEffect(() => {
    nameRef.current = name;
  });
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return;
      if (!nameRef.current.trim()) onClose();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [onClose]);

  // "[Falcon] Revisar MR" picks the project by itself.
  const typed = projectFromTitle(name, creator.labels);
  const label =
    typed?.label ??
    creator.labels.find((item) => item.publicId === labelPublicId);
  const task = (typed ? typed.name : name).trim();
  const title = label ? `[${label.name}] ${task}` : task;
  // A project typed that the board doesn't have yet is created with the card.
  const hasProject = !!label || !!projectOfTitle(name);
  const suggestions = useProjectSuggestions(name, creator.labels, (value) => {
    setName(value);
    setError(null);
    inputRef.current?.focus();
  });

  const save = async () => {
    if (isSaving) return;
    if (!task) {
      setError(t`Give the card a name`);
      inputRef.current?.focus();
      return;
    }
    if (!hasProject) {
      setError(t`Choose the project, or start the name with [Project]`);
      inputRef.current?.focus();
      return;
    }
    const start = toDayTime(draft.date, draft.start);
    const end = toDayTime(draft.date, draft.end);
    setIsSaving(true);
    setError(null);
    try {
      await creator.create({
        title,
        labelPublicIds: label ? [label.publicId] : [],
        startDate: start.date,
        start: start.time,
        endDate: end.date,
        end: end.time,
      });
      onClose();
    } catch (failure) {
      setIsSaving(false);
      setError(
        getApiBadRequestMessage(failure) ??
          t`The card wasn't created. Check your connection and try again.`,
      );
    }
  };

  const stretchTo = (clientY: number) => {
    const column = rootRef.current?.parentElement;
    if (!column) return;
    const minutes =
      GRID_START_MINUTES +
      ((clientY - column.getBoundingClientRect().top) / slotHeight) *
        SLOT_MINUTES;
    const end = Math.round(minutes / DRAFT_STEP) * DRAFT_STEP;
    onResize(Math.min(maxEnd, Math.max(draft.start + DRAFT_STEP, end)));
  };

  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsResizing(true);
  };

  const blockTop = top(draft.start, slotHeight);
  const blockHeight = top(draft.end, slotHeight) - blockTop;
  const start = toDayTime(draft.date, draft.start).time;
  const end = toDayTime(draft.date, draft.end).time;

  return (
    <div
      ref={rootRef}
      style={{ top: blockTop + 1, minHeight: Math.max(blockHeight - 2, 24) }}
      className="absolute inset-x-1 z-40 flex flex-col gap-1.5 rounded-lg bg-blue-500/20 px-2 pt-1.5 pb-3.5 shadow-[0_12px_30px_rgba(0,0,0,0.35),inset_0_0_0_1.5px_rgba(59,130,246,0.9)] backdrop-blur-md"
    >
      <input
        ref={inputRef}
        value={name}
        disabled={isSaving}
        onChange={(event) => {
          setName(event.target.value);
          if (error) setError(null);
        }}
        onKeyDown={(event) => {
          if (suggestions.onKeyDown(event)) return;
          if (event.key === "Enter") {
            event.preventDefault();
            void save();
          } else if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            onClose();
          } else if (
            event.altKey &&
            (event.key === "ArrowDown" || event.key === "ArrowUp")
          ) {
            event.preventDefault();
            const step = event.key === "ArrowDown" ? DRAFT_STEP : -DRAFT_STEP;
            onResize(
              Math.min(
                maxEnd,
                Math.max(draft.start + DRAFT_STEP, draft.end + step),
              ),
            );
          }
        }}
        placeholder={t`Card name`}
        aria-label={t`Card name`}
        aria-describedby="planner-draft-when"
        aria-invalid={!!error || undefined}
        className="w-full min-w-0 border-0 bg-transparent p-0 text-xs leading-4 font-semibold text-light-1000 outline-none placeholder:font-medium placeholder:text-light-900 dark:text-dark-1000 dark:placeholder:text-dark-900"
      />
      <ProjectSuggestions suggestions={suggestions} />
      <span
        id="planner-draft-when"
        className="font-mono text-[11px] leading-[14px] text-blue-700 tabular-nums dark:text-blue-200"
      >
        {start} – {end} · {minutesLabel(draft.end - draft.start)}
      </span>
      {creator.labels.length > 0 && (
        <select
          value={typed ? typed.label.publicId : labelPublicId}
          disabled={isSaving || !!typed}
          onChange={(event) => {
            setLabelPublicId(event.target.value);
            inputRef.current?.focus();
          }}
          aria-label={t`Project`}
          className="h-6 w-full min-w-0 rounded-md border-0 bg-light-50/70 py-0 pr-6 pl-1.5 text-[11px] leading-6 text-light-1000 disabled:text-light-1000 disabled:opacity-100 dark:bg-dark-50/60 dark:text-dark-1000 dark:disabled:text-dark-1000"
        >
          <option value="">{t`Choose the project`}</option>
          {creator.labels.map((item) => (
            <option key={item.publicId} value={item.publicId}>
              {item.name}
            </option>
          ))}
        </select>
      )}
      {error ? (
        <span role="alert" className="text-[11px] leading-[14px] text-red-500">
          {error}
        </span>
      ) : (
        <span className="text-[11px] leading-[14px] text-light-900 dark:text-dark-900">
          {isSaving ? t`Creating…` : t`Enter creates · Esc cancels`}
        </span>
      )}
      <div
        aria-hidden="true"
        title={t`Drag to change how long it takes`}
        onPointerDown={startResize}
        onPointerMove={(event) => isResizing && stretchTo(event.clientY)}
        onPointerUp={() => {
          setIsResizing(false);
          inputRef.current?.focus({ preventScroll: true });
        }}
        className="absolute inset-x-0 bottom-0 grid h-3 cursor-ns-resize place-items-center"
      >
        <span className="h-[3px] w-7 rounded-full bg-light-1000/50 dark:bg-white/55" />
      </div>
    </div>
  );
}
