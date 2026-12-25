# External AI integrations

Lets ChatGPT and Gemini answer questions about your Expenses data by calling the same tools as the in-app assistant. Access is read-only.

## Architecture

```mermaid
flowchart LR
  ChatGPT -->|"MCP + OAuth"| McpRoute
  Gemini[Gemini API client] -->|"REST + OAuth"| ToolsRoute
  McpRoute --> Guard[Token, rate limit, validation, audit]
  ToolsRoute --> Guard
  Guard --> Bundle[Server bundle of the existing tools]
  Bundle -->|"the user's token, RLS"| Supabase
  Consent[Consent page in expenses] --> SupabaseAuth[Supabase OAuth server]
```

| Part | Location |
| --- | --- |
| Original tools (unchanged) | `expenses/src/ai/tools/` |
| Server entry: loads one user's data and calls the tools | `expenses/src/integrations/assistantRuntime.ts` |
| Request-scoped replacements for browser globals | `expenses/src/integrations/server/` |
| Bundle config | `expenses/vite.integration.config.mts` |
| Generated bundle (checked in) | `nextjs/src/server/expenses/generated/assistantRuntime.mjs` |
| Token check, rate limit, audit, validation, MCP | `nextjs/src/server/integrations/` |
| Consent page | `expenses/src/shared/pages/OAuthConsent/` |
| Database guard | `expenses/supabase/migrations/20260328142000_external_ai_read_only.sql` |
| Gemini example | `nextjs/scripts/gemini-example.mjs` |

**After changing any assistant tool**, run `yarn build:integration` in `expenses/` and commit the generated file. The `nextjs` tests fail when it is out of date.

"Today" and "this month" use the `Europe/Chisinau` timezone.

## Tools

Names, descriptions and schemas come from `getToolDeclarations`. Get the full schemas for your account from `GET /api/integrations/v1/tools`.

| Group | Available when | Tools |
| --- | --- | --- |
| Context | always | `get_financial_context` |
| Transactions | always | `aggregate`, `query_transactions`, `get_transaction_details`, `get_daily_summary`, `get_category_details`, `get_month_summary`, `compare_periods`, `suggest_category`, `list_category_tags`, `find_similar_expenses`, `detect_recurring`, `find_spending_gaps`, `rank_empty_days_by_month` |
| Budgets | always | `get_budget_status`, `compare_budget_vs_spend`, `detect_spend_spikes`, `get_savings_rate_trend`, `get_category_budget_history` |
| Insights | always | `get_merchant_statistics`, `get_income_sources`, `get_subscription_details`, `get_data_quality_report` |
| Planning | always | `get_cashflow_forecast`, `get_category_budget_recommendations` |
| Loans | Loans is on and a loan exists | `list_loans`, `get_loan_detail`, `query_loan_payments`, `simulate_extra_payment`, `get_extra_payments_impact`, `simulate_recurring_extra`, `solve_loan_goal`, `simulate_rate_change`, `simulate_loan_scenario`, `get_amortization_schedule`, `get_loan_progress`, `allocate_extra_payment`, `compare_prepay_vs_invest` |
| Goals | Goals is on | `get_emergency_fund`, `query_fund_movements`, `get_financial_goals_history` |
| Net worth | Net Worth is on | `get_net_worth` |
| Family | you are in a household | `get_family_overview`, `get_family_shared_totals`, `get_family_member_contribution`, `get_family_goals`, `get_family_income`, `get_family_daily_spend`, `get_family_activity`, `find_family_spending_gaps`, `get_family_member_details`, `query_member_transactions`, `get_family_financial_timeline` |

- `get_financial_context` is new. It returns the data summary that the in-app assistant puts in its prompt, because the other tool descriptions refer to it.
- `query_member_transactions` returns single transactions only for the signed-in user. For other members it returns totals per day and shared category; the database does not give access to their rows.
- `get_cashflow_forecast` works without an account balance, because the app does not store one. Pass `startingBalance` to get the money left.
- Merchants are deduced from descriptions, so `get_merchant_statistics` returns an error when description sharing is off.
- `prepare_transaction` is not exposed: it only fills in the in-app form.
- The "share descriptions" setting applies here too.
- Accounts with encryption on get an error, because the server cannot read their data.

