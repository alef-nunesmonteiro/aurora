import { t } from "@lingui/core/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { HiOutlinePencil, HiOutlineTrash } from "react-icons/hi2";

import {
  deleteAssistantThread,
  getListAssistantThreadsQueryKey,
  renameAssistantThread,
  useListAssistantThreads,
} from "@kan/api-client/hooks";

import type { ThreadSummary } from "./AssistantHome";
import { twMerge } from "~/utils/twMerge";
import { threadTitle } from "./AssistantHome";

const HISTORY_LIMIT = 200;
const UNDO_MS = 5_000;

type Group = "today" | "yesterday" | "week" | "older";
const GROUPS: { key: Group; label: () => string }[] = [
  { key: "today", label: () => t`Today` },
  { key: "yesterday", label: () => t`Yesterday` },
  { key: "week", label: () => t`This week` },
  { key: "older", label: () => t`Earlier` },
];

/** Local midnights apart, so "yesterday" means the calendar day. */
function groupOf(iso: string): Group {
  const day = (date: Date) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((day(new Date()) - day(new Date(iso))) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return "week";
  return "older";
}

const whenLabel = (iso: string, group: Group, locale: string) =>
  new Date(iso).toLocaleString(
    locale,
    group === "today" || group === "yesterday"
      ? { hour: "2-digit", minute: "2-digit" }
      : group === "week"
        ? { weekday: "short" }
        : { day: "numeric", month: "short" },
  );

/**
 * Every conversation, newest first and by day, with a search on the title.
 * Hovering one shows rename and delete; a delete waits a few seconds, with
 * Undo, before it reaches the server.
 */
export function AssistantHistory({
  workspacePublicId,
  locale,
  onOpenThread,
}: {
  workspacePublicId: string;
  locale: string;
  onOpenThread: (thread: ThreadSummary) => void;
}) {
  const queryClient = useQueryClient();
  const params = { workspacePublicId, limit: HISTORY_LIMIT };
  const { data: threads, isLoading } = useListAssistantThreads(params, {
    query: { select: (res) => res.data.threads },
  });
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [renamed, setRenamed] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<ThreadSummary | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const refresh = () =>
    // Both lists, the home's 5 and this one's 200, under one prefix.
    queryClient.invalidateQueries({
      queryKey: getListAssistantThreadsQueryKey().slice(0, 1),
    });

  // Leaving the history mid-countdown still deletes.
  const pendingRef = useRef(pending);
  useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (pendingRef.current)
        void deleteAssistantThread(pendingRef.current.publicId);
    },
    [],
  );

  const remove = (thread: ThreadSummary) => {
    clearTimeout(timer.current);
    if (pending) void deleteAssistantThread(pending.publicId);
    setPending(thread);
    timer.current = setTimeout(() => {
      void deleteAssistantThread(thread.publicId).then(refresh);
      setPending(null);
    }, UNDO_MS);
  };

  const rename = (thread: ThreadSummary, title: string) => {
    setEditing(null);
    const clean = title.trim();
    if (!clean || clean === threadTitle(thread.title)) return;
    setRenamed((current) => ({ ...current, [thread.publicId]: clean }));
    void renameAssistantThread(thread.publicId, { title: clean }).then(refresh);
  };

  const groups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const shown = (threads ?? [])
      .filter((thread) => thread.publicId !== pending?.publicId)
      .map((thread) => ({
        ...thread,
        title: renamed[thread.publicId] ?? thread.title,
      }))
      .filter(
        (thread) =>
          !needle || threadTitle(thread.title).toLowerCase().includes(needle),
      );
    return GROUPS.map((group) => ({
      ...group,
      threads: shown.filter(
        (thread) => groupOf(thread.updatedAt) === group.key,
      ),
    })).filter((group) => group.threads.length);
  }, [threads, query, pending, renamed]);

  return (
    <div className="flex flex-col gap-1">
      <input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t`Search conversations`}
        aria-label={t`Search conversations`}
        className="mb-1 w-full rounded-block border-0 bg-(--isl-row) px-3 py-2 text-[13px] text-(--isl-fg) placeholder:text-(--isl-fg3) focus:ring-2 focus:ring-(--isl-accent) focus:outline-none"
      />
      {isLoading && (
        <div className="flex flex-col gap-1.5" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className="h-9 animate-pulse rounded-block bg-(--isl-row)"
            />
          ))}
        </div>
      )}
      {!isLoading && !groups.length && (
        <p className="py-6 text-center text-xs text-(--isl-fg3)">
          {query.trim()
            ? t`No conversation called "${query.trim()}".`
            : t`No conversations yet. Ask something to start one.`}
        </p>
      )}
      {groups.map((group) => (
        <section key={group.key}>
          <h6 className="m-1 mt-2 text-[11px] font-semibold text-(--isl-fg2)">
            {group.label()}
          </h6>
          {group.threads.map((thread) => (
            <div
              key={thread.publicId}
              className="group/thread flex items-center gap-2 rounded-block px-2 py-1.5 transition-colors focus-within:bg-(--isl-row) hover:bg-(--isl-row)"
            >
              {editing === thread.publicId ? (
                <input
                  autoFocus
                  defaultValue={threadTitle(thread.title)}
                  aria-label={t`Conversation name`}
                  onFocus={(event) => event.currentTarget.select()}
                  onBlur={(event) => rename(thread, event.currentTarget.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter")
                      rename(thread, event.currentTarget.value);
                    if (event.key === "Escape") {
                      event.stopPropagation();
                      setEditing(null);
                    }
                  }}
                  className="min-w-0 flex-1 rounded-md border-0 bg-(--isl-hover) px-2 py-1 text-[13px] text-(--isl-fg) focus:ring-2 focus:ring-(--isl-accent) focus:outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenThread(thread)}
                  className="min-w-0 flex-1 truncate py-1 text-left font-medium"
                >
                  {threadTitle(thread.title)}
                </button>
              )}
              <small className="text-[11px] whitespace-nowrap text-(--isl-fg3) group-focus-within/thread:hidden group-hover/thread:hidden">
                {whenLabel(thread.updatedAt, group.key, locale)}
              </small>
              <span className="hidden gap-0.5 group-focus-within/thread:flex group-hover/thread:flex">
                <button
                  type="button"
                  onClick={() => setEditing(thread.publicId)}
                  aria-label={t`Rename`}
                  title={t`Rename`}
                  className="grid h-7 w-7 place-items-center rounded-md text-(--isl-fg2) hover:bg-(--isl-sep) hover:text-(--isl-fg)"
                >
                  <HiOutlinePencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => remove(thread)}
                  aria-label={t`Delete`}
                  title={t`Delete`}
                  className="grid h-7 w-7 place-items-center rounded-md text-(--isl-fg2) hover:bg-(--isl-sep) hover:text-(--isl-fg)"
                >
                  <HiOutlineTrash className="h-3.5 w-3.5" />
                </button>
              </span>
            </div>
          ))}
        </section>
      ))}
      <div
        role="status"
        aria-live="polite"
        className={twMerge(
          "sticky bottom-0 mt-2 flex items-center gap-3 self-center rounded-full bg-(--isl-hover) py-1.5 pr-1.5 pl-4 text-xs shadow-float transition-[opacity,transform] duration-300 motion-reduce:transition-none",
          pending
            ? "translate-y-0 opacity-100"
            : "pointer-events-none translate-y-2 opacity-0",
        )}
      >
        {pending && t`Conversation deleted`}
        <button
          type="button"
          tabIndex={pending ? 0 : -1}
          onClick={() => {
            clearTimeout(timer.current);
            setPending(null);
          }}
          className="rounded-full bg-(--isl-sep) px-3 py-1 font-semibold text-[#64d2ff]"
        >
          {t`Undo`}
        </button>
      </div>
    </div>
  );
}
