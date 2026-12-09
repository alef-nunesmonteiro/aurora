import { t } from "@lingui/core/macro";
import { useMutation } from "@tanstack/react-query";

import Toggle from "~/components/Toggle";
import { usePopup } from "~/providers/popup";
import { useBoardCache } from "~/utils/boardCache";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";
import { updateCardFromInput } from "~/utils/cardMutations";

/** Marks a card as ongoing: it keeps its weekday when the week turns over. */
export default function OngoingToggle({
  cardPublicId,
  isOngoing,
  disabled = false,
}: {
  cardPublicId: string;
  isOngoing: boolean | undefined;
  disabled?: boolean;
}) {
  const cardCache = useCardCache();
  const boardCache = useBoardCache();
  const { showPopup } = usePopup();

  const update = useMutation({
    mutationFn: updateCardFromInput,
    onMutate: async (input) => {
      await cardCache.byId.cancel();
      const previousCard = cardCache.byId.getData({ cardPublicId });
      cardCache.byId.setData({ cardPublicId }, (card) =>
        card && input.isOngoing !== undefined
          ? { ...card, isOngoing: input.isOngoing }
          : card,
      );
      return { previousCard };
    },
    onError: (_error, _input, context) => {
      cardCache.byId.setData({ cardPublicId }, context?.previousCard);
      showPopup({
        header: t`Unable to update card`,
        message: t`Please try again later, or contact customer support.`,
        icon: "error",
      });
    },
    onSettled: async () => {
      await invalidateCard(cardCache, cardPublicId);
      await boardCache.invalidate();
    },
  });

  if (isOngoing === undefined)
    return (
      <div className="flex w-full items-center pl-2.5">
        <div className="h-3 w-16 animate-pulse rounded bg-light-300 dark:bg-dark-300" />
      </div>
    );

  return (
    <div
      className="flex w-full items-center pl-2"
      title={t`Ongoing cards show checklist progress and stay on their weekday when the week turns over`}
    >
      <Toggle
        label=""
        isChecked={isOngoing}
        disabled={disabled || update.isPending}
        onChange={() => update.mutate({ cardPublicId, isOngoing: !isOngoing })}
      />
    </div>
  );
}
