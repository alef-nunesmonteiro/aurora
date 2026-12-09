import { t } from "@lingui/core/macro";
import { useEffect, useRef, useState } from "react";
import { HiOutlineBolt } from "react-icons/hi2";

import { LockInPicker } from "~/components/LockInOverlay";
import { useLockIn } from "~/utils/lockIn";
import { twMerge } from "~/utils/twMerge";

/**
 * The project's Lock-in pill, with its usual time picker. `size` "large" is
 * the Now card's main action; "small" sits on a delivery row.
 */
export function LockInLauncher({
  cardPublicId,
  size = "large",
}: {
  cardPublicId: string;
  size?: "large" | "small";
}) {
  const { session } = useLockIn();
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const isRunning = session?.cardPublicId === cardPublicId;

  useEffect(() => {
    if (!isOpen) return;
    const close = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setIsOpen(false);
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [isOpen]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        disabled={!!session}
        aria-expanded={isOpen}
        title={t`Lock in on this card`}
        className={twMerge(
          "inline-flex w-full items-center justify-center gap-2 rounded-block bg-blue-500/15 font-semibold text-blue-300 transition-colors hover:bg-blue-500/25 disabled:cursor-default disabled:opacity-60",
          size === "large" ? "h-[34px] text-[13px]" : "h-7 px-3 text-xs",
        )}
      >
        <HiOutlineBolt
          className={size === "large" ? "h-4 w-4" : "h-3.5 w-3.5"}
        />
        {isRunning ? t`Lock-in running` : t`Lock-in`}
      </button>
      {isOpen && (
        <div className="absolute top-full right-0 z-30 mt-2 w-60 rounded-column bg-dark-200 shadow-lg ring-1 ring-dark-400">
          <LockInPicker
            cardPublicId={cardPublicId}
            onStarted={() => setIsOpen(false)}
          />
        </div>
      )}
    </div>
  );
}
