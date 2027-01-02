-- Location on transactions and trips/home_country on profiles.
-- Also updates `integration_profile()` so external assistants respect
-- `tripsEnabled` and `aiShareLocation` (only country/city/trip metadata, never GPS).

alter table public.transactions
  add column if not exists location text;

alter table public.profiles
  add column if not exists trips text,
  add column if not exists home_country text;

drop function if exists public.integration_profile();

create or replace function public.integration_profile()
returns table (
  currency text,
  encryption_status text,
  tag_mode text,
  custom_tags jsonb,
  loans_enabled boolean,
  goals_enabled boolean,
  net_worth_enabled boolean,
  trips_enabled boolean,
  share_descriptions boolean,
  share_location boolean,
  emergency_fund jsonb,
  net_worth_assets jsonb,
  trips text,
  home_country text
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
    coalesce(p.preferences -> 'tripsEnabled' = 'true'::jsonb, false),
    coalesce(p.preferences -> 'aiShareDescriptions' <> 'false'::jsonb, true),
    coalesce(p.preferences -> 'aiShareLocation' <> 'false'::jsonb, true),
    p.preferences -> 'emergencyFund',
    p.preferences -> 'netWorthAssets',
    p.trips,
    p.home_country
  from public.profiles p
  where p.id = auth.uid();
$$;

revoke all on function public.integration_profile() from public, anon;
grant execute on function public.integration_profile() to authenticated;

notify pgrst, 'reload schema';
