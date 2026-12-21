// The studio's registration sheet (a Google Form export) → import families.
//
// MemberImportDialog reads the .xlsx/.csv into a table of cells; this module turns it into rows
// and groups them:
//  - a row aged 18+ (or with no birth date, unless it looks like a child) is an account;
//  - a row under 18 is a CHILD of the account with the same email - the parent's address, the
//    child's name ("Full Name (for kids: write kid's name)");
//  - a child whose parent has no row of their own gets a guardian account made from the
//    "Parent/Guardian Name" column, that email and that phone. The server checks everything again
//    (bulk-import-members/validateRow.ts).

import { LEGAL_ADULT_AGE } from "@/lib/agePolicy";
import { KIDS_BELT_COLORS, beltFitRefusal, beltName, findBeltInText, isBeltColor, isKidsOnlyBelt } from "@/lib/beltUtils";
import {
  BELT_LEVEL_NONE, HEIGHT_CM_RANGE, normalizeReferral, normalizeResidenceArea, parseReferral, PROFILE_TEXT_MAX,
  PROGRAM_DROP_IN, PROGRAM_PRIVATE, REFERRAL_CHANNELS, RESIDENCE_AREAS, WEIGHT_KG_RANGE,
} from "@/lib/memberProfileFields";
import { isPlaceholderEmail } from "@/lib/placeholderEmail";

export type SheetField =
  | "email" | "full_name" | "phone" | "date_of_birth" | "gender"
  | "weight_kg" | "height_cm" | "institution" | "residence_area" | "previous_academy"
  | "belt_level" | "belt_stripes" | "referral_source" | "program"
  | "emergency_contact_name" | "emergency_contact_phone" | "medical_notes"
  | "guardian_name" | "support_notes" | "joined_at";

/** "Full Name (for kids: write kid's name)" → "full_name_for_kids_write_kid_s_name". */
export const normalizeHeader = (h: string) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

/**
 * The column a header holds. Matches the studio's Google Form wording, the CSV
 * template names and their Indonesian equivalents. Order matters: the specific rules
 * (emergency contact number, parent/guardian name) come before the general ones.
 */
export function sheetFieldFor(header: string): SheetField | null {
  const h = normalizeHeader(header);
  if (!h) return null;
  const has = (...parts: string[]) => parts.some((p) => h.includes(p));
  if (has("emergency") && has("number", "phone", "no_hp", "telepon")) return "emergency_contact_phone";
  if (has("emergency")) return "emergency_contact_name";
  if (has("parent", "guardian", "orang_tua", "wali")) return "guardian_name";
  if (has("feel_comfortable", "comfortable", "sensory", "anything_we_should_know")) return "support_notes";
  if (has("medical", "allerg", "alergi", "riwayat_penyakit")) return "medical_notes";
  if (has("previous", "academy", "gym_sebelum")) return "previous_academy";
  if (has("hear_about", "how_did_you", "referral", "tahu_dari")) return "referral_source";
  if (has("which_class", "registering_for", "program", "kelas")) return "program";
  if (has("institution", "school", "workplace", "sekolah", "kantor", "pekerjaan")) return "institution";
  if (has("area_of_residence", "residence", "domisili", "tempat_tinggal", "alamat")) return "residence_area";
  if (has("weight", "berat")) return "weight_kg";
  if (has("height", "tinggi")) return "height_cm";
  if (has("stripe", "strip")) return "belt_stripes";
  if (has("belt", "sabuk")) return "belt_level";
  if (has("email", "surel")) return "email";
  if (has("date_of_birth", "dob", "birth", "tanggal_lahir", "tgl_lahir")) return "date_of_birth";
  if (has("gender", "kelamin", "sex")) return "gender";
  if (has("mobile", "phone", "whatsapp", "no_hp", "telepon", "telp", "hp")) return "phone";
  if (has("timestamp", "joined", "member_since", "bergabung", "registered")) return "joined_at";
  if (has("full_name", "name", "nama")) return "full_name";
  return null;
}

const ymd = (y: number, m: number, d: number): string | null => {
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
};

/**
 * A date as the sheet holds it → YYYY-MM-DD, or null. Accepts a Date (an Excel date cell),
 * an Excel serial number, ISO "1995-04-12", and "12/04/1995" / "12-04-1995" - read DAY
 * first (the studio's form is Indonesian), unless the first number cannot be a day of the
 * month's day-first reading (then month first, as Google Forms in English writes it).
 * A trailing time ("10/3/2026 14:22:05", the form's Timestamp) is ignored.
 */
export function parseSheetDate(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return ymd(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate());
  }
  if (typeof value === "number" && Number.isFinite(value) && value > 1000 && value < 80000) {
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000);
    return dt.toISOString().slice(0, 10);
  }
  const s = String(value ?? "").trim().split(/[ T]/)[0];
  if (!s) return null;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(s);
  if (m) {
    let y = +m[3];
    if (y < 100) y += y > 30 ? 1900 : 2000;
    const a = +m[1];
    const b = +m[2];
    return a > 12 || b <= 12 ? ymd(y, b, a) : ymd(y, a, b);
  }
  return null;
}

export const parseGender = (v: string): string => {
  const s = v.trim().toLowerCase();
  if (["male", "m", "laki-laki", "laki laki", "laki", "pria", "l"].includes(s)) return "male";
  if (["female", "f", "perempuan", "wanita", "p"].includes(s)) return "female";
  return "";
};

/** Senior coaches' belts, not part of the 17 (they are adult-only). */
const SENIOR_BELTS = ["coral", "red"];

