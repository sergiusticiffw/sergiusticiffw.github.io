import type { Tool } from "@modelcontextprotocol/sdk/types.js";

import type { ToolDeclaration } from "../assistant/tool-schema.ts";

const OAUTH_SCOPES = ["email"];

const titleOf = (name: string) => {
  const words = name.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export function toMcpTool(tool: ToolDeclaration): Tool {
  return {
    name: tool.name,
    title: titleOf(tool.name),
    description: tool.description,
    inputSchema: tool.parameters as Tool["inputSchema"],
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    _meta: { securitySchemes: [{ type: "oauth2", scopes: OAUTH_SCOPES }] },
  };
}
