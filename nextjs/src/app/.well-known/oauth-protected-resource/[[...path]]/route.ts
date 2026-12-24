import { getIntegrationConfig, MCP_PATH, mcpResourceUrl, OAUTH_SCOPES } from '@/server/integrations/config'
import { errorResponse, json, notConfigured } from '@/server/integrations/http'

export const runtime = 'nodejs'

/** OAuth protected resource metadata (RFC 9728): tells clients where to sign in. */
export async function GET(_request: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const config = getIntegrationConfig()
  if (!config) return notConfigured()

  const { path } = await params
  if (path?.length && `/${path.join('/')}` !== MCP_PATH) {
    return errorResponse(404, 'not_found', 'Unknown resource.')
  }
  return json({
    resource: mcpResourceUrl(config),
    authorization_servers: [config.issuer],
    scopes_supported: OAUTH_SCOPES,
    bearer_methods_supported: ['header'],
    resource_name: 'Expenses',
  })
}
