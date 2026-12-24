import { createHash } from 'node:crypto'

import type { Caller } from './auth'

/** Stable per user without revealing the user ID. */
export const hashUser = (uid: string) => createHash('sha256').update(uid).digest('hex').slice(0, 24)

/** One line per tool call. Arguments and results are never logged. */
export function auditToolCall(
  caller: Caller,
  entry: { tool: string; channel: 'mcp' | 'rest'; status: string; durationMs: number }
) {
  console.info(
    JSON.stringify({
      event: 'integration_tool_call',
      at: new Date().toISOString(),
      user: hashUser(caller.uid),
      client: caller.clientId,
      ...entry,
    })
  )
}
