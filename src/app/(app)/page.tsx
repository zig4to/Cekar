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
} from "@/lib/data/cekar";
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
  const lists = created > 0 ? await getListSummaries(supabase) : firstLists;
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
