"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/auth";
import { guessCategory } from "@/lib/cekar/categories";
import { RECEIPT_BUCKET } from "@/lib/cekar/receipt-bucket";
import { carriesOpenItems } from "@/lib/cekar/visits";
import { getNewListName, hasWeekList, thisMonday, transferWeek } from "@/lib/data/cekar";

export type CekarResult = { error?: string };

type Supa = Awaited<ReturnType<typeof createClient>>;

// Prijavljen uporabnik + njegovo gospodinjstvo. Vse mutacije gredo skozi to,
// RLS pa poskrbi, da se ne da pisati v tuje gospodinjstvo.
async function ctx(): Promise<
  | { supabase: Supa; userId: string; householdId: string; error?: undefined }
  | { error: string }
> {
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  if (!user) return { error: "Nisi prijavljen." };
  const { data } = await supabase
    .from("cekar_members")
    .select("household_id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!data) return { error: "Nisi član gospodinjstva." };
  return { supabase, userId: user.id, householdId: data.household_id };
}

function done(): CekarResult {
  revalidatePath("/", "layout");
  return {};
}

// Samodejna kategorija za nov izdelek v katalogu (cekar_add_item jo uporabi
// samo, če izdelek še nima kategorije — ročno izbrana ostane).
async function guessCategoryFor(supabase: Supa, name: string) {
  const { data } = await supabase.from("cekar_categories").select("id, keywords");
  return guessCategory(name, data ?? []);
}

// Supabase/Postgres napake iz `raise exception` nosijo slovensko sporočilo.
function fail(message: string | undefined, fallback: string): CekarResult {
  return { error: message || fallback };
}

// ===== Gospodinjstvo =====

export async function createHouseholdAction(
  name: string,
  displayName: string
): Promise<CekarResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("cekar_create_household", {
    p_name: name,
    p_display_name: displayName,
  });
  if (error) return fail(error.message, "Gospodinjstva ni bilo mogoče ustvariti.");
  return done();
}

export async function joinHouseholdAction(
  code: string,
  displayName: string
): Promise<CekarResult> {
  if (!code.trim()) return { error: "Vnesi kodo." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("cekar_join_household", {
    p_code: code,
    p_display_name: displayName,
  });
  if (error) return fail(error.message, "Pridružitev ni uspela.");
  return done();
}

export async function renameHouseholdAction(name: string): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase
    .from("cekar_households")
    .update({ name: name.trim() })
    .eq("id", c.householdId);
  if (error) return fail(undefined, "Preimenovanje ni uspelo.");
  return done();
}

export async function setDisplayNameAction(name: string): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase
    .from("cekar_members")
    .update({ display_name: name.trim() })
    .eq("user_id", c.userId);
  if (error) return fail(undefined, "Shranjevanje ni uspelo.");
  return done();
}

export async function leaveHouseholdAction(): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase
    .from("cekar_members")
    .delete()
    .eq("user_id", c.userId);
  if (error) return fail(undefined, "Izstop ni uspel.");
  revalidatePath("/", "layout");
  redirect("/");
}

// ===== Seznami =====

export async function createListAction(name: string): Promise<CekarResult> {
  const clean = name.trim();
  if (!clean) return { error: "Ime seznama ne sme biti prazno." };
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { data, error } = await c.supabase
    .from("cekar_lists")
    .insert({ household_id: c.householdId, name: clean, created_by: c.userId })
    .select("id")
    .single();
  if (error || !data) return fail(undefined, "Seznama ni bilo mogoče ustvariti.");
  revalidatePath("/", "layout");
  redirect(`/seznam/${data.id}`);
}

export async function renameListAction(
  listId: string,
  name: string
): Promise<CekarResult> {
  const clean = name.trim();
  if (!clean) return { error: "Ime seznama ne sme biti prazno." };
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase
    .from("cekar_lists")
    .update({ name: clean })
    .eq("id", listId);
  if (error) return fail(undefined, "Preimenovanje ni uspelo.");
  return done();
}

// "Nakupovanje zaključeno": seznam gre v arhiv (/arhiv) in izgine z domače strani.
// Stalni seznam se ne arhivira.
export async function archiveListAction(listId: string): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase
    .from("cekar_lists")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", listId)
    .eq("is_template", false);
  if (error) return fail(undefined, "Premik v arhiv ni uspel.");
  await finishVisits(c.supabase, listId);
  await fillUnitPriceSpent(c.supabase, listId);
  revalidatePath("/", "layout");
  redirect("/");
}

// Ob zaključku nakupa dobijo dan še obiski, ki ga nimajo (brez računa).
async function finishVisits(supabase: Supa, listId: string, at = new Date().toISOString()) {
  await supabase
    .from("cekar_list_stores")
    .update({ done_at: at })
    .eq("list_id", listId)
    .is("done_at", null);
}

