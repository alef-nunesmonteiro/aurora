import type { PointerEvent as ReactPointerEvent } from "react";
import { useParams } from "next/navigation";
import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  HiOutlineArrowRightEndOnRectangle,
  HiOutlineArrowTopRightOnSquare,
  HiOutlineArrowUp,
  HiOutlineBolt,
  HiOutlineChevronLeft,
  HiOutlineClock,
  HiOutlinePlus,
  HiOutlineViewColumns,
  HiOutlineXMark,
} from "react-icons/hi2";

import {
  getAssistantThreadMessages,
  getGetAssistantStatusQueryKey,
  getListAssistantThreadsQueryKey,
  useCreateAssistantThread,
  useDecideAssistantAction,
  useGetAssistantDeliveryStats,
  useGetAssistantStatus,
  useGetUser,
  useListAssistantThreads,
  useUndoAssistantAction,
} from "@kan/api-client/hooks";

import type { FloatPosition } from "./assistant-store";
import type { ThreadSummary } from "./AssistantHome";
import type { SheetKind } from "./AssistantSheets";
import type { ChatMessage } from "./AssistantThread";
import type { DeliveryDay } from "./DeliveryGrid";
import type { AssistantPart, ProposalPart } from "./stream";
import { useWorkspace } from "~/providers/workspace";
import { toIntlLocale } from "~/utils/locale";
import { twMerge } from "~/utils/twMerge";
import { hop, lookAtCaret } from "./assistant-gaze";
import {
  onAskAboutCard,
  readFloatPosition,
  saveFloatPosition,
  setAssistantFloating,
  setAssistantOpen,
  useAssistantFloating,
  useAssistantOpen,
} from "./assistant-store";
import { AssistantHistory } from "./AssistantHistory";
import { AssistantFresh, AssistantHome, threadTitle } from "./AssistantHome";
import { AssistantLogo } from "./AssistantLogo";
import { AssistantSheet } from "./AssistantSheets";
import { AssistantTab } from "./AssistantTab";
import { AssistantThread } from "./AssistantThread";
import { ClaudeInvite, ModelBadge } from "./ClaudeAccount";
import { ConversationTabs } from "./ConversationTabs";
import { ModelOfflineError, streamAssistantMessage } from "./stream";

type View = "home" | "fresh" | "thread" | "history";

const iconButton =
  "grid h-8 w-8 flex-none place-items-center rounded-full text-(--isl-fg2) transition-colors hover:bg-(--isl-hover) hover:text-(--isl-fg)";

/** The column's width; the content beside it gives up the same room. */
export const ASSISTANT_WIDTH = 420;
/** Floating, it's a little narrower and stops short of the screen's height. */
const FLOAT_WIDTH = 380;
const FLOAT_HEIGHT = 620;
/** Room it keeps from the window's edges. */
const FLOAT_MARGIN = 12;

const titlebarHeight = () =>
  parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue(
      "--titlebar-height",
    ),
  ) || 0;

/** Keeps the window on screen, its title bar always reachable. */
const clampPosition = ({ x, y }: FloatPosition): FloatPosition => {
  const width = Math.min(FLOAT_WIDTH, window.innerWidth - FLOAT_MARGIN * 2);
  const top = titlebarHeight() + FLOAT_MARGIN;
  return {
    x: Math.round(
      Math.min(
        Math.max(x, FLOAT_MARGIN),
        window.innerWidth - width - FLOAT_MARGIN,
      ),
    ),
    y: Math.round(
      Math.min(Math.max(y, top), window.innerHeight - 56 - FLOAT_MARGIN),
    ),
  };
};

/** Where it first floats: the top right, where the column was. */
const defaultPosition = (): FloatPosition =>
  clampPosition({
    x: window.innerWidth - FLOAT_WIDTH - 24,
    y: titlebarHeight() + 24,
  });

/**
 * The room the assistant takes in the row, so the page beside it shrinks
 * instead of being covered (as the card drawer does on the board).
 */
export function AssistantSpace() {
  const open = useAssistantOpen();
  // Floating, it sits over the page: no room to make.
  const floating = useAssistantFloating();
  return (
    <div
      aria-hidden="true"
      style={{ width: open && !floating ? ASSISTANT_WIDTH + 12 : 0 }}
      className={twMerge(
        "hidden h-full shrink-0 motion-reduce:transition-none md:block",
        open
          ? "transition-[width] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
          : "transition-[width] duration-[260ms] ease-[cubic-bezier(0.4,0,1,1)]",
      )}
    />
  );
}

