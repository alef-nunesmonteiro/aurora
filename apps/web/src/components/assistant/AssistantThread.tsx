import type { ReactNode } from "react";
import { plural, t } from "@lingui/core/macro";
import { Fragment, useEffect, useState } from "react";
import {
  HiOutlineArrowUturnLeft,
  HiOutlineCalendarDays,
  HiOutlineCheck,
  HiOutlineClock,
  HiOutlineExclamationTriangle,
} from "react-icons/hi2";

import type { AssistantPart, ProposalPart } from "./stream";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  parts: AssistantPart[];
  /** Tool steps still running while the reply streams. */
  running?: string[];
  thinking?: boolean;
}

const toolLabel = (name: string) => {
  switch (name) {
    case "get_day_agenda":
      return t`Reading your schedule`;
    case "list_overdue_cards":
      return t`Looking for overdue cards`;
    case "find_duplicate_cards":
      return t`Looking for duplicate cards`;
    case "get_board_insights":
      return t`Counting deliveries`;
    case "schedule_cards":
      return t`Preparing the move`;
    case "create_card":
      return t`Preparing the card`;
    default:
      return t`Working`;
  }
};

/** Paragraphs, with **bold** for card names and key numbers. */
function RichText({ text }: { text: string }) {
  return (
    <div className="leading-normal">
      {text
        .split(/\n{2,}|\n/)
        .filter((line) => line.trim())
        .map((line, i) => (
          <p key={i} className="mb-1.5 last:mb-0">
            {line.split(/\*\*(.+?)\*\*/g).map((chunk, j) =>
              j % 2 ? (
                <b key={j} className="font-semibold">
                  {chunk}
                </b>
              ) : (
                <Fragment key={j}>{chunk}</Fragment>
              ),
            )}
          </p>
        ))}
    </div>
  );
}

function Step({
  name,
  done,
  failed,
}: {
  name: string;
  done: boolean;
  failed?: boolean;
}) {
  return (
    <div className="flex items-center gap-2 text-xs text-(--isl-fg2)">
      {failed ? (
        <HiOutlineExclamationTriangle className="h-4 w-4 text-[#ffb340]" />
      ) : done ? (
        <HiOutlineCheck className="h-4 w-4 text-[#30d158]" />
      ) : (
        <span className="h-3 w-3 animate-spin rounded-full border-[1.5px] border-(--isl-sep) border-t-(--isl-fg2)" />
      )}
      {toolLabel(name)}
    </div>
  );
}

/** Where the reply is about to appear: three dots and what Aurora is doing,
 *  with a word of patience when it takes long. */
function Waiting({ after }: { after: boolean }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 12_000);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div role="status" className="flex flex-col gap-1 text-xs text-(--isl-fg2)">
      <span className="flex items-center gap-2">
        <span className="assistant-dots" aria-hidden>
          <i />
          <i />
          <i />
        </span>
        {after ? t`Writing the answer` : t`Thinking`}
      </span>
      {slow && (
        <span className="pl-[26px] text-(--isl-fg3)">
          {t`Still working. This can take a moment.`}
        </span>
      )}
    </div>
  );
}

const buttonBase =
  "inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-[background-color,transform] active:scale-[.97] disabled:opacity-60";
const primary = `${buttonBase} bg-(--isl-accent) text-white hover:bg-(--isl-accent-hover)`;
const secondary = `${buttonBase} bg-(--isl-hover) hover:bg-(--isl-sep)`;

