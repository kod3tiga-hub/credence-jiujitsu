// The studio's registration data - one set of rules for every
// form that asks for it: sign-up, member Profile, Add Member / Member
// Detail, and the child forms (Family → Add Child, admin Edit Member).

import { beltColorsForPerson, beltName, isBeltColor } from "@/lib/beltUtils";
import { classFitsAudience, planFitsAudience, type AudienceClass, type AudienceFilter } from "@/lib/packageAudience";
import { isAdminOnlyPlan, isVisitPass } from "@/lib/membershipStatus";
//
// The database repeats the limits (users/members CHECKs, profile_number / profile_text /
// profile_program); keep them equal.

/** Inclusive limits, in the units the form shows. */
export const WEIGHT_KG_RANGE = { min: 5, max: 300 } as const;
export const HEIGHT_CM_RANGE = { min: 50, max: 250 } as const;
export const PROFILE_TEXT_MAX = {
  institution: 120,
  residence_area: 120,
  previous_academy: 120,
  referral_source: 200,
  medical_notes: 1000,
  support_notes: 1000,
} as const;

/** "Which class are you registering for?" - besides the live classes. */
export const PROGRAM_DROP_IN = "drop_in";
export const PROGRAM_PRIVATE = "private";

/** The answer the studio asks for when there is nothing to declare. */
export const MEDICAL_NONE = "None";

export interface ProgramOption {
  value: string;
  label: string;
}

/**
 * The program picker: Visit (Drop-in), every live class in the Class Manager's order,
 * then Private Class. The class list is never hard-coded - a class the admin adds or
 * retires appears or disappears here by itself.
 *
 * With an `audience` (the person's age, packageAudience.ts) only the classes of that age
 * are listed - a kids class is never offered to an adult. `keep` is the saved answer: it
 * stays in the list even when it no longer fits, so an old value is shown, not blanked.
 */
export function programOptions(
  classes: ReadonlyArray<AudienceClass>,
  audience?: AudienceFilter,
  keep?: string | null,
): ProgramOption[] {
  return [
    { value: PROGRAM_DROP_IN, label: "Visit (Drop-in)" },
    ...classes
      .filter((c) => classFitsAudience(c, audience) || c.id === keep)
      .map((c) => ({ value: c.id, label: c.name })),
    { value: PROGRAM_PRIVATE, label: "Private Class" },
  ];
}

/** Readable name of a stored program_interest ("-" when unknown or empty). */
export function programLabel(
  value: string | null | undefined,
  classes: ReadonlyArray<{ id: string; name: string }>,
): string {
  if (!value) return "—";
  return programOptions(classes).find((o) => o.value === value)?.label ?? "—";
}

// "How did you hear about us?" and "Area of residence": both are answered from a list so they can
// be counted in the reports. The database normalises every write the same way (profile_referral /
// profile_area), so an import or an old client sending free text still lands on the list.

/** A stored referral is `channel` or `channel: detail` (e.g. `friend: Budi Santoso`). */
export type ReferralChannel =
  | "friend" | "instagram" | "tiktok" | "other_social" | "google"
  | "walk_by" | "event" | "school_work" | "other";

export interface ReferralChannelOption {
  value: ReferralChannel;
  label: string;
  /** Label of the follow-up box once this channel is picked. */
  detailLabel: string;
  detailPlaceholder: string;
  /** "Other" must say what it was; every other detail is optional. */
  detailRequired?: boolean;
  /** Free-text answers that mean this channel, matched as whole words. */
  aliases: readonly string[];
}

