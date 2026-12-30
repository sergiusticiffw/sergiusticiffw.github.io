-- Read-only access for external AI clients (ChatGPT and other MCP apps).
--
-- APPLY THIS BEFORE enabling the OAuth server (Authentication -> OAuth Server).
--
-- Why it is needed: a Supabase OAuth access token has the user's full database
-- access; OAuth scopes do not limit it. Without this file its holder could write
-- data, read IDNP, identity documents, Drive tokens and push keys through REST.
--
-- Only tokens with a `client_id` claim are affected. Normal app sessions have no
-- such claim. No existing table, policy or function is changed.
--
-- Rollback (disable the OAuth server first):
--   alter role authenticator reset pgrst.db_pre_request;
--   notify pgrst, 'reload config';
--   drop policy if exists "profiles_block_external_clients" on public.profiles;
--   drop policy if exists "google_drive_connections_block_external_clients" on public.google_drive_connections;
--   drop policy if exists "profile_identity_docs_block_external_clients" on public.profile_identity_docs;
--   drop policy if exists "push_subscriptions_block_external_clients" on public.push_subscriptions;
--   drop policy if exists "user_preferences_block_external_clients" on public.user_preferences;
--   drop policy if exists "family_invites_block_external_clients" on public.family_invites;
--   drop policy if exists "medical_documents_block_external_identity" on public.medical_documents;
--   drop function if exists public.integration_guard();
--   drop function if exists public.integration_profiles();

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
    'family_members',
    'medical_documents',
    'consultations',
    'lab_tests'
  ) then
    return;
  end if;

  -- STABLE, so PostgREST runs it in a read-only transaction.
  if req_method in ('GET', 'HEAD', 'POST') and req_path in (
    'rpc/integration_profiles'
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

-- Block sensitive tables on every path that respects RLS, including joins and Realtime.
drop policy if exists "profiles_block_external_clients" on public.profiles;
create policy "profiles_block_external_clients"
  on public.profiles
  as restrictive
  for all
  using ((auth.jwt() ->> 'client_id') is null)
  with check ((auth.jwt() ->> 'client_id') is null);

drop policy if exists "google_drive_connections_block_external_clients" on public.google_drive_connections;
create policy "google_drive_connections_block_external_clients"
  on public.google_drive_connections
  as restrictive
  for all
  using ((auth.jwt() ->> 'client_id') is null)
  with check ((auth.jwt() ->> 'client_id') is null);

drop policy if exists "profile_identity_docs_block_external_clients" on public.profile_identity_docs;
create policy "profile_identity_docs_block_external_clients"
  on public.profile_identity_docs
  as restrictive
  for all
  using ((auth.jwt() ->> 'client_id') is null)
  with check ((auth.jwt() ->> 'client_id') is null);

drop policy if exists "push_subscriptions_block_external_clients" on public.push_subscriptions;
create policy "push_subscriptions_block_external_clients"
  on public.push_subscriptions
  as restrictive
  for all
  using ((auth.jwt() ->> 'client_id') is null)
  with check ((auth.jwt() ->> 'client_id') is null);

drop policy if exists "user_preferences_block_external_clients" on public.user_preferences;
create policy "user_preferences_block_external_clients"
  on public.user_preferences
  as restrictive
  for all
  using ((auth.jwt() ->> 'client_id') is null)
  with check ((auth.jwt() ->> 'client_id') is null);

drop policy if exists "family_invites_block_external_clients" on public.family_invites;
create policy "family_invites_block_external_clients"
  on public.family_invites
  as restrictive
  for all
  using ((auth.jwt() ->> 'client_id') is null)
  with check ((auth.jwt() ->> 'client_id') is null);

-- Scanned identity cards and insurance policies stay out of external reads.
drop policy if exists "medical_documents_block_external_identity" on public.medical_documents;
create policy "medical_documents_block_external_identity"
  on public.medical_documents
  as restrictive
  for select
  using (
    (auth.jwt() ->> 'client_id') is null
    or coalesce(category, '') not in ('Act', 'Asigurare')
  );

-- Safe profile fields for assistant tools. IDNP, Drive folder and free-form notes are left out.
create or replace function public.integration_profiles()
returns table (
  id uuid,
  family_id uuid,
  display_name text,
  birth_date date,
  allergies text,
  no_known_allergies boolean,
  chronic_conditions text,
  current_medications text,
  blood_type text,
  emergency_notes text,
  emergency_contact_name text,
  emergency_contact_phone text,
  family_doctor text,
  family_doctor_phone text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id,
    p.family_id,
    p.display_name,
    p.birth_date,
    p.allergies,
    p.no_known_allergies,
    p.chronic_conditions,
    p.current_medications,
    p.blood_type,
    p.emergency_notes,
    p.emergency_contact_name,
    p.emergency_contact_phone,
    p.family_doctor,
    p.family_doctor_phone
  from public.profiles p
  where public.is_profile_member(p.id);
$$;

revoke all on function public.integration_profiles() from public, anon;
grant execute on function public.integration_profiles() to authenticated;

alter role authenticator set pgrst.db_pre_request = 'public.integration_guard';

commit;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
