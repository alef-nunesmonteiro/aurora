import { UseFilters } from "@nestjs/common";
import { Ctx, Payload } from "@nestjs/microservices";
import {
  McpController,
  McpExceptionFilter,
  McpRawRequest,
  Tool,
} from "@rekog/mcp-nest";
import { z } from "zod";

import { BoardLabelService } from "../../board-label/board-label.service.js";
import { UpdateLabelSchema } from "../../label/dto/label.dto.js";
import { requireMcpUser } from "../mcp-user.util.js";
import { boardLabelPublicId, workspacePublicId } from "./public-ids.js";

const WorkspaceSchema = z.object({ workspacePublicId });
const CreateSchema = UpdateLabelSchema.extend({ workspacePublicId });
const UpdateSchema = UpdateLabelSchema.extend({ boardLabelPublicId });
const IdSchema = z.object({ boardLabelPublicId });

type McpRequest = { user?: unknown } | undefined;

@UseFilters(McpExceptionFilter)
@McpController()
export class BoardLabelTools {
  constructor(private readonly boardLabelService: BoardLabelService) {}

  @Tool({
    name: "list_board_labels",
    description:
      "A workspace's board labels: tags that group boards (not the labels on cards).",
    parameters: WorkspaceSchema,
  })
  async list(
    @Payload() args: z.infer<typeof WorkspaceSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.boardLabelService.all({ ...args, userId: user.id });
  }

  @Tool({
    name: "create_board_label",
    description: "Create a board label in a workspace.",
    parameters: CreateSchema,
  })
  async create(
    @Payload() args: z.infer<typeof CreateSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.boardLabelService.create({ ...args, userId: user.id });
  }

  @Tool({
    name: "update_board_label",
    description: "Rename or recolour a board label.",
    parameters: UpdateSchema,
  })
  async update(
    @Payload() args: z.infer<typeof UpdateSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.boardLabelService.update({ ...args, userId: user.id });
  }

  @Tool({
    name: "delete_board_label",
    description: "Delete a board label. The boards themselves stay.",
    parameters: IdSchema,
  })
  async remove(
    @Payload() args: z.infer<typeof IdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.boardLabelService.delete({ ...args, userId: user.id });
  }
}
