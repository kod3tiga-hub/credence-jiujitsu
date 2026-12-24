/**
 * The member sign-up (`/register/<step>`): which screens a person sees, in which order, how a laptop groups them,
 * and where someone who comes back resumes. Pure - the page (src/pages/Register.tsx)
 * reads it; the fields themselves and their rules stay in memberProfileFields.ts /
 * registrationValidation.ts / registrationCompletion.ts.
 *
 * Stage 1 is what a person must answer to finish signing up, and it ends with a signed waiver:
 * who → account → *code* → contact → program → (child) → waiver. The rest of what the studio asks
 * (emergency contact and medical before the first check-in, belt and experience within the grace,
 * the optional profile) is collected after sign-up.
 *
 * The account is created on `account` (step 2) and confirmed with a 6-digit code emailed to the
 * person (`code`; Google skips it); every later step saves to the server as it is left, so closing
 * the page or switching device loses nothing. Before the account exists only non-sensitive answers
 * (who, date of birth, gender, name, email) are kept in sessionStorage.
 */

import { signupIncludesChild, type SignupFor } from "@/lib/familyPolicy";

/**
 * Every screen id. The ids marked "after sign-up" are not in the flow (`stepsFor` never lists
 * them, so their URLs are not valid): they stay as ids because the stage-2 and stage-3 forms reuse their field components and rules (RegisterSteps.tsx, registrationValidation.ts).
 */
export type StepId =
  | "who" | "account" | "code" | "contact" | "program" | "waiver"
  | "child-about" | "child-program"
  // After sign-up:
  | "about" | "bjj" | "referral" | "safety" | "agreement"
  | "child-body" | "child-bjj" | "child-school" | "child-safety" | "child-consent"
  | "done";

/** The child screens of the flow: the child is created when `child-program` is left. */
export const CHILD_STEPS: readonly StepId[] = ["child-about", "child-program"];

/** Every screen a sign-up shows, in order. "My child" skips the parent's own class and package. */
export function stepsFor(signupFor: SignupFor | null | undefined): StepId[] {
  const own: StepId[] = signupFor === "child"
    ? ["who", "account", "code", "contact"]
    : ["who", "account", "code", "contact", "program"];
  return [...own, ...(signupIncludesChild(signupFor) ? CHILD_STEPS : []), "waiver", "done"];
}

/**
 * From 1024 px the screens are the same pages as on a phone: with five short questions there is
 * nothing left worth joining. Each group is named by its first step, which is also
 * its URL; `desktopGroupsFor` still exists so a page can group again without touching the callers.
 */
const DESKTOP_GROUPS: readonly (readonly StepId[])[] = [
  ["who"],
  ["account"],
  ["code"],
  ["contact"],
  ["program"],
  ["child-about"],
  ["child-program"],
  ["waiver"],
  ["done"],
];

/** The desktop pages of a sign-up: each group holds only the steps this sign-up shows. */
export function desktopGroupsFor(signupFor: SignupFor | null | undefined): StepId[][] {
  const shown = new Set(stepsFor(signupFor));
  return DESKTOP_GROUPS.map((g) => g.filter((s) => shown.has(s))).filter((g) => g.length > 0);
}

/**
 * The pages the progress bar counts: the question screens. The email code is not one - it belongs
 * to the account page (*5 questions, plus a 6-digit code*), so the bar keeps its segment.
 */
export function progressGroupsFor(signupFor: SignupFor | null | undefined): StepId[][] {
  return desktopGroupsFor(signupFor).filter((g) => !g.includes("done") && !g.includes("code"));
}

/**
 * Where the success screen's *Before Your First Class* card goes: the member Home, where its
 * Finish Your Profile card asks for the emergency contact and medical details.
 */
export const STAGE_TWO_FORM_PATH = "/dashboard";

/** The screens on the page that shows `step`: the step alone on a phone, its group on a laptop. */
export function screenSteps(step: StepId, signupFor: SignupFor | null | undefined, desktop: boolean): StepId[] {
  if (!desktop) return [step];
  return desktopGroupsFor(signupFor).find((g) => g.includes(step)) ?? [step];
}

/** The screen after (or before) the current page, given every step the page holds. */
export function neighbourStep(current: StepId[], signupFor: SignupFor | null | undefined, dir: 1 | -1): StepId | null {
  const order = stepsFor(signupFor);
  const edge = dir === 1 ? Math.max(...current.map((s) => order.indexOf(s))) : Math.min(...current.map((s) => order.indexOf(s)));
  if (edge < 0) return null;
  return order[edge + dir] ?? null;
}

export function isStepId(value: string | null | undefined): value is StepId {
  return !!value && (stepsFor("self_and_child").includes(value as StepId));
}

/** What is already known about a sign-up, for resuming it. */
export interface RegistrationState {
  signedIn: boolean;
  signupFor: SignupFor | null;
  dateOfBirth: string | null;
  /** Gender answered on `who` before the account exists (a signed-in person's is `profile.gender`). */
  gender?: string | null;
  profile: {
    phone?: string | null;
    gender?: string | null;
    weight_kg?: number | string | null;
    height_cm?: number | string | null;
    institution?: string | null;
    residence_area?: string | null;
    declared_belt?: string | null;
    program_interest?: string | null;
    referral_source?: string | null;
    emergency_contact_name?: string | null;
    emergency_contact_phone?: string | null;
  } | null;
  medicalNotes: string | null;
  /** An old-style tick of the Membership T&C exists at the current version (kept for accounts that signed up before the waiver step). */
  agreed: boolean;
  /** complete_registration has run (user_metadata.registration_completed_at). */
  completed: boolean;
  /** Children the account manages (pending or verified); null = not loaded. */
  childCount: number | null;
  /**
   * People the waiver must still be signed for: the account's own row and each child it added with no
   * signature at the current version. null = not loaded (it never holds a sign-up back).
   */
  unsignedCount?: number | null;
}

