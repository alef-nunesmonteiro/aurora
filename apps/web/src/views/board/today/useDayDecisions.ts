import { t } from "@lingui/core/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  cancelCard,
  completeCard,
  getGetBoardDayQueryKey,
  getGetLeftBehindCardsQueryKey,
  postponeCard,
} from "@kan/api-client/hooks";
import { getZonedTime, timeToMinutes } from "@kan/shared/utils";

import { usePopup } from "~/providers/popup";
import { getApiBadRequestMessage } from "~/utils/apiError";
import { useBoardCache } from "~/utils/boardCache";
import { minutesLabel } from "../planner/plannerUtils";

/** A card's slot as text ("10:00–11:00") and its length ("1h"), if it has one. */
export const slotLabels = (
  card: { startAt?: string | null; endAt?: string | null },
  timeZone: string,
) => {
  if (!card.startAt || !card.endAt) return { time: null, duration: null };
  const start = getZonedTime(new Date(card.startAt), timeZone);
  const end = getZonedTime(new Date(card.endAt), timeZone);
  return {
    time: `${start}–${end}`,
    duration: minutesLabel(timeToMinutes(end) - timeToMinutes(start)),
  };
};

/**
 * What the day rituals do to a card: deliver, postpone (to a date or a
 * list, with an optional reason) or drop it. Quiet on success, since the
 * row itself goes away; each one refreshes the board and the day.
 */
export function useDayDecisions(boardPublicId: string) {
  const queryClient = useQueryClient();
  const boardCache = useBoardCache();
  const { showPopup } = usePopup();

  const onError = (error: unknown) =>
    showPopup({
      header: t`Unable to save the decision`,
      message:
        getApiBadRequestMessage(error) ??
        t`Please try again later, or contact customer support.`,
      icon: "error",
    });
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: getGetLeftBehindCardsQueryKey(boardPublicId),
      }),
      queryClient.invalidateQueries({
        queryKey: getGetBoardDayQueryKey(boardPublicId),
      }),
      boardCache.invalidate(),
    ]);

  const deliver = useMutation({
    mutationFn: (cardPublicId: string) => completeCard(cardPublicId),
    onError,
    onSettled: refresh,
  });
  const postpone = useMutation({
    mutationFn: (input: {
      cardPublicId: string;
      date?: string;
      listPublicId?: string;
      reason?: string;
    }) =>
      postponeCard(input.cardPublicId, {
        ...(input.date ? { date: input.date } : {}),
        ...(input.listPublicId ? { listPublicId: input.listPublicId } : {}),
        ...(input.reason ? { reason: input.reason } : {}),
      }),
    onError,
    onSettled: refresh,
  });
  const drop = useMutation({
    mutationFn: (input: { cardPublicId: string; reason: string }) =>
      cancelCard(input.cardPublicId, { reason: input.reason }),
    onError,
    onSettled: refresh,
  });

  return {
    deliver,
    postpone,
    drop,
    onError,
    busy: deliver.isPending || postpone.isPending || drop.isPending,
  };
}
