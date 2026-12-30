import { createHash } from "node:crypto";

import type { Caller } from "./auth";

export const hashUser = (uid: string) => createHash("sha256").update(uid).digest("hex").slice(0, 24);

/** One line per tool call. Arguments and results are never logged. */
export function auditToolCall(
  caller: Caller,
  entry: { tool: string; channel: "mcp"; status: string; durationMs: number },
) {
  console.info(
    JSON.stringify({
      event: "medical_integration_tool_call",
      at: new Date().toISOString(),
      user: hashUser(caller.uid),
      client: caller.clientId,
      ...entry,
    }),
  );
}
