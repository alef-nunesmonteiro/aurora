import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

import type { KanClient } from "../client.js";

const text = (data: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
});

export function registerPlannerTools(
  server: McpServer,
  client: KanClient,
): void {
  server.registerTool(
    "schedule_card",
    {
      description:
        "Give a card a time slot; on week-mode boards it moves to that day's list and a method title gets its day and time rewritten",
      inputSchema: z.object({
        cardPublicId: z.string().describe("The card's public ID"),
        startAt: z
          .string()
          .describe(
            "Slot start, ISO 8601 with offset (e.g. 2026-11-30T08:50:00-04:00)",
          ),
        endAt: z.string().describe("Slot end, ISO 8601 with offset"),
      }),
    },
    async ({ cardPublicId, startAt, endAt }) =>
      text(
        await client.request("PUT", `/cards/${cardPublicId}/schedule`, {
          startAt,
          endAt,
        }),
      ),
  );

  server.registerTool(
    "unschedule_card",
    {
      description: "Remove a card's time slot",
      inputSchema: z.object({
        cardPublicId: z.string().describe("The card's public ID"),
      }),
    },
    async ({ cardPublicId }) =>
      text(await client.request("DELETE", `/cards/${cardPublicId}/schedule`)),
  );

  server.registerTool(
    "get_day_agenda",
    {
      description:
        "A board's agenda for one day: scheduled cards, the day list's cards without a slot, overlaps and capacity warnings",
      inputSchema: z.object({
        boardPublicId: z.string().describe("The board's public ID"),
        date: z
          .string()
          .optional()
          .describe("YYYY-MM-DD in the board's time zone (default today)"),
      }),
    },
    async ({ boardPublicId, date }) => {
      const qs = date ? `?date=${encodeURIComponent(date)}` : "";
      return text(
        await client.request("GET", `/boards/${boardPublicId}/agenda${qs}`),
      );
    },
  );

  server.registerTool(
    "get_week_agenda",
    {
      description: "A board's agenda for each day of a week",
      inputSchema: z.object({
        boardPublicId: z.string().describe("The board's public ID"),
        weekStart: z
          .string()
          .optional()
          .describe(
            "Monday of the week, YYYY-MM-DD (default the planned week)",
          ),
      }),
    },
    async ({ boardPublicId, weekStart }) => {
      const qs = weekStart ? `?weekStart=${encodeURIComponent(weekStart)}` : "";
      return text(
        await client.request(
          "GET",
          `/boards/${boardPublicId}/agenda/week${qs}`,
        ),
      );
    },
  );
}
