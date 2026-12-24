import { errorResponse, guard, json } from '@/server/integrations/http'
import { listTools } from '@/server/integrations/tools'

export const runtime = 'nodejs'
export const maxDuration = 60

/** The user's tools in Gemini `functionDeclarations` format. */
export async function GET(request: Request) {
  const access = await guard(request)
  if ('response' in access) return access.response

  const outcome = await listTools(access.config, access.caller)
  if (!outcome.ok) {
    return errorResponse(outcome.code === 'encrypted_account' ? 409 : 502, outcome.code, outcome.message)
  }
  return json({ functionDeclarations: outcome.tools })
}
