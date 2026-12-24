import { errorResponse, guard, json, readJson } from '@/server/integrations/http'
import { callTool, type ToolErrorCode } from '@/server/integrations/tools'

export const runtime = 'nodejs'
export const maxDuration = 60

const STATUS: Record<ToolErrorCode, number> = {
  unknown_tool: 404,
  invalid_arguments: 400,
  encrypted_account: 409,
  data_unavailable: 502,
  internal_error: 500,
}

/** Runs one tool. The body is the arguments object of a Gemini function call. */
export async function POST(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const access = await guard(request)
  if ('response' in access) return access.response

  const input = await readJson(request)
  if ('response' in input) return input.response

  const { name } = await params
  const outcome = await callTool(access.config, access.caller, 'rest', name, input.body)
  if (!outcome.ok) return errorResponse(STATUS[outcome.code], outcome.code, outcome.message)
  return json({ name, result: outcome.result })
}
