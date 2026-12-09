import type { MessagePart } from "./dto/assistant.dto.js";

export interface ScheduleMove {
  cardPublicId: string;
  title: string;
  startAt: string;
  endAt: string;
}

export type ProposalArgs =
  | { kind: "schedule_card"; moves: ScheduleMove[] }
  | {
      kind: "create_card";
      title: string;
      listPublicId: string;
      listName: string;
      startAt?: string;
      endAt?: string;
    };

/** How to put things back after a confirmed action. */
export type ProposalUndo =
  | {
      kind: "schedule_card";
      cards: {
        cardPublicId: string;
        startAt: string | null;
        endAt: string | null;
        listPublicId: string;
      }[];
    }
  | { kind: "create_card"; cardPublicId: string };

/**
 * A proposal as stored in `assistant_message.parts`: what the client sees,
 * plus what's needed to run and undo it. The response DTOs strip the extras.
 */
export type StoredProposal = Extract<MessagePart, { type: "proposal" }> & {
  args: ProposalArgs;
  undo?: ProposalUndo;
};

export type StoredPart =
  Exclude<MessagePart, { type: "proposal" }> | StoredProposal;

/** One line of the reply stream (NDJSON). */
export type StreamEvent =
  | { type: "message"; publicId: string; role: "user" }
  | { type: "text"; text: string }
  | { type: "tool"; name: string; status: "running" | "done" | "failed" }
  | { type: "proposal"; part: MessagePart }
  | { type: "error"; code: string; message: string }
  | { type: "done"; publicId: string; title: string };
