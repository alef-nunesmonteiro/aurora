import { t } from "@lingui/core/macro";
import { HiOutlinePlus, HiOutlineXMark } from "react-icons/hi2";

import { twMerge } from "~/utils/twMerge";

export interface TabSummary {
  key: string;
  title: string;
  busy: boolean;
  queued: boolean;
  /** A change it proposed waits for the user's answer. */
  needsYou: boolean;
}

/**
 * The open conversations, one tab each. A tab shows whether its answer is
 * running, waiting in line for the local model, or waiting for you; the ×
 * is its own button, so the keyboard reaches it.
 */
export function ConversationTabs({
  tabs,
  activeKey,
  max,
  onSelect,
  onClose,
  onNew,
}: {
  tabs: TabSummary[];
  activeKey: string | null;
  max: number;
  onSelect: (key: string) => void;
  onClose: (key: string) => void;
  onNew: () => void;
}) {
  if (!tabs.length) return null;
  const full = tabs.length >= max;
  return (
    <nav
      aria-label={t`Open conversations`}
      className="flex [scrollbar-width:none] gap-1 overflow-x-auto px-3 pb-2"
    >
      {tabs.map((tab) => {
        const on = tab.key === activeKey;
        const state = tab.busy
          ? t`answering`
          : tab.queued
            ? t`in line`
            : tab.needsYou && !on
              ? t`needs you`
              : null;
        return (
          <div
            key={tab.key}
            className={twMerge(
              "inline-flex h-[30px] max-w-[11.5rem] flex-none items-center rounded-full bg-(--isl-row)",
              on && "bg-(--isl-hover) shadow-[inset_0_0_0_1px_var(--isl-sep)]",
            )}
          >
            <button
              type="button"
              onClick={() => onSelect(tab.key)}
              aria-current={on ? "page" : undefined}
              aria-label={state ? `${tab.title}, ${state}` : tab.title}
              className={twMerge(
                "inline-flex h-full min-w-0 items-center gap-1.5 pr-1 pl-2.5 text-xs font-medium text-(--isl-fg2)",
                on && "text-(--isl-fg)",
              )}
            >
              {tab.busy ? (
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 flex-none animate-spin rounded-full border-[1.5px] border-(--isl-sep) border-t-(--isl-fg2) motion-reduce:animate-none"
                />
              ) : tab.queued ? (
                <span className="flex-none text-[10.5px] text-(--isl-fg3)">
                  {t`in line`}
                </span>
              ) : tab.needsYou && !on ? (
                <span className="flex-none rounded-full bg-[#ffd60a] px-1.5 text-[10.5px] font-semibold text-black">
                  {t`needs you`}
                </span>
              ) : (
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 flex-none rounded-full bg-[#30d158]"
                />
              )}
              <span className="truncate">{tab.title}</span>
            </button>
            <button
              type="button"
              onClick={() => onClose(tab.key)}
              aria-label={t`Close ${tab.title}`}
              title={t`Close`}
              className="mr-[3px] grid h-6 w-6 flex-none place-items-center rounded-full text-(--isl-fg3) transition-colors hover:bg-(--isl-sep) hover:text-(--isl-fg)"
            >
              <HiOutlineXMark className="h-3 w-3" />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        onClick={onNew}
        disabled={full}
        title={
          full
            ? t`Up to ${max} conversations open. Close one to start another.`
            : t`New conversation`
        }
        aria-label={
          full ? t`New conversation, up to ${max} open` : t`New conversation`
        }
        className="grid h-[30px] w-[30px] flex-none place-items-center rounded-full bg-(--isl-row) text-(--isl-fg2) transition-colors hover:text-(--isl-fg) disabled:cursor-default disabled:opacity-50"
      >
        <HiOutlinePlus className="h-4 w-4" />
      </button>
    </nav>
  );
}
