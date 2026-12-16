import { t } from "@lingui/core/macro";
import { useState } from "react";

import { useGetBoardWeek } from "@kan/api-client/hooks";
import { addDays } from "@kan/shared/utils";

import type { DayChoice } from "~/views/board/today/DayPicker";
import Button from "~/components/Button";
import { useCardReview } from "~/hooks/useCardReview";
import { useModal } from "~/providers/modal";
import { DayPicker } from "~/views/board/today/DayPicker";

/**
 * Postpone one card: which day (tomorrow marked, the next days, any date) or
 * the backlog. The same day picker as the rituals' card in focus. A card
 * with a time keeps it on the new day, so it leaves today's planner.
 */
export function PostponeCardModal({
  cardPublicId,
  boardPublicId,
}: {
  cardPublicId: string;
  boardPublicId: string;
  currentListPublicId?: string;
}) {
  const { closeModal } = useModal();
  const { postpone } = useCardReview();
  const { data: week, isLoading } = useGetBoardWeek(boardPublicId, {
    query: { enabled: !!boardPublicId, select: (res) => res.data },
  });
  const backlog = week?.lists.find((list) => list.kind === "backlog");

  return (
    <div className="follows-theme p-5">
      {isLoading || !week ? (
        <div className="h-48 animate-pulse rounded bg-light-200 dark:bg-dark-200" />
      ) : (
        <DayPicker
          minDate={addDays(week.today, 1)}
          hasBacklog={!!backlog}
          disabled={postpone.isPending}
          note={t`A card with a time keeps the same time and length on the new day.`}
          onCancel={() => closeModal()}
          onPick={(choice: DayChoice, reason) =>
            postpone.mutate(
              "backlog" in choice
                ? { cardPublicId, listPublicId: backlog?.publicId, reason }
                : { cardPublicId, date: choice.date, reason },
              { onSuccess: () => closeModal() },
            )
          }
        />
      )}
    </div>
  );
}

/** Cancel a card: archive it with a reason. */
export function CancelCardModal({
  cardPublicId,
  onCancelled,
}: {
  cardPublicId: string;
  onCancelled?: () => void;
}) {
  const { closeModal } = useModal();
  const { cancel } = useCardReview();
  const [reason, setReason] = useState("");

  const submit = () => {
    if (!reason.trim()) return;
    cancel.mutate(
      { cardPublicId, reason: reason.trim() },
      {
        onSuccess: () => {
          closeModal();
          onCancelled?.();
        },
      },
    );
  };

  return (
    <div className="p-5">
      <h2 className="pb-1 text-sm font-semibold text-neutral-900 dark:text-dark-1000">
        {t`Cancel card`}
      </h2>
      <p className="pb-3 text-xs text-light-800 dark:text-dark-800">
        {t`The card is archived and the reason stays in its activity.`}
      </p>
      <label
        htmlFor="cancel-reason"
        className="mb-1 block text-xs font-medium text-light-900 dark:text-dark-900"
      >
        {t`Reason`}
      </label>
      <textarea
        id="cancel-reason"
        rows={3}
        maxLength={500}
        autoFocus
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
        }}
        className="block w-full rounded-md border-0 bg-transparent px-2 py-1.5 text-sm shadow-xs ring-1 ring-light-600 ring-inset focus:ring-2 focus:ring-light-700 focus:ring-inset dark:text-dark-1000 dark:ring-dark-700 dark:focus:ring-dark-700"
      />
      <div className="mt-5 flex justify-end gap-2">
        <Button size="sm" variant="secondary" onClick={() => closeModal()}>
          {t`Keep card`}
        </Button>
        <Button
          size="sm"
          onClick={submit}
          isLoading={cancel.isPending}
          disabled={!reason.trim()}
        >
          {t`Cancel card`}
        </Button>
      </div>
    </div>
  );
}
