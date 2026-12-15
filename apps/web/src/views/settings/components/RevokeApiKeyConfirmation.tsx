import { t } from "@lingui/core/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { authClient } from "@kan/auth/client";

import Button from "~/components/Button";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";

export function RevokeApiKeyConfirmation() {
  const { closeModal, entityId, entityLabel } = useModal();
  const { showPopup } = usePopup();
  const qc = useQueryClient();

  const deleteApiKeyMutation = useMutation({
    mutationFn: () => authClient.apiKey.delete({ keyId: entityId }),
    onSuccess: () => {
      closeModal();
      showPopup({
        header: t`API key revoked`,
        message: t`Your API key ${entityLabel} has been revoked.`,
        icon: "success",
      });
      void qc.invalidateQueries({
        queryKey: ["apiKeys"],
      });
    },
    onError: () => {
      closeModal();
      showPopup({
        header: t`Error revoking API key`,
        message: t`Please try again later.`,
        icon: "error",
      });
    },
  });

  const handleRevokeApiKey = () => {
    deleteApiKeyMutation.mutate();
  };

  return (
    <div className="p-5">
      <div className="flex w-full flex-col justify-between">
        <h2 className="pb-2 text-sm font-semibold text-neutral-900 dark:text-dark-1000">
          {t`Are you sure you want to revoke the API key ${entityLabel}?`}
        </h2>
        <p className="mb-4 text-sm text-light-900 dark:text-dark-900">
          {t`Keep in mind that this action is irreversible.`}
        </p>
        <p className="text-sm text-light-900 dark:text-dark-900">
          {t`This will result in the permanent revocation of this API key.`}
        </p>
      </div>
      <div className="mt-5 flex justify-end space-x-2">
        <Button size="sm" variant="secondary" onClick={() => closeModal()}>
          {t`Cancel`}
        </Button>
        <Button
          size="sm"
          className="inline-flex h-7 items-center justify-center rounded-block bg-red-600 px-2.5 text-footnote font-medium whitespace-nowrap text-white hover:bg-red-700"
          onClick={handleRevokeApiKey}
          isLoading={deleteApiKeyMutation.isPending}
        >
          {t`Revoke API key`}
        </Button>
      </div>
    </div>
  );
}