// Ob zaključku nakupa: trgovine z eno ceno za kos (Mlekarica, Domača Jajca),
// ki še nimajo zneska, dobijo količina × cena — tudi če izdelek ni odkljukan.
// Ročno vpisanega zneska ne povozi.
async function fillUnitPriceSpent(supabase: Supa, listId: string) {
  const [{ data: links }, { data: items }] = await Promise.all([
    supabase
      .from("cekar_list_stores")
      .select("id, spent, cekar_stores(single_item, unit_price)")
      .eq("list_id", listId)
      .is("spent", null),
    supabase.from("cekar_items").select("list_store_id, quantity").eq("list_id", listId),
  ]);
  for (const link of links ?? []) {
    const store = link.cekar_stores as unknown as
      | { single_item: boolean; unit_price: number | string | null }
      | null;
    if (!store?.single_item || store.unit_price === null) continue;
    const qty = (items ?? [])
      .filter((i) => i.list_store_id === link.id)
      .reduce((a, b) => a + b.quantity, 0);
    if (qty === 0) continue;
    await supabase
      .from("cekar_list_stores")
      .update({ spent: Math.round(qty * Number(store.unit_price) * 100) / 100 })
      .eq("id", link.id);
  }
}

// Arhiv: neodkljukane (nekupljene) izdelke prenese na naslednji nakup skupaj s
// trgovinami (brez default_items) — z arhiviranega seznama jih odstrani, da
// jih ni mogoče prenesti dvakrat. visitId null = vsi obiski (v vrstnem redu
// seznama), razen obiskov, kjer izdelek šteje kot kupljen (carriesOpenItems:
// cena za kos ali vnesen znesek pri spent_means_bought).
// Naslednji nakup = tedenski seznam naslednjega tedna (transferWeek), sicer nov
// seznam. Preusmeri nanj.
export async function moveOpenItemsToNewListAction(
  listId: string,
  visitId: string | null
): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const res = await moveOpenItems(c, listId, visitId);
  if ("error" in res) return { error: res.error };
  if (!res.newListId) return { error: "Neodkljukanih izdelkov ni več." };
  revalidatePath("/", "layout");
  redirect(`/seznam/${res.newListId}`);
}

// Zaključi nakup: seznam v arhiv, nekupljeni izdelki (kot zgoraj, vse
// trgovine) gredo na nov seznam. Preusmeri na nov seznam ali domov.
export async function finishListAction(listId: string): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase
    .from("cekar_lists")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", listId)
    .eq("is_template", false);
  if (error) return fail(undefined, "Premik v arhiv ni uspel.");
  await finishVisits(c.supabase, listId);
  await fillUnitPriceSpent(c.supabase, listId);
  const res = await moveOpenItems(c, listId, null);
  revalidatePath("/", "layout");
  if ("error" in res) return { error: res.error };
  redirect(res.newListId ? `/seznam/${res.newListId}` : "/");
}

async function moveOpenItems(
  c: { supabase: Supa; userId: string; householdId: string },
  listId: string,
  visitId: string | null
): Promise<{ newListId: string | null } | { error: string }> {
  let itemsQuery = c.supabase
    .from("cekar_items")
    .select("id, store_id, list_store_id, name, quantity")
    .eq("list_id", listId)
    .eq("checked", false)
    .order("position")
    .order("created_at");
  if (visitId) itemsQuery = itemsQuery.eq("list_store_id", visitId);
  const [{ data: items }, { data: links }] = await Promise.all([
    itemsQuery,
    c.supabase
      .from("cekar_list_stores")
      .select("id, store_id, spent, cekar_stores(single_item, unit_price, spent_means_bought)")
      .eq("list_id", listId)
      .order("position")
      .order("created_at"),
  ]);
  const visitIds = (links ?? [])
    .filter((l) => {
      if (visitId) return l.id === visitId;
      const s = l.cekar_stores as unknown as
        | { single_item: boolean; unit_price: number | string | null; spent_means_bought: boolean }
        | null;
      return !s || carriesOpenItems(s, l.spent);
    })
    .map((l) => l.id);
  const open = (items ?? []).filter(
    (i) => i.list_store_id !== null && visitIds.includes(i.list_store_id)
  );
  if (!open.length) return { newListId: null };
  // vsaka trgovina enkrat, v vrstnem redu prvega obiska
  const storeIds = [
    ...new Set((links ?? []).filter((l) => visitIds.includes(l.id)).map((l) => l.store_id)),
  ].filter((id) => open.some((i) => i.store_id === id));

  const targetId = await transferTarget(c, listId);
  if ("error" in targetId) return targetId;
  const list = { id: targetId.id };

  // ciljni seznam (npr. tedenski) ima lahko trgovine in izdelke že: izdelek gre
  // v zadnji neopravljen obisk trgovine (ali nov), že neodkljukanega ne podvoji
  const [{ data: targetLinks }, { data: targetOpen }] = await Promise.all([
    c.supabase
      .from("cekar_list_stores")
      .select("id, store_id, done_at")
      .eq("list_id", list.id)
      .order("position")
      .order("created_at"),
    c.supabase
      .from("cekar_items")
      .select("store_id, name")
      .eq("list_id", list.id)
      .eq("checked", false),
  ]);
  const openVisit = new Map<string, string>();
  for (const l of targetLinks ?? []) if (!l.done_at) openVisit.set(l.store_id, l.id);
  const onList = new Set((targetOpen ?? []).map((i) => `${i.store_id}:${i.name.toLowerCase()}`));
  for (const storeId of storeIds) {
    if (openVisit.has(storeId)) continue;
    const res = await addVisit(c.supabase, list.id, storeId, undefined, false);
    if ("error" in res) return res;
    openVisit.set(storeId, res.visitId);
  }

  for (const item of open) {
    if (onList.has(`${item.store_id}:${item.name.toLowerCase()}`)) continue;
    // izdelek je v katalogu že z arhiviranega seznama — kategorija ostane
    const { error: addError } = await c.supabase.rpc("cekar_add_item", {
      p_list_id: list.id,
      p_store_id: item.store_id,
      p_name: item.name,
      p_quantity: item.quantity,
      p_list_store_id: openVisit.get(item.store_id),
    });
    if (addError) return { error: "Izdelka ni bilo mogoče prenesti." };
  }
  await c.supabase
    .from("cekar_items")
    .delete()
    .in(
      "id",
      open.map((i) => i.id)
    );
  return { newListId: list.id };
}

