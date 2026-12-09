import { t } from "@lingui/core/macro";
import { useMutation } from "@tanstack/react-query";

import type { CardStatus } from "~/utils/cardStatus";
import CardStatusBadge, { CardStatusDot } from "~/components/CardStatusBadge";
import CheckboxDropdown from "~/components/CheckboxDropdown";
import { usePopup } from "~/providers/popup";
import { useBoardCache } from "~/utils/boardCache";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";
import { updateCardFromInput } from "~/utils/cardMutations";
import {
  CARD_STATUSES,
  getCardStatusLabel,
  isCardStatus,
} from "~/utils/cardStatus";
import { celebrate } from "~/utils/celebrate";

interface StatusSelectorProps {
  cardPublicId: string;
  status: CardStatus | undefined;
  isLoading: boolean;
  disabled?: boolean;
}

export default function StatusSelector({
  cardPublicId,
  status,
  isLoading,
  disabled = false,
}: StatusSelectorProps) {
  const cardCache = useCardCache();
  const boardCache = useBoardCache();
  const { showPopup } = usePopup();

  const updateStatus = useMutation({
    mutationFn: updateCardFromInput,
    onMutate: async (update) => {
      await cardCache.byId.cancel();

      const previousCard = cardCache.byId.getData({ cardPublicId });

      cardCache.byId.setData({ cardPublicId }, (oldCard) =>
        oldCard && update.status
          ? { ...oldCard, status: update.status }
          : oldCard,
      );

      return { previousCard };
    },
    onError: (_error, _update, context) => {
      cardCache.byId.setData({ cardPublicId }, context?.previousCard);
      showPopup({
        header: t`Unable to update status`,
        message: t`Please try again later, or contact customer support.`,
        icon: "error",
      });
    },
    onSettled: async () => {
      await invalidateCard(cardCache, cardPublicId);
      await boardCache.invalidate();
    },
  });

  const items = CARD_STATUSES.map((value) => ({
    key: value,
    value: getCardStatusLabel(value),
    selected: value === status,
    leftIcon: <CardStatusDot status={value} />,
  }));

  if (isLoading || !status)
    return (
      <div className="flex w-full items-center pl-2.5">
        <div className="h-3 w-16 animate-pulse rounded bg-light-300 dark:bg-dark-300" />
      </div>
    );

  return (
    <CheckboxDropdown
      items={items}
      handleSelect={(_, item) => {
        if (!isCardStatus(item.key) || item.key === status) return;
        updateStatus.mutate({ cardPublicId, status: item.key });
        if (item.key === "done") celebrate();
      }}
      disabled={disabled}
      asChild
      ariaLabel={t`Current status`}
    >
      <div
        className={`flex h-full w-full items-center rounded-xs border border-light-50 py-1 pl-2 text-left text-xs dark:border-dark-50 ${disabled ? "cursor-not-allowed opacity-60" : "hover:border-light-300 hover:bg-light-200 dark:hover:border-dark-200 dark:hover:bg-dark-100"}`}
      >
        <CardStatusBadge status={status} />
      </div>
    </CheckboxDropdown>
  );
}
