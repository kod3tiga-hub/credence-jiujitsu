import type { TrainingGapItem, TrainingStatus } from "@/lib/trainingGate";

/**
 * Finish Your Profile: what a member still has to or
 * may add after sign-up. Required items come first - what the database refuses without (`training_gaps`,
 * read as a `TrainingStatus`) - then the optional ones. Each opens a one-field form at
 * `/user/complete/<key>` (a child's with `?for=<member id>`). The card disappears when nothing is left.
 */

export const CHECKLIST_KEYS = [
  "waiver", "safety", "bjj",
  "weight", "height", "residence", "school", "trained", "academy", "referral", "comfort", "consents",
] as const;
export type ChecklistKey = (typeof CHECKLIST_KEYS)[number];

export const isChecklistKey = (v: unknown): v is ChecklistKey => (CHECKLIST_KEYS as readonly unknown[]).includes(v);

/** Where one item's form lives; a child's carries `?for=<member id>` (no `for` = the account holder). */
export const completePath = (key: ChecklistKey, memberId: string, isChild: boolean): string =>
  `/user/complete/${key}${isChild ? `?for=${memberId}` : ""}`;

/** When a required item is needed: before the first check-in, or once the belt grace of classes is used. */
export type ChecklistNeed = "checkin" | "grace" | null;

export interface ChecklistItem {
  key: ChecklistKey;
  /** Title Case, as the card shows it. */
  title: string;
  /** What it asks, in a sentence. */
  hint: string;
  need: ChecklistNeed;
  /** A required item that already refuses (the 14 days ended, or the grace of classes is used). */
  blocking: boolean;
}

/** What the checklist reads of a person (a `users` row for an adult, a `members` row for a child). */
export interface ChecklistPerson {
  isChild: boolean;
  weight_kg: number | string | null;
  height_cm: number | string | null;
  institution: string | null;
  residence_area: string | null;
  previous_academy: string | null;
  referral_source: string | null;
  experience_level: string | null;
  /** True = no experience: how long and where they trained do not apply. */
  first_time_bjj: boolean | null;
  /** A child's confidential comfort note (coach-only). */
  support_notes: string | null;
  /** A child: Photo / Public recognition / Marketing - whether any of the three was ever answered. */
  consentsAnswered: boolean;
}

const filled = (v: unknown): boolean => (typeof v === "string" ? v.trim() !== "" : v !== null && v !== undefined);

/** The words under a required item's title. */
export function needLabel(need: ChecklistNeed, graceClasses: number): string | null {
  if (need === "checkin") return "Needed before your first class";
  if (need === "grace") return `Needed after ${graceClasses} ${graceClasses === 1 ? "class" : "classes"}`;
  return null;
}

/** Possessive for copy: "your" for the account holder, "Aisha's" for a child. */
export const whoseOf = (childFirstName: string | null): string => (childFirstName ? `${childFirstName}'s` : "your");

/** A child's first name, for the copy. */
export const firstNameOf = (fullName: string | null | undefined): string => (fullName ?? "").trim().split(/\s+/)[0] ?? "";

interface Spec {
  key: ChecklistKey;
  title: (child: boolean) => string;
  hint: (whose: string) => string;
}

const OPTIONAL: Spec[] = [
  { key: "weight", title: () => "Weight", hint: (w) => `Add ${w} weight so classes and matches can be balanced.` },
  { key: "height", title: () => "Height", hint: (w) => `Add ${w} height.` },
  { key: "residence", title: () => "Area of Residence", hint: (w) => `Tell us the area ${w === "your" ? "you live" : "they live"} in.` },
  { key: "school", title: (child) => (child ? "School" : "School or Workplace"), hint: (w) => `Where ${w === "your" ? "you study or work" : "they go to school"}.` },
  { key: "trained", title: () => "How Long Trained", hint: (w) => `How long ${w === "your" ? "you have" : "they have"} trained.` },
  { key: "academy", title: () => "Previous Academy", hint: (w) => `Where ${w === "your" ? "you" : "they"} trained before.` },
  { key: "referral", title: () => "How You Heard About Us", hint: () => "One tap, so we know what works." },
  { key: "comfort", title: () => "What Helps Them Feel Comfortable", hint: () => "Only the coaches see this." },
  { key: "consents", title: () => "Photo and Recognition Choices", hint: () => "You can change these later on Family." },
];