// Seznam, na katerega gredo neodkljukani izdelki: tedenski seznam tedna
// transferWeek (ustvari ga cekar_week_list), sicer nov ročni seznam.
async function transferTarget(
  c: { supabase: Supa; userId: string; householdId: string },
  listId: string
): Promise<{ id: string } | { error: string }> {
  const { data: source } = await c.supabase
    .from("cekar_lists")
    .select("week_start")
    .eq("id", listId)
    .maybeSingle();
  const week = transferWeek({ week_start: source?.week_start ?? null });
  if (hasWeekList(week)) {
    const { data: weekListId } = await c.supabase.rpc("cekar_week_list", { p_week: week });
    if (weekListId && weekListId !== listId) return { id: weekListId };
  }
  const { data: list, error } = await c.supabase
    .from("cekar_lists")
    .insert({ household_id: c.householdId, name: await getNewListName(), created_by: c.userId })
    .select("id")
    .single();
  if (error || !list) return { error: "Seznama ni bilo mogoče ustvariti." };
  return { id: list.id };
}

// Nov teden: tedenski seznami preteklih tednov se sami zaključijo (kot „Nakup
// opravljen“) — neodkljukani gredo na seznam tekočega tedna v isto trgovino
// (neopravljen obisk, brez dneva), seznam v arhiv. Prazen seznam (brez trgovin)
// se izbriše. Kliče ga domača stran med izrisom, zato brez revalidatePath.
export async function rollOverWeekLists(): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { data: stale } = await c.supabase
    .from("cekar_lists")
    .select("id, week_start, cekar_list_stores(id)")
    .lt("week_start", thisMonday())
    .is("archived_at", null)
    .order("week_start");
  for (const row of stale ?? []) {
    const l = {
      id: row.id,
      weekStart: row.week_start as string,
      empty: !(row.cekar_list_stores as unknown as unknown[] | null)?.length,
    };
    if (l.empty) {
      await c.supabase.from("cekar_lists").delete().eq("id", l.id).is("archived_at", null);
      continue;
    }
    // nedelja tega tedna (ali zdaj, če je prej) = dan obiskov brez dneva
    const sunday = new Date(`${l.weekStart}T12:00:00Z`);
    sunday.setUTCDate(sunday.getUTCDate() + 6);
    const at = new Date(Math.min(sunday.getTime(), Date.now())).toISOString();
    // samo ta klic arhivira (vzporedno odprtje domače strani ne prenese dvakrat)
    const { data: archived } = await c.supabase
      .from("cekar_lists")
      .update({ archived_at: at })
      .eq("id", l.id)
      .is("archived_at", null)
      .select("id");
    if (!archived?.length) continue;
    await finishVisits(c.supabase, l.id, at);
    await fillUnitPriceSpent(c.supabase, l.id);
    await moveOpenItems(c, l.id, null);
  }
  return {};
}

export async function unarchiveListAction(listId: string): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase
    .from("cekar_lists")
    .update({ archived_at: null })
    .eq("id", listId);
  if (error) return fail(undefined, "Vrnitev iz arhiva ni uspela.");
  return done();
}

export async function deleteListAction(listId: string): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  // stalni seznam se ne briše
  const { error } = await c.supabase
    .from("cekar_lists")
    .delete()
    .eq("id", listId)
    .eq("is_template", false);
  if (error) return fail(undefined, "Brisanje ni uspelo.");
  revalidatePath("/", "layout");
  redirect("/");
}

