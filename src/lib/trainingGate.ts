/**
 * Ready to train: what a person still needs before training, as the
 * database decides it (`training_gaps`, migration `20261031200000_signed_waiver_training_gate`).
 *
 * - **waiver / emergency / medical** are needed before a check-in - on every door, staff included,
 *   with no override. Someone who existed before a waiver version (or before the gate started) has
 *   14 days; `blocksFrom` says when that ends.
 * - **belt** (belt and experience) is needed for a member's or guardian's next new booking once the
 *   person attended the grace of classes (a site setting, 3 by default). Staff bookings pass.
 *
 */

export const TRAINING_GAP_ITEMS = ["waiver", "emergency", "medical", "belt"] as const;
export type TrainingGapItem = (typeof TRAINING_GAP_ITEMS)[number];

/** The refusal for each missing item (wording, `training_gap_message`). */
export const TRAINING_GATE_MESSAGES: Record<TrainingGapItem, string> = {
  waiver: "Sign the waiver to check in. Ask the front desk if you need help.",
  emergency: "Add your emergency contact and medical info before your first class.",
  medical: "Add your emergency contact and medical info before your first class.",
  belt: "Add your belt and experience to book more classes.",
};

/** Which form fixes a check-in refusal, read from the database's own words (`TRAINING_GATE_MESSAGES`). */
export function checkInFormFor(message: string | null | undefined): "waiver" | "safety" | null {
  if (message === TRAINING_GATE_MESSAGES.waiver) return "waiver";
  if (message === TRAINING_GATE_MESSAGES.emergency || message === TRAINING_GATE_MESSAGES.medical) return "safety";
  return null;
}

/** What `complete_registration()` says when someone tries to finish without signing. */
export const SIGNATURE_REQUIRED_MESSAGE = "Sign the waiver to finish your registration.";

/** The items that refuse a check-in (belt only refuses a new booking). */
export const CHECK_IN_GAP_ITEMS: readonly TrainingGapItem[] = ["waiver", "emergency", "medical"];

/** Short names for a list of what is missing (staff view, checklist). */
export const TRAINING_GAP_LABEL: Record<TrainingGapItem, string> = {
  waiver: "Signed waiver",
  emergency: "Emergency contact",
  medical: "Medical info",
  belt: "Belt and experience",
};

export interface TrainingGap {
  item: TrainingGapItem;
  /** It refuses now. */
  blocking: boolean;
  /** When a waiting item starts to refuse (ISO); null when it already does, and always for belt. */
  blocksFrom: string | null;
}

/** `member_training_status(member)`, read for the portal and Member Detail. */
export interface TrainingStatus {
  ready: boolean;
  gaps: TrainingGap[];
  attended: number;
  graceClasses: number;
  waiverVersion: string;
  waiverSignedAt: string | null;
}

const isGapItem = (v: unknown): v is TrainingGapItem => (TRAINING_GAP_ITEMS as readonly unknown[]).includes(v);

/** Reads the RPC's jsonb; anything unknown is left out rather than guessed. */
export function parseTrainingStatus(raw: unknown): TrainingStatus {
  const r = (raw ?? {}) as Record<string, unknown>;
  const gaps = Array.isArray(r.gaps) ? r.gaps : [];
  return {
    ready: r.ready === true,
    gaps: gaps
      .map((g) => g as Record<string, unknown>)
      .filter((g) => isGapItem(g.item))
      .map((g) => ({
        item: g.item as TrainingGapItem,
        blocking: g.blocking === true,
        blocksFrom: typeof g.blocks_from === "string" ? g.blocks_from : null,
      })),
    attended: Number(r.attended) || 0,
    graceClasses: Number(r.grace_classes) || 0,
    waiverVersion: typeof r.waiver_version === "string" ? r.waiver_version : "",
    waiverSignedAt: typeof r.waiver_signed_at === "string" ? r.waiver_signed_at : null,
  };
}

/** Classes left before belt and experience are needed (0 = the grace is used); null when not missing. */
export function beltGraceLeft(status: TrainingStatus): number | null {
  if (!status.gaps.some((g) => g.item === "belt")) return null;
  return Math.max(0, status.graceClasses - status.attended);
}

/** Whether a check-in would be refused now. */
export const checkInBlocked = (status: TrainingStatus): boolean =>
  status.gaps.some((g) => g.blocking && CHECK_IN_GAP_ITEMS.includes(g.item));
