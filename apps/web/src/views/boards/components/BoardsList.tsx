import Link from "next/link";
import { useRouter } from "next/router";
import { plural, t } from "@lingui/core/macro";
import { motion } from "framer-motion";
import { useState } from "react";
import {
  HiOutlineRectangleStack,
  HiOutlineStar,
  HiStar,
} from "react-icons/hi2";

import { useGetBoards, useUpdateBoard } from "@kan/api-client/hooks";
import { authClient } from "@kan/auth/client";

import Button from "~/components/Button";
import LabelIcon from "~/components/LabelIcon";
import { Tooltip } from "~/components/Tooltip";
import {
  isGettingStartedSkipped,
  skipGettingStarted,
} from "~/components/tour/tour-store";
import { usePermissions } from "~/hooks/usePermissions";
import { useModal } from "~/providers/modal";
import { useWorkspace } from "~/providers/workspace";
import {
  backgroundPreview,
  isAnimatedBackground,
  isBoardBackground,
} from "~/utils/boardBackgrounds";
import { useBoardCache } from "~/utils/boardCache";
import { toAppleHue } from "~/utils/projectHue";
import { twMerge } from "~/utils/twMerge";
import { BoardLabelPicker, useBoardLabelFilter } from "./BoardLabels";
import { GettingStarted } from "./GettingStarted";

// ponytail: a character budget, not a measured fit; tiles are a fixed width.
const showLabelNames = (labels: { name: string }[]) =>
  labels.reduce((total, l) => total + l.name.length + 3, 0) <= 30;

