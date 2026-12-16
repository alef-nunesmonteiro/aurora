import { t } from "@lingui/core/macro";
import { useState } from "react";
import { HiCheck, HiChevronRight } from "react-icons/hi2";

import { useGetCard } from "@kan/api-client/hooks";

import type { ScheduledCard } from "../planner/plannerUtils";
import type { TodayData } from "./useToday";
import { useCardReview } from "~/hooks/useCardReview";
import { projectColour } from "~/utils/cardProject";
import { toAppleHue } from "~/utils/projectHue";
import { twMerge } from "~/utils/twMerge";
import { splitPlannerTitle } from "../planner/plannerUtils";
import { SubtaskList } from "../planner/SubtaskList";
import { LockInLauncher } from "./LockInLauncher";
import { isLate, stepsProgress } from "./today";

const NEUTRAL = "#8e8e93";
const clockLabel = (minutes: number) =>
  `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** A small ring of the card's steps, in its project's hue. */
function StepRing({ card }: { card: ScheduledCard }) {
  const { share } = stepsProgress([card]);
  const hue =
    card.status === "done"
      ? "#30d158"
      : (toAppleHue(projectColour(card)) ?? NEUTRAL);
  const radius = 9;
  const circumference = 2 * Math.PI * radius;
  return (
    <svg
      viewBox="0 0 22 22"
      className="h-[22px] w-[22px] -rotate-90"
      aria-hidden="true"
    >
      <circle
        cx="11"
        cy="11"
        r={radius}
        fill="none"
        stroke={hue}
        strokeOpacity={0.22}
        strokeWidth={3}
      />
      <circle
        cx="11"
        cy="11"
        r={radius}
        fill="none"
        stroke={hue}
        strokeWidth={3}
        strokeLinecap="round"
        strokeDasharray={`${circumference * share} ${circumference}`}
        opacity={share > 0 ? 1 : 0}
        className="transition-[stroke-dasharray] duration-500 motion-reduce:transition-none"
      />
    </svg>
  );
}

/** One delivery: opens to its subtasks, fetched when it opens. */
function DeliveryRow({
  card,
  isCurrent,
  canEdit,
}: {
  card: ScheduledCard;
  isCurrent: boolean;
  canEdit: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const { complete } = useCardReview();
  const { data: detail, refetch } = useGetCard(card.publicId, {
    query: { enabled: isOpen, select: (res) => res.data },
  });
  const { task, project } = splitPlannerTitle(card.title);
  const isDone = card.status === "done";
  const steps = card.summary?.checklistItemCount ?? 0;
  const stepsDone = card.summary?.completedChecklistItemCount ?? 0;
  const percent = Math.round(stepsProgress([card]).share * 100);
  const projectName = project ?? card.labels[0]?.name ?? null;
  const allStepsDone = steps > 0 && stepsDone >= steps;

  return (
    <li
      className={twMerge(
        "rounded-xl transition-colors",
        isOpen && "bg-white/[0.04]",
      )}
    >
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left hover:bg-white/[0.04]"
      >
        <span
          className={twMerge(
            "relative z-[1] grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full bg-dark-100",
            isCurrent &&
              "shadow-[0_0_0_4px_rgba(255,255,255,0.07),0_0_16px_2px_rgba(255,255,255,0.28)]",
          )}
        >
          <StepRing card={card} />
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={twMerge(
              "block truncate text-[13px] font-semibold text-dark-1000",
              isDone && "text-dark-800 line-through decoration-dark-500",
            )}
          >
            {task}
            {isCurrent && (
              <span className="ml-2 rounded-xs bg-[#ff453a]/20 px-1.5 py-px align-[1px] text-caption font-bold text-[#ff6961] no-underline">
                {t`Now`}
              </span>
            )}
          </span>
          <span className="block truncate text-[11px] text-dark-800">
            {[
              projectName,
              isDone
                ? t`delivered`
                : steps
                  ? t`${percent}%, ${stepsDone} of ${steps} steps`
                  : null,
            ]
              .filter(Boolean)
              .join(", ")}
          </span>
        </span>
        <span className="font-mono text-[11px] text-dark-800 tabular-nums">
          {clockLabel(card.startMinutes)}
        </span>
        <HiChevronRight
          className={twMerge(
            "h-3.5 w-3.5 text-dark-500 transition-transform duration-300 motion-reduce:transition-none",
            isOpen && "rotate-90",
          )}
        />
      </button>
      {/* Grows open: the row's height animates from nothing to its content. */}
      <div
        className={twMerge(
          "grid transition-[grid-template-rows] duration-[400ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
          isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
      >
        {/* Closed, its steps stay out of the tab order. */}
        <div className="overflow-hidden" inert={!isOpen}>
          <div className="pr-2 pb-2.5 pl-10">
            {detail ? (
              detail.checklists.length > 0 ? (
                <SubtaskList
                  card={detail}
                  canEdit={canEdit && !isDone}
                  onChanged={() => void refetch()}
                />
              ) : (
                <p className="py-1 text-xs text-dark-800">{t`No steps on this card.`}</p>
              )
            ) : (
              isOpen && (
                <div className="h-6 w-40 animate-pulse rounded bg-dark-300" />
              )
            )}
            {canEdit && !isDone && (
              <div className="mt-2 flex gap-1.5">
                {(allStepsDone || steps === 0) && (
                  <button
                    type="button"
                    onClick={() =>
                      complete.mutate({ cardPublicId: card.publicId })
                    }
                    disabled={complete.isPending}
                    className="inline-flex h-7 items-center gap-1 rounded-full bg-[#30d158] px-3 text-xs font-bold text-[#000] disabled:opacity-60"
                  >
                    <HiCheck className="h-3.5 w-3.5" />
                    {t`Deliver`}
                  </button>
                )}
                <LockInLauncher cardPublicId={card.publicId} size="small" />
              </div>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

/**
 * "Entregas de hoje": today's scheduled cards as a trail, with the share of
 * steps done. Each row opens to its subtasks.
 */
export function Deliveries({
  data,
  canEdit,
  onOpenPlanner,
}: {
  data: TodayData;
  canEdit: boolean;
  /** Opens the whole day in the planner. */
  onOpenPlanner?: () => void;
}) {
  const currentId =
    data.current && data.current.state !== "soon"
      ? data.current.card.publicId
      : null;
  const delivered = data.blocks.filter((card) => card.status === "done");

  // The whole day lives in the planner: here only what comes next, after
  // "Agora". What's late waits in "Passou do horário".
  const next = data.blocks.filter(
    (card) =>
      card.status !== "done" &&
      card.publicId !== currentId &&
      !isLate(card, data.clock.minutes),
  );
  const shown = next.slice(0, NEXT_SHOWN);
  const more = next.length - shown.length;

  return (
    <section
      aria-label={t`Up next`}
      className="rounded-panel bg-dark-100 px-4 py-3.5 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-[15px] font-semibold text-dark-1000">
          {t`Up next`}
        </h3>
        <span className="text-xs text-dark-800 tabular-nums">
          {t`${delivered.length} of ${data.blocks.length} delivered`}
        </span>
      </div>
      {shown.length ? (
        <ul className="relative -mx-2 mt-1.5 before:absolute before:top-5 before:bottom-5 before:left-[19px] before:border-l-[1.5px] before:border-dashed before:border-dark-500">
          {shown.map((card) => (
            <DeliveryRow
              key={card.publicId}
              card={card}
              isCurrent={false}
              canEdit={canEdit}
            />
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-xs text-dark-800">
          {data.blocks.length
            ? t`Nothing else planned for today.`
            : t`No cards scheduled today. Drag one onto a time in the planner.`}
        </p>
      )}
      <div className="mt-2 flex items-center justify-between text-xs">
        <span className="text-dark-800">
          {more > 0 ? t`+ ${more} later` : ""}
        </span>
        {onOpenPlanner && (
          <button
            type="button"
            onClick={onOpenPlanner}
            className="font-semibold text-[#64d2ff] hover:underline"
          >
            {t`See the day in the planner ›`}
          </button>
        )}
      </div>
    </section>
  );
}

/** How many of the next cards Today shows; the rest is in the planner. */
const NEXT_SHOWN = 2;
