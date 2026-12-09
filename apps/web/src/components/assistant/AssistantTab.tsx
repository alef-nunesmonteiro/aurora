import { t } from "@lingui/core/macro";
import { useState } from "react";

import { twMerge } from "~/utils/twMerge";
import { AssistantLogo } from "./AssistantLogo";

/**
 * The handle: a tab drawn as one shape with the screen edge bending into it,
 * so its curves stay crisp and never come apart. It rests mostly off screen
 * with a grip showing, and slides out on hover or focus to show the logo,
 * whose eyes wake up. It only slides; it never stretches.
 */
export function AssistantTab({
  hidden,
  notify = false,
  onOpen,
}: {
  hidden: boolean;
  /** A reply is waiting: it stays out and Aurora hops until opened. */
  notify?: boolean;
  onOpen: () => void;
}) {
  const [hovered, setAwake] = useState(false);
  const awake = hovered || notify;
  return (
    <button
      type="button"
      data-tour="assistant"
      onClick={onOpen}
      onMouseEnter={() => setAwake(true)}
      onMouseLeave={() => setAwake(false)}
      onFocus={() => setAwake(true)}
      onBlur={() => setAwake(false)}
      aria-label={
        notify
          ? t`Aurora replied. Open the assistant`
          : t`Open the assistant (Ctrl+J)`
      }
      title={t`Talk to Aurora (Ctrl+J)`}
      tabIndex={hidden ? -1 : 0}
      // The island's colours, but no box of its own: the shape below is it.
      style={{ backgroundColor: "transparent" }}
      className={twMerge(
        "assistant-isl group fixed top-1/2 right-0 z-30 -mt-16 hidden h-32 w-14 outline-none md:block",
        "transition-[translate,opacity] duration-[280ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none",
        awake ? "translate-x-0" : "translate-x-[42px]",
        hidden && "pointer-events-none opacity-0",
      )}
    >
      <svg
        viewBox="0 0 56 128"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="absolute inset-0 h-full w-full overflow-visible drop-shadow-[-6px_0_14px_rgba(0,0,0,0.35)]"
      >
        <path
          fill="var(--isl)"
          d="M56 0 C56 22 50 30 34 30 L22 30 C10 30 0 38 0 50 L0 78 C0 90 10 98 22 98 L34 98 C50 98 56 106 56 128 Z"
        />
      </svg>
      <span
        aria-hidden="true"
        className={twMerge(
          "absolute top-1/2 left-1 -mt-2.5 h-5 w-0.5 rounded-sm bg-(--isl-sep) transition-opacity duration-150",
          awake && "opacity-0",
        )}
      />
      <span
        className={twMerge(
          "absolute top-1/2 left-[13px] -mt-[15px] flex opacity-0 transition-opacity duration-200 ease-out",
          awake && "opacity-100",
        )}
      >
        <AssistantLogo
          className="h-[30px] w-[30px]"
          alive={awake}
          bounce={notify}
        />
      </span>
    </button>
  );
}
