import { t } from "@lingui/core/macro";
import { useMutation } from "@tanstack/react-query";

import {
  scheduleCard,
  unscheduleCard,
  updateCard,
} from "@kan/api-client/hooks";
import { DEFAULT_BLOCK_MINUTES, zonedDateTimeToUtc } from "@kan/shared/utils";

import type { ScheduledCard } from "./plannerUtils";
import type { BoardQueryParams } from "~/utils/boardCache";
import { usePopup } from "~/providers/popup";
import { getApiBadRequestMessage } from "~/utils/apiError";
import { useBoardCache } from "~/utils/boardCache";

/** Drag data of things that can be dropped on the agenda from the planner. */
export interface PlannerDragData {
  cardPublicId: string;
  /** "agenda": a scheduled block; "day": the panel's list of the day's cards. */
  source: "agenda" | "day";
  duration?: number;
}

export const isPlannerDragData = (data: unknown): data is PlannerDragData =>
  !!data &&
  typeof data === "object" &&
  "source" in data &&
  (data.source === "agenda" || data.source === "day");

export const isAgendaSlotId = (id: unknown) => String(id).startsWith("slot:");

/**
 * Scheduling with optimistic updates: the block moves at once, then the board
 * refetches to pick up what the server did (a list move, a rewritten title).
 */
export function usePlannerActions(
  queryParams: BoardQueryParams,
  timeZone: string,
) {
  const boardCache = useBoardCache();
  const { showPopup } = usePopup();

  const setSlotLocally = (
    cardPublicId: string,
    slot: { startAt: string | null; endAt: string | null },
  ) =>
    boardCache.setData(queryParams, (current) =>
      current
        ? {
            ...current,
            lists: current.lists.map((list) => ({
              ...list,
              cards: list.cards.map((card) =>
                card.publicId === cardPublicId ? { ...card, ...slot } : card,
              ),
            })),
          }
        : current,
    );

  const onError = (error: unknown) =>
    showPopup({
      header: t`Unable to update the agenda`,
      message:
        getApiBadRequestMessage(error) ??
        t`Please try again later, or contact customer support.`,
      icon: "error",
    });

  const schedule = useMutation({
    mutationFn: (input: { cardPublicId: string; startAt: Date; endAt: Date }) =>
      scheduleCard(input.cardPublicId, {
        startAt: input.startAt.toISOString(),
        endAt: input.endAt.toISOString(),
      }),
    onMutate: async (input) => {
      await boardCache.cancel(queryParams.boardPublicId);
      const previous = boardCache.getData(queryParams);
      setSlotLocally(input.cardPublicId, {
        startAt: input.startAt.toISOString(),
        endAt: input.endAt.toISOString(),
      });
      return { previous };
    },
    onError: (error, _input, context) => {
      boardCache.setData(queryParams, context?.previous);
      onError(error);
    },
    onSettled: () => boardCache.invalidate(queryParams.boardPublicId),
  });

  const unschedule = useMutation({
    mutationFn: (cardPublicId: string) => unscheduleCard(cardPublicId),
    onMutate: async (cardPublicId) => {
      await boardCache.cancel(queryParams.boardPublicId);
      const previous = boardCache.getData(queryParams);
      setSlotLocally(cardPublicId, { startAt: null, endAt: null });
      return { previous };
    },
    onError: (error, _input, context) => {
      boardCache.setData(queryParams, context?.previous);
      onError(error);
    },
    onSettled: () => boardCache.invalidate(queryParams.boardPublicId),
  });

  // Reopen a delivered card. One that went to the done list goes back to its
  // day's list, or to the backlog, so it isn't left open among the done.
  const reopen = useMutation({
    mutationFn: (card: ScheduledCard) => {
      const lists = boardCache.getData(queryParams)?.lists ?? [];
      const back =
        card.list.kind === "done"
          ? (lists.find(
              (list) => list.kind === "day" && list.date === card.date,
            ) ?? lists.find((list) => list.kind === "backlog"))
          : undefined;
      return updateCard(card.publicId, {
        status: "pending",
        ...(back ? { listPublicId: back.publicId, index: 0 } : {}),
      });
    },
    onError,
    onSettled: () => boardCache.invalidate(queryParams.boardPublicId),
  });

  return {
    /** Schedule at a slot of the agenda, keeping `duration` minutes. */
    scheduleAt: (
      cardPublicId: string,
      slot: { date: string; time: string },
      duration = DEFAULT_BLOCK_MINUTES,
    ) => {
      const startAt = zonedDateTimeToUtc(slot.date, slot.time, timeZone);
      schedule.mutate({
        cardPublicId,
        startAt,
        endAt: new Date(startAt.getTime() + duration * 60_000),
      });
    },
    resize: (card: ScheduledCard, endMinutes: number) => {
      if (!card.startAt) return;
      const startAt = new Date(card.startAt);
      schedule.mutate({
        cardPublicId: card.publicId,
        startAt,
        endAt: new Date(
          startAt.getTime() + (endMinutes - card.startMinutes) * 60_000,
        ),
      });
    },
    /** Move and stretch a block within its own day, in minutes of that day. */
    retime: (card: ScheduledCard, startMinutes: number, endMinutes: number) => {
      if (!card.startAt) return;
      const dayStart =
        new Date(card.startAt).getTime() - card.startMinutes * 60_000;
      schedule.mutate({
        cardPublicId: card.publicId,
        startAt: new Date(dayStart + startMinutes * 60_000),
        endAt: new Date(dayStart + endMinutes * 60_000),
      });
    },
    unschedule: (cardPublicId: string) => unschedule.mutate(cardPublicId),
    /** Undo a delivery: the card is open again, back where it belongs. */
    reopen: (card: ScheduledCard) => reopen.mutate(card),
  };
}

export type PlannerActions = ReturnType<typeof usePlannerActions>;
