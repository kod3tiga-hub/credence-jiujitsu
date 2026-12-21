import { supabase } from "@/integrations/supabase/client";
import { guardianLinkErrorMessage, toGuardianLinkStatus, type GuardianLinkStatus } from "@/lib/guardianLinkStatus";

/**
 * Guardian links in the admin panel. Decisions go through
 * `admin_decide_guardian_link` only - it checks the grant, requires a reason to reject, and
 * the database sends the parent's notice (`fn_notify_guardian_link_decided`).
 */

type Result = { success: true } | { success: false; error: string };

export interface GuardianLinkDecision {
  relationshipId: string;
  status: "verified" | "rejected";
  /** Required (5–300 characters) when rejecting; ignored when verifying. */
  reason?: string;
}

export async function decideGuardianLink({ relationshipId, status, reason }: GuardianLinkDecision): Promise<Result> {
  const { error } = await supabase.rpc("admin_decide_guardian_link", {
    p_relationship_id: relationshipId,
    p_status: status,
    p_reason: status === "rejected" ? reason?.trim() ?? "" : null,
  });
  if (error) return { success: false, error: guardianLinkErrorMessage(error.message) };
  return { success: true };
}

/**
 * How many upcoming bookings a Reject would cancel - `guardian_link_reject_impact`, the
 * same set `admin_decide_guardian_link` cancels; 0 when another verified guardian keeps the
 * child bookable.
 */
export async function fetchGuardianLinkRejectImpact(relationshipId: string): Promise<number> {
  const { data, error } = await supabase.rpc("guardian_link_reject_impact", { p_relationship_id: relationshipId });
  if (error) throw new Error(guardianLinkErrorMessage(error.message));
  return typeof data === "number" ? data : 0;
}

/** One guardian link as the row shows it, whichever side of it the page is about. */
export interface GuardianLinkView {
  relationshipId: string;
  status: GuardianLinkStatus;
  childMemberId: string | null;
  childName: string;
  childDateOfBirth: string | null;
  childBeltRank: string | null;
  childBeltStripes: number | null;
  childPhotoUrl: string | null;
  /** What Member Detail opens for the guardian: their account id (an adult page is keyed by it). */
  guardianDetailId: string | null;
  guardianName: string;
  relationshipType: string | null;
  addedBy: "guardian" | "staff";
  requestedAt: string | null;
  decidedAt: string | null;
  rejectionReason: string | null;
  /** The guardian's own membership, in `MembershipLifecycleStatus` words. */
  guardianMembershipStatus: string | null;
}

/** The member a Member Detail page is about, as `get_member_family` does not repeat it. */
export interface FamilySubject {
  memberId: string | null;
  accountId: string | null;
  name: string;
  dateOfBirth: string | null;
  beltRank?: string | null;
  beltStripes?: number | null;
  photoUrl?: string | null;
}

type FamilyEntry = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" ? v : null);

function common(entry: FamilyEntry) {
  return {
    relationshipId: String(entry.relationship_id ?? ""),
    status: toGuardianLinkStatus(str(entry.verification_status)),
    relationshipType: str(entry.relationship_type),
    addedBy: entry.added_by === "guardian" ? ("guardian" as const) : ("staff" as const),
    requestedAt: str(entry.created_at),
    decidedAt: str(entry.decided_at),
    rejectionReason: str(entry.rejection_reason),
    guardianMembershipStatus: str(entry.guardian_membership_status),
  };
}

/**
 * On a child's page: one card per guardian (`get_member_family().guardians`). The child is the
 * page's member; the entry carries the child's birth date as `child_date_of_birth`.
 */
export function linksFromGuardians(guardians: readonly FamilyEntry[], child: FamilySubject): GuardianLinkView[] {
  return guardians
    .filter((g) => str(g.relationship_id))
    .map((g) => ({
      ...common(g),
      childMemberId: child.memberId,
      childName: child.name,
      childDateOfBirth: str(g.child_date_of_birth) ?? child.dateOfBirth,
      childBeltRank: child.beltRank ?? null,
      childBeltStripes: child.beltStripes ?? null,
      childPhotoUrl: child.photoUrl ?? null,
      guardianDetailId: str(g.account_id) ?? str(g.member_id),
      guardianName: str(g.full_name) ?? "Guardian",
    }));
}

/** On a guardian's page: one card per child (`get_member_family().children`). */
export function linksFromChildren(children: readonly FamilyEntry[], guardian: FamilySubject): GuardianLinkView[] {
  return children
    .filter((c) => str(c.relationship_id))
    .map((c) => ({
      ...common(c),
      childMemberId: str(c.member_id),
      childName: str(c.full_name) ?? "Child",
      childDateOfBirth: str(c.date_of_birth),
      childBeltRank: str(c.belt_rank),
      childBeltStripes: num(c.belt_stripes),
      childPhotoUrl: str(c.profile_photo_url),
      guardianDetailId: guardian.accountId ?? guardian.memberId,
      guardianName: guardian.name,
    }));
}
