import type {
  CSSProperties,
  PointerEvent,
  KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  HiOutlineArrowsPointingIn,
  HiOutlineArrowsPointingOut,
  HiXMark,
} from "react-icons/hi2";

import {
  MAXIMIZE_OVERSHOOT,
  MaximizeProjection,
} from "~/components/MaximizeProjection";
import { useModal } from "~/providers/modal";
import { listenForCardClicks, ZOOM_MS, zoomFromCard } from "~/utils/cardZoom";
import { twMerge } from "~/utils/twMerge";
import CardView from "~/views/card";
import { readPlannerWidth } from "../planner/PlannerPanel";

/** The board URL with the card panel open on `cardPublicId`. */
export const cardDrawerQuery = (
  query: Record<string, string | string[] | undefined>,
  cardPublicId: string,
) => ({ ...query, cardId: cardPublicId });

const WIDTH_STORAGE_KEY = "kan:cardPanelWidth";
const MIN_WIDTH = 420;
// The board keeps at least this much room beside the panel.
const MIN_BOARD_WIDTH = 320;
// With the docked planner open too, the board (or calendar) between the two
// panels still needs room to be usable.
const MIN_BOARD_WIDTH_BESIDE_PLANNER = 480;
const KEYBOARD_STEP = 40;

const defaultWidth = () => Math.min(760, Math.round(window.innerWidth * 0.55));

/** Room the rest of the screen keeps: the board, and the planner if docked. */
const reservedWidth = (isPlannerDocked: boolean) =>
  isPlannerDocked
    ? readPlannerWidth() + MIN_BOARD_WIDTH_BESIDE_PLANNER
    : MIN_BOARD_WIDTH;

/** Never wider than this share of the window; past it, drag to expand. */
const MAX_PANEL_SHARE = 0.4;

const clampWidth = (width: number, reserved = MIN_BOARD_WIDTH) =>
  Math.round(
    Math.max(
      MIN_WIDTH,
      Math.min(
        width,
        window.innerWidth * MAX_PANEL_SHARE,
        window.innerWidth - reserved,
      ),
    ),
  );

const readStoredWidth = (reserved: number) => {
  try {
    const stored = Number(window.localStorage.getItem(WIDTH_STORAGE_KEY));
    return clampWidth(stored > 0 ? stored : defaultWidth(), reserved);
  } catch {
    return clampWidth(defaultWidth(), reserved);
  }
};

const storeWidth = (width: number) => {
  try {
    window.localStorage.setItem(WIDTH_STORAGE_KEY, String(width));
  } catch {
    // Private mode or blocked storage: the width just isn't remembered.
  }
};

/**
 * The card page in a floating panel docked beside the board: the board shrinks
 * and stays usable, so another card can be opened without closing this one.
 * Drag its left edge to resize it; the width is remembered. It reads the card
 * from the `cardId` query param, like the card page, so the back button closes
 * it and the URL can be shared. On narrow screens it covers the board.
 *
 * Not a Headless UI Dialog on purpose: that makes everything outside it inert,
 * and the card's menus (labels, members, lists) open in portals outside it.
 */
/** Expand (or fold back) and close, top right of the card panel or modal. */
function CardWindowButtons({
  isModal,
  onToggleModal,
  onClose,
}: {
  isModal: boolean;
  onToggleModal?: () => void;
  onClose: () => void;
}) {
  const buttonClass =
    "inline-flex h-7 w-7 items-center justify-center rounded-md text-light-800 transition-colors hover:bg-light-200 hover:text-light-1000 dark:text-dark-800 dark:hover:bg-dark-200 dark:hover:text-dark-1000";
  return (
    <div className="absolute top-2 right-2.5 z-10 flex items-center gap-0.5">
      {onToggleModal && (
        <button
          type="button"
          onClick={onToggleModal}
          aria-label={isModal ? t`Back to the side panel` : t`Expand the card`}
          title={isModal ? t`Back to the side panel (Esc)` : t`Expand the card`}
          className={buttonClass}
        >
          {isModal ? (
            <HiOutlineArrowsPointingIn className="h-4 w-4" />
          ) : (
            <HiOutlineArrowsPointingOut className="h-4 w-4" />
          )}
        </button>
      )}
      <button
        type="button"
        onClick={onClose}
        aria-label={t`Close card`}
        title={t`Close card`}
        className={buttonClass}
      >
        <HiXMark className="h-[18px] w-[18px]" />
      </button>
    </div>
  );
}

