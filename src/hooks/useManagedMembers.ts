import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuthContext } from "@/contexts/AuthContext";

// The set of member profiles the current account may act for: its own self-member(s) plus any
// member it is a VERIFIED guardian of - the data behind the member switcher and book-for-member.
//
// Filtering is explicit (not relied on RLS) because an admin account would see
// ALL members under the members RLS policy - here we only ever want "mine".

export interface ManagedMember {
  id: string;
  full_name: string | null;
  member_type: string;
  profile_photo_url: string | null;
  belt_rank: string | null;
  belt_stripes: number | null;
  /** For the Waiting for verification chip. */
  declared_belt?: string | null;
  belt_verified_at?: string | null;
  date_of_birth: string | null;
  /** `male` / `female`, or null when none is recorded - a Girls- or Boys-only class reads it. */
  gender?: string | null;
  relation: "self" | "child";
}

const COLS = "id, full_name, member_type, profile_photo_url, belt_rank, belt_stripes, declared_belt, belt_verified_at, date_of_birth, gender";

export function useManagedMembers() {
  const { user } = useAuthContext();
  const uid = user?.id;

  return useQuery({
    queryKey: ["managed-members", uid],
    enabled: !!uid,
    queryFn: async (): Promise<ManagedMember[]> => {
      const [selfRes, relRes] = await Promise.all([
        supabase.from("members").select(COLS).eq("account_id", uid),
        supabase
          .from("guardian_relationships")
          .select("member_id")
          .eq("guardian_account_id", uid)
          .eq("verification_status", "verified"),
      ]);
      if (selfRes.error) throw selfRes.error;

      const selfMembers = (selfRes.data || []) as Omit<ManagedMember, "relation">[];
      const selfIds = new Set(selfMembers.map((m) => m.id));

      const childIds = ((relRes.data || []) as { member_id: string }[])
        .map((r) => r.member_id)
        .filter((id) => !selfIds.has(id));

      let children: Omit<ManagedMember, "relation">[] = [];
      if (childIds.length) {
        const chRes = await supabase.from("members").select(COLS).in("id", childIds);
        children = (chRes.data || []) as Omit<ManagedMember, "relation">[];
      }

      const byId = new Map<string, ManagedMember>();
      for (const m of selfMembers) byId.set(m.id, { ...m, relation: "self" });
      for (const m of children) if (!byId.has(m.id)) byId.set(m.id, { ...m, relation: "child" });

      // self first, then children alphabetically
      return Array.from(byId.values()).sort((a, b) => {
        if (a.relation !== b.relation) return a.relation === "self" ? -1 : 1;
        return (a.full_name || "").localeCompare(b.full_name || "");
      });
    },
  });
}
