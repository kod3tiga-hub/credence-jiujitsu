/**
 * Guardian link vocabulary - the single source for every guardian-link chip, card line and
 * button in the admin panel.
 *
 * What is verified is the **guardian link** (one per child and guardian), never "the child" or
 * "the member". The database decides every change (`admin_decide_guardian_link`); these helpers
 * only mirror its rules so the screen
 * offers what the server will accept.
 *
 *   pending verify► verified
 *      │                  │ reject (reason)
 *      └reject (reason)─► rejected verify► verified
 *
 * Only an admin undoes a rejection - the parent cannot re-submit.
 */

import { z } from "zod";
import { getAgeFromDob } from "@/lib/agePolicy";
import type { StatusTone } from "@/lib/statusTone";

export const GUARDIAN_LINK_STATUSES = ["pending", "verified", "rejected"] as const;
export type GuardianLinkStatus = (typeof GUARDIAN_LINK_STATUSES)[number];

export interface GuardianLinkStatusMeta {
  status: GuardianLinkStatus;
  label: string;
  /** Colour = who acts next (`src/lib/statusTone.ts`), rendered by `StatusChip`. */
  tone: StatusTone;
}

const META: Record<GuardianLinkStatus, GuardianLinkStatusMeta> = {
  // The academy has to look at it.
  pending: { status: "pending", label: "Waiting for verification", tone: "warning" },
  verified: { status: "verified", label: "Verified", tone: "success" },
  rejected: { status: "rejected", label: "Rejected", tone: "error" },
};

export function toGuardianLinkStatus(status: string | null | undefined): GuardianLinkStatus {
  return (GUARDIAN_LINK_STATUSES as readonly string[]).includes(status ?? "") ? (status as GuardianLinkStatus) : "pending";
}

export function guardianLinkStatusMeta(status: string | null | undefined): GuardianLinkStatusMeta {
  return META[toGuardianLinkStatus(status)];
}

/** Verify is offered on a link waiting for verification and on a rejected one (undoing it). */
export const canVerifyGuardianLink = (status: string | null | undefined) => toGuardianLinkStatus(status) !== "verified";

/** Reject is offered on a link waiting for verification and on a verified one. */
export const canRejectGuardianLink = (status: string | null | undefined) => toGuardianLinkStatus(status) !== "rejected";

/**
 * Why Grant / Change membership and Book class are disabled for a child member with no Verified
 * guardian link - the database refuses both too
 * (`admin_booking_refusal`, `admin_grant_member_membership`).
 */
export const VERIFY_LINK_FIRST = "Verify the guardian link first.";

/**
 * Verify's confirmation. With a package request waiting for the child from this guardian
 * it becomes **Verify & create invoice**: the confirmation names both, and the Create
 * Invoice dialog opens once the link is verified - guardian first, always. One text for the
 * Family tab and the Package Requests row.
 */
export function verifyGuardianConfirm(
  guardianName: string,
  childName: string,
  request?: { planName: string | null } | null,
): { title: string; description: string; confirmLabel: string } {
  const verify = `Verify ${guardianName} as guardian of ${childName}? They can then book and pay for this child.`;
  if (!request) return { title: "VERIFY GUARDIAN", description: verify, confirmLabel: "Verify" };
  const asked = request.planName ? `the ${request.planName} package` : "a package";
  return {
    title: "VERIFY & CREATE INVOICE",
    description: `${verify}\n\n${guardianName} asked for ${asked} for ${childName}. The invoice opens next.`,
    confirmLabel: "Verify & create invoice",
  };
}

/** The child's age on a link row's grey line ("10 yrs"), or null without a birth date. */
export function guardianLinkAgeLabel(dob: string | null | undefined): string | null {
  const age = getAgeFromDob(dob);
  return age === null ? null : `${age} yrs`;
}

/** The Reject dialog's line when the database will cancel bookings. */
export function rejectImpactLine(count: number, childName: string): string {
  return `${count} upcoming booking${count === 1 ? "" : "s"} of ${childName} will be cancelled. The package stays, but cannot be used until a guardian is verified again.`;
}

/** Who created the link: the guardian in the portal, or staff in the admin panel / importer. */
export function guardianLinkAddedByLabel(addedBy: string | null | undefined): string {
  return addedBy === "guardian" ? "Guardian" : "Staff";
}

const RELATIONSHIP_LABEL: Record<string, string> = {
  parent: "Parent",
  mother: "Mother",
  father: "Father",
  grandparent: "Grandparent",
  legal_guardian: "Legal guardian",
  other: "Other",
};

/** The relationship the guardian stated ("legal_guardian" → "Legal guardian"). */
export function guardianRelationshipLabel(type: string | null | undefined): string {
  if (!type) return "Guardian";
  return RELATIONSHIP_LABEL[type] ?? type.charAt(0).toUpperCase() + type.slice(1).replace(/_/g, " ");
}

/** The rejection reason's length - the CHECK on `guardian_relationships.rejection_reason`. */
export const GUARDIAN_REJECT_REASON_MIN = 5;
export const GUARDIAN_REJECT_REASON_MAX = 300;

/** The Reject dialog's form: a required free-text reason, sent to the parent. */
export const rejectGuardianLinkSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(GUARDIAN_REJECT_REASON_MIN, `Give a reason of at least ${GUARDIAN_REJECT_REASON_MIN} characters.`)
    .max(GUARDIAN_REJECT_REASON_MAX, `Keep the reason under ${GUARDIAN_REJECT_REASON_MAX} characters.`),
});
export type RejectGuardianLinkValues = z.infer<typeof rejectGuardianLinkSchema>;

/**
 * The `RAISE` texts of `admin_decide_guardian_link`, mapped to what the admin reads. Keep the
 * keys equal to the function's texts.
 */
export const SERVER_GUARDIAN_LINK_MESSAGES: Record<string, string> = {
  "Not permitted: you need admin access, or a sub-admin grant covering this area, to change guardian verification":
    "You need access to Members to verify or reject a guardian.",
  "Give a reason of 5 to 300 characters to reject a guardian link": "Give a reason of 5 to 300 characters.",
  "Guardian link not found": "This guardian link no longer exists. Refresh the page.",
};

export function guardianLinkErrorMessage(message: string | null | undefined): string {
  const text = message ?? "";
  const hit = Object.keys(SERVER_GUARDIAN_LINK_MESSAGES).find((key) => text.includes(key));
  return hit ? SERVER_GUARDIAN_LINK_MESSAGES[hit] : "Could not save the decision. Try again.";
}
