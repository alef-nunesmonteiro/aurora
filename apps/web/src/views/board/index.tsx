import type {
  CollisionDetection,
  DragEndEvent,
  DragOverEvent,
  DragStartEvent,
  UniqueIdentifier,
} from "@dnd-kit/core";
import { useParams } from "next/navigation";
import { useRouter } from "next/router";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  horizontalListSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { t } from "@lingui/core/macro";
import { keepPreviousData, useMutation } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useForm } from "react-hook-form";
import {
  HiOutlinePlusSmall,
  HiOutlineRectangleStack,
  HiOutlineSquare3Stack3D,
} from "react-icons/hi2";

import {
  useGetBoard,
  useGetBoardDay,
  useUpdateBoard,
  useUpdateList,
} from "@kan/api-client/hooks";
import { env } from "@kan/shared/env";
import {
  addDays,
  DEFAULT_BLOCK_MINUTES,
  getWeekMonday,
  getZonedDateParts,
  getZonedTime,
  getZonedToday,
  minutesToTime,
  timeToMinutes,
} from "@kan/shared/utils";

import type { BoardView } from "./components/ViewToggle";
import type { DragData } from "./dnd/types";
import type { TodayTab } from "./today/TodaySheet";
import type { BoardCard, BoardList } from "./types";
import {
  useAssistantFloating,
  useAssistantOpen,
} from "~/components/assistant/assistant-store";
import { AuroraMark } from "~/components/AuroraMark";
import Button from "~/components/Button";
import {
  CancelCardModal,
  PostponeCardModal,
} from "~/components/CardReviewModals";
import { DeleteLabelConfirmation } from "~/components/DeleteLabelConfirmation";
import { LabelForm } from "~/components/LabelForm";
import { LockInOverlay } from "~/components/LockInOverlay";
import Modal from "~/components/modal";
import { NewWorkspaceForm } from "~/components/NewWorkspaceForm";
import { PageHead } from "~/components/PageHead";
import SkyBackdrop from "~/components/SkyBackdrop";
import { ThemeLanguageButtons } from "~/components/ThemeLanguageButtons";
import { Tooltip } from "~/components/Tooltip";
import { BoardTour } from "~/components/tour/BoardTour";
import WorkspaceModal from "~/components/WorkspaceModal";
import { EditYouTubeModal } from "~/components/YouTubeEmbed/EditYouTubeModal";
import { useBoardEvents } from "~/hooks/useBoardEvents";
import { useCollapsedLists } from "~/hooks/useCollapsedLists";
import { useDragToScroll } from "~/hooks/useDragToScroll";
import { usePermissions } from "~/hooks/usePermissions";
import { useScrollRestore } from "~/hooks/useScrollRestore";
import { useKeyboardShortcut } from "~/providers/keyboard-shortcuts";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { useWorkspace } from "~/providers/workspace";
import { getApiErrorStatus } from "~/utils/apiError";
import {
  isAnimatedBackground,
  isBoardBackground,
} from "~/utils/boardBackgrounds";
import { useBoardCache } from "~/utils/boardCache";
import { updateCardFromInput } from "~/utils/cardMutations";
import { isCardStatus } from "~/utils/cardStatus";
import { formatToArray, isPlaceholderPublicId } from "~/utils/helpers";
import { clearLastBoard, setLastBoard } from "~/utils/lastBoard";
import { useRush } from "~/utils/rush";
import { twMerge } from "~/utils/twMerge";
import { BoardLabelsModal } from "~/views/boards/components/BoardLabels";
import { DeleteCardConfirmation } from "~/views/card/components/DeleteCardConfirmation";
import { findCardInList } from "./boardUpdates";
import { BoardActionsPanel } from "./components/BoardActionsPanel";
import { BoardBackgroundForm } from "./components/BoardBackgroundForm";
import { BoardBottomBar } from "./components/BoardBottomBar";
import BoardDropdown from "./components/BoardDropdown";
import {
  BoardFilterBar,
  isBoardFiltered,
  matchesBoardFilter,
  readBoardFilter,
} from "./components/BoardFilterBar";
import CalendarView from "./components/CalendarView";
import { CardContextMenu } from "./components/CardContextMenu";
import { CardDrawer, cardDrawerQuery } from "./components/CardDrawer";
import { CardDueDateModal } from "./components/CardDueDateModal";
import CardList from "./components/CardList";
import CardPreview from "./components/CardPreview";
import { ConfigureWeekForm } from "./components/ConfigureWeekForm";
import { DeleteBoardConfirmation } from "./components/DeleteBoardConfirmation";
import { DeleteListConfirmation } from "./components/DeleteListConfirmation";
import Filters from "./components/Filters";
import { InsightsView } from "./components/InsightsView";
import {
  IslandActions,
  IslandActionsContext,
} from "./components/IslandActions";
import List from "./components/List";
import { MoveBoardForm } from "./components/MoveBoardForm";
import { NewCardForm } from "./components/NewCardForm";
import { NewEventDialog } from "./components/NewEventDialog";
import { NewListForm } from "./components/NewListForm";
import { NewTemplateForm } from "./components/NewTemplateForm";
import { StreakFlame } from "./components/StreakFlame";
import { UpdateBoardSlugForm } from "./components/UpdateBoardSlugForm";
import { WeekReportModal } from "./components/WeekReport";
import { createBoardCollisionDetection } from "./dnd/collision";
import { HardcoreLock } from "./hardcore/HardcoreLock";
import { useHardcore } from "./hardcore/useHardcore";
import { WeekReview, WeekReviewCall } from "./hardcore/WeekReview";
import { dueWeekReview } from "./hardcore/weekReviewRules";
import { PlannerPanel } from "./planner/PlannerPanel";
import { nearestFreeStart } from "./planner/plannerUtils";
import {
  isAgendaSlotId,
  isPlannerDragData,
  usePlannerActions,
} from "./planner/usePlannerActions";
import { RushOverlay } from "./rush/RushOverlay";
import { CloseDay } from "./today/CloseDay";
import { PlanDay } from "./today/PlanDay";
import { TodayIsland } from "./today/TodayIsland";
import { TodaySheet } from "./today/TodaySheet";
import { useIslandPlacement } from "./today/useIslandPlacement";
import { useToday } from "./today/useToday";
import { useCardQuickActions } from "./useCardQuickActions";

interface UpdateBoardInput {
  boardPublicId: string;
  name: string;
}

type PublicListId = string;

function getEventData(
  entity: { data: { current: unknown } } | null | undefined,
): DragData | undefined {
  return entity?.data.current as DragData | undefined;
}

