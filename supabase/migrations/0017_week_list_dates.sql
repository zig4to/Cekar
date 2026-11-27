-- Ime tedenskega seznama z datumi tedna:
-- "December · 1. teden (7.–13. 12.)", čez mejo meseca "(28. 12.–3. 1.)".

create or replace function public.cekar_week_list_name(p_week date)
returns text language sql immutable set search_path = '' as $$
  select (array['Januar','Februar','Marec','April','Maj','Junij','Julij',
                'Avgust','September','Oktober','November','December'])
           [extract(month from p_week)::int]
         || ' · ' || ((extract(day from p_week)::int - 1) / 7 + 1) || '. teden ('
         || extract(day from p_week)::int || '.'
         || case when extract(month from p_week) = extract(month from p_week + 6)
                 then '' else ' ' || extract(month from p_week)::int || '.' end
         || '–' || extract(day from p_week + 6)::int || '. '
         || extract(month from p_week + 6)::int || '.)';
$$;

-- obstoječi tedenski seznami (samo tisti s privzetim imenom brez datumov)
update public.cekar_lists
set name = public.cekar_week_list_name(week_start)
where week_start is not null and name !~ '\(';
