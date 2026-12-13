import type { CekarChange } from "@/lib/types/database.types";
import { formatEur } from "@/lib/cekar/text";

// Zgodovina sprememb (0020): iz zapisa prožilca (tabela, akcija, stara in nova
// vrstica) naredi berljivo vrstico. Besedila so brez spola ("Dodano: Mleko"),
// kdo je spremembo naredil, je izpisano posebej.

export type HistoryNames = {
  stores: Map<string, string>;
  lists: Map<string, string>;
  categories: Map<string, string>;
};

export type HistoryLine = { title: string; detail?: string };

type Row = Record<string, unknown>;

// polja, ki se spremenijo sama ali nič ne povedo
const IGNORED = new Set(["id", "created_at", "use_count", "last_used_at", "spent_at", "checked_at"]);

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const q = (v: unknown) => `„${str(v)}“`;

function changedKeys(o: Row, n: Row) {
  return Object.keys(n).filter(
    (k) => !IGNORED.has(k) && JSON.stringify(o[k]) !== JSON.stringify(n[k])
  );
}

const FIELD: Record<string, string> = {
  name: "ime",
  quantity: "količina",
  checked: "odkljukano",
  note: "opomba",
  position: "vrstni red",
  list_id: "seznam",
  list_store_id: "obisk",
  store_id: "trgovina",
  category_id: "kategorija",
  spent: "znesek",
  done_at: "dan obiska",
  archived_at: "arhiv",
  default_items: "privzeti izdelki",
  single_item: "trgovina z enim izdelkom",
  unit_price: "cena za kos",
  spent_means_bought: "znesek = kupljeno",
  keywords: "ključne besede",
  display_name: "ime člana",
  invite_code: "koda za povabilo",
  week_start: "teden",
  is_template: "stalni seznam",
  path: "datoteka",
};

const eur = (v: unknown) => (v === null || v === undefined ? "—" : formatEur(Number(v)));

export function describeChange(c: CekarChange, names: HistoryNames): HistoryLine | null {
  const o = (c.old ?? {}) as Row;
  const n = (c.new ?? {}) as Row;
  const r = c.action === "delete" ? o : n;
  const store = names.stores.get(str(r.store_id)) ?? "";
  const list = names.lists.get(str(r.list_id)) ?? "";
  const where = [store, list].filter(Boolean).join(" · ") || undefined;

  if (c.action === "update") {
    const keys = changedKeys(o, n);
    if (keys.length === 0) return null;
    const line = describeUpdate(c.tbl, o, n, keys, names);
    if (line) return { ...line, detail: line.detail ?? where };
    return {
      title: `Spremenjeno: ${keys.map((k) => FIELD[k] ?? k).join(", ")}`,
      detail: [label(c.tbl), str(r.name) || str(r.display_name), where].filter(Boolean).join(" · "),
    };
  }

  const added = c.action === "insert";
  switch (c.tbl) {
    case "cekar_items": {
      const qty = Number(r.quantity ?? 1);
      return {
        title: `${added ? "Dodano" : "Odstranjeno"}: ${str(r.name)}${qty > 1 ? ` ${qty}×` : ""}`,
        detail: where,
      };
    }
    case "cekar_list_stores":
      return {
        title: `${added ? "Trgovina dodana na seznam" : "Trgovina odstranjena s seznama"}: ${store || "?"}`,
        detail: list || undefined,
      };
    case "cekar_lists":
      return { title: `${added ? "Nov seznam" : "Seznam izbrisan"}: ${str(r.name)}` };
    case "cekar_stores":
      return { title: `${added ? "Nova trgovina" : "Trgovina izbrisana"}: ${str(r.name)}` };
    case "cekar_products":
      return {
        title: `${added ? "Nov izdelek v katalogu" : "Izdelek izbrisan iz kataloga"}: ${str(r.name)}`,
        detail: store || undefined,
      };
    case "cekar_categories":
      return { title: `${added ? "Nova kategorija" : "Kategorija izbrisana"}: ${str(r.name)}` };
    case "cekar_receipts":
      return { title: added ? "Račun dodan" : "Račun izbrisan", detail: where };
    case "cekar_members":
      return { title: `${added ? "Nov član" : "Član je zapustil gospodinjstvo"}: ${str(r.display_name)}` };
    case "cekar_households":
      return { title: `${added ? "Gospodinjstvo ustvarjeno" : "Gospodinjstvo izbrisano"}: ${str(r.name)}` };
  }
  return { title: `${added ? "Dodano" : "Izbrisano"} (${c.tbl})` };
}

