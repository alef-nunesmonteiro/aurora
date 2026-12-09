// A list named like a done list ("✅ Feito", "Concluídos", "Done").
const DONE_NAME = /(^|[^\p{L}])(feitos?|conclu[ií]d[oa]s?|done|completed?)([^\p{L}]|$)/iu;

/**
 * Where a finished card goes: the board's done list or, on a board that
 * never marked one, a plain list named like one.
 */
export const findDoneList = <List extends { kind: string; name: string }>(
  lists: List[],
) =>
  lists.find((list) => list.kind === "done") ??
  lists.find((list) => list.kind === "normal" && DONE_NAME.test(list.name));
