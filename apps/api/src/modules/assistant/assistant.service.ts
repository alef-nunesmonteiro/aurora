import type { ModelMessage } from "ai";
import type { Response } from "express";
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { isStepCount, streamText } from "ai";

import * as assistantRepo from "@kan/db/repository/assistant.repo";
import * as weekRepo from "@kan/db/repository/week.repo";
import * as workspaceRepo from "@kan/db/repository/workspace.repo";
import { createLogger } from "@kan/logger";
import {
  assertBoardAccess,
  assertPermission,
} from "@kan/server/utils/permissions";
import {
  addDays,
  getWeekMonday,
  getZonedDateParts,
  getZonedDayRange,
  getZonedTime,
  getZonedToday,
} from "@kan/shared/utils";

import type { User } from "../../common/interfaces/user.interface.js";
import type {
  StoredPart,
  StoredProposal,
  StreamEvent,
} from "./assistant.types.js";
import type { ClaudeModelKey, Skill } from "./claude-auth.js";
import type { MessagePart } from "./dto/assistant.dto.js";
import type { KeyProvider } from "./key-vault.js";
import { db } from "../../common/session.util.js";
import { BoardService } from "../board/board.service.js";
import { CardService } from "../card/card.service.js";
import { PlannerService } from "../planner/planner.service.js";
import {
  assertModelOnline,
  getLanguageModel,
  getModelName,
  getPreferredProvider,
  isModelLoaded,
  listLocalModels,
  resolveActiveModel,
  warmUpModel,
} from "./assistant.model.js";
import { buildTools } from "./assistant.tools.js";
import {
  addChanges,
  cancelClaudeLogin,
  changesToday,
  claudeLoginState,
  claudeLogout,
  hasClaudeCli,
  isSignedIn,
  markNoCredits,
  readSettings,
  skillsFor,
  startClaudeLogin,
  writeSettings,
} from "./claude-auth.js";
import { deleteKey, getKey, hasKey, saveKey } from "./key-vault.js";

const logger = createLogger("assistant");

const DEFAULT_TITLE = "New conversation";
const GRID_WEEKS = 20;
const PROJECT_WEEKS = 7;
const MAX_PROJECTS = 6;
/** `[Project]` at the start of a title, as the planner reads it. */
const PROJECT_PREFIX = /^\[([^\]]+)\]/;

type Thread = NonNullable<Awaited<ReturnType<typeof assistantRepo.getThread>>>;

/** The part as the client sees it: no stored arguments or undo data. */
export const toPublicPart = (part: StoredPart): MessagePart => {
  if (part.type !== "proposal") return part;
  const { args: _args, undo: _undo, ...rest } = part;
  return rest;
};

const titleFrom = (text: string) => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > 60 ? `${line.slice(0, 59)}…` : line;
};

@Injectable()
export class AssistantService {
  constructor(
    private readonly boardService: BoardService,
    private readonly cardService: CardService,
    private readonly plannerService: PlannerService,
  ) {}

  async status() {
    const { name, online, local } = await resolveActiveModel();
    // Local and not in memory yet: start loading it now, and say so.
    let ready = true;
    if (local && online) {
      ready = await isModelLoaded();
      if (!ready) void warmUpModel();
    }
    const settings = readSettings();
    const [available, signedIn] = await Promise.all([
      hasClaudeCli(),
      isSignedIn(),
    ]);
    return {
      model: name,
      online,
      local,
      ready,
      claude: {
        available,
        signedIn,
        ...claudeLoginState(),
        model: settings.model,
        localOnly: settings.localOnly,
      },
    };
  }

  preferences() {
    const settings = readSettings();
    return {
      maxSteps: settings.maxSteps,
      dailyChanges: settings.dailyChanges,
      changesToday: changesToday(localToday()),
      skills: settings.skills,
    };
  }

  updatePreferences(change: {
    maxSteps?: number;
    dailyChanges?: number;
    skills?: Skill[];
  }) {
    writeSettings(change, false);
    return this.preferences();
  }

