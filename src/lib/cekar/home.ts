// Razdelitev seznamov na domači strani (ListsHome in HomePreview enako).
// Vhod je v vrstnem redu getListSummaries: aktualni, ročni, tedenski po tednih.
// Od prihodnjih tedenskih seznamov je prikazan samo naslednji ("Prihodnja
// trgovina"); ročni seznami ostanejo vsi ("Ostali seznami").
export function splitHomeLists<L extends { weekStart: string | null }>(lists: L[]) {
  const [current, ...rest] = lists;
  const upcoming = rest.find(
    (l) => l.weekStart !== null && (!current?.weekStart || l.weekStart > current.weekStart)
  );
  const others = rest.filter((l) => l.weekStart === null);
  return { current, upcoming, others };
}

export const HOME_HEADING =
  "px-1 pt-1 text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400";