const filled = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== "";

/** Whether one step's answers are all saved. */
export function stepDone(step: StepId, s: RegistrationState): boolean {
  const p = s.profile ?? {};
  switch (step) {
    case "who": return !!s.signupFor && filled(s.dateOfBirth) && filled(p.gender ?? s.gender);
    case "account": return s.signedIn;
    // Confirmed = signed in (a Google account never sees it).
    case "code": return s.signedIn;
    case "contact": return filled(p.phone);
    case "program": return filled(p.program_interest);
    // The waiver is finished by the final save: signed, then the sign-up stamped complete. A child
    // added later (Add Another Child) is not covered until it is signed too.
    case "waiver": return s.completed && (s.unsignedCount ?? 0) === 0;
    case "done": return false;
    case "child-about":
    case "child-program":
      // One child added finishes them (more can be added from Family, or Add Another Child).
      return (s.childCount ?? 0) > 0;
    default:
      // The ids kept are asked after sign-up, not here.
      return true;
  }
}

/** Where a sign-up continues: the first step whose answers are not all saved. */
export function resumeStep(s: RegistrationState): StepId {
  for (const step of stepsFor(s.signupFor)) {
    if (!stepDone(step, s)) return step;
  }
  return "done";
}

/**
 * Whether `step` may be shown: a finished step can be revisited, the next unfinished one is
 * where the person is, anything later is not reachable yet. Before the account exists only
 * `who` and `account` are.
 */
export function canOpenStep(step: StepId, s: RegistrationState): boolean {
  const order = stepsFor(s.signupFor);
  const at = order.indexOf(step);
  if (at < 0) return false;
  return at <= order.indexOf(resumeStep(s));
}

/** Progress for the bar: how far `step` is through this sign-up's screens (0–1). */
export function progressAt(step: StepId, signupFor: SignupFor | null | undefined): number {
  const order = stepsFor(signupFor).filter((s) => s !== "done" && s !== "code");
  if (step === "done") return 1;
  const at = order.indexOf(step === "code" ? "account" : step);
  return at < 0 ? 0 : at / order.length;
}

/**
 * Where an unfinished registration stopped, as staff read it (Members → Registration
 * incomplete). Staff cannot read the waiver, so this goes by the `users` columns only; anything
 * past them reads "Waiver".
 */
export function stoppedAtLabel(profile: RegistrationState["profile"] | null, signupFor: SignupFor | null): string {
  const s: RegistrationState = {
    signedIn: true, signupFor, dateOfBirth: "known", profile, medicalNotes: null,
    agreed: false, completed: false, childCount: null,
  };
  const labels: Partial<Record<StepId, string>> = {
    who: "Gender", contact: "Contact details", program: "Class and package", "child-about": "Their child", "child-program": "Their child",
  };
  for (const step of stepsFor(signupFor)) {
    if (step === "account" || step === "code" || step === "done") continue;
    if (step === "waiver") break;
    // The child steps cannot be read from `users`; they sit right before the waiver.
    if (step === "child-about" || step === "child-program") continue;
    if (!stepDone(step, s)) return labels[step] ?? "Waiver";
  }
  return "Waiver";
}

// The answers kept before the account exists (sessionStorage)

/** Never the password, never health or emergency data. */
export interface SignupDraft {
  signupFor?: SignupFor;
  dateOfBirth?: string;
  /** "male" | "female", answered on the first screen. */
  gender?: string;
  fullName?: string;
  email?: string;
  /** A class chosen on the public site ("Join" on a class) - preselected on the class step. */
  program?: string;
  /** A Visit Pass chosen on Pricing ("Get pass") - preselected on the class step; bought after the waiver. */
  pass?: string;
  /** Opened from Sign In ("Create Account"): Back on the first question returns there. */
  origin?: "signin";
  /** The account exists and a 6-digit code was emailed here; the code screen waits for it. */
  codeSentTo?: string;
}

export const SIGNUP_DRAFT_KEY = "credence-signup-draft";

export function readSignupDraft(): SignupDraft {
  try {
    const raw = window.sessionStorage.getItem(SIGNUP_DRAFT_KEY);
    return raw ? (JSON.parse(raw) as SignupDraft) : {};
  } catch {
    return {};
  }
}

export function writeSignupDraft(patch: SignupDraft): SignupDraft {
  const next = { ...readSignupDraft(), ...patch };
  try {
    window.sessionStorage.setItem(SIGNUP_DRAFT_KEY, JSON.stringify(next));
  } catch {
    // storage unavailable - the answers stay on screen until the account exists
  }
  return next;
}

export function clearSignupDraft(): void {
  try {
    window.sessionStorage.removeItem(SIGNUP_DRAFT_KEY);
  } catch {
    // storage unavailable
  }
}
