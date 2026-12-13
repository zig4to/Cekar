-- Test: ročni prehod „December · 2. teden (7.–13. 12.)“ v „3. teden“ (14.–20. 12.),
-- enako kot samodejni rollOverWeekLists: seznam v arhiv, obiski brez dneva dobijo
-- dan, trgovine s ceno za kos dobijo znesek, neodkljukani izdelki (razen
-- carriesOpenItems = false) gredo v zadnji neopravljen obisk iste trgovine
-- na naslednjem tednu. Idempotentno: dela samo, dokler 2. teden ni arhiviran.
do $$
declare
  v_src record;
  v_target uuid;
  v_at timestamptz;
  v_visit record;
  v_tv uuid;
  v_item record;
  v_pos integer;
begin
  for v_src in
    select id, household_id from public.cekar_lists
    where week_start = date '2026-12-07' and archived_at is null and not is_template
  loop
    -- ciljni seznam (3. teden); ustvari ga, če še ne obstaja
    insert into public.cekar_lists (household_id, name, week_start)
    values (v_src.household_id, public.cekar_week_list_name(date '2026-12-14'), date '2026-12-14')
    on conflict (household_id, week_start) where week_start is not null do nothing;
    select id into v_target from public.cekar_lists
    where household_id = v_src.household_id and week_start = date '2026-12-14' and archived_at is null;
    if v_target is null then continue; end if;

    -- arhiv + dan obiskov (nedelja tega tedna ali zdaj, če je prej)
    v_at := least(timestamptz '2026-12-13 12:00:00+00', now());
    update public.cekar_lists set archived_at = v_at where id = v_src.id;
    update public.cekar_list_stores set done_at = v_at where list_id = v_src.id and done_at is null;

    -- trgovine s ceno za kos: znesek = količina × cena (ročnega ne povozi)
    update public.cekar_list_stores ls
    set spent = round(q.qty * s.unit_price, 2)
    from public.cekar_stores s,
         lateral (select coalesce(sum(i.quantity), 0) as qty
                  from public.cekar_items i where i.list_store_id = ls.id) q
    where ls.list_id = v_src.id and ls.spent is null and s.id = ls.store_id
      and s.single_item and s.unit_price is not null and q.qty > 0;

    -- neodkljukani izdelki obiskov, ki jih je treba prenesti
    for v_visit in
      select ls.id, ls.store_id
      from public.cekar_list_stores ls
      join public.cekar_stores s on s.id = ls.store_id
      where ls.list_id = v_src.id
        and not (s.single_item and s.unit_price is not null)
        and not (s.spent_means_bought and ls.spent is not null)
      order by ls.position, ls.created_at
    loop
      for v_item in
        select id, name from public.cekar_items
        where list_store_id = v_visit.id and not checked
        order by position, created_at
      loop
        -- že neodkljukan na cilju → samo odstrani z arhiva
        if exists (select 1 from public.cekar_items t
                   where t.list_id = v_target and t.store_id = v_visit.store_id
                     and not t.checked and lower(t.name) = lower(v_item.name)) then
          delete from public.cekar_items where id = v_item.id;
          continue;
        end if;

        select id into v_tv from public.cekar_list_stores
        where list_id = v_target and store_id = v_visit.store_id and done_at is null
        order by position desc, created_at desc limit 1;
        if v_tv is null then
          insert into public.cekar_list_stores (list_id, store_id, position)
          values (v_target, v_visit.store_id,
                  (select coalesce(max(position), 0) + 1 from public.cekar_list_stores where list_id = v_target))
          returning id into v_tv;
        end if;

        select coalesce(max(position), 0) + 1 into v_pos
        from public.cekar_items where list_id = v_target and store_id = v_visit.store_id;

        -- premik (ne kopija): izdelek preide na cilj
        update public.cekar_items
        set list_id = v_target, list_store_id = v_tv, position = v_pos
        where id = v_item.id;
      end loop;
    end loop;
  end loop;
end $$;