/**
 * "No Experience" → a first-timer on white; "Grey" → grey; "Grey/White" → the IBJJF bar belt
 * `grey_white`; anything else → white, with `recognized: false` so the preview can say the cell
 * was not understood.
 */
export function parseBeltLevel(v: string): { belt: string; firstTime: boolean; level: string; recognized: boolean } {
  const s = v.trim().toLowerCase();
  if (!s || /no.?experience|belum|none|beginner|pemula/.test(s)) return { belt: "white", firstTime: true, level: BELT_LEVEL_NONE, recognized: true };
  const found: string | null = findBeltInText(s) ?? SENIOR_BELTS.find((b) => s.includes(b)) ?? null;
  const belt = found ?? "white";
  return { belt, firstTime: false, level: belt, recognized: !!found };
}

/** WhatsApp numbers as the academy uses them: 62…, digits only ("0812…" → "62812…"). */
export function normalizePhone(v: string): string {
  const d = v.replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("62")) return d;
  if (d.startsWith("0")) return `62${d.slice(1)}`;
  if (d.startsWith("8")) return `62${d}`;
  return d;
}

const words = (s: string) => s.toLowerCase().replace(/[^a-z ]+/g, " ").split(/\s+/).filter(Boolean)
  .map((w) => w.replace(/s$/, ""));

const editDistance = (a: string, b: string) => {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
};

const GENERIC = new Set(["adult", "class", "clas", "age", "only", "little", "the", "level"]);

/**
 * "Which class are you registering for?" → a class id, 'drop_in', 'private', or null.
 * Matches the live class names loosely - the form says "Adult All Levels", "Toodlers
 * (age 5-7)" (sic), "Girls Class (Little Girls only class age 5-7)"; the class list says
 * "All Level", "Toddlers", "Girls Class".
 */
export function resolveProgram(answer: string, classes: ReadonlyArray<{ id: string; name: string }>): string | null {
  const a = answer.trim().toLowerCase();
  if (!a) return null;
  if (/visit|drop.?in/.test(a)) return PROGRAM_DROP_IN;
  if (/private/.test(a)) return PROGRAM_PRIVATE;
  const answerWords = words(a.replace(/\(.*?\)/g, " "));
  let best: { id: string; score: number } | null = null;
  for (const c of classes) {
    const classWords = words(c.name).filter((w) => !GENERIC.has(w) || words(c.name).length === 1);
    const key = classWords.length ? classWords : words(c.name);
    const hits = key.filter((cw) => answerWords.some((aw) => aw === cw || (cw.length > 4 && editDistance(aw, cw) <= 2))).length;
    const score = hits / key.length;
    if (score > 0 && (!best || score > best.score)) best = { id: c.id, score };
  }
  return best && best.score >= 0.5 ? best.id : null;
}

export interface SheetRow {
  /** 1-based line in the sheet (the header is line 1). */
  line: number;
  values: Partial<Record<SheetField, string>>;
  /** Cells that are dates in the sheet, kept as read (a Date or Excel serial). */
  dates: Partial<Record<"date_of_birth" | "joined_at", unknown>>;
  /** Every cell as text, by column index - what the preview shows (a date cell as DD/MM/YYYY). */
  cells: string[];
}

/** A column the importer reads: its index in the sheet, its header as written, its field. */
export interface SheetColumn {
  index: number;
  label: string;
  field: SheetField;
}

const DATE_FIELDS = new Set<SheetField>(["date_of_birth", "joined_at"]);

/** The first row is the header; empty rows are skipped. */
export function rowsFromTable(table: unknown[][]): {
  rows: SheetRow[]; columns: SheetColumn[]; header: string[]; recognized: string[]; ignored: string[];
} {
  const [header = [], ...body] = table;
  const fields = header.map((h) => sheetFieldFor(String(h ?? "")));
  const recognized: string[] = [];
  const ignored: string[] = [];
  const columns: SheetColumn[] = [];
  header.forEach((h, i) => {
    const label = String(h ?? "").trim();
    if (!label) return;
    (fields[i] ? recognized : ignored).push(label);
    if (fields[i]) columns.push({ index: i, label, field: fields[i]! });
  });
  const rows: SheetRow[] = [];
  body.forEach((cells, idx) => {
    if (!cells || cells.every((c) => String(c ?? "").trim() === "")) return;
    const row: SheetRow = { line: idx + 2, values: {}, dates: {}, cells: [] };
    fields.forEach((f, i) => {
      const cell = cells[i];
      const isDateCell = cell instanceof Date || (typeof cell === "number" && !!f && DATE_FIELDS.has(f));
      const asDate = isDateCell ? parseSheetDate(cell) : null;
      row.cells[i] = asDate ? dmy(asDate) : isDateCell ? String(cell ?? "") : String(cell ?? "").trim();
      if (!f) return;
      if ((f === "date_of_birth" || f === "joined_at") && (cell instanceof Date || typeof cell === "number")) row.dates[f] = cell;
      const text = cell instanceof Date ? "" : String(cell ?? "").trim();
      if (text && !row.values[f]) row.values[f] = text;
    });
    rows.push(row);
  });
  return { rows, columns, header: header.map((h) => String(h ?? "").trim()), recognized, ignored };
}

/**
 * The column a mark belongs on: the one the value was read from (the first non-empty
 * column of that field), else the first column of that field, else none (the mark is
 * shown beside the row instead).
 */
export function columnForIssue(row: SheetRow, columns: SheetColumn[], field: SheetField): number | null {
  const ofField = columns.filter((c) => c.field === field);
  return (ofField.find((c) => (row.cells[c.index] ?? "").trim() !== "") ?? ofField[0])?.index ?? null;
}

