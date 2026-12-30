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
| Health-table read allowlist | `supabase/migrations/20261230180000_external_ai_health_read.sql` |

## Tools

| Tool | Purpose |
| --- | --- |
| `get_medical_context` | Today, people, latest dates, categories, lab names, health-list counts. Call first. |
| `search_records` | Search by words, person, doctor, clinic, category and dates. Supports `offset`. |
| `read_record` | Fields, structured block, labs and scanned text. Max 10 ids. |
| `compare_labs` | One analysis over time, with previous value, percent change and trend. |
| `read_health_card` | Emergency card. `allergyStatus` is `documented`, `none_known` or `unknown`. |
| `get_medical_timeline` | Chronological dossier plus appointments, vaccines and measurements. |
| `get_active_medications` | Structured medications without a past `end_date`. Old prescriptions stay separate. |
| `get_lab_anomalies` | Numeric results outside the range stored on that row. |
| `get_upcoming_medical_tasks` | Open appointments, documented vaccine due dates, written recommendations. |
| `find_related_records` | Records linked by source document, plus same-person same-day rows. |
| `get_preventive_care_status` | Vaccines stored in the dossier. Empty list means `undocumented`. |

IDNP, identity documents, insurance scans, Drive tokens and writes are blocked.

The app does not store structured diagnoses, so there is no diagnosis tool. Allergies and chronic conditions stay free text. A missing vaccine is `undocumented`, not “not given”.

### Input schemas

All tools accept an object. Unknown keys are rejected. Dates are `YYYY-MM-DD`. `limit` and `offset` are integers.

| Tool | Parameters |
| --- | --- |
| `get_medical_context` | none |
| `search_records` | `query`, `profile`, `category`, `doctor`, `clinic`, `from`, `to`, `limit`, `offset` |
| `read_record` | `id` or `ids` (max 10) |
| `compare_labs` | required `query`; optional `profile`, `from`, `to`, `limit` |
| `read_health_card` | optional `profile` |
| `get_medical_timeline` | `profile`, `category`, `from`, `to`, `limit`, `offset` |
| `get_active_medications` | optional `profile` |
| `get_lab_anomalies` | `query`, `profile`, `from`, `to`, `limit`, `offset` |
| `get_upcoming_medical_tasks` | `profile`, `from`, `to`, `limit`, `offset` |
| `find_related_records` | required `id` |
| `get_preventive_care_status` | optional `profile` |

### Example calls

```json
{ "name": "get_medical_context", "arguments": {} }
```

```json
{
  "name": "search_records",
  "arguments": { "profile": "Ana", "doctor": "Rusu", "from": "2024-10-01", "to": "2024-10-31" }
}
```

```json
{ "name": "get_lab_anomalies", "arguments": { "profile": "Ana", "query": "hemoglobină" } }
```

```json
{ "name": "get_active_medications", "arguments": { "profile": "Ana" } }
```

```json
{ "name": "find_related_records", "arguments": { "id": "11111111-1111-1111-1111-111111111111" } }
```

### Example result (`get_lab_anomalies`)

```json
{
  "total": 1,
  "results": [
    {
      "name": "Hemoglobină",
      "value": 11.2,
      "unit": "g/dl",
      "referenceMin": 11.5,
      "referenceMax": 15.5,
      "laboratory": "Synevo",
      "date": "2024-10-12",
      "flag": "low",
      "previousValue": 12.4,
      "trend": "down",
      "sourceId": "11111111-1111-1111-1111-111111111111"
    }
  ]
}
```

### Tool selection

1. Start with `get_medical_context`.
2. Use `search_records` or `get_medical_timeline` to find source ids.
3. Use `read_record` for the original fields.
4. Use `compare_labs` for one analysis over time and `get_lab_anomalies` for out-of-range rows.
5. Use `get_active_medications` only for the structured list and card text. Do not treat a `Rețetă` as current treatment.
6. Use `get_upcoming_medical_tasks` and `get_preventive_care_status` for documented appointments, recommendations and vaccines.
7. Use `find_related_records` when one document has attached pages, labs or a consultation.

### Medical safety

- Tools are read-only. They never write records, diagnoses or doses.
- Missing values stay missing. Units and laboratory ranges are returned as stored.
- Trends and flags are calculations from stored numbers, not diagnoses.
- Conflicting ranges from different laboratories are kept separate.
- Every clinical row includes a source id when the database has one.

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

Then run `20261230180000_external_ai_health_read.sql`. Without it, ChatGPT cannot read appointments, vaccinations, measurements or medications.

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
- The migrations limit external tokens to reading family membership, documents, consultations, labs and the health lists, plus `integration_profiles()`.
- 60 requests per minute per user and client.
- Audit log: one JSON line per tool call (`medical_integration_tool_call`) with a hashed user ID. Arguments and results are never logged.
