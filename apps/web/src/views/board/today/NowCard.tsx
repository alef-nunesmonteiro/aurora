import { t } from "@lingui/core/macro";
import { useMemo, useRef } from "react";
import { HiCheck, HiOutlineArrowUturnRight } from "react-icons/hi2";

import { useGetCard } from "@kan/api-client/hooks";

import type { TodayData } from "./useToday";
import { useCardReview } from "~/hooks/useCardReview";
import { useKeyboardShortcut } from "~/providers/keyboard-shortcuts";
import { useModal } from "~/providers/modal";
import { projectColour } from "~/utils/cardProject";
import { toAppleHue, withAlpha } from "~/utils/projectHue";
import { twMerge } from "~/utils/twMerge";
import { minutesLabel, splitPlannerTitle } from "../planner/plannerUtils";
import { cardRisk, dayRisk } from "../risk";
import { RiskAlert } from "../RiskAlert";
import { LockInLauncher } from "./LockInLauncher";
import { blockProgress, firstLine } from "./today";

const NEUTRAL = "#8e8e93";
const clockLabel = (minutes: number) =>
  `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/**
 * "Agora": the block to work on now, what it delivers, how far the clock is
 * through it, and the three ways out: lock in, delivered, or postpone.
 */
export function NowCard({
  data,
  canEdit,
}: {
  data: TodayData;
  canEdit: boolean;
}) {
  const { complete } = useCardReview();
  const { openModal, isOpen: isModalOpen } = useModal();
  const current = data.current;
  const cardPublicId = current?.card.publicId ?? "";

  const actionsRef = useRef({
    deliver: () => undefined,
    postpone: () => undefined,
  });
  actionsRef.current = {
    deliver: () => {
      if (!current || complete.isPending) return;
      complete.mutate({
        cardPublicId: current.card.publicId,
        title: current.card.title,
      });
    },
    postpone: () => {
      if (current) openModal("POSTPONE_CARD", current.card.publicId);
    },
  };
  const deliverShortcut = useMemo(
    () => ({
      type: "PRESS" as const,
      stroke: { key: "E" },
      action: () => actionsRef.current.deliver(),
      description: t`Deliver the card now`,
      group: "ACTIONS" as const,
    }),
    [],
  );
  const postponeShortcut = useMemo(
    () => ({
      type: "PRESS" as const,
      stroke: { key: "P" },
      action: () => actionsRef.current.postpone(),
      description: t`Postpone the card now`,
      group: "ACTIONS" as const,
    }),
    [],
  );
  const nowKeysOn = canEdit && !!current && !isModalOpen;
  const { keys: deliverKeys } = useKeyboardShortcut(deliverShortcut, {
    enabled: nowKeysOn,
  });
  useKeyboardShortcut(postponeShortcut, {
    enabled: nowKeysOn,
  });
  // The board loads cards as summaries; the description comes with the card.
  const { data: detail } = useGetCard(cardPublicId, {
    query: {
      enabled: cardPublicId.length >= 12,
      select: (res) => res.data,
    },
  });

  if (!current) {
    const allDelivered =
      data.blocks.length > 0 && data.blocks.every((c) => c.status === "done");
    return (
      <div className="px-1 pt-3">
        <p className="text-xs font-medium text-dark-800">{t`Now`}</p>
        <h2 className="mt-1 text-xl font-bold tracking-tight text-dark-1000">
          {allDelivered ? t`Everything delivered` : t`Nothing scheduled now`}
        </h2>
        {!allDelivered && (
          <p className="mt-1 text-xs text-dark-800">
            {t`Drag a card onto a time in the planner to plan it.`}
          </p>
        )}
      </div>
    );
  }

  const { card, state } = current;
  const { project, task } = splitPlannerTitle(card.title);
  const hue = toAppleHue(projectColour(card)) ?? NEUTRAL;
  const projectName = project ?? card.labels[0]?.name ?? null;
  const steps = card.summary?.checklistItemCount ?? 0;
  const stepsDone = card.summary?.completedChecklistItemCount ?? 0;
  const delivery = firstLine(detail?.description);
  // At risk: this card (deadline, time passed, postponed, steps vs time) and
  // the rest of today's plan against the time left in the day.
  const risk = cardRisk(card, { ...data.clock, timeZone: data.timeZone });
  const overloaded = dayRisk(data.blocks, data.clock.minutes);
  const riskReasons = [
    ...(risk?.reasons ?? []),
    ...(overloaded ? [overloaded] : []),
  ];
  const riskLevel = risk?.level === "high" || overloaded ? "high" : risk?.level;
  const progress = blockProgress(card, data.clock.minutes) * 100;
  const span = `${clockLabel(card.startMinutes)}–${clockLabel(card.endMinutes)}`;
  const timeNote =
    state === "live"
      ? t`${minutesLabel(card.endMinutes - data.clock.minutes)} left`
      : state === "late"
        ? t`${minutesLabel(data.clock.minutes - card.endMinutes)} behind`
        : t`in ${minutesLabel(card.startMinutes - data.clock.minutes)}`;

  return (
    <div className="grid gap-x-6 gap-y-3 px-1 pt-3 md:grid-cols-[minmax(0,1fr)_15rem] md:items-center">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-xs font-medium text-dark-800">
          {state === "live" && (
            <span className="h-2 w-2 animate-pulse rounded-full bg-[#ff453a] motion-reduce:animate-none" />
          )}
          {state === "live" ? t`Now` : state === "late" ? t`Was due` : t`Next`}
          <span className="font-mono tabular-nums">{span}</span>
        </p>
        <h2 className="mt-1 truncate text-xl leading-7 font-bold tracking-tight text-dark-1000">
          {task}
        </h2>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-dark-800">
          {projectName && (
            <span
              className="inline-flex h-[18px] items-center rounded-xs px-1.5 text-[11px] font-semibold"
              style={{ backgroundColor: withAlpha(hue, 0.22), color: hue }}
            >
              {projectName}
            </span>
          )}
          <span>{minutesLabel(card.endMinutes - card.startMinutes)}</span>
          {steps > 0 && <span>{t`${stepsDone} of ${steps} steps`}</span>}
          {card.postponedCount === 1 && (
            <span className="text-[#ff9f0a]">
              {t`Postponed ${card.postponedCount}x`}
            </span>
          )}
        </div>
        {riskLevel && (
          <RiskAlert
            level={riskLevel}
            reasons={riskReasons}
            className="mt-2.5 w-fit max-w-full"
          />
        )}
        {delivery && (
          <p className="mt-2.5 text-xs text-dark-800">
            {t`Delivers today`}
            <span className="mt-0.5 block text-sm font-semibold text-dark-1000">
              {delivery}
            </span>
          </p>
        )}
        <div className="mt-3">
          <div
            className="relative h-1.5 rounded-full"
            style={{ backgroundColor: withAlpha(hue, 0.22) }}
          >
            <i
              className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-700 motion-reduce:transition-none"
              style={{ width: `${progress}%`, backgroundColor: hue }}
            />
            <b
              className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-[0_0_0_3px_#121316] transition-[left] duration-700 motion-reduce:transition-none"
              style={{ left: `${progress}%`, backgroundColor: hue }}
            />
          </div>
          <div className="mt-1.5 flex justify-between font-mono text-[11px] font-semibold tabular-nums">
            <span style={{ color: hue }}>{clockLabel(card.startMinutes)}</span>
            <span
              className={twMerge(
                "font-sans font-medium text-dark-800",
                state === "late" && "text-[#ff9f0a]",
              )}
            >
              {timeNote}
            </span>
            <span style={{ color: hue }}>{clockLabel(card.endMinutes)}</span>
          </div>
        </div>
      </div>

      {canEdit && (
        <div className="grid gap-1.5">
          <LockInLauncher cardPublicId={card.publicId} />
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() =>
                complete.mutate({
                  cardPublicId: card.publicId,
                  title: card.title,
                })
              }
              disabled={complete.isPending}
              className="inline-flex h-[34px] flex-1 items-center justify-center gap-1.5 rounded-block bg-[#30d158] text-[13px] font-semibold text-[#000] transition-[filter,transform] hover:brightness-110 active:scale-[0.98] disabled:opacity-60 motion-reduce:transition-none"
            >
              <HiCheck className="h-4 w-4" />
              {t`I delivered`}
              <span className="ml-1 opacity-60 [&_kbd]:border-black/20 [&_kbd]:bg-black/10 [&_kbd]:text-[#000]">
                {deliverKeys}
              </span>
            </button>
            <button
              type="button"
              onClick={() => openModal("POSTPONE_CARD", card.publicId)}
              aria-label={t`Postpone`}
              title={t`Postpone (P)`}
              className="grid h-[34px] w-[34px] place-items-center rounded-block bg-dark-300 text-dark-900 transition-colors hover:bg-[#ff9f0a]/15 hover:text-[#ff9f0a]"
            >
              <HiOutlineArrowUturnRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
