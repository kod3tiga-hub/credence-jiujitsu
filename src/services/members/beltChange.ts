import { supabase } from "@/integrations/supabase/client";
import { beltChangeKind, beltDisplayLabel, type BeltChangeKind } from "@/lib/beltUtils";
import { failureResult } from "@/lib/failureMessage";
import { logMemberActivity } from "@/lib/memberActivityLog";

/** Activity Log action of a lower belt saved as a correction. */
export const MEMBER_BELT_CORRECTED = "member_belt_corrected";

/** Activity Log action of Verify belt at the belt they already hold. */
export const MEMBER_BELT_VERIFIED = "member_belt_verified";

export interface BeltChangeTarget {
  /** `users.id` for an account, `members.id` for a child member. */
  id: string;
  source: "user" | "member";
  fullName: string;
}

export interface BeltValue {
  belt_rank: string | null;
  belt_stripes: number | null;
}

export type BeltChangeResult =
  | { success: true; kind: Exclude<BeltChangeKind, "same"> | "verified" }
  | { success: false; error: string; cause: unknown };

/**
 * Saves one belt change from the Promote Belt dialog.
 *
 * A higher belt is a promotion: one `belt_promotions` row and one notification, however many
 * steps it jumps. A lower belt is a correction: the belt is set with no history row and no
 * notification, and the Activity Log records it. The date is Jakarta `YYYY-MM-DD`; the database
 * refuses a future one.
 *
 * `verify` (Verify belt): saving the belt they already hold only verifies it - no
 * history row, no notification, an Activity Log entry. Any other belt follows the rules above.
 * Every admin belt save marks the belt verified in the database.
 */
export async function saveBeltChange(args: {
  target: BeltChangeTarget;
  from: BeltValue;
  to: { belt_rank: string; belt_stripes: number };
  date: string;
  notes: string;
  actorId: string | null;
  /** Bulk promote logs its own action name. */
  bulk?: boolean;
  /** Verify belt: the same belt is allowed and only verifies. */
  verify?: boolean;
}): Promise<BeltChangeResult> {
  const { target, from, to, date, notes, actorId, bulk, verify } = args;
  const kind = beltChangeKind(from, to);
  if (kind === "same" && !verify) return failureResult(null, "That is the belt they already have.");

  const fromLabel = beltDisplayLabel(from.belt_rank, from.belt_stripes);
  const toLabel = beltDisplayLabel(to.belt_rank, to.belt_stripes);

  if (kind === "same") {
    const { error } = await supabase.rpc("admin_verify_belt", {
      p_user_id: target.source === "user" ? target.id : null,
      p_member_id: target.source === "member" ? target.id : null,
    });
    if (error) return failureResult(error, `Couldn't verify the belt of ${target.fullName || "this member"}.`);
    await logMemberActivity({
      userId: target.source === "user" ? target.id : null,
      action: MEMBER_BELT_VERIFIED,
      entityType: target.source === "user" ? "belt_promotion" : "members",
      entityId: target.id,
      before: { belt_rank: from.belt_rank || null, belt_stripes: from.belt_stripes ?? 0 },
      after: { belt_rank: to.belt_rank, belt_stripes: to.belt_stripes },
      message: `${target.fullName}'s belt was verified as ${toLabel}`,
      actorId,
    });
    return { success: true, kind: "verified" };
  }

  if (kind === "correction") {
    const { error } = await supabase.rpc("admin_correct_belt", {
      p_user_id: target.source === "user" ? target.id : null,
      p_member_id: target.source === "member" ? target.id : null,
      p_belt_rank: to.belt_rank,
      p_belt_stripes: to.belt_stripes,
    });
    if (error) return failureResult(error, `Couldn't correct the belt of ${target.fullName || "this member"}.`);
    await logMemberActivity({
      userId: target.source === "user" ? target.id : null,
      action: MEMBER_BELT_CORRECTED,
      entityType: target.source === "user" ? "belt_promotion" : "members",
      entityId: target.id,
      before: { belt_rank: from.belt_rank || null, belt_stripes: from.belt_stripes ?? 0 },
      after: { belt_rank: to.belt_rank, belt_stripes: to.belt_stripes },
      message: `${target.fullName}'s belt was corrected from ${fromLabel} to ${toLabel}`,
      actorId,
    });
    return { success: true, kind };
  }

  const { error } =
    target.source === "member"
      ? await supabase.rpc("admin_set_member_belt", {
          p_member_id: target.id,
          p_belt_rank: to.belt_rank,
          p_belt_stripes: to.belt_stripes,
          p_notes: notes,
          p_promotion_date: date,
        })
      : await supabase.rpc("admin_promote_account_belt", {
          p_user_id: target.id,
          p_from_belt: from.belt_rank || "no_belt",
          p_from_stripes: from.belt_stripes ?? 0,
          p_belt_rank: to.belt_rank,
          p_belt_stripes: to.belt_stripes,
          p_notes: notes,
          p_promotion_date: date,
        });
  if (error) return failureResult(error, `Couldn't promote ${target.fullName || "this member"}.`);

  // A child member's promotion is logged by its belt_promotions row only.
  if (target.source === "user") {
    await logMemberActivity({
      userId: target.id,
      action: bulk ? "member_promoted_bulk" : "member_promoted",
      entityType: "belt_promotion",
      entityId: target.id,
      before: { belt_rank: from.belt_rank || null },
      after: { belt_rank: to.belt_rank, belt_stripes: to.belt_stripes },
      message: `${target.fullName} has been promoted to ${toLabel}${bulk ? " (bulk)" : ""}`,
      actorId,
    });
  }
  return { success: true, kind };
}
