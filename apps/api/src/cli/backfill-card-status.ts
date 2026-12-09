/**
 * One-off: set each card's status from the "⏸ Pendente / ▶ Fazendo / ✔ Feito"
 * label it carries (boards imported from Trello). Dry run by default.
 *
 *   cd apps/api
 *   pnpm backfill:card-status                       # dry run, every board
 *   pnpm backfill:card-status --board <publicId>    # dry run, one board
 *   pnpm backfill:card-status --board <publicId> --apply
 *
 * Cards with labels for two statuses are reported and left untouched. The
 * labels stay on the cards; delete them from the board once the result looks
 * right.
 */
import { parseArgs } from "node:util";

import { createDrizzleClient } from "@kan/db/client";
import { backfillStatusFromLabels } from "@kan/db/repository/cardStatusBackfill.repo";
import { createLogger } from "@kan/logger";

const log = createLogger("backfill-card-status");

const { values } = parseArgs({
  options: {
    apply: { type: "boolean", default: false },
    board: { type: "string" },
    user: { type: "string" },
  },
});

const db = createDrizzleClient();

const result = await backfillStatusFromLabels(db, {
  apply: values.apply,
  boardPublicId: values.board,
  userId: values.user,
});

for (const change of result.changes)
  log.info(
    `${change.cardPublicId} ${change.from} -> ${change.to}: ${change.title}`,
  );
for (const conflict of result.conflicts)
  log.warn(
    `${conflict.cardPublicId} skipped, labels ${conflict.labels.join(", ")}: ${conflict.title}`,
  );

log.info(
  {
    matched: result.matched,
    changes: result.changes.length,
    conflicts: result.conflicts.length,
  },
  result.applied
    ? "Statuses updated"
    : values.apply
      ? "Nothing to update"
      : "Dry run: re-run with --apply to write these changes",
);

process.exit(0);
