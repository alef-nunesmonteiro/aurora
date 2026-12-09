import type { ReactNode } from "react";
import { t } from "@lingui/core/macro";
import { format, isBefore, isSameYear, startOfDay } from "date-fns";
import { useEffect, useRef, useState } from "react";
import { HiOutlinePaperClip } from "react-icons/hi";
import {
  HiBars3BottomLeft,
  HiChatBubbleLeft,
  HiOutlineCalendarDays,
  HiOutlineCheckCircle,
  HiOutlineClock,
} from "react-icons/hi2";

import type { CardStatus } from "~/utils/cardStatus";
import { AskMark } from "~/components/assistant/AskMark";
import { askAboutCard } from "~/components/assistant/assistant-store";
import Avatar from "~/components/Avatar";
import { CardStatusDot } from "~/components/CardStatusBadge";
import { DrawnCheck } from "~/components/DrawnCheck";
import LabelIcon from "~/components/LabelIcon";
import { useLocalisation } from "~/hooks/useLocalisation";
import { getCardStatusLabel } from "~/utils/cardStatus";
import { getAvatarUrl } from "~/utils/helpers";
import { hueGlow, toAppleHue } from "~/utils/projectHue";
import { twMerge } from "~/utils/twMerge";

const Card = ({
  title,
  ticketNumber,
  labels,
  members,
  summary,
  checklists,
  description,
  comments,
  attachments,
  dueDate: dueDateIso,
  status,
  postponedCount = 0,
  plannedAt: plannedAtIso,
  isOngoing = false,
}: {
  title: string;
  ticketNumber?: string | null;
  labels: { name: string; colourCode: string | null }[];
  members: {
    publicId: string;
    email: string;
    status: string;
    user: { name: string | null; email: string; image: string | null } | null;
    icon?: ReactNode;
  }[];
  summary?: {
    hasDescription: boolean;
    attachmentCount: number;
    hasComments: boolean;
    checklistItemCount: number;
    completedChecklistItemCount: number;
  };
  checklists: {
    publicId: string;
    name: string;
    items: {
      publicId: string;
      title: string;
      completed: boolean;
      index: number;
    }[];
  }[];
  description: string | null;
  comments: { publicId: string }[];
  attachments: { publicId: string }[];
  dueDate?: string | null;
  status?: CardStatus;
  /** Times postponed in the daily review; shown from the first one. */
  postponedCount?: number;
  /** When it sits in the planner, if it does: marks it as planned. */
  plannedAt?: string | null;
  /** Long or recurring card: shows its checklist progress as a bar. */
  isOngoing?: boolean;
}) => {
  const { dateLocale } = useLocalisation();
  const dueDate = dueDateIso ? new Date(dueDateIso) : null;
  const plannedAt = plannedAtIso ? new Date(plannedAtIso) : null;
  const showYear = dueDate ? !isSameYear(dueDate, new Date()) : false;
  const isOverdue = dueDate ? isBefore(dueDate, startOfDay(new Date())) : false;
  const cardSummary = summary ?? {
    hasDescription:
      (description?.replace(/<[^>]*>/g, "").trim().length ?? 0) > 0,
    attachmentCount: attachments.length,
    hasComments: comments.length > 0,
    checklistItemCount: checklists.reduce(
      (count, checklist) => count + checklist.items.length,
      0,
    ),
    completedChecklistItemCount: checklists.reduce(
      (count, checklist) =>
        count + checklist.items.filter((item) => item.completed).length,
      0,
    ),
  };
  const progress =
    cardSummary.checklistItemCount > 0
      ? Math.round(
          (cardSummary.completedChecklistItemCount /
            cardSummary.checklistItemCount) *
            100,
        )
      : 0;
  const hasDueDate = !!dueDate;
  const hasChecklist = cardSummary.checklistItemCount > 0;
  // An empty bar on every card is noise: show it once work has started.
  const showProgressBar = hasChecklist && (progress > 0 || isOngoing);
  const hasMeta =
    hasDueDate ||
    cardSummary.hasDescription ||
    cardSummary.hasComments ||
    cardSummary.attachmentCount > 0 ||
    postponedCount > 0 ||
    !!plannedAt ||
    isOngoing ||
    (hasChecklist && !showProgressBar) ||
    members.length > 0;

  // Kan Aurora: the project's hue (the first label) lights the card from its
  // top-left corner; a card with no label stays plain.
  const hue = toAppleHue(labels[0]?.colourCode);
  const isDone = status === "done";

  // The moment it's checked done, a green halo flashes once.
  const previousStatus = useRef(status);
  const [justDone, setJustDone] = useState(false);
  useEffect(() => {
    const wasDone = previousStatus.current === "done";
    previousStatus.current = status;
    if (wasDone || status !== "done") return;
    setJustDone(true);
    const timer = setTimeout(() => setJustDone(false), 900);
    return () => clearTimeout(timer);
  }, [status]);

  return (
    <div
      className={twMerge(
        "group/card relative isolate flex flex-col overflow-hidden rounded-concentric bg-surface-raised text-sm text-fg ring-1 shadow-card ring-separator transition-[box-shadow,opacity] duration-200 ring-inset hover:ring-separator-strong",
        isDone && !justDone && "opacity-60 hover:opacity-100",
        justDone && "animate-[card-done-halo_900ms_ease-out]",
      )}
    >
      {hue && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 opacity-[0.22] transition-opacity duration-200 group-hover/card:opacity-[0.34]"
          style={{ backgroundImage: hueGlow(hue) }}
        />
      )}
      {/* Ask Aurora about this card. A span, not a button: the card itself is
          a link, and this must neither follow it nor start a drag. */}
      <span
        role="button"
        tabIndex={0}
        title={t`Ask Aurora about this card`}
        aria-label={t`Ask Aurora about this card`}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          askAboutCard({ title, ticketNumber });
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          event.stopPropagation();
          askAboutCard({ title, ticketNumber });
        }}
        className="ask-mark-button absolute right-1.5 bottom-1.5 z-10 hidden h-[26px] w-[26px] cursor-pointer place-items-center rounded-[7px] opacity-0 transition-opacity duration-200 ease-out group-hover/card:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-blue-500 md:grid"
      >
        <AskMark />
      </span>
      <div className="flex flex-col gap-1.5 px-3 pt-2 pb-2">
        {(ticketNumber ?? status) && (
          <div className="flex h-4 items-center gap-1.5 text-[11px] text-light-900 dark:text-dark-900">
            {status && (
              <span title={getCardStatusLabel(status)} className="flex">
                {justDone ? (
                  <DrawnCheck className="h-3 w-3" />
                ) : (
                  <CardStatusDot status={status} />
                )}
                <span className="sr-only">{getCardStatusLabel(status)}</span>
              </span>
            )}
            {ticketNumber && <span>{ticketNumber}</span>}
          </div>
        )}

        <span
          className={twMerge(
            "leading-snug font-medium wrap-break-word",
            isDone && "line-through decoration-dark-800",
          )}
        >
          {title}
        </span>

        {labels.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {labels.map((label, index) => {
              const labelHue = toAppleHue(label.colourCode);
              return labelHue ? (
                // A chip filled with its hue; the name stays the text colour
                // so every hue reads.
                <span
                  key={index}
                  className="inline-flex h-[22px] items-center gap-1.5 rounded-full px-2 text-footnote font-medium text-fg ring-1 ring-separator-strong ring-inset"
                >
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: labelHue }}
                  />
                  {label.name}
                </span>
              ) : (
                <span
                  key={index}
                  className="inline-flex items-center gap-1 text-caption text-light-900 dark:text-dark-900"
                >
                  <LabelIcon colourCode={label.colourCode} />
                  {label.name}
                </span>
              );
            })}
          </div>
        )}

        {hasMeta && (
          <div className="flex items-center justify-between gap-2 text-light-900 dark:text-dark-900">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
              {dueDate && (
                <span
                  className={twMerge(
                    "inline-flex items-center gap-0.5",
                    isOverdue && "font-medium text-red-600 dark:text-red-400",
                  )}
                >
                  <HiOutlineClock className="h-3.5 w-3.5" />
                  {format(dueDate, showYear ? "d MMM yyyy" : "d MMM", {
                    locale: dateLocale,
                  })}
                </span>
              )}
              {plannedAt && (
                <span
                  className="flex items-center gap-1 text-accent"
                  title={t`Planned for ${format(plannedAt, "EEE d MMM, HH:mm", { locale: dateLocale })}`}
                >
                  <HiOutlineCalendarDays
                    className="h-3.5 w-3.5"
                    aria-hidden="true"
                  />
                  {format(plannedAt, "HH:mm", { locale: dateLocale })}
                </span>
              )}
              {isOngoing && (
                <span className="text-blue-700 dark:text-blue-300">
                  {t`Ongoing`}
                </span>
              )}
              {postponedCount > 0 && (
                <span
                  className={
                    postponedCount >= 4
                      ? "text-red-700 dark:text-red-300"
                      : "text-yellow-700 dark:text-yellow-300"
                  }
                  title={
                    postponedCount === 1
                      ? t`Postponed once`
                      : t`Postponed ${postponedCount} times`
                  }
                >
                  {t`postponed ${postponedCount}×`}
                </span>
              )}
              {cardSummary.hasDescription && (
                <HiBars3BottomLeft
                  className="h-3.5 w-3.5"
                  aria-label={t`Has a description`}
                />
              )}
              {cardSummary.hasComments && (
                <HiChatBubbleLeft
                  className="h-3.5 w-3.5"
                  aria-label={t`Has comments`}
                />
              )}
              {hasChecklist && !showProgressBar && (
                <span
                  className="inline-flex items-center gap-0.5 tabular-nums"
                  aria-label={t`Checklist progress`}
                >
                  <HiOutlineCheckCircle className="h-3.5 w-3.5" />
                  {cardSummary.completedChecklistItemCount}/
                  {cardSummary.checklistItemCount}
                </span>
              )}
              {cardSummary.attachmentCount > 0 && (
                <HiOutlinePaperClip
                  className="h-3.5 w-3.5"
                  aria-label={t`Has attachments`}
                />
              )}
            </div>
            {members.length > 0 && (
              <div className="isolate flex shrink-0 -space-x-1 overflow-hidden">
                {members.map(({ publicId, user, email, status, icon }) => (
                  <Avatar
                    key={publicId}
                    name={user?.name ?? ""}
                    email={user?.email ?? email}
                    imageUrl={
                      user?.image ? getAvatarUrl(user.image) : undefined
                    }
                    icon={icon}
                    size="xs"
                    paused={status === "paused"}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {showProgressBar && (
        <div className="flex items-center gap-2 px-3 pb-2">
          <div
            role="progressbar"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={t`Checklist progress`}
            className="h-[3px] flex-1 overflow-hidden rounded-full bg-separator-strong"
          >
            <div
              className={twMerge(
                "h-full rounded-full transition-[width]",
                progress === 100
                  ? "bg-success"
                  : isOngoing
                    ? "bg-accent-text"
                    : "bg-fg-tertiary",
              )}
              style={{
                width: `${progress}%`,
                // In progress, the bar takes the project's hue.
                ...(hue && progress < 100 ? { backgroundColor: hue } : {}),
              }}
            />
          </div>
          <span className="text-caption text-light-900 tabular-nums dark:text-dark-900">
            {cardSummary.completedChecklistItemCount}/
            {cardSummary.checklistItemCount}
          </span>
        </div>
      )}
    </div>
  );
};

export default Card;
