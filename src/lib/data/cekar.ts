import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  CekarList,
  CekarListDetail,
  CekarListSummary,
  CekarArchivedList,
  CekarSpentPeriod,
  CekarMember,
  CekarMembership,
  Database,
} from "@/lib/types/database.types";

// Samo branje. RLS omeji vse poizvedbe na gospodinjstvo prijavljenega
// uporabnika (cekar_my_household()), zato poizvedbe po trgovinah, seznamih
// in izdelkih ne potrebujejo household_id in jih strani poženejo vzporedno
// z getMembership — en krog do baze namesto verige zaporednih.
type Supa = SupabaseClient<Database>;

export async function getMembership(
  supabase: Supa,
  userId: string
): Promise<CekarMembership | null> {
  const { data: member } = await supabase
    .from("cekar_members")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (!member) return null;

  const { data: household } = await supabase
    .from("cekar_households")
    .select("*")
    .eq("id", member.household_id)
    .maybeSingle();
  if (!household) return null;

  return { member, household };
}

export async function getMembers(
  supabase: Supa,
  householdId: string
): Promise<CekarMember[]> {
  const { data } = await supabase
    .from("cekar_members")
    .select("*")
    .eq("household_id", householdId)
    .order("joined_at");
  return data ?? [];
}

export async function getStores(supabase: Supa) {
  const { data } = await supabase
    .from("cekar_stores")
    .select("*")
    .order("position")
    .order("created_at");
  return data ?? [];
}

// Kategorije v vrstnem redu (= vrstni red skupin znotraj trgovine).
export async function getCategories(supabase: Supa) {
  const { data } = await supabase
    .from("cekar_categories")
    .select("*")
    .order("position")
    .order("created_at");
  return data ?? [];
}

// Katalog izdelkov gospodinjstva (vse trgovine), najpogostejši najprej.
export async function getProducts(supabase: Supa) {
  const { data } = await supabase
    .from("cekar_products")
    .select("*")
    .order("use_count", { ascending: false })
    .order("last_used_at", { ascending: false });
  return data ?? [];
}

// Ena trgovina in njen katalog izdelkov (stran za urejanje kataloga).
export async function getStore(supabase: Supa, storeId: string) {
  const { data } = await supabase
    .from("cekar_stores")
    .select("*")
    .eq("id", storeId)
    .maybeSingle();
  return data;
}

export async function getStoreProducts(supabase: Supa, storeId: string) {
  const { data } = await supabase
    .from("cekar_products")
    .select("*")
    .eq("store_id", storeId)
    .order("name");
  return data ?? [];
}

// Predlagano ime ročno ustvarjenega seznama: "Nakup 27. 11." (brez zaporedne
// številke; tedenske sezname ustvari baza sama — cekar_ensure_week_lists).
export function newListNameNow() {
  const [, m, d] = DAY_KEY.format(new Date()).split("-").map(Number);
  return `Nakup ${d}. ${m}.`;
}
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function getNewListName(_supabase?: Supa) {
  return newListNameNow();
}

// Tedenski seznami (0016, 0018): teden = od ponedeljka, pripada mesecu, v katerem
// ima večino dni (= mesecu četrtka).
const MONTH_NAMES = ["Januar", "Februar", "Marec", "April", "Maj", "Junij", "Julij",
  "Avgust", "September", "Oktober", "November", "December"];

// Ime tedenskega seznama z obdobjem tedna ("December · 1. teden (7.–13. 12.)",
// čez mejo meseca "(28. 12.–3. 1.)"), enako kot cekar_week_list_name.
export function weekListName(monday: string) {
  const [, m, d] = monday.split("-").map(Number);
  const [, mt, dt] = addDays(monday, 3).split("-").map(Number);
  const [, m2, d2] = addDays(monday, 6).split("-").map(Number);
  const from = m === m2 ? `${d}.` : `${d}. ${m}.`;
  return `${MONTH_NAMES[mt - 1]} · ${Math.floor((dt - 1) / 7) + 1}. teden (${from}–${d2}. ${m2}.)`;
}

// Ponedeljek tekočega tedna ("2026-11-23") po ljubljanskem času.
export const thisMonday = () => weekKey(new Date());

export const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// Teden, na katerega gredo neodkljukani izdelki ob zaključku nakupa: teden za
// tedenskim seznamom (ali tekoči, če je ta že mimo); pri ročnem seznamu tekoči.
export function transferWeek(list: Pick<CekarList, "week_start">) {
  const now = thisMonday();
  if (!list.week_start) return now;
  const next = addDays(list.week_start, 7);
  return next > now ? next : now;
}

// Tedenski seznami obstajajo od decembra 2026 (po četrtku; cekar_week_list).
export const hasWeekList = (monday: string) => addDays(monday, 3) >= "2026-12-01";

