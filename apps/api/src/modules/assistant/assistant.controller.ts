import type { Response } from "express";
import {
  BadRequestException,
  Body,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from "@nestjs/common";
import {
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiResponse,
} from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import type { User } from "../../common/interfaces/user.interface.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { AssistantService } from "./assistant.service.js";
import {
  ActionDecisionDto,
  ActionResultDto,
  AssistantModelsDto,
  AssistantPreferencesDto,
  AssistantStatusDto,
  ClaudeSettingsDto,
  CreateThreadDto,
  DeleteThreadResponseDto,
  DeliveryStatsDto,
  DeliveryStatsQueryDto,
  PickAssistantModelDto,
  RenameThreadDto,
  SaveAssistantKeyDto,
  SendMessageDto,
  ThreadDto,
  ThreadListDto,
  ThreadListQueryDto,
  ThreadMessagesDto,
  UpdateAssistantPreferencesDto,
} from "./dto/assistant.dto.js";

@AuthenticatedController("Assistant", "assistant")
export class AssistantController {
  constructor(private readonly assistantService: AssistantService) {}

  @Get("status")
  @ApiOperation({
    operationId: "getAssistantStatus",
    summary: "Whether the local model is running, and which one",
  })
  @ZodResponse({ status: 200, type: AssistantStatusDto })
  status() {
    return this.assistantService.status();
  }

  @Post("claude/login")
  @HttpCode(200)
  @ApiOperation({
    operationId: "startAssistantClaudeLogin",
    summary:
      "Open the browser to sign in to Claude (Anthropic's CLI on this computer)",
  })
  @ZodResponse({ status: 200, type: AssistantStatusDto })
  startClaudeLogin() {
    return this.assistantService.startClaudeLogin();
  }

  @Post("claude/login/cancel")
  @HttpCode(200)
  @ApiOperation({
    operationId: "cancelAssistantClaudeLogin",
    summary: "Stop waiting for the browser sign-in",
  })
  @ZodResponse({ status: 200, type: AssistantStatusDto })
  cancelClaudeLogin() {
    return this.assistantService.cancelClaudeLogin();
  }

  @Post("claude/logout")
  @HttpCode(200)
  @ApiOperation({
    operationId: "assistantClaudeLogout",
    summary: "Sign out of Claude on this computer",
  })
  @ZodResponse({ status: 200, type: AssistantStatusDto })
  claudeLogout() {
    return this.assistantService.claudeLogout();
  }

  @Patch("claude/settings")
  @ApiOperation({
    operationId: "updateAssistantClaudeSettings",
    summary: "Pick the Claude model, or keep answers on the local model",
  })
  @ZodResponse({ status: 200, type: AssistantStatusDto })
  updateClaudeSettings(@Body() body: ClaudeSettingsDto) {
    return this.assistantService.updateClaudeSettings(body);
  }

  @Get("models")
  @ApiOperation({
    operationId: "getAssistantModels",
    summary: "Who answers, the local models and the saved cloud keys",
  })
  @ZodResponse({ status: 200, type: AssistantModelsDto })
  models() {
    return this.assistantService.models();
  }

  @Patch("models")
  @ApiOperation({
    operationId: "pickAssistantModel",
    summary: "Pick who answers: Claude, a local model, OpenAI or Gemini",
  })
  @ZodResponse({ status: 200, type: AssistantModelsDto })
  pickModel(@Body() body: PickAssistantModelDto) {
    return this.assistantService.pickModel(body);
  }

  @Post("models/keys")
  @HttpCode(200)
  @ApiOperation({
    operationId: "saveAssistantKey",
    summary: "Test and save the user's OpenAI or Gemini key, then use it",
  })
  @ZodResponse({ status: 200, type: AssistantModelsDto })
  saveKey(@Body() body: SaveAssistantKeyDto) {
    return this.assistantService.saveKey(body);
  }

  @Delete("models/keys/:provider")
  @ApiOperation({
    operationId: "deleteAssistantKey",
    summary: "Forget the user's OpenAI or Gemini key",
  })
  @ApiParam({ name: "provider", enum: ["openai", "gemini"] })
  @ZodResponse({ status: 200, type: AssistantModelsDto })
  deleteKey(@Param("provider") provider: string) {
    if (provider !== "openai" && provider !== "gemini")
      throw new BadRequestException("Unknown provider.");
    return this.assistantService.deleteKey(provider);
  }

  @Get("preferences")
  @ApiOperation({
    operationId: "getAssistantPreferences",
    summary: "The assistant's guardrails and the user's skills",
  })
  @ZodResponse({ status: 200, type: AssistantPreferencesDto })
  preferences() {
    return this.assistantService.preferences();
  }

  @Patch("preferences")
  @ApiOperation({
    operationId: "updateAssistantPreferences",
    summary: "Change the guardrails (steps, changes a day) or the skills",
  })
  @ZodResponse({ status: 200, type: AssistantPreferencesDto })
  updatePreferences(@Body() body: UpdateAssistantPreferencesDto) {
    return this.assistantService.updatePreferences(body);
  }

  @Get("delivery-stats")
  @ApiOperation({
    operationId: "getAssistantDeliveryStats",
    summary:
      "Cards delivered per day (20 weeks) and per project per week (7 weeks)",
  })
  @ZodResponse({ status: 200, type: DeliveryStatsDto })
  deliveryStats(
    @CurrentUser() user: User,
    @Query() query: DeliveryStatsQueryDto,
  ) {
    return this.assistantService.deliveryStats({ ...query, userId: user.id });
  }

  @Get("threads")
  @ApiOperation({
    operationId: "listAssistantThreads",
    summary: "The user's recent conversations in a workspace",
  })
  @ZodResponse({ status: 200, type: ThreadListDto })
  listThreads(@CurrentUser() user: User, @Query() query: ThreadListQueryDto) {
    return this.assistantService.listThreads({ ...query, userId: user.id });
  }

  @Post("threads")
  @ApiOperation({
    operationId: "createAssistantThread",
    summary: "Start a conversation",
  })
  @ZodResponse({ status: 201, type: ThreadDto })
  createThread(@CurrentUser() user: User, @Body() input: CreateThreadDto) {
    return this.assistantService.createThread({ ...input, userId: user.id });
  }

  @Get("threads/:threadPublicId/messages")
  @ApiOperation({
    operationId: "getAssistantThreadMessages",
    summary: "A conversation with its messages",
  })
  @ApiParam({ name: "threadPublicId" })
  @ZodResponse({ status: 200, type: ThreadMessagesDto })
  messages(
    @CurrentUser() user: User,
    @Param("threadPublicId") threadPublicId: string,
  ) {
    return this.assistantService.getThreadMessages({
      threadPublicId,
      userId: user.id,
    });
  }

  @Delete("threads/:threadPublicId")
  @ApiOperation({
    operationId: "deleteAssistantThread",
    summary: "Delete a conversation",
  })
  @ApiParam({ name: "threadPublicId" })
  @ZodResponse({ status: 200, type: DeleteThreadResponseDto })
  deleteThread(
    @CurrentUser() user: User,
    @Param("threadPublicId") threadPublicId: string,
  ) {
    return this.assistantService.deleteThread({
      threadPublicId,
      userId: user.id,
    });
  }

  @Patch("threads/:threadPublicId")
  @ApiOperation({
    operationId: "renameAssistantThread",
    summary: "Rename a conversation",
  })
  @ApiParam({ name: "threadPublicId" })
  @ZodResponse({ status: 200, type: ThreadDto })
  renameThread(
    @CurrentUser() user: User,
    @Param("threadPublicId") threadPublicId: string,
    @Body() body: RenameThreadDto,
  ) {
    return this.assistantService.renameThread({
      threadPublicId,
      userId: user.id,
      title: body.title,
    });
  }

  @Post("threads/:threadPublicId/messages")
  @ApiOperation({
    operationId: "sendAssistantMessage",
    summary:
      "Send a message and stream the reply as NDJSON lines: message, text, tool, proposal, error, done",
  })
  @ApiParam({ name: "threadPublicId" })
  @ApiProduces("application/x-ndjson")
  @ApiResponse({ status: 200, description: "The reply, streamed." })
  @ApiResponse({
    status: 503,
    description: "The local model (Ollama) isn't running.",
  })
  async send(
    @CurrentUser() user: User,
    @Param("threadPublicId") threadPublicId: string,
    @Body() input: SendMessageDto,
    @Res() res: Response,
  ) {
    await this.assistantService.sendMessage(
      { threadPublicId, ...input, user },
      res,
    );
  }

  @Post("threads/:threadPublicId/actions/:actionId")
  @HttpCode(200)
  @ApiOperation({
    operationId: "decideAssistantAction",
    summary: "Confirm or decline a change the assistant proposed",
  })
  @ApiParam({ name: "threadPublicId" })
  @ApiParam({ name: "actionId" })
  @ZodResponse({ status: 200, type: ActionResultDto })
  decide(
    @CurrentUser() user: User,
    @Param("threadPublicId") threadPublicId: string,
    @Param("actionId") actionId: string,
    @Body() input: ActionDecisionDto,
  ) {
    return this.assistantService.decide({
      threadPublicId,
      actionId,
      decision: input.decision,
      user,
    });
  }

  @Post("threads/:threadPublicId/actions/:actionId/undo")
  @HttpCode(200)
  @ApiOperation({
    operationId: "undoAssistantAction",
    summary: "Undo a change the assistant made",
  })
  @ApiParam({ name: "threadPublicId" })
  @ApiParam({ name: "actionId" })
  @ZodResponse({ status: 200, type: ActionResultDto })
  undo(
    @CurrentUser() user: User,
    @Param("threadPublicId") threadPublicId: string,
    @Param("actionId") actionId: string,
  ) {
    return this.assistantService.undo({ threadPublicId, actionId, user });
  }
}
