import type { ReactNode } from "react";
import { t } from "@lingui/core/macro";
import { HiOutlinePlusSmall, HiOutlineQueueList } from "react-icons/hi2";

import type { BoardActionsProps } from "./BoardDropdown";
import { useBoardActions } from "./BoardDropdown";
import { useCloseIslandActions } from "./IslandActions";

const rowClass =
  "flex w-full items-center gap-2.5 rounded-column px-2.5 py-2 text-left text-[13px] text-dark-1000 transition-colors hover:bg-dark-200 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent";

/**
 * What the board header used to hold, in the island's board box: the name
 * (editable), filters, new card and new list, then the "⋯" actions grouped.
 */
export function BoardActionsPanel({
  nameField,
  filters,
  onNewCard,
  onNewList,
  canCreateCard,
  canCreateList,
  boardActions,
}: {
  /** The board name input, wired to the board's form. */
  nameField: ReactNode;
  /** The filter button and its menu. */
  filters: ReactNode;
  onNewCard: () => void;
  onNewList: () => void;
  canCreateCard: boolean;
  canCreateList: boolean;
  boardActions: BoardActionsProps;
}) {
  const close = useCloseIslandActions();
  const { items, disabled } = useBoardActions(boardActions);
  // Each action closes the box before it runs (most open a modal).
  const run = (action: () => unknown) => () => {
    close();
    action();
  };

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1 rounded-column bg-dark-100 p-1">
        <div className="min-w-0 flex-1">{nameField}</div>
        {filters}
      </div>

      <div className="grid grid-cols-2 gap-1">
        <button
          type="button"
          onClick={run(onNewCard)}
          disabled={!canCreateCard}
          className={twButton}
        >
          <HiOutlinePlusSmall className="h-4 w-4" />
          {t`New card`}
        </button>
        <button
          type="button"
          onClick={run(onNewList)}
          disabled={!canCreateList}
          className={twButton}
        >
          <HiOutlineQueueList className="h-4 w-4" />
          {t`New list`}
        </button>
      </div>

      <ul className="mt-1 flex flex-col">
        {items.map((item, index) => {
          const previous = items[index - 1];
          const startsGroup = previous?.group !== item.group;
          return (
            <li key={item.label}>
              {startsGroup && item.group && (
                <p className="px-2.5 pt-2 pb-1 text-caption font-semibold tracking-[0.06em] text-dark-800 uppercase">
                  {item.group}
                </p>
              )}
              <button
                type="button"
                onClick={run(item.action)}
                disabled={disabled}
                className={rowClass}
              >
                <span className="text-dark-900">{item.icon}</span>
                {item.label}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const twButton =
  "flex items-center justify-center gap-1.5 rounded-column bg-dark-200 px-3 py-2 text-[13px] font-medium text-dark-1000 transition-colors hover:bg-dark-300 disabled:cursor-not-allowed disabled:opacity-40";
