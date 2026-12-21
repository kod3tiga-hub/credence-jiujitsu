import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

/**
 * Admin actions on a member, written to `activity_logs` in the shape the Activity
 * Log page reads: `details.message` plus `details.before` / `details.after`, with the
 * acting admin in `details.actor_admin_id`.
 *
 * `userId` is the member's `users.id`. A child member has no `users` row
 * (`activity_logs.user_id` references `users`), so a child's entry carries
 * `userId: null` and is identified by `entity_type: "members"` + `entity_id`;
 * the Activity Log page resolves the name from there.
 */
export interface MemberActivityEntry {
  userId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  message: string;
  actorId: string | null;
}

/** Writes one row; a failure is logged, never thrown - the admin action itself already succeeded. */
export async function logMemberActivity(entry: MemberActivityEntry): Promise<void> {
  const details = {
    message: entry.message,
    before: entry.before,
    after: entry.after,
    actor_admin_id: entry.actorId,
    happened_at: new Date().toISOString(),
  };
  const { error } = await supabase.from("activity_logs").insert({
    user_id: entry.userId,
    action: entry.action,
    entity_type: entry.entityType,
    entity_id: entry.entityId,
    details: details as Json,
  });

  if (error) {
    console.error("Failed to write activity log", error);
  }
}

/** Member Detail → Edit Profile → Save. */
export const MEMBER_PROFILE_UPDATED = "member_profile_updated";

export type ProfileValue = string | null;

const normalize = (value: ProfileValue | undefined): ProfileValue =>
  value === undefined || value === null || value === "" ? null : value;

/**
 * The fields whose value differs, as `before` / `after` objects holding only those
 * fields. Empty string and null are the same value. `null` when nothing changed.
 */
export function changedFields(
  before: Record<string, ProfileValue | undefined>,
  after: Record<string, ProfileValue | undefined>,
): { before: Record<string, ProfileValue>; after: Record<string, ProfileValue> } | null {
  const changedBefore: Record<string, ProfileValue> = {};
  const changedAfter: Record<string, ProfileValue> = {};
  for (const key of Object.keys(after)) {
    const from = normalize(before[key]);
    const to = normalize(after[key]);
    if (from !== to) {
      changedBefore[key] = from;
      changedAfter[key] = to;
    }
  }
  return Object.keys(changedAfter).length > 0 ? { before: changedBefore, after: changedAfter } : null;
}

/** The Classification select in Member Detail (users/members.is_legacy_override). */
export function classificationLabel(override: boolean | null | undefined): string {
  if (override === true) return "Legacy";
  if (override === false) return "New";
  return "Auto";
}