/** In match order: the first channel whose alias appears in an answer wins. */
export const REFERRAL_CHANNELS: readonly ReferralChannelOption[] = [
  { value: "friend", label: "Friend or family", detailLabel: "Who referred you?", detailPlaceholder: "Their name (optional)",
    aliases: ["friend", "friends", "teman", "temen", "kawan", "sahabat", "keluarga", "family", "saudara", "sodara", "referral",
      "referensi", "rekomendasi", "recommendation", "recommended", "word of mouth", "rekan", "colleague", "coworker"] },
  { value: "instagram", label: "Instagram", detailLabel: "Details", detailPlaceholder: "e.g. an ad, a post, an account (optional)",
    aliases: ["instagram", "ig", "insta"] },
  { value: "tiktok", label: "TikTok", detailLabel: "Details", detailPlaceholder: "e.g. an ad, a video, an account (optional)",
    aliases: ["tiktok", "tik tok"] },
  { value: "other_social", label: "Other social media", detailLabel: "Which one?", detailPlaceholder: "e.g. Facebook, YouTube (optional)",
    aliases: ["facebook", "fb", "youtube", "twitter", "threads", "linkedin", "social media", "sosmed", "sosial media"] },
  { value: "google", label: "Google search / Maps", detailLabel: "Details", detailPlaceholder: "e.g. Google Maps, a search (optional)",
    aliases: ["google", "google search", "google maps", "gmaps", "maps", "website", "internet", "online", "search"] },
  { value: "walk_by", label: "Walked past the studio", detailLabel: "Details", detailPlaceholder: "Optional",
    aliases: ["walk by", "walked by", "walk in", "walkin", "lewat", "passing by", "lihat langsung", "spanduk", "banner", "signage"] },
  { value: "event", label: "Event, seminar or competition", detailLabel: "Which event?", detailPlaceholder: "Event name (optional)",
    aliases: ["event", "seminar", "workshop", "tournament", "turnamen", "competition", "kompetisi", "kejuaraan", "open mat", "expo", "bazaar", "bazar"] },
  { value: "school_work", label: "School or workplace", detailLabel: "Which school or workplace?", detailPlaceholder: "Optional",
    aliases: ["school", "sekolah", "kampus", "campus", "university", "universitas", "kuliah", "office", "kantor", "company", "perusahaan", "workplace"] },
  { value: "other", label: "Other", detailLabel: "Where did you hear about us?", detailPlaceholder: "Tell us briefly", detailRequired: true,
    aliases: [] },
];

export const REFERRAL_DETAIL_MAX = 120;