/** A change the model proposed: shown before anything happens. */
function Proposal({
  part,
  onDecide,
  onUndo,
}: {
  part: ProposalPart;
  onDecide: (
    part: ProposalPart,
    decision: "confirm" | "decline",
  ) => Promise<void>;
  onUndo: (part: ProposalPart) => Promise<void>;
}) {
  const [pending, setPending] = useState(false);
  const count = part.items.length;
  const isMove = part.kind === "schedule_card";
  const run = async (action: () => Promise<void>) => {
    setPending(true);
    try {
      await action();
    } finally {
      setPending(false);
    }
  };

  if (part.status === "declined")
    return <RichText text={t`All right, I didn't change anything.`} />;

  if (part.status === "failed")
    return (
      <div className="flex items-center gap-2 text-xs text-(--isl-fg2)">
        <HiOutlineExclamationTriangle className="h-4 w-4 flex-none text-[#ffb340]" />
        {isMove
          ? t`I couldn't move the cards.`
          : t`I couldn't create the card.`}{" "}
        {part.error}
      </div>
    );

  if (part.status === "undone")
    return (
      <div className="flex items-center gap-2 text-xs text-(--isl-fg2)">
        <HiOutlineArrowUturnLeft className="h-4 w-4" />
        {isMove
          ? t`Undone. The cards are back where they were.`
          : t`Undone. The card was removed.`}
      </div>
    );

  if (part.status === "done")
    return (
      <div className="flex items-center gap-2 text-xs text-(--isl-fg2)">
        <HiOutlineCheck className="h-4 w-4 text-[#30d158]" />
        {isMove
          ? plural(count, { one: "# card moved", other: "# cards moved" })
          : t`Card created`}
        {part.canUndo && (
          <button
            type="button"
            disabled={pending}
            onClick={() => void run(() => onUndo(part))}
            className={`${secondary} ml-auto h-7`}
          >
            <HiOutlineArrowUturnLeft className="h-4 w-4" />
            {t`Undo`}
          </button>
        )}
      </div>
    );

  const Icon = isMove ? HiOutlineCalendarDays : HiOutlineClock;
  return (
    <div className="flex flex-col gap-2 rounded-concentric bg-(--isl-row) p-3">
      <h5 className="mb-0.5 flex items-center gap-1.5 text-xs font-semibold">
        <Icon className="h-4 w-4 text-(--isl-fg2)" />
        {isMove
          ? plural(count, { one: "Move # card", other: "Move # cards" })
          : t`Create card`}
        <em className="ml-auto font-medium text-(--isl-fg2) not-italic">
          {t`check first`}
        </em>
      </h5>
      {part.items.map((item, i) => (
        <div
          key={i}
          className="flex items-center gap-2.5 rounded-card bg-[#0a84ff]/15 px-2.5 py-2 font-medium shadow-[inset_2px_0_0_#0a84ff]"
        >
          <span className="min-w-0 flex-1 truncate">{item.title}</span>
          {item.detail && (
            <small className="text-[11.5px] text-(--isl-fg2)">
              {item.detail}
            </small>
          )}
        </div>
      ))}
      <div className="mt-0.5 flex justify-end gap-1.5">
        <button
          type="button"
          disabled={pending}
          onClick={() => void run(() => onDecide(part, "decline"))}
          className={secondary}
        >
          {t`Keep as is`}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => void run(() => onDecide(part, "confirm"))}
          className={primary}
        >
          {isMove
            ? plural(count, { one: "Move card", other: "Move the #" })
            : t`Create card`}
        </button>
      </div>
    </div>
  );
}

/** The conversation: the user's bubbles, and the replies with their steps. */
export function AssistantThread({
  messages,
  error,
  onRetry,
  onDecide,
  onUndo,
}: {
  messages: ChatMessage[];
  error: { title: string; body: string; offline?: boolean } | null;
  onRetry: () => void;
  onDecide: (
    part: ProposalPart,
    decision: "confirm" | "decline",
  ) => Promise<void>;
  onUndo: (part: ProposalPart) => Promise<void>;
}) {
  return (
    <>
      {messages.map((message) => {
        if (message.role === "user")
          return (
            <div
              key={message.id}
              className="assistant-in flex flex-col items-end"
            >
              <div className="max-w-[85%] rounded-[18px_18px_6px_18px] bg-(--isl-hover) px-3 py-2 font-medium whitespace-pre-wrap">
                {message.parts
                  .map((part) => (part.type === "text" ? part.text : ""))
                  .join("")}
              </div>
            </div>
          );
        const items: ReactNode[] = message.parts.map((part, i) => {
          if (part.type === "text")
            return <RichText key={i} text={part.text} />;
          if (part.type === "tool")
            return <Step key={i} name={part.name} done failed={!part.ok} />;
          return (
            <Proposal
              key={part.actionId}
              part={part}
              onDecide={onDecide}
              onUndo={onUndo}
            />
          );
        });
        return (
          <div key={message.id} className="assistant-in flex flex-col gap-2">
            {items}
            {message.running?.map((name, i) => (
              <Step key={`running-${i}`} name={name} done={false} />
            ))}
            {message.thinking &&
              !message.running?.length &&
              message.parts.at(-1)?.type !== "text" && (
                <Waiting after={message.parts.length > 0} />
              )}
          </div>
        );
      })}
      {error && <ErrorCard error={error} onRetry={onRetry} />}
    </>
  );
}

/** What stopped the reply, and the way back; for the local model, how to start it. */
function ErrorCard({
  error,
  onRetry,
}: {
  error: { title: string; body: string; offline?: boolean };
  onRetry: () => void;
}) {
  const [help, setHelp] = useState(false);
  return (
    <div className="assistant-in flex flex-col gap-2 rounded-concentric bg-(--isl-row) p-3">
      <h5 className="flex items-center gap-1.5 text-xs font-semibold text-[#ffb340]">
        <HiOutlineExclamationTriangle className="h-4 w-4" />
        {error.title}
      </h5>
      <p className="text-xs text-(--isl-fg2)">{error.body}</p>
      {help && (
        <p className="text-xs text-(--isl-fg2)">
          {t`Open the Ollama app from the Start menu, or run "ollama serve" in a terminal. When the dot at the top turns green, Aurora is back.`}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {error.offline && !help && (
          <button
            type="button"
            onClick={() => setHelp(true)}
            className={secondary}
          >
            {t`How to start Ollama`}
          </button>
        )}
        <button type="button" onClick={onRetry} className={primary}>
          {t`Try again`}
        </button>
      </div>
    </div>
  );
}