## Endpoints

| Endpoint | Purpose |
| --- | --- |
| `POST /api/integrations/v1/mcp` | MCP over stateless Streamable HTTP |
| `GET /api/integrations/v1/tools` | `{ "functionDeclarations": [...] }` for Gemini |
| `POST /api/integrations/v1/tools/{name}` | Runs one tool. Body: its arguments. Returns `{ "name", "result" }` |
| `GET /.well-known/oauth-protected-resource[/api/integrations/v1/mcp]` | OAuth discovery (RFC 9728) |

REST errors are `{ "error": { "code", "message" } }`:

| Status | Meaning |
| --- | --- |
| 400 | invalid JSON or arguments |
| 401 | missing or invalid token, or a client that is not approved |
| 404 | unknown tool, or one turned off for the account |
| 409 | encrypted account |
| 413 | body over 64 KB |
| 429 | more than 60 requests per minute |
| 500 | the tool failed |
| 502 | data could not be loaded |
| 503 | not configured, or sign-in checks or the rate limiter are unavailable |

## Setup

Keep this order. **An OAuth token has full access to the user's data until the migration is in place.**

### 1. Database

Run `20260328142000_external_ai_read_only.sql` in the Supabase SQL editor. It stops with an error if the project already has a PostgREST pre-request hook. Rollback steps are at the top of the file; turn the OAuth server off first.

### 2. Deploy `expenses`

The consent page must be live at `https://sergiusticiffw.github.io/expenses/oauth/consent`.

### 3. Supabase Auth

1. **Authentication → URL Configuration**: the Site URL must be `https://sergiusticiffw.github.io`. If yours differs, choose the path below so that Site URL + path is the consent page address.
2. Add `https://sergiusticiffw.github.io/expenses/oauth/consent**` to the Redirect URLs. Google sign-in returns there.
3. **Authentication → OAuth Server**: turn it on and set the authorization path to `/expenses/oauth/consent`. Leave dynamic client registration **off**.

### 4. Register clients

Under **Authentication → OAuth Apps**, add one client per app:

| Client | Type | Redirect address |
| --- | --- | --- |
| ChatGPT | as ChatGPT asks for when you add the server | copy the exact address shown by ChatGPT |
| Gemini example | public | `http://127.0.0.1:8976/callback` |

### 5. Environment variables (Vercel, `nextjs` project)

| Variable | Value |
| --- | --- |
| `INTEGRATIONS_PUBLIC_URL` | public address of the `nextjs` app, for example `https://your-app.vercel.app` |
| `INTEGRATIONS_SUPABASE_URL` | `https://<ref>.supabase.co` |
| `INTEGRATIONS_SUPABASE_ANON_KEY` | anon or publishable key |
| `INTEGRATIONS_ALLOWED_CLIENT_IDS` | client IDs from step 4, separated by commas. Empty means nobody |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | already set for the bot; the rate limiter needs them |

**Never add the service role key.** Nothing here uses it.

### 6. Deploy `nextjs`

Check that discovery works, and that the MCP address asks for sign-in with a 401:

```bash
curl https://your-app.vercel.app/.well-known/oauth-protected-resource
curl -i -X POST https://your-app.vercel.app/api/integrations/v1/mcp
```

## Connect ChatGPT

1. In ChatGPT on the web, turn on developer mode and add a custom MCP server. OpenAI's pages disagree on whether Plus and Pro include this, so check that the option appears in your account.
2. Server address: `https://your-app.vercel.app/api/integrations/v1/mcp`. Authentication: OAuth, with the client ID (and secret, if you created one) from Supabase.
3. Copy the redirect address ChatGPT shows into the Supabase client. It must match exactly.
4. Connect, sign in with Google and select **Allow**.
5. Ask: "Use Expenses. How much did I spend this month?"

ChatGPT menus change, so names may differ slightly.

Equivalent configuration for other MCP clients:

```json
{
  "mcpServers": {
    "expenses": {
      "type": "http",
      "url": "https://your-app.vercel.app/api/integrations/v1/mcp"
    }
  }
}
```

Each of these clients also needs its own OAuth client in Supabase and an entry in the allowed list.

## Connect the Gemini API

