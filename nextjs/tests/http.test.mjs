import { createServer } from 'node:http'
import { generateKeyPairSync, sign } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { GET as metadata } from '../src/app/.well-known/oauth-protected-resource/[[...path]]/route'
import { GET as mcpGet, POST as mcp } from '../src/app/api/integrations/v1/mcp/route'
import { GET as listTools } from '../src/app/api/integrations/v1/tools/route'
import { POST as callTool } from '../src/app/api/integrations/v1/tools/[name]/route'
import { accountFixture, USER_A } from './helpers/fakeSupabase.mjs'

const CLIENT = '11111111-0000-4000-8000-000000000001'
const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
const other = generateKeyPairSync('ec', { namedCurve: 'P-256' })
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'ES256', use: 'sig', key_ops: ['verify'] }

let server
let origin
let kvCount = 0
let kvDown = false
const seen = []
const fixture = accountFixture(USER_A, 'alice', { count: 50 })

beforeAll(async () => {
  server = createServer((req, res) => {
    const url = new URL(req.url, origin)
    const send = (body, status = 200) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    if (url.pathname.startsWith('/kv/')) return kvDown ? send({ error: 'down' }, 500) : send({ result: (kvCount += 1) })
    if (url.pathname.endsWith('/jwks.json')) return send({ keys: [jwk] })
    seen.push({ path: url.pathname, search: url.search, authorization: req.headers.authorization })
    const name = url.pathname.split('/').pop()
    if (url.pathname.includes('/rpc/')) return send(name in fixture.rpcs ? fixture.rpcs[name] : null)
    if (name === 'household_members') return send([])
    send(fixture.tables[name] || [])
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  origin = `http://127.0.0.1:${server.address().port}`
})
afterAll(() => server.close())

beforeEach(() => {
  kvCount = 0
  kvDown = false
  seen.length = 0
  vi.stubEnv('INTEGRATIONS_PUBLIC_URL', 'https://api.example.com/')
  vi.stubEnv('INTEGRATIONS_SUPABASE_URL', origin)
  vi.stubEnv('INTEGRATIONS_SUPABASE_ANON_KEY', 'anon')
  vi.stubEnv('INTEGRATIONS_ALLOWED_CLIENT_IDS', CLIENT)
  vi.stubEnv('KV_REST_API_URL', `${origin}/kv`)
  vi.stubEnv('KV_REST_API_TOKEN', 'kv')
  vi.stubEnv('NODE_ENV', 'production')
})

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
const token = (claims = {}, key = privateKey) => {
  const body = {
    iss: `${origin}/auth/v1`, aud: 'authenticated', role: 'authenticated', sub: USER_A, client_id: CLIENT,
    exp: Math.floor(Date.now() / 1000) + 600, ...claims,
  }
  const input = `${encode({ alg: 'ES256', typ: 'JWT', kid: 'k1' })}.${encode(body)}`
  return `${input}.${sign('sha256', Buffer.from(input), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`
}

const request = (path, { bearer, body, method = body === undefined ? 'GET' : 'POST' } = {}) =>
  new Request(`http://attacker.example${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
    },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })

const rest = (name, body, bearer = token()) =>
  callTool(request(`/api/integrations/v1/tools/${name}`, { bearer, body }), { params: Promise.resolve({ name }) })

const rpc = (method, params, bearer = token()) =>
  mcp(request('/api/integrations/v1/mcp', { bearer, body: { jsonrpc: '2.0', id: 1, method, params } }))

describe('sign-in', () => {
  it('asks for sign-in with the discovery URL from configuration', async () => {
    const response = await mcp(request('/api/integrations/v1/mcp', { body: {} }))
    expect(response.status).toBe(401)
    expect(response.headers.get('www-authenticate')).toBe(
      'Bearer resource_metadata="https://api.example.com/.well-known/oauth-protected-resource/api/integrations/v1/mcp"'
    )
  })

  it.each([
    ['expired', () => token({ exp: 1000 }), 'invalid_token'],
    ['forged', () => token({}, other.privateKey), 'invalid_token'],
    ['wrong issuer', () => token({ iss: 'https://evil.example/auth/v1' }), 'invalid_token'],
    ['service role', () => token({ role: 'service_role' }), 'invalid_token'],
    ['anonymous user', () => token({ is_anonymous: true }), 'invalid_token'],
    ['bad subject', () => token({ sub: 'x' }), 'invalid_token'],
    ['web session', () => token({ client_id: undefined }), 'client_not_allowed'],
    ['unapproved client', () => token({ client_id: 'other' }), 'client_not_allowed'],
    ['garbage', () => 'not-a-token', 'invalid_token'],
  ])('rejects a token that is: %s', async (_label, make, code) => {
    for (const response of [
      await rest('aggregate', { groupBy: 'month' }, make()),
      await rpc('tools/list', {}, make()),
      await listTools(request('/api/integrations/v1/tools', { bearer: make() })),
    ]) {
      expect(response.status).toBe(401)
      expect((await response.json()).error.code).toBe(code)
    }
    expect(seen).toEqual([])
  })

  it('approves nobody when the client list is empty', async () => {
    vi.stubEnv('INTEGRATIONS_ALLOWED_CLIENT_IDS', '')
    expect((await rest('aggregate', { groupBy: 'month' })).status).toBe(401)
  })

  it('answers 503 when not configured', async () => {
    vi.stubEnv('INTEGRATIONS_SUPABASE_URL', '')
    expect((await rest('aggregate', {})).status).toBe(503)
  })
})

describe('REST tools', () => {
  it('lists function declarations', async () => {
    const response = await listTools(request('/api/integrations/v1/tools', { bearer: token() }))
    const { functionDeclarations } = await response.json()
    expect(functionDeclarations.map((tool) => tool.name)).toContain('aggregate')
    expect(functionDeclarations.every((tool) => tool.parameters.type === 'object')).toBe(true)
  })

  it('runs a tool as the user in the token', async () => {
    const bearer = token()
    const response = await rest('query_transactions', { limit: 3 }, bearer)
    expect(response.status).toBe(200)
    expect(JSON.stringify(await response.json())).toContain('alice')
    expect(seen.every((call) => call.authorization === `Bearer ${bearer}`)).toBe(true)
    expect(seen.find((call) => call.path.endsWith('/transactions')).search).toContain(`user_id=eq.${USER_A}`)
  })

  it.each([
    [{}, 'groupBy is required'],
    [{ groupBy: 'nope' }, 'must be one of'],
    [{ groupBy: 'month', user_id: 'someone-else' }, 'not a known parameter'],
    [{ groupBy: 'month', limit: '5' }, 'must be an integer'],
    [{ groupBy: 'month', categories: [1] }, 'must be a string'],
    [[], 'must be an object'],
  ])('rejects invalid arguments %j', async (args, message) => {
    const response = await rest('aggregate', args)
    expect(response.status).toBe(400)
    expect((await response.json()).error.message).toContain(message)
  })

  it('rejects unknown tools, bad JSON and large bodies', async () => {
    expect((await rest('prepare_transaction', {})).status).toBe(404)
    expect((await rest('constructor', {})).status).toBe(404)
    expect((await rest('aggregate', '{')).status).toBe(400)
    expect((await rest('aggregate', { groupBy: 'x'.repeat(70_000) })).status).toBe(413)
  })
})

describe('MCP', () => {
  it('initializes and lists read-only tools', async () => {
    const init = await (
      await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } })
    ).json()
    expect(init.result.serverInfo.name).toBe('expenses')
    expect(init.result.instructions).toContain('get_financial_context')

    const { result } = await (await rpc('tools/list', {})).json()
    expect(result.tools.length).toBeGreaterThan(20)
    for (const tool of result.tools) {
      expect(tool.annotations.readOnlyHint).toBe(true)
      expect(tool._meta.securitySchemes[0].type).toBe('oauth2')
    }
  })

  it('calls tools and reports argument errors as tool errors', async () => {
    const good = await (await rpc('tools/call', { name: 'aggregate', arguments: { groupBy: 'month' } })).json()
    expect(good.result.isError).toBe(false)
    expect(JSON.parse(good.result.content[0].text)).toEqual(good.result.structuredContent)
    const bad = await (await rpc('tools/call', { name: 'aggregate', arguments: {} })).json()
    expect(bad.result.isError).toBe(true)
  })

  it('refuses batches and GET', async () => {
    const batch = await mcp(request('/api/integrations/v1/mcp', { bearer: token(), body: [] }))
    expect(batch.status).toBe(400)
    expect((await mcpGet()).status).toBe(405)
  })
})

describe('limits, audit and discovery', () => {
  it('limits requests, and stops in production when the limiter is down', async () => {
    kvCount = 60
    const limited = await rest('aggregate', { groupBy: 'month' })
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBe('60')
    kvDown = true
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await rest('aggregate', { groupBy: 'month' })).status).toBe(503)
    quiet.mockRestore()
  })

  it('logs who called what without the user ID, arguments or results', async () => {
    const log = vi.spyOn(console, 'info').mockImplementation(() => {})
    await rest('query_transactions', { text: 'private-search' })
    await rest('private-name', {})
    const lines = log.mock.calls.flat().join('\n')
    log.mockRestore()
    expect(JSON.parse(lines.split('\n')[0])).toMatchObject({ tool: 'query_transactions', client: CLIENT, status: 'ok' })
    expect(lines).not.toMatch(new RegExp(`${USER_A}|private|alice`))
  })

  it('serves protected resource metadata', async () => {
    const get = (path) => metadata(request('/'), { params: Promise.resolve({ path }) })
    const body = await (await get(['api', 'integrations', 'v1', 'mcp'])).json()
    expect(body.resource).toBe('https://api.example.com/api/integrations/v1/mcp')
    expect(body.authorization_servers).toEqual([`${origin}/auth/v1`])
    expect((await get(undefined)).status).toBe(200)
    expect((await get(['other'])).status).toBe(404)
  })
})
