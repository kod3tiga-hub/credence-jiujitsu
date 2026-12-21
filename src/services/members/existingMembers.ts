import { supabase } from "@/integrations/supabase/client";
import type { ExistingMembers } from "@/lib/memberImportSheet";
import { fetchAllPages } from "@/lib/supabasePaging";

/**
 * Everyone already in the system, for the studio-sheet checker: so a row imported before shows
 * "Already imported - skipped" instead of passing as new, and an email or phone that belongs to
 * someone else is marked before Import. The server repeats these checks (bulk-import-members); this
 * only shows them earlier. Read-only - admins read users, members and guardian_relationships under
 * their own RLS.
 */
export async function fetchExistingMembers(): Promise<ExistingMembers> {
  const [accounts, kids, links] = await Promise.all([
    fetchAllPages<{ id: string; email: string | null; full_name: string | null; date_of_birth: string | null; phone: string | null; joined_at: string | null }>(
      (from, to) => supabase.from("users").select("id, email, full_name, date_of_birth, phone, joined_at").order("id").range(from, to)),
    fetchAllPages<{ id: string; full_name: string | null; date_of_birth: string | null; joined_at: string | null }>(
      (from, to) => supabase.from("members").select("id, full_name, date_of_birth, joined_at").eq("member_type", "child").order("id").range(from, to)),
    fetchAllPages<{ member_id: string; guardian_account_id: string }>(
      (from, to) => supabase.from("guardian_relationships").select("member_id, guardian_account_id").order("id").range(from, to)),
  ]);
  const guardians = new Map<string, string[]>();
  for (const l of links) guardians.set(l.member_id, [...(guardians.get(l.member_id) ?? []), l.guardian_account_id]);
  return {
    accounts,
    kids: kids.map((k) => ({ full_name: k.full_name, date_of_birth: k.date_of_birth, joined_at: k.joined_at, guardian_ids: guardians.get(k.id) ?? [] })),
  };
}