/** A local date as "YYYY-MM-DD". */
const toDayKey = (date: Date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");

/** Until when "Encerrar o dia" waits after "Em 30 min" (day and minute). */
const CLOSE_SNOOZE_KEY = "aurora_close-day-snoozed-until";
/** Until when (minutes into the day) the plan ritual opens on its own. */
const PLAN_ON_LAUNCH_UNTIL = 12 * 60;

export default function BoardPage({ isTemplate }: { isTemplate?: boolean }) {
  const params = useParams() as { boardId: string | string[] } | null;
  const router = useRouter();
  const boardCache = useBoardCache();
  const { showPopup } = usePopup();
  const { workspace, selectWorkspaceById } = useWorkspace();
  const {
    openModal,
    modalContentType,
    entityId,
    isOpen,
    modalStates,
    clearModalState,
  } = useModal();
  const [selectedPublicListId, setSelectedPublicListId] =
    useState<PublicListId>("");
  const [newCardInitialDueDate, setNewCardInitialDueDate] =
    useState<Date | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState(true);

  const {
    ref: scrollRef,
    onMouseDown,
    isDragging: isDragScrolling,
  } = useDragToScroll({
    enabled: true,
    direction: "horizontal",
  });

  const {
    canCreateList,
    canEditList,
    canEditCard,
    canEditBoard,
    canCreateCard,
  } = usePermissions();
  const { isCollapsed: isListCollapsed, toggleCollapsed: toggleListCollapsed } =
    useCollapsedLists();

  const boardId = params?.boardId
    ? Array.isArray(params.boardId)
      ? params.boardId[0]
      : params.boardId
    : null;
  const cardReturnQuery = router.asPath.includes("?")
    ? `?returnUrl=${encodeURIComponent(router.asPath)}`
    : "";

  const openNewListForm = useCallback(
    (publicBoardId: string) => {
      openModal("NEW_LIST");
      setSelectedPublicListId(publicBoardId);
    },
    [openModal],
  );

  const createListShortcut = useMemo(
    () => ({
      type: "PRESS" as const,
      stroke: { key: "C" },
      action: () => boardId && canCreateList && openNewListForm(boardId),
      description: t`Create new list`,
      group: "ACTIONS" as const,
    }),
    [boardId, canCreateList, openNewListForm],
  );

  // The workspace modal uses C (new board) while it is open.
  const { tooltipContent: createListShortcutTooltipContent } =
    useKeyboardShortcut(createListShortcut, {
      enabled: !router.query.workspace,
    });

  const updateBoard = useUpdateBoard();

  const { register, handleSubmit, setValue } = useForm<UpdateBoardInput>({
    values: {
      boardPublicId: boardId ?? "",
      name: "",
    },
  });

  const onSubmit = (values: UpdateBoardInput) => {
    updateBoard.mutate({
      boardPublicId: values.boardPublicId,
      data: { name: values.name },
    });
  };

  const semanticFilters = formatToArray(router.query.dueDate) as (
    | "overdue"
    | "today"
    | "tomorrow"
    | "next-week"
    | "next-month"
    | "no-due-date"
  )[];

  const statusFilters = formatToArray(router.query.status).filter(isCardStatus);

  const boardType: "regular" | "template" = isTemplate ? "template" : "regular";

  const isFreeCloudPlan =
    env("NEXT_PUBLIC_KAN_ENV") === "cloud" && workspace.plan === "free";

  const upgradeUrl = `/upgrade/select-plan?plan=team&workspacePublicId=${workspace.publicId}&returnUrl=${encodeURIComponent(router.asPath)}`;

  const requestedView: BoardView =
    router.query.view === "calendar"
      ? "calendar"
      : router.query.view === "dashboard"
        ? "dashboard"
        : "board";

  const view: BoardView = isTemplate ? "board" : requestedView;

  const handleViewChange = (nextView: BoardView) => {
    // Picking a view gives the board focus, and leaves the full-screen
    // planner, which hides the board.
    setIsPlannerFocused(false);
    const { plannerFull: _plannerFull, ...nextQuery } = router.query;
    if (nextView === "board") {
      delete nextQuery.view;
    } else {
      nextQuery.view = nextView;
    }

    void router.push({ pathname: router.pathname, query: nextQuery });
  };

  const queryParams = {
    boardPublicId: boardId ?? "",
    members: formatToArray(router.query.members),
    labels: formatToArray(router.query.labels),
    lists: formatToArray(router.query.lists),
    ...(semanticFilters.length > 0 && {
      dueDateFilters: semanticFilters,
    }),
    ...(statusFilters.length > 0 && { statuses: statusFilters }),
    type: boardType,
    cardView: "summary" as const,
  };
  const { boardPublicId: _boardPublicId, ...boardQueryParams } = queryParams;

  const {
    data: boardData,
    isSuccess,
    isLoading: isQueryLoading,
    error,
  } = useGetBoard(queryParams.boardPublicId, boardQueryParams, {
    query: {
      enabled: !!boardId,
      placeholderData: keepPreviousData,
      retry: false,
      select: (res) => res.data,
    },
  });

  // The app starts on the last board opened; a board that is gone or out of
  // reach is forgotten, so the next start falls back to the boards.
  const loadedBoardId = boardData?.publicId;
  const boardErrorStatus = error ? getApiErrorStatus(error) : undefined;
  useEffect(() => {
    if (isTemplate) return;
    if (loadedBoardId) setLastBoard(loadedBoardId);
  }, [isTemplate, loadedBoardId]);
  useEffect(() => {
    if (boardErrorStatus === 404 || boardErrorStatus === 403) clearLastBoard();
  }, [boardErrorStatus]);
  const isWorkspaceOpen = typeof router.query.workspace === "string";
  const toggleWorkspace = () => {
    const { workspace: _workspace, ...query } = router.query;
    void router.push(
      {
        pathname: router.pathname,
        query: isWorkspaceOpen ? query : { ...query, workspace: "boards" },
      },
      undefined,
      { shallow: true, scroll: false },
    );
  };

  const todayInBoard = boardData?.weekMode
    ? getZonedToday(new Date(), boardData.timezone)
    : null;

  // The week's cards (its day lists, plus cards due this week) and how many
  // are done: the island shows it as a percentage.
  const weekProgress = useMemo(() => {
    if (!boardData) return null;
    const timeZone = boardData.timezone;
    const monday = getWeekMonday(getZonedToday(new Date(), timeZone));
    const sunday = addDays(monday, 6);
    const inWeek = (date: string | null | undefined) =>
      !!date && date >= monday && date <= sunday;
    let total = 0;
    let done = 0;
    for (const list of boardData.lists) {
      for (const card of list.cards) {
        const dueDay = card.dueDate
          ? getZonedDateParts(new Date(card.dueDate), timeZone).date
          : null;
        if (!(list.kind === "day" && inWeek(list.date)) && !inWeek(dueDay))
          continue;
        total += 1;
        if (card.status === "done") done += 1;
      }
    }
    return total > 0 ? { done, total } : null;
  }, [boardData]);

  useEffect(() => {
    if (router.isReady && boardId && !isQueryLoading) {
      if (getApiErrorStatus(error) === 404 || !boardData) {
        void router.replace("/404");
      }
    }
  }, [router, boardId, isQueryLoading, error, boardData]);

  const boardWorkspacePublicId = boardData?.workspace.publicId;
  useEffect(() => {
    if (boardWorkspacePublicId) selectWorkspaceById(boardWorkspacePublicId);
  }, [boardWorkspacePublicId, selectWorkspaceById]);

  const refetchBoard = async () => {
    if (boardId) await boardCache.refetch(queryParams.boardPublicId);
  };

  useEffect(() => {
    if (boardId) {
      setIsInitialLoading(false);
    }
  }, [boardId]);

  const isLoading = isInitialLoading || isQueryLoading;

  useScrollRestore(
    boardId,
    scrollRef,
    router,
    !isLoading && (boardData?.lists.length ?? 0) > 0,
  );

  // A week board opens on today: its list sits in the middle, once per board.
  const centeredBoardRef = useRef<string | null>(null);
  useEffect(() => {
    if (isLoading || !todayInBoard || !boardId) return;
    if (centeredBoardRef.current === boardId) return;
    centeredBoardRef.current = boardId;
    const frame = requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const scroller = scrollRef.current;
        const today = scroller?.querySelector<HTMLElement>("[data-today]");
        if (!scroller || !today) return;
        const box = today.getBoundingClientRect();
        const frameBox = scroller.getBoundingClientRect();
        scroller.scrollTo({
          left:
            scroller.scrollLeft +
            box.left -
            frameBox.left -
            (scroller.clientWidth - box.width) / 2,
          behavior: "smooth",
        });
      }),
    );
    return () => cancelAnimationFrame(frame);
  }, [isLoading, todayInBoard, boardId, scrollRef]);

  const updateListMutation = useUpdateList({
    mutation: {
      onMutate: async (args) => {
        await boardCache.cancel();

        const currentState = boardCache.getData(queryParams);

        boardCache.setData(queryParams, (oldBoard) => {
          if (!oldBoard) return oldBoard;

          const updatedLists = Array.from(oldBoard.lists);

          const sourceList = updatedLists.find(
            (list) => list.publicId === args.listPublicId,
          );

          const currentIndex = sourceList?.index;

          if (currentIndex === undefined) return oldBoard;

          const removedList = updatedLists.splice(currentIndex, 1)[0];

          if (removedList && args.data.index !== undefined) {
            updatedLists.splice(args.data.index, 0, removedList);

            return {
              ...oldBoard,
              lists: updatedLists,
            };
          }
        });

        return { previousState: currentState };
      },
      onError: (_error, _newList, context) => {
        boardCache.setData(queryParams, context?.previousState);
        showPopup({
          header: t`Unable to update list`,
          message: t`Please try again later, or contact customer support.`,
          icon: "error",
        });
      },
      onSettled: async () => {
        await boardCache.invalidate(queryParams.boardPublicId);
      },
    },
  });

  const updateCardMutation = useMutation({
    mutationFn: updateCardFromInput,
    onMutate: async (args) => {
      await boardCache.cancel();

      const currentState = boardCache.getData(queryParams);

      boardCache.setData(queryParams, (oldBoard) => {
        if (!oldBoard) return oldBoard;

        const updatedLists = Array.from(oldBoard.lists);

        const sourceList = updatedLists.find((list) =>
          list.cards.some((card) => card.publicId === args.cardPublicId),
        );
        const destinationList = updatedLists.find(
          (list) => list.publicId === args.listPublicId,
        );

        const cardToMove = sourceList?.cards.find(
          (card) => card.publicId === args.cardPublicId,
        );

        if (!cardToMove) return oldBoard;

        const removedCard = sourceList?.cards.splice(cardToMove.index, 1)[0];

        if (
          sourceList &&
          destinationList &&
          removedCard &&
          args.index !== undefined
        ) {
          destinationList.cards.splice(args.index, 0, removedCard);

          return {
            ...oldBoard,
            lists: updatedLists,
          };
        }
      });

      return { previousState: currentState };
    },
    onError: (_error, _newList, context) => {
      boardCache.setData(queryParams, context?.previousState);
      showPopup({
        header: t`Unable to update card`,
        message: t`Please try again later, or contact customer support.`,
        icon: "error",
      });
    },
    onSettled: async () => {
      await boardCache.invalidate(queryParams.boardPublicId);
    },
  });

  const quickActions = useCardQuickActions(queryParams);
  useBoardEvents(boardId ?? undefined);

  // A label created from a card's menu is added to that card.
  const newLabelCardId = useRef<string | null>(null);
  const { toggleLabel } = quickActions;
  useEffect(() => {
    const labelPublicId = modalStates.NEW_LABEL_CREATED as string | undefined;
    if (labelPublicId && newLabelCardId.current) {
      toggleLabel.mutate({
        cardPublicId: newLabelCardId.current,
        label: { publicId: labelPublicId, name: "", colourCode: null },
      });
      clearModalState("NEW_LABEL_CREATED");
    }
    if (!isOpen) newLabelCardId.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modalStates.NEW_LABEL_CREATED, isOpen]);

  const boardName = boardData?.name;
  useEffect(() => {
    if (isSuccess) {
      setValue("name", boardName || "");
    }
    // Only when the name changes, so a refetch doesn't undo one being typed.
  }, [isSuccess, boardName, setValue]);

  // The island's action box: which view it's open for, and its body.
  const [islandActionsView, setIslandActionsView] = useState<BoardView | null>(
    null,
  );
  const [islandActionsBody, setIslandActionsBody] =
    useState<HTMLElement | null>(null);
  const islandActions = useMemo(
    () => ({
      view: islandActionsView,
      element: islandActionsBody,
      close: () => setIslandActionsView(null),
    }),
    [islandActionsView, islandActionsBody, setIslandActionsView],
  );

  // A double click in the island puts one view in focus, filling the page:
  // the planner and the open card close.
  const focusView = (target: BoardView) => {
    setIsPlannerFocused(false);
    setIslandActionsView(null);
    const {
      planner: _planner,
      plannerDate: _plannerDate,
      plannerFull: _plannerFull,
      cardId: _cardId,
      cardDock: _cardDock,
      ...query
    } = router.query;
    if (target === "board") delete query.view;
    else query.view = target;
    void router.push({ pathname: router.pathname, query }, undefined, {
      shallow: true,
      scroll: false,
    });
  };

  const filterCount = (
    ["members", "labels", "lists", "dueDate", "status", "project", "q"] as const
  ).reduce((total, key) => total + formatToArray(router.query[key]).length, 0);

  const openNewCard = () => {
    const targetListPublicId = boardData?.lists[0]?.publicId;
    if (!canCreateCard || !targetListPublicId) return;
    setSelectedPublicListId(targetListPublicId);
    setNewCardInitialDueDate(null);
    openModal("NEW_CARD");
  };

  const openNewCardForDate = (date: Date) => {
    const targetListPublicId = boardData?.lists[0]?.publicId;
    if (!canCreateCard || !targetListPublicId || isFreeCloudPlan) return;

    setSelectedPublicListId(targetListPublicId);
    setNewCardInitialDueDate(date);
    openModal("NEW_CARD");
  };

  const handleCalendarCardDrop = (
    cardPublicId: string,
    dueDate: Date,
    onSettled: () => void,
  ) => {
    if (!canEditCard || isFreeCloudPlan) {
      onSettled();
      return;
    }
    // An event moves to the new day at the same time and length.
    const card = boardData?.lists
      .flatMap((list) => list.cards)
      .find((item) => item.publicId === cardPublicId);
    if (card?.startAt && card.endAt && boardData) {
      const startAt = new Date(card.startAt);
      plannerActions.scheduleAt(
        cardPublicId,
        {
          date: toDayKey(dueDate),
          time: getZonedTime(startAt, boardData.timezone),
        },
        Math.round(
          (new Date(card.endAt).getTime() - startAt.getTime()) / 60_000,
        ),
      );
      onSettled();
      return;
    }
    quickActions.setDueDate.mutate({ cardPublicId, dueDate }, { onSettled });
  };

  // A plain click opens the card in the drawer, over the board.
  const openCardInDrawer = (cardPublicId: string) => {
    const { cardDock: _cardDock, ...query } = router.query;
    void router.push(
      {
        pathname: router.pathname,
        query: cardDrawerQuery(query, cardPublicId),
      },
      undefined,
      { shallow: true, scroll: false },
    );
  };
  // A card opened from the planner docks right beside it, and the board (or
  // calendar) moves over to the far side until the card closes.
  const openCardFromPlanner = (cardPublicId: string) =>
    void router.push(
      {
        pathname: router.pathname,
        query: {
          ...cardDrawerQuery(router.query, cardPublicId),
          cardDock: "planner",
        },
      },
      undefined,
      { shallow: true, scroll: false },
    );
  const isCardDrawerOpen = typeof router.query.cardId === "string";
  const isAssistantOpen = useAssistantOpen();
  const isAssistantFloating = useAssistantFloating();
  // Modals the card page also renders: only one copy may show.
  const isBoardModal = (contentType: string) =>
    isOpen && modalContentType === contentType && !isCardDrawerOpen;

  const getCardHref = (cardPublicId: string) =>
    isTemplate
      ? `/templates/${boardId}/cards/${cardPublicId}${cardReturnQuery}`
      : `/cards/${cardPublicId}${cardReturnQuery}`;

  const [activeId, setActiveId] = useState<UniqueIdentifier | null>(null);
  // Depth: with a panel open, the board recedes (blurred, dimmed) until the
  // pointer comes back to it, or while something is being dragged.
  const [isPointerOnBoard, setIsPointerOnBoard] = useState(false);
  // With the planner open, focus is on the planner or on the board: the side
  // without it dims a little, and the planner narrows when the board has it.
  const [isPlannerFocused, setIsPlannerFocused] = useState(true);
  // The workspace open over the board: the board dims further behind it.
  const isIslandOptionOpen = typeof router.query.workspace === "string";
  const [activeWidth, setActiveWidth] = useState<number | null>(null);
  const [dragCardsByList, setDragCardsByList] = useState<Record<
    string,
    BoardCard[]
  > | null>(null);
  const [dragListOrder, setDragListOrder] = useState<BoardList[] | null>(null);
  const lastOverIdRef = useRef<UniqueIdentifier | null>(null);

  useEffect(() => {
    if (activeId == null) return;
    document.body.style.cursor = "grabbing";
    return () => {
      document.body.style.cursor = "";
    };
  }, [activeId]);

  // Project and search filter the board here; members, labels and status
  // are filtered by the server.
  const boardFilter = useMemo(
    () => readBoardFilter(router.query),
    [router.query],
  );
  const isLocallyFiltered = isBoardFiltered(boardFilter);
  const baseCardsByList = useMemo(() => {
    const map: Record<string, BoardCard[]> = {};
    boardData?.lists.forEach((list) => {
      map[list.publicId] = isLocallyFiltered
        ? list.cards.filter((card) => matchesBoardFilter(card, boardFilter))
        : list.cards;
    });
    return map;
  }, [boardData, boardFilter, isLocallyFiltered]);
  const allBoardCards = useMemo(
    () => boardData?.lists.flatMap((list) => list.cards) ?? [],
    [boardData],
  );
  const shownCardCount = useMemo(
    () =>
      Object.values(baseCardsByList).reduce(
        (total, cards) => total + cards.length,
        0,
      ),
    [baseCardsByList],
  );

  const cardsByList = dragCardsByList ?? baseCardsByList;
  const lists = useMemo(
    () => dragListOrder ?? boardData?.lists ?? [],
    [dragListOrder, boardData?.lists],
  );
  // See the comment in CardList.tsx: dnd-kit disables the reflow
  // transition for a frame whenever the items array reference changes, so
  // this needs to stay stable across renders that don't actually reorder
  // the lists.
  const listIds = useMemo(() => lists.map((list) => list.publicId), [lists]);

  // The planner docks beside the board: ?planner=1 opens it, on ?plannerDate=
  // (today by default).
  const isPlannerOpen = router.query.planner === "1";
  // Full screen: the planner takes the whole width, the week by the hour.
  const isPlannerExpanded = isPlannerOpen && router.query.plannerFull === "1";
  const plannerDate =
    typeof router.query.plannerDate === "string"
      ? router.query.plannerDate
      : null;
  const setPlannerQuery = (
    changes: Record<string, string | undefined>,
    { replace = false }: { replace?: boolean } = {},
  ) => {
    const query: Record<string, string | string[] | undefined> = {
      ...router.query,
      ...changes,
    };
    for (const key of Object.keys(query))
      if (query[key] === undefined) delete query[key];
    void router[replace ? "replace" : "push"](
      { pathname: router.pathname, query },
      undefined,
      { shallow: true, scroll: false },
    );
  };
  // Planejador on the island: opens the planner, or brings focus back to
  // it, or closes it when it already has focus.
  const togglePlanner = () => {
    if (isPlannerOpen && !isPlannerFocused) {
      setIsPlannerFocused(true);
      return;
    }
    setIsPlannerFocused(true);
    setPlannerQuery(
      isPlannerOpen
        ? { planner: undefined, plannerDate: undefined, plannerFull: undefined }
        : { planner: "1" },
    );
  };
  const openPlannerOn = (date: Date) =>
    setPlannerQuery({
      planner: "1",
      plannerDate: [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0"),
      ].join("-"),
    });
  // "Planejar o dia": until today is planned, the ritual opens on its own
  // once per launch in the morning, so "Agora não" sticks until the next
  // one. Later in the day the island still offers it.
  const { data: boardDay } = useGetBoardDay(boardId ?? "", undefined, {
    query: {
      enabled: !!boardId && !isTemplate,
      select: (res) => res.data,
    },
  });
  const isDayPlanned = !!boardDay?.plannedAt;
  const isPlanOpen = !isTemplate && router.query.plan === "1";
  const openPlan = () => setPlannerQuery({ plan: "1", today: undefined });
  const closePlan = () => setPlannerQuery({ plan: undefined });
  const plannerActions = usePlannerActions(
    queryParams,
    boardData?.timezone ?? "America/Manaus",
  );

  // The Today island: over the board when it has the screen, beside the
  // bottom island when a panel or another view shares it, inside the bottom
  // island when the window is too narrow for both.
  const today = useToday(isTemplate ? undefined : boardData);
  const rush = useRush();
  // Rush from the island: today's cards that aren't done yet.
  const rushCandidates = useMemo(
    () =>
      today.blocks
        .filter((card) => card.status !== "done")
        .map((card) => ({
          publicId: card.publicId,
          title: card.title,
          minutes: Math.max(15, card.endMinutes - card.startMinutes),
        })),
    [today.blocks],
  );
  // Hardcore Mode: when the day falls behind, the app locks until one card
  // is delivered.
  const hardcore = useHardcore({
    boardPublicId: boardData?.publicId ?? "",
    today,
    enabled: !isTemplate && !!boardData && !!canEditCard,
  });

  // "Novo evento" from the calendar: on today, at the next whole hour;
  // on another day, at 09:00.
  const [newEvent, setNewEvent] = useState<{
    date: string;
    time: string;
  } | null>(null);
  const openNewEvent = (date: Date) => {
    const day = toDayKey(date);
    const nextHour = Math.min(Math.floor(today.clock.minutes / 60) + 1, 23);
    setNewEvent({
      date: day,
      time:
        day === today.clock.today
          ? `${String(nextHour).padStart(2, "0")}:00`
          : "09:00",
    });
  };
  const isMorning = today.clock.minutes < PLAN_ON_LAUNCH_UNTIL;
  useEffect(() => {
    if (!router.isReady || isTemplate || !boardDay || boardDay.plannedAt)
      return;
    // Opening the app at night shouldn't ask to plan a day that's over.
    if (!isMorning || boardDay.date !== today.clock.today) return;
    const key = `aurora_plan-asked-${boardDay.date}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      return;
    }
    if (router.query.plan !== "1") openPlan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady, isTemplate, boardDay, isMorning]);

  // "Encerrar o dia": offered once the day's last block is over, until the
  // day is closed; "Em 30 min" asks again later.
  const isCloseOpen = !isTemplate && router.query.closeDay === "1";
  const openCloseDay = () =>
    setPlannerQuery({ closeDay: "1", today: undefined, plan: undefined });
  const closeCloseDay = () => setPlannerQuery({ closeDay: undefined });
  // "Revisar e planejar a semana": offered once its routine's time comes.
  const isWeekReviewOpen = !isTemplate && router.query.weekReview === "1";
  const weekReviewRoutine = dueWeekReview(today.routines, today.clock.minutes);
  // Snoozed until a minute of a day, on the board's clock.
  const [closeSnooze, setCloseSnooze] = useState<{
    date: string;
    minutes: number;
  } | null>(() => {
    try {
      const stored = localStorage.getItem(CLOSE_SNOOZE_KEY);
      return stored
        ? (JSON.parse(stored) as { date: string; minutes: number })
        : null;
    } catch {
      return null;
    }
  });
  const snoozeClose = () => {
    const until = {
      date: today.clock.today,
      minutes: today.clock.minutes + 30,
    };
    setCloseSnooze(until);
    try {
      localStorage.setItem(CLOSE_SNOOZE_KEY, JSON.stringify(until));
    } catch {
      // Not kept: it asks again on the next reload.
    }
  };
  const isCloseSnoozed =
    closeSnooze?.date === today.clock.today &&
    today.clock.minutes < closeSnooze.minutes;
  const lastBlockEnd = today.blocks.reduce(
    (latest, card) => Math.max(latest, card.endMinutes),
    -1,
  );
  const isCloseTime =
    !!boardDay &&
    !boardDay.closedAt &&
    lastBlockEnd >= 0 &&
    today.clock.minutes >= lastBlockEnd &&
    // The clock ticks each minute, so a snooze lifts on its own.
    !isCloseSnoozed;
  const todayPlacement = useIslandPlacement({
    view: isPlannerExpanded ? null : view,
    // Floating, the assistant is over the page, not beside it: the Today
    // island keeps its place at the top.
    hasSidePanel:
      isPlannerOpen ||
      isCardDrawerOpen ||
      (isAssistantOpen && !isAssistantFloating),
    isReady: !isTemplate && !!boardData,
  });
  const reduceMotion = useReducedMotion();
  // The island grows into the Today view; the URL keeps it, so links and the
  // back button work.
  // ?today=1 opens the day; ?today=routines opens it on its Routine tab.
  const isTodayOpen =
    !isTemplate &&
    (router.query.today === "1" || router.query.today === "routines");
  const todayTab: TodayTab =
    router.query.today === "routines" ? "routines" : "today";
  const openToday = (tab: TodayTab = "today") =>
    setPlannerQuery({ today: tab === "routines" ? "routines" : "1" });
  const closeToday = () => setPlannerQuery({ today: undefined });
  // Switching tabs leaves no step behind: Back closes Today, not the tab.
  const changeTodayTab = (tab: TodayTab) =>
    setPlannerQuery(
      { today: tab === "routines" ? "routines" : "1" },
      { replace: true },
    );
  // Routine used to be a view of its own; old links land on its tab.
  useEffect(() => {
    if (router.query.view !== "routines") return;
    setPlannerQuery({ view: undefined, today: "routines" }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.query.view]);
  const dayKeysRef = useRef({
    togglePlanner,
    isTodayOpen,
    todayTab,
    openToday,
    closeToday,
    changeTodayTab,
  });
  dayKeysRef.current = {
    togglePlanner,
    isTodayOpen,
    todayTab,
    openToday,
    closeToday,
    changeTodayTab,
  };
  const todayShortcut = useMemo(
    () => ({
      type: "PRESS" as const,
      stroke: { key: "H" },
      action: () => {
        const keys = dayKeysRef.current;
        if (keys.isTodayOpen) keys.closeToday();
        else keys.openToday();
      },
      description: t`Open or close Today`,
      group: "NAVIGATION" as const,
    }),
    [],
  );
  const routineShortcut = useMemo(
    () => ({
      type: "PRESS" as const,
      stroke: { key: "R" },
      action: () => {
        const keys = dayKeysRef.current;
        if (!keys.isTodayOpen) keys.openToday("routines");
        else if (keys.todayTab !== "routines") keys.changeTodayTab("routines");
        else keys.closeToday();
      },
      description: t`Open or close Routine`,
      group: "NAVIGATION" as const,
    }),
    [],
  );
  const plannerShortcut = useMemo(
    () => ({
      type: "PRESS" as const,
      stroke: { key: "A" },
      action: () => dayKeysRef.current.togglePlanner(),
      description: t`Open or close the planner`,
      group: "NAVIGATION" as const,
    }),
    [],
  );
  const dayKeysOn =
    !isTemplate &&
    !isOpen &&
    !isPlanOpen &&
    !isCloseOpen &&
    !newEvent &&
    !router.query.workspace;
  useKeyboardShortcut(todayShortcut, { enabled: dayKeysOn });
  useKeyboardShortcut(routineShortcut, { enabled: dayKeysOn });
  useKeyboardShortcut(plannerShortcut, { enabled: dayKeysOn });

  useEffect(() => {
    if (!isCloseOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isOpen) closeCloseDay();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  useEffect(() => {
    if (!isPlanOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isOpen) closePlan();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  useEffect(() => {
    if (!isTodayOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // A modal on top (postpone, say) closes first, and so does a field
      // or editor inside the sheet that already used the Esc.
      if (event.key === "Escape" && !event.defaultPrevented && !isOpen)
        closeToday();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const collisionDetectionStrategy: CollisionDetection = useMemo(() => {
    const boardCollisions = createBoardCollisionDetection(lastOverIdRef);
    return (args) => {
      const slots = args.droppableContainers.filter((container) =>
        isAgendaSlotId(container.id),
      );
      const onSlot = slots.length
        ? pointerWithin({ ...args, droppableContainers: slots })
        : [];
      if (onSlot.length) return onSlot;
      // Blocks and the planner's day list only drop on the agenda.
      if (isPlannerDragData(args.active.data.current)) return [];
      return boardCollisions({
        ...args,
        droppableContainers: args.droppableContainers.filter(
          (container) => !isAgendaSlotId(container.id),
        ),
      });
    };
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const canScroll = useCallback(
    (element: Element) =>
      element === scrollRef.current ||
      element.hasAttribute("data-list-scroll-id") ||
      element.hasAttribute("data-planner-scroll"),
    [scrollRef],
  );

  const handleDragStart = ({ active }: DragStartEvent): void => {
    const plannerData = active.data.current;
    if (isPlannerDragData(plannerData)) {
      setActiveId(plannerData.cardPublicId);
      setActiveWidth(260);
      return;
    }
    setActiveId(active.id);
    setActiveWidth(active.rect.current.initial?.width ?? null);
    if (getEventData(active)?.type === "CARD") {
      setDragCardsByList(baseCardsByList);
    }
  };

  const handleDragOver = ({ active, over }: DragOverEvent): void => {
    if (!over) return;

    const activeData = getEventData(active);
    if (activeData?.type !== "CARD") return;

    const overData = getEventData(over);
    const destListPublicId =
      overData?.type === "CARD" || overData?.type === "LIST_BODY"
        ? overData.listPublicId
        : undefined;
    if (!destListPublicId) return;

    setDragCardsByList((current) => {
      const lists = current ?? baseCardsByList;
      const sourceListPublicId = Object.keys(lists).find((listId) =>
        lists[listId]?.some((card) => card.publicId === active.id),
      );

      if (!sourceListPublicId || sourceListPublicId === destListPublicId) {
        return current;
      }

      const sourceCards = lists[sourceListPublicId] ?? [];
      const activeIndex = sourceCards.findIndex(
        (card) => card.publicId === active.id,
      );
      const movedCard = sourceCards[activeIndex];
      if (!movedCard) return current;

      const destCards = lists[destListPublicId] ?? [];
      const overIndex =
        overData?.type === "CARD"
          ? destCards.findIndex((card) => card.publicId === over.id)
          : -1;

      let insertAt: number;
      if (overIndex === -1) {
        insertAt = destCards.length;
      } else {
        const overRect = over.rect;
        const isBelowOverItem =
          active.rect.current.translated &&
          active.rect.current.translated.top > overRect.top + overRect.height;
        insertAt = overIndex + (isBelowOverItem ? 1 : 0);
      }

      return {
        ...lists,
        [sourceListPublicId]: [
          ...sourceCards.slice(0, activeIndex),
          ...sourceCards.slice(activeIndex + 1),
        ],
        [destListPublicId]: [
          ...destCards.slice(0, insertAt),
          movedCard,
          ...destCards.slice(insertAt),
        ],
      };
    });
  };

  const handleDragEnd = ({ active, over }: DragEndEvent): void => {
    setActiveId(null);
    setActiveWidth(null);

    // Dropped on the agenda: schedule it (a block keeps its length).
    const plannerData = active.data.current;
    const slot =
      over && isAgendaSlotId(over.id)
        ? (over.data.current as { date: string; time: string } | undefined)
        : undefined;
    if (
      slot &&
      (isPlannerDragData(plannerData) || getEventData(active)?.type === "CARD")
    ) {
      setDragCardsByList(null);
      const cardPublicId = isPlannerDragData(plannerData)
        ? plannerData.cardPublicId
        : String(active.id);
      if (!canEditCard || isPlaceholderPublicId(cardPublicId)) return;
      const duration =
        isPlannerDragData(plannerData) && plannerData.source === "agenda"
          ? plannerData.duration
          : undefined;
      // In "Planejar o dia" a card never lands on another: it slides to
      // the nearest free start that holds it, as the grid showed.
      let target = slot;
      if (
        String(over?.id).startsWith("slot:plan:") &&
        slot.date === today.clock.today
      ) {
        const start = nearestFreeStart(
          today.blocks.filter((card) => card.publicId !== cardPublicId),
          duration ?? DEFAULT_BLOCK_MINUTES,
          timeToMinutes(slot.time),
          today.clock.minutes,
        );
        if (start !== null)
          target =
            start >= 24 * 60
              ? {
                  date: addDays(slot.date, 1),
                  time: minutesToTime(start - 24 * 60),
                }
              : { date: slot.date, time: minutesToTime(start) };
      }
      plannerActions.scheduleAt(cardPublicId, target, duration);
      return;
    }
    if (isPlannerDragData(plannerData)) {
      // A block dragged off the agenda loses its time.
      if (plannerData.source === "agenda" && canEditCard)
        plannerActions.unschedule(plannerData.cardPublicId);
      return;
    }
    const activeData = getEventData(active);
    const activeIdStr = String(active.id);

    if (activeData?.type === "LIST") {
      const currentLists = boardData?.lists;
      if (
        !over ||
        !canEditList ||
        isPlaceholderPublicId(activeIdStr) ||
        !currentLists
      ) {
        return;
      }
      if (getEventData(over)?.type !== "LIST") return;

      const oldIndex = currentLists.findIndex(
        (list) => list.publicId === active.id,
      );
      const newIndex = currentLists.findIndex(
        (list) => list.publicId === over.id,
      );
      if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) return;

      setDragListOrder(arrayMove(currentLists, oldIndex, newIndex));

      updateListMutation.mutate(
        { listPublicId: activeIdStr, data: { index: newIndex } },
        { onSettled: () => setDragListOrder(null) },
      );
      return;
    }

    if (activeData?.type === "CARD") {
      const finalLists = dragCardsByList ?? baseCardsByList;

      // With the project or search filter on, a position in the list on
      // screen isn't its place in the real list: the card goes back.
      if (
        !over ||
        !canEditCard ||
        isLocallyFiltered ||
        isPlaceholderPublicId(activeIdStr)
      ) {
        setDragCardsByList(null);
        return;
      }

      const overData = getEventData(over);
      const destListPublicId =
        overData?.type === "CARD" || overData?.type === "LIST_BODY"
          ? overData.listPublicId
          : undefined;
      if (!destListPublicId || isPlaceholderPublicId(destListPublicId)) {
        setDragCardsByList(null);
        return;
      }

      const destCards = finalLists[destListPublicId] ?? [];
      const activeIndex = destCards.findIndex(
        (card) => card.publicId === active.id,
      );
      if (activeIndex === -1) {
        setDragCardsByList(null);
        return;
      }
      const rawOverIndex =
        overData?.type === "CARD"
          ? destCards.findIndex((card) => card.publicId === over.id)
          : -1;
      const overIndex =
        rawOverIndex === -1 ? destCards.length - 1 : rawOverIndex;

      const finalPreview = {
        ...finalLists,
        [destListPublicId]: arrayMove(destCards, activeIndex, overIndex),
      };
      const finalIndex =
        finalPreview[destListPublicId]?.findIndex(
          (card) => card.publicId === active.id,
        ) ?? overIndex;

      setDragCardsByList(finalPreview);

      updateCardMutation.mutate(
        {
          cardPublicId: activeIdStr,
          listPublicId: destListPublicId,
          index: finalIndex,
        },
        { onSettled: () => setDragCardsByList(null) },
      );
    }
  };

  const activeCard = useMemo(() => {
    if (activeId == null) return null;
    for (const cards of Object.values(cardsByList)) {
      const found = cards.find((card) => card.publicId === activeId);
      if (found) return found;
    }
    return null;
  }, [activeId, cardsByList]);

  // A list being dragged, shown as a lifted copy under the pointer.
  const activeList = useMemo(
    () =>
      activeId == null
        ? null
        : (lists.find((list) => list.publicId === activeId) ?? null),
    [activeId, lists],
  );

  const renderModalContent = () => {
    return (
      <>
        <Modal
          modalSize="sm"
          isVisible={isOpen && modalContentType === "DELETE_BOARD"}
        >
          <DeleteBoardConfirmation
            isTemplate={!!isTemplate}
            boardPublicId={boardId ?? ""}
          />
        </Modal>

        <Modal
          modalSize="sm"
          isVisible={isOpen && modalContentType === "DELETE_LIST"}
        >
          <DeleteListConfirmation
            listPublicId={selectedPublicListId}
            queryParams={queryParams}
          />
        </Modal>

        <Modal
          modalSize="md"
          isVisible={isOpen && modalContentType === "NEW_CARD"}
        >
          <NewCardForm
            isTemplate={!!isTemplate}
            boardData={boardData}
            listPublicId={selectedPublicListId}
            queryParams={queryParams}
            initialDueDate={newCardInitialDueDate}
          />
        </Modal>

        <Modal
          modalSize="sm"
          isVisible={isOpen && modalContentType === "NEW_LIST"}
        >
          <NewListForm
            boardPublicId={boardId ?? ""}
            queryParams={queryParams}
          />
        </Modal>

        <Modal modalSize="sm" isVisible={isBoardModal("NEW_WORKSPACE")}>
          <NewWorkspaceForm />
        </Modal>

        <Modal modalSize="sm" isVisible={isBoardModal("NEW_LABEL")}>
          <LabelForm boardPublicId={boardId ?? ""} refetch={refetchBoard} />
        </Modal>

        <Modal modalSize="sm" isVisible={isBoardModal("EDIT_LABEL")}>
          <LabelForm
            boardPublicId={boardId ?? ""}
            refetch={refetchBoard}
            isEdit
          />
        </Modal>

        <Modal modalSize="sm" isVisible={isBoardModal("DELETE_LABEL")}>
          <DeleteLabelConfirmation
            refetch={refetchBoard}
            labelPublicId={entityId}
          />
        </Modal>

        {!isTemplate && boardId && (
          <BoardLabelsModal
            boardPublicId={boardId}
            archived={boardData?.isArchived ?? false}
          />
        )}

        <Modal
          modalSize="sm"
          isVisible={isOpen && modalContentType === "UPDATE_BOARD_SLUG"}
        >
          <UpdateBoardSlugForm
            boardPublicId={boardId ?? ""}
            workspaceSlug={workspace.slug ?? ""}
            boardSlug={boardData?.slug ?? ""}
            queryParams={queryParams}
          />
        </Modal>

        <Modal
          modalSize="md"
          positionFromTop="sm"
          isVisible={isOpen && modalContentType === "BOARD_BACKGROUND"}
        >
          <BoardBackgroundForm
            boardPublicId={boardId ?? ""}
            current={
              isBoardBackground(boardData?.background)
                ? boardData.background
                : null
            }
          />
        </Modal>

        <Modal
          modalSize="md"
          isVisible={isOpen && modalContentType === "CONFIGURE_WEEK"}
        >
          <ConfigureWeekForm boardPublicId={boardId ?? ""} />
        </Modal>

        <Modal
          modalSize="sm"
          isVisible={isOpen && modalContentType === "MOVE_BOARD"}
        >
          <MoveBoardForm boardPublicId={boardId ?? ""} />
        </Modal>

        <Modal
          modalSize="sm"
          isVisible={isOpen && modalContentType === "CREATE_TEMPLATE"}
        >
          <NewTemplateForm
            workspacePublicId={workspace.publicId}
            sourceBoardPublicId={boardId ?? ""}
            sourceBoardName={boardData?.name ?? ""}
          />
        </Modal>

        <Modal modalSize="sm" isVisible={isBoardModal("EDIT_YOUTUBE")}>
          <EditYouTubeModal />
        </Modal>

        <Modal
          modalSize="sm"
          isVisible={isOpen && modalContentType === "CARD_DUE_DATE"}
        >
          <CardDueDateModal
            dueDate={
              boardData && findCardInList(boardData, entityId)?.card.dueDate
            }
            weekStartsOn={workspace.weekStartDay}
            onSelect={(dueDate) =>
              quickActions.setDueDate.mutate({
                cardPublicId: entityId,
                dueDate,
              })
            }
          />
        </Modal>
        <Modal modalSize="sm" isVisible={isBoardModal("POSTPONE_CARD")}>
          <PostponeCardModal
            cardPublicId={entityId}
            boardPublicId={boardId ?? ""}
            currentListPublicId={
              boardData && findCardInList(boardData, entityId)?.list.publicId
            }
          />
        </Modal>
        <Modal modalSize="md" isVisible={isBoardModal("WEEK_REPORT")}>
          <WeekReportModal
            boardPublicId={boardId ?? ""}
            onOpenCard={openCardFromPlanner}
          />
        </Modal>
        <Modal modalSize="sm" isVisible={isBoardModal("CANCEL_CARD")}>
          <CancelCardModal cardPublicId={entityId} />
        </Modal>
        <Modal modalSize="sm" isVisible={isBoardModal("DELETE_CARD")}>
          <DeleteCardConfirmation
            cardPublicId={entityId}
            boardPublicId={boardId ?? ""}
            returnUrl={router.asPath}
          />
        </Modal>
      </>
    );
  };

  return (
    <>
      <PageHead
        title={`${boardData?.name ?? (isTemplate ? t`Template` : t`Board`)} | ${workspace.name}`}
      />
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetectionStrategy}
        autoScroll={{ canScroll }}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
      >
        <IslandActionsContext.Provider value={islandActions}>
          <div className="relative flex h-full min-h-0">
            {!isTemplate && (
              // The sky holds still under the workspace modal.
              <SkyBackdrop
                background={boardData?.background}
                paused={typeof router.query.workspace === "string"}
              />
            )}
            {!isTemplate && (
              // Centred on the bottom island's height (48px tall, so 24px up).
              <div className="pointer-events-none absolute right-5 bottom-4 z-30 hidden md:block">
                <AuroraMark className="text-[16px] leading-none" />
              </div>
            )}
            {!isTemplate && (
              <PlannerPanel
                isOpen={isPlannerOpen}
                board={boardData}
                date={plannerDate}
                isExpanded={isPlannerExpanded}
                onToggleExpand={() =>
                  setPlannerQuery({
                    plannerFull: isPlannerExpanded ? undefined : "1",
                  })
                }
                onDateChange={(date) => setPlannerQuery({ plannerDate: date })}
                onClose={() =>
                  setPlannerQuery({
                    planner: undefined,
                    plannerDate: undefined,
                    plannerFull: undefined,
                  })
                }
                isFocused={isPlannerFocused}
                onFocusRequest={() => setIsPlannerFocused(true)}
                canEdit={!!canEditCard}
                onOpenCard={openCardFromPlanner}
                actions={plannerActions}
                onCloseDay={boardDay?.closedAt ? undefined : openCloseDay}
              />
            )}
            <div
              onPointerEnter={() => setIsPointerOnBoard(true)}
              onPointerLeave={() => setIsPointerOnBoard(false)}
              className={twMerge(
                "@container/board relative order-3 flex h-full min-w-0 flex-1 origin-center flex-col transition-[filter,transform,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                isPlannerExpanded && "hidden",
                // No blur: the side without focus just dims a little.
                !isPointerOnBoard &&
                  activeId === null &&
                  (isCardDrawerOpen || isAssistantOpen
                    ? "brightness-[0.7]"
                    : isPlannerOpen && isPlannerFocused && "brightness-[0.75]"),
                isIslandOptionOpen && "brightness-[0.5]",
                isTodayOpen && "scale-[0.985]",
              )}
            >
              {/* One compact pill over the sky: the board's name with its few
                tools beside it. The views live in the island, not here. */}
              {/* Templates keep a header: they have no island. Boards keep
                their name and tools in the island's board box (hold Board). */}
              <div
                className={twMerge(
                  "z-10 flex items-center gap-2 px-3 pt-[calc(var(--titlebar-height,0px)+0.75rem)] pb-1",
                  !isTemplate && boardData && "hidden",
                )}
              >
                {isLoading && !boardData && (
                  <div className="flex h-9 items-center rounded-full surface-solid px-4">
                    <div className="h-4 w-32 animate-pulse rounded bg-light-300 dark:bg-dark-300" />
                  </div>
                )}
                {!boardData && !isLoading && (
                  <p className="flex h-9 items-center rounded-full surface-solid px-4 text-sm font-semibold tracking-tight text-neutral-900 dark:text-dark-1000">
                    {t`${isTemplate ? "Template" : "Board"} not found`}
                  </p>
                )}
                <div className="flex min-w-0 items-center gap-0.5 rounded-full surface-solid p-1 shadow-float [&_button]:rounded-full">
                  {boardData && (
                    <form
                      onSubmit={handleSubmit(onSubmit)}
                      className="flex h-7 min-w-0 items-center border-r border-light-300 pr-2 pl-3 focus-visible:outline-hidden dark:border-white/10"
                    >
                      <input
                        id="name"
                        type="text"
                        aria-label={t`Board name`}
                        {...register("name")}
                        onBlur={
                          canEditBoard ? handleSubmit(onSubmit) : undefined
                        }
                        readOnly={!canEditBoard}
                        className="block [field-sizing:content] max-w-[40vw] min-w-[4ch] border-0 bg-transparent p-0 text-sm font-semibold tracking-tight text-neutral-900 focus:ring-0 focus-visible:outline-hidden disabled:cursor-not-allowed dark:text-dark-1000"
                      />
                    </form>
                  )}
                  {isTemplate && (
                    <div className="inline-flex cursor-default items-center justify-center rounded-md border border-light-300 bg-light-50 px-3 py-2 text-xs font-semibold whitespace-nowrap text-light-950 shadow-xs dark:border-dark-300 dark:bg-dark-50 dark:text-dark-950">
                      <span className="mr-2">
                        <HiOutlineRectangleStack />
                      </span>
                      {t`Template`}
                    </div>
                  )}
                  {!isTemplate && (
                    <>
                      {boardData && (
                        <>
                          <Filters
                            labels={boardData.labels}
                            members={boardData.workspace.members.filter(
                              (member) => member.user !== null,
                            )}
                            assignedMemberPublicIds={
                              new Set(boardData.assignedMemberPublicIds)
                            }
                            lists={boardData.allLists}
                            isLoading={!boardData}
                          />
                        </>
                      )}
                    </>
                  )}
                  <Tooltip
                    content={
                      !canCreateList
                        ? t`You don't have permission`
                        : createListShortcutTooltipContent
                    }
                  >
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        if (boardId && canCreateList) openNewListForm(boardId);
                      }}
                      disabled={!boardData || !canCreateList}
                      aria-label={t`New list`}
                    >
                      <span className="flex items-center gap-2">
                        <HiOutlinePlusSmall
                          className="h-4 w-4"
                          aria-hidden="true"
                        />
                        <span className="sr-only">{t`New list`}</span>
                      </span>
                    </Button>
                  </Tooltip>
                  <BoardDropdown
                    isTemplate={!!isTemplate}
                    isLoading={!boardData}
                    boardPublicId={boardId ?? ""}
                    isArchived={boardData?.isArchived ?? false}
                    isFavorite={boardData?.favorite}
                    boardName={boardData?.name}
                    workspaceSlug={workspace.slug ?? ""}
                    boardSlug={boardData?.slug ?? ""}
                    visibility={boardData?.visibility ?? "private"}
                  />
                </div>
              </div>

              {!isTemplate && boardData && (
                <IslandActions view="board">
                  <BoardActionsPanel
                    nameField={
                      <form
                        onSubmit={handleSubmit(onSubmit)}
                        className="flex h-9 min-w-0 items-center px-2.5"
                      >
                        <input
                          type="text"
                          aria-label={t`Board name`}
                          {...register("name")}
                          onBlur={
                            canEditBoard ? handleSubmit(onSubmit) : undefined
                          }
                          readOnly={!canEditBoard}
                          className="block w-full min-w-0 border-0 bg-transparent p-0 text-[15px] font-semibold tracking-tight text-dark-1000 focus:ring-0 focus-visible:outline-hidden"
                        />
                      </form>
                    }
                    filters={
                      <Filters
                        labels={boardData.labels}
                        members={boardData.workspace.members.filter(
                          (member) => member.user !== null,
                        )}
                        assignedMemberPublicIds={
                          new Set(boardData.assignedMemberPublicIds)
                        }
                        lists={boardData.allLists}
                        isLoading={!boardData}
                      />
                    }
                    onNewCard={openNewCard}
                    onNewList={() => {
                      if (boardId && canCreateList) openNewListForm(boardId);
                    }}
                    canCreateCard={
                      !!canCreateCard && boardData.lists.length > 0
                    }
                    canCreateList={!!canCreateList}
                    boardActions={{
                      isTemplate: false,
                      isLoading: false,
                      boardPublicId: boardId ?? "",
                      isArchived: boardData.isArchived,
                      isFavorite: boardData.favorite,
                      boardName: boardData.name,
                      workspaceSlug: workspace.slug ?? "",
                      boardSlug: boardData.slug,
                      visibility: boardData.visibility,
                    }}
                  />
                </IslandActions>
              )}

              <AnimatePresence initial={false}>
                {!isTemplate &&
                  boardData &&
                  !isTodayOpen &&
                  todayPlacement === "top" && (
                    <motion.div
                      key="today-island-top"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={
                        reduceMotion
                          ? { duration: 0 }
                          : { duration: 0.2, ease: "easeOut" }
                      }
                      className="pointer-events-none relative z-20 flex shrink-0 justify-center px-3 pt-2.5"
                    >
                      <TodayIsland
                        placement="top"
                        data={today}
                        onOpen={() => openToday()}
                        onPlan={isDayPlanned ? undefined : openPlan}
                        onCloseDay={isCloseTime ? openCloseDay : undefined}
                        onSnoozeClose={snoozeClose}
                      />
                    </motion.div>
                  )}
              </AnimatePresence>

              <CardContextMenu
                board={boardData}
                actions={quickActions}
                getCardHref={getCardHref}
                isTemplate={!!isTemplate}
                weekStartsOn={workspace.weekStartDay}
                onMoved={
                  view === "calendar"
                    ? (listName) =>
                        showPopup({
                          header: t`Card moved`,
                          message: t`The card is now in ${listName}.`,
                          icon: "success",
                        })
                    : undefined
                }
              >
                {view === "dashboard" ? (
                  boardData && (
                    <InsightsView
                      boardPublicId={boardId ?? ""}
                      onOpenCard={openCardInDrawer}
                      onOpenPlanner={() => openPlannerOn(new Date())}
                      strongGlass={isAnimatedBackground(boardData.background)}
                    />
                  )
                ) : view === "calendar" ? (
                  boardData && (
                    <CalendarView
                      lists={boardData.lists}
                      cardPrefix={boardData.workspace.cardPrefix}
                      weekStartsOn={workspace.weekStartDay}
                      isTemplate={!!isTemplate}
                      boardId={boardId ?? ""}
                      canEditCard={canEditCard}
                      canCreateCard={canCreateCard}
                      cardReturnQuery={cardReturnQuery}
                      isLocked={isFreeCloudPlan}
                      upgradeUrl={upgradeUrl}
                      onDateClick={openNewCardForDate}
                      timeZone={boardData.timezone}
                      onNewEvent={isTemplate ? undefined : openNewEvent}
                      onDaySelect={openPlannerOn}
                      onCardDrop={handleCalendarCardDrop}
                    />
                  )
                ) : (
                  <div
                    ref={scrollRef}
                    data-tour="lists"
                    onMouseDown={onMouseDown}
                    // Scrolling settles on the start of a list, so none is
                    // left half hidden at the edge. Off while dragging a
                    // card or list, or while drag-scrolling the board.
                    className={twMerge(
                      "scrollbar-w-none scrollbar-track-rounded-xs scrollbar-thumb-rounded-xs scrollbar-h-[8px] z-0 scrollbar flex-1 snap-x snap-mandatory scroll-pl-[10px] scrollbar-thumb-light-400 scrollbar-track-light-200 overflow-x-scroll overflow-y-hidden overscroll-contain md:snap-proximity md:scroll-pl-3 dark:scrollbar-thumb-dark-300 dark:scrollbar-track-dark-100",
                      (isDragScrolling || activeId !== null) && "snap-none",
                    )}
                  >
                    {isLoading ? (
                      <div className="ml-8 flex">
                        <div className="mr-5 h-[500px] w-[18rem] animate-pulse rounded-panel surface-solid" />
                        <div className="mr-5 h-[275px] w-[18rem] animate-pulse rounded-panel surface-solid" />
                        <div className="mr-5 h-[375px] w-[18rem] animate-pulse rounded-panel surface-solid" />
                      </div>
                    ) : boardData ? (
                      <>
                        {boardData.lists.length === 0 ? (
                          <div className="z-10 flex h-full w-full flex-col items-center justify-center space-y-8 pb-[150px]">
                            <div className="flex flex-col items-center">
                              <HiOutlineSquare3Stack3D className="h-10 w-10 text-light-800 dark:text-dark-800" />
                              <p className="mt-4 mb-2 text-[14px] font-bold text-light-1000 dark:text-dark-950">
                                {t`No lists`}
                              </p>
                              <p className="text-[14px] text-light-900 dark:text-dark-900">
                                {canCreateList
                                  ? t`Get started by creating a new list`
                                  : t`No lists have been created yet`}
                              </p>
                            </div>
                            <Tooltip
                              content={
                                !canCreateList
                                  ? t`You don't have permission`
                                  : undefined
                              }
                            >
                              <Button
                                onClick={() => {
                                  if (boardId && canCreateList)
                                    openNewListForm(boardId);
                                }}
                                disabled={!canCreateList}
                              >
                                {t`Create new list`}
                              </Button>
                            </Tooltip>
                          </div>
                        ) : (
                          <>
                            <SortableContext
                              items={listIds}
                              strategy={horizontalListSortingStrategy}
                            >
                              {/* No header above: the lists start a step below
                                  the window's edge, and end 12px above the
                                  island (51px), however tall the top is. */}
                              {!isTemplate && (
                                <div className="sticky left-0 z-10 flex w-fit max-w-[100vw] items-end px-[10px] pt-[calc(var(--titlebar-height,0px)+0.75rem)] md:px-3">
                                  <BoardFilterBar
                                    cards={allBoardCards}
                                    shown={shownCardCount}
                                  />
                                </div>
                              )}
                              <div
                                className={twMerge(
                                  "flex h-full w-max items-start pt-[calc(var(--titlebar-height,0px)+0.75rem)] pb-[63px]",
                                  !isTemplate &&
                                    "h-[calc(100%-var(--titlebar-height,0px)-2.5rem)] pt-3",
                                )}
                              >
                                <div className="min-w-[10px] md:min-w-3" />
                                {lists.map((list) => (
                                  <List
                                    key={`list.${list.publicId}`}
                                    list={list}
                                    cardCount={
                                      (cardsByList[list.publicId] ?? list.cards)
                                        .length
                                    }
                                    doneCount={
                                      (
                                        cardsByList[list.publicId] ?? list.cards
                                      ).filter((card) => card.status === "done")
                                        .length
                                    }
                                    isToday={
                                      !!todayInBoard &&
                                      list.kind === "day" &&
                                      list.date === todayInBoard
                                    }
                                    dimBackdrop={isAnimatedBackground(
                                      boardData.background,
                                    )}
                                    // Days already past start folded; the
                                    // stored toggle flips that default.
                                    isCollapsed={
                                      !!todayInBoard &&
                                      list.kind === "day" &&
                                      !!list.date &&
                                      list.date < todayInBoard
                                        ? !isListCollapsed(list.publicId)
                                        : isListCollapsed(list.publicId)
                                    }
                                    onToggleCollapse={() =>
                                      toggleListCollapsed(list.publicId)
                                    }
                                    setSelectedPublicListId={(publicListId) => {
                                      setNewCardInitialDueDate(null);
                                      setSelectedPublicListId(publicListId);
                                    }}
                                  >
                                    <CardList
                                      listPublicId={list.publicId}
                                      cards={
                                        cardsByList[list.publicId] ?? list.cards
                                      }
                                      cardPrefix={
                                        boardData.workspace.cardPrefix
                                      }
                                      canEditCard={!!canEditCard}
                                      freezeHeight={dragCardsByList !== null}
                                      getCardHref={getCardHref}
                                      onOpenCard={openCardInDrawer}
                                    />
                                  </List>
                                ))}
                                <div className="min-w-[calc(100vw-18rem)] md:min-w-3" />
                              </div>
                            </SortableContext>
                          </>
                        )}
                      </>
                    ) : null}
                  </div>
                )}
              </CardContextMenu>
            </div>
            <CardDrawer
              isTemplate={isTemplate}
              dock={
                router.query.cardDock === "planner" &&
                isPlannerOpen &&
                !isPlannerExpanded
                  ? "planner"
                  : "right"
              }
            />
            {/* Outside the board column: its depth blur would otherwise blur
              and re-anchor these fixed layers. */}
            {renderModalContent()}
            {!isTemplate && boardData && isTodayOpen && (
              <>
                <div
                  aria-hidden="true"
                  onClick={closeToday}
                  className="fixed inset-0 z-[44] bg-black/45 backdrop-blur-[3px]"
                />
                <TodaySheet
                  data={today}
                  onOpenPlanner={() => {
                    setIsPlannerFocused(true);
                    setPlannerQuery({ planner: "1", today: undefined });
                  }}
                  onCloseDay={boardDay?.closedAt ? undefined : openCloseDay}
                  boardPublicId={boardData.publicId}
                  timeZone={boardData.timezone}
                  canEdit={!!canEditCard}
                  onClose={closeToday}
                  tab={todayTab}
                  onTabChange={changeTodayTab}
                  onRetime={plannerActions.retime}
                  actions={plannerActions}
                  backlogListPublicId={
                    boardData.lists.find((list) => list.kind === "backlog")
                      ?.publicId ?? null
                  }
                />
              </>
            )}
            {!isTemplate && boardData && isCloseOpen && (
              <>
                <div
                  aria-hidden="true"
                  onClick={closeCloseDay}
                  className="fixed inset-0 z-[44] bg-black/45 backdrop-blur-[3px]"
                />
                <CloseDay
                  board={boardData}
                  today={today}
                  canEdit={!!canEditCard}
                  onClose={closeCloseDay}
                />
              </>
            )}
            {!isTemplate && boardData && newEvent && (
              <NewEventDialog
                board={boardData}
                date={newEvent.date}
                time={newEvent.time}
                onClose={() => setNewEvent(null)}
              />
            )}
            {!isTemplate && boardData && isPlanOpen && (
              <>
                <div
                  aria-hidden="true"
                  onClick={closePlan}
                  className="fixed inset-0 z-[44] bg-black/45 backdrop-blur-[3px]"
                />
                <PlanDay
                  board={boardData}
                  today={today}
                  actions={plannerActions}
                  canEdit={!!canEditCard}
                  onClose={closePlan}
                />
              </>
            )}
            {!isTemplate && <LockInOverlay />}
            {!isTemplate && boardData && (
              <RushOverlay board={boardData} canEdit={!!canEditCard} />
            )}
            {!isTemplate && <BoardTour ready={!!boardData && !isLoading} />}
            {!isTemplate &&
              boardData &&
              !!canEditCard &&
              weekReviewRoutine &&
              !isWeekReviewOpen &&
              !hardcore.locked &&
              !hardcore.warning &&
              !isCloseOpen &&
              !isPlanOpen && (
                <WeekReviewCall
                  onStart={() =>
                    setPlannerQuery({
                      weekReview: "1",
                      today: undefined,
                      plan: undefined,
                    })
                  }
                />
              )}
            {!isTemplate && boardData && isWeekReviewOpen && (
              <>
                <div
                  aria-hidden="true"
                  onClick={() => setPlannerQuery({ weekReview: undefined })}
                  className="fixed inset-0 z-[44] bg-black/45 backdrop-blur-[3px]"
                />
                <WeekReview
                  board={boardData}
                  today={today}
                  routinePublicId={weekReviewRoutine?.publicId ?? null}
                  canEdit={!!canEditCard}
                  onClose={() => setPlannerQuery({ weekReview: undefined })}
                  onDone={() => {
                    setIsPlannerFocused(true);
                    setPlannerQuery({ weekReview: undefined, planner: "1" });
                  }}
                />
              </>
            )}
            {!isTemplate && boardData && (
              <HardcoreLock
                board={boardData}
                today={today}
                hardcore={hardcore}
                canEdit={!!canEditCard}
                onCloseDay={openCloseDay}
              />
            )}
            {!isTemplate && <WorkspaceModal boardName={boardData?.name} />}
            {!isTemplate && boardData && (
              <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4">
                <div className="group/bottom relative">
                  <ThemeLanguageButtons />
                  <BoardBottomBar
                    boardPublicId={boardId ?? ""}
                    view={isPlannerExpanded ? null : view}
                    onChangeView={handleViewChange}
                    isPlannerOpen={isPlannerOpen}
                    isPlannerFocused={isPlannerFocused}
                    onTogglePlanner={togglePlanner}
                    weekProgress={weekProgress}
                    boardName={boardData.name}
                    isWorkspaceOpen={isWorkspaceOpen}
                    onToggleWorkspace={toggleWorkspace}
                    onOpenToday={() => openToday()}
                    onOpenWeekReport={() => openModal("WEEK_REPORT")}
                    filterCount={filterCount}
                    onFocusView={focusView}
                    onOpenPlanner={() => {
                      setIsPlannerFocused(true);
                      setPlannerQuery({ planner: "1" });
                    }}
                    onFocusPlanner={() => {
                      // The planner fills the page; the open card closes.
                      setIsPlannerFocused(true);
                      setIslandActionsView(null);
                      setPlannerQuery({
                        planner: "1",
                        plannerFull: "1",
                        cardId: undefined,
                        cardDock: undefined,
                      });
                    }}
                    actionsView={islandActionsView}
                    onActionsViewChange={setIslandActionsView}
                    actionsBodyRef={setIslandActionsBody}
                    onRush={
                      canEditCard && rushCandidates.length
                        ? () =>
                            rush.open(
                              rushCandidates,
                              "island",
                              boardData.publicId,
                            )
                        : undefined
                    }
                    streakSlot={
                      boardId ? (
                        <StreakFlame
                          boardPublicId={boardId}
                          onCloseDay={
                            boardDay?.closedAt ? undefined : openCloseDay
                          }
                        />
                      ) : undefined
                    }
                    todaySlot={
                      !isTodayOpen && todayPlacement === "merged" ? (
                        <TodayIsland
                          placement="merged"
                          data={today}
                          onOpen={() => openToday()}
                          onPlan={isDayPlanned ? undefined : openPlan}
                          onCloseDay={isCloseTime ? openCloseDay : undefined}
                        />
                      ) : undefined
                    }
                  />
                  {!isTodayOpen && todayPlacement === "docked" && (
                    <div className="absolute bottom-1 left-[calc(100%+0.75rem)]">
                      <TodayIsland
                        placement="docked"
                        data={today}
                        onOpen={() => openToday()}
                        onPlan={isDayPlanned ? undefined : openPlan}
                        onCloseDay={isCloseTime ? openCloseDay : undefined}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </IslandActionsContext.Provider>
        {/* Portalled so the scroll container's stacking and offsets can't clip or shift it. */}
        {boardData &&
          createPortal(
            <DragOverlay
              dropAnimation={(activeCard ?? activeList) ? undefined : null}
            >
              {activeCard ? (
                <div style={activeWidth ? { width: activeWidth } : undefined}>
                  <CardPreview
                    card={activeCard}
                    cardPrefix={boardData.workspace.cardPrefix}
                  />
                </div>
              ) : activeList ? (
                <div className="w-[18rem] rotate-[1.5deg] cursor-grabbing rounded-panel bg-black/85 px-2 py-2 shadow-float">
                  <p className="px-3 py-1 text-sm font-medium text-dark-1000">
                    {activeList.name}
                  </p>
                  <div className="mt-1 space-y-1.5">
                    {(cardsByList[activeList.publicId] ?? activeList.cards)
                      .slice(0, 4)
                      .map((card) => (
                        <p
                          key={card.publicId}
                          className="truncate rounded-lg bg-dark-200 px-3 py-2 text-xs text-dark-950"
                        >
                          {card.title}
                        </p>
                      ))}
                  </div>
                </div>
              ) : null}
            </DragOverlay>,
            document.body,
          )}
      </DndContext>
    </>
  );
}
