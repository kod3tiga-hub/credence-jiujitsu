// Row rules for bulk-import-members - Add Member (mode "single") and Import
// Legacy Members (mode "import").
//
// MemberImportDialog.tsx repeats the same checks for instant feedback; the dialog is a
// convenience, this is the gate.

export type ImportMode = "single" | "import";

/** The importer's no-inbox addresses (src/lib/placeholderEmail.ts). */
export const PLACEHOLDER_DOMAIN = "@legacy.credence.local";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// users.belt_rank CHECK allows kids colors too, but an imported account is an adult one.
const ALLOWED_BELTS = new Set(["white", "blue", "purple", "brown", "black", "coral", "red"]);
const GENDERS = new Set(["male", "female"]);
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const EARLIEST_BIRTH_DATE = "1900-01-01";

// Under 18 a person is a child member of a guardian, never an own account. Same 18
// as LEGAL_ADULT_AGE (src/lib/agePolicy.ts) and handle_new_user.
export const MIN_ACCOUNT_AGE = 18;
export const UNDER_18_REASON =
  "Under 18 — add them as a child of their guardian (Members → Add Child Member), not as their own account";

/** Whole years from `from` to `to`, both YYYY-MM-DD. */
const yearsBetween = (from: string, to: string) => {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  return ty - fy - (tm < fm || (tm === fm && td < fd) ? 1 : 0);
};

/** Same result as src/lib/sanitize.ts sanitizeText(): plain text, whitespace collapsed. */
export const sanitizeText = (value: string) =>
  value.replace(/<[^>]*>/g, "").trim().replace(/\s+/g, " ");

