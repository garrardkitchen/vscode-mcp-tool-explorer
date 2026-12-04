import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";

serveStdio(() => {
  const server = new McpServer({ name: "modern-fixture", version: "1.0.0" });
  server.registerTool(
    "ping",
    {
      description: "Speaks specification 2026-07-28 only",
      inputSchema: z.object({}),
    },
    async () => ({ content: [{ type: "text", text: "pong" }] }),
  );
  return server;
}, { legacy: "reject" });
