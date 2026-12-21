import { supabase } from "@/integrations/supabase/client";
import { fetchAllPages } from "@/lib/supabasePaging";
import { toGuardianLinkStatus } from "@/lib/guardianLinkStatus";

/** Each guardian account's children: child member ids, by the guardian's account id. */
export type GuardianChildren = Record<string, string[]>;

/** The children an adult looks after: their **verified** guardian links only, as `can_manage_member()` reads them. */
export function guardianChildrenOf(links: { member_id: string; guardian_account_id: string; verification_status: string | null }[]): GuardianChildren {
  const byGuardian: GuardianChildren = {};
  for (const link of links) {
    if (toGuardianLinkStatus(link.verification_status) !== "verified") continue;
    const children = (byGuardian[link.guardian_account_id] ??= []);
    if (!children.includes(link.member_id)) children.push(link.member_id);
  }
  return byGuardian;
}

export async function fetchGuardianChildren(): Promise<GuardianChildren> {
  const links = await fetchAllPages((from, to) =>
    supabase.from("guardian_relationships").select("member_id, guardian_account_id, verification_status").order("id").range(from, to),
  );
  return guardianChildrenOf(links);
}

/**
 * Who each adult looks after: the Member filter asks whether to include them, and a card that
 * includes them reads its children from here each time, so a child linked later is counted too.
 */
export const guardianChildrenQuery = {
  queryKey: ["admin", "dashboard-guardian-children"] as const,
  queryFn: fetchGuardianChildren,
  staleTime: 5 * 60_000,
};