/** Lower case; anything but a letter or digit becomes a space; spaces collapsed. The SQL does the same. */
export function answerKey(value: string | null | undefined): string {
  return (value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

const hasPhrase = (key: string, phrase: string) => ` ${key} `.includes(` ${phrase} `);
const collapseText = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim();

export function referralChannelOption(channel: string | null | undefined): ReferralChannelOption | undefined {
  return REFERRAL_CHANNELS.find((c) => c.value === channel);
}

/** `channel` or `channel: detail`; null when there is no channel. */
export function referralValue(channel: string, detail = ""): string | null {
  if (!referralChannelOption(channel)) return null;
  const d = collapseText(detail).slice(0, REFERRAL_DETAIL_MAX).trim();
  return d ? `${channel}: ${d}` : channel;
}

/**
 * Any answer → the stored form. `channel[: detail]` stays as it is; free text is matched
 * on its words ("Teman, Budi" → `friend: Teman, Budi`); an exact alias keeps no detail
 * ("Google search" → `google`); anything else is `other: <answer>`.
 */
export function normalizeReferral(raw: string | null | undefined): string | null {
  const text = collapseText(raw).slice(0, PROFILE_TEXT_MAX.referral_source).trim();
  if (!text) return null;
  const m = /^([a-z_]+)\s*(?::\s*(.*))?$/i.exec(text);
  if (m && referralChannelOption(m[1].toLowerCase())) return referralValue(m[1].toLowerCase(), m[2] ?? "");
  const key = answerKey(text);
  for (const c of REFERRAL_CHANNELS) {
    if (c.aliases.includes(key)) return c.value;
    if (c.aliases.some((a) => hasPhrase(key, a))) return referralValue(c.value, text);
  }
  return referralValue("other", text);
}

/** A stored referral split into its channel and detail. */
export function parseReferral(stored: string | null | undefined): { channel: ReferralChannel | ""; detail: string } {
  const value = normalizeReferral(stored);
  if (!value) return { channel: "", detail: "" };
  const i = value.indexOf(": ");
  const channel = (i < 0 ? value : value.slice(0, i)) as ReferralChannel;
  return { channel, detail: i < 0 ? "" : value.slice(i + 2) };
}

/** "Friend or family - Budi Santoso"; "-" when not answered. */
export function referralLabel(stored: string | null | undefined): string {
  const { channel, detail } = parseReferral(stored);
  if (!channel) return "—";
  const label = referralChannelOption(channel)?.label ?? channel;
  return detail ? `${label} — ${detail}` : label;
}

export interface ResidenceAreaOption {
  value: string;
  /** Free-text answers that mean this area, matched as whole words. */
  aliases: readonly string[];
}

/**
 * Where members live: the neighbourhoods around the academy (Kelapa Gading) first, then
 * the rest of Jakarta and the cities around it. The stored value is `value`; an answer
 * not on the list is kept as typed. Order matters: a neighbourhood before its city.
 */
export const RESIDENCE_AREAS: readonly ResidenceAreaOption[] = [
  { value: "Kelapa Gading", aliases: ["kelapa gading", "kelapagading", "klp gading", "bukit gading", "gading nias"] },
  { value: "Sunter", aliases: ["sunter"] },
  { value: "Pulomas", aliases: ["pulomas", "pulo mas"] },
  { value: "Pulo Gadung", aliases: ["pulo gadung", "pulogadung"] },
  { value: "Rawamangun", aliases: ["rawamangun", "rawa mangun"] },
  { value: "Cempaka Putih", aliases: ["cempaka putih", "cempakaputih"] },
  { value: "Kemayoran", aliases: ["kemayoran"] },
  { value: "Tanjung Priok", aliases: ["tanjung priok", "tj priok", "priok"] },
  { value: "Pademangan / Ancol", aliases: ["pademangan", "ancol"] },
  { value: "Pluit / Penjaringan", aliases: ["pluit", "penjaringan", "muara karang"] },
  { value: "PIK (Pantai Indah Kapuk)", aliases: ["pik", "pantai indah kapuk"] },
  { value: "Cakung", aliases: ["cakung"] },
  { value: "Koja / Cilincing", aliases: ["koja", "cilincing"] },
  { value: "Jakarta Utara (other area)", aliases: ["jakarta utara", "jakut", "north jakarta"] },
  { value: "Jakarta Timur (other area)", aliases: ["jakarta timur", "jaktim", "east jakarta"] },
  { value: "Jakarta Pusat (other area)", aliases: ["jakarta pusat", "jakpus", "central jakarta"] },
  { value: "Jakarta Selatan", aliases: ["jakarta selatan", "jaksel", "south jakarta"] },
  { value: "Jakarta Barat", aliases: ["jakarta barat", "jakbar", "west jakarta"] },
  { value: "Bekasi", aliases: ["bekasi"] },
  { value: "Tangerang", aliases: ["tangerang", "tangsel", "bsd", "serpong", "gading serpong", "alam sutera", "karawaci"] },
  { value: "Depok", aliases: ["depok"] },
  { value: "Bogor", aliases: ["bogor"] },
];

/** The area picker's "Other" choice; the form then asks for the area as text. */
export const RESIDENCE_OTHER = "__other__";

/** Any answer → a list value when it names one, else the answer as typed (trimmed). */
export function normalizeResidenceArea(raw: string | null | undefined): string | null {
  const text = collapseText(raw).slice(0, PROFILE_TEXT_MAX.residence_area).trim();
  if (!text) return null;
  const key = answerKey(text);
  return RESIDENCE_AREAS.find((a) => a.aliases.some((alias) => hasPhrase(key, alias)))?.value ?? text;
}

/** The studio fields as a form holds them: every value is text until it is saved. */
export interface StudioProfileForm {
  weight_kg: string;
  height_cm: string;
  institution: string;
  /** A RESIDENCE_AREAS value, RESIDENCE_OTHER, or "" (not answered). */
  residence_area: string;
  /** The typed area while residence_area is RESIDENCE_OTHER. */
  residence_other: string;
  previous_academy: string;
  /** A referral channel, or "" (not answered). */
  referral_source: string;
  referral_detail: string;
  program_interest: string;
}

export const EMPTY_STUDIO_PROFILE: StudioProfileForm = {
  weight_kg: "",
  height_cm: "",
  institution: "",
  residence_area: "",
  residence_other: "",
  previous_academy: "",
  referral_source: "",
  referral_detail: "",
  program_interest: "",
};

/** A stored area as the picker holds it. */
export function residenceAreaForm(stored: string | null | undefined): Pick<StudioProfileForm, "residence_area" | "residence_other"> {
  const value = normalizeResidenceArea(stored);
  if (!value) return { residence_area: "", residence_other: "" };
  return RESIDENCE_AREAS.some((a) => a.value === value)
    ? { residence_area: value, residence_other: "" }
    : { residence_area: RESIDENCE_OTHER, residence_other: value };
}

/** The saved column a form key belongs to (the "Other" area and the referral detail are parts of one column). */
export function studioColumnOf(key: string): string {
  if (key === "residence_other") return "residence_area";
  if (key === "referral_detail") return "referral_source";
  return key;
}

/** What the area picker saves. */
export function residenceAreaValue(form: Pick<StudioProfileForm, "residence_area" | "residence_other">): string | null {
  if (form.residence_area === RESIDENCE_OTHER) return normalizeResidenceArea(form.residence_other);
  return form.residence_area || null;
}

/** What a stored row looks like (users or members). */
export interface StudioProfileRow {
  weight_kg?: number | string | null;
  height_cm?: number | string | null;
  institution?: string | null;
  residence_area?: string | null;
  previous_academy?: string | null;
  referral_source?: string | null;
  program_interest?: string | null;
}

export function studioProfileFromRow(row: StudioProfileRow | null | undefined): StudioProfileForm {
  const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));
  const referral = parseReferral(row?.referral_source);
  return {
    weight_kg: str(row?.weight_kg),
    height_cm: str(row?.height_cm),
    institution: str(row?.institution),
    ...residenceAreaForm(row?.residence_area),
    previous_academy: str(row?.previous_academy),
    referral_source: referral.channel,
    referral_detail: referral.detail,
    program_interest: str(row?.program_interest),
  };
}

