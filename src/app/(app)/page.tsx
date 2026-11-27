import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/auth";
import {
  ensureWeekLists,
  getCategories,
  getListSummaries,
  getMembership,
  getNewListName,
  getProducts,
  getRecentArchived,
  getStores,
  thisMonday,
} from "@/lib/data/cekar";
import { rollOverWeekLists } from "@/actions/cekar";
import ListsHome from "@/components/cekar/ListsHome";

export default async function HomePage() {
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  if (!user) return null;

  // Tedenski seznami se ustvarijo vzporedno z branjem; samo če je nastal nov
  // (enkrat na teden/mesec), se seznami preberejo še enkrat.
  const [membership, firstLists, stores, products, categories, archived, newListName, created] =
    await Promise.all([
      getMembership(supabase, user.id),
      getListSummaries(supabase),
      getStores(supabase),
      getProducts(supabase),
      getCategories(supabase),
      getRecentArchived(supabase),
      getNewListName(supabase),
      ensureWeekLists(supabase),
    ]);
  if (!membership) return null; // layout pokaže Onboarding
  // nov teden: pretekli tedenski seznami se zaključijo, neodkljukani gredo naprej
  const monday = thisMonday();
  const stale = firstLists.filter((l) => l.weekStart && l.weekStart < monday);
  if (stale.length) await rollOverWeekLists();
  const lists =
    created > 0 || stale.length ? await getListSummaries(supabase) : firstLists;
  return (
    <ListsHome
      lists={lists}
      householdName={membership.household.name}
      stores={stores}
      products={products}
      categories={categories}
      archived={archived}
      newListName={newListName}
    />
  );
}