  /** Who answers, the local models, and the user's own cloud keys. */
  async models() {
    const settings = readSettings();
    const [provider, local] = await Promise.all([
      getPreferredProvider(),
      listLocalModels(),
    ]);
    return {
      provider,
      local,
      ollamaModel: getModelName(),
      cloud: {
        openai: { hasKey: hasKey("openai"), model: settings.openaiModel },
        gemini: { hasKey: hasKey("gemini"), model: settings.geminiModel },
      },
    };
  }

  async pickModel(input: {
    provider: "claude" | "ollama" | "openai" | "gemini";
    model?: string;
  }) {
    if (input.provider === "claude")
      writeSettings({ cloud: null, localOnly: false });
    else if (input.provider === "ollama")
      writeSettings({
        cloud: null,
        localOnly: true,
        ...(input.model ? { ollamaModel: input.model } : {}),
      });
    else {
      if (!(await getKey(input.provider)))
        throw new BadRequestException("Add the API key first.");
      writeSettings({
        cloud: input.provider,
        ...(input.model
          ? {
              [input.provider === "openai" ? "openaiModel" : "geminiModel"]:
                input.model,
            }
          : {}),
      });
    }
    return this.models();
  }

  /**
   * Tries the key with the provider (listing its models costs nothing),
   * then keeps it encrypted and makes that provider answer.
   */
  async saveKey(input: { provider: KeyProvider; key: string; model?: string }) {
    const check =
      input.provider === "openai"
        ? fetch("https://api.openai.com/v1/models", {
            headers: { Authorization: `Bearer ${input.key}` },
            signal: AbortSignal.timeout(10_000),
          })
        : fetch("https://generativelanguage.googleapis.com/v1beta/models", {
            headers: { "x-goog-api-key": input.key },
            signal: AbortSignal.timeout(10_000),
          });
    let ok: boolean;
    try {
      ok = (await check).ok;
    } catch {
      throw new ServiceUnavailableException(
        "Couldn't reach the provider. Check your internet and try again.",
      );
    }
    if (!ok)
      throw new BadRequestException(
        "This key didn't work. Check that you copied the whole key.",
      );
    await saveKey(input.provider, input.key);
    return this.pickModel({ provider: input.provider, model: input.model });
  }

  deleteKey(provider: KeyProvider) {
    deleteKey(provider);
    if (readSettings().cloud === provider) writeSettings({ cloud: null });
    return this.models();
  }

  async renameThread(input: {
    threadPublicId: string;
    userId: string;
    title: string;
  }) {
    const thread = await this.getThread(input);
    await assistantRepo.renameThread(db, {
      threadId: thread.id,
      title: input.title,
    });
    return serializeThread({ ...thread, title: input.title });
  }

  async startClaudeLogin() {
    if (!(await hasClaudeCli()))
      throw new ServiceUnavailableException(
        "Anthropic's CLI (ant) isn't installed on this computer.",
      );
    startClaudeLogin();
    return this.status();
  }

  cancelClaudeLogin() {
    cancelClaudeLogin();
    return this.status();
  }

  async claudeLogout() {
    await claudeLogout();
    return this.status();
  }

  updateClaudeSettings(change: {
    model?: ClaudeModelKey;
    localOnly?: boolean;
  }) {
    writeSettings(change);
    return this.status();
  }

  async listThreads(input: {
    workspacePublicId: string;
    userId: string;
    limit?: number;
  }) {
    const workspace = await this.getWorkspace(input);
    const threads = await assistantRepo.listThreads(db, {
      userId: input.userId,
      workspaceId: workspace.id,
      limit: input.limit ?? 20,
    });
    return { threads: threads.map(serializeThread) };
  }

