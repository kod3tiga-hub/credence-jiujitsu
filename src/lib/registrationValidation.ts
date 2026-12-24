/**
 * What each sign-up step checks before it saves (src/pages/Register.tsx): the rules of
 * memberProfileFields.ts, passwordPolicy.ts and familyPolicy.ts, plus a browser-side
 * mobile-number length check. Messages say how to fix it, never blame.
 *
 * `REGISTRATION_FIELD_TIMING` below says WHEN each field is asked. The sign-up (stage 1) asks
 * `requiredForSignup`; the checks of the later fields (`about`, `bjj`, `referral`, `safety`,
 * `child-body` … `child-consent`) stay here for the forms after sign-up, which reuse them.
 */

import { z } from "zod";
import { getAgeFromDob, LEGAL_ADULT_AGE } from "@/lib/agePolicy";
import { canRegisterIndependently, type SignupFor } from "@/lib/familyPolicy";
import { strongPasswordSchema } from "@/lib/passwordPolicy";
import { isPlausibleMobileNumber, MOBILE_EXAMPLE } from "@/lib/phoneNumber";
import {
  EMPTY_STUDIO_PROFILE,
  medicalNotesError,
  studioProfileErrors,
  type StudioProfileForm,
} from "@/lib/memberProfileFields";
import type { StepId } from "@/lib/registrationFlow";
import { signatureReady, type SignatureDraft } from "@/lib/signatureDraft";

export type Errors = Record<string, string>;

export interface DobParts {
  day: string;
  month: string;
  year: string;
}

export const EMPTY_DOB: DobParts = { day: "", month: "", year: "" };

/** "1995-03-07", or null when the three parts are not a real date. */
export function dobFromParts({ day, month, year }: DobParts): string | null {
  const d = Number(day), m = Number(month), y = Number(year);
  if (!/^\d{1,2}$/.test(day) || !/^\d{1,2}$/.test(month) || !/^\d{4}$/.test(year)) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function partsFromDob(ymd: string | null | undefined): DobParts {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd ?? "");
  return m ? { day: m[3], month: m[2], year: m[1] } : EMPTY_DOB;
}

/** A date of birth error, or null. `today` is the Jakarta date (YYYY-MM-DD). */
export function dobError(parts: DobParts, today: string): string | null {
  if (!parts.day && !parts.month && !parts.year) return "Enter your date of birth.";
  const ymd = dobFromParts(parts);
  if (!ymd) return "That date doesn't exist. Check the day, month and year — for example 07 / 03 / 1995.";
  if (ymd > today) return "The date of birth can't be in the future.";
  if (ymd < "1900-01-01") return "Check the year — it should have four digits, like 1995.";
  return null;
}

export function phoneError(value: string, label = "phone number"): string | null {
  if (!value.trim()) return `Enter a ${label}.`;
  if (!isPlausibleMobileNumber(value)) return `That doesn't look like a full Indonesian mobile number. Example: ${MOBILE_EXAMPLE}.`;
  return null;
}

// When each field is asked

/**
 * Every registration field, by when it is asked:
 * - `requiredForSignup`: to finish signing up (stage 1, ends with the signed waiver);
 * - `requiredForCheckin`: before the first check-in (stage 2; the waiver is also checked there);
 * - `requiredAfterGrace`: belt and experience, within the grace of attended classes (Site Settings
 *   `training_belt_grace_classes`), then before the next new booking;
 * - `optional`: the Finish Your Profile checklist (stage 3).
 * Names are the `users` columns (or `members` for health data); `child:` marks a child's own answer.
 */
export const REGISTRATION_FIELD_TIMING = {
  requiredForSignup: [
    "signup_for", "date_of_birth", "gender", "full_name", "email", "password", "phone", "program_interest",
    "waiver_signature",
    "child:full_name", "child:date_of_birth", "child:gender", "child:program_interest",
  ],
  requiredForCheckin: [
    "emergency_contact_name", "emergency_contact_phone", "medical_notes",
    "child:emergency_contact_name", "child:emergency_contact_phone", "child:medical_notes",
  ],
  requiredAfterGrace: [
    "declared_belt", "first_time_bjj",
    "child:declared_belt", "child:first_time_bjj",
  ],
  optional: [
    "weight_kg", "height_cm", "residence_area", "institution", "experience_level", "previous_academy", "referral_source",
    "child:weight_kg", "child:height_cm", "child:institution", "child:residence_area", "child:previous_academy",
    "child:support_notes", "child:photo_consent", "child:public_recognition_consent", "child:marketing_consent",
  ],
} as const;

export type RegistrationFieldTiming = keyof typeof REGISTRATION_FIELD_TIMING;

/** When a field is asked, or null when it is not a registration field. */
export function fieldTiming(field: string): RegistrationFieldTiming | null {
  for (const key of Object.keys(REGISTRATION_FIELD_TIMING) as RegistrationFieldTiming[]) {
    if ((REGISTRATION_FIELD_TIMING[key] as readonly string[]).includes(field)) return key;
  }
  return null;
}

// The person signing up

