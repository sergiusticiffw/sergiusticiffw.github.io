import "server-only";

import {
  executeTool,
  findTool,
  resolveFamilyId,
  TOOL_DECLARATIONS,
  type ToolDeclaration,
} from "@/lib/assistant/tools";

import { auditToolCall } from "./audit";
import { createUserClient, type Caller } from "./auth";
import type { IntegrationConfig } from "./config";
import { validateArgs } from "./validate";

export type ToolErrorCode = "unknown_tool" | "invalid_arguments" | "data_unavailable" | "internal_error";

export type ToolOutcome =
  | { ok: true; result: Record<string, unknown> }
  | { ok: false; code: ToolErrorCode; message: string };

export type ToolListOutcome =
  | { ok: true; tools: ToolDeclaration[] }
  | { ok: false; code: ToolErrorCode; message: string };

async function runtimeFor(config: IntegrationConfig, caller: Caller) {
  const supabase = createUserClient(config, caller);
  const family = await resolveFamilyId(supabase, caller.uid);
  if (!family.familyId) {
    throw Object.assign(new Error(family.error ?? "Familia nu a putut fi încărcată."), {
      code: "data_unavailable",
    });
  }
  return { supabase, familyId: family.familyId };
}

export async function listTools(): Promise<ToolListOutcome> {
  return { ok: true, tools: TOOL_DECLARATIONS };
}

export async function callTool(
  config: IntegrationConfig,
  caller: Caller,
  name: string,
  args: unknown,
): Promise<ToolOutcome> {
  const startedAt = Date.now();
  let known = false;

  const run = async (): Promise<ToolOutcome> => {
    try {
      const tool = findTool(name);
      if (!tool) {
        return { ok: false, code: "unknown_tool", message: "This tool does not exist." };
      }
      known = true;
      const input = args ?? {};
      const problem = validateArgs(tool.parameters, input);
      if (problem) return { ok: false, code: "invalid_arguments", message: problem };
      const runtime = await runtimeFor(config, caller);
      const outcome = await executeTool(runtime, name, input as Record<string, unknown>);
      return { ok: true, result: outcome.result };
    } catch (error) {
      const code =
        error && typeof error === "object" && "code" in error && error.code === "data_unavailable"
          ? "data_unavailable"
          : "internal_error";
      console.error("Integration tool failure:", error instanceof Error ? error.name : "unknown");
      return {
        ok: false,
        code,
        message:
          code === "data_unavailable" && error instanceof Error
            ? error.message
            : "The tool could not run. Try again.",
      };
    }
  };

  const outcome = await run();
  auditToolCall(caller, {
    tool: known ? name : "unknown",
    channel: "mcp",
    status: !outcome.ok ? outcome.code : outcome.result.error ? "tool_error" : "ok",
    durationMs: Date.now() - startedAt,
  });
  return outcome;
}