function optionalDone(key: ChecklistKey, p: ChecklistPerson): boolean {
  switch (key) {
    case "weight": return filled(p.weight_kg);
    case "height": return filled(p.height_cm);
    case "residence": return filled(p.residence_area);
    case "school": return filled(p.institution);
    case "trained": return filled(p.experience_level);
    case "academy": return filled(p.previous_academy);
    case "referral": return filled(p.referral_source);
    case "comfort": return filled(p.support_notes);
    case "consents": return p.consentsAnswered;
    default: return true;
  }
}

/** Which optional items apply to this person at all. */
function optionalApplies(key: ChecklistKey, p: ChecklistPerson): boolean {
  if (key === "comfort" || key === "consents") return p.isChild;
  if (key === "referral") return !p.isChild;
  // A child's list is shorter, and someone with no experience has no training history to give.
  if (key === "trained" || key === "academy") return !p.isChild && p.first_time_bjj !== true;
  return true;
}

const REQUIRED_TITLE: Record<"waiver" | "safety" | "bjj", string> = {
  waiver: "Sign the Waiver",
  safety: "Emergency Contact and Medical Info",
  bjj: "Belt and Experience",
};

const REQUIRED_HINT: Record<"waiver" | "safety" | "bjj", (whose: string) => string> = {
  waiver: () => "Read and sign the Membership Terms and waiver.",
  safety: (w) => `Who to call, and anything the coach should know about ${w} health.`,
  bjj: (w) => `${w === "your" ? "Your" : w[0].toUpperCase() + w.slice(1)} belt and whether ${w === "your" ? "you have" : "they have"} trained before.`,
};

function gapOf(status: TrainingStatus | null, items: TrainingGapItem[]) {
  return status?.gaps.filter((g) => items.includes(g.item)) ?? [];
}

/**
 * What is left for this person, required first. `status` null (not loaded) lists only the optional
 * items - never a required one that might already be done. `whose` is "your" or "Aisha's".
 */
export function profileChecklist(status: TrainingStatus | null, person: ChecklistPerson, whose = "your"): ChecklistItem[] {
  const items: ChecklistItem[] = [];
  const graceClasses = status?.graceClasses ?? 3;

  const waiver = gapOf(status, ["waiver"]);
  if (waiver.length) {
    items.push({ key: "waiver", title: REQUIRED_TITLE.waiver, hint: REQUIRED_HINT.waiver(whose), need: "checkin", blocking: waiver.some((g) => g.blocking) });
  }
  const safety = gapOf(status, ["emergency", "medical"]);
  if (safety.length) {
    items.push({ key: "safety", title: REQUIRED_TITLE.safety, hint: REQUIRED_HINT.safety(whose), need: "checkin", blocking: safety.some((g) => g.blocking) });
  }
  const belt = gapOf(status, ["belt"]);
  if (belt.length) {
    items.push({ key: "bjj", title: REQUIRED_TITLE.bjj, hint: REQUIRED_HINT.bjj(whose), need: "grace", blocking: belt.some((g) => g.blocking) });
  }

  for (const spec of OPTIONAL) {
    if (!optionalApplies(spec.key, person) || optionalDone(spec.key, person)) continue;
    items.push({ key: spec.key, title: spec.title(person.isChild), hint: spec.hint(whose), need: null, blocking: false });
  }
  return items;
}

/** The required items among the list (what the Home card leads with). */
export const requiredItems = (items: ChecklistItem[]): ChecklistItem[] => items.filter((i) => i.need !== null);

/** The title of one item's form page. */
export function checklistTitle(key: ChecklistKey, isChild: boolean): string {
  if (key === "waiver" || key === "safety" || key === "bjj") return REQUIRED_TITLE[key];
  return OPTIONAL.find((o) => o.key === key)?.title(isChild) ?? "Finish Your Profile";
}
