/**
 * Competitions on Admin → News & Events: divisions, athletes and results, the Competition record and a person's history. The
 * words, statuses and the record's filters live here so the page, the member profile and the
 * export agree. The rules are the database's (`20261030160000_news_events.sql`): an entry is
 * confirmed only in an approved competition and division, a result counts only once staff confirm
 * it, a member-added competition or division waits until it is approved or merged.
 */
import type { StatusTone } from "@/lib/statusTone";
import type { RecordTarget } from "@/lib/recordLinks";
import { BELT_BASE_ORDER, type BeltBase } from "@/lib/beltUtils";
import type { ReportDocument, ReportRow } from "@/lib/reportExport";

// Divisions

export const DIVISION_FORMATS = ["gi", "nogi"] as const;
export type DivisionFormat = (typeof DIVISION_FORMATS)[number];
export const DIVISION_FORMAT_LABEL: Record<DivisionFormat, string> = { gi: "Gi", nogi: "No-Gi" };

/**
 * `any` = open to every belt; the rest are `belt_base_color` values - the nine plain colours. A kids
 * bar belt counts as its colour: division "Grey" takes Grey/White, Grey and Grey/Black.
 */
export type DivisionBelt = "any" | BeltBase;
export const DIVISION_BELTS: DivisionBelt[] = ["any", ...BELT_BASE_ORDER];

export const divisionBeltLabel = (belt: string | null | undefined) =>
  !belt || belt === "any" ? "All belts" : belt.charAt(0).toUpperCase() + belt.slice(1);

/** "Gi · White · Adult · -76 kg" - the same words as SQL `competition_division_label()`. */
export function divisionLabel(d: { format: string; belt: string | null; age_group: string; weight_class: string }): string {
  return [
    d.format === "gi" ? "Gi" : "No-Gi",
    divisionBeltLabel(d.belt),
    d.age_group?.trim(),
    d.weight_class?.trim(),
  ]
    .filter(Boolean)
    .join(" · ");
}

export interface CompetitionDivision {
  id: string;
  competition_id: string;
  format: string;
  belt: string;
  age_group: string;
  weight_class: string;
  origin: string;
  approval: string;
  merged_into: string | null;
  created_at: string;
}

export interface DivisionForm {
  format: DivisionFormat;
  belt: DivisionBelt;
  age_group: string;
  weight_class: string;
}

export const emptyDivisionForm = (): DivisionForm => ({ format: "gi", belt: "any", age_group: "", weight_class: "" });

/** The first problem with a division, in words (the table's limits), or null. */
export function divisionFormProblem(f: DivisionForm): string | null {
  const age = f.age_group.trim();
  const weight = f.weight_class.trim();
  if (!age) return "Enter the age group (for example Adult or Master 1).";
  if (!weight) return "Enter the weight class (for example -76 kg or Absolute).";
  if (age.length > 40) return "The age group is too long (at most 40 characters).";
  if (weight.length > 40) return "The weight class is too long (at most 40 characters).";
  return null;
}

/** Divisions in a stable order: Gi first, belt rank, then age group and weight as written. */
export function sortDivisions<T extends Pick<CompetitionDivision, "format" | "belt" | "age_group" | "weight_class">>(list: T[]): T[] {
  const beltRank = (b: string) => DIVISION_BELTS.indexOf(b as DivisionBelt);
  return [...list].sort(
    (a, b) =>
      (a.format === b.format ? 0 : a.format === "gi" ? -1 : 1) ||
      beltRank(a.belt) - beltRank(b.belt) ||
      a.age_group.localeCompare(b.age_group, undefined, { numeric: true }) ||
      a.weight_class.localeCompare(b.weight_class, undefined, { numeric: true }),
  );
}

// Approval

/** Colour = who acts next: a member's addition waits on the academy. */
export function approvalMeta(approval: string | null | undefined): { label: string; tone: StatusTone } {
  if (approval === "pending") return { label: "Waiting for approval", tone: "warning" };
  if (approval === "merged") return { label: "Merged", tone: "neutral" };
  return { label: "Approved", tone: "success" };
}

export const originLabel = (origin: string | null | undefined) => (origin === "member" ? "Added by a member" : "Added by staff");

// Entries and results

export const COMPETITION_RESULTS = ["gold", "silver", "bronze", "participated"] as const;
export type CompetitionResult = (typeof COMPETITION_RESULTS)[number];
export const RESULT_LABEL: Record<CompetitionResult, string> = {
  gold: "Gold",
  silver: "Silver",
  bronze: "Bronze",
  participated: "Participated",
};
export const isCompetitionResult = (v: unknown): v is CompetitionResult =>
  typeof v === "string" && (COMPETITION_RESULTS as readonly string[]).includes(v);
export const isMedal = (v: unknown) => v === "gold" || v === "silver" || v === "bronze";

/** A claim waits on the academy; a declined one is closed. */
export function entryStatusMeta(status: string | null | undefined): { label: string; tone: StatusTone } {
  if (status === "waiting") return { label: "Waiting for confirmation", tone: "warning" };
  if (status === "declined") return { label: "Declined", tone: "neutral" };
  return { label: "Confirmed", tone: "success" };
}

