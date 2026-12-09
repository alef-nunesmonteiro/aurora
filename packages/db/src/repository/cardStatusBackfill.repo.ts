import { and, eq, inArray, isNull } from "drizzle-orm";

import type { dbClient } from "@kan/db/client";
import type { CardStatus } from "@kan/db/schema";
import {
  boards,
  cardActivities,
  cards,
  cardsToLabels,
  labels,
  lists,
} from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

const STATUS_BY_LABEL_NAME: Record<string, CardStatus> = {
  pendente: "pending",
  pending: "pending",
  fazendo: "doing",
  doing: "doing",
  feito: "done",
  done: "done",
};

/**
 * Maps a label name such as "⏸ Pendente", "▶ Fazendo" or "✔ Feito" to a card
 * status. Emoji, symbols, accents and case are ignored, but the remaining word
 * must match exactly, so "Feito em casa" is not a status label.
 */
export const statusFromLabelName = (name: string): CardStatus | null => {
  const word = name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}]/gu, "")
    .toLowerCase();

  return STATUS_BY_LABEL_NAME[word] ?? null;
};

export interface StatusBackfillChange {
  cardPublicId: string;
  title: string;
  from: CardStatus;
  to: CardStatus;
}

export interface StatusBackfillConflict {
  cardPublicId: string;
  title: string;
  labels: string[];
}

export interface StatusBackfillResult {
  /** Cards carrying exactly one status label. */
  matched: number;
  /** Matched cards whose status differs from their label. */
  changes: StatusBackfillChange[];
  /** Cards with labels for more than one status; left untouched. */
  conflicts: StatusBackfillConflict[];
  applied: boolean;
}

/**
 * One-off backfill for boards imported from Trello: gives each card the status
 * its "Pendente / Fazendo / Feito" label stands for. Dry run unless `apply` is
 * set. Labels are left on the cards; remove them by hand once checked.
 */
export const backfillStatusFromLabels = async (
  db: dbClient,
  options: {
    apply: boolean;
    boardPublicId?: string;
    /** Recorded as the author of the status activities. */
    userId?: string;
  },
): Promise<StatusBackfillResult> => {
  const rows = await db
    .select({
      cardId: cards.id,
      cardPublicId: cards.publicId,
      title: cards.title,
      status: cards.status,
      labelName: labels.name,
    })
    .from(cards)
    .innerJoin(cardsToLabels, eq(cardsToLabels.cardId, cards.id))
    .innerJoin(labels, eq(labels.id, cardsToLabels.labelId))
    .innerJoin(lists, eq(lists.id, cards.listId))
    .innerJoin(boards, eq(boards.id, lists.boardId))
    .where(
      and(
        isNull(cards.deletedAt),
        isNull(labels.deletedAt),
        isNull(lists.deletedAt),
        isNull(boards.deletedAt),
        options.boardPublicId
          ? eq(boards.publicId, options.boardPublicId)
          : undefined,
      ),
    );

  const byCard = new Map<
    number,
    {
      cardPublicId: string;
      title: string;
      status: CardStatus;
      found: Map<CardStatus, string>;
    }
  >();

  for (const row of rows) {
    const status = statusFromLabelName(row.labelName);
    if (!status) continue;

    const entry = byCard.get(row.cardId) ?? {
      cardPublicId: row.cardPublicId,
      title: row.title,
      status: row.status,
      found: new Map<CardStatus, string>(),
    };
    entry.found.set(status, row.labelName);
    byCard.set(row.cardId, entry);
  }

  const changes: (StatusBackfillChange & { cardId: number })[] = [];
  const conflicts: StatusBackfillConflict[] = [];
  let matched = 0;

  for (const [cardId, entry] of byCard) {
    if (entry.found.size > 1) {
      conflicts.push({
        cardPublicId: entry.cardPublicId,
        title: entry.title,
        labels: [...entry.found.values()],
      });
      continue;
    }

    matched++;
    const [target] = entry.found.keys();
    if (target && target !== entry.status)
      changes.push({
        cardId,
        cardPublicId: entry.cardPublicId,
        title: entry.title,
        from: entry.status,
        to: target,
      });
  }

  if (options.apply && changes.length > 0) {
    await db.transaction(async (tx) => {
      for (const status of ["pending", "doing", "done"] as const) {
        const ids = changes
          .filter((change) => change.to === status)
          .map((change) => change.cardId);
        if (!ids.length) continue;

        await tx
          .update(cards)
          .set({ status, updatedAt: new Date() })
          .where(inArray(cards.id, ids));
      }

      await tx.insert(cardActivities).values(
        changes.map((change) => ({
          publicId: generateUID(),
          type: "card.updated.status" as const,
          cardId: change.cardId,
          fromStatus: change.from,
          toStatus: change.to,
          createdBy: options.userId ?? null,
        })),
      );
    });
  }

  return {
    matched,
    changes: changes.map(({ cardId: _cardId, ...change }) => change),
    conflicts,
    applied: options.apply && changes.length > 0,
  };
};