let nextId = 0;
const localId = () => `local-${++nextId}`;

/** Tabs at once: more and the titles stop being readable. */
const MAX_CONVERSATIONS = 4;
const NO_MESSAGES: ChatMessage[] = [];
/** How long a note (and its Undo) stays at the foot of the panel. */
const NOTICE_MS = 5_000;

/** One conversation in a tab: its thread, messages and where its answer is. */
interface Conversation {
  key: string;
  mode: "fresh" | "thread";
  threadId: string | null;
  title: string;
  messages: ChatMessage[];
  /** Its answer is streaming. */
  busy: boolean;
  /** Waiting for the local model to finish another conversation's answer. */
  queued: boolean;
  error: {
    title: string;
    body: string;
    retry: string;
    offline?: boolean;
  } | null;
  /** The card asked about, if the conversation started from one. */
  cardContext: string | null;
  /** Closed, kept for Undo or while its answer finishes. */
  hidden: boolean;
}

const emptyConversation = (key: string): Conversation => ({
  key,
  mode: "fresh",
  threadId: null,
  title: t`New conversation`,
  messages: [],
  busy: false,
  queued: false,
  error: null,
  cardContext: null,
  hidden: false,
});

/**
 * The in-app assistant: a handle on the right edge, and a tall island that
 * opens from it (Ctrl+J, Esc to close). Home shows when you deliver; a
 * thread streams the local model's reply, its steps, and the changes it
 * proposes, which only happen once confirmed.
 */