  async createThread(input: {
    workspacePublicId: string;
    title?: string;
    userId: string;
  }) {
    const workspace = await this.getWorkspace(input);
    const thread = await assistantRepo.createThread(db, {
      userId: input.userId,
      workspaceId: workspace.id,
      title: input.title ?? DEFAULT_TITLE,
    });
    return serializeThread(thread);
  }

  async getThreadMessages(input: { threadPublicId: string; userId: string }) {
    const thread = await this.getThread(input);
    const messages = await assistantRepo.listMessages(db, thread.id);
    return {
      thread: serializeThread(thread),
      messages: messages.map((message) => ({
        publicId: message.publicId,
        role: message.role,
        parts: (message.parts as StoredPart[]).map(toPublicPart),
        createdAt: message.createdAt.toISOString(),
      })),
    };
  }

  async deleteThread(input: { threadPublicId: string; userId: string }) {
    const thread = await this.getThread(input);
    await assistantRepo.softDeleteThread(db, thread.id);
    return { success: true };
  }

  /**
   * Saves the user's message, then streams the reply as NDJSON lines (see
   * StreamEvent) and saves it too. Throws a 503 before anything is written
   * when Ollama can't be reached, so the panel can say so.
   */
  async sendMessage(
    input: {
      threadPublicId: string;
      text: string;
      boardPublicId?: string;
      user: User;
    },
    res: Response,
  ) {
    const thread = await this.getThread({
      threadPublicId: input.threadPublicId,
      userId: input.user.id,
    });
    const active = await assertModelOnline();

    const workspace = await workspaceRepo.getById(db, thread.workspaceId);
    if (!workspace) throw new NotFoundException("Workspace not found");
    const boards = (
      await this.boardService.all({
        workspacePublicId: workspace.publicId,
        userId: input.user.id,
      })
    ).map((board) => ({ publicId: board.publicId, name: board.name }));

    const history = await assistantRepo.listMessages(db, thread.id);
    const userMessage = await assistantRepo.createMessage(db, {
      threadId: thread.id,
      role: "user",
      parts: [{ type: "text", text: input.text }],
    });
    const title =
      thread.title === DEFAULT_TITLE && history.length === 0
        ? titleFrom(input.text)
        : thread.title;
    await assistantRepo.touchThread(db, { threadId: thread.id, title });

    res.status(200);
    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();
    const send = (event: StreamEvent) =>
      res.write(`${JSON.stringify(event)}\n`);
    send({ type: "message", publicId: userMessage.publicId, role: "user" });

    const abort = new AbortController();
    res.on("close", () => abort.abort());

    const proposals = new Map<string, StoredProposal>();
    const parts: StoredPart[] = [];
    const appendText = (text: string) => {
      const last = parts.at(-1);
      if (last?.type === "text") last.text += text;
      else parts.push({ type: "text", text });
    };

    const boardPublicId =
      input.boardPublicId &&
      boards.some((board) => board.publicId === input.boardPublicId)
        ? input.boardPublicId
        : boards[0]?.publicId;

    // The user's guardrails and skills, read once for this reply.
    const settings = readSettings();

    // The board's time zone, so "Monday 9am" means the user's Monday.
    const timezone =
      (boardPublicId
        ? (await weekRepo.getBoardWeek(db, boardPublicId))?.timezone
        : undefined) ?? "UTC";

    try {
      const result = streamText({
        model: getLanguageModel(active.provider),
        system: systemPrompt({
          userName: input.user.name,
          boards,
          boardPublicId,
          timezone,
          skills: skillsFor(input.text),
          changesLeft: Math.max(
            0,
            settings.dailyChanges - changesToday(localToday()),
          ),
        }),
        messages: [
          // The last turns are enough, and keep the local model's window free.
          ...toModelMessages(history.slice(-12)),
          { role: "user", content: input.text },
        ],
        tools: buildTools(
          { userId: input.user.id, boardPublicId, boards, proposals },
          this.plannerService,
        ),
        // Guardrail: the user's cap on tool steps for one question.
        stopWhen: isStepCount(settings.maxSteps),
        abortSignal: abort.signal,
      });

      for await (const chunk of result.fullStream) {
        switch (chunk.type) {
          case "text-delta":
            appendText(chunk.text);
            send({ type: "text", text: chunk.text });
            break;
          case "tool-call":
            send({ type: "tool", name: chunk.toolName, status: "running" });
            break;
          case "tool-result": {
            parts.push({ type: "tool", name: chunk.toolName, ok: true });
            send({ type: "tool", name: chunk.toolName, status: "done" });
            const proposal = proposals.get(chunk.toolCallId);
            if (proposal) {
              parts.push(proposal);
              send({ type: "proposal", part: toPublicPart(proposal) });
            }
            break;
          }
          case "tool-error":
            logger.warn(
              { tool: chunk.toolName, error: chunk.error },
              "Assistant tool failed",
            );
            parts.push({ type: "tool", name: chunk.toolName, ok: false });
            send({ type: "tool", name: chunk.toolName, status: "failed" });
            break;
          case "error":
            throw chunk.error;
          default:
            break;
        }
      }
    } catch (error) {
      if (!abort.signal.aborted) {
        logger.error({ error }, "Assistant reply failed");
        // The Console organization ran out: the local model takes over and
        // the panel says why.
        const noCredits =
          active.provider === "anthropic" &&
          /credit balance is too low/i.test(String(errorText(error)));
        if (noCredits) markNoCredits();
        send({
          type: "error",
          code: noCredits ? "no_credits" : "reply_failed",
          message: noCredits
            ? "Your Claude Console account has no credits left."
            : "The reply stopped halfway. Try again.",
        });
      }
    }

    const assistantMessage = await assistantRepo.createMessage(db, {
      threadId: thread.id,
      role: "assistant",
      parts,
    });
    await assistantRepo.touchThread(db, { threadId: thread.id });
    if (!res.writableEnded) {
      send({ type: "done", publicId: assistantMessage.publicId, title });
      res.end();
    }
  }

