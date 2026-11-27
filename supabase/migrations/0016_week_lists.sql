-- Tedenski seznami: za vsak mesec (od decembra 2026) so vnaprej ustvarjeni
-- seznami po tednih, "December · 1. teden" … Teden se začne v ponedeljek in
-- pripada mesecu, v katerem je ponedeljek. week_start = ta ponedeljek.

alter table public.cekar_lists add column if not exists week_start date;
create unique index if not exists cekar_lists_week_uniq
  on public.cekar_lists (household_id, week_start) where week_start is not null;

-- Ime tedenskega seznama ("December · 1. teden").
create or replace function public.cekar_week_list_name(p_week date)
returns text language sql immutable set search_path = '' as $$
  select (array['Januar','Februar','Marec','April','Maj','Junij','Julij',
                'Avgust','September','Oktober','November','December'])
           [extract(month from p_week)::int]
         || ' · ' || ((extract(day from p_week)::int - 1) / 7 + 1) || '. teden';
$$;

-- Tedenski seznam za teden p_week (ponedeljek) v gospodinjstvu prijavljenega:
-- ustvari ga, če ga še ni (samo od decembra 2026), in vrne id — null, če je
-- teden pred decembrom 2026 ali je seznam že arhiviran.
create or replace function public.cekar_week_list(p_week date)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_household uuid := cekar_my_household();
  v_id uuid;
begin
  if v_household is null or p_week < date '2026-11-30'
     or date_trunc('month', p_week) < date '2026-12-01' then
    return null;
  end if;
  insert into cekar_lists (household_id, name, created_by, week_start)
  values (v_household, cekar_week_list_name(p_week), auth.uid(), p_week)
  on conflict (household_id, week_start) where week_start is not null do nothing;
  select id into v_id from cekar_lists
  where household_id = v_household and week_start = p_week and archived_at is null;
  return v_id;
end $$;

-- Ob odprtju domače strani: tedenski seznami za tekoči in naslednji mesec
-- (tedni od tega naprej). Vrne število na novo ustvarjenih.
create or replace function public.cekar_ensure_week_lists()
returns integer language plpgsql security invoker set search_path = public as $$
declare
  v_today date := (now() at time zone 'Europe/Ljubljana')::date;
  v_monday date := v_today - ((extract(isodow from v_today)::int - 1));
  v_end date := (date_trunc('month', v_today) + interval '2 months')::date;
  v_household uuid := cekar_my_household();
  v_before integer;
  v_after integer;
  d date;
begin
  if v_household is null then return 0; end if;
  select count(*) into v_before from cekar_lists
  where household_id = v_household and week_start is not null;
  d := v_monday;
  while d < v_end loop
    perform cekar_week_list(d);
    d := d + 7;
  end loop;
  select count(*) into v_after from cekar_lists
  where household_id = v_household and week_start is not null;
  return v_after - v_before;
end $$;

revoke execute on function public.cekar_week_list(date) from public, anon;
grant execute on function public.cekar_week_list(date) to authenticated;
revoke execute on function public.cekar_ensure_week_lists() from public, anon;
grant execute on function public.cekar_ensure_week_lists() to authenticated;
