// Obiski iste trgovine na seznamu so zloženi v eno skupino (na mestu prvega
// obiska te trgovine). Znotraj skupine: neopravljeni najprej (najnovejši dodan
// zgoraj), nato opravljeni po dnevu, najnovejši zgoraj. Trgovine z enim
// izdelkom (single) ostanejo vsaka svoja vrstica.
export function groupVisits<V extends { id: string; doneAt: string | null }>(
  visits: V[],
  storeIdOf: (v: V) => string,
  isSingle: (storeId: string) => boolean
): { storeId: string; visits: V[] }[] {
  const groups: { storeId: string; visits: V[] }[] = [];
  const byStore = new Map<string, { storeId: string; visits: V[] }>();
  for (const v of visits) {
    const storeId = storeIdOf(v);
    const existing = isSingle(storeId) ? undefined : byStore.get(storeId);
    if (existing) {
      existing.visits.push(v);
      continue;
    }
    const g = { storeId, visits: [v] };
    groups.push(g);
    if (!isSingle(storeId)) byStore.set(storeId, g);
  }
  for (const g of groups) {
    if (g.visits.length < 2) continue;
    const order = new Map(g.visits.map((v, i) => [v.id, i]));
    g.visits.sort((a, b) => {
      if (!a.doneAt !== !b.doneAt) return a.doneAt ? 1 : -1;
      if (a.doneAt && b.doneAt && a.doneAt !== b.doneAt) return b.doneAt.localeCompare(a.doneAt);
      return order.get(b.id)! - order.get(a.id)!;
    });
  }
  return groups;
}

// Domače mleko, Domača jajca (single_item) in Domače meso (spent_means_bought):
// izdelki nimajo kljukice (samo „nabavljeno“ ob ⋯) in se nikoli ne prenašajo naprej.
export function isUncheckedStore(store: { single_item: boolean; spent_means_bought?: boolean }) {
  return store.single_item || store.spent_means_bought === true;
}

// Ali neodkljukani izdelki obiska gredo naprej (zaključek nakupa, nov teden,
// arhiv). Ne gredo: trgovina s ceno za kos (izdelek šteje kot kupljen) in
// trgovina, pri kateri vnesen znesek pomeni kupljeno (spent_means_bought, 0019).
export function carriesOpenItems(
  store: { single_item: boolean; unit_price: number | string | null; spent_means_bought?: boolean },
  spent: number | string | null
) {
  if (store.single_item && store.unit_price !== null) return false;
  if (isUncheckedStore(store)) return false;
  if (store.spent_means_bought && spent !== null) return false;
  return true;
}
