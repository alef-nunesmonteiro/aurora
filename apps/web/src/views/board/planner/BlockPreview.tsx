import { t } from "@lingui/core/macro";
import { createPortal } from "react-dom";

import { useGetCard } from "@kan/api-client/hooks";
import { formatDayListName, minutesToTime } from "@kan/shared/utils";

import type { CardRisk } from "../risk";
import type { ScheduledCard } from "./plannerUtils";
import { toAppleHue, withAlpha } from "~/utils/projectHue";
import { RiskAlert } from "../RiskAlert";
import { minutesLabel, splitPlannerTitle } from "./plannerUtils";

export const PREVIEW_WIDTH = 300;
const GAP = 10;
const NEUTRAL = "#8e8e93";
const DESCRIPTION_LINES = 4;

/** Where the preview goes: beside the block, on whichever side has room. */
export const previewPosition = (rect: DOMRect) => {
  const fitsRight = rect.right + GAP + PREVIEW_WIDTH <= window.innerWidth - 8;
  const left = fitsRight
    ? rect.right + GAP
    : Math.max(8, rect.left - GAP - PREVIEW_WIDTH);
  const top = Math.min(Math.max(8, rect.top), window.innerHeight - 260);
  return { left, top };
};

/** The description's first few non-empty lines, markdown marks stripped. */
const descriptionLines = (description?: string | null) =>
  (description ?? "")
    .split("\n")
    .map((line) => line.replace(/^[#>*\-\s[\]x]+/i, "").trim())
    .filter(Boolean)
    .slice(0, DESCRIPTION_LINES);

/**
 * A planned card at a glance, over the maximized planner: project, title,
 * when and for how long, what it delivers, its steps, labels and risk,
 * without opening it.
 */
export function BlockPreview({
  card,
  risk,
  position,
}: {
  card: ScheduledCard;
  risk: CardRisk | null;
  position: { left: number; top: number };
}) {
  // The board loads cards as summaries; the description comes with the card.
  const { data: detail } = useGetCard(card.publicId, {
    query: { select: (res) => res.data, staleTime: 30_000 },
  });
  const { project, task } = splitPlannerTitle(card.title);
  const hue = toAppleHue(card.labels[0]?.colourCode) ?? NEUTRAL;
  const projectName = project ?? card.labels[0]?.name ?? null;
  const steps = card.summary?.checklistItemCount ?? 0;
  const stepsDone = card.summary?.completedChecklistItemCount ?? 0;
  const lines = descriptionLines(detail?.description);

  return createPortal(
    <div
      role="tooltip"
      style={{ ...position, width: PREVIEW_WIDTH }}
      className="pointer-events-none fixed z-[70] animate-[island-content-in_180ms_ease-out_both] overflow-hidden rounded-2xl bg-light-50/95 p-3.5 text-left shadow-float backdrop-blur-xl motion-reduce:animate-none dark:bg-dark-100/95"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-10 -left-8 h-32 w-40"
        style={{
          background: `radial-gradient(closest-side, ${withAlpha(hue, 0.22)}, transparent)`,
        }}
      />
      <div className="relative">
        <p className="flex items-center gap-2 font-mono text-[11px] text-light-900 tabular-nums dark:text-dark-800">
          {formatDayListName(card.date)} · {minutesToTime(card.startMinutes)}–
          {minutesToTime(card.endMinutes)}
          <span className="font-sans">
            {minutesLabel(card.endMinutes - card.startMinutes)}
          </span>
        </p>
        <h3 className="mt-1 text-[15px] leading-snug font-semibold text-neutral-900 dark:text-dark-1000">
          {task}
        </h3>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
          {projectName && (
            <span
              className="inline-flex h-[18px] items-center rounded-xs px-1.5 font-semibold"
              style={{ backgroundColor: withAlpha(hue, 0.22), color: hue }}
            >
              {projectName}
            </span>
          )}
          {card.labels.slice(project ? 0 : 1).map((label) => (
            <span
              key={label.publicId}
              className="inline-flex h-[18px] items-center gap-1 rounded-full px-1.5 text-light-900 ring-1 ring-light-300 dark:text-dark-900 dark:ring-dark-400"
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: label.colourCode ?? undefined }}
              />
              {label.name}
            </span>
          ))}
          {card.status === "done" && (
            <span className="font-medium text-[#30d158]">{t`Done`}</span>
          )}
        </div>

        {lines.length > 0 && (
          <div className="mt-2.5 space-y-0.5 text-xs leading-snug text-light-1000 dark:text-dark-900">
            {lines.map((line, index) => (
              <p key={index} className="line-clamp-2">
                {line}
              </p>
            ))}
          </div>
        )}

        {steps > 0 && (
          <div className="mt-2.5">
            <div className="flex justify-between text-[11px] text-light-900 dark:text-dark-800">
              <span>{t`Steps`}</span>
              <span className="tabular-nums">
                {stepsDone}/{steps}
              </span>
            </div>
            <div
              className="mt-1 h-1 overflow-hidden rounded-full"
              style={{ backgroundColor: withAlpha(hue, 0.22) }}
            >
              <div
                className="h-full rounded-full"
                style={{
                  width: `${(stepsDone / steps) * 100}%`,
                  backgroundColor: hue,
                }}
              />
            </div>
          </div>
        )}

        {risk && (
          <RiskAlert
            level={risk.level}
            reasons={risk.reasons}
            className="mt-2.5"
          />
        )}
      </div>
    </div>,
    document.body,
  );
}
