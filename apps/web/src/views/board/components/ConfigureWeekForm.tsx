import { t } from "@lingui/core/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import type { BoardWeekDtoOutputListsItemKind } from "@kan/api-client/hooks";
import {
  getGetBoardWeekQueryKey,
  useConfigureBoardWeek,
  useGetBoardWeek,
  useRolloverBoardWeek,
} from "@kan/api-client/hooks";

import Button from "~/components/Button";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { useBoardCache } from "~/utils/boardCache";

type ListKind = BoardWeekDtoOutputListsItemKind;

interface ListSetting {
  publicId: string;
  name: string;
  kind: ListKind;
  weekday: number | null;
}

const selectClassName =
  "block w-full rounded-md border-0 bg-transparent py-1 text-xs shadow-xs ring-1 ring-light-600 ring-inset focus:ring-2 focus:ring-light-700 focus:ring-inset dark:text-dark-1000 dark:ring-dark-700 dark:focus:ring-dark-700";

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "";

export function ConfigureWeekForm({
  boardPublicId,
}: {
  boardPublicId: string;
}) {
  const { closeModal } = useModal();
  const { showPopup } = usePopup();
  const boardCache = useBoardCache();
  const queryClient = useQueryClient();

  const { data: week, isLoading } = useGetBoardWeek(boardPublicId, {
    query: { enabled: !!boardPublicId, select: (res) => res.data },
  });

  const [weekMode, setWeekMode] = useState(false);
  const [timezone, setTimezone] = useState("America/Manaus");
  const [titlePattern, setTitlePattern] = useState("");
  const [titlePatternHint, setTitlePatternHint] = useState("");
  const [lists, setLists] = useState<ListSetting[]>([]);

  useEffect(() => {
    if (!week) return;
    setWeekMode(week.weekMode);
    setTimezone(week.timezone);
    setTitlePattern(week.titlePattern ?? "");
    setTitlePatternHint(week.titlePatternHint ?? "");
    setLists(
      week.lists.map((list) => ({
        publicId: list.publicId,
        name: list.name,
        kind: list.kind,
        weekday: list.weekday,
      })),
    );
  }, [week]);

  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: getGetBoardWeekQueryKey(boardPublicId),
    });
    await boardCache.invalidate(boardPublicId);
  };

  const configure = useConfigureBoardWeek({
    mutation: {
      onSuccess: async () => {
        await refresh();
        closeModal();
        showPopup({
          header: t`Week saved`,
          message: t`The lists now follow the week.`,
          icon: "success",
        });
      },
      onError: (error) =>
        showPopup({
          header: t`Unable to save the week`,
          message: errorMessage(error),
          icon: "error",
        }),
    },
  });

  const rollover = useRolloverBoardWeek({
    mutation: {
      onSuccess: async (res) => {
        await refresh();
        const { rolledOver, movedToDone, movedToInbox } = res.data;
        showPopup({
          header: rolledOver ? t`Week turned over` : t`Nothing to turn over`,
          message: rolledOver
            ? t`${movedToDone} cards went to Done and ${movedToInbox} to the Inbox.`
            : t`The day lists already show this week.`,
          icon: "success",
        });
      },
      onError: (error) =>
        showPopup({
          header: t`Unable to turn the week over`,
          message: errorMessage(error),
          icon: "error",
        }),
    },
  });

  const kindLabels: Record<ListKind, string> = {
    normal: t`Normal`,
    inbox: t`Inbox`,
    day: t`Day`,
    waiting: t`Waiting`,
    backlog: t`Backlog`,
    done: t`Done`,
  };

  const weekdayLabels = [
    t`Monday`,
    t`Tuesday`,
    t`Wednesday`,
    t`Thursday`,
    t`Friday`,
    t`Saturday`,
    t`Sunday`,
  ];

  const updateList = (publicId: string, change: Partial<ListSetting>) =>
    setLists((current) =>
      current.map((list) =>
        list.publicId === publicId ? { ...list, ...change } : list,
      ),
    );

  const handleSave = () => {
    const changed = lists.filter((list) => {
      const saved = week?.lists.find((l) => l.publicId === list.publicId);
      return (
        saved?.kind !== list.kind ||
        (list.kind === "day" && saved.weekday !== list.weekday)
      );
    });

    if (changed.some((list) => list.kind === "day" && !list.weekday)) {
      showPopup({
        header: t`Pick a weekday`,
        message: t`Every day list needs a weekday.`,
        icon: "error",
      });
      return;
    }

    configure.mutate({
      boardPublicId,
      data: {
        weekMode,
        ...(timezone !== week?.timezone && { timezone }),
        ...(titlePattern !== (week?.titlePattern ?? "") && {
          titlePattern: titlePattern || null,
        }),
        ...(titlePatternHint !== (week?.titlePatternHint ?? "") && {
          titlePatternHint: titlePatternHint || null,
        }),
        lists: changed.map((list) => ({
          listPublicId: list.publicId,
          kind: list.kind,
          ...(list.kind === "day" && list.weekday
            ? { weekday: list.weekday }
            : {}),
        })),
      },
    });
  };

  return (
    <div className="p-5">
      <h2 className="pb-1 text-sm font-semibold text-neutral-900 dark:text-dark-1000">
        {t`Set up the week`}
      </h2>
      <p className="pb-4 text-xs text-light-800 dark:text-dark-800">
        {t`Day lists show their date and turn over every Sunday at 20:00: done cards go to Done, the rest back to the Inbox.`}
      </p>

      {isLoading ? (
        <div className="h-24 animate-pulse rounded bg-light-200 dark:bg-dark-200" />
      ) : (
        <>
          <label className="mb-3 flex items-center gap-2 text-sm text-neutral-900 dark:text-dark-1000">
            <input
              type="checkbox"
              checked={weekMode}
              onChange={(e) => setWeekMode(e.target.checked)}
              className="h-4 w-4 rounded border-light-600 dark:border-dark-700"
            />
            {t`Week mode`}
          </label>

          <label
            htmlFor="week-timezone"
            className="mb-1 block text-xs font-medium text-light-900 dark:text-dark-900"
          >
            {t`Time zone`}
          </label>
          <input
            id="week-timezone"
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className={`${selectClassName} mb-4 px-2`}
          />

          <label
            htmlFor="title-pattern-hint"
            className="mb-1 block text-xs font-medium text-light-900 dark:text-dark-900"
          >
            {t`Card title format`}
          </label>
          <input
            id="title-pattern-hint"
            value={titlePatternHint}
            placeholder="[Projeto] Ddd DD/MM HH:MM · ID Nome · entrega DD/MM"
            onChange={(e) => setTitlePatternHint(e.target.value)}
            className={`${selectClassName} mb-2 px-2`}
          />
          <label
            htmlFor="title-pattern"
            className="mb-1 block text-xs font-medium text-light-900 dark:text-dark-900"
          >
            {t`Title rule (regular expression, empty turns it off)`}
          </label>
          <input
            id="title-pattern"
            value={titlePattern}
            placeholder={String.raw`^\[[^\]]+\] .+ · .+`}
            onChange={(e) => setTitlePattern(e.target.value)}
            className={`${selectClassName} mb-4 px-2 font-mono`}
          />

          <div className="max-h-[45vh] space-y-2 overflow-y-auto pr-1">
            {lists.map((list) => (
              <div
                key={list.publicId}
                className="grid grid-cols-[minmax(0,1fr)_7rem_7rem] items-center gap-2"
              >
                <span className="truncate text-xs text-neutral-900 dark:text-dark-1000">
                  {list.name}
                </span>
                <select
                  aria-label={t`Kind of ${list.name}`}
                  value={list.kind}
                  onChange={(e) =>
                    updateList(list.publicId, {
                      kind: e.target.value as ListKind,
                    })
                  }
                  className={selectClassName}
                >
                  {Object.entries(kindLabels).map(([kind, label]) => (
                    <option key={kind} value={kind}>
                      {label}
                    </option>
                  ))}
                </select>
                {list.kind === "day" ? (
                  <select
                    aria-label={t`Weekday of ${list.name}`}
                    value={list.weekday ?? ""}
                    onChange={(e) =>
                      updateList(list.publicId, {
                        weekday: Number(e.target.value) || null,
                      })
                    }
                    className={selectClassName}
                  >
                    <option value="">{t`Weekday`}</option>
                    {weekdayLabels.map((label, i) => (
                      <option key={label} value={i + 1}>
                        {label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span />
                )}
              </div>
            ))}
          </div>
        </>
      )}

      <div className="mt-5 flex items-center justify-between gap-2">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => rollover.mutate({ boardPublicId })}
          isLoading={rollover.isPending}
          disabled={!week?.weekMode}
        >
          {t`Turn the week over now`}
        </Button>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => closeModal()}>
            {t`Cancel`}
          </Button>
          <Button
            size="sm"
            onClick={handleSave}
            isLoading={configure.isPending}
            disabled={isLoading}
          >
            {t`Save`}
          </Button>
        </div>
      </div>
    </div>
  );
}