// Stalni seznam → nakupovalni seznam: izbrane izdelke (id-ji vrstic stalnega
// seznama) zapiše na obstoječi seznam ali na nov seznam (targetListId null).
// Izdelek, ki je na ciljnem seznamu v isti trgovini že neodkljukan, preskoči.
// Trgovine doda brez privzetih izdelkov (ti so lahko že na stalnem seznamu).
export async function copyTemplateAction(
  itemIds: string[],
  targetListId: string | null,
  newListName: string
): Promise<CekarResult> {
  if (!itemIds.length) return { error: "Izberi vsaj en izdelek." };
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };

  const { data: template } = await c.supabase
    .from("cekar_lists")
    .select("id")
    .eq("is_template", true)
    .maybeSingle();
  if (!template) return { error: "Stalnega seznama ni." };
  const { data: picked } = await c.supabase
    .from("cekar_items")
    .select("store_id, name, quantity, position, created_at")
    .eq("list_id", template.id)
    .in("id", itemIds)
    .order("position")
    .order("created_at");
  if (!picked?.length) return { error: "Izbrani izdelki niso več na stalnem seznamu." };

  let listId = targetListId;
  if (!listId) {
    const name = newListName.trim();
    if (!name) return { error: "Ime seznama ne sme biti prazno." };
    const { data, error } = await c.supabase
      .from("cekar_lists")
      .insert({ household_id: c.householdId, name, created_by: c.userId })
      .select("id")
      .single();
    if (error || !data) return fail(undefined, "Seznama ni bilo mogoče ustvariti.");
    listId = data.id;
  }

  const [{ data: linked }, { data: open }] = await Promise.all([
    c.supabase
      .from("cekar_list_stores")
      .select("id, store_id, done_at")
      .eq("list_id", listId)
      .order("position")
      .order("created_at"),
    c.supabase
      .from("cekar_items")
      .select("store_id, name")
      .eq("list_id", listId)
      .eq("checked", false),
  ]);
  // izdelki gredo v zadnji neopravljen obisk trgovine (ali v nov obisk)
  const openVisit = new Map<string, string>();
  for (const l of linked ?? []) if (!l.done_at) openVisit.set(l.store_id, l.id);
  const onList = new Set((open ?? []).map((i) => `${i.store_id}:${i.name.toLowerCase()}`));

  for (const item of picked) {
    if (onList.has(`${item.store_id}:${item.name.toLowerCase()}`)) continue;
    let visitId = openVisit.get(item.store_id);
    if (!visitId) {
      const res = await addVisit(c.supabase, listId, item.store_id, undefined, false);
      if ("error" in res) return { error: res.error };
      visitId = res.visitId;
      openVisit.set(item.store_id, visitId);
    }
    // izdelek je v katalogu že s stalnega seznama — kategorija ostane njegova
    await c.supabase.rpc("cekar_add_item", {
      p_list_id: listId,
      p_store_id: item.store_id,
      p_name: item.name,
      p_quantity: item.quantity,
      p_list_store_id: visitId,
    });
  }
  revalidatePath("/", "layout");
  redirect(`/seznam/${listId}`);
}

// Doda obisk trgovine na seznam in nanj privzete izdelke trgovine
// (default_items, npr. Mlekarica → Domače mleko). Če je trgovina na seznamu
// že, je to nov obisk takoj za njenim zadnjim.
export async function addStoreToListAction(
  listId: string,
  storeId: string
): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const res = await addVisit(c.supabase, listId, storeId);
  if ("error" in res) return { error: res.error };
  return done();
}

// skipItem: izdelek, ki ga addItemAction doda takoj zatem — da ne pride dvakrat.
// withDefaults false: brez default_items (prepis s stalnega seznama).
async function addVisit(
  supabase: Supa,
  listId: string,
  storeId: string,
  skipItem?: string,
  withDefaults = true
): Promise<{ visitId: string } | { error: string }> {
  const { data: links } = await supabase
    .from("cekar_list_stores")
    .select("id, store_id, position")
    .eq("list_id", listId)
    .order("position")
    .order("created_at");
  const all = links ?? [];
  const same = all.filter((l) => l.store_id === storeId);
  let position = Math.max(0, ...all.map((l) => l.position)) + 1;
  if (same.length) {
    // za zadnjim obiskom iste trgovine; trgovine za njim se pomaknejo
    position = same[same.length - 1].position + 1;
    for (const l of all.filter((l) => l.position >= position)) {
      await supabase
        .from("cekar_list_stores")
        .update({ position: l.position + 1 })
        .eq("id", l.id);
    }
  }
  const { data: visit, error } = await supabase
    .from("cekar_list_stores")
    .insert({ list_id: listId, store_id: storeId, position })
    .select("id")
    .single();
  if (error || !visit) return { error: "Trgovine ni bilo mogoče dodati." };

  const { data: store } = await supabase
    .from("cekar_stores")
    .select("default_items")
    .eq("id", storeId)
    .maybeSingle();
  const skip = skipItem?.trim().toLowerCase();
  for (const name of withDefaults ? (store?.default_items ?? []) : []) {
    if (name.trim().toLowerCase() === skip) continue;
    await supabase.rpc("cekar_add_item", {
      p_list_id: listId,
      p_store_id: storeId,
      p_name: name,
      p_category_id: await guessCategoryFor(supabase, name),
      p_list_store_id: visit.id,
    });
  }
  return { visitId: visit.id };
}

// Odstrani obisk trgovine s seznama; njegovi izdelki in računi gredo z njim
// (cascade po list_store_id; katalog ostane).
export async function removeStoreFromListAction(visitId: string): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase.from("cekar_list_stores").delete().eq("id", visitId);
  if (error) return fail(undefined, "Odstranitev ni uspela.");
  return done();
}