```bash
cd nextjs
export GEMINI_API_KEY=...
export GEMINI_MODEL=...            # any model that supports function calling
export EXPENSES_API_URL=https://your-app.vercel.app
export EXPENSES_SUPABASE_URL=https://<ref>.supabase.co
export EXPENSES_CLIENT_ID=...      # the public client from step 4
node scripts/gemini-example.mjs "How much did I spend this month?"
```

The script opens a sign-in address, then repeats: Gemini picks a tool, the script calls it, and the result goes back to Gemini. The request it sends:

```json
{
  "contents": [{ "role": "user", "parts": [{ "text": "How much did I spend this month?" }] }],
  "tools": [
    {
      "functionDeclarations": [
        {
          "name": "get_month_summary",
          "description": "...",
          "parameters": {
            "type": "object",
            "properties": { "month": { "type": "string" } },
            "required": ["month"]
          }
        }
      ]
    }
  ]
}
```

Send Gemini's own messages back unchanged; they carry thought signatures it needs.

Gemini's Interactions API can also call MCP servers directly. Support depends on the model, so function calling is the dependable option:

```json
{
  "type": "mcp_server",
  "name": "expenses",
  "url": "https://your-app.vercel.app/api/integrations/v1/mcp",
  "headers": { "Authorization": "Bearer <access token>" }
}
```

## Security

- **Identity:** the user ID comes only from a verified token. Signature, issuer, audience, role and expiry are checked on every request. Tool arguments cannot name a user: unknown parameters are rejected.
- **Clients:** only the client IDs in the allowed list work. Web app sessions are refused.
- **Data access:** queries run with the user's own token, so the existing RLS policies apply.
- **Direct database access:** the migration limits external tokens to reading the listed tables and family functions. They cannot write, and cannot read `profiles`, which holds the API keys.
- **Isolation:** user state exists only for the length of one request.
- **Limits:** 60 requests per minute per user and client. In production, requests are refused if the limiter is down.
- **Audit log:** one JSON line per tool call (`integration_tool_call`) with a hashed user ID, client, tool, status and duration. Arguments and results are never logged.
- **Whole answers only:** if any data fails to load, the tool returns an error.

What to keep in mind:

- Tool results are sent to OpenAI or Google and handled under their terms.
- Supabase tokens have the generic audience `authenticated`. The allowed list is what ties them to this service. A Supabase access token hook could set a stricter audience.
- The database guard covers the REST and GraphQL APIs. Realtime still follows RLS, so an external token could receive changes to the user's own rows. Supabase Auth's source refuses OAuth tokens for account changes; the hosted version was not tested. If you start using Storage or Edge Functions, review them for tokens with a `client_id`.
- To cut off a client at once, remove its ID from the allowed list and redeploy, and delete it in Supabase. Tokens already issued can still read directly from Supabase until they expire (1 hour by default).

## Platform limits

- **ChatGPT:** Supabase issues refresh tokens for OAuth clients, so the connection should renew itself. This has not been tested with a live ChatGPT account.
- **Gemini app:** custom MCP apps are limited to personal accounts in the US, in English.
- **Android Auto:** no official support for custom MCP apps was found, for ChatGPT or Gemini. The endpoint needs no change if support appears.
- Supabase's OAuth server is in beta.

## Example questions

| Question | Expected tools |
| --- | --- |
| How much did I spend this month? | `get_financial_context` → `get_month_summary` |
| Compare food spending in the last two months | `get_financial_context` → `aggregate` for each month, with the category ID |
| Which subscriptions am I paying for? | `get_financial_context` → `get_subscription_details` |
| Can we afford an extra 10,000? | `get_financial_context` → `get_cashflow_forecast` with `scope: family` |
| Am I within budget? | `get_financial_context` → `get_budget_status` |
| What if I pay 1,000 extra on my loan? | `get_financial_context` → `simulate_extra_payment` |
| Who spent most in our family budget? | `get_financial_context` → `get_family_shared_totals` with `groupBy: member` |

The model chooses the tools, so the order can vary.

## Tests

```bash
cd nextjs && yarn test
```

Covers identical results between the app and the server, user isolation, tokens, validation, rate limits, audit logging, MCP, REST and the state of the generated bundle. The parity and bundle tests need `expenses/node_modules`.
