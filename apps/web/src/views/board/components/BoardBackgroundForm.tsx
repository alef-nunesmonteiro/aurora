import { t } from "@lingui/core/macro";
import { useState } from "react";
import { HiCheck } from "react-icons/hi2";

import { useUpdateBoard } from "@kan/api-client/hooks";

import type { BoardBackground } from "~/utils/boardBackgrounds";
import SpaceScene, { DayMesh } from "~/components/SpaceScene";
import {
  setSpaceMotionPaused,
  useSpaceMotionPaused,
} from "~/hooks/useSpaceMotionPaused";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import {
  backgroundPreview,
  boardBackgroundLabel,
  dayMeshPalettes,
  DYNAMIC_BACKGROUNDS,
  FIXED_BACKGROUNDS,
  GRADIENT_BACKGROUNDS,
  isAnimatedBackground,
  WAVE_BACKGROUNDS,
} from "~/utils/boardBackgrounds";
import { useBoardCache } from "~/utils/boardCache";
import { twMerge } from "~/utils/twMerge";

/**
 * Pick what sits behind the board: backdrops that shift with the time of
 * day, or ones that stay fixed.
 */
export function BoardBackgroundForm({
  boardPublicId,
  current,
}: {
  boardPublicId: string;
  current: BoardBackground | null;
}) {
  const { closeModal } = useModal();
  const { showPopup } = usePopup();
  const boardCache = useBoardCache();

  const updateBoard = useUpdateBoard({
    mutation: {
      onSuccess: () => void boardCache.invalidate(boardPublicId),
      onError: () =>
        showPopup({
          header: t`Unable to change the background`,
          message: t`Please try again.`,
          icon: "error",
        }),
    },
  });

  const motionPaused = useSpaceMotionPaused();
  // The live swatch under the pointer or focus ("aurora" is the default).
  const [previewing, setPreviewing] = useState<string | null>(null);

  const selected = updateBoard.isPending
    ? (updateBoard.variables.data.background ?? null)
    : current;

  const swatch = (value: BoardBackground | null) => {
    const isSelected = value === selected;
    const key = value ?? "aurora";
    const animated = isAnimatedBackground(value) ? value : null;
    const dayMesh = dayMeshPalettes(value);
    const isLive = !!animated || !!dayMesh;
    return (
      <button
        key={key}
        type="button"
        role="radio"
        aria-checked={isSelected}
        onClick={() =>
          updateBoard.mutate({ boardPublicId, data: { background: value } })
        }
        // Only the swatch under the pointer or focus moves.
        onMouseEnter={() => isLive && setPreviewing(key)}
        onMouseLeave={() => setPreviewing(null)}
        onFocus={() => isLive && setPreviewing(key)}
        onBlur={() => setPreviewing(null)}
        className="group flex flex-col items-start gap-1.5 text-left"
      >
        <span
          className={twMerge(
            "relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-card ring-1 ring-black/10 transition-shadow group-hover:ring-2 group-hover:ring-light-700 dark:ring-white/10 dark:group-hover:ring-dark-700",
            isSelected &&
              "ring-2 ring-blue-500 group-hover:ring-blue-500 dark:ring-blue-400 dark:group-hover:ring-blue-400",
          )}
          style={
            isAnimatedBackground(value)
              ? undefined
              : { backgroundImage: backgroundPreview(value) }
          }
        >
          {animated && (
            <SpaceScene scene={animated} paused={previewing !== key} />
          )}
          {/* Day-following meshes preview their dusk palette. */}
          {dayMesh && (
            <DayMesh
              palettes={dayMesh}
              phase="dusk"
              paused={previewing !== key}
            />
          )}
          {isSelected && (
            <span className="relative flex h-6 w-6 items-center justify-center rounded-full bg-white/90 text-neutral-900">
              <HiCheck className="h-4 w-4" />
            </span>
          )}
        </span>
        <span className="text-xs text-neutral-900 dark:text-dark-1000">
          {boardBackgroundLabel(value)}
        </span>
      </button>
    );
  };

  return (
    // Scrolls inside, so the title and "Done" stay on screen at any height.
    <div className="flex max-h-[calc(88vh-2rem)] flex-col">
      <h2 className="px-5 pt-5 pb-1 text-base font-semibold text-neutral-900 dark:text-dark-1000">
        {t`Board background`}
      </h2>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-1">
        <div className="mt-3 flex items-center justify-between gap-3">
          <h3 className="text-xs font-medium text-light-900 dark:text-dark-900">
            {t`In motion`}
          </h3>
          <button
            type="button"
            role="switch"
            aria-checked={motionPaused}
            onClick={() => setSpaceMotionPaused(!motionPaused)}
            className="flex items-center gap-2 rounded-full py-0.5 pr-0.5 pl-2 text-xs text-light-900 hover:text-neutral-900 dark:text-dark-900 dark:hover:text-dark-1000"
          >
            {t`Pause motion`}
            <span
              className={twMerge(
                "relative h-4 w-7 rounded-full bg-light-400 transition-colors dark:bg-dark-400",
                motionPaused && "bg-blue-500 dark:bg-blue-500",
              )}
            >
              <span
                className={twMerge(
                  "absolute top-0.5 left-0.5 h-3 w-3 rounded-full bg-white shadow-sm transition-transform",
                  motionPaused && "translate-x-3",
                )}
              />
            </span>
          </button>
        </div>
        <div
          role="radiogroup"
          aria-label={t`In motion`}
          className="mt-2 grid grid-cols-4 gap-3"
        >
          {GRADIENT_BACKGROUNDS.map((value) => swatch(value))}
        </div>

        <h3 className="mt-5 text-xs font-medium text-light-900 dark:text-dark-900">
          {t`Waves`}
        </h3>
        <div
          role="radiogroup"
          aria-label={t`Waves`}
          className="mt-2 grid grid-cols-4 gap-3"
        >
          {WAVE_BACKGROUNDS.map((value) => swatch(value))}
        </div>

        <h3 className="mt-5 text-xs font-medium text-light-900 dark:text-dark-900">
          {t`Follow the time of day`}
        </h3>
        <div
          role="radiogroup"
          aria-label={t`Follow the time of day`}
          className="mt-2 grid grid-cols-5 gap-3"
        >
          {[null, ...DYNAMIC_BACKGROUNDS].map((value) => swatch(value))}
        </div>

        <h3 className="mt-5 text-xs font-medium text-light-900 dark:text-dark-900">
          {t`Fixed`}
        </h3>
        <div
          role="radiogroup"
          aria-label={t`Fixed`}
          className="mt-2 grid grid-cols-5 gap-3"
        >
          {FIXED_BACKGROUNDS.map((value) => swatch(value))}
        </div>
      </div>

      <div className="flex justify-end border-t border-light-300 px-5 py-3 dark:border-dark-300">
        <button
          type="button"
          onClick={closeModal}
          className="rounded-full px-4 py-1.5 text-sm font-medium text-neutral-900 hover:bg-light-200 dark:text-dark-1000 dark:hover:bg-dark-200"
        >
          {t`Done`}
        </button>
      </div>
    </div>
  );
}
