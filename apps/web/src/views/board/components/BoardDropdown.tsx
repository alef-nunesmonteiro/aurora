import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import {
  HiArrowRightOnRectangle,
  HiEllipsisHorizontal,
  HiLink,
  HiOutlineCalendarDays,
  HiOutlineDocumentDuplicate,
  HiOutlineInboxStack,
  HiOutlineLink,
  HiOutlineStar,
  HiOutlineSwatch,
  HiOutlineTag,
  HiOutlineTrash,
  HiOutlineUserGroup,
  HiStar,
} from "react-icons/hi2";
import { IoArchiveOutline } from "react-icons/io5";

import { useUpdateBoard } from "@kan/api-client/hooks";

import Dropdown from "~/components/Dropdown";
import { usePermissions } from "~/hooks/usePermissions";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { useBoardCache } from "~/utils/boardCache";

export interface BoardActionsProps {
  isTemplate: boolean;
  isLoading: boolean;
  boardPublicId: string;
  isArchived?: boolean;
  isFavorite?: boolean;
  boardName?: string;
  workspaceSlug?: string;
  boardSlug?: string;
  visibility?: string;
}

/**
 * The board's actions (share, organize, manage, delete), grouped, for the
 * "⋯" menu and for the island's board box.
 */
export function useBoardActions({
  isTemplate,
  isLoading,
  isArchived,
  boardPublicId,
  isFavorite,
  boardName,
  workspaceSlug,
  boardSlug,
  visibility,
}: {
  isTemplate: boolean;
  isLoading: boolean;
  boardPublicId: string;
  isArchived?: boolean;
  isFavorite?: boolean;
  boardName?: string;
  workspaceSlug?: string;
  boardSlug?: string;
  visibility?: string;
}) {
  const router = useRouter();
  const { openModal } = useModal();
  const { showPopup } = usePopup();
  const { canEditBoard, canDeleteBoard, canCreateBoard, canArchiveBoard } =
    usePermissions();
  const boardCache = useBoardCache();

  const updateBoard = useUpdateBoard({
    mutation: {
      onSuccess: (_data, { data: variables }) => {
        void boardCache.invalidateLists();
        void boardCache.invalidate();
        if (variables.isArchived !== undefined) {
          showPopup({
            header: variables.isArchived
              ? t`Board archived`
              : t`Board unarchived`,
            message: variables.isArchived
              ? t`The board has been archived.`
              : t`The board has been unarchived.`,
            icon: "success",
          });
          void router.push(`/boards`);
        } else if (variables.favorite !== undefined) {
          showPopup({
            header: variables.favorite
              ? t`Added to favorites`
              : t`Removed from favorites`,
            message: variables.favorite
              ? t`${boardName ?? "Board"} has been added to your favorites.`
              : t`${boardName ?? "Board"} has been removed from your favorites.`,
            icon: "success",
          });
        }
      },
      onError: () => {
        showPopup({
          header: t`Unable to update board`,
          message: t`Please try again later, or contact customer support.`,
          icon: "error",
        });
      },
    },
  });

  const handleToggleFavorite = () => {
    updateBoard.mutate({ boardPublicId, data: { favorite: !isFavorite } });
  };

  const handleArchiveOrUnarchive = () => {
    updateBoard.mutate({ boardPublicId, data: { isArchived: !isArchived } });
  };

  const isArchiveActionPending = updateBoard.isPending;

  const copyLink = async (path: string, message: string) => {
    const url = `${window.location.origin}${path}`;
    try {
      await navigator.clipboard.writeText(url);
      showPopup({ header: t`Link copied`, icon: "success", message });
    } catch (error) {
      console.error(error);
      showPopup({
        header: t`Unable to copy link`,
        message: t`Please try again.`,
        icon: "error",
      });
    }
  };

  const handleCopyBoardLink = () =>
    copyLink(
      isTemplate ? `/templates/${boardPublicId}` : `/boards/${boardPublicId}`,
      isTemplate
        ? t`Template URL copied to clipboard`
        : t`Board URL copied to clipboard`,
    );

  const handleCopyPublicLink = () =>
    copyLink(
      `/${workspaceSlug}/${boardSlug}`,
      t`Public board URL copied to clipboard`,
    );

  const share = t`Share`;
  const organize = t`Organize`;
  const boardGroup = t`Board`;

  // Grouped by what the person is doing: sharing it, organizing its content,
  // managing the board itself, and deleting it on its own at the end.
  const items = [
    {
      group: share,
      label: t`Copy board link`,
      action: handleCopyBoardLink,
      icon: <HiOutlineLink className="h-[16px] w-[16px]" />,
    },
    ...(!isTemplate && visibility === "public" && workspaceSlug && boardSlug
      ? [
          {
            group: share,
            label: t`Copy public link`,
            action: handleCopyPublicLink,
            icon: <HiOutlineLink className="h-[16px] w-[16px]" />,
          },
        ]
      : []),
    ...(!isTemplate
      ? [
          {
            group: share,
            label: t`Board members`,
            action: () => router.push(`/boards/${boardPublicId}/members`),
            icon: <HiOutlineUserGroup className="h-[16px] w-[16px]" />,
          },
        ]
      : []),
    ...(!isTemplate && canEditBoard
      ? [
          {
            group: share,
            label: t`Edit board URL`,
            action: () => openModal("UPDATE_BOARD_SLUG"),
            icon: <HiLink className="h-[16px] w-[16px]" />,
          },
          {
            group: organize,
            label: t`Board background`,
            action: () => openModal("BOARD_BACKGROUND"),
            icon: <HiOutlineSwatch className="h-[16px] w-[16px]" />,
          },
          {
            group: organize,
            label: t`Labels`,
            action: () => openModal("BOARD_LABELS"),
            icon: <HiOutlineTag className="h-[16px] w-[16px]" />,
          },
          {
            group: organize,
            label: t`Set up the week`,
            action: () => openModal("CONFIGURE_WEEK"),
            icon: <HiOutlineCalendarDays className="h-[16px] w-[16px]" />,
          },
        ]
      : []),
    ...(!isTemplate
      ? [
          {
            group: organize,
            label: t`Archived cards`,
            action: () => router.push(`/boards/${boardPublicId}/archived`),
            icon: <HiOutlineInboxStack className="h-[16px] w-[16px]" />,
          },
        ]
      : []),
    ...(!isTemplate && canCreateBoard
      ? [
          {
            group: organize,
            label: t`Make template`,
            action: () => openModal("CREATE_TEMPLATE"),
            icon: <HiOutlineDocumentDuplicate className="h-[16px] w-[16px]" />,
          },
        ]
      : []),
    {
      group: boardGroup,
      label: isFavorite ? t`Remove from favorites` : t`Add to favorites`,
      action: handleToggleFavorite,
      icon: isFavorite ? (
        <HiStar className="h-[16px] w-[16px]" />
      ) : (
        <HiOutlineStar className="h-[16px] w-[16px]" />
      ),
    },
    ...(!isTemplate && canEditBoard
      ? [
          {
            group: boardGroup,
            label: t`Move to workspace`,
            action: () => openModal("MOVE_BOARD"),
            icon: <HiArrowRightOnRectangle className="h-[16px] w-[16px]" />,
          },
        ]
      : []),
    ...(!isTemplate && canArchiveBoard
      ? [
          {
            group: boardGroup,
            label: isArchived ? t`Unarchive board` : t`Archive board`,
            action: handleArchiveOrUnarchive,
            icon: <IoArchiveOutline className="h-[16px] w-[16px]" />,
          },
        ]
      : []),
    ...(canDeleteBoard
      ? [
          {
            group: "danger",
            danger: true,
            label: isTemplate ? t`Delete template` : t`Delete board`,
            action: () => openModal("DELETE_BOARD"),
            icon: <HiOutlineTrash className="h-[16px] w-[16px]" />,
          },
        ]
      : []),
  ];

  return { items, disabled: isLoading || isArchiveActionPending };
}

export default function BoardDropdown(props: BoardActionsProps) {
  const { items, disabled } = useBoardActions(props);
  if (items.length === 0) return null;
  return (
    <Dropdown
      disabled={disabled}
      items={items}
      ariaLabel={t`Board options`}
      menuGap="md"
    >
      <HiEllipsisHorizontal className="h-5 w-5 text-dark-900" />
    </Dropdown>
  );
}