  /** Runs or declines a proposal the model made. */
  async decide(input: {
    threadPublicId: string;
    actionId: string;
    decision: "confirm" | "decline";
    user: User;
  }) {
    const { message, parts, proposal } = await this.findProposal(input);
    if (proposal.status !== "pending")
      throw new BadRequestException("This action was already answered");

    // Guardrail: no more confirmed changes than the user allows a day.
    const today = localToday();
    const count = proposal.items.length;
    if (input.decision === "confirm") {
      const { dailyChanges } = readSettings();
      if (changesToday(today) + count > dailyChanges)
        throw new BadRequestException(
          `Today's limit of ${dailyChanges} changes is reached. Raise it in Limits, or go on tomorrow.`,
        );
    }

    if (input.decision === "decline") {
      proposal.status = "declined";
    } else {
      try {
        proposal.undo = await this.runProposal(proposal, input.user);
        proposal.status = "done";
        proposal.canUndo = true;
        addChanges(today, count);
      } catch (error) {
        logger.warn({ error }, "Assistant action failed");
        proposal.status = "failed";
        proposal.error =
          error instanceof Error ? error.message : "The action failed";
      }
    }
    await assistantRepo.updateMessageParts(db, {
      messageId: message.id,
      parts,
    });
    return { part: toPublicPart(proposal) };
  }

