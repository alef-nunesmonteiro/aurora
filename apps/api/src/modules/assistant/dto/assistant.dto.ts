import { createZodDto } from "nestjs-zod";
import { z } from "zod";

const publicId = z.string().length(12);

export const ThreadListQuerySchema = z.object({
  workspacePublicId: publicId.describe("The workspace the threads belong to."),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(200)
    .optional()
    .describe("How many, newest first (default 20; the history asks for 200)."),
});
export class ThreadListQueryDto extends createZodDto(ThreadListQuerySchema) {}

const ThreadSchema = z.object({
  publicId: z.string(),
  title: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export class ThreadDto extends createZodDto(ThreadSchema) {}

export const RenameThreadSchema = z.object({
  title: z.string().trim().min(1).max(120),
});
export class RenameThreadDto extends createZodDto(RenameThreadSchema) {}

export const ThreadListSchema = z.object({ threads: z.array(ThreadSchema) });
export class ThreadListDto extends createZodDto(ThreadListSchema) {}

export const CreateThreadSchema = z.object({
  workspacePublicId: publicId,
  title: z.string().trim().min(1).max(255).optional(),
});
export class CreateThreadDto extends createZodDto(CreateThreadSchema) {}

/** A line in a proposal: the card and what will happen to it. */
const ProposalItemSchema = z.object({
  title: z.string(),
  detail: z.string().nullable(),
});

export const proposalStatuses = [
  "pending",
  "done",
  "declined",
  "failed",
  "undone",
] as const;

/**
 * What a message is made of. Proposals are write actions the model asked
 * for; nothing changes until the user confirms them.
 */
export const MessagePartSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), text: z.string() }),
  z.object({
    type: z.literal("tool"),
    name: z.string(),
    ok: z.boolean(),
  }),
  z.object({
    type: z.literal("proposal"),
    actionId: z.string(),
    kind: z.enum(["schedule_card", "create_card"]),
    items: z.array(ProposalItemSchema),
    status: z.enum(proposalStatuses),
    canUndo: z.boolean(),
    error: z.string().nullable(),
  }),
]);
export type MessagePart = z.infer<typeof MessagePartSchema>;

const MessageSchema = z.object({
  publicId: z.string(),
  role: z.enum(["user", "assistant", "tool"]),
  parts: z.array(MessagePartSchema),
  createdAt: z.iso.datetime(),
});

export const ThreadMessagesSchema = z.object({
  thread: ThreadSchema,
  messages: z.array(MessageSchema),
});
export class ThreadMessagesDto extends createZodDto(ThreadMessagesSchema) {}

export const SendMessageSchema = z.object({
  text: z.string().trim().min(1).max(4000),
  boardPublicId: publicId
    .optional()
    .describe("The board on screen, used as the default for tools."),
});
export class SendMessageDto extends createZodDto(SendMessageSchema) {}

export const ActionDecisionSchema = z.object({
  decision: z.enum(["confirm", "decline"]),
});
export class ActionDecisionDto extends createZodDto(ActionDecisionSchema) {}

export const ActionResultSchema = z.object({ part: MessagePartSchema });
export class ActionResultDto extends createZodDto(ActionResultSchema) {}

export const DeliveryStatsQuerySchema = z.object({
  workspacePublicId: publicId,
  boardPublicId: publicId
    .optional()
    .describe("Only this board. Defaults to every board the user can see."),
});
export class DeliveryStatsQueryDto extends createZodDto(
  DeliveryStatsQuerySchema,
) {}

export const DeliveryStatsSchema = z.object({
  timezone: z.string(),
  today: z.iso.date(),
  days: z
    .array(z.object({ date: z.iso.date(), delivered: z.number().int() }))
    .describe("Every day of the last 20 weeks, Monday first, oldest first."),
  weeks: z.array(z.iso.date()).describe("Mondays of the last 7 weeks."),
  projects: z
    .array(
      z.object({
        name: z.string(),
        weekly: z.array(z.number().int()),
        total: z.number().int(),
      }),
    )
    .describe(
      "Delivered cards per project and week. A project is the `[Project]` title prefix, else the first label, else the board.",
    ),
});
export class DeliveryStatsDto extends createZodDto(DeliveryStatsSchema) {}

