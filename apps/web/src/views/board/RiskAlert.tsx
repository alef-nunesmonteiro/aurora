import { HiOutlineExclamationTriangle } from "react-icons/hi2";

import type { RiskLevel, RiskReason } from "./risk";
import { withAlpha } from "~/utils/projectHue";
import { twMerge } from "~/utils/twMerge";
import { RISK_COLOUR } from "./risk";

/**
 * A risk alert: a tinted pill with the reasons, red when it is already
 * slipping, orange when it will unless something changes.
 */
export function RiskAlert({
  level,
  reasons,
  className,
}: {
  level: RiskLevel;
  reasons: RiskReason[];
  className?: string;
}) {
  const colour = RISK_COLOUR[level];
  return (
    <p
      role="status"
      className={twMerge(
        "flex items-start gap-1.5 rounded-block px-2.5 py-1.5 text-xs leading-snug font-medium",
        className,
      )}
      style={{ backgroundColor: withAlpha(colour, 0.14), color: colour }}
    >
      <HiOutlineExclamationTriangle
        aria-hidden="true"
        className="mt-px h-3.5 w-3.5 shrink-0"
      />
      <span>{reasons.map((reason) => reason.label).join(" · ")}</span>
    </p>
  );
}

/** Just the triangle, for tight spots: the reasons go in its tooltip. */
export function RiskMark({
  level,
  reasons,
  className,
}: {
  level: RiskLevel;
  reasons: RiskReason[];
  className?: string;
}) {
  const label = reasons.map((reason) => reason.label).join(" · ");
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={twMerge(
        "inline-grid h-4 w-4 shrink-0 place-items-center rounded-full",
        className,
      )}
      style={{
        backgroundColor: withAlpha(RISK_COLOUR[level], 0.18),
        color: RISK_COLOUR[level],
      }}
    >
      <HiOutlineExclamationTriangle
        aria-hidden="true"
        className="h-2.5 w-2.5"
      />
    </span>
  );
}