  async undo(input: { threadPublicId: string; actionId: string; user: User }) {
    const { message, parts, proposal } = await this.findProposal(input);
    if (proposal.status !== "done" || !proposal.undo)
      throw new BadRequestException("There's nothing to undo here");

    const who = { userId: input.user.id, userName: input.user.name };
    const undo = proposal.undo;
    if (undo.kind === "create_card") {
      await this.cardService.delete({
        cardPublicId: undo.cardPublicId,
        ...who,
      });
    } else {
      for (const card of undo.cards) {
        if (card.startAt && card.endAt)
          await this.plannerService.schedule({
            cardPublicId: card.cardPublicId,
            startAt: new Date(card.startAt),
            endAt: new Date(card.endAt),
            ...who,
          });
        else
          await this.plannerService.unschedule({
            cardPublicId: card.cardPublicId,
            ...who,
          });
        const now = await assistantRepo.getCardPlacement(db, card.cardPublicId);
        if (now && now.listPublicId !== card.listPublicId)
          await this.cardService.update({
            cardPublicId: card.cardPublicId,
            listPublicId: card.listPublicId,
            ...who,
          });
      }
    }
    proposal.status = "undone";
    proposal.canUndo = false;
    await assistantRepo.updateMessageParts(db, {
      messageId: message.id,
      parts,
    });
    return { part: toPublicPart(proposal) };
  }

  /**
   * Cards delivered per day over the last 20 weeks, and per project per week
   * over the last 7. A card counts once, on the last day it was marked done,
   * and only while it's still done (the planner insights' rule).
   */
  async deliveryStats(input: {
    workspacePublicId: string;
    boardPublicId?: string;
    userId: string;
  }) {
    const workspace = await this.getWorkspace(input);
    const publicIds = input.boardPublicId
      ? [input.boardPublicId]
      : (
          await this.boardService.all({
            workspacePublicId: input.workspacePublicId,
            userId: input.userId,
          })
        ).map((board) => board.publicId);

    const boards = [];
    for (const publicId of publicIds) {
      const board = await weekRepo.getBoardWeek(db, publicId);
      if (board?.workspaceId !== workspace.id) continue;
      await assertBoardAccess(db, input.userId, board);
      boards.push(board);
    }
    if (input.boardPublicId && !boards.length)
      throw new NotFoundException(`Board ${input.boardPublicId} not found`);

    const timezone = boards[0]?.timezone ?? "UTC";
    const today = getZonedToday(new Date(), timezone);
    const thisMonday = getWeekMonday(today);
    const gridFrom = addDays(thisMonday, -7 * (GRID_WEEKS - 1));
    const projectFrom = addDays(thisMonday, -7 * (PROJECT_WEEKS - 1));

    const { cards, events } = await assistantRepo.getDeliveryData(db, {
      boardIds: boards.map((board) => board.id),
      from: getZonedDayRange(gridFrom, timezone).start,
    });
    const byId = new Map(cards.map((card) => [card.id, card]));
    const deliveredOn = new Map<number, string>();
    for (const event of events) {
      if (byId.get(event.cardId)?.status !== "done") continue;
      const day = getZonedDateParts(event.createdAt, timezone).date;
      const previous = deliveredOn.get(event.cardId);
      if (!previous || day > previous) deliveredOn.set(event.cardId, day);
    }

    const days = Array.from({ length: GRID_WEEKS * 7 }, (_, i) => ({
      date: addDays(gridFrom, i),
      delivered: 0,
    }));
    const dayIndex = new Map(days.map((day, i) => [day.date, i]));
    const weeks = Array.from({ length: PROJECT_WEEKS }, (_, i) =>
      addDays(projectFrom, i * 7),
    );
    const projects = new Map<string, number[]>();

    for (const [cardId, day] of deliveredOn) {
      const index = dayIndex.get(day);
      const entry = index === undefined ? undefined : days[index];
      if (entry) entry.delivered += 1;
      if (day < projectFrom) continue;
      const card = byId.get(cardId);
      if (!card) continue;
      const name =
        PROJECT_PREFIX.exec(card.title)?.[1]?.trim() ??
        card.firstLabel ??
        card.boardName;
      const week = Math.floor(
        (Date.parse(`${day}T12:00:00Z`) -
          Date.parse(`${projectFrom}T12:00:00Z`)) /
          (7 * 86_400_000),
      );
      if (week < 0 || week >= PROJECT_WEEKS) continue;
      const weekly =
        projects.get(name) ?? Array.from({ length: PROJECT_WEEKS }, () => 0);
      weekly[week] = (weekly[week] ?? 0) + 1;
      projects.set(name, weekly);
    }

    return {
      timezone,
      today,
      days,
      weeks,
      projects: [...projects.entries()]
        .map(([name, weekly]) => ({
          name,
          weekly,
          total: weekly.reduce((sum, value) => sum + value, 0),
        }))
        .sort((a, b) => b.total - a.total)
        .slice(0, MAX_PROJECTS),
    };
  }

