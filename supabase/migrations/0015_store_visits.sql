-- Obiski trgovin: ista trgovina je lahko na seznamu večkrat (Hofer v torek in
-- v četrtek). Obisk = vrstica cekar_list_stores; izdelki in računi se vežejo
-- nanjo (list_store_id). store_id na izdelkih/računih ostane (katalog,
-- statistika). done_at = kdaj je bil obisk opravljen (račun ali ročno).
--
-- Združljivo s starejšo kodo: če list_store_id ob vstavljanju manjka, ga
-- trigger izbere sam (zadnji neopravljen obisk te trgovine na seznamu).

alter table public.cekar_list_stores
  drop constraint if exists cekar_list_stores_list_id_store_id_key;
alter table public.cekar_list_stores add column if not exists done_at timestamptz;
create index if not exists cekar_list_stores_list_idx on public.cekar_list_stores (list_id);

alter table public.cekar_items
  add column if not exists list_store_id uuid
  references public.cekar_list_stores (id) on delete cascade;
create index if not exists cekar_items_list_store_idx on public.cekar_items (list_store_id);

alter table public.cekar_receipts
  add column if not exists list_store_id uuid
  references public.cekar_list_stores (id) on delete cascade;
create index if not exists cekar_receipts_list_store_idx on public.cekar_receipts (list_store_id);

update public.cekar_items i set list_store_id = ls.id
from public.cekar_list_stores ls
where i.list_store_id is null and ls.list_id = i.list_id and ls.store_id = i.store_id;

update public.cekar_receipts r set list_store_id = ls.id
from public.cekar_list_stores ls
where r.list_store_id is null and ls.list_id = r.list_id and ls.store_id = r.store_id;

-- Manjkajoč obisk: zadnji neopravljen obisk trgovine na seznamu, sicer zadnji.
create or replace function public.cekar_fill_list_store_id()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.list_store_id is null then
    select ls.id into new.list_store_id
    from public.cekar_list_stores ls
    where ls.list_id = new.list_id and ls.store_id = new.store_id
    order by (ls.done_at is null) desc, ls.position desc, ls.created_at desc
    limit 1;
  end if;
  return new;
end $$;
revoke execute on function public.cekar_fill_list_store_id() from public, anon, authenticated;

drop trigger if exists cekar_items_fill_list_store on public.cekar_items;
create trigger cekar_items_fill_list_store
  before insert on public.cekar_items
  for each row execute function public.cekar_fill_list_store_id();

drop trigger if exists cekar_receipts_fill_list_store on public.cekar_receipts;
create trigger cekar_receipts_fill_list_store
  before insert on public.cekar_receipts
  for each row execute function public.cekar_fill_list_store_id();

-- cekar_add_item dobi p_list_store_id (null = trigger izbere obisk).
drop function if exists public.cekar_add_item(uuid, uuid, text, integer, uuid);

create or replace function public.cekar_add_item(
  p_list_id uuid,
  p_store_id uuid,
  p_name text,
  p_quantity integer default 1,
  p_category_id uuid default null,
  p_list_store_id uuid default null
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_name text := trim(p_name);
  v_household uuid := cekar_my_household();
  v_product uuid;
  v_item uuid;
  v_pos integer;
begin
  if v_name = '' then
    raise exception 'Izdelek ne sme biti prazen.';
  end if;
  if p_list_store_id is not null and not exists (
    select 1 from cekar_list_stores
    where id = p_list_store_id and list_id = p_list_id and store_id = p_store_id
  ) then
    raise exception 'Obiska trgovine ni na seznamu.';
  end if;

  insert into cekar_products (household_id, store_id, name, category_id)
  values (v_household, p_store_id, v_name, p_category_id)
  on conflict (store_id, lower(name)) do update
    set use_count = cekar_products.use_count + 1,
        last_used_at = now(),
        category_id = coalesce(cekar_products.category_id, excluded.category_id)
  returning id into v_product;

  select coalesce(max(position), 0) + 1 into v_pos
  from cekar_items where list_id = p_list_id and store_id = p_store_id;

  insert into cekar_items (list_id, store_id, list_store_id, product_id, name, position, quantity)
  values (p_list_id, p_store_id, p_list_store_id, v_product, v_name, v_pos,
          greatest(1, least(999, coalesce(p_quantity, 1))))
  returning id into v_item;

  return v_item;
end;
$$;

revoke execute on function public.cekar_add_item(uuid, uuid, text, integer, uuid, uuid) from public, anon;
grant execute on function public.cekar_add_item(uuid, uuid, text, integer, uuid, uuid) to authenticated;