// Tedenski seznami od tega tedna naprej (za transferTargetName) — majhna
// poizvedba, ki gre vzporedno z ostalimi.
export async function getUpcomingWeekLists(supabase: Supa) {
  const { data } = await supabase
    .from("cekar_lists")
    .select("id, name, archived_at, week_start")
    .gte("week_start", thisMonday());
  return data ?? [];
}

// Ime seznama, na katerega gredo neodkljukani izdelki (besedilo potrditve);
// enako izbere transferTarget v actions.
export function transferTargetName(
  list: Pick<CekarList, "id" | "week_start">,
  weekLists: Awaited<ReturnType<typeof getUpcomingWeekLists>>
) {
  const week = transferWeek(list);
  if (hasWeekList(week)) {
    const target = weekLists.find((l) => l.week_start === week);
    if (!target) return weekListName(week);
    if (!target.archived_at && target.id !== list.id) return target.name;
  }
  return newListNameNow();
}

// Ob odprtju domače strani: tedenski seznami za tekoči in naslednji mesec.
// Vrne število na novo ustvarjenih.
export async function ensureWeekLists(supabase: Supa) {
  const { data } = await supabase.rpc("cekar_ensure_week_lists");
  return data ?? 0;
}

// Zadnji opravljeni nakupi za domačo stran (kompaktne kartice pod Aktualno).
export async function getRecentArchived(supabase: Supa, limit = 3) {
  const { data } = await supabase
    .from("cekar_lists")
    .select("id, name, created_at, week_start")
    .not("archived_at", "is", null)
    .order("archived_at", { ascending: false })
    .limit(limit);
  // Prikaz po tednu (tedenski seznami) oz. času ustvarjanja, najnovejši zgoraj.
  const key = (l: { created_at: string; week_start: string | null }) => l.week_start ?? l.created_at;
  return (data ?? [])
    .sort((a, b) => key(b).localeCompare(key(a)))
    .map(({ id, name }) => ({ id, name }));
}

export async function getListSummaries(supabase: Supa): Promise<CekarListSummary[]> {
  const [{ data: lists }, { data: listStores }, { data: items }, stores] =
    await Promise.all([
      supabase
        .from("cekar_lists")
        .select("*")
        .is("archived_at", null)
        .order("created_at", { ascending: false }),
      supabase
        .from("cekar_list_stores")
        .select("id, list_id, store_id, position, done_at, created_at")
        .order("position")
        .order("created_at"),
      // vrstni red kot v ListView — loading.tsx iz tega riše takojšnji pogled
      supabase
        .from("cekar_items")
        .select("id, list_id, store_id, list_store_id, product_id, name, checked, quantity")
        .order("position")
        .order("created_at"),
      getStores(supabase),
    ]);
  if (!lists?.length) return [];
  const storeName = new Map(stores.map((s) => [s.id, s.name]));

  // Aktualni nakup = seznam tega tedna, sicer najnovejši (ročni) seznam. Za
  // njim ročni seznami (najnovejši najprej), nato tedenski po tednih.
  const monday = thisMonday();
  const shopping = lists.filter((l) => !l.is_template);
  const current =
    shopping.find((l) => l.week_start === monday) ??
    shopping.find((l) => !l.week_start) ??
    shopping[0];
  const rank = (l: CekarList) =>
    l.id === current?.id ? "0" : l.week_start ? `2${l.week_start}` : `1${9e15 - Date.parse(l.created_at)}`;
  const ordered = [...lists].sort((a, b) => rank(a).localeCompare(rank(b)));

  return ordered.map((l) => {
    const own = (items ?? []).filter((i) => i.list_id === l.id);
    const visits = (listStores ?? []).filter(
      (ls) => ls.list_id === l.id && storeName.has(ls.store_id)
    );
    const storeIds = [...new Set(visits.map((ls) => ls.store_id))];
    return {
      id: l.id,
      name: l.name,
      isTemplate: l.is_template,
      weekStart: l.week_start,
      current: l.id === current?.id,
      storeNames: storeIds.map((id) => storeName.get(id) ?? ""),
      storeIds,
      visits: visits.map((v) => ({
        id: v.id,
        storeId: v.store_id,
        doneAt: v.done_at,
        createdAt: v.created_at,
      })),
      items: own.map(({ id, store_id, list_store_id, product_id, name, checked, quantity }) => ({
        id,
        store_id,
        list_store_id,
        product_id,
        name,
        checked,
        quantity,
      })),
      total: own.length,
      checked: own.filter((i) => i.checked).length,
    };
  });
}