// Obisk opravljen (dobi današnji dan) ali vrnjen med odprte.
export async function setVisitDoneAction(
  visitId: string,
  isDone: boolean
): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase
    .from("cekar_list_stores")
    .update({ done_at: isDone ? new Date().toISOString() : null })
    .eq("id", visitId);
  if (error) return fail(undefined, "Shranjevanje ni uspelo.");
  return done();
}

// ===== Izdelki na seznamu =====

// visitId: obisk, v katerega gre izdelek. Brez njega (Hitro dodaj) gre v
// zadnji neopravljen obisk trgovine; če ga ni, se doda nov obisk.
export async function addItemAction(
  listId: string,
  storeId: string,
  name: string,
  quantity = 1,
  visitId?: string
): Promise<CekarResult> {
  if (!name.trim()) return { error: "Izdelek ne sme biti prazen." };
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const [links, categoryId] = await Promise.all([
    visitId
      ? []
      : c.supabase
          .from("cekar_list_stores")
          .select("id, done_at")
          .eq("list_id", listId)
          .eq("store_id", storeId)
          .order("position", { ascending: false })
          .then(({ data }) => data ?? []),
    guessCategoryFor(c.supabase, name),
  ]);
  let target = visitId ?? links.find((l) => !l.done_at)?.id;
  if (!target) {
    const res = await addVisit(c.supabase, listId, storeId, name);
    if ("error" in res) return { error: res.error };
    target = res.visitId;
  }
  const { error } = await c.supabase.rpc("cekar_add_item", {
    p_list_id: listId,
    p_store_id: storeId,
    p_name: name,
    p_quantity: quantity,
    p_category_id: categoryId,
    p_list_store_id: target,
  });
  if (error) return fail(undefined, "Izdelka ni bilo mogoče dodati.");
  return done();
}

export async function toggleItemAction(
  itemId: string,
  checked: boolean
): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { data: item, error } = await c.supabase
    .from("cekar_items")
    .update({ checked, checked_at: checked ? new Date().toISOString() : null })
    .eq("id", itemId)
    .select("list_store_id, store_id, quantity")
    .maybeSingle();
  if (error) return fail(undefined, "Shranjevanje ni uspelo.");
  if (item?.list_store_id) {
    const res = await syncUnitPriceSpent(c.supabase, item.list_store_id, item.store_id, checked ? item.quantity : null);
    if (res.error) return res;
  }
  return done();
}

// Trgovina z enim izdelkom: odkljukan izdelek = obisk opravljen (dobi današnji
// dan), odznačen = obisk spet odprt. Z nastavljeno ceno še zapravljeno =
// količina × cena (quantity null = ni kupljeno → znesek pobriši). Drugih obiskov ne tika.
async function syncUnitPriceSpent(
  supabase: Supa,
  visitId: string,
  storeId: string,
  quantity: number | null
): Promise<CekarResult> {
  const { data: store } = await supabase
    .from("cekar_stores")
    .select("single_item, unit_price")
    .eq("id", storeId)
    .maybeSingle();
  if (!store?.single_item) return {};
  if (quantity === null) {
    await supabase.from("cekar_list_stores").update({ done_at: null }).eq("id", visitId);
  } else {
    await supabase
      .from("cekar_list_stores")
      .update({ done_at: new Date().toISOString() })
      .eq("id", visitId)
      .is("done_at", null);
  }
  if (store.unit_price === null) return {};
  const spent =
    quantity === null ? null : Math.round(quantity * Number(store.unit_price) * 100) / 100;
  const { error } = await supabase
    .from("cekar_list_stores")
    .update({ spent })
    .eq("id", visitId);
  return error ? fail(undefined, "Zneska ni bilo mogoče shraniti.") : {};
}

// Cena za kos (Mlekarica, Domača Jajca). Obiski te trgovine na tem seznamu z
// že kupljenim izdelkom se takoj preračunajo; drugi (pretekli) seznami ostanejo.
// Vnos cene na obisku (visitId) = nakup opravljen: izdelek tega obiska se
// odkljuka, obisk dobi današnji dan (če ga še nima), znesek se izračuna spodaj.
export async function setStoreUnitPriceAction(
  listId: string,
  storeId: string,
  price: number | null,
  visitId?: string
): Promise<CekarResult> {
  if (price !== null && !(price >= 0 && price < 100_000_000)) {
    return { error: "Neveljavna cena." };
  }
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase
    .from("cekar_stores")
    .update({ unit_price: price === null ? null : Math.round(price * 100) / 100 })
    .eq("id", storeId);
  if (error) return fail(undefined, "Cene ni bilo mogoče shraniti.");
  if (price !== null && visitId) {
    const now = new Date().toISOString();
    await c.supabase
      .from("cekar_items")
      .update({ checked: true, checked_at: now })
      .eq("list_store_id", visitId)
      .eq("checked", false);
    await c.supabase
      .from("cekar_list_stores")
      .update({ done_at: now })
      .eq("id", visitId)
      .is("done_at", null);
  }
  const { data: bought } = await c.supabase
    .from("cekar_items")
    .select("list_store_id, quantity")
    .eq("list_id", listId)
    .eq("store_id", storeId)
    .eq("checked", true);
  const perVisit = new Map<string, number>();
  for (const b of bought ?? []) {
    if (!b.list_store_id) continue;
    perVisit.set(b.list_store_id, (perVisit.get(b.list_store_id) ?? 0) + b.quantity);
  }
  for (const [visitId, qty] of perVisit) {
    if (price === null) {
      // brez cene zneska ne računamo več — pobrišemo izračunanega
      await c.supabase.from("cekar_list_stores").update({ spent: null }).eq("id", visitId);
    } else {
      const res = await syncUnitPriceSpent(c.supabase, visitId, storeId, qty);
      if (res.error) return res;
    }
  }
  return done();
}

