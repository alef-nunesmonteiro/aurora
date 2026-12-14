import { t } from "@lingui/core/macro";

import { createCard, scheduleCard } from "@kan/api-client/hooks";
import { zonedDateTimeToUtc } from "@kan/shared/utils";

import type { BoardDetail } from "~/utils/boardCache";

/**
 * Where a new timed card goes: the list of its day when the board has one,
 * else the inbox, else the backlog, else the first list.
 */
export const listForDay = (board: BoardDetail, date: string) =>
  board.lists.find((list) => list.kind === "day" && list.date === date) ??
  board.lists.find((list) => list.kind === "inbox") ??
  board.lists.find((list) => list.kind === "backlog") ??
  board.lists[0];

export interface TimedCardInput {
  title: string;
  labelPublicIds: string[];
  /** YYYY-MM-DD and HH:MM, in the board's time zone. */
  startDate: string;
  start: string;
  endDate: string;
  end: string;
}

/** Creates a card and gives it its time, as "Novo evento" and the planner do. */
export async function createTimedCard(
  board: BoardDetail,
  input: TimedCardInput,
) {
  const list = listForDay(board, input.startDate);
  if (!list) throw new Error(t`This board has no list to add it to.`);
  const {
    data: { publicId },
  } = await createCard({
    title: input.title,
    description: "",
    listPublicId: list.publicId,
    labelPublicIds: input.labelPublicIds,
    memberPublicIds: [],
    position: "end",
  });
  await scheduleCard(publicId, {
    startAt: zonedDateTimeToUtc(
      input.startDate,
      input.start,
      board.timezone,
    ).toISOString(),
    endAt: zonedDateTimeToUtc(
      input.endDate,
      input.end,
      board.timezone,
    ).toISOString(),
  });
  return publicId;
}

/**
 * "[Falcon] Revisar MR" names its project: the label whose name matches
 * the bracket, case aside. Returns the label and the title without it.
 */
export const projectFromTitle = <L extends { name: string }>(
  title: string,
  labels: L[],
) => {
  const match = /^\[([^\]]+)\]\s*(.*)$/.exec(title.trim());
  if (!match) return null;
  const label = labels.find(
    (item) => item.name.toLowerCase() === match[1]?.trim().toLowerCase(),
  );
  return label ? { label, name: match[2] ?? "" } : null;
};
