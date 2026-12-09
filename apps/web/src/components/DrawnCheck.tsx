import { twMerge } from "~/utils/twMerge";

/**
 * A green disc whose tick draws itself, like Apple Pay's "Done": the disc
 * pops in, then the tick is drawn left to right. Still under reduced motion.
 */
export function DrawnCheck({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden="true"
      className={twMerge("h-4 w-4 shrink-0 overflow-visible", className)}
    >
      <circle
        cx="10"
        cy="10"
        r="10"
        className="origin-center animate-[check-disc_320ms_ease-out_both] fill-green-500 motion-reduce:animate-none"
      />
      <path
        d="M5.6 10.4 8.6 13.3 14.4 7"
        fill="none"
        stroke="#fff"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
        strokeDasharray="1"
        className="animate-[check-draw_340ms_cubic-bezier(0.65,0,0.35,1)_160ms_both] motion-reduce:animate-none"
      />
    </svg>
  );
}