/** One person to send (the server's account / child row shape). */
export interface ImportPerson {
  full_name: string;
  email?: string;
  phone?: string;
  gender?: string;
  date_of_birth?: string;
  belt_rank: string;
  belt_stripes: number;
  first_time_bjj?: boolean;
  joined_at: string;
  weight_kg?: string;
  height_cm?: string;
  institution?: string;
  residence_area?: string;
  previous_academy?: string;
  referral_source?: string;
  program_interest?: string;
  emergency_contact_name?: string;
  emergency_contact_phone?: string;
  medical_notes?: string;
  support_notes?: string;
}

export interface ImportFamily {
  /** The account: a person who trains, or a parent made from the guardian column. */
  account: ImportPerson;
  /** True when the account was made from "Parent/Guardian Name" (the parent has no row). */
  guardianOnly: boolean;
  /**
   * The account is already in the system: only its new kids are imported (the server
   * sees the email and attaches them to the existing account).
   */
  existingAccount: boolean;
  children: ImportPerson[];
  /** Sheet lines this family came from. */
  lines: number[];
}

/** A row the preview lists as left out, with the first reason. */
export interface SheetProblem {
  line: number;
  name: string;
  reason: string;
}

/**
 * A mark on one cell of the sheet.
 *  - `error` - a mistake: the row is left out until it is fixed.
 *  - `warning` - fixed automatically, losing nothing (an empty Joined Date takes the
 *    import window's date, as the template promises). The row is imported.
 *  - `note` - a check that could not run yet ("Belt will be checked once the date of
 *    birth is fixed"), so fixing a row never uncovers a new mistake on it.
 */
export interface CellIssue {
  field: SheetField;
  level: "error" | "warning" | "note";
  message: string;
}

/** What became of one line of the sheet. */
export interface SheetLineResult {
  line: number;
  /** The full name, or "(no name) email". */
  name: string;
  /** `already` = this person is already in the system: skipped, not imported again. */
  status: "account" | "child" | "left_out" | "already";
  /** A kid's account: the parent's own line, an existing account, or one made from the guardian column. */
  parent?: { name: string; line: number | null; existing: boolean };
  issues: CellIssue[];
  /**
   * What the import saves for this line, spelled out - the "Will be saved as" column. For
   * a left-out line, what it would save once fixed ("If fixed: …"), when that is knowable.
   */
  savedAs: string[];
}

/** People already in the system, for "Already imported - skipped" and clashes (fetchExistingMembers). */
export interface ExistingMembers {
  accounts: ReadonlyArray<{
    id: string; email: string | null; full_name: string | null; date_of_birth: string | null; phone: string | null;
    joined_at?: string | null;
  }>;
  /** Child members with the account ids of their guardians. */
  kids: ReadonlyArray<{ full_name: string | null; date_of_birth: string | null; guardian_ids: string[]; joined_at?: string | null }>;
}

/**
 * Signs that a row with no date of birth is a child. Without a date of birth a row would become an
 * adult account; when any of these is true it is a mistake instead. Adjust them here - nothing else
 * reads them.
 */
export const CHILD_SIGNALS = {
  /** The class answer (or the class it matched) names a kids' class. */
  className: /\b(kids?|toddlers?|toodlers?|teens?|anak|little)\b/i,
  /** The institution is a school for children: SD, TK, PAUD, SMP (+ SDN, SDIT, SMPN, TKIT…). */
  institution: /^(sd|tk|paud|smp)(n|it|s|k)?\b/i,
  /** Shorter than this (cm). */
  heightBelowCm: 140,
  /** Belts only kids wear: the 12 IBJJF kids belts that are not White. */
  kidsOnlyBelts: KIDS_BELT_COLORS.filter(isKidsOnlyBelt),
  // …and anything written in the kids-only "comfortable in class" column.
} as const;

const yearsOld = (dob: string, today: string) => {
  const [y, m, d] = dob.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
};

// The same limits as the server's validateRow() (supabase/functions/bulk-import-members/
// validateRow.ts) - a row that breaks one is marked here instead of failing after Import.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EARLIEST_BIRTH_DATE = "1900-01-01";
const NAME_MAX = 100;
const EMERGENCY_NAME_MAX = 100;
const NOTHING = /^(-|none|no|n\/?a|tidak|belum|tidak ada)$/i;