export function AssistantPanel({ onBoard = false }: { onBoard?: boolean }) {
  const { i18n } = useLingui();
  const router = useRouter();
  const cardId = router.query.cardId;
  const queryClient = useQueryClient();
  const { workspace } = useWorkspace();
  const params = useParams() as { boardId?: string | string[] } | null;
  const boardPublicId = Array.isArray(params?.boardId)
    ? params.boardId[0]
    : params?.boardId;

  const open = useAssistantOpen();
  const setOpen = setAssistantOpen;
  const floating = useAssistantFloating();
  const [position, setPosition] = useState<FloatPosition | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    dx: number;
    dy: number;
  } | null>(null);
  const [text, setText] = useState("");
  // A reply arrived while closed: the handle comes out and Aurora hops.
  const [notify, setNotify] = useState(false);
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const tabRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const abortRefs = useRef(new Map<string, AbortController>());

  // Conversations side by side, one per tab; the panel shows home, the
  // history, or the active conversation.
  const [panel, setPanel] = useState<"home" | "history" | "conv">("home");
  const [convs, setConvs] = useState<Conversation[]>([]);
  const convsRef = useRef<Conversation[]>([]);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const updateConv = (
    key: string,
    patch: (conv: Conversation) => Conversation,
  ) => {
    convsRef.current = convsRef.current.map((conv) =>
      conv.key === key ? patch(conv) : conv,
    );
    setConvs(convsRef.current);
  };
  const removeConv = (key: string) => {
    convsRef.current = convsRef.current.filter((conv) => conv.key !== key);
    setConvs(convsRef.current);
  };
  const conv = convs.find((item) => item.key === activeKey && !item.hidden);
  const view: View = panel === "conv" ? (conv?.mode ?? "fresh") : panel;
  const threadId = conv?.threadId ?? null;
  const title = conv?.title ?? "";
  const messages = conv?.messages ?? NO_MESSAGES;
  const error = conv?.error ?? null;
  const cardContext = conv?.cardContext ?? null;
  const setCardContext = (value: string | null) => {
    if (conv)
      updateConv(conv.key, (current) => ({ ...current, cardContext: value }));
  };
  // Waiting counts as busy for this conversation's send button.
  const busy = !!conv && (conv.busy || conv.queued);
  const anyBusy = convs.some((item) => item.busy);

  // A short note at the foot of the panel, with Undo when there is one.
  const [notice, setNotice] = useState<{
    text: string;
    undo?: () => void;
  } | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const showNotice = (text: string, undo?: () => void) => {
    clearTimeout(noticeTimer.current);
    setNotice({ text, undo });
    noticeTimer.current = setTimeout(() => setNotice(null), NOTICE_MS);
  };
  useEffect(() => () => clearTimeout(noticeTimer.current), []);

  // Skills and limits open as sheets over the panel.
  const [sheet, setSheet] = useState<SheetKind | null>(null);
  const closeSheet = useCallback(() => setSheet(null), []);

  const workspacePublicId = workspace.publicId;
  const enabled = open && !!workspacePublicId;

  const { data: user } = useGetUser({ query: { select: (res) => res.data } });
  const { data: status } = useGetAssistantStatus({
    query: {
      enabled: open,
      select: (res) => res.data,
      staleTime: 15_000,
      // While the local model loads (or Ollama is off), check again soon,
      // so the panel says when it's ready without a reload.
      refetchInterval: (query) => {
        const data = query.state.data?.data;
        return data &&
          (!data.ready || !data.online || data.claude.login === "waiting")
          ? 2_000
          : false;
      },
    },
  });
  // The desktop app starts Ollama only when the assistant is opened, and
  // again if it closes while the panel waits for it.
  const offline = status?.local === true && status.online === false;
  useEffect(() => {
    if (open) void window.auroraDesktop?.assistant?.wake();
  }, [open, offline]);
  const { data: stats, isLoading: statsLoading } = useGetAssistantDeliveryStats(
    { workspacePublicId },
    { query: { enabled, select: (res) => res.data } },
  );
  const { data: threadList } = useListAssistantThreads(
    { workspacePublicId },
    { query: { enabled, select: (res) => res.data.threads } },
  );
  const createThread = useCreateAssistantThread();
  const decideAction = useDecideAssistantAction();
  const undoAction = useUndoAssistantAction();

  const show = useCallback(
    (next?: View) => {
      setOpen(true);
      setNotify(false);
      if (next === "home" || next === "history") setPanel(next);
      // One panel on the right at a time: the card drawer gives way.
      // Floating, it isn't on the right, so the card can stay.
      if (!floating && typeof router.query.cardId === "string") {
        const { cardId: _cardId, cardDock: _cardDock, ...query } = router.query;
        void router.push({ pathname: router.pathname, query }, undefined, {
          shallow: true,
          scroll: false,
        });
      }
      setTimeout(() => inputRef.current?.focus(), 300);
    },
    [router, setOpen, floating],
  );

  const close = useCallback(() => {
    setOpen(false);
    tabRef.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [setOpen]);

  // A card opening takes the right side: the docked assistant steps aside.
  useEffect(() => {
    if (typeof cardId === "string" && !floating) setAssistantOpen(false);
    // Only a card opening should close it, not switching to docked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardId]);

  // Floating: start where it was left, and stay on screen as the window
  // changes size.
  useEffect(() => {
    if (!floating) return;
    setPosition(clampPosition(readFloatPosition() ?? defaultPosition()));
    const onResize = () =>
      setPosition((current) => current && clampPosition(current));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [floating]);

  /** Drag it by its title bar; the buttons there still click. */
  const startDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!floating || !position || event.button !== 0) return;
    if ((event.target as HTMLElement).closest("button")) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      dx: event.clientX - position.x,
      dy: event.clientY - position.y,
    };
  };
  const moveDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag?.pointerId !== event.pointerId) return;
    setPosition(
      clampPosition({ x: event.clientX - drag.dx, y: event.clientY - drag.dy }),
    );
  };
  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (position) saveFloatPosition(position);
  };

  // Leaving the page closes it, so the next page starts with its full width.
  useEffect(() => () => setAssistantOpen(false), []);

  // Ctrl+J opens and closes it; Esc closes it.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.key.toLowerCase() === "j") {
        event.preventDefault();
        if (open) close();
        else show();
      } else if (event.key === "Escape" && open && !event.defaultPrevented) {
        close();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, close, show]);

  // Keep the newest line in view while the reply streams.
  useEffect(() => {
    const body = bodyRef.current;
    if (body && view !== "home" && view !== "history")
      body.scrollTop = body.scrollHeight;
  }, [messages, error, view]);

  /** Shows the conversation's tab and its screen. */
  const activate = (key: string) => {
    setActiveKey(key);
    setPanel("conv");
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const goHome = () => setPanel("home");

  const showHistory = () => setPanel("history");

  /**
   * A new conversation in a tab of its own, unless the tabs are full: then
   * the open one that isn't answering is reused, or nothing happens.
   */
  const newConversation = (
    patch: Partial<Conversation> = {},
  ): string | null => {
    const visible = convsRef.current.filter((conv) => !conv.hidden);
    if (visible.length >= MAX_CONVERSATIONS) {
      const idle = visible.find(
        (conv) => conv.key === activeKey && !conv.busy && !conv.queued,
      );
      if (!idle) {
        showNotice(
          t`Up to ${MAX_CONVERSATIONS} conversations open. Close one to start another.`,
        );
        return null;
      }
      updateConv(idle.key, () => ({
        ...emptyConversation(idle.key),
        ...patch,
      }));
      activate(idle.key);
      return idle.key;
    }
    const key = localId();
    const conv = { ...emptyConversation(key), ...patch };
    convsRef.current = [...convsRef.current, conv];
    setConvs(convsRef.current);
    activate(key);
    return key;
  };

  const startFresh = () => newConversation();

  const openThread = async (thread: ThreadSummary) => {
    // Already in a tab: go there.
    const open = convsRef.current.find(
      (conv) => conv.threadId === thread.publicId && !conv.hidden,
    );
    if (open) return activate(open.key);
    const key = newConversation({
      mode: "thread",
      threadId: thread.publicId,
      title: threadTitle(thread.title),
    });
    if (!key) return;
    const { data } = await getAssistantThreadMessages(thread.publicId);
    updateConv(key, (conv) => ({
      ...conv,
      messages: data.messages.flatMap((message): ChatMessage[] =>
        message.role === "tool"
          ? []
          : [
              {
                id: message.publicId,
                role: message.role,
                parts: message.parts,
              },
            ],
      ),
    }));
  };

  /** Closes a tab; Undo brings it back. An answer still running finishes. */
  const closeConversation = (key: string) => {
    const index = convsRef.current.findIndex((conv) => conv.key === key);
    const conv = convsRef.current[index];
    if (!conv) return;
    updateConv(key, (current) => ({ ...current, hidden: true }));
    if (activeKey === key) {
      const rest = convsRef.current.filter((c) => !c.hidden && c.key !== key);
      const next = rest[Math.max(0, Math.min(index, rest.length) - 1)];
      if (next) setActiveKey(next.key);
      else setPanel("home");
    }
    showNotice(
      conv.busy || conv.queued
        ? t`Conversation closed. The answer finishes in the history.`
        : t`Conversation closed`,
      () => {
        updateConv(key, (current) => ({ ...current, hidden: false }));
        activate(key);
      },
    );
    // Not answering: gone for good once Undo has had its time.
    if (!conv.busy && !conv.queued)
      setTimeout(() => {
        if (convsRef.current.find((c) => c.key === key)?.hidden)
          removeConv(key);
      }, NOTICE_MS);
  };

  /** Updates the reply being streamed (always the conversation's last message). */
  const patchReply = (
    key: string,
    patch: (reply: ChatMessage) => ChatMessage,
  ) =>
    updateConv(key, (conv) => {
      const last = conv.messages.at(-1);
      if (last?.role !== "assistant") return conv;
      return {
        ...conv,
        messages: [...conv.messages.slice(0, -1), patch(last)],
      };
    });

  /**
   * The local model answers one question at a time: a conversation asked
   * while another answers waits, shown as "in line", until that one ends.
   */
  const waitTurn = async (key: string) => {
    const othersBusy = () =>
      convsRef.current.some((conv) => conv.key !== key && conv.busy);
    if (!status?.local || !othersBusy()) return;
    updateConv(key, (conv) => ({ ...conv, queued: true }));
    while (othersBusy()) await new Promise((done) => setTimeout(done, 300));
    updateConv(key, (conv) => ({ ...conv, queued: false }));
  };

  const ask = async (
    question: string,
    {
      key: given,
      card,
      retry = false,
    }: { key?: string | null; card?: string | null; retry?: boolean } = {},
  ) => {
    const trimmed = question.trim();
    if (!trimmed || !workspacePublicId) return;
    const key = given ?? activeKey ?? newConversation();
    if (!key) return;
    const conv = convsRef.current.find((c) => c.key === key);
    if (!conv || conv.busy || conv.queued) return;
    const about = card === undefined ? conv.cardContext : card;
    hop();
    // The model hears which card it's about; the bubble shows only the question.
    const sent = about ? t`About the card "${about}": ${trimmed}` : trimmed;
    updateConv(key, (current) => ({
      ...current,
      error: null,
      cardContext: null,
      mode: "thread",
      title:
        current.mode === "fresh"
          ? trimmed.length > 30
            ? `${trimmed.slice(0, 30)}…`
            : trimmed
          : current.title,
      messages: [
        ...current.messages,
        // A retry asks the same question again: its bubble is still there.
        ...(retry
          ? []
          : [
              {
                id: localId(),
                role: "user" as const,
                parts: [{ type: "text" as const, text: trimmed }],
              },
            ]),
        {
          id: localId(),
          role: "assistant",
          parts: [],
          running: [],
          thinking: true,
        },
      ],
    }));
    // Not busy while it waits, so the one answering is the one that ends.
    await waitTurn(key);
    updateConv(key, (current) => ({ ...current, busy: true }));

    const setError = (error: Conversation["error"]) =>
      updateConv(key, (current) => ({ ...current, error }));
    try {
      let id = convsRef.current.find((c) => c.key === key)?.threadId ?? null;
      if (!id) {
        const { data } = await createThread.mutateAsync({
          data: { workspacePublicId },
        });
        id = data.publicId;
        const threadId = id;
        updateConv(key, (current) => ({ ...current, threadId }));
      }
      const controller = new AbortController();
      abortRefs.current.set(key, controller);
      await streamAssistantMessage({
        threadPublicId: id,
        text: sent,
        boardPublicId,
        signal: controller.signal,
        onEvent: (event) => {
          switch (event.type) {
            case "text":
              patchReply(key, (reply) => {
                const parts = [...reply.parts];
                const last = parts.at(-1);
                if (last?.type === "text")
                  parts[parts.length - 1] = {
                    ...last,
                    text: last.text + event.text,
                  };
                else parts.push({ type: "text", text: event.text });
                return { ...reply, parts };
              });
              break;
            case "tool":
              patchReply(key, (reply) => {
                if (event.status === "running")
                  return {
                    ...reply,
                    running: [...(reply.running ?? []), event.name],
                  };
                const running = [...(reply.running ?? [])];
                const at = running.indexOf(event.name);
                if (at >= 0) running.splice(at, 1);
                const part: AssistantPart = {
                  type: "tool",
                  name: event.name,
                  ok: event.status === "done",
                };
                return { ...reply, running, parts: [...reply.parts, part] };
              });
              break;
            case "proposal":
              patchReply(key, (reply) => ({
                ...reply,
                parts: [...reply.parts, event.part],
              }));
              break;
            case "error":
              setError(
                event.code === "no_credits"
                  ? {
                      title: t`Claude has no credits`,
                      body: t`The Claude Console account has no credits left. Ask again and the local model answers.`,
                      retry: trimmed,
                    }
                  : {
                      title: t`The reply stopped`,
                      body: t`Something went wrong halfway. Your conversation is saved.`,
                      retry: trimmed,
                    },
              );
              if (event.code === "no_credits")
                void queryClient.invalidateQueries({
                  queryKey: getGetAssistantStatusQueryKey(),
                });
              break;
            case "done": {
              const title = event.title;
              updateConv(key, (current) => ({ ...current, title }));
              if (!openRef.current) setNotify(true);
              break;
            }
            default:
              break;
          }
        },
      });
    } catch (caught) {
      if ((caught as Error).name === "AbortError") return;
      // The question stays on screen; only the empty reply goes, and the
      // error below it offers to ask again.
      updateConv(key, (current) => ({
        ...current,
        messages: current.messages.slice(0, -1),
      }));
      setError(
        caught instanceof ModelOfflineError
          ? caught.code === "model_missing"
            ? {
                title: t`The local model isn't installed`,
                body: caught.message,
                retry: trimmed,
              }
            : {
                title: t`The local model is off`,
                body: t`Aurora runs on your computer through Ollama. Open Ollama and send it again. Your conversation stays saved, and the charts on the home screen keep working.`,
                retry: trimmed,
                offline: true,
              }
          : {
              title: t`Couldn't reach Aurora`,
              body: t`Check your connection and try again.`,
              retry: trimmed,
            },
      );
    } finally {
      abortRefs.current.delete(key);
      patchReply(key, (reply) => ({ ...reply, thinking: false, running: [] }));
      updateConv(key, (current) => ({ ...current, busy: false }));
      // Closed while it answered: the answer is saved, the tab can go.
      if (convsRef.current.find((c) => c.key === key)?.hidden)
        setTimeout(() => {
          if (convsRef.current.find((c) => c.key === key)?.hidden)
            removeConv(key);
        }, NOTICE_MS);
      void queryClient.invalidateQueries({
        queryKey: getListAssistantThreadsQueryKey().slice(0, 1),
      });
    }
  };

  const replacePart = (next: AssistantPart) =>
    setConvs((current) => {
      convsRef.current = current.map((conv) => ({
        ...conv,
        messages: conv.messages.map((message) => ({
          ...message,
          parts: message.parts.map((part) =>
            part.type === "proposal" &&
            next.type === "proposal" &&
            part.actionId === next.actionId
              ? next
              : part,
          ),
        })),
      }));
      return convsRef.current;
    });

  const decide = async (
    part: ProposalPart,
    decision: "confirm" | "decline",
  ) => {
    if (!threadId) return;
    try {
      const { data } = await decideAction.mutateAsync({
        threadPublicId: threadId,
        actionId: part.actionId,
        data: { decision },
      });
      replacePart(data.part);
      // The board on screen picks up the moved or new cards.
      if (decision === "confirm") void queryClient.invalidateQueries();
    } catch (caught) {
      // The daily guardrail, or an answer already given: say so.
      showNotice(
        caught instanceof Error && caught.message
          ? caught.message
          : t`That didn't work. Try again.`,
      );
    }
  };

  const undo = async (part: ProposalPart) => {
    if (!threadId) return;
    const { data } = await undoAction.mutateAsync({
      threadPublicId: threadId,
      actionId: part.actionId,
    });
    replacePart(data.part);
    void queryClient.invalidateQueries();
  };

  // "Ask" on a card: a new conversation about it, waiting for the question.
  useEffect(
    () =>
      onAskAboutCard((card) => {
        const label = card.ticketNumber
          ? `${card.ticketNumber} · ${card.title}`
          : card.title;
        newConversation({ cardContext: label, title: card.title });
        show();
      }),
    // newConversation and show only touch state setters and the router.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [show],
  );

  const pickDay = (_day: DeliveryDay, label: string) => {
    const key = startFresh();
    if (key) void ask(t`What did I deliver on ${label}?`, { key });
  };

  const send = () => {
    const question = text;
    setText("");
    void ask(question);
  };

  // "dom 6", not "dom., 6": the short weekday's dot and comma read as noise.
  const todayLabel = new Date()
    .toLocaleDateString(toIntlLocale(i18n.locale), {
      weekday: "short",
      day: "numeric",
    })
    .replace(/[.,]/g, "");
  const online = status?.online ?? true;
  const loading = online && status?.ready === false;
  const sleepy = !online || !!error?.offline;

  return (
    <>
      <div ref={tabRef}>
        <AssistantTab hidden={open} notify={notify} onOpen={() => show()} />
      </div>

      <aside
        role="dialog"
        aria-label={t`Assistant`}
        aria-hidden={!open}
        data-open={open}
        data-floating={floating}
        style={
          floating && position
            ? {
                left: position.x,
                top: position.y,
                width: `min(${FLOAT_WIDTH}px, calc(100vw - ${FLOAT_MARGIN * 2}px))`,
                height: `min(${FLOAT_HEIGHT}px, calc(100vh - ${position.y + FLOAT_MARGIN}px))`,
              }
            : { width: `min(${ASSISTANT_WIDTH}px, calc(100vw - 24px))` }
        }
        className={twMerge(
          "assistant-isl fixed z-40 flex flex-col rounded-panel text-[13px] shadow-float",
          floating
            ? // A window of its own, over the page.
              "assistant-float"
            : // Below the window buttons, 12px from the edge, like the card
              // drawer; on the board it stops above the island's row.
              twMerge(
                "assistant-panel top-[calc(var(--titlebar-height,0px)+0.75rem)] right-3 bottom-3",
                onBoard && "md:bottom-[51px]",
              ),
          floating && !position && "invisible",
        )}
      >
        <div
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          className={twMerge(
            "flex items-center gap-1 px-2.5 pt-3 pb-2 pl-3",
            floating &&
              "cursor-grab touch-none select-none active:cursor-grabbing",
          )}
        >
          {/* Away from home, a plain way back; Aurora itself sits above the
              field you type in. */}
          {view !== "home" && (
            <button
              type="button"
              onClick={goHome}
              title={t`Home`}
              aria-label={t`Home`}
              className={iconButton}
            >
              <HiOutlineChevronLeft className="h-4 w-4" />
            </button>
          )}
          <div className="min-w-0 flex-1 truncate pl-1 text-sm font-semibold">
            {view === "home"
              ? "Aurora"
              : view === "history"
                ? t`History`
                : title}
          </div>
          {status && (
            <ModelBadge
              status={status}
              loading={loading}
              online={online}
              onOpenLimits={() => setSheet("limits")}
            />
          )}
          <button
            type="button"
            onClick={() => (view === "history" ? goHome() : showHistory())}
            className={twMerge(
              iconButton,
              view === "history" && "bg-(--isl-hover) text-(--isl-fg)",
            )}
            title={t`History`}
            aria-label={t`History`}
            aria-pressed={view === "history"}
          >
            <HiOutlineClock className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={startFresh}
            className={iconButton}
            title={t`New conversation`}
          >
            <HiOutlinePlus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setAssistantFloating(!floating)}
            className={iconButton}
            title={floating ? t`Dock to the side` : t`Float`}
            aria-label={floating ? t`Dock to the side` : t`Float`}
          >
            {floating ? (
              <HiOutlineArrowRightEndOnRectangle className="h-4 w-4" />
            ) : (
              <HiOutlineArrowTopRightOnSquare className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={close}
            className={iconButton}
            title={t`Close (Esc)`}
          >
            <HiOutlineXMark className="h-4 w-4" />
          </button>
        </div>

        <ConversationTabs
          tabs={convs
            .filter((item) => !item.hidden)
            .map((item) => ({
              key: item.key,
              title: item.title,
              busy: item.busy,
              queued: item.queued,
              needsYou: item.messages.some((message) =>
                message.parts.some(
                  (part) =>
                    part.type === "proposal" && part.status === "pending",
                ),
              ),
            }))}
          activeKey={panel === "conv" ? activeKey : null}
          max={MAX_CONVERSATIONS}
          onSelect={activate}
          onClose={closeConversation}
          onNew={startFresh}
        />

        {/* What the local model is doing, before anyone asks and waits. */}
        {status && (loading || !online) && (
          <p
            role="status"
            className="mx-3.5 mb-1 flex items-center gap-2 rounded-concentric bg-(--isl-row) px-3 py-2 text-xs text-(--isl-fg2)"
          >
            {loading
              ? t`Loading ${status.model} on your computer. The first answer takes a few seconds more.`
              : t`Ollama is off, so the local model can't answer. Open Ollama; Aurora connects on its own.`}
          </p>
        )}
        <div
          ref={bodyRef}
          aria-live="polite"
          className="flex flex-1 [scrollbar-width:thin] [scrollbar-color:var(--isl-sep)_transparent] flex-col gap-3 overflow-auto px-3.5 pt-1.5 pb-3.5 [--r-gap:14px]"
        >
          {view === "home" && status && <ClaudeInvite status={status} />}
          {view === "home" && (
            <AssistantHome
              userName={user?.name ?? ""}
              stats={stats}
              statsLoading={enabled && statsLoading}
              threads={threadList ?? []}
              onPickDay={pickDay}
              onOpenThread={(thread) => void openThread(thread)}
              onShowAll={showHistory}
            />
          )}
          {view === "history" && (
            <AssistantHistory
              workspacePublicId={workspacePublicId}
              locale={toIntlLocale(i18n.locale)}
              onOpenThread={(thread) => void openThread(thread)}
            />
          )}
          {view === "fresh" && messages.length === 0 && !error && (
            <AssistantFresh onAsk={(q) => void ask(q)} />
          )}
          {(view === "thread" || messages.length > 0 || error) && (
            <AssistantThread
              messages={messages}
              error={error}
              onRetry={() => {
                if (!error) return;
                void queryClient.invalidateQueries({
                  queryKey: getGetAssistantStatusQueryKey(),
                });
                void ask(error.retry, { retry: true });
              }}
              onDecide={decide}
              onUndo={undo}
            />
          )}
        </div>

        <div className="relative px-3 pt-2 pb-3 [--r-gap:12px]">
          {/* A note about the last thing done, with Undo when there is one. */}
          <div
            role="status"
            aria-live="polite"
            className={twMerge(
              "pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-3 rounded-full bg-(--isl-hover) py-1.5 pr-1.5 pl-4 text-xs shadow-float transition-[opacity,transform] duration-300 motion-reduce:transition-none",
              notice
                ? "pointer-events-auto translate-y-0 opacity-100"
                : "translate-y-2 opacity-0",
            )}
          >
            <span className="min-w-0">{notice?.text}</span>
            {notice?.undo && (
              <button
                type="button"
                onClick={() => {
                  notice.undo?.();
                  setNotice(null);
                }}
                className="flex-none rounded-full bg-(--isl-sep) px-3 py-1 font-semibold text-[#64d2ff]"
              >
                {t`Undo`}
              </button>
            )}
          </div>
          <div className="mx-0.5 mb-2 flex min-w-0 items-center gap-1.5">
            {/* Aurora, the one mascot: first on the row above the field, where
                it catches the eye, following the caret as you type and
                hopping when a message goes. */}
            <AssistantLogo
              className="pointer-events-none h-7 w-7 flex-none -translate-y-0.5"
              alive={open && !sleepy}
              busy={anyBusy}
              sleepy={sleepy}
            />
            {cardContext && (
              <span className="inline-flex h-6 max-w-[60%] min-w-0 items-center gap-1 rounded-full bg-(--isl-row) px-2.5 text-[11px] font-medium text-(--isl-fg)">
                <span className="truncate">{t`About: ${cardContext}`}</span>
                <button
                  type="button"
                  onClick={() => setCardContext(null)}
                  aria-label={t`Remove the card`}
                  className="-mr-1 grid h-4 w-4 flex-none place-items-center rounded-full text-(--isl-fg3) hover:text-(--isl-fg)"
                >
                  <HiOutlineXMark className="h-3 w-3" />
                </button>
              </span>
            )}
            {workspace.name && (
              <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-(--isl-row) px-2.5 text-[11px] font-medium whitespace-nowrap text-(--isl-fg2)">
                <HiOutlineViewColumns className="h-[13px] w-[13px]" />
                {workspace.name}
              </span>
            )}
            <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-(--isl-row) px-2.5 text-[11px] font-medium whitespace-nowrap text-(--isl-fg2)">
              <HiOutlineClock className="h-[13px] w-[13px]" />
              {t`Today, ${todayLabel}`}
            </span>
            <button
              type="button"
              onClick={() => setSheet("skills")}
              aria-haspopup="dialog"
              className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-(--isl-row) px-2.5 text-[11px] font-medium whitespace-nowrap text-(--isl-fg2) transition-colors hover:text-(--isl-fg)"
            >
              <HiOutlineBolt className="h-[13px] w-[13px]" />
              {t`Skills`}
            </button>
          </div>
          <div className="relative flex items-end gap-2 rounded-concentric bg-(--isl-row) py-1 pr-1 pl-3.5 shadow-[inset_0_0_0_1px_transparent] transition-shadow focus-within:shadow-[inset_0_0_0_1px_var(--isl-sep)]">
            <textarea
              ref={inputRef}
              rows={1}
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                lookAtCaret(event.target);
                event.target.style.height = "34px";
                event.target.style.height = `${Math.min(event.target.scrollHeight, 120)}px`;
              }}
              onSelect={(event) => lookAtCaret(event.currentTarget)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  send();
                }
              }}
              placeholder={t`Ask about your cards, or ask me to change something…`}
              className="h-[34px] max-h-[120px] flex-1 resize-none border-0 bg-transparent py-2 text-(--isl-fg) outline-none placeholder:text-(--isl-fg2) focus:ring-0"
            />
            <button
              type="button"
              onClick={send}
              disabled={!text.trim() || busy}
              aria-label={t`Send`}
              className="grid h-8 w-8 flex-none place-items-center rounded-full bg-(--isl-accent) text-white transition-colors disabled:cursor-default disabled:bg-(--isl-hover) disabled:text-(--isl-fg3)"
            >
              <HiOutlineArrowUp className="h-4 w-4" />
            </button>
          </div>
        </div>
        <AssistantSheet
          kind={sheet}
          onClose={closeSheet}
          onNotice={showNotice}
        />
      </aside>
    </>
  );
}
