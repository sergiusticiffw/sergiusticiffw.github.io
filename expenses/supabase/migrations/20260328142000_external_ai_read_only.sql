-- Read-only access for external AI clients (ChatGPT, Gemini).
--
-- APPLY THIS BEFORE enabling the OAuth server (Authentication -> OAuth Server).
--
-- Why it is needed: a Supabase OAuth access token has the user's full database
-- access; OAuth scopes do not limit it. Without this file its holder could write
-- data or read the Gemini / OpenRouter keys through the REST API.
--
-- Only tokens with a `client_id` claim are affected. Normal app sessions have no
-- such claim. No existing table, policy or function is changed.
--
-- Rollback (disable the OAuth server first):
--   alter role authenticator reset pgrst.db_pre_request;
--   notify pgrst, 'reload config';
--   drop policy if exists "profiles_block_external_clients" on public.profiles;
--   drop function if exists public.integration_guard();
--   drop function if exists public.integration_profile();

begin;

-- PostgREST has a single pre-request hook. Stop rather than replace another one.
do $$
declare
  existing text;
begin
  select split_part(setting, '=', 2)
    into existing
    from pg_db_role_setting s
    join pg_roles r on r.oid = s.setrole
    cross join lateral unnest(s.setconfig) as setting
   where r.rolname = 'authenticator'
     and setting like 'pgrst.db_pre_request=%'
     and split_part(setting, '=', 2) not in ('', 'public.integration_guard')
   limit 1;

  if existing is not null then
    raise exception
      'A pre-request hook already exists (%). Call public.integration_guard() from it instead.',
      existing;
  end if;
end;
$$;

-- Runs before every REST request. External clients may read the listed tables
-- and call the listed read-only functions; everything else is refused.
create or replace function public.integration_guard()
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  claims jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  req_method text := upper(coalesce(current_setting('request.method', true), ''));
  req_path text := coalesce(current_setting('request.path', true), '');
begin
  if claims ->> 'client_id' is null then
    return;
  end if;

  req_path := trim(both '/' from regexp_replace(req_path, '^/rest/v1(/|$)', '/'));

  if req_method in ('GET', 'HEAD') and req_path in (
    'transactions',
    'loans',
    'payments',
    'households',
    'household_members',
    'household_invites',
    'household_shared_categories',
    'household_category_goals',
    'household_activity'
  ) then
    return;
  end if;

  -- All of these are STABLE, so PostgREST runs them in a read-only transaction.
  if req_method in ('GET', 'HEAD', 'POST') and req_path in (
    'rpc/integration_profile',
    'rpc/my_household_id',
    'rpc/household_members_with_email',
    'rpc/family_shared_category_totals',
    'rpc/family_shared_category_member_totals',
    'rpc/family_shared_category_daily_totals',
    'rpc/family_shared_income_totals',
    'rpc/family_shared_income_member_totals'
  ) then
    return;
  end if;

  raise exception 'External clients have read-only access'
    using errcode = '42501';
end;
$$;

revoke all on function public.integration_guard() from public;
grant execute on function public.integration_guard()
  to anon, authenticated, service_role;

-- Blocks API keys on every path that respects RLS, including joins and Realtime.
drop policy if exists "profiles_block_external_clients" on public.profiles;
create policy "profiles_block_external_clients"
  on public.profiles
  as restrictive
  for all
  using ((auth.jwt() ->> 'client_id') is null)
  with check ((auth.jwt() ->> 'client_id') is null);

-- The profile fields the assistant tools need. Keys and other preferences
-- (which can hold an old OpenRouter key and chat history) are left out.
create or replace function public.integration_profile()
returns table (
  currency text,
  encryption_status text,
  tag_mode text,
  custom_tags jsonb,
  loans_enabled boolean,
  goals_enabled boolean,
  net_worth_enabled boolean,
  share_descriptions boolean,
  emergency_fund jsonb,
  net_worth_assets jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.currency,
    p.encryption_status,
    p.tag_mode,
    p.custom_tags,
    coalesce(p.preferences -> 'loansEnabled' = 'true'::jsonb, false),
    coalesce(p.preferences -> 'goalsEnabled' = 'true'::jsonb, false),
    coalesce(p.preferences -> 'netWorthEnabled' = 'true'::jsonb, false),
    coalesce(p.preferences -> 'aiShareDescriptions' <> 'false'::jsonb, true),
    p.preferences -> 'emergencyFund',
    p.preferences -> 'netWorthAssets'
  from public.profiles p
  where p.id = auth.uid();
$$;

revoke all on function public.integration_profile() from public, anon;
grant execute on function public.integration_profile() to authenticated;

alter role authenticator set pgrst.db_pre_request = 'public.integration_guard';

commit;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