// categoryId: undefined = kategorije ne spreminjaj, null = brez kategorije.
// Kategorija je na izdelku v katalogu, zato velja tudi za naslednja dodajanja.
export async function updateItemAction(
  itemId: string,
  name: string,
  quantity: number,
  categoryId?: string | null
): Promise<CekarResult> {
  const clean = name.trim();
  if (!clean) return { error: "Izdelek ne sme biti prazen." };
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) {
    return { error: "Količina mora biti med 1 in 999." };
  }
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { data: item, error } = await c.supabase
    .from("cekar_items")
    .update({ name: clean, quantity })
    .eq("id", itemId)
    .select("product_id")
    .maybeSingle();
  if (error) return fail(undefined, "Shranjevanje ni uspelo.");
  if (categoryId !== undefined && item?.product_id) {
    const { error: catError } = await c.supabase
      .from("cekar_products")
      .update({ category_id: categoryId })
      .eq("id", item.product_id);
    if (catError) return fail(undefined, "Kategorije ni bilo mogoče shraniti.");
  }
  return done();
}

export async function deleteItemAction(itemId: string): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase.from("cekar_items").delete().eq("id", itemId);
  if (error) return fail(undefined, "Brisanje ni uspelo.");
  return done();
}

export async function clearCheckedAction(listId: string): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase
    .from("cekar_items")
    .delete()
    .eq("list_id", listId)
    .eq("checked", true);
  if (error) return fail(undefined, "Brisanje ni uspelo.");
  return done();
}

// ===== Trgovine gospodinjstva =====

export async function createStoreAction(
  name: string,
  addToListId?: string
): Promise<CekarResult> {
  const clean = name.trim();
  if (!clean) return { error: "Ime trgovine ne sme biti prazno." };
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { data: last } = await c.supabase
    .from("cekar_stores")
    .select("position")
    .eq("household_id", c.householdId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data, error } = await c.supabase
    .from("cekar_stores")
    .insert({
      household_id: c.householdId,
      name: clean,
      position: (last?.position ?? 0) + 1,
    })
    .select("id")
    .single();
  if (error || !data) {
    return fail(
      error?.code === "23505" ? "Trgovina s tem imenom že obstaja." : undefined,
      "Trgovine ni bilo mogoče dodati."
    );
  }
  if (addToListId) return addStoreToListAction(addToListId, data.id);
  return done();
}

export async function renameStoreAction(
  storeId: string,
  name: string
): Promise<CekarResult> {
  const clean = name.trim();
  if (!clean) return { error: "Ime trgovine ne sme biti prazno." };
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase
    .from("cekar_stores")
    .update({ name: clean })
    .eq("id", storeId);
  if (error) {
    return fail(
      error.code === "23505" ? "Trgovina s tem imenom že obstaja." : undefined,
      "Preimenovanje ni uspelo."
    );
  }
  return done();
}

export async function deleteStoreAction(storeId: string): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase.from("cekar_stores").delete().eq("id", storeId);
  if (error) return fail(undefined, "Brisanje ni uspelo.");
  return done();
}

export async function reorderStoresAction(
  orderedIds: string[]
): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const results = await Promise.all(
    orderedIds.map((id, i) =>
      c.supabase.from("cekar_stores").update({ position: i + 1 }).eq("id", id)
    )
  );
  if (results.some((r) => r.error)) return fail(undefined, "Shranjevanje ni uspelo.");
  return done();
}

// ===== Katalog izdelkov trgovine (vir predlogov) =====
// Urejanje kataloga ne spreminja vrstic na seznamih (te imajo svoje ime).

const PRODUCT_DUP = "Ta izdelek v tej trgovini že obstaja.";

export async function createProductAction(
  storeId: string,
  name: string
): Promise<CekarResult> {
  const clean = name.trim();
  if (!clean) return { error: "Izdelek ne sme biti prazen." };
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const categoryId = await guessCategoryFor(c.supabase, clean);
  const { error } = await c.supabase.from("cekar_products").insert({
    household_id: c.householdId,
    store_id: storeId,
    name: clean,
    category_id: categoryId,
    use_count: 0,
  });
  if (error) {
    return fail(error.code === "23505" ? PRODUCT_DUP : undefined, "Izdelka ni bilo mogoče dodati.");
  }
  return done();
}