export function CardDrawer({
  isTemplate,
  dock = "right",
}: {
  isTemplate?: boolean;
  /**
   * "right": the far right, as usual. "planner": right beside the planner,
   * pushing the board to the far side; it slides in from the left and its
   * resize grip sits on its right edge.
   */
  dock?: "right" | "planner";
}) {
  const isBesidePlanner = dock === "planner";
  const router = useRouter();
  const { isOpen: isModalOpen } = useModal();
  const cardId =
    typeof router.query.cardId === "string" ? router.query.cardId : undefined;
  const isVisible = !!cardId;
  const reserved = reservedWidth(
    router.query.planner === "1" && router.query.plannerFull !== "1",
  );
  // Keeps the panel in the DOM while it slides closed.
  const [isMounted, setIsMounted] = useState(isVisible);
  const [isShown, setIsShown] = useState(false);
  const [width, setWidth] = useState<number | null>(null);
  const [isResizing, setIsResizing] = useState(false);
  const dragStart = useRef<{ x: number; width: number } | null>(null);
  // Full screen for a card is a centred modal, not a page: big enough to
  // read and write in, never the whole screen.
  const [isModal, setIsModal] = useState(false);
  useEffect(() => {
    if (!isVisible) setIsModal(false);
  }, [isVisible]);

  useEffect(() => {
    listenForCardClicks();
  }, []);

  // Opening from a card: the card grows into the panel ("growing"), then the
  // panel's content takes over ("landed"). Otherwise the panel slides in.
  const [zoom, setZoom] = useState<"none" | "growing" | "landed">("none");
  // Where the panel's surface will be once open, for the zoom to aim at.
  const panelTarget = (panelWidth: number) => {
    const top = 12;
    const height = window.innerHeight - top - 51;
    if (isBesidePlanner) {
      const planner = document
        .querySelector("[data-planner-panel]")
        ?.getBoundingClientRect();
      const left = (planner?.right ?? 0) + 12;
      return { left, top, width: panelWidth - 12, height };
    }
    return {
      left: window.innerWidth - panelWidth + 12,
      top,
      width: panelWidth - 24,
      height,
    };
  };

  useEffect(() => {
    if (isVisible) {
      const openWidth = width ?? readStoredWidth(reserved);
      setWidth((current) => current ?? openWidth);
      setIsMounted(true);
      const zoomed =
        !!cardId &&
        !isShown &&
        window.innerWidth >= 768 &&
        zoomFromCard(cardId, panelTarget(openWidth));
      setZoom(zoomed ? "growing" : "none");
      const frame = requestAnimationFrame(() => setIsShown(true));
      const landed = zoomed
        ? setTimeout(() => setZoom("landed"), ZOOM_MS)
        : undefined;
      return () => {
        cancelAnimationFrame(frame);
        clearTimeout(landed);
      };
    }
    setIsShown(false);
    setZoom("none");
    const timeout = setTimeout(() => setIsMounted(false), 280);
    return () => clearTimeout(timeout);
    // Only on opening and closing (and the room it has): not on every card
    // switch or width change while open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVisible, reserved]);

  // A smaller window, or the planner opening beside it, shouldn't leave the
  // board without room. The stored width comes back when there is room again.
  useEffect(() => {
    const fit = () =>
      setWidth((current) =>
        current === null ? null : readStoredWidth(reserved),
      );
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [reserved]);

  const close = useCallback(() => {
    const { cardId: _cardId, cardDock: _cardDock, ...query } = router.query;
    void router.push({ pathname: router.pathname, query }, undefined, {
      shallow: true,
      scroll: false,
    });
  }, [router]);

  useEffect(() => {
    if (!isVisible) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      // Esc closes an open modal or menu first.
      const menuOpen = document.querySelector(
        "[data-radix-popper-content-wrapper]",
      );
      if (isModalOpen || menuOpen) return;
      if (isModal) {
        setIsModal(false);
        return;
      }
      close();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isVisible, isModalOpen, close, isModal]);

  const startResize = (event: PointerEvent<HTMLDivElement>) => {
    if (width === null) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = { x: event.clientX, width };
    setIsResizing(true);
  };

  // Dragging on past the widest size projects the full-screen card; letting
  // go there opens the card's own page.
  const [wantsMaximize, setWantsMaximize] = useState(false);
  const resize = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragStart.current) return;
    // The panel is on the right: dragging left makes it wider.
    // On the right edge dragging left widens it; beside the planner, right.
    const raw = isBesidePlanner
      ? dragStart.current.width + event.clientX - dragStart.current.x
      : dragStart.current.width + dragStart.current.x - event.clientX;
    const next = clampWidth(raw, reserved);
    setWidth(next);
    setWantsMaximize(!isTemplate && raw - next > MAXIMIZE_OVERSHOOT);
  };

  const endResize = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragStart.current) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    dragStart.current = null;
    setIsResizing(false);
    if (wantsMaximize && cardId) {
      setWantsMaximize(false);
      setIsModal(true);
      return;
    }
    if (width !== null) storeWidth(width);
  };

  const resizeWithKeyboard = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (width === null) return;
    const step =
      event.key === (isBesidePlanner ? "ArrowRight" : "ArrowLeft")
        ? KEYBOARD_STEP
        : event.key === (isBesidePlanner ? "ArrowLeft" : "ArrowRight")
          ? -KEYBOARD_STEP
          : 0;
    if (!step) return;
    event.preventDefault();
    const next = clampWidth(width + step, reserved);
    setWidth(next);
    storeWidth(next);
  };

  if (!isMounted) return null;

  // As a modal, the panel gives its room back to the board.
  const openWidth = isShown && width !== null && !isModal ? width : 0;

  return (
    <aside
      aria-label={t`Card details`}
      style={{ "--card-panel-width": `${openWidth}px` } as CSSProperties}
      className={twMerge(
        "relative h-full shrink-0 overflow-hidden max-md:absolute max-md:inset-0 max-md:z-30 md:w-(--card-panel-width)",
        // Order in the row: planner, card (beside it), board, card (far right).
        isBesidePlanner ? "order-2" : "order-4",
        isShown ? "w-full" : "w-0",
        // Decelerates into place; no animation while dragging, so the edge
        // follows the pointer, nor for people who asked for less motion.
        !isResizing &&
          (isShown
            ? "transition-[width] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
            : "transition-[width] duration-[260ms] ease-[cubic-bezier(0.4,0,1,1)]"),
        "motion-reduce:transition-none",
        isResizing && "cursor-col-resize select-none",
      )}
    >
      <MaximizeProjection
        isVisible={isResizing && wantsMaximize}
        label={t`Release to expand the card`}
      />
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t`Resize card panel`}
        aria-valuenow={width ?? undefined}
        aria-valuemin={MIN_WIDTH}
        tabIndex={0}
        title={t`Drag to resize`}
        onPointerDown={startResize}
        onPointerMove={resize}
        onPointerUp={endResize}
        onPointerCancel={endResize}
        onKeyDown={resizeWithKeyboard}
        onDoubleClick={() => {
          const next = clampWidth(defaultWidth());
          setWidth(next);
          storeWidth(next);
        }}
        className={twMerge(
          "group/resize absolute inset-y-0 z-20 hidden w-3 cursor-col-resize justify-center focus-visible:outline-hidden md:flex",
          isBesidePlanner ? "right-0" : "left-0",
        )}
      >
        {/* The same grip as the planner's: a short pill, shown on hover. */}
        <span
          className={twMerge(
            "my-auto h-10 w-1 rounded-full bg-light-500 opacity-0 transition-opacity group-hover/resize:opacity-100 group-focus-visible/resize:opacity-100 dark:bg-dark-600",
            isResizing && "opacity-100",
          )}
        />
      </div>
      <div
        className={twMerge(
          "h-full w-screen pt-[calc(var(--titlebar-height,0px)+0.75rem)] pr-3 pb-[51px] pl-3 md:w-(--card-panel-width)",
          isBesidePlanner && "md:pr-0",
        )}
        // Fixed to the open width, so the content doesn't reflow while the
        // panel slides.
        style={
          width !== null
            ? ({ "--card-panel-width": `${width}px` } as CSSProperties)
            : undefined
        }
      >
        <section
          className={twMerge(
            // Solid near-black, like every panel but the island.
            "glass-panel relative flex h-full overflow-hidden rounded-panel",
            // The content glides in a little behind the opening space.
            "transition-[transform,opacity] motion-reduce:transition-none",
            // Under the growing card: hidden, then a quick cross-fade as the
            // card's copy fades out.
            zoom === "growing" && "translate-x-0 opacity-0 transition-none",
            zoom === "landed" &&
              "translate-x-0 opacity-100 duration-150 ease-out",
            zoom !== "none"
              ? ""
              : isShown
                ? "translate-x-0 opacity-100 delay-75 duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
                : twMerge(
                    "opacity-0 duration-[200ms] ease-[cubic-bezier(0.4,0,1,1)]",
                    isBesidePlanner ? "-translate-x-6" : "translate-x-6",
                  ),
          )}
        >
          {!isModal && (
            <>
              <CardWindowButtons
                isModal={false}
                onToggleModal={isTemplate ? undefined : () => setIsModal(true)}
                onClose={close}
              />
              {cardId && (
                <div className="flex min-w-0 flex-1 flex-col">
                  <CardView isTemplate={isTemplate} inPanel />
                </div>
              )}
            </>
          )}
        </section>
      </div>
      {isModal && cardId && (
        <div
          className="fixed inset-0 z-[65] flex items-center justify-center bg-black/60 p-6 motion-safe:animate-[card-modal-backdrop_200ms_ease-out]"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) setIsModal(false);
          }}
        >
          <section
            role="dialog"
            aria-label={t`Card details`}
            className="glass-panel relative flex h-[min(86vh,52rem)] w-[min(50rem,100%)] overflow-hidden rounded-panel motion-safe:animate-[card-modal-in_260ms_cubic-bezier(0.22,1,0.36,1)]"
          >
            <CardWindowButtons
              isModal
              onToggleModal={() => setIsModal(false)}
              onClose={close}
            />
            <div className="flex min-w-0 flex-1 flex-col">
              <CardView isTemplate={isTemplate} inPanel />
            </div>
          </section>
        </div>
      )}
    </aside>
  );
}
