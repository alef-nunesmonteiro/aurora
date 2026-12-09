import { asc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import type { ListKind } from "@kan/db/schema";
import * as weekRepo from "@kan/db/repository/week.repo";
import * as schema from "@kan/db/schema";

import type { TestDbClient } from "./test-db";
import { createTestDb, seedTestData } from "./test-db";

describe("week rollover", () => {
  let db: TestDbClient;
  let userId: string;
  let boardId: number;
  let listIds: Record<string, number>;
  let cardCount = 0;

  const makeList = async (
    key: string,
    index: number,
    kind: ListKind,
    date: string | null = null,
  ) => {
    const [list] = await db
      .insert(schema.lists)
      .values({
        publicId: `lt${key.padEnd(10, "0")}`,
        name: key,
        index,
        kind,
        date,
        boardId,
        createdBy: userId,
      })
      .returning();
    listIds[key] = list!.id;
  };

  const makeCard = async (
    list: string,
    index: number,
    status: "pending" | "doing" | "done" = "pending",
    isOngoing = false,
  ) => {
    cardCount++;
    const [card] = await db
      .insert(schema.cards)
      .values({
        publicId: `cd${String(cardCount).padStart(10, "0")}`,
        title: `Card ${cardCount}`,
        index,
        status,
        isOngoing,
        listId: listIds[list]!,
        createdBy: userId,
      })
      .returning();
    return card!;
  };

  const cardsIn = (list: string) =>
    db.query.cards.findMany({
      columns: { id: true, index: true },
      where: eq(schema.cards.listId, listIds[list]!),
      orderBy: asc(schema.cards.index),
    });

  const listById = (key: string) =>
    db.query.lists.findFirst({
      columns: { name: true, date: true },
      where: eq(schema.lists.id, listIds[key]!),
    });

  beforeEach(async () => {
    db = await createTestDb();
    const seeded = await seedTestData(db);
    userId = seeded.user.id;
    listIds = {};
    cardCount = 0;

    const [board] = await db
      .insert(schema.boards)
      .values({
        publicId: "bdweek123456",
        name: "Agenda",
        slug: "agenda",
        workspaceId: seeded.workspace.id,
        createdBy: userId,
        weekMode: true,
      })
      .returning();
    boardId = board!.id;

    await makeList("inbox", 0, "inbox");
    await makeList("mon", 1, "day", "2026-11-30");
    await makeList("fri", 2, "day", "2026-12-04");
    await makeList("done", 3, "done");
  });

  it("moves done cards to done, the rest to the inbox, and redates days", async () => {
    const existingInbox = await makeCard("inbox", 0);
    const finished = await makeCard("mon", 0, "done");
    const open = await makeCard("mon", 1, "doing");
    const friday = await makeCard("fri", 0);

    const result = await weekRepo.rollover(db, {
      boardId,
      weekStart: "2026-12-07",
      userId,
    });

    expect(result).toEqual({
      rolledOver: true,
      movedToDone: 1,
      movedToInbox: 2,
      keptOngoing: 0,
    });
    expect((await cardsIn("done")).map((c) => c.id)).toEqual([finished.id]);
    expect(await cardsIn("inbox")).toEqual([
      { id: existingInbox.id, index: 0 },
      { id: open.id, index: 1 },
      { id: friday.id, index: 2 },
    ]);
    expect(await cardsIn("mon")).toEqual([]);
    expect(await listById("mon")).toEqual({
      name: "Seg 07/12",
      date: "2026-12-07",
    });
    expect(await listById("fri")).toEqual({
      name: "Sex 11/12",
      date: "2026-12-11",
    });

    const moves = await db.query.cardActivities.findMany({
      where: eq(schema.cardActivities.type, "card.updated.list"),
    });
    expect(moves).toHaveLength(3);
    expect(moves).toContainEqual(
      expect.objectContaining({
        cardId: finished.id,
        fromListId: listIds.mon,
        toListId: listIds.done,
      }),
    );
  });

  it("keeps unfinished ongoing cards on their weekday", async () => {
    const ongoing = await makeCard("mon", 0, "doing", true);
    const finishedOngoing = await makeCard("mon", 1, "done", true);

    const result = await weekRepo.rollover(db, {
      boardId,
      weekStart: "2026-12-07",
      userId,
    });

    expect(result).toMatchObject({ keptOngoing: 1, movedToDone: 1 });
    expect((await cardsIn("mon")).map((c) => c.id)).toEqual([ongoing.id]);
    expect((await cardsIn("done")).map((c) => c.id)).toEqual([
      finishedOngoing.id,
    ]);
    expect((await listById("mon"))?.name).toBe("Seg 07/12");
  });

  it("does nothing when the week already turned", async () => {
    await makeCard("mon", 0);
    await weekRepo.rollover(db, { boardId, weekStart: "2026-12-07", userId });

    await makeCard("mon", 0);
    const second = await weekRepo.rollover(db, {
      boardId,
      weekStart: "2026-12-07",
      userId,
    });

    expect(second.rolledOver).toBe(false);
    expect(await cardsIn("mon")).toHaveLength(1);
  });

  it("refuses to roll over without the list the cards need", async () => {
    await db
      .update(schema.lists)
      .set({ kind: "normal" })
      .where(eq(schema.lists.id, listIds.inbox!));
    await makeCard("mon", 0);

    await expect(
      weekRepo.rollover(db, { boardId, weekStart: "2026-12-07", userId }),
    ).rejects.toBeInstanceOf(weekRepo.RolloverConfigError);
    expect(await cardsIn("mon")).toHaveLength(1);
    expect((await listById("mon"))?.date).toBe("2026-11-30");
  });

  it("redates empty day lists without needing an inbox", async () => {
    await db
      .update(schema.lists)
      .set({ kind: "normal" })
      .where(eq(schema.lists.id, listIds.inbox!));

    const result = await weekRepo.rollover(db, {
      boardId,
      weekStart: "2026-12-07",
      userId: null,
    });

    expect(result.rolledOver).toBe(true);
    expect((await listById("mon"))?.date).toBe("2026-12-07");
  });
});
