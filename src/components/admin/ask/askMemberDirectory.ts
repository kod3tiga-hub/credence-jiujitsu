import { supabase } from "@/integrations/supabase/client";
import { fetchCoachAccountIds, fetchNonMemberAccountIds, fetchStaffAccountIds } from "@/lib/staffAccounts";
import { fetchAllPages, fetchByIdChunks } from "@/lib/supabasePaging";
import { todayJakartaYmd } from "@/lib/format";
import { buildAskMemberDirectory, type AskMember, type AskMemberDirectoryRows } from "@/components/admin/ask/askMembers";

/** Ask's member directory: loaded when the box opens for a viewer who may open Members. */
export const askMemberDirectoryKey = (withPackages: boolean) => ["admin", "ask-member-directory", withPackages] as const;

/**
 * The people Ask may name (askMembers.ts): the rows Members List reads, without email or phone,
 * staff and coaches left out through `fetchNonMemberAccountIds()`. Each read pages past the API's
 * 1 000-row cap. `withPackages`: only an admin may read `user_memberships` (`is_admin_account()`); for
 * a moderator the packages are not read, and a choice says nothing about them rather than "No Membership".
 */
export async function fetchAskMemberDirectory(withPackages: boolean): Promise<AskMember[]> {
  const [users, nonMemberIds, children, memberships, guardianLinks] = await Promise.all([
    fetchAllPages((from, to) => supabase.from("users").select("id, full_name, date_of_birth").order("id").range(from, to)),
    fetchNonMemberAccountIds(),
    fetchAllPages((from, to) =>
      supabase.from("members").select("id, full_name, date_of_birth").eq("member_type", "child").order("id").range(from, to),
    ),
    withPackages
      ? fetchAllPages((from, to) =>
          supabase
            .from("user_memberships")
            .select("user_id, member_id, status, start_date, end_date, bookings_remaining, created_at, plan:membership_plans(name, plan_type)")
            .order("created_at", { ascending: false })
            .order("id")
            .range(from, to),
        )
      : null,
    fetchAllPages((from, to) =>
      supabase.from("guardian_relationships").select("member_id, guardian_account_id, verification_status").order("id").range(from, to),
    ),
  ]);
  return buildAskMemberDirectory(
    { users, nonMemberIds, children, memberships: memberships as AskMemberDirectoryRows["memberships"], guardianLinks },
    todayJakartaYmd(),
  );
}

/** Staff and coach accounts, for the not-in-Members-List Why check only (askWhyCheck.ts). */
export const askStaffAndCoachesKey = ["admin", "ask-staff-and-coaches"] as const;

/**
 * The accounts Members List leaves out as not members, by the page's own reads (`fetchStaffAccountIds()`,
 * `fetchCoachAccountIds()`): "kenapa budi tidak ada di members list" may be about one of them. Name and
 * age only, marked staff (staff wins over coach); never email or phone.
 */
export async function fetchAskStaffAndCoaches(): Promise<AskMember[]> {
  const [staff, coaches] = await Promise.all([fetchStaffAccountIds(), fetchCoachAccountIds()]);
  const users = await fetchByIdChunks([...staff, ...coaches], (chunk) =>
    supabase.from("users").select("id, full_name, date_of_birth").in("id", chunk).order("id"),
  );
  return users
    .filter((u) => u.full_name)
    .map((u) => ({
      id: u.id,
      name: u.full_name!,
      child: false,
      dateOfBirth: u.date_of_birth,
      guardian: null,
      nonMember: staff.has(u.id) ? ("staff" as const) : ("coach" as const),
    }));
}