/** "67,5" and "67.5" both read as 67.5; empty or junk is null. */
export function parseMeasure(value: string): number | null {
  const v = value.trim().replace(",", ".");
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : null;
}

const collapse = (v: string) => v.replace(/\s+/g, " ").trim();

/** The values to save - numbers parsed, text trimmed, empty → null. */
export function studioProfilePayload(form: StudioProfileForm) {
  const text = (v: string) => (collapse(v) ? collapse(v) : null);
  return {
    weight_kg: parseMeasure(form.weight_kg),
    height_cm: parseMeasure(form.height_cm),
    institution: text(form.institution),
    residence_area: residenceAreaValue(form),
    previous_academy: text(form.previous_academy),
    referral_source: referralValue(form.referral_source, form.referral_detail),
    program_interest: form.program_interest || null,
  };
}

export interface StudioProfileRules {
  /** Sign-up: the studio marks everything but the previous academy as required. */
  required?: boolean;
  /** Ask "Which class are you registering for?" (sign-up, Add Member, a new child). */
  askProgram?: boolean;
}

/**
 * Field errors for the studio fields, keyed by field name. Empty object = valid.
 * Optional fields only have to be within range when filled in.
 */
export function studioProfileErrors(form: StudioProfileForm, rules: StudioProfileRules = {}): Record<string, string> {
  const errors: Record<string, string> = {};
  const req = !!rules.required;

  const measure = (key: "weight_kg" | "height_cm", label: string, range: { min: number; max: number }, unit: string) => {
    const raw = form[key].trim();
    if (!raw) {
      if (req) errors[key] = `${label} is required`;
      return;
    }
    const n = parseMeasure(raw);
    if (n === null || n < range.min || n > range.max) {
      errors[key] = `${label} must be between ${range.min} and ${range.max} ${unit}`;
    }
  };
  measure("weight_kg", "Weight", WEIGHT_KG_RANGE, "kg");
  measure("height_cm", "Height", HEIGHT_CM_RANGE, "cm");

  const text = (key: keyof typeof PROFILE_TEXT_MAX & keyof StudioProfileForm, label: string, required: boolean) => {
    const v = collapse(form[key]);
    if (!v) {
      if (required) errors[key] = `${label} is required`;
      return;
    }
    if (v.length > PROFILE_TEXT_MAX[key]) errors[key] = `${label} must be ${PROFILE_TEXT_MAX[key]} characters or fewer`;
  };
  text("institution", "School or workplace", req);
  text("previous_academy", "Previous academy", false);

  if (form.residence_area === RESIDENCE_OTHER) {
    const v = collapse(form.residence_other);
    if (!v) errors.residence_other = "Please type the area of residence";
    else if (v.length > PROFILE_TEXT_MAX.residence_area) {
      errors.residence_other = `Area of residence must be ${PROFILE_TEXT_MAX.residence_area} characters or fewer`;
    }
  } else if (req && !form.residence_area) {
    errors.residence_area = "Area of residence is required";
  }

  const channel = referralChannelOption(form.referral_source);
  if (!channel) {
    if (req) errors.referral_source = "Please choose how you heard about us";
  } else if (channel.detailRequired && !collapse(form.referral_detail)) {
    errors.referral_detail = "Please tell us where you heard about us";
  } else if (collapse(form.referral_detail).length > REFERRAL_DETAIL_MAX) {
    errors.referral_detail = `Must be ${REFERRAL_DETAIL_MAX} characters or fewer`;
  }

  if (rules.askProgram && req && !form.program_interest) {
    errors.program_interest = "Please choose the class you are registering for";
  }
  return errors;
}