  private async runProposal(proposal: StoredProposal, user: User) {
    const who = { userId: user.id, userName: user.name };
    const args = proposal.args;
    if (args.kind === "create_card") {
      const card = await this.cardService.create({
        title: args.title,
        description: "",
        listPublicId: args.listPublicId,
        labelPublicIds: [],
        memberPublicIds: [],
        position: "end",
        ...who,
      });
      if (args.startAt && args.endAt)
        await this.plannerService.schedule({
          cardPublicId: card.publicId,
          startAt: new Date(args.startAt),
          endAt: new Date(args.endAt),
          ...who,
        });
      return { kind: "create_card" as const, cardPublicId: card.publicId };
    }

    const before = [];
    for (const move of args.moves) {
      const placement = await assistantRepo.getCardPlacement(
        db,
        move.cardPublicId,
      );
      if (!placement)
        throw new NotFoundException(`Card "${move.title}" not found`);
      await this.plannerService.schedule({
        cardPublicId: move.cardPublicId,
        startAt: new Date(move.startAt),
        endAt: new Date(move.endAt),
        ...who,
      });
      before.push({
        cardPublicId: move.cardPublicId,
        startAt: placement.startAt?.toISOString() ?? null,
        endAt: placement.endAt?.toISOString() ?? null,
        listPublicId: placement.listPublicId,
      });
    }
    return { kind: "schedule_card" as const, cards: before };
  }

  private async findProposal(input: {
    threadPublicId: string;
    actionId: string;
    user: User;
  }) {
    const thread = await this.getThread({
      threadPublicId: input.threadPublicId,
      userId: input.user.id,
    });
    const messages = await assistantRepo.listMessages(db, thread.id);
    for (const message of messages) {
      const parts = message.parts as StoredPart[];
      const proposal = parts.find(
        (part): part is StoredProposal =>
          part.type === "proposal" && part.actionId === input.actionId,
      );
      if (proposal) return { message, parts, proposal };
    }
    throw new NotFoundException("Action not found");
  }

  private async getWorkspace(input: {
    workspacePublicId: string;
    userId: string;
  }) {
    const workspace = await workspaceRepo.getByPublicId(
      db,
      input.workspacePublicId,
    );
    if (!workspace)
      throw new NotFoundException(
        `Workspace with public ID ${input.workspacePublicId} not found`,
      );
    await assertPermission(db, input.userId, workspace.id, "workspace:view");
    return workspace;
  }

  private async getThread(input: {
    threadPublicId: string;
    userId: string;
  }): Promise<Thread> {
    const thread = await assistantRepo.getThread(db, {
      publicId: input.threadPublicId,
      userId: input.userId,
    });
    if (!thread) throw new NotFoundException("Conversation not found");
    await assertPermission(
      db,
      input.userId,
      thread.workspaceId,
      "workspace:view",
    );
    return thread;
  }
}

function serializeThread(thread: {
  publicId: string;
  title: string;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    publicId: thread.publicId,
    title: thread.title,
    createdAt: thread.createdAt.toISOString(),
    updatedAt: thread.updatedAt.toISOString(),
  };
}

/**
 * Earlier turns for the model. Tool steps are summed up as text: the model
 * only needs to know what happened, not replay the calls.
 */
