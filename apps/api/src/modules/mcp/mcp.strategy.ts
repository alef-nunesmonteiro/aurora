import { McpStrategy, StreamableHttpTransport } from "@rekog/mcp-nest";

export const mcpTransport = new StreamableHttpTransport();

export const mcpStrategy = new McpStrategy({
  name: "aurora-key",
  version: "0.1.0",
  transports: [mcpTransport],
});
