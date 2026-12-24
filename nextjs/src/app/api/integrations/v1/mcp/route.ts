import { errorResponse, guard, readJson } from '@/server/integrations/http'
import { handleMcp } from '@/server/integrations/mcp'

export const runtime = 'nodejs'
export const maxDuration = 60

export async function POST(request: Request) {
  const access = await guard(request)
  if ('response' in access) return access.response

  const input = await readJson(request)
  if ('response' in input) return input.response
  // One call per request, so a batch cannot get around the rate limit.
  if (typeof input.body !== 'object' || input.body === null || Array.isArray(input.body)) {
    return errorResponse(400, 'invalid_request', 'Send a single JSON-RPC message.')
  }
  return handleMcp(request, input.body, access.config, access.caller)
}

/** The server is stateless: there is no event stream to open or session to end. */
const methodNotAllowed = () =>
  errorResponse(405, 'method_not_allowed', 'Use POST.', { Allow: 'POST' })

export const GET = methodNotAllowed
export const DELETE = methodNotAllowed
