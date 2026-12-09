import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

import type { KanClient } from "../client.js";

const cardPublicId = z.string().describe("The card's public ID");

export function registerReviewTools(
  server: McpServer,
  client: KanClient,
): void {
  server.registerTool(
    "complete_card",
    {
      description:
        "Daily review: mark a card done and move it to the board's done list",
      inputSchema: z.object({ cardPublicId }),
    },
    async ({ cardPublicId }) => {
      const data = await client.request(
        "POST",
        `/cards/${cardPublicId}/complete`,
      );
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    },
  );

  server.registerTool(
    "postpone_card",
    {
      description:
        "Daily review: postpone a card to another day list or the backlog; counts the postponement",
      inputSchema: z.object({
        cardPublicId,
        listPublicId: z
          .string()
          .describe("Day list or backlog to move the card to (public ID)"),
      }),
    },
    async ({ cardPublicId, listPublicId }) => {
      const data = await client.request(
        "POST",
        `/cards/${cardPublicId}/postpone`,
        { listPublicId },
      );
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    },
  );

  server.registerTool(
    "cancel_card",
    {
      description:
        "Daily review: cancel a card; it's archived and the reason is kept in its activity",
      inputSchema: z.object({
        cardPublicId,
        reason: z.string().describe("Why the card is cancelled"),
      }),
    },
    async ({ cardPublicId, reason }) => {
      const data = await client.request(
        "POST",
        `/cards/${cardPublicId}/cancel`,
        { reason },
      );
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    },
  );
}
