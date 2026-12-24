export const MCP_PATH = '/api/integrations/v1/mcp'
export const RESOURCE_METADATA_PATH = '/.well-known/oauth-protected-resource'

/** Scopes to request at sign-in. They identify the user; they do not grant data access. */
export const OAUTH_SCOPES = ['email']

export interface IntegrationConfig {
  /** Public origin of this app. Comes from env, never from the Host header. */
  publicUrl: string
  supabaseUrl: string
  supabaseAnonKey: string
  issuer: string
  allowedClientIds: Set<string>
}

const readUrl = (value: string | undefined) => value?.trim().replace(/\/+$/, '') || ''

/** Null when the integration is not configured; the endpoints then answer 503. */
export function getIntegrationConfig(): IntegrationConfig | null {
  const publicUrl = readUrl(process.env.INTEGRATIONS_PUBLIC_URL)
  const supabaseUrl = readUrl(process.env.INTEGRATIONS_SUPABASE_URL)
  const supabaseAnonKey = process.env.INTEGRATIONS_SUPABASE_ANON_KEY?.trim() || ''
  if (!publicUrl || !supabaseUrl || !supabaseAnonKey) return null

  return {
    publicUrl,
    supabaseUrl,
    supabaseAnonKey,
    issuer: `${supabaseUrl}/auth/v1`,
    allowedClientIds: new Set(
      (process.env.INTEGRATIONS_ALLOWED_CLIENT_IDS || '')
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean)
    ),
  }
}

export const mcpResourceUrl = (config: IntegrationConfig) => `${config.publicUrl}${MCP_PATH}`

export const resourceMetadataUrl = (config: IntegrationConfig) =>
  `${config.publicUrl}${RESOURCE_METADATA_PATH}${MCP_PATH}`
