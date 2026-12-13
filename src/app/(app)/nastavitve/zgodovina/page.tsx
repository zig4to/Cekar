import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/auth";
import { getChangeHistory, getMembership } from "@/lib/data/cekar";
import ChangeHistory from "@/components/cekar/ChangeHistory";

// Nastavitve → Zgodovina sprememb (cekar_changes, 0020).
export default async function ChangeHistoryPage() {
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  const membership = user ? await getMembership(supabase, user.id) : null;
  if (!membership) return null;
  const history = await getChangeHistory(supabase, membership.household.id);
  return <ChangeHistory {...history} />;
}
