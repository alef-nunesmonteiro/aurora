import { t } from "@lingui/core/macro";
import { useState } from "react";

import { useGetBoardWeek } from "@kan/api-client/hooks";

import Button from "~/components/Button";
import { useCardReview } from "~/hooks/useCardReview";
import { useModal } from "~/providers/modal";

/** Pick the day list or backlog to postpone a card to. */
export function PostponeCardModal({
  cardPublicId,
  boardPublicId,
  currentListPublicId,
}: {
  cardPublicId: string;
  boardPublicId: string;
  currentListPublicId?: string;
}) {
  const { closeModal } = useModal();
  const { postpone } = useCardReview();
  const [reason, setReason] = useState("");
  const { data: week, isLoading } = useGetBoardWeek(boardPublicId, {
    query: { enabled: !!boardPublicId, select: (res) => res.data },
  });

  const targets = (week?.lists ?? []).filter(
    (list) =>
      list.publicId !== currentListPublicId &&
      (!week?.weekMode || list.kind === "day" || list.kind === "backlog"),
  );

  return (
    <div className="p-5">
      <h2 className="pb-1 text-sm font-semibold text-neutral-900 dark:text-dark-1000">
        {t`Postpone to`}
      </h2>
      <p className="pb-3 text-xs text-light-800 dark:text-dark-800">
        {t`The card moves there and counts one more postponement.`}
      </p>
      <label
        htmlFor="postpone-reason"
        className="mb-1 block text-xs font-medium text-light-900 dark:text-dark-900"
      >
        {t`Reason (optional)`}
      </label>
      <input
        id="postpone-reason"
        type="text"
        maxLength={500}
        autoFocus
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder={t`Why it didn't happen`}
        className="mb-3 block w-full rounded-md border-0 bg-transparent px-2 py-1.5 text-sm shadow-xs ring-1 ring-light-600 ring-inset placeholder:text-light-800 focus:ring-2 focus:ring-light-700 focus:ring-inset dark:text-dark-1000 dark:ring-dark-700 dark:placeholder:text-dark-800 dark:focus:ring-dark-700"
      />
      {isLoading ? (
        <div className="h-24 animate-pulse rounded bg-light-200 dark:bg-dark-200" />
      ) : targets.length === 0 ? (
        <p className="text-sm text-light-900 dark:text-dark-900">
          {t`No day list or backlog to postpone to. Set up the week first.`}
        </p>
      ) : (
        <div className="grid max-h-[50vh] grid-cols-2 gap-2 overflow-y-auto">
          {targets.map((list) => (
            <Button
              key={list.publicId}
              size="sm"
              variant="secondary"
              disabled={postpone.isPending}
              onClick={() =>
                postpone.mutate(
                  { cardPublicId, listPublicId: list.publicId, reason },
                  { onSuccess: () => closeModal() },
                )
              }
            >
              <span className="flex items-center gap-1.5">
                {list.date && list.date === week?.today && (
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
                )}
                {list.name}
              </span>
            </Button>
          ))}
        </div>
      )}
      <div className="mt-5 flex justify-end">
        <Button size="sm" variant="secondary" onClick={() => closeModal()}>
          {t`Close`}
        </Button>
      </div>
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
