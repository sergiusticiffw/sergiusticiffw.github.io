# External AI integrations

Lets ChatGPT answer questions about the family medical dossier by calling the same tools as the in-app assistant. Access is read-only.

## Architecture

The MCP server, OAuth discovery metadata and consent page live in this Next.js app. The in-app Gemini assistant and MCP share `src/lib/assistant/tools.ts`.

| Part | Location |
| --- | --- |
| Shared tools | `src/lib/assistant/tools.ts` |
| Catalog and search | `src/lib/assistant/catalog.ts` |
| Token check, rate limit, audit, MCP | `src/lib/integrations/` |
| Consent page | `src/app/oauth/consent/` |
| Database guard | `supabase/migrations/20261230120000_external_ai_read_only.sql` |

## Tools

| Tool | Purpose |
| --- | --- |
| `get_medical_context` | Today, people, categories, lab names. Call first. |
| `search_records` | Search the dossier, including older records. |
| `read_record` | Read fields, labs and scanned text. Max 10 ids. |
| `compare_labs` | Compare one analysis over the full history. |
| `read_health_card` | Emergency card: allergies, conditions, medication, contacts. |

IDNP, identity documents, insurance scans, Drive tokens and writes are blocked.

## Endpoints

| Endpoint | Purpose |
| --- | --- |
| `POST /api/integrations/v1/mcp` | MCP over stateless Streamable HTTP |
| `GET /.well-known/oauth-protected-resource[/api/integrations/v1/mcp]` | OAuth discovery (RFC 9728) |
| `/oauth/consent` | Sign-in and consent for ChatGPT |

## Setup

Keep this order. **An OAuth token has full access to the user's data until the migration is in place.**

### 1. Database

Run `20261230120000_external_ai_read_only.sql` in the Supabase SQL editor. It stops with an error if the project already has a PostgREST pre-request hook. Rollback steps are at the top of the file; turn the OAuth server off first.

### 2. Deploy `medical`

The consent page must be live at `https://YOUR_DOMAIN/oauth/consent`.

### 3. Supabase Auth

1. **Authentication → URL Configuration**: Site URL is the medical app origin. Add `https://YOUR_DOMAIN/oauth/consent**` to Redirect URLs.
2. **Authentication → OAuth Server**: turn it on and set the authorization path to `/oauth/consent`. Leave dynamic client registration **off**.

### 4. Register clients

Under **Authentication → OAuth Apps**, add ChatGPT with the exact redirect address shown by ChatGPT.

### 5. Environment variables (Vercel)

| Variable | Value |
| --- | --- |
| `INTEGRATIONS_PUBLIC_URL` | public address of this app |
| `INTEGRATIONS_ALLOWED_CLIENT_IDS` | client IDs from step 4, separated by commas. Empty means nobody |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | already used by the app |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | optional; without them the limiter is in-memory |

**Never add the service role key** to this flow.

### 6. Deploy and check

```bash
curl https://YOUR_DOMAIN/.well-known/oauth-protected-resource
curl -i -X POST https://YOUR_DOMAIN/api/integrations/v1/mcp
```

The second call must return 401 with `WWW-Authenticate`.

## Connect ChatGPT

1. In ChatGPT on the web, turn on developer mode and add a custom MCP server.
2. Server address: `https://YOUR_DOMAIN/api/integrations/v1/mcp`. Authentication: OAuth, with the client ID from Supabase.
3. Copy the redirect address ChatGPT shows into the Supabase client.
4. Connect, sign in with email or passkey and select **Permite**.
5. Ask: "Folosește Dosarul Medical. Ce analize recente are Ana?"

## Security

- The user ID comes only from a verified token. Only allow-listed OAuth `client_id` values work. Web app sessions are refused.
- Queries run with the user's own token, so RLS still applies.
- The migration limits external tokens to reading family membership, documents, consultations and labs, plus `integration_profiles()`.
- 60 requests per minute per user and client.
- Audit log: one JSON line per tool call (`medical_integration_tool_call`) with a hashed user ID. Arguments and results are never logged.