function toModelMessages(
  messages: { role: string; parts: unknown }[],
): ModelMessage[] {
  return messages.flatMap((message): ModelMessage[] => {
    const parts = message.parts as StoredPart[];
    const text = parts
      .map((part) => {
        if (part.type === "text") return part.text;
        if (part.type === "proposal")
          return `[${part.kind} for ${part.items.map((item) => item.title).join(", ")}: ${part.status}]`;
        return "";
      })
      .filter(Boolean)
      .join("\n");
    if (!text) return [];
    if (message.role === "user") return [{ role: "user", content: text }];
    if (message.role === "assistant")
      return [{ role: "assistant", content: text }];
    return [];
  });
}

function systemPrompt(input: {
  userName: string;
  boards: { publicId: string; name: string }[];
  boardPublicId?: string;
  timezone: string;
  /** The user's skills named in this message. */
  skills: Skill[];
  /** Confirmed changes the daily guardrail still allows. */
  changesLeft: number;
}) {
  const now = new Date();
  const today = getZonedToday(now, input.timezone);
  // Small local models get dates wrong, so the next days come worked out.
  const weekday = (date: string) =>
    new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
      weekday: "long",
      timeZone: "UTC",
    });
  const offset =
    new Intl.DateTimeFormat("en-US", {
      timeZone: input.timezone,
      timeZoneName: "longOffset",
    })
      .formatToParts(now)
      .find((part) => part.type === "timeZoneName")
      ?.value.replace("GMT", "") || "+00:00";
  const days = Array.from({ length: 8 }, (_, i) => {
    const date = addDays(today, i);
    const label = i === 0 ? "today" : i === 1 ? "tomorrow" : "";
    return `${weekday(date)} ${date}${label ? ` (${label})` : ""}`;
  }).join("; ");
  const boards = input.boards
    .map(
      (board) =>
        `- ${board.name} (${board.publicId})${board.publicId === input.boardPublicId ? " [on screen]" : ""}`,
    )
    .join("\n");
  return [
    "You are Aurora, the assistant inside a personal task board app (cards in lists on boards).",
    `The user is ${input.userName}. Local time is ${getZonedTime(now, input.timezone)} on ${weekday(today)} ${today}, time zone ${input.timezone} (UTC${offset}).`,
    `Next days: ${days}. Write times with that offset, e.g. ${addDays(today, 1)}T09:00:00${offset}.`,
    "When moving several cards, place them one after another without overlapping.",
    "Reply in the user's language, short and plain, like a helpful colleague. No emoji, no markdown headings; use **bold** only for card names or key numbers.",
    "Use the tools to read the user's real cards; never invent cards, times or numbers.",
    "To change anything (move or schedule cards, create a card), call schedule_cards or create_card. They only propose the change: the app shows it to the user with a button to confirm. Say in one sentence what you proposed and do not claim it is done.",
    "When moving overdue cards, read them first with list_overdue_cards and use their publicId.",
    "For duplicated or repeated cards, call find_duplicate_cards and list each group by title and list; if there are none, say so.",
    `Boards:\n${boards || "- (none)"}`,
    ...(input.changesLeft <= 0
      ? [
          "Today's limit of changes is reached: only read and suggest. Do not call schedule_cards or create_card; say the limit can be raised in Limits.",
        ]
      : []),
    ...input.skills.map(
      (skill) =>
        `The user's skill "${skill.trigger}" is on. Follow these steps in order, still proposing any change for the user to confirm:\n${skill.steps.map((step, i) => `${i + 1}. ${step}`).join("\n")}`,
    ),
  ].join("\n");
}

/** An error's message with its causes, for matching the API's wording. */
function errorText(error: unknown): string {
  if (!error || typeof error !== "object") return String(error);
  const { message, cause, responseBody } = error as {
    message?: unknown;
    cause?: unknown;
    responseBody?: unknown;
  };
  return [message, responseBody, cause ? errorText(cause) : ""]
    .filter(Boolean)
    .map(String)
    .join(" ");
}

/** Today on this computer (YYYY-MM-DD), for the daily guardrail. */
function localToday() {
  return getZonedToday(
    new Date(),
    Intl.DateTimeFormat().resolvedOptions().timeZone,
  );
}