/** Medical conditions / allergies: required by the studio, "None" when there are none. */
export function medicalNotesError(value: string, required = true): string | null {
  const v = collapse(value);
  if (!v) return required ? `Please fill in medical conditions or allergies — write "${MEDICAL_NONE}" if there are none` : null;
  if (v.length > PROFILE_TEXT_MAX.medical_notes) return `Medical notes must be ${PROFILE_TEXT_MAX.medical_notes} characters or fewer`;
  return null;
}

/** The studio's "Belt Level" answer: No Experience, or a belt of the person's division. */
export const BELT_LEVEL_NONE = "none";

/**
 * Belt Level choices for a child: "No Experience", then the belts that fit their age
 * (`beltColorsForPerson`): the IBJJF kids belts from their minimum age, and from 16
 * the adult belts (a 16–17-year-old child member is in the adult division). A child with no
 * date of birth yet is offered White only.
 */
export function beltLevelOptions(dateOfBirth: string | null | undefined): ProgramOption[] {
  return [
    { value: BELT_LEVEL_NONE, label: "No Experience" },
    ...beltColorsForPerson({ dateOfBirth, memberType: "child" }).map((b) => ({ value: b, label: beltName(b) })),
  ];
}

/**
 * A Belt Level answer after the date of birth changed: kept while it still fits, else `fallback`
 * (the form's starting answer). A pick the new age does not allow must not stay selected, or it
 * would be saved and the database would refuse it.
 */
export function fittingBeltLevel(value: string, dateOfBirth: string | null | undefined, fallback = ""): string {
  if (!value || value === BELT_LEVEL_NONE) return value;
  return beltLevelOptions(dateOfBirth).some((o) => o.value === value) ? value : fallback;
}

/** Whether a stored belt key is one of ours (importers and forms check before sending). */
export const isKnownBelt = (value: string): boolean => isBeltColor(value.trim().toLowerCase());

/** What a Belt Level answer stores: "No Experience" = a first-timer declaring white. */
export function beltLevelPayload(value: string): { first_time_bjj: boolean; declared_belt: string } {
  return value === BELT_LEVEL_NONE || !value
    ? { first_time_bjj: true, declared_belt: "white" }
    : { first_time_bjj: false, declared_belt: value };
}

/** A membership plan as the package picker needs it (membership_plans row). */
export interface PackagePlan {
  id: string;
  name: string;
  price: number;
  plan_type: string;
  sale_channel?: string | null;
  target_audience: string | null;
  class_access?: unknown;
  is_active?: boolean | null;
}

/**
 * The packages to offer for "Which class are you registering for?": active, not a free
 * trial, for the person's age group (`audience` from agePolicy - the database refuses a
 * mismatch too, plan_audience_problem) and -
 * - Visit (Drop-in): the Visit Passes sold to the public;
 * - a class: the monthly packages whose class access includes it (an empty list = every class);
 * - Private Class: none (the academy arranges it).
 */
export function packagesForProgram(plans: ReadonlyArray<PackagePlan>, program: string, audience: "adults" | "kids"): PackagePlan[] {
  if (!program || program === PROGRAM_PRIVATE) return [];
  return plans.filter((p) => {
    if (p.is_active === false || isAdminOnlyPlan(p)) return false;
    if (!planFitsAudience(p, audience)) return false;
    if (program === PROGRAM_DROP_IN) return isVisitPass(p);
    if (isVisitPass(p)) return false;
    const access = Array.isArray(p.class_access) ? (p.class_access as string[]) : [];
    return access.length === 0 || access.includes(program);
  });
}
