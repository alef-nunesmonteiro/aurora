import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

import type { KanClient } from "../client.js";

const listKind = z.enum([
  "normal",
  "inbox",
  "day",
  "waiting",
  "backlog",
  "done",
]);

export function registerWeekTools(server: McpServer, client: KanClient): void {
  server.registerTool(
    "get_board_week",
    {
      description:
        "Get a board's week planner: week mode, time zone, today's date, the planned week's Monday, and each list's kind with the date of day lists",
      inputSchema: z.object({
        boardPublicId: z.string().describe("The board's public ID"),
      }),
    },
    async ({ boardPublicId }) => {
      const data = await client.request("GET", `/boards/${boardPublicId}/week`);
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    },
  );

  server.registerTool(
    "configure_board_week",
    {
      description:
        "Set up a board's week planner: week mode on/off, time zone, and each list's kind (inbox, day with ISO weekday 1-7, waiting, backlog, done or normal)",
      inputSchema: z.object({
        boardPublicId: z.string().describe("The board's public ID"),
        weekMode: z.boolean().optional().describe("Turn week mode on or off"),
        timezone: z
          .string()
          .optional()
          .describe("IANA time zone, e.g. America/Manaus"),
        titlePattern: z
          .string()
          .nullable()
          .optional()
          .describe(
            "Regular expression card titles must match; null turns it off",
          ),
        titlePatternHint: z
          .string()
          .nullable()
          .optional()
          .describe("The title pattern in words, shown as a hint"),
        lists: z
          .array(
            z.object({
              listPublicId: z.string().describe("The list's public ID"),
              kind: listKind,
              weekday: z
                .number()
                .int()
                .min(1)
                .max(7)
                .optional()
                .describe("ISO weekday for day lists (1 = Monday)"),
            }),
          )
          .optional()
          .describe("Lists to set the kind of"),
      }),
    },
    async ({ boardPublicId, ...body }) => {
      const data = await client.request(
        "PUT",
        `/boards/${boardPublicId}/week`,
        body,
      );
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    },
  );

  server.registerTool(
    "rollover_board_week",
    {
      description:
        "Turn the week over now: done cards in day lists go to the done list, the rest to the inbox, and day lists take next week's dates",
      inputSchema: z.object({
        boardPublicId: z.string().describe("The board's public ID"),
      }),
    },
    async ({ boardPublicId }) => {
      const data = await client.request(
        "POST",
        `/boards/${boardPublicId}/rollover`,
      );
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    },
  );
}
