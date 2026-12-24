import { createClient, type SupabaseClient } from '@supabase/supabase-js'

import type { IntegrationConfig } from './config'

export interface Caller {
  uid: string
  clientId: string
  accessToken: string
}

export type AuthFailure = 'missing_token' | 'invalid_token' | 'client_not_allowed' | 'auth_unavailable'

export type AuthResult = { ok: true; caller: Caller } | { ok: false; reason: AuthFailure }

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const MAX_TOKEN_LENGTH = 8192

const noStoreFetch: typeof fetch = (input, init) => fetch(input, { ...init, cache: 'no-store' })

const serverAuth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }

/** Verifies tokens only. Kept between requests so the signing keys stay cached. */
let verifier: { key: string; client: SupabaseClient } | null = null

function getVerifier(config: IntegrationConfig): SupabaseClient {
  const key = `${config.supabaseUrl}|${config.supabaseAnonKey}`
  if (verifier?.key !== key) {
    verifier = {
      key,
      client: createClient(config.supabaseUrl, config.supabaseAnonKey, {
        auth: serverAuth,
        global: { fetch: noStoreFetch },
      }),
    }
  }
  return verifier.client
}

function readClaims(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return null
    const claims: unknown = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
    return claims && typeof claims === 'object' ? (claims as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** Everything except the signature. */
function checkClaims(claims: Record<string, unknown>, config: IntegrationConfig): AuthFailure | null {
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
  if (
    claims.iss !== config.issuer ||
    !audiences.includes('authenticated') ||
    claims.role !== 'authenticated' ||
    claims.is_anonymous === true ||
    typeof claims.sub !== 'string' ||
    !UUID.test(claims.sub) ||
    typeof claims.exp !== 'number' ||
    claims.exp <= Date.now() / 1000
  ) {
    return 'invalid_token'
  }
  // Web app sessions have no client_id; only approved OAuth clients may call.
  if (typeof claims.client_id !== 'string' || !config.allowedClientIds.has(claims.client_id)) {
    return 'client_not_allowed'
  }
  return null
}

export async function authenticate(request: Request, config: IntegrationConfig): Promise<AuthResult> {
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1]
  if (!token) return { ok: false, reason: 'missing_token' }
  if (token.length > MAX_TOKEN_LENGTH) return { ok: false, reason: 'invalid_token' }

  // Reject obvious failures before any network call.
  const unverified = readClaims(token)
  if (!unverified) return { ok: false, reason: 'invalid_token' }
  const early = checkClaims(unverified, config)
  if (early) return { ok: false, reason: early }

  const { data, error } = await getVerifier(config).auth.getClaims(token)
  if (error || !data) {
    const status = (error as { status?: number } | null)?.status
    const outage =
      error?.name === 'AuthRetryableFetchError' || (typeof status === 'number' && status >= 500)
    return { ok: false, reason: outage ? 'auth_unavailable' : 'invalid_token' }
  }

  const claims = data.claims as Record<string, unknown>
  const failure = checkClaims(claims, config)
  if (failure) return { ok: false, reason: failure }

  return {
    ok: true,
    caller: { uid: claims.sub as string, clientId: claims.client_id as string, accessToken: token },
  }
}

/** Acts as the user: RLS applies because every request carries their own token. */
export function createUserClient(config: IntegrationConfig, caller: Caller): SupabaseClient {
  return createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: serverAuth,
    accessToken: async () => caller.accessToken,
    global: { fetch: noStoreFetch },
  })
}
