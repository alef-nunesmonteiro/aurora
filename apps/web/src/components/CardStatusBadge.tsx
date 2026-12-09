import type { CardStatus } from "~/utils/cardStatus";
import { getCardStatusLabel } from "~/utils/cardStatus";
import { twMerge } from "~/utils/twMerge";

// Pending light red · Doing yellow · Done green.
const STATUS_STYLES: Record<CardStatus, string> = {
  pending:
    "bg-red-100 text-red-700 ring-red-200 dark:bg-red-500/15 dark:text-red-300 dark:ring-red-500/30",
  doing:
    "bg-yellow-100 text-yellow-800 ring-yellow-300 dark:bg-yellow-500/15 dark:text-yellow-300 dark:ring-yellow-500/30",
  done: "bg-green-100 text-green-700 ring-green-200 dark:bg-green-500/15 dark:text-green-300 dark:ring-green-500/30",
};

const DOT_STYLES: Record<CardStatus, string> = {
  pending: "bg-red-400",
  doing: "bg-yellow-400",
  done: "bg-green-500",
};

// In the planner red is the now line's alone, so pending turns grey there.
const QUIET_DOT_STYLES: Record<CardStatus, string> = {
  pending: "bg-light-700 dark:bg-dark-700",
  doing: "bg-yellow-400",
  done: "bg-green-500",
};

export const CardStatusDot = ({
  status,
  quiet = false,
}: {
  status: CardStatus;
  /** Pending in grey instead of red, where red means something else. */
  quiet?: boolean;
}) => (
  <span
    aria-hidden="true"
    className={twMerge(
      "inline-block h-2 w-2 rounded-full",
      (quiet ? QUIET_DOT_STYLES : DOT_STYLES)[status],
    )}
  />
);

const CardStatusBadge = ({
  status,
  className,
}: {
  status: CardStatus;
  className?: string;
}) => (
  <span
    className={twMerge(
      "inline-flex w-fit items-center gap-x-1 rounded-full px-2 py-0.5 text-caption font-medium ring-1 ring-inset",
      STATUS_STYLES[status],
      className,
    )}
  >
    <CardStatusDot status={status} />
    {getCardStatusLabel(status)}
  </span>
);

export default CardStatusBadge;
