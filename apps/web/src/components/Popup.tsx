import { Transition } from "@headlessui/react";
import { t } from "@lingui/core/macro";
import { useEffect } from "react";
import {
  HiCheck,
  HiOutlineExclamationTriangle,
  HiXMark,
} from "react-icons/hi2";

import { usePopup } from "~/providers/popup";
import { twMerge } from "~/utils/twMerge";

/**
 * Notices drop in at the top centre as an island pill (black, or white in light mode), like the Dynamic
 * Island: a short fade in, so a done card still reads as a small win. They leave on their own after a few seconds.
 */
const Popup: React.FC = () => {
  const {
    isOpen,
    popupHeader,
    popupMessage,
    popupIcon,
    popupAction,
    popupKey,
    hidePopup,
  } = usePopup();

  // A notice with an action (Undo) stays a little longer, to be caught.
  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(
        () => {
          hidePopup();
        },
        popupAction ? 6000 : 4000,
      );

      return () => clearTimeout(timer);
    }
  }, [isOpen, hidePopup, popupAction, popupKey]);

  return (
    <div
      aria-live="assertive"
      className="pointer-events-none fixed inset-x-0 top-3 z-[80] flex justify-center px-4"
    >
      <Transition
        show={isOpen}
        enter="transition duration-200 ease-out motion-reduce:duration-0"
        enterFrom="-translate-y-2 opacity-0"
        enterTo="translate-y-0 opacity-100"
        leave="transition duration-200 ease-in motion-reduce:duration-0"
        leaveFrom="translate-y-0 opacity-100"
        leaveTo="-translate-y-2 opacity-0"
      >
        <div className="follows-theme island-surface pointer-events-auto flex max-w-[26rem] items-center gap-3 rounded-panel py-2.5 pr-2 pl-2.5 text-white ring-1 shadow-float ring-white/10">
          <span
            aria-hidden="true"
            className={twMerge(
              "flex h-8 w-8 shrink-0 items-center justify-center rounded-full motion-safe:animate-[popup-icon-pop_500ms_ease-out_120ms_both]",
              popupIcon === "error"
                ? "bg-red-500/20 text-red-300"
                : "bg-green-500 text-[#fff]",
            )}
          >
            {popupIcon === "error" ? (
              <HiOutlineExclamationTriangle className="h-4 w-4" />
            ) : (
              <HiCheck className="h-4 w-4" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] leading-tight font-semibold">
              {popupHeader}
            </p>
            {popupMessage && (
              <p className="mt-0.5 truncate text-xs text-white/60">
                {popupMessage}
              </p>
            )}
          </div>
          {popupAction && (
            <button
              type="button"
              onClick={() => {
                popupAction.onClick();
                hidePopup();
              }}
              className="h-7 shrink-0 rounded-full bg-white/15 px-3 text-[13px] font-semibold text-white transition-[background-color,transform] duration-150 ease-out hover:bg-white/25 active:scale-[0.97] motion-reduce:transition-none"
            >
              {popupAction.label}
            </button>
          )}
          <button
            type="button"
            onClick={hidePopup}
            aria-label={t`Close`}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white/50 hover:bg-white/10 hover:text-white"
          >
            <HiXMark className="h-4 w-4" />
          </button>
        </div>
      </Transition>
    </div>
  );
};

export default Popup;