/** A result: none yet, waiting for staff (a member's claim), or confirmed (it counts). */
export function resultMeta(result: string | null | undefined, resultStatus: string | null | undefined): { label: string; tone: StatusTone } {
  if (!isCompetitionResult(result)) return { label: "No result yet", tone: "neutral" };
  if (resultStatus === "waiting") return { label: `${RESULT_LABEL[result]} — to confirm`, tone: "warning" };
  return { label: RESULT_LABEL[result], tone: "success" };
}

/** A row of `admin_competition_entries()`. */
export interface CompetitionEntryRow {
  entry_id: string;
  competition_id: string;
  competition_name: string;
  organiser: string | null;
  level: string | null;
  starts_on: string;
  ends_on: string | null;
  city: string | null;
  competition_origin: string;
  competition_approval: string;
  division_id: string;
  division_label: string;
  division_approval: string;
  member_id: string;
  account_id: string | null;
  full_name: string;
  is_child: boolean;
  is_coach: boolean;
  status: string;
  decline_reason: string | null;
  result: string | null;
  result_status: string | null;
  proof_path: string | null;
  proof_url: string | null;
  created_at: string;
  confirmed_at: string | null;
  result_confirmed_at: string | null;
}

/** The confirmed result an entry counts with, or null. */
export const countedResult = (e: Pick<CompetitionEntryRow, "status" | "result" | "result_status">): CompetitionResult | null =>
  e.status === "confirmed" && e.result_status === "confirmed" && isCompetitionResult(e.result) ? e.result : null;

/**
 * The Athletes & results tab: every live division (a merged one is history) with its entries, plus
 * a group for entries whose division is not on the list any more. Declined entries go last.
 */
export function groupEntriesByDivision(divisions: CompetitionDivision[], entries: CompetitionEntryRow[]) {
  const order = (e: CompetitionEntryRow) => (e.status === "waiting" ? 0 : e.status === "confirmed" ? 1 : 2);
  const sorted = [...entries].sort((a, b) => order(a) - order(b) || a.full_name.localeCompare(b.full_name));
  const live = sortDivisions(divisions.filter((d) => d.approval !== "merged"));
  const ids = new Set(live.map((d) => d.id));
  const groups = live.map((division) => ({ division, entries: sorted.filter((e) => e.division_id === division.id) }));
  const stray = sorted.filter((e) => !ids.has(e.division_id));
  return { groups, stray };
}

// The Competition record

export type RecordResultFilter = "all" | "medals" | CompetitionResult | "none";

export interface RecordFilters {
  search: string;
  year: string;
  result: RecordResultFilter;
  format: "all" | DivisionFormat;
}

export const EMPTY_RECORD_FILTERS: RecordFilters = { search: "", year: "all", result: "all", format: "all" };

/** The record lists confirmed athletes only - a waiting or declined claim is not part of it. */
export const recordEntries = (rows: CompetitionEntryRow[]) => rows.filter((r) => r.status === "confirmed");

export const recordYears = (rows: CompetitionEntryRow[]) =>
  [...new Set(rows.map((r) => r.starts_on?.slice(0, 4)).filter(Boolean))].sort().reverse();

export function filterRecord(rows: CompetitionEntryRow[], f: RecordFilters): CompetitionEntryRow[] {
  const q = f.search.trim().toLowerCase();
  return rows.filter((r) => {
    const result = countedResult(r);
    if (f.year !== "all" && r.starts_on?.slice(0, 4) !== f.year) return false;
    if (f.format !== "all" && !r.division_label.startsWith(f.format === "gi" ? "Gi ·" : "No-Gi ·")) return false;
    if (f.result === "medals" && !isMedal(result)) return false;
    if (f.result === "none" && result) return false;
    if (isCompetitionResult(f.result) && result !== f.result) return false;
    return !q || [r.full_name, r.competition_name, r.city, r.organiser].some((v) => v?.toLowerCase().includes(q));
  });
}

export function recordSummary(rows: CompetitionEntryRow[]) {
  const counted = rows.map(countedResult);
  return {
    athletes: new Set(rows.map((r) => r.member_id)).size,
    competitions: new Set(rows.map((r) => r.competition_id)).size,
    gold: counted.filter((r) => r === "gold").length,
    silver: counted.filter((r) => r === "silver").length,
    bronze: counted.filter((r) => r === "bronze").length,
  };
}

