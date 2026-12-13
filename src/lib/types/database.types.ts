// Ročno napisani tipi za tabele Cekarja v Supabase (predpona `cekar_`).
// Ustrezajo supabase/migrations/0001_init.sql. Ob vsaki novi migraciji, ki
// doda stolpec/tabelo, jih je treba ročno posodobiti.

type Table<Row, Required extends keyof Row> = {
  Relationships: [];
  Row: Row;
  Insert: Partial<Row> & Pick<Row, Required>;
  Update: Partial<Row>;
};

export type CekarHousehold = {
  id: string;
  name: string;
  invite_code: string;
  created_at: string;
};

export type CekarMember = {
  user_id: string;
  household_id: string;
  display_name: string;
  joined_at: string;
};

export type CekarStore = {
  id: string;
  household_id: string;
  name: string;
  position: number;
  default_items: string[]; // dodajo se sami, ko trgovino dodaš na seznam
  single_item: boolean; // trgovina z enim izdelkom: na seznamu ena vrstica
  unit_price: number | null; // cena za kos (single_item) → spent ob odkljukanju
  spent_means_bought: boolean; // vnesen znesek = kupljeno, neodkljukani ne gredo naprej (0019)
  created_at: string;
};

export type CekarProduct = {
  id: string;
  household_id: string;
  store_id: string;
  name: string;
  category_id: string | null; // kategorija izdelka (cekar_categories)
  use_count: number;
  last_used_at: string;
  created_at: string;
};

export type CekarCategory = {
  id: string;
  household_id: string;
  name: string;
  position: number;
  keywords: string[]; // začetki besed brez šumnikov za samodejno ugibanje
  created_at: string;
};

export type CekarList = {
  id: string;
  household_id: string;
  name: string;
  created_by: string | null;
  archived_at: string | null;
  is_template: boolean; // stalni seznam (en na gospodinjstvo)
  week_start: string | null; // tedenski seznam: ponedeljek tedna ("2026-12-07"), 0016
  created_at: string;
};

export type CekarListStore = {
  id: string;
  list_id: string;
  store_id: string;
  position: number;
  spent: number | null; // zapravljeno v tej trgovini (EUR)
  spent_at: string | null; // prvi vnos zneska (trigger)
  done_at: string | null; // obisk opravljen (račun ali ročno), 0015
  created_at: string;
};

export type CekarItem = {
  id: string;
  list_id: string;
  store_id: string;
  list_store_id: string | null; // obisk trgovine (cekar_list_stores.id), 0015

  product_id: string | null;
  name: string;
  note: string | null;
  checked: boolean;
  checked_at: string | null;
  position: number;
  quantity: number;
  created_at: string;
};

export type CekarReceipt = {
  id: string;
  household_id: string;
  list_id: string;
  store_id: string;
  list_store_id: string | null; // obisk trgovine, 0015
  path: string; // v bucketu cekar-racuni: <household_id>/<list_id>/<uuid>.jpg
  created_by: string | null;
  created_at: string;
};

// Zgodovina sprememb (0020): zapisujejo jo prožilci na tabelah cekar_*.
export type CekarChange = {
  id: number;
  household_id: string;
  user_id: string | null;
  at: string;
  tbl: string; // ime tabele, npr. "cekar_items"
  action: "insert" | "update" | "delete";
  row_id: string | null;
  list_id: string | null;
  old: Record<string, unknown> | null;
  new: Record<string, unknown> | null;
};