export async function renameProductAction(
  productId: string,
  name: string
): Promise<CekarResult> {
  const clean = name.trim();
  if (!clean) return { error: "Izdelek ne sme biti prazen." };
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase
    .from("cekar_products")
    .update({ name: clean })
    .eq("id", productId);
  if (error) {
    return fail(error.code === "23505" ? PRODUCT_DUP : undefined, "Preimenovanje ni uspelo.");
  }
  return done();
}

export async function setProductCategoryAction(
  productId: string,
  categoryId: string | null
): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase
    .from("cekar_products")
    .update({ category_id: categoryId })
    .eq("id", productId);
  if (error) return fail(undefined, "Kategorije ni bilo mogoče shraniti.");
  return done();
}

// Vrstice na seznamih ostanejo (product_id → null), izgine le predlog.
export async function deleteProductAction(productId: string): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase.from("cekar_products").delete().eq("id", productId);
  if (error) return fail(undefined, "Brisanje ni uspelo.");
  return done();
}

// ===== Skupni seznam izdelkov (/izdelki) =====
// Izdelek "v več trgovinah" = ena vrstica cekar_products na trgovino z istim
// imenom. Tako ga predlogi ob dodajanju v vsako od teh trgovin najdejo sami.
// ids = vse vrstice izdelka (po ena na trgovino).

// chosenCategoryId: undefined = ugani iz imena, null = brez kategorije
export async function createCatalogProductAction(
  name: string,
  storeIds: string[],
  chosenCategoryId?: string | null
): Promise<CekarResult> {
  const clean = name.trim();
  if (!clean) return { error: "Izdelek ne sme biti prazen." };
  if (storeIds.length === 0) return { error: "Izberi vsaj eno trgovino." };
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const categoryId =
    chosenCategoryId !== undefined ? chosenCategoryId : await guessCategoryFor(c.supabase, clean);
  // unikatni indeks je na (store_id, lower(name)) — že obstoječe preskočimo
  const results = await Promise.all(
    storeIds.map((storeId) =>
      c.supabase.from("cekar_products").insert({
        household_id: c.householdId,
        store_id: storeId,
        name: clean,
        category_id: categoryId,
        use_count: 0,
      })
    )
  );
  if (results.some((r) => r.error && r.error.code !== "23505")) {
    return fail(undefined, "Izdelka ni bilo mogoče dodati.");
  }
  return done();
}

// Izdelek dobi še eno trgovino (z enako kategorijo kot drugje).
export async function addProductStoreAction(
  name: string,
  storeId: string,
  categoryId: string | null
): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase.from("cekar_products").insert({
    household_id: c.householdId,
    store_id: storeId,
    name: name.trim(),
    category_id: categoryId,
    use_count: 0,
  });
  if (error && error.code !== "23505") return fail(undefined, "Trgovine ni bilo mogoče dodati.");
  return done();
}

export async function renameCatalogProductAction(
  ids: string[],
  name: string
): Promise<CekarResult> {
  const clean = name.trim();
  if (!clean) return { error: "Izdelek ne sme biti prazen." };
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase
    .from("cekar_products")
    .update({ name: clean })
    .in("id", ids);
  if (error) {
    return fail(
      error.code === "23505" ? "Izdelek s tem imenom v eni od trgovin že obstaja." : undefined,
      "Preimenovanje ni uspelo."
    );
  }
  return done();
}

export async function setCatalogCategoryAction(
  ids: string[],
  categoryId: string | null
): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase
    .from("cekar_products")
    .update({ category_id: categoryId })
    .in("id", ids);
  if (error) return fail(undefined, "Kategorije ni bilo mogoče shraniti.");
  return done();
}

// Odstrani trgovino(e) pri izdelku ali cel izdelek (vse vrstice). Vrstice na
// seznamih ostanejo (product_id → null).
export async function deleteCatalogRowsAction(ids: string[]): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase.from("cekar_products").delete().in("id", ids);
  if (error) return fail(undefined, "Brisanje ni uspelo.");
  return done();
}

// ===== Kategorije izdelkov =====

export async function createCategoryAction(name: string): Promise<CekarResult> {
  const clean = name.trim();
  if (!clean) return { error: "Ime kategorije ne sme biti prazno." };
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { data: last } = await c.supabase
    .from("cekar_categories")
    .select("position")
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await c.supabase.from("cekar_categories").insert({
    household_id: c.householdId,
    name: clean,
    position: (last?.position ?? 0) + 1,
  });
  if (error) {
    return fail(
      error.code === "23505" ? "Kategorija s tem imenom že obstaja." : undefined,
      "Kategorije ni bilo mogoče dodati."
    );
  }
  return done();
}

export async function renameCategoryAction(
  categoryId: string,
  name: string
): Promise<CekarResult> {
  const clean = name.trim();
  if (!clean) return { error: "Ime kategorije ne sme biti prazno." };
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase
    .from("cekar_categories")
    .update({ name: clean })
    .eq("id", categoryId);
  if (error) {
    return fail(
      error.code === "23505" ? "Kategorija s tem imenom že obstaja." : undefined,
      "Preimenovanje ni uspelo."
    );
  }
  return done();
}