export function BoardsList({
  isTemplate,
  archived = false,
}: {
  isTemplate?: boolean;
  archived?: boolean;
}) {
  const { workspace } = useWorkspace();
  const router = useRouter();
  // Inside the workspace modal, the board behind it is the one open now.
  const openBoardId = Array.isArray(router.query.boardId)
    ? router.query.boardId[0]
    : router.query.boardId;
  const { openModal } = useModal();
  const { canCreateBoard, canEditBoard } = usePermissions();
  const { selected: labelFilter, setSelected: setLabelFilter } =
    useBoardLabelFilter();

  const { data: session } = authClient.useSession();
  const [skipped, setSkipped] = useState(isGettingStartedSkipped);

  const boardCache = useBoardCache();
  const updateBoard = useUpdateBoard({
    mutation: {
      onSuccess: () => {
        void boardCache.invalidateLists();
      },
    },
  });

  const { data, isLoading } = useGetBoards(
    workspace.publicId,
    {
      type: isTemplate ? "template" : "regular",
      archived: archived ? "true" : "false",
    },
    { query: { enabled: !!workspace.publicId, select: (res) => res.data } },
  );

  const handleToggleFavorite = (
    e: React.MouseEvent,
    boardPublicId: string,
    currentFavorite: boolean | undefined,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    updateBoard.mutate({ boardPublicId, data: { favorite: !currentFavorite } });
  };

  if (isLoading)
    return (
      <div className="3xl:grid-cols-4 grid h-fit w-full grid-cols-1 gap-3 2xl:grid-cols-3 sm:grid-cols-1 md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3">
        <div className="h-[92px] w-full animate-pulse rounded-lg bg-light-200 dark:bg-dark-100" />
        <div className="h-[92px] w-full animate-pulse rounded-lg bg-light-200 dark:bg-dark-100" />
        <div className="h-[92px] w-full animate-pulse rounded-lg bg-light-200 dark:bg-dark-100" />
      </div>
    );

  const boards = labelFilter.length
    ? data?.filter((board) =>
        board.boardLabels.some((l) => labelFilter.includes(l.publicId)),
      )
    : data;

  const filteredOut = !!data?.length && !boards?.length;

  // No board yet: the guided start, until it is skipped.
  if (data?.length === 0 && !isTemplate && !archived && !skipped)
    return (
      <GettingStarted
        userName={session?.user.name.split(" ")[0] ?? ""}
        workspacePublicId={workspace.publicId}
        canCreate={canCreateBoard}
        onSkip={() => {
          skipGettingStarted();
          setSkipped(true);
        }}
      />
    );

  if (data?.length === 0 || filteredOut)
    return (
      <div className="z-10 flex h-full w-full flex-col items-center justify-center space-y-5 pb-[150px]">
        <div className="flex flex-col items-center">
          <HiOutlineRectangleStack className="h-7 w-7 text-light-800 dark:text-dark-800" />
          <p className="mt-3 mb-1 text-sm font-medium text-light-1000 dark:text-dark-1000">
            {filteredOut
              ? t`No boards match these labels`
              : archived
                ? t`No archived boards`
                : t`No ${isTemplate ? "templates" : "boards"}`}
          </p>
          {!filteredOut && (
            <p className="text-xs text-light-900 dark:text-dark-900">
              {archived
                ? t`Boards you archive will appear here.`
                : t`Get started by creating a new ${isTemplate ? "template" : "board"}`}
            </p>
          )}
        </div>
        {filteredOut ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void setLabelFilter([])}
          >
            {t`Clear filters`}
          </Button>
        ) : (
          <Tooltip
            content={!canCreateBoard ? t`You don't have permission` : undefined}
          >
            <Button
              size="sm"
              onClick={() => {
                if (canCreateBoard) openModal("NEW_BOARD");
              }}
              disabled={!canCreateBoard}
            >
              {t`Create new ${isTemplate ? "template" : "board"}`}
            </Button>
          </Tooltip>
        )}
      </div>
    );

  return (
    <motion.div
      className="3xl:grid-cols-4 grid h-fit w-full grid-cols-1 gap-3 2xl:grid-cols-3 sm:grid-cols-1 md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3"
      layout
    >
      {boards?.map((board) => (
        <motion.div
          key={board.publicId}
          layout
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{
            layout: { duration: 0.2, ease: "easeOut" },
            opacity: { duration: 0.2 },
            scale: { duration: 0.2 },
          }}
        >
          <Link
            href={`/${isTemplate ? "templates" : "boards"}/${board.publicId}`}
            aria-label={
              board.publicId === openBoardId
                ? t`Back to ${board.name}`
                : t`Open ${board.name}`
            }
            className={twMerge(
              "group relative flex w-full flex-col overflow-hidden rounded-card ring-1 ring-light-400 transition-colors ring-inset hover:bg-light-200 dark:ring-dark-300 dark:hover:bg-dark-100",
              board.publicId === openBoardId &&
                "ring-2 ring-[#0a84ff] dark:ring-[#0a84ff]",
            )}
          >
            {/* The board's sky, with a mark per label in its colour, so a
                board is known at a glance. */}
            <span
              aria-hidden="true"
              className="flex h-14 items-end gap-1 p-2"
              style={{
                backgroundImage: backgroundPreview(
                  isBoardBackground(board.background) &&
                    !isAnimatedBackground(board.background)
                    ? board.background
                    : null,
                ),
                backgroundSize: "cover",
              }}
            >
              {board.boardLabels.slice(0, 6).map((label) => (
                <span
                  key={label.publicId}
                  className="h-1 w-[18px] rounded-xs"
                  style={{
                    backgroundColor: toAppleHue(label.colourCode) ?? "#5e5ce6",
                  }}
                />
              ))}
            </span>
            <span className="flex flex-col gap-1.5 px-3.5 pt-2.5 pb-3">
              <p className="line-clamp-2 pr-7 text-sm font-semibold text-neutral-900 dark:text-dark-1000">
                {board.name}
              </p>
              <div className="flex min-w-0 items-center gap-3 text-xs text-light-900 dark:text-dark-900">
                {board.publicId === openBoardId && (
                  <span className="shrink-0 font-semibold text-[#0a84ff]">
                    {t`Open now`}
                  </span>
                )}
                <span className="shrink-0">
                  {plural(board.lists.length, {
                    one: "# list",
                    other: "# lists",
                  })}
                </span>
                {board.boardLabels.length > 0 &&
                  (showLabelNames(board.boardLabels) ? (
                    <span className="flex min-w-0 items-center gap-2">
                      {board.boardLabels.map((label) => (
                        <span
                          key={label.publicId}
                          className="flex shrink-0 items-center gap-1"
                        >
                          <LabelIcon colourCode={label.colourCode} />
                          {label.name}
                        </span>
                      ))}
                    </span>
                  ) : (
                    <Tooltip
                      delay={[100, 0]}
                      content={
                        <span className="flex flex-col gap-1 py-0.5">
                          {board.boardLabels.map((label) => (
                            <span
                              key={label.publicId}
                              className="flex items-center gap-2"
                            >
                              <LabelIcon colourCode={label.colourCode} />
                              {label.name}
                            </span>
                          ))}
                        </span>
                      }
                    >
                      <span className="flex items-center gap-1.5">
                        <span className="isolate flex items-center -space-x-0.5">
                          {board.boardLabels.map((label) => (
                            <span
                              key={label.publicId}
                              className="flex rounded-full ring-2 ring-light-50 transition-colors group-hover:ring-light-200 dark:ring-dark-50 dark:group-hover:ring-dark-100"
                            >
                              <LabelIcon colourCode={label.colourCode} />
                            </span>
                          ))}
                        </span>
                        {plural(board.boardLabels.length, {
                          one: "# label",
                          other: "# labels",
                        })}
                      </span>
                    </Tooltip>
                  ))}
              </div>
              <div
                className="absolute top-3 right-3 flex items-center gap-0.5"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
              >
                {canEditBoard && !isTemplate && (
                  <BoardLabelPicker board={board} />
                )}
                <button
                  type="button"
                  onClick={(e) =>
                    handleToggleFavorite(e, board.publicId, board.favorite)
                  }
                  className={`rounded-md p-1 transition-all hover:bg-light-400 dark:hover:bg-dark-300 ${
                    board.favorite
                      ? ""
                      : "md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100"
                  }`}
                  aria-label={
                    board.favorite
                      ? "Remove from favorites"
                      : "Add to favorites"
                  }
                >
                  {board.favorite ? (
                    <HiStar className="h-3.5 w-3.5 text-neutral-700 dark:text-dark-1000" />
                  ) : (
                    <HiOutlineStar className="h-3.5 w-3.5 text-light-900 dark:text-dark-900" />
                  )}
                </button>
              </div>
            </span>
          </Link>
        </motion.div>
      ))}
    </motion.div>
  );
}