export type MedicalChoice = "" | "none" | "share";

export interface RegisterForm {
  signupFor: SignupFor | "";
  dob: DobParts;
  fullName: string;
  email: string;
  password: string;
  phone: string;
  gender: string;
  studio: StudioProfileForm;
  /** null = not answered yet. */
  firstTime: boolean | null;
  belt: string;
  /** "" = not answered (optional); some_experience | intermediate | advanced. */
  experience: string;
  planId: string;
  ecName: string;
  ecPhone: string;
  medicalChoice: MedicalChoice;
  medicalText: string;
  agree: boolean;
  /** The 6 digits from the confirmation email (the code screen). */
  code: string;
  /** The waiver signature: the pad as a PNG, or the typed full name (null = not signed yet). */
  signature: SignatureDraft | null;
}

export const EMPTY_REGISTER_FORM: RegisterForm = {
  signupFor: "",
  dob: EMPTY_DOB,
  fullName: "",
  email: "",
  password: "",
  phone: "",
  gender: "",
  studio: EMPTY_STUDIO_PROFILE,
  firstTime: null,
  belt: "",
  experience: "",
  planId: "",
  ecName: "",
  ecPhone: "",
  medicalChoice: "",
  medicalText: "",
  agree: false,
  code: "",
  signature: null,
};

/** Medical notes as saved: "None" for the first choice (the studio's answer for nothing to declare). */
export function medicalNotesValue(choice: MedicalChoice, text: string): string {
  return choice === "none" ? "None" : text.trim();
}

export function medicalChoiceFrom(saved: string | null | undefined): { choice: MedicalChoice; text: string } {
  const v = (saved ?? "").trim();
  if (!v) return { choice: "", text: "" };
  if (/^(none|tidak ada|-|no|nil)$/i.test(v)) return { choice: "none", text: "" };
  return { choice: "share", text: v };
}

const emailSchema = z.string().trim().email();

export interface StepContext {
  today: string;
  /** The packages offered for the chosen class (an empty list = no package to choose). */
  packageCount: number;
  /**
   * The ids of those packages, when known: a package carried in from elsewhere (a pass from Pricing)
   * that is not among them is not a choice - the person picks one that is offered.
   */
  packageIds?: readonly string[];
  /** The packages offered for the child's chosen class, by id (empty = none to choose). */
  childPackageIds?: readonly string[];
  /**
   * The account already exists (a Google account, or someone resuming): the account step then
   * shows only the name, so email and password are not checked - they are not on the screen.
   */
  signedIn?: boolean;
  /** The waiver is already signed for everyone this sign-up covers (a retry): nothing to sign again. */
  waiverSigned?: boolean;
}

/** Errors for one sign-up step, keyed by field. Empty = the step may be saved. */
export function registerStepErrors(step: StepId, f: RegisterForm, ctx: StepContext): Errors {
  const e: Errors = {};
  switch (step) {
    case "who": {
      if (!f.signupFor) e.signupFor = "Choose who you're registering.";
      const dobErr = dobError(f.dob, ctx.today);
      if (dobErr) e.dob = dobErr;
      if (!f.gender) e.gender = "Choose one.";
      break;
    }
    case "account": {
      if (f.fullName.trim().length < 2) e.fullName = "Enter your full name (at least 2 letters).";
      else if (f.fullName.trim().length > 100) e.fullName = "That name is too long — 100 characters at most.";
      if (ctx.signedIn) break;
      if (!emailSchema.safeParse(f.email).success) e.email = "Enter an email address like name@example.com.";
      const pw = strongPasswordSchema.safeParse(f.password);
      if (!pw.success) e.password = "Your password needs every item on the checklist below.";
      break;
    }
    case "code": {
      if (!/^\d{6}$/.test(f.code.trim())) e.code = "Enter the 6-digit code from your email.";
      break;
    }
    case "contact": {
      const p = phoneError(f.phone);
      if (p) e.phone = p;
      break;
    }
    case "waiver": {
      if (ctx.waiverSigned) break;
      if (!f.agree) e.agree = "Tick the box to agree before you sign.";
      if (!signatureReady(f.signature)) e.signature = "Sign above, or type your full name.";
      break;
    }
    // After sign-up
    case "about": {
      if (!f.gender) e.gender = "Choose one.";
      if (f.signupFor !== "child") {
        const s = studioProfileErrors(f.studio, { required: true });
        if (s.weight_kg) e.weight_kg = s.weight_kg;
        if (s.height_cm) e.height_cm = s.height_cm;
      }
      break;
    }
    case "bjj": {
      if (f.firstTime === null) e.firstTime = "Choose one.";
      else if (f.firstTime === false && !f.belt) e.belt = "Tap the belt you wear now.";
      const s = studioProfileErrors(f.studio);
      if (s.previous_academy) e.previous_academy = s.previous_academy;
      break;
    }
    case "program": {
      if (!f.studio.program_interest) e.program_interest = "Choose what you'd like to train.";
      else if (ctx.packageCount > 0 && (!f.planId || (ctx.packageIds && !ctx.packageIds.includes(f.planId)))) e.planId = "Choose a package.";
      break;
    }
    case "referral": {
      const s = studioProfileErrors(f.studio, { required: true });
      if (s.referral_source) e.referral_source = s.referral_source;
      if (s.referral_detail) e.referral_detail = s.referral_detail;
      break;
    }
    case "safety": {
      if (!f.ecName.trim()) e.ecName = "Enter the name of someone we can call.";
      const p = phoneError(f.ecPhone, "phone number for them");
      if (p) e.ecPhone = p;
      if (!f.medicalChoice) e.medical = "Choose one.";
      else if (f.medicalChoice === "share") {
        if (!f.medicalText.trim()) e.medicalText = "Tell us briefly what coaches should know, or choose \"I have no medical conditions or allergies\".";
        else {
          const m = medicalNotesError(f.medicalText);
          if (m) e.medicalText = m;
        }
      }
      break;
    }
    case "agreement": {
      if (!f.agree) e.agree = "Tick the box to agree before you continue.";
      break;
    }
    default:
      break;
  }
  return e;
}