// Izdelki izbrisane kategorije ostanejo, le brez kategorije (on delete set null).
export async function deleteCategoryAction(categoryId: string): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase.from("cekar_categories").delete().eq("id", categoryId);
  if (error) return fail(undefined, "Brisanje ni uspelo.");
  return done();
}

export async function reorderCategoriesAction(
  orderedIds: string[]
): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const results = await Promise.all(
    orderedIds.map((id, i) =>
      c.supabase.from("cekar_categories").update({ position: i + 1 }).eq("id", id)
    )
  );
  if (results.some((r) => r.error)) return fail(undefined, "Shranjevanje ni uspelo.");
  return done();
}

// ===== Računi (slike) =====

// Slika je že naložena (iz brskalnika, src/lib/cekar/receipts.ts) — tu jo
// samo povežemo z obiskom trgovine. Račun = obisk opravljen: obisk brez dneva
// dobi današnjega.
export async function addReceiptAction(
  listId: string,
  storeId: string,
  visitId: string,
  path: string
): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase.from("cekar_receipts").insert({
    household_id: c.householdId,
    list_id: listId,
    store_id: storeId,
    list_store_id: visitId,
    path,
  });
  if (error) {
    await c.supabase.storage.from(RECEIPT_BUCKET).remove([path]);
    return fail(undefined, "Računa ni bilo mogoče shraniti.");
  }
  await c.supabase
    .from("cekar_list_stores")
    .update({ done_at: new Date().toISOString() })
    .eq("id", visitId)
    .is("done_at", null);
  return done();
}

export async function deleteReceiptAction(receiptId: string): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { data: receipt, error } = await c.supabase
    .from("cekar_receipts")
    .delete()
    .eq("id", receiptId)
    .select("path")
    .maybeSingle();
  if (error) return fail(undefined, "Brisanje ni uspelo.");
  if (receipt) await c.supabase.storage.from(RECEIPT_BUCKET).remove([receipt.path]);
  return done();
}

// ===== Zapravljeno =====

// Znesek za obisk trgovine; null pobriše vnos. Vnesen znesek = obisk opravljen
// (obisk brez dneva dobi današnjega, kot ob računu).
export async function setStoreSpentAction(
  visitId: string,
  amount: number | null
): Promise<CekarResult> {
  if (amount !== null && !(amount >= 0 && amount < 100_000_000)) {
    return { error: "Neveljaven znesek." };
  }
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { error } = await c.supabase
    .from("cekar_list_stores")
    .update({ spent: amount === null ? null : Math.round(amount * 100) / 100 })
    .eq("id", visitId);
  if (error) return fail(undefined, "Shranjevanje ni uspelo.");
  if (amount !== null) {
    const now = new Date().toISOString();
    await c.supabase
      .from("cekar_list_stores")
      .update({ done_at: now })
      .eq("id", visitId)
      .is("done_at", null);
    // Domače meso, Domača jajca (spent_means_bought): znesek = kupljeno →
    // neodkljukani izdelki obiska se odkljukajo.
    const { data: visit } = await c.supabase
      .from("cekar_list_stores")
      .select("store_id")
      .eq("id", visitId)
      .maybeSingle();
    const { data: store } = visit
      ? await c.supabase
          .from("cekar_stores")
          .select("spent_means_bought")
          .eq("id", visit.store_id)
          .maybeSingle()
      : { data: null };
    if (store?.spent_means_bought) {
      await c.supabase
        .from("cekar_items")
        .update({ checked: true, checked_at: now })
        .eq("list_store_id", visitId)
        .eq("checked", false);
    }
  }
  return done();
}

// Neodkljukane izdelke opravljenega obiska premakne v naslednji obisk iste
// trgovine na istem seznamu: v obstoječ neopravljen obisk ali v nov (takoj
// za zadnjim obiskom te trgovine, brez default_items).
export async function moveOpenItemsToNextVisitAction(visitId: string): Promise<CekarResult> {
  const c = await ctx();
  if (c.error !== undefined) return { error: c.error };
  const { data: visit } = await c.supabase
    .from("cekar_list_stores")
    .select("list_id, store_id")
    .eq("id", visitId)
    .maybeSingle();
  if (!visit) return { error: "Obiska ni več na seznamu." };
  const { data: others } = await c.supabase
    .from("cekar_list_stores")
    .select("id")
    .eq("list_id", visit.list_id)
    .eq("store_id", visit.store_id)
    .is("done_at", null)
    .neq("id", visitId)
    .order("position", { ascending: false })
    .limit(1);
  let target = others?.[0]?.id;
  if (!target) {
    const res = await addVisit(c.supabase, visit.list_id, visit.store_id, undefined, false);
    if ("error" in res) return { error: res.error };
    target = res.visitId;
  }
  const { error } = await c.supabase
    .from("cekar_items")
    .update({ list_store_id: target })
    .eq("list_store_id", visitId)
    .eq("checked", false);
  if (error) return fail(undefined, "Izdelkov ni bilo mogoče prenesti.");
  return done();
}
