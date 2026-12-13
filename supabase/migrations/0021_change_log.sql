-- Zgodovina sprememb (Nastavitve → Zgodovina sprememb): vsak vnos, sprememba in
-- brisanje v tabelah cekar_* se zapiše s prožilcem, skupaj z uporabnikom
-- (auth.uid()). Pišejo samo prožilci (security definer); člani berejo zapise
-- svojega gospodinjstva.

create table if not exists public.cekar_changes (
  id bigint generated always as identity primary key,
  household_id uuid not null references public.cekar_households(id) on delete cascade,
  user_id uuid,
  at timestamptz not null default now(),
  tbl text not null,
  action text not null check (action in ('insert', 'update', 'delete')),
  row_id text,
  list_id uuid,
  old jsonb,
  new jsonb
);

create index if not exists cekar_changes_household_at
  on public.cekar_changes (household_id, at desc);

alter table public.cekar_changes enable row level security;

drop policy if exists cekar_changes_select on public.cekar_changes;
create policy cekar_changes_select on public.cekar_changes
  for select using (household_id = public.cekar_my_household());

create or replace function public.cekar_log_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r jsonb;
  o jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  n jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  hh uuid;
  lid uuid;
begin
  r := coalesce(n, o);
  if tg_op = 'UPDATE' then
    -- šum: števec uporabe v katalogu (vsako dodajanje izdelka) in nespremenjene vrstice
    if (o - 'use_count' - 'last_used_at') = (n - 'use_count' - 'last_used_at') then
      return null;
    end if;
  end if;

  if tg_table_name = 'cekar_households' then
    hh := (r ->> 'id')::uuid;
  elsif r ? 'household_id' then
    hh := (r ->> 'household_id')::uuid;
  end if;
  if tg_table_name = 'cekar_lists' then
    lid := (r ->> 'id')::uuid;
  elsif r ? 'list_id' then
    lid := (r ->> 'list_id')::uuid;
  end if;
  if hh is null and lid is not null then
    select household_id into hh from cekar_lists where id = lid;
  end if;
  if hh is null then
    hh := cekar_my_household();
  end if;
  -- brisanje gospodinjstva ali vrstica brez gospodinjstva: ni kam zapisati
  if hh is null or not exists (select 1 from cekar_households where id = hh) then
    return null;
  end if;

  insert into cekar_changes (household_id, user_id, tbl, action, row_id, list_id, old, new)
  values (hh, auth.uid(), tg_table_name, lower(tg_op), r ->> coalesce(
            case when r ? 'id' then 'id' end, 'user_id'), lid, o, n);
  return null;
end;
$$;

revoke execute on function public.cekar_log_change() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'cekar_households', 'cekar_members', 'cekar_stores', 'cekar_products',
    'cekar_categories', 'cekar_lists', 'cekar_list_stores', 'cekar_items',
    'cekar_receipts'
  ] loop
    execute format('drop trigger if exists cekar_log_change on public.%I', t);
    execute format(
      'create trigger cekar_log_change after insert or update or delete on public.%I
         for each row execute function public.cekar_log_change()', t);
  end loop;
end;
$$;
