-- Family tag aggregates: hashtags only (no partner descriptions or row details).
-- A transaction with several tags is counted once per tag.

create or replace function public.family_parse_amount(raw text)
returns numeric
language sql
immutable
parallel safe
as $$
  select coalesce(
    case
      when trim(coalesce(raw, '')) ~ '^-?[0-9]+(\.[0-9]+)?$'
        then trim(raw)::numeric
      when trim(coalesce(raw, '')) ~ '^-?[0-9]+,[0-9]+$'
        then replace(trim(raw), ',', '.')::numeric
      when nullif(regexp_replace(trim(coalesce(raw, '')), '[^0-9,.\-]', '', 'g'), '')
        ~ '^-?[0-9]+([.,][0-9]+)?$'
        then replace(
          regexp_replace(trim(raw), '[^0-9,.\-]', '', 'g'),
          ',',
          '.'
        )::numeric
      else 0::numeric
    end,
    0
  );
$$;

revoke all on function public.family_parse_amount(text) from public;

create or replace function public.family_shared_tag_totals()
returns table (
  category_id text,
  tag text,
  month text,
  total numeric
)
language sql
stable
security definer
set search_path = public
as $$
  select
    t.category::text,
    h.tag,
    substr(t.date, 1, 7),
    coalesce(sum(public.family_parse_amount(t.amount)), 0)
  from public.transactions t
  cross join lateral (
    select distinct lower((m)[1]) as tag
    from regexp_matches(
      lower(coalesce(t.description, '')),
      '#([a-z0-9_-]+)',
      'g'
    ) as m
  ) h
  where auth.uid() is not null
    and public.my_household_id() is not null
    and t.type = 'transaction'
    and t.category is not null
    and length(substr(t.date, 1, 7)) = 7
    and h.tag <> ''
    and exists (
      select 1
      from public.household_members m
      where m.household_id = public.my_household_id()
        and m.user_id = t.user_id
    )
    and exists (
      select 1
      from public.household_shared_categories sc
      where sc.household_id = public.my_household_id()
        and sc.category_id = t.category
    )
  group by t.category, h.tag, substr(t.date, 1, 7)
  having coalesce(sum(public.family_parse_amount(t.amount)), 0) > 0
  order by 3 desc, 1, 2;
$$;

revoke all on function public.family_shared_tag_totals() from public;
grant execute on function public.family_shared_tag_totals() to authenticated;

create or replace function public.family_shared_tag_member_totals()
returns table (
  category_id text,
  tag text,
  month text,
  user_id uuid,
  total numeric
)
language sql
stable
security definer
set search_path = public
as $$
  select
    t.category::text,
    h.tag,
    substr(t.date, 1, 7),
    t.user_id,
    coalesce(sum(public.family_parse_amount(t.amount)), 0)
  from public.transactions t
  cross join lateral (
    select distinct lower((m)[1]) as tag
    from regexp_matches(
      lower(coalesce(t.description, '')),
      '#([a-z0-9_-]+)',
      'g'
    ) as m
  ) h
  where auth.uid() is not null
    and public.my_household_id() is not null
    and t.type = 'transaction'
    and t.category is not null
    and length(substr(t.date, 1, 7)) = 7
    and h.tag <> ''
    and exists (
      select 1
      from public.household_members m
      where m.household_id = public.my_household_id()
        and m.user_id = t.user_id
    )
    and exists (
      select 1
      from public.household_shared_categories sc
      where sc.household_id = public.my_household_id()
        and sc.category_id = t.category
    )
  group by t.category, h.tag, substr(t.date, 1, 7), t.user_id
  having coalesce(sum(public.family_parse_amount(t.amount)), 0) > 0
  order by 3 desc, 1, 2;
$$;

revoke all on function public.family_shared_tag_member_totals() from public;
grant execute on function public.family_shared_tag_member_totals() to authenticated;

drop function if exists public.family_shared_tag_daily_totals(text, text);

create function public.family_shared_tag_daily_totals(p_month text, p_tag text)
returns table (
  category_id text,
  day text,
  user_id uuid,
  total numeric
)
language sql
stable
security definer
set search_path = public
as $$
  with wanted as (
    select lower(regexp_replace(trim(coalesce(p_tag, '')), '^#', '')) as tag
  )
  select
    t.category::text,
    t.date::text,
    t.user_id,
    coalesce(sum(public.family_parse_amount(t.amount)), 0)
  from public.transactions t
  cross join wanted w
  where auth.uid() is not null
    and public.my_household_id() is not null
    and p_month is not null
    and length(p_month) = 7
    and w.tag <> ''
    and t.type = 'transaction'
    and t.category is not null
    and t.date is not null
    and length(t.date) >= 10
    and substr(t.date, 1, 7) = p_month
    and exists (
      select 1
      from public.household_members m
      where m.household_id = public.my_household_id()
        and m.user_id = t.user_id
    )
    and exists (
      select 1
      from public.household_shared_categories sc
      where sc.household_id = public.my_household_id()
        and sc.category_id = t.category
    )
    and exists (
      select 1
      from regexp_matches(
        lower(coalesce(t.description, '')),
        '#([a-z0-9_-]+)',
        'g'
      ) as m
      where lower((m)[1]) = w.tag
    )
  group by t.category, t.date, t.user_id
  having coalesce(sum(public.family_parse_amount(t.amount)), 0) > 0
  order by 2 desc, 1;
$$;

revoke all on function public.family_shared_tag_daily_totals(text, text) from public;
grant execute on function public.family_shared_tag_daily_totals(text, text) to authenticated;