/**
 * The under-18 rule, applied on the first screen before anything else is typed. "Me" and
 * "Me and my child" need the signer to be 18+; "My child" needs the parent to be 18+.
 */
export function underAgeBlock(signupFor: SignupFor | "", dob: DobParts): boolean {
  const ymd = dobFromParts(dob);
  if (!ymd || !signupFor) return false;
  return !canRegisterIndependently(ymd);
}

// A child

export interface ChildForm {
  fullName: string;
  dob: DobParts;
  gender: string;
  studio: StudioProfileForm;
  beltLevel: string;
  ecName: string;
  ecPhone: string;
  medicalChoice: MedicalChoice;
  medicalText: string;
  support: string;
  /** Optional consents ticked (training is always given). */
  consents: string[];
  agree: boolean;
  /** The package chosen for the child on their class page - filed as the child's own request at the end. */
  planId: string;
}

export const EMPTY_CHILD_FORM: ChildForm = {
  fullName: "",
  dob: EMPTY_DOB,
  gender: "",
  studio: EMPTY_STUDIO_PROFILE,
  beltLevel: "",
  ecName: "",
  ecPhone: "",
  medicalChoice: "",
  medicalText: "",
  support: "",
  consents: [],
  agree: false,
  planId: "",
};

export function childStepErrors(step: StepId, c: ChildForm, ctx: StepContext): Errors {
  const e: Errors = {};
  switch (step) {
    case "child-about": {
      if (c.fullName.trim().length < 2) e.childName = "Enter your child's full name.";
      const d = dobError(c.dob, ctx.today);
      if (d) e.childDob = d.replace("your date of birth", "your child's date of birth");
      else {
        const age = getAgeFromDob(dobFromParts(c.dob));
        if (age !== null && age >= LEGAL_ADULT_AGE) e.childDob = "At 18 or older they register with their own account.";
      }
      if (!c.gender) e.childGender = "Choose one.";
      break;
    }
    case "child-body": {
      const s = studioProfileErrors(c.studio, { required: true });
      if (s.weight_kg) e.childWeight = s.weight_kg;
      if (s.height_cm) e.childHeight = s.height_cm;
      break;
    }
    case "child-bjj": {
      if (!c.beltLevel) e.childBelt = "Choose one.";
      const s = studioProfileErrors(c.studio);
      if (s.previous_academy) e.childPrevious = s.previous_academy;
      break;
    }
    case "child-school": {
      const s = studioProfileErrors(c.studio, { required: true });
      if (s.institution) e.childInstitution = s.institution.replace("School or workplace", "School");
      if (s.residence_area) e.childArea = "Choose where your child lives.";
      if (s.residence_other) e.childAreaOther = s.residence_other;
      break;
    }
    case "child-program": {
      if (!c.studio.program_interest) e.childProgram = "Choose what your child would like to train.";
      else if (ctx.childPackageIds && ctx.childPackageIds.length > 0 && !ctx.childPackageIds.includes(c.planId)) {
        e.childPlan = "Choose a package for your child.";
      }
      break;
    }
    case "child-safety": {
      if (!c.ecName.trim()) e.childEcName = "Enter the name of someone we can call.";
      const p = phoneError(c.ecPhone, "phone number for them");
      if (p) e.childEcPhone = p;
      if (!c.medicalChoice) e.childMedical = "Choose one.";
      else if (c.medicalChoice === "share" && !c.medicalText.trim()) {
        e.childMedicalText = "Tell us briefly what coaches should know, or choose \"No medical conditions or allergies\".";
      }
      break;
    }
    case "child-consent": {
      if (!c.agree) e.childAgree = "Tick the box to agree on your child's behalf.";
      break;
    }
    default:
      break;
  }
  return e;
}

export function stepErrors(step: StepId, f: RegisterForm, c: ChildForm, ctx: StepContext): Errors {
  return step.startsWith("child-") ? childStepErrors(step, c, ctx) : registerStepErrors(step, f, ctx);
}