export async function getListDetail(
  supabase: Supa,
  listId: string
): Promise<CekarListDetail | null> {
  const [
    { data: list },
    { data: listStores },
    { data: items },
    allStores,
    products,
    categories,
    { data: receipts },
  ] =
    await Promise.all([
      supabase.from("cekar_lists").select("*").eq("id", listId).maybeSingle(),
      supabase
        .from("cekar_list_stores")
        .select("*")
        .eq("list_id", listId)
        .order("position")
        .order("created_at"),
      supabase
        .from("cekar_items")
        .select("*")
        .eq("list_id", listId)
        .order("position")
        .order("created_at"),
      getStores(supabase),
      getProducts(supabase),
      getCategories(supabase),
      supabase
        .from("cekar_receipts")
        .select("*")
        .eq("list_id", listId)
        .order("created_at"),
    ]);
  if (!list) return null;

  const byId = new Map(allStores.map((s) => [s.id, s]));
  const visits = (listStores ?? []).flatMap((ls) => {
    const store = byId.get(ls.store_id);
    return store
      ? [
          {
            id: ls.id,
            store,
            spent: ls.spent === null ? null : Number(ls.spent),
            doneAt: ls.done_at,
            createdAt: ls.created_at,
          },
        ]
      : [];
  });
  const stores = [...new Map(visits.map((v) => [v.store.id, v.store])).values()];

  return {
    list,
    stores,
    visits,
    items: items ?? [],
    allStores,
    products,
    categories,
    receipts: receipts ?? [],
  };
}

// Arhiv nakupov: opravljeni (arhivirani) seznami, najnovejši najprej, s
// trgovinami, številom izdelkov in zapravljenim.
export async function getArchivedLists(supabase: Supa): Promise<CekarArchivedList[]> {
  const { data: lists } = await supabase
    .from("cekar_lists")
    .select("id, household_id, name, archived_at")
    .not("archived_at", "is", null)
    .order("archived_at", { ascending: false });
  if (!lists?.length) return [];
  const ids = lists.map((l) => l.id);
  const [{ data: listStores }, { data: items }, { data: receipts }, stores] = await Promise.all([
    supabase
      .from("cekar_list_stores")
      .select("id, list_id, store_id, spent, position, done_at")
      .in("list_id", ids)
      .order("position")
      .order("created_at"),
    supabase
      .from("cekar_items")
      .select("id, list_id, store_id, list_store_id, checked, name, quantity")
      .in("list_id", ids)
      .order("position")
      .order("created_at"),
    supabase.from("cekar_receipts").select("*").in("list_id", ids).order("created_at"),
    getStores(supabase),
  ]);
  const storeById = new Map(stores.map((s) => [s.id, s]));
  return lists.map((l) => {
    const own = (listStores ?? []).filter((ls) => ls.list_id === l.id);
    const listStoresFull = own.flatMap((ls) => {
      const store = storeById.get(ls.store_id);
      if (!store) return [];
      return [
        {
          visitId: ls.id,
          store,
          doneAt: ls.done_at,
          repeat: own.filter((o) => o.store_id === ls.store_id).length > 1,
          spent: ls.spent === null ? null : Number(ls.spent),
          openItems: (items ?? [])
            .filter((i) => i.list_store_id === ls.id && !i.checked)
            .map(({ id, name, quantity }) => ({ id, name, quantity })),
          receipts: (receipts ?? []).filter((r) => r.list_store_id === ls.id),
        },
      ];
    });
    return {
      id: l.id,
      householdId: l.household_id,
      name: l.name,
      archivedAt: l.archived_at!,
      stores: listStoresFull,
      itemCount: (items ?? []).filter((i) => i.list_id === l.id).length,
      spent: listStoresFull.reduce((sum, s) => sum + (s.spent ?? 0), 0),
    };
  });
}

// Nakupovalni seznami (brez stalnega) — cilji za "Zapiši na seznam".
export async function getShoppingListNames(supabase: Supa) {
  const { data } = await supabase
    .from("cekar_lists")
    .select("id, name")
    .eq("is_template", false)
    .is("archived_at", null)
    .order("created_at", { ascending: false });
  return data ?? [];
}

