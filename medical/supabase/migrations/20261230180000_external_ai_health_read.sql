-- Let external AI clients read the health lists already used by the app.
--
-- APPLY THIS AFTER 20261230120000_external_ai_read_only.sql.
--
-- The first migration allowed only family_members, medical_documents,
-- consultations, lab_tests and rpc/integration_profiles. Timeline, medications,
-- upcoming tasks and vaccination status also need the health-tracking tables.
-- Access stays GET/HEAD. RLS is unchanged. Writes stay blocked.
--
-- Rollback: re-apply the allowlist from 20261230120000_external_ai_read_only.sql
-- by replacing the GET path list with the original four tables.

begin;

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
    'lab_tests',
    'appointments',
    'vaccinations',
    'measurements',
    'medications'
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

commit;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
