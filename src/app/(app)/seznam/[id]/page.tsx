import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  getListDetail,
  getNewListName,
  getShoppingListNames,
  getUpcomingWeekLists,
  transferTargetName,
} from "@/lib/data/cekar";
import { SHOW_CATEGORIES_COOKIE, parseCollapsed } from "@/lib/cekar/collapsed";
import ListView from "@/components/cekar/ListView";

// Članstvo preveri layout (nečlan vidi Onboarding), RLS pa seznam drugega
// gospodinjstva skrije — zato tu samo en krog poizvedb. Vklopljene kategorije
// pridejo iz piškotka, da se ob osvežitvi ne prikažejo in skrijejo.
export default async function ListPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [supabase, jar] = await Promise.all([createClient(), cookies()]);
  // imena seznamov rabi samo stalni seznam ("Zapiši na seznam"), poizvedba
  // pa je majhna in gre v istem krogu
  const [detail, shoppingLists, newListName, weekLists] = await Promise.all([
    getListDetail(supabase, id),
    getShoppingListNames(supabase),
    getNewListName(supabase),
    getUpcomingWeekLists(supabase),
  ]);
  if (!detail) notFound();
  const showCategories = parseCollapsed(jar.get(SHOW_CATEGORIES_COOKIE)?.value);
  return (
    <ListView
      detail={detail}
      showCategoryStoreIds={showCategories}
      shoppingLists={shoppingLists}
      newListName={newListName}
      transferName={transferTargetName(detail.list, weekLists)}
    />
  );
}
