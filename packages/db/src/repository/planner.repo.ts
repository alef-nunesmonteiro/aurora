import { and, asc, eq, gte, inArray, isNull, lt, ne, or } from "drizzle-orm";

import type { dbClient } from "@kan/db/client";
import { cardActivities, cards, lists } from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

import { activeCard } from "./card.repo";

export const setSchedule = async (
  db: dbClient,
  input: {
    cardId: number;
    startAt: Date | null;
    endAt: Date | null;
    userId: string;
    type:
      | "card.updated.schedule.added"
      | "card.updated.schedule.updated"
      | "card.updated.schedule.removed";
  },
) =>
  db.transaction(async (tx) => {
    await tx
      .update(cards)
      .set({
        startAt: input.startAt,
        endAt: input.endAt,
        updatedAt: new Date(),
      })
      .where(eq(cards.id, input.cardId));

    await tx.insert(cardActivities).values({
      publicId: generateUID(),
      type: input.type,
      cardId: input.cardId,
      createdBy: input.userId,
      toStartAt: input.startAt,
      toEndAt: input.endAt,
    });
  });

export const getSchedule = (db: dbClient, cardId: number) =>
  db.query.cards.findFirst({
    columns: { id: true, title: true, startAt: true, endAt: true },
    where: eq(cards.id, cardId),
  });

/**
 * A board's cards for one day: those with a slot in [start, end), plus the
 * cards in the day's list (if any), scheduled or not.
 */
export const getDayCards = async (
  db: dbClient,
  input: { boardId: number; start: Date; end: Date; dayListId?: number },
) => {
  const boardListIds = db
    .select({ id: lists.id })
    .from(lists)
    .where(and(eq(lists.boardId, input.boardId), isNull(lists.deletedAt)));

  const rows = await db.query.cards.findMany({
    columns: {
      publicId: true,
      title: true,
      status: true,
      isOngoing: true,
      postponedCount: true,
      startAt: true,
      endAt: true,
      dueDate: true,
      index: true,
    },
    with: {
      list: { columns: { publicId: true, name: true, kind: true } },
      labels: {
        with: {
          label: {
            columns: { publicId: true, name: true, colourCode: true },
          },
        },
      },
    },
    where: and(
      inArray(cards.listId, boardListIds),
      activeCard,
      or(
        and(gte(cards.startAt, input.start), lt(cards.startAt, input.end)),
        input.dayListId ? eq(cards.listId, input.dayListId) : undefined,
      ),
    ),
    orderBy: [asc(cards.startAt), asc(cards.index)],
  });

  return rows.map(({ labels: cardLabels, ...card }) => ({
    ...card,
    labels: cardLabels.map(({ label }) => label),
  }));
};

/**
 * What the insights screen is built from: the deliveries, postponements and
 * cancellations logged since `from`, and the board's cards that can count in
 * that range (archived ones too, since finished cards often get archived)
 * with their first label: every open card, those placed or due since `from`,
 * and those the logged events touch. A card done before the range is left
 * out, since it counts nowhere.
 */
export const getInsightData = async (
  db: dbClient,
  input: { boardId: number; from: Date },
) => {
  const boardCardIds = db
    .select({ id: cards.id })
    .from(cards)
    .innerJoin(lists, eq(cards.listId, lists.id))
    .where(and(eq(lists.boardId, input.boardId), isNull(cards.deletedAt)));

  const events = await db
    .select({
      cardId: cardActivities.cardId,
      type: cardActivities.type,
      toStatus: cardActivities.toStatus,
      createdAt: cardActivities.createdAt,
    })
    .from(cardActivities)
    .where(
      and(
        inArray(cardActivities.cardId, boardCardIds),
        gte(cardActivities.createdAt, input.from),
        or(
          and(
            eq(cardActivities.type, "card.updated.status"),
            eq(cardActivities.toStatus, "done"),
          ),
          inArray(cardActivities.type, ["card.postponed", "card.cancelled"]),
        ),
      ),
    );

  const touched = [...new Set(events.map((event) => event.cardId))];
  const rows = await db.query.cards.findMany({
    columns: {
      id: true,
      publicId: true,
      title: true,
      status: true,
      startAt: true,
      endAt: true,
      dueDate: true,
      createdAt: true,
    },
    with: {
      labels: {
        with: { label: { columns: { name: true } } },
      },
    },
    where: and(
      inArray(cards.id, boardCardIds),
      or(
        ne(cards.status, "done"),
        gte(cards.startAt, input.from),
        gte(cards.dueDate, input.from),
        touched.length ? inArray(cards.id, touched) : undefined,
      ),
    ),
  });

  return {
    cards: rows.map(({ labels: cardLabels, ...card }) => ({
      ...card,
      firstLabel: cardLabels[0]?.label.name ?? null,
    })),
    events,
  };
};

/**
 * What the week report is built from: the board's live cards (done ones
 * too) with their list, and what happened to cards between start and end:
 * deliveries, postponements (with the reason, when given) and
 * cancellations. Archived cards come along, since cancelled ones are.
 */
export const getWeekReportData = async (
  db: dbClient,
  input: { boardId: number; start: Date; end: Date },
) => {
  const boardLists = await db
    .select({
      id: lists.id,
      name: lists.name,
      kind: lists.kind,
      date: lists.date,
    })
    .from(lists)
    .where(eq(lists.boardId, input.boardId));
  const listIds = boardLists.map((list) => list.id);
  if (!listIds.length) return { lists: boardLists, cards: [], events: [] };

  const rows = await db
    .select({
      id: cards.id,
      publicId: cards.publicId,
      title: cards.title,
      status: cards.status,
      isOngoing: cards.isOngoing,
      postponedCount: cards.postponedCount,
      listId: cards.listId,
      startAt: cards.startAt,
      archivedAt: cards.archivedAt,
    })
    .from(cards)
    .where(and(inArray(cards.listId, listIds), isNull(cards.deletedAt)))
    .orderBy(asc(cards.index));

  const cardIds = rows.map((card) => card.id);
  const events = cardIds.length
    ? await db
        .select({
          cardId: cardActivities.cardId,
          type: cardActivities.type,
          toStatus: cardActivities.toStatus,
          reason: cardActivities.reason,
          fromListId: cardActivities.fromListId,
          toListId: cardActivities.toListId,
          createdAt: cardActivities.createdAt,
        })
        .from(cardActivities)
        .where(
          and(
            inArray(cardActivities.cardId, cardIds),
            gte(cardActivities.createdAt, input.start),
            lt(cardActivities.createdAt, input.end),
            or(
              and(
                eq(cardActivities.type, "card.updated.status"),
                eq(cardActivities.toStatus, "done"),
              ),
              inArray(cardActivities.type, [
                "card.postponed",
                "card.cancelled",
              ]),
            ),
          ),
        )
        .orderBy(asc(cardActivities.createdAt))
    : [];

  return { lists: boardLists, cards: rows, events };
};
