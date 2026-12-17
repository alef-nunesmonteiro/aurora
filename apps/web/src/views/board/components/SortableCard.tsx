import Link from "next/link";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import type { CardDragData } from "../dnd/types";
import type { BoardCard } from "../types";
import CardReviewButtons from "~/components/CardReviewButtons";
import CardPreview from "./CardPreview";

interface SortableCardProps {
  card: BoardCard;
  listPublicId: string;
  cardPrefix: string;
  cardHref: string;
  canEditCard: boolean;
  /** Opens the card in the drawer on a plain click; modifier clicks follow the link. */
  onOpen?: (cardPublicId: string) => void;
}

export default function SortableCard({
  card,
  listPublicId,
  cardPrefix,
  cardHref,
  canEditCard,
  onOpen,
}: SortableCardProps) {
  const isPlaceholder = card.publicId.startsWith("PLACEHOLDER");

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: card.publicId,
    data: { type: "CARD", listPublicId } satisfies CardDragData,
    disabled: !canEditCard || isPlaceholder,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0 : 1,
  };

  return (
    <Link
      data-board-draggable
      data-card-id={card.publicId}
      data-card-zoom={card.publicId}
      onClick={(e) => {
        if (isPlaceholder) {
          e.preventDefault();
          return;
        }
        const plainClick =
          e.button === 0 &&
          !e.metaKey &&
          !e.ctrlKey &&
          !e.shiftKey &&
          !e.altKey;
        if (onOpen && plainClick) {
          e.preventDefault();
          onOpen(card.publicId);
        }
      }}
      href={cardHref}
      className={`group/card relative mb-2 flex flex-col ${
        isPlaceholder ? "pointer-events-none" : ""
      } ${
        canEditCard && !isPlaceholder && isDragging
          ? "cursor-grabbing"
          : "cursor-pointer"
      }`}
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
    >
      <CardPreview card={card} cardPrefix={cardPrefix} />
      {canEditCard && !isPlaceholder && !isDragging && (
        <CardReviewButtons
          compact
          cardPublicId={card.publicId}
          cardTitle={card.title}
          status={card.status}
          // On hover, in a pill over the card so they read as buttons; always
          // on where there is no hover (touch).
          className="absolute top-1 right-1 rounded-full bg-light-50/95 p-0.5 opacity-0 shadow-sm ring-1 ring-light-300 transition-opacity group-hover/card:opacity-100 focus-within:opacity-100 dark:bg-dark-100/95 dark:ring-dark-300 [@media(hover:none)]:opacity-100"
        />
      )}
    </Link>
  );
}
