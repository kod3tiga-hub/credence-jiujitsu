import { supabase } from "@/integrations/supabase/client";

/**
 * Every staff account - admins and moderators (sub-admins) - resolved server-side
 * from all three staff markers (`user_roles`, `admin_users`, `admin_managed_accounts`).
 *
 * Use it where staff specifically matters (role labels, "by admin" markers). To keep a
 * list, picker, count, or recipient set to members only, use
 * `fetchNonMemberAccountIds()` - a coach account is not a member either.
 * Never derive staff from a client-side `user_roles` read: that table's RLS shows a
 * non-admin only their own row, so a moderator would see every admin as a member.
 *
 * Throws on failure - showing an admin as a member is worse than a failed load.
 */
export async function fetchStaffAccountIds(): Promise<Set<string>> {
  const { data, error } = await supabase.rpc("get_staff_account_ids");
  if (error) throw error;
  return new Set((data ?? []) as string[]);
}

/**
 * Every account that holds a coach profile (`coaches.user_id`), active or not, resolved
 * server-side - `coaches` RLS hides an inactive coach from a moderator.
 */
export async function fetchCoachAccountIds(): Promise<Set<string>> {
  const { data, error } = await supabase.rpc("get_coach_account_ids");
  if (error) throw error;
  return new Set((data ?? []) as string[]);
}

/**
 * Accounts that are not members: staff plus coach accounts. Exclude this set from every
 * member list, count, report, and member-notification recipient set. A coach still
 * appears where they actually train (the Bookings tables, the training-partner list, and
 * the Admin booking pickers), marked with `CoachChip`.
 */
export async function fetchNonMemberAccountIds(): Promise<Set<string>> {
  const [staff, coaches] = await Promise.all([fetchStaffAccountIds(), fetchCoachAccountIds()]);
  return new Set([...staff, ...coaches]);
}
