// Seznam id-jev v piškotku (ločeni s piko); strežnik ga prebere, zato stran
// ob osvežitvi takoj nariše pravo stanje.

export function parseCollapsed(value: string | undefined): string[] {
  return value ? value.split(".").filter(Boolean) : [];
}

// Kategorije so privzeto skrite; piškotek hrani trgovine, pri katerih jih je
// uporabnik vklopil (meni ⋯ v glavi trgovine). Velja za trgovino na vseh
// seznamih, zato en piškotek za vse; tudi tega bere strežnik.
export const SHOW_CATEGORIES_COOKIE = "cekar-s-kategorijami";

// Samo v brskalniku.
export function readShowCategories(): string[] {
  const name = `${SHOW_CATEGORIES_COOKIE}=`;
  const hit = document.cookie.split("; ").find((c) => c.startsWith(name));
  return parseCollapsed(hit?.slice(name.length));
}

export function setShowCategories(storeId: string, shown: boolean) {
  const ids = new Set(readShowCategories());
  if (shown) ids.add(storeId);
  else ids.delete(storeId);
  document.cookie = ids.size
    ? `${SHOW_CATEGORIES_COOKIE}=${[...ids].join(".")}; path=/; max-age=31536000; samesite=lax`
    : `${SHOW_CATEGORIES_COOKIE}=; path=/; max-age=0`;
}