export type Database = {
  public: {
    Tables: {
      cekar_households: Table<CekarHousehold, "name">;
      cekar_members: Table<CekarMember, "user_id" | "household_id">;
      cekar_stores: Table<CekarStore, "household_id" | "name">;
      cekar_products: Table<CekarProduct, "household_id" | "store_id" | "name">;
      cekar_categories: Table<CekarCategory, "household_id" | "name">;
      cekar_receipts: Table<CekarReceipt, "household_id" | "list_id" | "store_id" | "path">;
      cekar_lists: Table<CekarList, "household_id" | "name">;
      cekar_list_stores: Table<CekarListStore, "list_id" | "store_id">;
      cekar_items: Table<CekarItem, "list_id" | "store_id" | "name">;
      cekar_changes: Table<CekarChange, "household_id" | "tbl" | "action">;
    };
    Views: Record<string, never>;
    Functions: {
      cekar_my_household: { Args: Record<string, never>; Returns: string };
      cekar_create_household: {
        Args: { p_name: string; p_display_name: string };
        Returns: string;
      };
      cekar_join_household: {
        Args: { p_code: string; p_display_name: string };
        Returns: string;
      };
      cekar_week_list: { Args: { p_week: string }; Returns: string | null };
      cekar_ensure_week_lists: { Args: Record<string, never>; Returns: number };
      cekar_add_item: {
        Args: {
          p_list_id: string;
          p_store_id: string;
          p_name: string;
          p_quantity?: number;
          p_category_id?: string | null;
          p_list_store_id?: string | null;
        };
        Returns: string;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

// Članstvo prijavljenega uporabnika skupaj z gospodinjstvom.
export type CekarMembership = {
  member: CekarMember;
  household: CekarHousehold;
};

// Kartica seznama na domači strani.
export type CekarListSummary = {
  id: string;
  name: string;
  isTemplate: boolean;
  weekStart: string | null; // tedenski seznam (ponedeljek)
  current: boolean; // aktualni nakup (seznam tega tedna, sicer najnovejši)
  storeNames: string[];
  storeIds: string[]; // za hitro dodajanje (trgovine na seznamu najprej), vsaka enkrat
  visits: { id: string; storeId: string; doneAt: string | null; createdAt: string }[]; // za ListPreview
  items: CekarItemBrief[]; // za hitro dodajanje (brez podvajanja predlogov)
  total: number;
  checked: number;
  spent?: number; // vsota zneskov; nastavi ga samo ListView (za glavo v ListPreview)
};

// Opravljen nakup v arhivu (/arhiv).
export type CekarArchivedList = {
  id: string;
  name: string;
  householdId: string; // za pot računa v bucketu
  archivedAt: string;
  stores: {
    visitId: string; // cekar_list_stores.id
    store: CekarStore;
    doneAt: string | null;
    repeat: boolean; // trgovina je na tem nakupu večkrat → prikaži dan
    spent: number | null;
    // neodkljukani izdelki te trgovine (niso bili kupljeni)
    openItems: { id: string; name: string; quantity: number }[];
    receipts: CekarReceipt[];
  }[];
  itemCount: number;
  spent: number; // vsota vnesenih zneskov trgovin (EUR)
};

// Kar hitro dodajanje potrebuje o izdelkih, ki so že na seznamu.
export type CekarItemBrief = Pick<
  CekarItem,
  "id" | "store_id" | "list_store_id" | "product_id" | "name" | "checked" | "quantity"
>;

// Obisk trgovine na seznamu (ista trgovina je lahko na seznamu večkrat).
export type CekarVisit = {
  id: string; // cekar_list_stores.id
  store: CekarStore;
  spent: number | null;
  doneAt: string | null;
  createdAt: string; // obisk dodan na seznam
};

// Vse, kar potrebuje pogled enega seznama.
export type CekarListDetail = {
  list: CekarList;
  stores: CekarStore[]; // trgovine na seznamu (vsaka enkrat), v vrstnem redu seznama
  visits: CekarVisit[]; // obiski v vrstnem redu seznama
  items: CekarItem[];
  allStores: CekarStore[]; // vse trgovine gospodinjstva (za "Dodaj trgovino")
  products: CekarProduct[]; // katalog za predloge (vse trgovine)
  categories: CekarCategory[]; // v vrstnem redu (= vrstni red skupin)
  receipts: CekarReceipt[]; // slike računov tega seznama (najnovejši zadnji)
};

// Statistika: zapravljeno po mesecih (mesec = "2026-11", čas Europe/Ljubljana).
// Zapravljeno v obdobju: mesec ("2026-11") ali teden (ponedeljek "2026-11-16").
export type CekarSpentPeriod = {
  key: string;
  total: number;
  stores: { store: CekarStore; total: number }[]; // padajoče po znesku
  lists: string[]; // imena nakupovalnih seznamov v obdobju (po času vnosa)
};
