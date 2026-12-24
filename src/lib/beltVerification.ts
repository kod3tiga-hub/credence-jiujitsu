import { normalizeBelt } from "@/lib/beltUtils";
import type { StatusTone } from "@/lib/statusTone";

/**
 * A belt waiting for verification. The belt a person picks at sign-up
 * is their belt at once; the academy then verifies it. The database decides (`belt_verified_at`,
 * `fn_apply_declared_belt`, migration 20261028172000) - these helpers only mirror the rule.
 *
 * Waiting = a declared belt above White that no admin belt save has verified yet. White ("No
 * Experience") is never waiting. Colour = who acts next: the academy, so amber.
 */

export const BELT_WAITING_LABEL = "Waiting for verification";
export const BELT_WAITING_TONE: StatusTone = "warning";

/** The admin's button on Needs attention and in the dialog. */
export const VERIFY_BELT_LABEL = "Verify belt";

/** What a member sees on the declared-belt field once the academy verified it. */
export const BELT_LOCKED_NOTE = "Set by your coach";

export interface BeltVerificationFields {
  declared_belt?: string | null;
  belt_verified_at?: string | null;
}

export function isBeltWaiting(person: BeltVerificationFields | null | undefined): boolean {
  if (!person || person.belt_verified_at) return false;
  const declared = (person.declared_belt ?? "").trim();
  return declared !== "" && normalizeBelt(declared) !== "white";
}

/** The member may still change the declared belt in Profile until the academy verifies it. */
export const isDeclaredBeltLocked = (person: BeltVerificationFields | null | undefined): boolean =>
  !!person?.belt_verified_at;
