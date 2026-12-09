import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import {
  backfillStatusFromLabels,
  statusFromLabelName,
} from "@kan/db/repository/cardStatusBackfill.repo";
import * as schema from "@kan/db/schema";

import type { TestDbClient } from "./test-db";
import { createTestDb, seedTestData } from "./test-db";

describe("statusFromLabelName", () => {
  it.each([
    ["⏸ Pendente", "pending"],
    ["▶ Fazendo", "doing"],
    ["✔ Feito", "done"],
    ["✅ FEITO", "done"],
    ["Doing", "doing"],
  ])("maps %s to %s", (name, status) => {
    expect(statusFromLabelName(name)).toBe(status);
  });

  it.each(["Feito em casa", "Escola", "Pendências", ""])(
    "ignores %s",
    (name) => {
      expect(statusFromLabelName(name)).toBeNull();
    },
  );
});

describe("backfillStatusFromLabels", () => {
  let db: TestDbClient;
  let userId: string;
  let boardId: number;
  let listId: number;
  let labelIds: Record<string, number>;

  const makeCard = async (publicId: string, labelNames: string[]) => {
    const [card] = await db
      .insert(schema.cards)
      .values({
        publicId,
        title: `Card ${publicId}`,
        index: 0,
        listId,
        createdBy: userId,
      })
      .returning();
    for (const name of labelNames)
      await db
        .insert(schema.cardsToLabels)
        .values({ cardId: card!.id, labelId: labelIds[name]! });
    return card!;
  };

  const statusOf = async (cardId: number) =>
    (
      await db.query.cards.findFirst({
        columns: { status: true },
        where: eq(schema.cards.id, cardId),
      })
    )?.status;

  beforeEach(async () => {
    db = await createTestDb();
    const seeded = await seedTestData(db);
    userId = seeded.user.id;

    const [board] = await db
      .insert(schema.boards)
      .values({
        publicId: "bdstatus1234",
        name: "Agenda",
        slug: "agenda",
        workspaceId: seeded.workspace.id,
        createdBy: userId,
      })
      .returning();
    boardId = board!.id;

    const [list] = await db
      .insert(schema.lists)
      .values({
        publicId: "ltstatus1234",
        name: "Seg",
        index: 0,
        boardId,
        createdBy: userId,
      })
      .returning();
    listId = list!.id;

    labelIds = {};
    for (const [i, name] of [
      "⏸ Pendente",
      "▶ Fazendo",
      "✔ Feito",
      "Escola",
    ].entries()) {
      const [label] = await db
        .insert(schema.labels)
        .values({
          publicId: `lbstatus123${i}`,
          name,
          colourCode: "#000000",
          boardId,
          createdBy: userId,
        })
        .returning();
      labelIds[name] = label!.id;
    }
  });

  it("reports changes without writing on a dry run", async () => {
    const card = await makeCard("cdstatus0001", ["▶ Fazendo", "Escola"]);

    const result = await backfillStatusFromLabels(db, { apply: false });

    expect(result).toMatchObject({
      matched: 1,
      applied: false,
      changes: [{ cardPublicId: "cdstatus0001", from: "pending", to: "doing" }],
    });
    expect(await statusOf(card.id)).toBe("pending");
  });

  it("sets statuses and logs activities when applied", async () => {
    const doing = await makeCard("cdstatus0001", ["▶ Fazendo"]);
    const done = await makeCard("cdstatus0002", ["✔ Feito"]);
    const pending = await makeCard("cdstatus0003", ["⏸ Pendente"]);
    const conflict = await makeCard("cdstatus0004", ["✔ Feito", "▶ Fazendo"]);
    const unlabelled = await makeCard("cdstatus0005", ["Escola"]);

    const result = await backfillStatusFromLabels(db, {
      apply: true,
      boardPublicId: "bdstatus1234",
      userId,
    });

    expect(result.matched).toBe(3);
    expect(result.changes).toHaveLength(2);
    expect(result.conflicts).toEqual([
      expect.objectContaining({ cardPublicId: "cdstatus0004" }),
    ]);
    expect(await statusOf(doing.id)).toBe("doing");
    expect(await statusOf(done.id)).toBe("done");
    expect(await statusOf(pending.id)).toBe("pending");
    expect(await statusOf(conflict.id)).toBe("pending");
    expect(await statusOf(unlabelled.id)).toBe("pending");

    const activities = await db.query.cardActivities.findMany({
      where: eq(schema.cardActivities.type, "card.updated.status"),
    });
    expect(activities).toHaveLength(2);
    expect(activities).toContainEqual(
      expect.objectContaining({
        cardId: done.id,
        fromStatus: "pending",
        toStatus: "done",
        createdBy: userId,
      }),
    );
  });

  it("is idempotent", async () => {
    await makeCard("cdstatus0001", ["✔ Feito"]);

    await backfillStatusFromLabels(db, { apply: true });
    const second = await backfillStatusFromLabels(db, { apply: true });

    expect(second).toMatchObject({ matched: 1, changes: [], applied: false });
  });

  it("only touches the requested board", async () => {
    await makeCard("cdstatus0001", ["✔ Feito"]);

    const result = await backfillStatusFromLabels(db, {
      apply: true,
      boardPublicId: "bdother12345",
    });

    expect(result.matched).toBe(0);
  });
});
