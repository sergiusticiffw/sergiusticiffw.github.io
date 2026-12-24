/** Types for the generated module; mirrors expenses/src/integrations/assistantRuntime.ts. */
import type { SupabaseClient } from '@supabase/supabase-js'

export interface JsonSchema {
  type: string
  description?: string
  enum?: string[]
  items?: JsonSchema
  properties?: Record<string, JsonSchema>
  required?: string[]
}

export interface ToolDeclaration {
  name: string
  description: string
  parameters: JsonSchema
}

export type RuntimeErrorCode = 'encrypted_account' | 'data_unavailable' | 'unknown_tool'

export class RuntimeError extends Error {
  code: RuntimeErrorCode
}

export const CONTEXT_TOOL: string
export const RUNTIME_TIME_ZONE: string

export interface AssistantRuntime {
  listTools(): Promise<ToolDeclaration[]>
  findTool(name: string): ToolDeclaration | null
  callTool(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>>
}

export function createAssistantRuntime(input: {
  supabase: SupabaseClient
  uid: string
}): Promise<AssistantRuntime>
