import { supabase } from "@/integrations/supabase/client";
import type { MemberDayRow, MemberDayTarget } from "@/components/admin/ask/askMemberDay";

export const memberDayKey = (t: MemberDayTarget) => ["admin", "ask-member-day", t.memberId, t.date] as const;

/**
 * One member's day, read by the database in time order: a member account's by `p_user_id`,
 * a child member's by `p_member_id`. Admins only; throws when it cannot be read.
 */
export async function fetchMemberDay(t: MemberDayTarget): Promise<MemberDayRow[]> {
  const { data, error } = await supabase.rpc("admin_member_day_activity", {
    p_user_id: t.child ? null : t.memberId,
    p_member_id: t.child ? t.memberId : null,
    p_date: t.date,
  });
  if (error) throw error;
  return (data ?? []) as MemberDayRow[];
}
