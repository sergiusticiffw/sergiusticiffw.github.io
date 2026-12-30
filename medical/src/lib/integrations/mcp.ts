import "server-only";

import type { Caller } from "./auth";
import type { IntegrationConfig } from "./config";
import { handleMcpRequest } from "./mcp-protocol";
import { toMcpTool } from "./mcp-map";
import { callTool, listTools } from "./tools";

export { toMcpTool };

export async function handleMcp(
  request: Request,
  body: unknown,
  config: IntegrationConfig,
  caller: Caller,
): Promise<Response> {
  return handleMcpRequest(request, body, {
    listTools: async () => {
      const outcome = await listTools();
      if (!outcome.ok) throw new Error(outcome.message);
      return outcome.tools;
    },
    callTool: async (name, args) => {
      const outcome = await callTool(config, caller, name, args);
      if (!outcome.ok) return { ok: false, message: outcome.message };
      return { ok: true, result: outcome.result };
    },
  });
}