export const AssistantStatusSchema = z.object({
  model: z.string(),
  online: z.boolean(),
  local: z
    .boolean()
    .describe("True when the model runs on this computer (Ollama)."),
  claude: z
    .object({
      available: z
        .boolean()
        .describe("Whether Anthropic's CLI is installed, so sign-in works."),
      signedIn: z.boolean(),
      login: z.enum(["idle", "waiting", "failed"]),
      problem: z
        .enum(["timeout", "failed", "no_credits"])
        .nullable()
        .describe("Why the last sign-in or Claude reply didn't work."),
      model: z.enum(["haiku", "sonnet", "opus"]),
      localOnly: z.boolean(),
    })
    .describe("Signing in to Claude in the browser, and the choices for it."),
  ready: z
    .boolean()
    .describe(
      "False while the local model is still loading into memory; answers wait for it.",
    ),
});
export class AssistantStatusDto extends createZodDto(AssistantStatusSchema) {}

const SkillSchema = z.object({
  trigger: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .describe('The phrase that turns the skill on, e.g. "fechar o dia".'),
  steps: z.array(z.string().trim().min(1).max(200)).min(1).max(12),
});

export const AssistantPreferencesSchema = z.object({
  maxSteps: z
    .number()
    .int()
    .describe("Guardrail: tool steps the model may take for one question."),
  dailyChanges: z
    .number()
    .int()
    .describe("Guardrail: changes the user may confirm in one day."),
  changesToday: z.number().int().describe("Changes confirmed today so far."),
  skills: z.array(SkillSchema),
});
export class AssistantPreferencesDto extends createZodDto(
  AssistantPreferencesSchema,
) {}

export const UpdateAssistantPreferencesSchema = z.object({
  maxSteps: z.number().int().min(1).max(10).optional(),
  dailyChanges: z.number().int().min(1).max(200).optional(),
  skills: z.array(SkillSchema).max(30).optional(),
});
export class UpdateAssistantPreferencesDto extends createZodDto(
  UpdateAssistantPreferencesSchema,
) {}

export const ClaudeSettingsSchema = z.object({
  model: z.enum(["haiku", "sonnet", "opus"]).optional(),
  localOnly: z.boolean().optional(),
});
export class ClaudeSettingsDto extends createZodDto(ClaudeSettingsSchema) {}

const CloudProviderSchema = z.enum(["openai", "gemini"]);
const ModelNameSchema = z
  .string()
  .trim()
  .regex(/^[\w.:/-]{1,100}$/, "Not a model name");

export const AssistantModelsSchema = z.object({
  provider: z
    .enum(["anthropic", "ollama", "openai", "gemini"])
    .describe("Who answers now."),
  local: z
    .array(z.object({ name: z.string(), size: z.number() }))
    .describe("Models pulled in Ollama on this computer (bytes)."),
  ollamaModel: z.string().describe("The local model that answers."),
  cloud: z.object({
    openai: z.object({ hasKey: z.boolean(), model: z.string() }),
    gemini: z.object({ hasKey: z.boolean(), model: z.string() }),
  }),
});
export class AssistantModelsDto extends createZodDto(AssistantModelsSchema) {}

export const PickAssistantModelSchema = z.object({
  provider: z
    .enum(["claude", "ollama", "openai", "gemini"])
    .describe("claude: the Claude sign-in (or the local model without it)."),
  model: ModelNameSchema.optional().describe(
    "Ollama's model name, or the OpenAI/Gemini model.",
  ),
});
export class PickAssistantModelDto extends createZodDto(
  PickAssistantModelSchema,
) {}

export const SaveAssistantKeySchema = z.object({
  provider: CloudProviderSchema,
  key: z.string().trim().min(10).max(300),
  model: ModelNameSchema.optional(),
});
export class SaveAssistantKeyDto extends createZodDto(SaveAssistantKeySchema) {}

export const DeleteThreadResponseSchema = z.object({ success: z.boolean() });
export class DeleteThreadResponseDto extends createZodDto(
  DeleteThreadResponseSchema,
) {}