/** Same as the server's sanitizeText(): plain text, whitespace collapsed. */
const cleanText = (v: string) => v.replace(/<[^>]*>/g, "").trim().replace(/\s+/g, " ");
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** A belt key in words: "grey_white" → "Grey/White"; coral and red keep their own name. */
const beltLabelOf = (b: string) => (isBeltColor(b) ? beltName(b) : capitalize(b));
/** Names compared loosely: case, spaces and punctuation do not count. */
export const sameName = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && a.toLowerCase().replace(/[^a-z0-9]+/g, "") === b.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** "2025-01-12" → "12 Jan 2025". */
export function readableDate(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
/** "2025-01-12" → "12/01/2025", the template's format. */
export const dmy = (ymd: string) => ymd.split("-").reverse().join("/");

const phoneOk = (digits: string) => digits.length >= 8 && digits.length <= 15;

/** "67,5", "67 kg" → "67.5" / "67"; null when it is not a number. */
const parseMeasure = (v: string): string | null => {
  const raw = v.trim().toLowerCase().replace(/\s*(kgs?|cm)\.?$/, "").replace(",", ".");
  const n = Number(raw);
  return raw && Number.isFinite(n) ? String(Math.round(n * 10) / 10) : null;
};

/** Why a row with no date of birth looks like a child; empty when it does not. */
export function childSignals(v: Partial<Record<SheetField, string>>, className: string | null, belt: string | null): string[] {
  const out: string[] = [];
  const classText = className ?? v.program ?? "";
  if (classText && CHILD_SIGNALS.className.test(classText)) out.push(`class ${classText}`);
  if (v.institution && CHILD_SIGNALS.institution.test(v.institution.trim())) out.push(`school "${v.institution.trim()}"`);
  if (v.support_notes && !NOTHING.test(v.support_notes.trim())) out.push("the kids-only comfort note is filled in");
  const height = v.height_cm ? Number(parseMeasure(v.height_cm)) : NaN;
  if (Number.isFinite(height) && height < CHILD_SIGNALS.heightBelowCm) out.push(`${height} cm tall`);
  if (belt && (CHILD_SIGNALS.kidsOnlyBelts as readonly string[]).includes(belt)) out.push(`a ${beltLabelOf(belt)} belt`);
  return out;
}

/** "1 member, 1 kid, 1 new parent account (doesn't train)". */
export function describeTotals(t: { members: number; kids: number; parents: number }): string {
  const parts: string[] = [];
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  if (t.members) parts.push(plural(t.members, "member", "members"));
  if (t.kids) parts.push(plural(t.kids, "kid", "kids"));
  if (t.parents) parts.push(`${plural(t.parents, "new parent account", "new parent accounts")} (doesn't train)`);
  return parts.length ? parts.join(", ") : "nothing";
}

/**
 * Rows by outcome - the import window and the marked file's Summary count the same way.
 * `skipped` = rows the admin clicked Skip on (they have no result).
 */
export function countLines(results: Iterable<SheetLineResult>, skipped = 0) {
  const c = { ready: 0, fixed: 0, leftOut: 0, already: 0, skipped };
  for (const r of results) {
    if (r.status === "left_out") c.leftOut++;
    else if (r.status === "already") c.already++;
    else if (r.issues.some((i) => i.level === "warning")) c.fixed++;
    else c.ready++;
  }
  return c;
}

/** What `families` would create: members who train, kids, and parent accounts that do not train. */
export function importTotals(families: ImportFamily[]): { members: number; kids: number; parents: number } {
  let members = 0, kids = 0, parents = 0;
  for (const f of families) {
    kids += f.children.length;
    if (f.existingAccount) continue;
    if (f.guardianOnly) parents++;
    else members++;
  }
  return { members, kids, parents };
}

type Person = {
  row: SheetRow;
  result: SheetLineResult;
  person: ImportPerson;
  /** adult, kid, or unknown (a date of birth that cannot be read, or a child with none). */
  kind: "adult" | "kid" | "unknown";
  age: number | null;
  email: string;
  emailValid: boolean;
  phone: string;
  guardian: string;
  joinedFromWindow: boolean;
  details: string[];
};

/**
 * Rows → families, and what became of every line (`lines`) with the mistakes marked per
 * cell. `defaultJoinedAt` is used when a row has no Joined Date. `existing` (the people
 * already in the system) turns a row already imported into "Already imported - skipped"
 * and catches an email or phone that belongs to someone else.
 */
export function buildFamilies(
  rows: SheetRow[],
  opts: {
    today: string;
    defaultJoinedAt: string;
    classes: ReadonlyArray<{ id: string; name: string }>;
    existing?: ExistingMembers | null;
  },
): { families: ImportFamily[]; problems: SheetProblem[]; lines: SheetLineResult[] } {
  const people: Person[] = [];

  // 1. Every check that needs only the row itself
  for (const row of rows) {
    const v = row.values;
    const issues: CellIssue[] = [];
    const error = (field: SheetField, message: string) => issues.push({ field, level: "error", message });
    const details: string[] = [];

    const name = cleanText(v.full_name ?? "");
    if (!name) error("full_name", "No name — write the person's full name (on a kid's row, the kid's name)");
    else if (name.length < 2 || name.length > NAME_MAX) error("full_name", `Name must be 2–${NAME_MAX} characters`);

    const email = (v.email ?? "").trim().toLowerCase();
    const emailValid = !!email && EMAIL_RE.test(email) && email.length <= 254 && !isPlaceholderEmail(email);
    if (email && isPlaceholderEmail(email)) error("email", "Leave the email empty instead of typing a placeholder address");
    else if (email && !emailValid) error("email", "That email is not valid — write it like name@example.com");

    const phone = v.phone ? normalizePhone(v.phone) : "";
    if (v.phone && !phoneOk(phone)) error("phone", "Phone number is not valid — it needs 8 to 15 digits");
    else if (phone && phone !== v.phone.trim()) details.push(`Phone: ${phone}`);

    const emergencyPhone = v.emergency_contact_phone ? normalizePhone(v.emergency_contact_phone) : "";
    if (v.emergency_contact_phone && !phoneOk(emergencyPhone)) {
      error("emergency_contact_phone", "Emergency contact number is not valid — it needs 8 to 15 digits");
    }

    const gender = v.gender ? parseGender(v.gender) : "";
    if (v.gender && !gender) error("gender", "Write Male or Female, or leave it empty");

    // Dates: a date of birth that cannot be read leaves kid-or-adult unknown.
    const dobWritten = !!(v.date_of_birth || row.dates.date_of_birth);
    const dob = parseSheetDate(row.dates.date_of_birth ?? v.date_of_birth ?? "");
    let validDob: string | null = null;
    if (dobWritten && !dob) error("date_of_birth", "Unreadable date of birth — write it as DD/MM/YYYY");
    else if (dob && dob > opts.today) error("date_of_birth", "Date of birth is in the future — check the year");
    else if (dob && dob < EARLIEST_BIRTH_DATE) error("date_of_birth", "Date of birth must be after 1900 — check the year");
    else validDob = dob;
    const age = validDob ? yearsOld(validDob, opts.today) : null;

    const joinedWritten = !!(v.joined_at || row.dates.joined_at);
    const joined = parseSheetDate(row.dates.joined_at ?? v.joined_at ?? "");
    if (joinedWritten && !joined) error("joined_at", "Unreadable date — write the date they started training as DD/MM/YYYY");
    if (!joinedWritten) {
      issues.push({ field: "joined_at", level: "warning", message: `Empty — the import window's date (${dmy(opts.defaultJoinedAt)}) is used` });
      details.push(`Joined: ${dmy(opts.defaultJoinedAt)} (date from the import window)`);
    }

    const belt = parseBeltLevel(v.belt_level ?? "");
    if (v.belt_level && !belt.recognized) {
      error("belt_level", "Belt not recognised — pick one from the list (No Experience, White, Grey/White, Grey, Grey/Black, Yellow/White, Yellow, Yellow/Black, Orange/White, Orange, Orange/Black, Green/White, Green, Green/Black, Blue, Purple, Brown or Black)");
    }
    const beltKnown = v.belt_level && belt.recognized && !belt.firstTime ? belt.belt : null;

    let stripes = 0;
    if (v.belt_stripes) {
      const n = Number(v.belt_stripes.trim());
      if (!Number.isInteger(n) || n < 0 || n > 4) error("belt_stripes", "Stripes must be a whole number from 0 to 4");
      else stripes = n;
    }

    const program = v.program ? resolveProgram(v.program, opts.classes) : null;
    const className = program ? opts.classes.find((c) => c.id === program)?.name
      ?? (program === PROGRAM_DROP_IN ? "Visit (Drop-in)" : program === PROGRAM_PRIVATE ? "Private Class" : null) : null;
    if (v.program && !program) error("program", "Not in the class list — pick a class from the list, Visit (Drop-in) or Private Class");
    else if (className) details.push(`Class: ${className}`);

    const measure = (field: "weight_kg" | "height_cm", label: string, range: { min: number; max: number }, unit: string) => {
      if (!v[field]) return undefined;
      const n = parseMeasure(v[field]!);
      if (n === null || Number(n) < range.min || Number(n) > range.max) {
        error(field, `${label} must be a number between ${range.min} and ${range.max} ${unit}`);
        return undefined;
      }
      return n;
    };
    const weight = measure("weight_kg", "Weight", WEIGHT_KG_RANGE, "kg");
    const height = measure("height_cm", "Height", HEIGHT_CM_RANGE, "cm");

    const capped = (field: SheetField, max: number, label: string) => {
      const value = v[field];
      if (value && cleanText(value).length > max) error(field, `${label} must be ${max} characters or fewer`);
    };
    capped("institution", PROFILE_TEXT_MAX.institution, "School or workplace");
    const previous = v.previous_academy && !NOTHING.test(v.previous_academy.trim()) ? v.previous_academy : undefined;
    if (previous) capped("previous_academy", PROFILE_TEXT_MAX.previous_academy, "Previous academy");
    capped("emergency_contact_name", EMERGENCY_NAME_MAX, "Emergency contact name");
    capped("medical_notes", PROFILE_TEXT_MAX.medical_notes, "Medical notes");
    capped("support_notes", PROFILE_TEXT_MAX.support_notes, "Comfort note");

    const area = normalizeResidenceArea(v.residence_area);
    if (area) details.push(area === cleanText(v.residence_area ?? "") && !RESIDENCE_AREAS.some((a) => a.value === area)
      ? `Area: ${area} (kept as written)`
      : `Area: ${area}`);
    const referral = normalizeReferral(v.referral_source);
    if (referral) {
      const { channel, detail } = parseReferral(referral);
      const label = REFERRAL_CHANNELS.find((c) => c.value === channel)?.label ?? channel;
      details.push(channel === "other" ? `Heard via: Other (answer kept: "${detail}")` : `Heard via: ${label}`);
    }

    const guardianWritten = cleanText(v.guardian_name ?? "");
    const guardianName = NOTHING.test(guardianWritten) ? "" : guardianWritten;

    // Kid or adult. With no date of birth the row is an adult - unless it looks like a child.
    let kind: Person["kind"];
    if (dobWritten && !validDob) kind = "unknown";
    else if (validDob) kind = age! < LEGAL_ADULT_AGE ? "kid" : "adult";
    else {
      const signs = childSignals(v, className, beltKnown);
      if (signs.length) {
        error("date_of_birth", `Looks like a child (${signs.join(", ")}) — add the date of birth`);
        if (!email) error("email", "Looks like a child — add the parent's email");
        if (!guardianName) error("guardian_name", "Looks like a child — add the parent's name (not needed if the parent has a row of their own in this file)");
        kind = "unknown";
      } else kind = "adult";
    }
    // A date of birth that cannot be read: if the row looks like a kid's, say now what a kid also needs.
    if (dobWritten && !validDob && childSignals(v, className, beltKnown).length) {
      if (!email) issues.push({ field: "email", level: "note", message: "If this is a kid, the parent's email is needed too" });
      if (!guardianName) issues.push({ field: "guardian_name", level: "note", message: "If this is a kid, the parent's name is needed too (unless the parent has a row of their own)" });
    }

    // A child needs a gender as well as a date of birth; an adult's stays optional.
    if (kind === "kid" && !gender && !(v.gender && !gender)) error("gender", "A child needs a gender — write Male or Female");

    // Belt rules depend on the age; wait for a date of birth that can be read.
    if (beltKnown && beltKnown !== "white") {
      if (kind === "unknown") {
        issues.push({ field: "belt_level", level: "note", message: "Belt will be checked once the date of birth is fixed" });
      } else {
        // The database's rule (belt_fit_refusal): no adult belt under 16, the IBJJF minimum age of each kids belt.
        const refusal = beltFitRefusal(beltKnown, validDob, { name, isChildMember: kind === "kid", onYmd: opts.today });
        if (refusal) error("belt_level", refusal);
      }
    }

    if (!issues.some((i) => i.level === "error" && (i.field === "belt_level" || i.field === "belt_stripes"))) {
      const beltTitle = belt.firstTime ? (v.belt_level ? "No experience (White)" : "White (none given)") : beltLabelOf(beltKnown ?? "white");
      details.unshift(`Belt: ${beltTitle}${stripes ? `, ${stripes} ${stripes === 1 ? "stripe" : "stripes"}` : ""}`);
    }

    const person: ImportPerson = {
      full_name: name,
      email: email || undefined,
      phone: phone && phoneOk(phone) ? phone : undefined,
      gender: gender || undefined,
      date_of_birth: validDob ?? undefined,
      belt_rank: beltKnown ?? "white",
      belt_stripes: stripes,
      first_time_bjj: belt.firstTime,
      joined_at: joined ?? opts.defaultJoinedAt,
      weight_kg: weight,
      height_cm: height,
      institution: v.institution,
      residence_area: area ?? undefined,
      previous_academy: previous,
      referral_source: referral ?? undefined,
      program_interest: program ?? undefined,
      emergency_contact_name: v.emergency_contact_name,
      emergency_contact_phone: emergencyPhone && phoneOk(emergencyPhone) ? emergencyPhone : undefined,
      medical_notes: v.medical_notes,
      support_notes: v.support_notes,
    };
    people.push({
      row,
      result: {
        line: row.line,
        name: name || (email ? `(no name) ${email}` : `(no name) line ${row.line}`),
        status: "account",
        issues,
        savedAs: [],
      },
      person,
      kind,
      age,
      email,
      emailValid,
      phone: person.phone ?? "",
      guardian: guardianName,
      joinedFromWindow: !joinedWritten,
      details,
    });
  }

  const hasError = (p: Person) => p.result.issues.some((i) => i.level === "error");
  const mistake = (p: Person, field: SheetField, message: string) => p.result.issues.push({ field, level: "error", message });

  /** Fields compared when two rows look like the same person (`a` = this row, `b` = the other). */
  const differences = (a: Person, b: Person): { field: SheetField; text: string }[] => {
    const out: { field: SheetField; text: string }[] = [];
    const cmp = (field: SheetField, label: string, x?: string, y?: string, show: (s: string) => string = (s) => s) => {
      if (x && y && x !== y) out.push({ field, text: `${label} differ (${show(x)} here, ${show(y)} on line ${b.row.line})` });
    };
    cmp("joined_at", "Joined dates", a.person.joined_at, b.person.joined_at, readableDate);
    cmp("date_of_birth", "Dates of birth", a.person.date_of_birth, b.person.date_of_birth, readableDate);
    cmp("email", "Emails", a.email, b.email);
    cmp("phone", "Phone numbers", a.phone, b.phone);
    cmp("gender", "Genders", a.person.gender, b.person.gender, capitalize);
    cmp("belt_level", "Belts", a.person.belt_rank, b.person.belt_rank, beltLabelOf);
    cmp("belt_stripes", "Stripes", String(a.person.belt_stripes), String(b.person.belt_stripes));
    return out;
  };
  /**
   * Two rows for the same person. Identical → the later row is the mistake ("delete one").
   * Conflicting → BOTH rows are held back: importing either could save the wrong value, and
   * once one is in, the other would only be skipped as already imported.
   */
  const markSamePerson = (p: Person, earlier: Person, who: "person" | "kid") => {
    const diffs = differences(p, earlier);
    if (!diffs.length) {
      mistake(p, "full_name", `Looks like the same ${who} as line ${earlier.row.line} — delete one of the two rows`);
      return;
    }
    mistake(p, diffs[0].field, `Looks like the same ${who} as line ${earlier.row.line}. ${diffs[0].text} — keep the row with the right one and delete the other`);
    const back = differences(earlier, p)[0];
    mistake(earlier, back.field, `Looks like the same ${who} as line ${p.row.line}. ${back.text} — check before importing: keep the row with the right one and delete the other`);
  };

  // 2. Adults: the same person twice, and an email or phone two accounts cannot share
  const adults = people.filter((p) => p.kind === "adult");
  adults.forEach((p, i) => {
    const earlier = adults.slice(0, i);
    const twin = earlier.find((e) => sameName(e.person.full_name, p.person.full_name) && (
      (p.emailValid && e.email === p.email)
      || (p.phone && e.phone === p.phone)
      || (p.person.date_of_birth && e.person.date_of_birth === p.person.date_of_birth)));
    if (twin) {
      markSamePerson(p, twin, "person");
      return;
    }
    const sameEmail = p.emailValid ? earlier.find((e) => e.email === p.email) : undefined;
    if (sameEmail) {
      mistake(p, "email", `Same email as line ${sameEmail.row.line} (${sameEmail.person.full_name || "no name"}) — each account needs its own email; only a kid's row uses the parent's email`);
      return;
    }
    const samePhone = p.phone ? earlier.find((e) => e.phone === p.phone) : undefined;
    if (samePhone) {
      mistake(p, "phone", `Same phone number as line ${samePhone.row.line} (${samePhone.person.full_name || "no name"}) — each account needs its own number; leave it empty on one of them`);
    }
  });

  // 3. The system: already imported, or an email / phone that belongs to someone else
  const existing = opts.existing;
  const byEmail = new Map<string, ExistingMembers["accounts"][number]>();
  const byPhone = new Map<string, ExistingMembers["accounts"][number]>();
  for (const a of existing?.accounts ?? []) {
    if (a.email) byEmail.set(a.email.trim().toLowerCase(), a);
    const digits = a.phone ? normalizePhone(a.phone) : "";
    if (digits && !byPhone.has(digits)) byPhone.set(digits, a);
  }
  const alreadyIn = new Set<Person>();
  /** A row already in the system that says something else: a note, since the import will not change it. */
  const compareWithSystem = (p: Person, system: { joined_at?: string | null; date_of_birth: string | null }) => {
    const note = (field: SheetField, label: string, there: string, here: string) => p.result.issues.push({
      field, level: "note",
      message: `Already in the system with ${label} ${readableDate(there)} — this row says ${readableDate(here)}. Importing does not change it; if this row is right, edit the member in the admin panel`,
    });
    if (!p.joinedFromWindow && system.joined_at && system.joined_at.slice(0, 10) !== p.person.joined_at) {
      note("joined_at", "joined date", system.joined_at.slice(0, 10), p.person.joined_at);
    }
    if (system.date_of_birth && p.person.date_of_birth && system.date_of_birth !== p.person.date_of_birth) {
      note("date_of_birth", "date of birth", system.date_of_birth, p.person.date_of_birth);
    }
  };
  for (const p of adults) {
    if (hasError(p) || !existing) continue;
    const byMail = p.emailValid ? byEmail.get(p.email) : undefined;
    if (byMail) {
      if (sameName(byMail.full_name, p.person.full_name)) { alreadyIn.add(p); compareWithSystem(p, byMail); }
      else mistake(p, "email", `This email already belongs to ${byMail.full_name || "another account"} — use the member's own email, or leave it empty`);
      continue;
    }
    const byTel = p.phone ? byPhone.get(p.phone) : undefined;
    if (byTel) {
      if (sameName(byTel.full_name, p.person.full_name)) { alreadyIn.add(p); compareWithSystem(p, byTel); }
      else mistake(p, "phone", `This phone number already belongs to ${byTel.full_name || "another account"} — check the number, or leave it empty`);
      continue;
    }
    const byNameDob = p.person.date_of_birth
      ? existing.accounts.find((a) => sameName(a.full_name, p.person.full_name) && a.date_of_birth === p.person.date_of_birth)
      : undefined;
    if (byNameDob) { alreadyIn.add(p); compareWithSystem(p, byNameDob); }
  }

  // 4. Kids: linked to the parent by email
  const parentRow = new Map<string, Person>();
  for (const p of adults) if (p.emailValid && !parentRow.has(p.email)) parentRow.set(p.email, p);
  const kids = people.filter((p) => p.kind === "kid");
  type KidLink = { parentName: string; parentLine: number | null; existingId: string | null; parentEmail: string };
  const links = new Map<Person, KidLink>();
  const newParents = new Map<string, Person>(); // email → the kid row the guardian-only parent is made from
  kids.forEach((p, i) => {
    if (!p.emailValid) {
      if (!p.email) mistake(p, "email", "A kid needs the parent's email — write the parent's email on the kid's row");
      // Without an email the parent cannot be found yet; ask for the name now so fixing the email uncovers nothing new.
      if (!p.guardian) mistake(p, "guardian_name", "Add the parent's name — needed unless the parent has a row of their own in this file");
      return;
    }
    const twin = kids.slice(0, i).find((e) => sameName(e.person.full_name, p.person.full_name)
      && (e.email === p.email || e.person.date_of_birth === p.person.date_of_birth));
    if (twin) {
      markSamePerson(p, twin, "kid");
      return;
    }
    const parent = parentRow.get(p.email);
    if (parent) {
      if (hasError(parent)) mistake(p, "email", `The parent's row (line ${parent.row.line}) has a mistake — fix it first`);
      else links.set(p, { parentName: parent.person.full_name, parentLine: parent.row.line, existingId: null, parentEmail: p.email });
      return;
    }
    const account = byEmail.get(p.email);
    if (account) {
      links.set(p, { parentName: account.full_name || p.guardian || "the existing account", parentLine: null, existingId: account.id, parentEmail: p.email });
      return;
    }
    if (!p.guardian) {
      mistake(p, "guardian_name", "Add the parent's name in Parent/Guardian Name — the parent has no row of their own");
      return;
    }
    if (p.guardian.length < 2 || p.guardian.length > NAME_MAX) {
      mistake(p, "guardian_name", `The parent's name must be 2–${NAME_MAX} characters`);
      return;
    }
    // The parent's account is made from this row's name, email and phone.
    if (!newParents.has(p.email) && p.phone) {
      const clash = adults.find((a) => a.phone === p.phone) ?? [...newParents.values()].find((o) => o.phone === p.phone);
      if (clash) {
        mistake(p, "phone", `Same phone number as line ${clash.row.line} — the parent's account cannot be made with it; leave it empty or use the parent's own number`);
        return;
      }
      const tel = byPhone.get(p.phone);
      if (tel) {
        mistake(p, "phone", sameName(tel.full_name, p.guardian)
          ? `${tel.full_name} already has an account with this phone number${tel.email ? ` (${tel.email})` : ""} — write that account's email on the kid's row`
          : `This phone number already belongs to ${tel.full_name || "another account"} — use the parent's own number, or leave it empty`);
        return;
      }
    }
    if (!newParents.has(p.email)) newParents.set(p.email, p);
    links.set(p, { parentName: newParents.get(p.email)!.guardian, parentLine: null, existingId: null, parentEmail: p.email });
  });
  // A kid already in the system: under this parent → skipped; under someone else → a mistake.
  for (const p of kids) {
    const link = links.get(p);
    if (!link || hasError(p) || !existing) continue;
    const match = existing.kids.find((k) => sameName(k.full_name, p.person.full_name) && k.date_of_birth === p.person.date_of_birth);
    if (!match) continue;
    const parentId = link.existingId ?? byEmail.get(link.parentEmail)?.id ?? null;
    if (parentId && match.guardian_ids.includes(parentId)) { alreadyIn.add(p); compareWithSystem(p, match); }
    else mistake(p, "full_name", "A kid with this name and date of birth is already in the system under another account — check it in Family");
  }

  // 5. Status, what will be saved, and the families to send
  const kidsOf = new Map<Person, Person[]>();
  for (const [kid, link] of links) {
    if (link.parentLine === null) continue;
    const parent = parentRow.get(link.parentEmail)!;
    kidsOf.set(parent, [...(kidsOf.get(parent) ?? []), kid]);
  }
  // An email that is written but wrong still means a sign-in once it is corrected.
  const signIn = (p: Person) => p.emailValid ? `signs in with ${p.email}` : p.email ? "signs in with the corrected email" : "no sign-in (no email)";
  const parentHint = (p: Person) => `${p.guardian || "the parent"}${p.emailValid ? ` (${p.email})` : p.email ? " (the corrected email)" : ""}`;
  const describeAdult = (p: Person) => {
    const head = `New member · adult · ${signIn(p)}`;
    const kidNames = (kidsOf.get(p) ?? []).filter((k) => !hasError(k)).map((k) => k.person.full_name);
    return [head, ...(kidNames.length ? [`Parent of ${kidNames.join(", ")}`] : []), ...p.details];
  };
  const describeKid = (p: Person, link: KidLink | undefined) => {
    const where = !link ? "" : link.parentLine !== null
      ? ` · under ${link.parentName} (line ${link.parentLine}, signs in with ${link.parentEmail})`
      : link.existingId
        ? ` · under ${link.parentName} (already in the system, ${link.parentEmail})`
        : ` · under ${link.parentName} (new parent account, signs in with ${link.parentEmail})`;
    return [`Kid, age ${p.age}${where}`, ...p.details];
  };

  for (const p of people) {
    const link = links.get(p);
    if (link) p.result.parent = { name: link.parentName, line: link.parentLine, existing: !!link.existingId };
    if (hasError(p)) {
      p.result.status = "left_out";
      // What the row would save once fixed - as far as it can be known, never blank.
      const head = p.kind === "adult" ? describeAdult(p)[0]
        : p.kind === "kid" ? (link ? describeKid(p, link)[0] : `Kid, age ${p.age} · under ${parentHint(p)}`)
          : p.row.values.date_of_birth || p.row.dates.date_of_birth
            ? `depends on the date of birth — under 18: kid under ${parentHint(p)}; 18 or older: adult, ${signIn(p)}`
            : `kid under ${parentHint(p)} — the age comes from the date of birth you add`;
      p.result.savedAs = [`If fixed: ${head}`, ...p.details];
    } else if (alreadyIn.has(p)) {
      p.result.status = "already";
      const newKids = (kidsOf.get(p) ?? []).filter((k) => !hasError(k) && !alreadyIn.has(k));
      p.result.savedAs = ["Already in the system — not imported again",
        ...(newKids.length ? [`Their new kids (${newKids.map((k) => k.person.full_name).join(", ")}) are added to the existing account`] : [])];
    } else if (p.kind === "kid") {
      p.result.status = "child";
      p.result.savedAs = describeKid(p, link);
    } else {
      p.result.status = "account";
      p.result.savedAs = describeAdult(p);
    }
  }
  for (const p of kids) if (p.result.status === "already") p.result.savedAs = [`Already in the system under ${links.get(p)?.parentName ?? "their parent"} — not imported again`];

  const families: ImportFamily[] = [];
  const familyOf = new Map<string, ImportFamily>();
  for (const p of adults) {
    if (p.result.status !== "account" && p.result.status !== "already") continue;
    const family: ImportFamily = { account: p.person, guardianOnly: false, existingAccount: p.result.status === "already", children: [], lines: [p.row.line] };
    if (p.emailValid && !familyOf.has(p.email)) familyOf.set(p.email, family);
    if (!family.existingAccount) families.push(family);
  }
  for (const p of kids) {
    if (p.result.status !== "child") continue;
    const link = links.get(p)!;
    let family = familyOf.get(link.parentEmail);
    if (!family) {
      const from = newParents.get(link.parentEmail);
      family = {
        account: { full_name: link.parentName, email: link.parentEmail, phone: from?.phone || undefined, belt_rank: "white", belt_stripes: 0, joined_at: p.person.joined_at },
        guardianOnly: true,
        existingAccount: !!link.existingId,
        children: [],
        lines: [],
      };
      familyOf.set(link.parentEmail, family);
    }
    if (!families.includes(family)) families.push(family);
    // The phone on a kid's row is the parent's WhatsApp - it belongs to the account.
    const { email: _e, phone: _p, ...child } = p.person;
    void _e; void _p;
    family.children.push(child);
    family.lines.push(p.row.line);
  }

  const lines = people.map((p) => p.result);
  const problems = lines
    .filter((r) => r.status === "left_out")
    .map((r) => ({ line: r.line, name: r.name, reason: r.issues.find((i) => i.level === "error")!.message }));
  return { families, problems, lines };
}
