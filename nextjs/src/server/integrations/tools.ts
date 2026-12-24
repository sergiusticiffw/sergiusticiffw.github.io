import {
  createAssistantRuntime,
  RuntimeError,
  type ToolDeclaration,
} from '@/server/expenses/generated/assistantRuntime.mjs'

import { auditToolCall } from './audit'
import { createUserClient, type Caller } from './auth'
import type { IntegrationConfig } from './config'
import { validateArgs } from './validate'

export type ToolErrorCode =
  | 'unknown_tool'
  | 'invalid_arguments'
  | 'encrypted_account'
  | 'data_unavailable'
  | 'internal_error'

export type ToolOutcome =
  | { ok: true; result: Record<string, unknown> }
  | { ok: false; code: ToolErrorCode; message: string }

export type ToolListOutcome =
  | { ok: true; tools: ToolDeclaration[] }
  | { ok: false; code: ToolErrorCode; message: string }

function toFailure(error: unknown): { ok: false; code: ToolErrorCode; message: string } {
  if (error instanceof RuntimeError) return { ok: false, code: error.code, message: error.message }
  // Only the error type: a message could contain financial data.
  console.error('Integration tool failure:', error instanceof Error ? error.name : 'unknown')
  return { ok: false, code: 'internal_error', message: 'The tool could not run. Try again.' }
}

const runtimeFor = (config: IntegrationConfig, caller: Caller) =>
  createAssistantRuntime({ supabase: createUserClient(config, caller), uid: caller.uid })

export async function listTools(config: IntegrationConfig, caller: Caller): Promise<ToolListOutcome> {
  try {
    return { ok: true, tools: await (await runtimeFor(config, caller)).listTools() }
  } catch (error) {
    return toFailure(error)
  }
}

export async function callTool(
  config: IntegrationConfig,
  caller: Caller,
  channel: 'mcp' | 'rest',
  name: string,
  args: unknown
): Promise<ToolOutcome> {
  const startedAt = Date.now()
  let known = false

  const run = async (): Promise<ToolOutcome> => {
    try {
      const runtime = await runtimeFor(config, caller)
      const tool = runtime.findTool(name)
      if (!tool) {
        return {
          ok: false,
          code: 'unknown_tool',
          message: 'This tool does not exist or is turned off for this account.',
        }
      }
      known = true
      const input = args ?? {}
      const problem = validateArgs(tool.parameters, input)
      if (problem) return { ok: false, code: 'invalid_arguments', message: problem }
      return { ok: true, result: await runtime.callTool(name, input as Record<string, unknown>) }
    } catch (error) {
      return toFailure(error)
    }
  }

  const outcome = await run()
  auditToolCall(caller, {
    // An unknown name is caller-controlled text, so it is not logged.
    tool: known ? name : 'unknown',
    channel,
    status: !outcome.ok ? outcome.code : outcome.result.error ? 'tool_error' : 'ok',
    durationMs: Date.now() - startedAt,
  })
  return outcome
}
