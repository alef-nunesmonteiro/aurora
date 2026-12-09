import type { DragEndEvent } from "@dnd-kit/core";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { t } from "@lingui/core/macro";
import { useEffect, useState } from "react";
import { HiBars2, HiCheck } from "react-icons/hi2";

import { useUpdateChecklistItem } from "@kan/api-client/hooks";

import type { PlannerCard } from "./plannerUtils";
import { usePopup } from "~/providers/popup";
import { useBoardCache } from "~/utils/boardCache";
import { twMerge } from "~/utils/twMerge";

type Checklist = PlannerCard["checklists"][number];
type Item = Checklist["items"][number];

function SubtaskRow({
  item,
  canEdit,
  onToggle,
}: {
  item: Item;
  canEdit: boolean;
  onToggle: (item: Item) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.publicId, disabled: !canEdit });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={twMerge(
        "group/subtask flex items-start gap-1.5 rounded-xs py-1 pr-1.5 pl-0.5",
        isDragging
          ? "z-10 bg-light-200 shadow-md dark:bg-dark-300"
          : "hover:bg-light-200/70 dark:hover:bg-dark-300/60",
      )}
    >
      {canEdit && (
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={t`Reorder ${item.title}`}
          className="mt-0.5 flex h-4 w-4 shrink-0 cursor-grab items-center justify-center text-light-700 opacity-0 group-hover/subtask:opacity-100 focus-visible:opacity-100 active:cursor-grabbing dark:text-dark-700"
        >
          <HiBars2 className="h-3.5 w-3.5" />
        </button>
      )}
      <button
        type="button"
        role="checkbox"
        aria-checked={item.completed}
        aria-label={item.title}
        disabled={!canEdit}
        onClick={() => onToggle(item)}
        className={twMerge(
          "mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-xs ring-1 ring-light-600 dark:ring-dark-600",
          item.completed &&
            "bg-blue-600 text-white ring-blue-600 dark:bg-blue-500 dark:ring-blue-500",
        )}
      >
        {item.completed && <HiCheck className="h-2.5 w-2.5" />}
      </button>
      <span
        className={twMerge(
          "min-w-0 flex-1 text-[11px] leading-snug text-neutral-900 dark:text-dark-1000",
          item.completed && "text-light-800 line-through dark:text-dark-800",
        )}
      >
        {item.title}
      </span>
    </li>
  );
}

function SortableChecklist({
  checklist,
  showName,
  canEdit,
  onToggle,
  onMove,
}: {
  checklist: Checklist;
  showName: boolean;
  canEdit: boolean;
  onToggle: (item: Item) => void;
  onMove: (item: Item, index: number) => void;
}) {
  const sorted = [...checklist.items].sort((a, b) => a.index - b.index);
  // Local order, so a drop shows at once while the server catches up.
  const [order, setOrder] = useState(sorted);
  const signature = sorted
    .map((item) => `${item.publicId}:${item.index}:${item.completed}`)
    .join();
  useEffect(() => {
    setOrder(sorted);
    // The signature stands in for the items' content.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 3 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = order.findIndex((item) => item.publicId === active.id);
    const to = order.findIndex((item) => item.publicId === over.id);
    const moved = order[from];
    if (from < 0 || to < 0 || !moved) return;
    setOrder(arrayMove(order, from, to));
    onMove(moved, to);
  };

  return (
    <div>
      {showName && (
        <p className="px-1 pt-1 pb-0.5 text-caption font-medium text-light-800 dark:text-dark-800">
          {checklist.name}
        </p>
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={order.map((item) => item.publicId)}
          strategy={verticalListSortingStrategy}
        >
          <ol className="space-y-px">
            {order.map((item) => (
              <SubtaskRow
                key={item.publicId}
                item={item}
                canEdit={canEdit}
                onToggle={onToggle}
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
    </div>
  );
}

/**
 * A planner card's subtasks (its checklists), in priority order. Drag the
 * handle to reprioritise; tick the box to complete one.
 */
export function SubtaskList({
  card,
  canEdit,
  onChanged,
}: {
  /** Anything with checklists: a board card or the card's own detail. */
  card: { checklists: Checklist[] };
  canEdit: boolean;
  /** Called after a change lands, for views that hold their own copy. */
  onChanged?: () => void;
}) {
  const boardCache = useBoardCache();
  const { showPopup } = usePopup();
  const updateItem = useUpdateChecklistItem({
    mutation: {
      onSettled: () => {
        void boardCache.invalidate();
        onChanged?.();
      },
      onError: () =>
        showPopup({
          header: t`Unable to update the subtask`,
          message: t`Please try again.`,
          icon: "error",
        }),
    },
  });

  const checklists = [...card.checklists]
    .filter((checklist) => checklist.items.length > 0)
    .sort((a, b) => a.index - b.index);

  if (checklists.length === 0) {
    return (
      <p className="px-1 py-1 text-[11px] text-light-800 dark:text-dark-800">
        {t`No subtasks. Add a checklist in the card.`}
      </p>
    );
  }

  return (
    <div className="space-y-1.5">
      {checklists.map((checklist) => (
        <SortableChecklist
          key={checklist.publicId}
          checklist={checklist}
          showName={checklists.length > 1}
          canEdit={canEdit}
          onToggle={(item) =>
            updateItem.mutate({
              checklistItemPublicId: item.publicId,
              data: { completed: !item.completed },
            })
          }
          onMove={(item, index) =>
            updateItem.mutate({
              checklistItemPublicId: item.publicId,
              data: { index },
            })
          }
        />
      ))}
    </div>
  );
}
