import { McpServer } from "@modelcontextprotocol/server";
import { memorySkillFiles, SkillsExtension } from "@modelcontextprotocol/server/ext/skills";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";

const skills = await SkillsExtension.load(memorySkillFiles({
  "review/SKILL.md": "---\nname: review\ndescription: Review a change.\n---\n\nRead the diff.\n",
}), {
  cacheHint: { ttlMs: 60_000, cacheScope: "public" },
});

serveStdio(() => {
  const server = new McpServer({ name: "skills-fixture", version: "1.0.0" });
  server.registerTool(
    "ping",
    {
      description: "A tool beside the skill",
      inputSchema: z.object({}),
    },
    async () => ({ content: [{ type: "text", text: "pong" }] }),
  );
  skills.attach(server);
  return server;
});