function describeUpdate(
  tbl: string,
  o: Row,
  n: Row,
  keys: string[],
  names: HistoryNames
): HistoryLine | null {
  const only = (...k: string[]) => keys.every((x) => k.includes(x));
  const storeName = names.stores.get(str(n.store_id)) ?? "";

  switch (tbl) {
    case "cekar_items": {
      if (only("checked"))
        return { title: `${n.checked ? "Odkljukano" : "Odkljukanje preklicano"}: ${str(n.name)}` };
      if (only("quantity"))
        return { title: `Količina ${str(n.name)}: ${str(o.quantity)} → ${str(n.quantity)}` };
      if (only("name")) return { title: `Preimenovano: ${q(o.name)} → ${q(n.name)}` };
      if (keys.includes("list_id"))
        return {
          title: `Premaknjeno na drug seznam: ${str(n.name)}`,
          detail: `${names.lists.get(str(o.list_id)) ?? "?"} → ${names.lists.get(str(n.list_id)) ?? "?"}`,
        };
      if (only("list_store_id", "position"))
        return { title: `Premaknjeno na drug obisk: ${str(n.name)}` };
      if (only("position")) return { title: `Vrstni red: ${str(n.name)}` };
      return null;
    }
    case "cekar_list_stores": {
      const parts: string[] = [];
      if (keys.includes("spent"))
        parts.push(n.spent === null ? "znesek pobrisan" : `znesek ${eur(n.spent)}`);
      if (keys.includes("done_at")) parts.push(n.done_at ? "obisk opravljen" : "obisk spet odprt");
      if (parts.length && only("spent", "done_at"))
        return { title: `${storeName || "Trgovina"}: ${parts.join(", ")}` };
      if (only("position")) return { title: `Vrstni red trgovin na seznamu: ${storeName}` };
      return null;
    }
    case "cekar_lists": {
      if (only("name")) return { title: `Seznam preimenovan: ${q(o.name)} → ${q(n.name)}` };
      if (only("archived_at"))
        return {
          title: n.archived_at ? `Nakupovanje zaključeno: ${str(n.name)}` : `Vrnjeno med sezname: ${str(n.name)}`,
        };
      return null;
    }
    case "cekar_stores": {
      if (only("name")) return { title: `Trgovina preimenovana: ${q(o.name)} → ${q(n.name)}` };
      if (only("unit_price"))
        return { title: `Cena za kos ${str(n.name)}: ${eur(o.unit_price)} → ${eur(n.unit_price)}` };
      if (only("position")) return { title: `Vrstni red trgovin: ${str(n.name)}` };
      return null;
    }
    case "cekar_products": {
      if (only("name"))
        return { title: `Izdelek v katalogu preimenovan: ${q(o.name)} → ${q(n.name)}`, detail: storeName };
      if (only("category_id"))
        return {
          title: `Kategorija ${str(n.name)}: ${names.categories.get(str(o.category_id)) ?? "brez"} → ${
            names.categories.get(str(n.category_id)) ?? "brez"
          }`,
          detail: storeName,
        };
      return null;
    }
    case "cekar_categories": {
      if (only("name")) return { title: `Kategorija preimenovana: ${q(o.name)} → ${q(n.name)}` };
      if (only("position")) return { title: `Vrstni red kategorij: ${str(n.name)}` };
      return null;
    }
    case "cekar_members":
      if (only("display_name"))
        return { title: `Ime člana: ${q(o.display_name)} → ${q(n.display_name)}` };
      return null;
    case "cekar_households":
      if (only("name")) return { title: `Gospodinjstvo preimenovano: ${q(o.name)} → ${q(n.name)}` };
      if (only("invite_code")) return { title: "Nova koda za povabilo" };
      return null;
  }
  return null;
}

function label(tbl: string) {
  return (
    {
      cekar_items: "izdelek",
      cekar_list_stores: "trgovina na seznamu",
      cekar_lists: "seznam",
      cekar_stores: "trgovina",
      cekar_products: "katalog",
      cekar_categories: "kategorija",
      cekar_receipts: "račun",
      cekar_members: "član",
      cekar_households: "gospodinjstvo",
    }[tbl] ?? tbl
  );
}
