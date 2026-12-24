import { authenticate, type AuthFailure, type Caller } from './auth'
import { getIntegrationConfig, resourceMetadataUrl, type IntegrationConfig } from './config'
import { checkRateLimit } from './rateLimit'

const MAX_BODY_BYTES = 64 * 1024

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
}

export const errorResponse = (
  status: number,
  code: string,
  message: string,
  headers?: Record<string, string>
) => json({ error: { code, message } }, status, headers)

export const notConfigured = () =>
  errorResponse(503, 'not_configured', 'External integrations are not configured on this server.')

const AUTH_MESSAGES: Record<AuthFailure, string> = {
  missing_token: 'Sign in to use this service.',
  invalid_token: 'The access token is invalid or expired.',
  client_not_allowed: 'This application is not approved to access the account.',
  auth_unavailable: 'Sign-in could not be checked. Try again.',
}

function authFailure(reason: AuthFailure, config: IntegrationConfig): Response {
  if (reason === 'auth_unavailable') return errorResponse(503, reason, AUTH_MESSAGES[reason])
  const challenge = [`Bearer resource_metadata="${resourceMetadataUrl(config)}"`]
  if (reason !== 'missing_token') {
    challenge.push('error="invalid_token"', `error_description="${AUTH_MESSAGES[reason]}"`)
  }
  return errorResponse(401, reason, AUTH_MESSAGES[reason], { 'WWW-Authenticate': challenge.join(', ') })
}

/** Configuration, sign-in and rate limit checks shared by every endpoint. */
export async function guard(
  request: Request
): Promise<{ config: IntegrationConfig; caller: Caller } | { response: Response }> {
  const config = getIntegrationConfig()
  if (!config) return { response: notConfigured() }

  const auth = await authenticate(request, config)
  if (!auth.ok) return { response: authFailure(auth.reason, config) }

  const limit = await checkRateLimit(auth.caller)
  if (limit === 'limited') {
    return {
      response: errorResponse(429, 'rate_limited', 'Too many requests. Try again in a minute.', {
        'Retry-After': '60',
      }),
    }
  }
  if (limit === 'unavailable') {
    return { response: errorResponse(503, 'unavailable', 'The service is temporarily unavailable.') }
  }
  return { config, caller: auth.caller }
}

/** Reads a JSON body, stopping as soon as it is larger than allowed. */
export async function readJson(request: Request): Promise<{ body: unknown } | { response: Response }> {
  const chunks: Uint8Array[] = []
  let size = 0
  if (request.body) {
    const reader = request.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_BODY_BYTES) {
        await reader.cancel().catch(() => undefined)
        return { response: errorResponse(413, 'body_too_large', 'The request body is too large.') }
      }
      chunks.push(value)
    }
  }
  const text = Buffer.concat(chunks).toString('utf8')
  if (!text.trim()) return { body: undefined }
  try {
    return { body: JSON.parse(text) }
  } catch {
    return { response: errorResponse(400, 'invalid_json', 'The request body is not valid JSON.') }
  }
}