/** One line per athlete: competitions entered and medals, most gold first (the record's second table). */
export function recordByAthlete(rows: CompetitionEntryRow[]) {
  const map = new Map<string, { member_id: string; full_name: string; is_child: boolean; is_coach: boolean; competitions: Set<string>; gold: number; silver: number; bronze: number }>();
  for (const r of rows) {
    const a = map.get(r.member_id) ?? {
      member_id: r.member_id,
      full_name: r.full_name,
      is_child: r.is_child,
      is_coach: r.is_coach,
      competitions: new Set<string>(),
      gold: 0,
      silver: 0,
      bronze: 0,
    };
    a.competitions.add(r.competition_id);
    const result = countedResult(r);
    if (result === "gold" || result === "silver" || result === "bronze") a[result] += 1;
    map.set(r.member_id, a);
  }
  return [...map.values()]
    .map(({ competitions, ...a }) => ({ ...a, competitions: competitions.size }))
    .sort((a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze || a.full_name.localeCompare(b.full_name));
}

/** Where an athlete's admin profile is: an adult by account, a child by member row; a coach has none there. */
export function athleteProfilePath(r: Pick<CompetitionEntryRow, "account_id" | "member_id" | "is_child" | "is_coach">): string | null {
  if (r.is_coach) return null;
  if (r.is_child) return `/admin/members/${r.member_id}`;
  return r.account_id ? `/admin/members/${r.account_id}` : null;
}

/**
 * The page an athlete's name opens: a coach's Coach Detail (their `coaches.id`, looked up
 * from the account), a child's Member Detail by member row, an adult's by account. Without an id
 * (an account gone, a coach not found) the name stays plain text.
 */
export function athleteRecordTarget(
  r: Pick<CompetitionEntryRow, "account_id" | "member_id" | "is_child" | "is_coach">,
  coachIdOf: (userId: string | null | undefined) => string | null,
): Extract<RecordTarget, { type: "member" | "coach" }> {
  if (r.is_coach) return { type: "coach", id: coachIdOf(r.account_id) };
  if (r.is_child) return { type: "member", id: r.member_id };
  return { type: "member", id: r.account_id };
}

const athleteKind = (r: { is_child: boolean; is_coach: boolean }) => (r.is_coach ? "Coach" : r.is_child ? "Child" : "Member");

const resultFilterLabel = (r: RecordResultFilter) =>
  r === "medals" ? "Medals only" : r === "none" ? "No result yet" : isCompetitionResult(r) ? RESULT_LABEL[r] : null;

/** The downloaded Competition record: what the filters keep, by entry and by athlete. */
export function competitionRecordDocument(rows: CompetitionEntryRow[], f: RecordFilters): ReportDocument {
  const s = recordSummary(rows);
  const filters: { label: string; value: string }[] = [];
  if (f.year !== "all") filters.push({ label: "Year", value: f.year });
  if (f.format !== "all") filters.push({ label: "Gi / No-Gi", value: DIVISION_FORMAT_LABEL[f.format] });
  const resultLabel = resultFilterLabel(f.result);
  if (resultLabel) filters.push({ label: "Result", value: resultLabel });
  if (f.search.trim()) filters.push({ label: "Search", value: f.search.trim() });
  return {
    title: "Competition Record",
    period: f.year === "all" ? { from: null, to: null } : { from: `${f.year}-01-01`, to: `${f.year}-12-31` },
    ...(f.year === "all" ? { periodLabel: "Every competition" } : {}),
    filters,
    kpis: [
      { label: "Athletes", value: s.athletes, type: "int" },
      { label: "Competitions", value: s.competitions, type: "int" },
      { label: "Gold", value: s.gold, type: "int" },
      { label: "Silver", value: s.silver, type: "int" },
      { label: "Bronze", value: s.bronze, type: "int" },
    ],
    tables: [
      {
        title: "Entries",
        note: "Confirmed athletes; a result counts once the academy confirms it.",
        emptyText: "No confirmed athletes match the filters.",
        columns: [
          { key: "date", label: "Date", type: "date" },
          { key: "competition", label: "Competition", width: 30 },
          { key: "city", label: "City" },
          { key: "athlete", label: "Athlete", width: 26 },
          { key: "kind", label: "Athlete is" },
          { key: "division", label: "Division", width: 32 },
          { key: "result", label: "Result" },
        ],
        rows: rows.map(
          (r): ReportRow => ({
            date: r.starts_on,
            competition: r.competition_name,
            city: r.city ?? "",
            athlete: r.full_name,
            kind: athleteKind(r),
            division: r.division_label,
            result: (() => {
              const c = countedResult(r);
              return c ? RESULT_LABEL[c] : isCompetitionResult(r.result) ? "Waiting for confirmation" : "—";
            })(),
          }),
        ),
      },
      {
        title: "By athlete",
        emptyText: "No athletes.",
        columns: [
          { key: "athlete", label: "Athlete", width: 26 },
          { key: "kind", label: "Athlete is" },
          { key: "competitions", label: "Competitions", type: "int", total: "sum" },
          { key: "gold", label: "Gold", type: "int", total: "sum" },
          { key: "silver", label: "Silver", type: "int", total: "sum" },
          { key: "bronze", label: "Bronze", type: "int", total: "sum" },
        ],
        rows: recordByAthlete(rows).map((a) => ({
          athlete: a.full_name,
          kind: athleteKind(a),
          competitions: a.competitions,
          gold: a.gold,
          silver: a.silver,
          bronze: a.bronze,
        })),
      },
    ],
  };
}
