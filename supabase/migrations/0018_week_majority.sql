-- Tedenski seznami: teden (pon–ned) pripada mesecu, v katerem ima večino dni
-- = mesecu svojega četrtka (kot ISO tedni). 30. 11.–6. 12. 2026 je tako
-- "December · 1. teden", 28. 12.–3. 1. "December · 5. teden".

create or replace function public.cekar_week_list_name(p_week date)
returns text language sql immutable set search_path = '' as $$
  select (array['Januar','Februar','Marec','April','Maj','Junij','Julij',
                'Avgust','September','Oktober','November','December'])
           [extract(month from p_week + 3)::int]
         || ' · ' || ((extract(day from p_week + 3)::int - 1) / 7 + 1) || '. teden ('
         || extract(day from p_week)::int || '.'
         || case when extract(month from p_week) = extract(month from p_week + 6)
                 then '' else ' ' || extract(month from p_week)::int || '.' end
         || '–' || extract(day from p_week + 6)::int || '. '
         || extract(month from p_week + 6)::int || '.)';
$$;

-- Ustvari samo tedne decembra 2026 in naprej (po četrtku).
create or replace function public.cekar_week_list(p_week date)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_household uuid := cekar_my_household();
  v_id uuid;
begin
  if v_household is null or p_week + 3 < date '2026-12-01' then
    return null;
  end if;
  insert into cekar_lists (household_id, name, created_by, week_start)
  values (v_household, cekar_week_list_name(p_week), auth.uid(), p_week)
  on conflict (household_id, week_start) where week_start is not null do nothing;
  select id into v_id from cekar_lists
  where household_id = v_household and week_start = p_week and archived_at is null;
  return v_id;
end $$;

-- Tedni tekočega in naslednjega meseca (po četrtku), od tega tedna naprej.
create or replace function public.cekar_ensure_week_lists()
returns integer language plpgsql security invoker set search_path = public as $$
declare
  v_today date := (now() at time zone 'Europe/Ljubljana')::date;
  v_monday date := v_today - ((extract(isodow from v_today)::int - 1));
  v_end date := (date_trunc('month', v_monday + 3) + interval '2 months')::date;
  v_household uuid := cekar_my_household();
  v_before integer;
  v_after integer;
  d date;
begin
  if v_household is null then return 0; end if;
  select count(*) into v_before from cekar_lists
  where household_id = v_household and week_start is not null;
  d := v_monday;
  while d + 3 < v_end loop
    perform cekar_week_list(d);
    d := d + 7;
  end loop;
  select count(*) into v_after from cekar_lists
  where household_id = v_household and week_start is not null;
  return v_after - v_before;
end $$;

-- obstoječi tedenski seznami s privzetim imenom dobijo novo ime
update public.cekar_lists
set name = public.cekar_week_list_name(week_start)
where week_start is not null and name ~ '^\S+ · \d+\. teden \(';
