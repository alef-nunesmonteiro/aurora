import type { ThreadMessagesDtoOutputMessagesItemPartsItem } from "@kan/api-client/hooks";
import { tabId } from "@kan/api-client/tab-id";
import { env } from "@kan/shared/env";

export type AssistantPart = ThreadMessagesDtoOutputMessagesItemPartsItem;
export type ProposalPart = Extract<AssistantPart, { type: "proposal" }>;

/** One line of the reply stream (see the API's StreamEvent). */
export type StreamEvent =
  | { type: "message"; publicId: string; role: "user" }
  | { type: "text"; text: string }
  | { type: "tool"; name: string; status: "running" | "done" | "failed" }
  | { type: "proposal"; part: AssistantPart }
  | { type: "error"; code: string; message: string }
  | { type: "done"; publicId: string; title: string };

/** The model can't answer: Ollama is off or the model isn't pulled. */
export class ModelOfflineError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
  }
}

/**
 * Sends a message and calls `onEvent` for each line of the streamed reply.
 * Plain fetch: the generated client reads whole JSON bodies, not streams.
 */
export async function streamAssistantMessage(input: {
  threadPublicId: string;
  text: string;
  boardPublicId?: string;
  signal?: AbortSignal;
  onEvent: (event: StreamEvent) => void;
}) {
  const baseUrl = env("NEXT_PUBLIC_API_BASE_URL") ?? "/api/v1";
  const response = await fetch(
    `${baseUrl}/assistant/threads/${input.threadPublicId}/messages`,
    {
      method: "POST",
      credentials: "include",
      signal: input.signal,
      headers: { "Content-Type": "application/json", "x-tab-id": tabId },
      body: JSON.stringify({
        text: input.text,
        ...(input.boardPublicId && { boardPublicId: input.boardPublicId }),
      }),
    },
  );

  if (!response.ok || !response.body) {
    const data = (await response.json().catch(() => undefined)) as
      { message?: string; code?: string } | undefined;
    if (response.status === 503)
      throw new ModelOfflineError(
        data?.message ?? "Model offline",
        data?.code ?? "model_offline",
      );
    throw new Error(data?.message ?? `Request failed (${response.status})`);
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let newline = buffer.indexOf("\n");
    while (newline >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (line) input.onEvent(JSON.parse(line) as StreamEvent);
      newline = buffer.indexOf("\n");
    }
  }
}