// Zgodovina sprememb (0021): zadnji zapisi gospodinjstva (RLS), razvrščeni po
// tednih (ponedeljek, ljubljanski čas), najnovejši najprej. Imena trgovin,
// seznamov in kategorij — tudi izbrisanih, iz samih zapisov.
export async function getChangeHistory(supabase: Supa, householdId: string, limit = 2000) {
  const [{ data: changes }, stores, { data: lists }, categories, members] = await Promise.all([
    supabase
      .from("cekar_changes")
      .select("*")
      .order("at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit),
    getStores(supabase),
    supabase.from("cekar_lists").select("id, name"),
    getCategories(supabase),
    getMembers(supabase, householdId),
  ]);
  const rows = changes ?? [];
  const names = {
    stores: new Map(stores.map((s) => [s.id, s.name])),
    lists: new Map((lists ?? []).map((l) => [l.id, l.name])),
    categories: new Map(categories.map((c) => [c.id, c.name])),
  };
  const people = new Map(members.map((m) => [m.user_id, m.display_name]));
  const map = {
    cekar_stores: names.stores,
    cekar_lists: names.lists,
    cekar_categories: names.categories,
  } as Record<string, Map<string, string>>;
  for (const c of rows) {
    const r = (c.new ?? c.old) as { id?: string; name?: string; user_id?: string; display_name?: string } | null;
    if (!r) continue;
    const m = map[c.tbl];
    if (m && r.id && r.name && !m.has(r.id)) m.set(r.id, r.name);
    if (c.tbl === "cekar_members" && r.user_id && r.display_name && !people.has(r.user_id))
      people.set(r.user_id, r.display_name);
  }

  const weeks: { week: string; changes: typeof rows }[] = [];
  for (const c of rows) {
    const week = weekKey(new Date(c.at));
    const last = weeks[weeks.length - 1];
    if (last?.week === week) last.changes.push(c);
    else weeks.push({ week, changes: [c] });
  }
  return { weeks, names, people, truncated: rows.length === limit };
}

// Ključ meseca ("2026-11") po ljubljanskem času.
export const monthKey = (d: Date) => DAY_KEY.format(d).slice(0, 7);

// Ključ tedna = ponedeljek tega tedna ("2026-11-16") po ljubljanskem času.
export function weekKey(d: Date) {
  const day = new Date(`${DAY_KEY.format(d)}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

const DAY_KEY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Ljubljana",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

// Zneski iz vseh seznamov (tudi arhiviranih), združeni po mesecu in po tednu
// vnosa (spent_at). Najnovejše obdobje prvo.
export async function getSpentByPeriod(
  supabase: Supa
): Promise<{ months: CekarSpentPeriod[]; weeks: CekarSpentPeriod[] }> {
  const [{ data: rows }, stores] = await Promise.all([
    supabase
      .from("cekar_list_stores")
      .select("list_id, store_id, spent, spent_at, cekar_lists(name)")
      .not("spent", "is", null)
      .order("spent_at"),
    getStores(supabase),
  ]);
  const byId = new Map(stores.map((s) => [s.id, s]));
  type Group = { perStore: Map<string, number>; lists: string[] };
  const months = new Map<string, Group>();
  const weeks = new Map<string, Group>();
  // Nakup (seznam) je označen samo v enem obdobju — v tistem, kamor pade največ
  // njegovega zneska (npr. znesek, popravljen teden pozneje, ga ne podvoji).
  const listShare = { months: new Map<string, Map<string, number>>(), weeks: new Map<string, Map<string, number>>() };
  const listName = new Map<string, string>();
  const add = (into: Map<string, Group>, key: string, storeId: string, v: number) => {
    const g = into.get(key) ?? { perStore: new Map<string, number>(), lists: [] };
    g.perStore.set(storeId, (g.perStore.get(storeId) ?? 0) + v);
    into.set(key, g);
  };
  const share = (into: Map<string, Map<string, number>>, listId: string, key: string, v: number) => {
    const perKey = into.get(listId) ?? new Map<string, number>();
    perKey.set(key, (perKey.get(key) ?? 0) + v);
    into.set(listId, perKey);
  };
  for (const r of rows ?? []) {
    if (!byId.has(r.store_id) || r.spent === null || !r.spent_at) continue;
    const at = new Date(r.spent_at);
    const v = Number(r.spent);
    const name = (r.cekar_lists as unknown as { name: string } | null)?.name;
    if (name) listName.set(r.list_id, name);
    add(months, monthKey(at), r.store_id, v);
    add(weeks, weekKey(at), r.store_id, v);
    share(listShare.months, r.list_id, monthKey(at), v);
    share(listShare.weeks, r.list_id, weekKey(at), v);
  }
  // vrstice so po spent_at, zato so seznami v obdobju v vrstnem redu nakupov
  for (const [groups, shares] of [
    [months, listShare.months],
    [weeks, listShare.weeks],
  ] as const) {
    for (const [listId, perKey] of shares) {
      const name = listName.get(listId);
      if (!name) continue;
      const main = [...perKey].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
      groups.get(main)?.lists.push(name);
    }
  }
  const toList = (groups: Map<string, Group>) =>
    [...groups]
      .map(([key, { perStore, lists }]) => {
        const list = [...perStore]
          .map(([id, total]) => ({ store: byId.get(id)!, total }))
          .sort((a, b) => b.total - a.total);
        return { key, total: list.reduce((a, s) => a + s.total, 0), stores: list, lists };
      })
      .sort((a, b) => b.key.localeCompare(a.key));
  return { months: toList(months), weeks: toList(weeks) };
}