export const isRealYmd = (value: string) => {
  if (!YMD.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

/**
 * The rest of the studio's registration form. All optional on an import - the same limits as the
 * database and src/lib/memberProfileFields.ts.
 */
export interface StudioDetails {
  weight_kg: number | null;
  height_cm: number | null;
  institution: string | null;
  residence_area: string | null;
  previous_academy: string | null;
  referral_source: string | null;
  /** A class id, 'drop_in' or 'private' - resolved from the sheet's answer by the dialog. */
  program_interest: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  medical_notes: string | null;
}

export interface CleanRow extends StudioDetails {
  full_name: string;
  email: string | null;
  phone: string | null;
  gender: string | null;
  date_of_birth: string | null;
  belt_rank: string;
  belt_stripes: number;
  joined_at: string;
}

export type RowCheck = { ok: true; row: CleanRow } | { ok: false; reason: string };

const text = (value: unknown) => (typeof value === "string" ? value : value == null ? "" : String(value));

const PROGRAM = /^(drop_in|private|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/** Weight / height: "67,5" or 67.5; empty → null. */
const measure = (value: unknown, min: number, max: number, label: string, unit: string): number | null | string => {
  const raw = text(value).trim().replace(",", ".");
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) return `${label} must be between ${min} and ${max} ${unit}`;
  return Math.round(n * 10) / 10;
};

const capped = (value: unknown, max: number, label: string): string | null | { error: string } => {
  const v = sanitizeText(text(value));
  if (!v) return null;
  return v.length > max ? { error: `${label} must be ${max} characters or fewer` } : v;
};

/** The studio fields of a row, or the first problem with them. */
export function studioDetails(r: Record<string, unknown>): { ok: true; details: StudioDetails } | { ok: false; reason: string } {
  const weight = measure(r.weight_kg, 5, 300, "Weight", "kg");
  if (typeof weight === "string") return { ok: false, reason: weight };
  const height = measure(r.height_cm, 50, 250, "Height", "cm");
  if (typeof height === "string") return { ok: false, reason: height };
  const fields: [keyof StudioDetails, number, string][] = [
    ["institution", 120, "School or workplace"],
    ["residence_area", 120, "Area of residence"],
    ["previous_academy", 120, "Previous academy"],
    ["referral_source", 200, "How they heard about us"],
    ["emergency_contact_name", 100, "Emergency contact name"],
    ["emergency_contact_phone", 30, "Emergency contact number"],
    ["medical_notes", 1000, "Medical notes"],
  ];
  const out: Partial<StudioDetails> = { weight_kg: weight, height_cm: height };
  for (const [key, max, label] of fields) {
    const v = capped(r[key], max, label);
    if (v && typeof v === "object") return { ok: false, reason: v.error };
    (out as Record<string, unknown>)[key] = v;
  }
  const program = text(r.program_interest).trim().toLowerCase();
  out.program_interest = program && PROGRAM.test(program) ? program : null;
  return { ok: true, details: out as StudioDetails };
}

/**
 * Validates and normalizes one submitted row. `today` is the Asia/Jakarta date
 * (YYYY-MM-DD) - a birth date after it is refused.
 */
export function validateRow(raw: unknown, mode: ImportMode, today: string): RowCheck {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;

  const fullName = sanitizeText(text(r.full_name));
  if (!fullName) return { ok: false, reason: "Name is required" };
  if (fullName.length < 2 || fullName.length > 100) {
    return { ok: false, reason: "Name must be 2–100 characters" };
  }

  const email = text(r.email).trim().toLowerCase();
  if (!email) {
    if (mode === "single") return { ok: false, reason: "Email is required so the member can sign in" };
  } else {
    if (!EMAIL_PATTERN.test(email) || email.length > 254) return { ok: false, reason: "That email is not valid" };
    if (email.endsWith(PLACEHOLDER_DOMAIN)) {
      return {
        ok: false,
        reason: mode === "single"
          ? "Use the member's real email address — a placeholder can never receive a reset link"
          : "Leave the email empty instead of typing a placeholder address",
      };
    }
  }

  const phone = text(r.phone).trim();
  if (phone) {
    const digits = phone.replace(/\D/g, "").length;
    if (phone.length > 30 || digits < 8 || digits > 15) return { ok: false, reason: "Phone number is not valid" };
  }

  const gender = text(r.gender).trim().toLowerCase();
  if (gender && !GENDERS.has(gender)) return { ok: false, reason: "Gender must be male or female" };

  const dob = text(r.date_of_birth).trim();
  if (dob && (!isRealYmd(dob) || dob < EARLIEST_BIRTH_DATE || dob > today)) {
    return { ok: false, reason: "Date of birth must be a real date (YYYY-MM-DD), not in the future" };
  }
  if (dob && yearsBetween(dob, today) < MIN_ACCOUNT_AGE) return { ok: false, reason: UNDER_18_REASON };

  const joinedAt = text(r.joined_at).trim();
  if (!isRealYmd(joinedAt)) return { ok: false, reason: "Joined date must use the YYYY-MM-DD format" };

  const belt = text(r.belt_rank).trim().toLowerCase();
  const stripes = Number(r.belt_stripes);

  const studio = studioDetails(r);
  if (!studio.ok) return { ok: false, reason: studio.reason };

  return {
    ok: true,
    row: {
      ...studio.details,
      full_name: fullName,
      email: email || null,
      phone: phone || null,
      gender: gender || null,
      date_of_birth: dob || null,
      belt_rank: ALLOWED_BELTS.has(belt) ? belt : "white",
      belt_stripes: Number.isInteger(stripes) && stripes >= 0 && stripes <= 4 ? stripes : 0,
      joined_at: joinedAt,
    },
  };
}

// Children (a parent's email and the child's name on the studio's sheet)

// The 13 IBJJF kids belts with the youngest age that may wear each, and the adult belts.
// The same table as BELT_META in src/lib/beltUtils.ts and belt_fit_refusal in the database.
// White fits anyone.
export const KIDS_BELT_MIN_AGE: Record<string, number> = {
  white: 0,
  grey_white: 4, grey: 4, grey_black: 4,
  yellow_white: 7, yellow: 7, yellow_black: 7,
  orange_white: 10, orange: 10, orange_black: 10,
  green_white: 13, green: 13, green_black: 13,
};
const ADULT_BELTS = new Set(["white", "blue", "purple", "brown", "black"]);
/** Under 16 a belt must be a kids belt old enough for them; from 16 an adult belt. */
const beltFitsChild = (belt: string, age: number) =>
  age < 16 ? (KIDS_BELT_MIN_AGE[belt] ?? Infinity) <= age : ADULT_BELTS.has(belt);

export interface CleanChildRow extends StudioDetails {
  full_name: string;
  gender: string | null;
  date_of_birth: string;
  belt_rank: string;
  belt_stripes: number;
  first_time_bjj: boolean;
  joined_at: string;
  /** Confidential comfort note (coaches only). */
  support_notes: string | null;
}

export type ChildCheck = { ok: true; row: CleanChildRow } | { ok: false; reason: string };

export const CHILD_NEEDS_DOB = "A child needs a date of birth";
export const CHILD_NEEDS_GENDER = "A child needs a gender (male or female)";
export const CHILD_IS_ADULT = "18 or older — import them as their own account";

/**
 * A child member (under 18) imported under a guardian account. The belt set follows the
 * program line: kids belts under 16 (from each belt's IBJJF minimum age), adult belts from 16
 * (src/lib/agePolicy.ts). A belt that does not fit becomes White, as an unknown one does.
 */
export function validateChildRow(raw: unknown, today: string): ChildCheck {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const fullName = sanitizeText(text(r.full_name));
  if (!fullName) return { ok: false, reason: "Name is required" };
  if (fullName.length < 2 || fullName.length > 100) return { ok: false, reason: "Name must be 2–100 characters" };

  const dob = text(r.date_of_birth).trim();
  if (!dob) return { ok: false, reason: CHILD_NEEDS_DOB };
  if (!isRealYmd(dob) || dob < EARLIEST_BIRTH_DATE || dob > today) {
    return { ok: false, reason: "Date of birth must be a real date (YYYY-MM-DD), not in the future" };
  }
  const age = yearsBetween(dob, today);
  if (age >= MIN_ACCOUNT_AGE) return { ok: false, reason: CHILD_IS_ADULT };

  const gender = text(r.gender).trim().toLowerCase();
  if (!gender) return { ok: false, reason: CHILD_NEEDS_GENDER };
  if (!GENDERS.has(gender)) return { ok: false, reason: "Gender must be male or female" };

  const joinedAt = text(r.joined_at).trim();
  if (!isRealYmd(joinedAt)) return { ok: false, reason: "Joined date must use the YYYY-MM-DD format" };

  const studio = studioDetails(r);
  if (!studio.ok) return { ok: false, reason: studio.reason };
  const support = capped(r.support_notes, 1000, "Comfort note");
  if (support && typeof support === "object") return { ok: false, reason: support.error };

  const belt = text(r.belt_rank).trim().toLowerCase();
  const stripes = Number(r.belt_stripes);
  return {
    ok: true,
    row: {
      ...studio.details,
      full_name: fullName,
      gender: gender || null,
      date_of_birth: dob,
      belt_rank: beltFitsChild(belt, age) ? belt : "white",
      belt_stripes: Number.isInteger(stripes) && stripes >= 0 && stripes <= 4 ? stripes : 0,
      first_time_bjj: r.first_time_bjj === true,
      joined_at: joinedAt,
      support_notes: (support as string | null) ?? null,
    },
  };
}
