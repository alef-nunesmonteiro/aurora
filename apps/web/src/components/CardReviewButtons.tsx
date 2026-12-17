import type { MouseEvent, PointerEvent, ReactNode } from "react";
import { t } from "@lingui/core/macro";
import {
  HiOutlineArrowUturnRight,
  HiOutlineCheck,
  HiOutlineTrash,
} from "react-icons/hi2";

import { useCardArchive } from "~/hooks/useCardArchive";
import { useCardReview } from "~/hooks/useCardReview";
import { useModal } from "~/providers/modal";
import { twMerge } from "~/utils/twMerge";

const ReviewButton = ({
  label,
  onClick,
  disabled,
  compact,
  className,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  compact: boolean;
  className: string;
  children: ReactNode;
}) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    disabled={disabled}
    // Cards sit inside a link and a drag handle: keep the click to ourselves.
    onPointerDown={(e: PointerEvent) => e.stopPropagation()}
    onClick={(e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      onClick();
    }}
    className={twMerge(
      "inline-flex items-center justify-center rounded-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50",
      // 24px hit area even when the icon is small.
      compact
        ? "h-6 w-6 rounded-full text-light-900 dark:text-dark-900"
        : "h-7 w-7 text-light-900 dark:text-dark-900",
      className,
    )}
  >
    {children}
  </button>
);

/**
 * Done · Postpone · Cancel. Postpone and cancel open the POSTPONE_CARD and
 * CANCEL_CARD modals, which the page renders.
 */
export default function CardReviewButtons({
  cardPublicId,
  cardTitle,
  status,
  compact = false,
  className,
}: {
  cardPublicId: string;
  /** A delivered card shows that it is, instead of offering it again. */
  status?: "pending" | "doing" | "done";
  /** Shown in the island when it's done. */
  cardTitle?: string;
  /** Smaller, muted icons for the card face on the board. */
  compact?: boolean;
  className?: string;
}) {
  const { openModal } = useModal();
  const { archive } = useCardArchive();
  const { complete } = useCardReview();
  const iconClassName = compact ? "h-3.5 w-3.5" : "h-4 w-4";

  if (status === "done")
    return (
      <div className={twMerge("flex items-center", className)}>
        <span
          role="status"
          className={twMerge(
            "inline-flex items-center gap-1 rounded-xs px-1.5 font-semibold text-[#1f9e44] dark:text-[#30d158]",
            compact ? "h-6 text-[11px]" : "h-7 text-xs",
          )}
        >
          <HiOutlineCheck className={iconClassName} />
          {t({ message: "Delivered", context: "one card" })}
        </span>
      </div>
    );

  return (
    <div className={twMerge("flex items-center gap-0.5", className)}>
      <ReviewButton
        label={t`Done`}
        onClick={() => complete.mutate({ cardPublicId, title: cardTitle })}
        disabled={complete.isPending}
        compact={compact}
        className="hover:bg-green-100 hover:text-green-700 dark:hover:bg-green-500/15 dark:hover:text-green-300"
      >
        <HiOutlineCheck className={iconClassName} />
      </ReviewButton>
      <ReviewButton
        label={t`Postpone`}
        onClick={() => openModal("POSTPONE_CARD", cardPublicId)}
        compact={compact}
        className="hover:bg-yellow-100 hover:text-yellow-800 dark:hover:bg-yellow-500/15 dark:hover:text-yellow-300"
      >
        <HiOutlineArrowUturnRight className={iconClassName} />
      </ReviewButton>
      <ReviewButton
        label={t`Delete card`}
        onClick={() => archive.mutate({ cardPublicId })}
        disabled={archive.isPending}
        compact={compact}
        className="hover:bg-red-100 hover:text-red-700 dark:hover:bg-red-500/15 dark:hover:text-red-300"
      >
        <HiOutlineTrash className={iconClassName} />
      </ReviewButton>
    </div>
  );
}
