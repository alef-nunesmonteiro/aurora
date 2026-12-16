import { t } from "@lingui/core/macro";
import { useMutation } from "@tanstack/react-query";

import {
  cancelCard,
  completeCard,
  getCard,
  postponeCard,
  updateCard,
} from "@kan/api-client/hooks";

import { usePopup } from "~/providers/popup";
import { useBoardCache } from "~/utils/boardCache";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";
import { celebrate } from "~/utils/celebrate";

const errorMessage = (error: unknown) =>
  error instanceof Error && error.message
    ? error.message
    : t`Please try again later, or contact customer support.`;

/** Where a card was, so a done or a postpone can be taken back. */
interface CardSpot {
  listPublicId: string;
  index: number;
  status: "pending" | "doing" | "done";
}

const readSpot = async (cardPublicId: string): Promise<CardSpot | null> => {
  try {
    const { data } = await getCard(cardPublicId);
    return {
      listPublicId: data.list.publicId,
      index: data.index,
      status: data.status,
    };
  } catch {
    // No undo then; the action itself still runs.
    return null;
  }
};

/**
 * The daily review's three actions: done, postpone and cancel. Done and
 * postpone offer Undo for a few seconds, putting the card back where it was.
 */
export function useCardReview() {
  const boardCache = useBoardCache();
  const cardCache = useCardCache();
  const { showPopup } = usePopup();

  const refresh = async (cardPublicId: string) => {
    await Promise.all([
      invalidateCard(cardCache, cardPublicId),
      boardCache.invalidate(),
    ]);
  };

  const undo = async (cardPublicId: string, spot: CardSpot) => {
    try {
      await updateCard(cardPublicId, spot);
    } catch (error) {
      showPopup({
        header: t`Unable to undo`,
        message: errorMessage(error),
        icon: "error",
      });
    } finally {
      await refresh(cardPublicId);
    }
  };

  const offerUndo = (
    header: string,
    message: string,
    cardPublicId: string,
    spot: CardSpot | null,
  ) =>
    showPopup({
      header,
      message,
      icon: "success",
      action: spot
        ? { label: t`Undo`, onClick: () => void undo(cardPublicId, spot) }
        : undefined,
    });

  const complete = useMutation({
    mutationFn: async ({
      cardPublicId,
    }: {
      cardPublicId: string;
      /** For the island: what got done. */
      title?: string;
    }) => {
      const spot = await readSpot(cardPublicId);
      const res = await completeCard(cardPublicId);
      return { res, spot };
    },
    onSuccess: ({ res, spot }, { cardPublicId, title }) => {
      const listName = res.data.list.name;
      celebrate({ title, note: t`Moved to ${listName}` });
      offerUndo(
        t`Card delivered`,
        t`Moved to ${listName}.`,
        cardPublicId,
        spot,
      );
    },
    onError: (error) =>
      showPopup({
        header: t`Unable to complete the card`,
        message: errorMessage(error),
        icon: "error",
      }),
    onSettled: (_data, _error, { cardPublicId }) => refresh(cardPublicId),
  });

  const postpone = useMutation({
    mutationFn: async ({
      cardPublicId,
      listPublicId,
      date,
      reason,
    }: {
      cardPublicId: string;
      /** A list to move it to (the backlog), or a day: one of the two. */
      listPublicId?: string;
      date?: string;
      /** Why, if said: shows in the week report. */
      reason?: string;
    }) => {
      const spot = await readSpot(cardPublicId);
      const res = await postponeCard(cardPublicId, {
        ...(listPublicId ? { listPublicId } : {}),
        ...(date ? { date } : {}),
        ...(reason?.trim() ? { reason: reason.trim() } : {}),
      });
      return { res, spot };
    },
    onSuccess: ({ res, spot }, { cardPublicId }) =>
      offerUndo(
        t`Card postponed`,
        t`Moved to ${res.data.list.name} (postponed ${res.data.postponedCount}×).`,
        cardPublicId,
        spot,
      ),
    onError: (error) =>
      showPopup({
        header: t`Unable to postpone the card`,
        message: errorMessage(error),
        icon: "error",
      }),
    onSettled: (_data, _error, { cardPublicId }) => refresh(cardPublicId),
  });

  const cancel = useMutation({
    mutationFn: ({
      cardPublicId,
      reason,
    }: {
      cardPublicId: string;
      reason: string;
    }) => cancelCard(cardPublicId, { reason }),
    onSuccess: () =>
      showPopup({
        header: t`Card cancelled`,
        message: t`It was archived with the reason in its activity.`,
        icon: "success",
      }),
    onError: (error) =>
      showPopup({
        header: t`Unable to cancel the card`,
        message: errorMessage(error),
        icon: "error",
      }),
    onSettled: (_data, _error, { cardPublicId }) => refresh(cardPublicId),
  });

  return { complete, postpone, cancel };
}
