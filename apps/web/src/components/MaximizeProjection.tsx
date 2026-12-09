import { HiOutlineArrowsPointingOut } from "react-icons/hi2";

import { twMerge } from "~/utils/twMerge";

/** How far past a panel's widest size the drag must go to mean "maximize". */
export const MAXIMIZE_OVERSHOOT = 80;

/**
 * A projection of the full-screen layout, shown while a panel's resize drag
 * runs past its limit: letting go there maximizes it.
 */
export function MaximizeProjection({
  isVisible,
  label,
}: {
  isVisible: boolean;
  label: string;
}) {
  return (
    <div
      aria-hidden={!isVisible}
      className={twMerge(
        "pointer-events-none fixed inset-3 z-[60] flex items-center justify-center rounded-panel bg-blue-500/10 ring-2 ring-blue-400/70 backdrop-brightness-90 transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none",
        isVisible ? "scale-100 opacity-100" : "scale-[0.98] opacity-0",
      )}
    >
      <span className="flex items-center gap-2 rounded-full bg-black/80 px-4 py-2 text-sm font-medium text-white">
        <HiOutlineArrowsPointingOut className="h-4 w-4" />
        {label}
      </span>
    </div>
  );
}
