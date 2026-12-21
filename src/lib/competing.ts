/**
 * The member side of competitions: which divisions *I'm competing* offers an athlete, the *Add a competition* form, and the
 * history Achievements shows. The rules that hold whoever writes are the database's
 * (`member_claim_competition_entries`, `member_add_competition`, `member_set_competition_result`,
 * `member_withdraw_competition_entry`); this file only decides what the dialogs offer and say.
 */
import { getAgeOnDate } from "@/lib/agePolicy";
import { beltBase, normalizeBelt, type BeltBase } from "@/lib/beltUtils";
import { RESULT_LABEL, divisionFormProblem, isCompetitionResult, type DivisionForm } from "@/lib/competitions";
import type { CompetitionLevel } from "@/lib/newsItems";

// Which divisions fit an athlete

/** The athlete as the division filter reads them: belt colour and age on the competition's first day. */
export interface AthleteFit {
  belt: BeltBase | null;
  age: number | null;
}

/** A managed member's belt colour (the academy's, else the one they declared), or null when unknown. A bar belt counts as its plain colour, as a division's belt does. */
export function athleteBelt(m: { belt_rank?: string | null; declared_belt?: string | null }): BeltBase | null {
  const raw = (m.belt_rank || m.declared_belt || "").trim();
  return raw ? beltBase(normalizeBelt(raw)) : null;
}

export function athleteFit(
  m: { belt_rank?: string | null; declared_belt?: string | null; date_of_birth?: string | null },
  competitionStartsOn: string,
): AthleteFit {
  return { belt: athleteBelt(m), age: getAgeOnDate(m.date_of_birth, competitionStartsOn) };
}

/**
 * The ages an age group written by an admin stands for, or null when the words say nothing we can
 * read (then every athlete fits). Numbers win over words: "8–9", "U12", "30+". Words follow the
 * IBJJF names: Kids, Teen, Juvenile (16–17), Adult (18+), Master (30+).
 */
export function ageGroupRange(text: string | null | undefined): { min: number; max: number } | null {
  const t = (text ?? "").toLowerCase();
  if (!t.trim()) return null;
  const span = /(\d{1,2})\s*(?:-|–|—|to)\s*(\d{1,2})/.exec(t);
  if (span) {
    const a = Number(span[1]);
    const b = Number(span[2]);
    return { min: Math.min(a, b), max: Math.max(a, b) };
  }
  const under = /\b(?:u|under\s*)(\d{1,2})\b/.exec(t);
  if (under) return { min: 0, max: Number(under[1]) - 1 };
  const plus = /(\d{1,2})\s*\+/.exec(t);
  if (plus) return { min: Number(plus[1]), max: 120 };
  if (/master/.test(t)) return { min: 30, max: 120 };
  if (/adult|dewasa/.test(t)) return { min: 18, max: 120 };
  if (/juvenile/.test(t)) return { min: 16, max: 17 };
  if (/teen|remaja/.test(t)) return { min: 13, max: 17 };
  if (/kid|child|anak|junior|pee\s*wee|toddler/.test(t)) return { min: 4, max: 15 };
  return null;
}

/** A division the athlete could be in: any belt or theirs, and an age group that takes their age. */
export function divisionFits(d: { belt: string | null; age_group: string | null }, a: AthleteFit): boolean {
  const beltOk = !d.belt || d.belt === "any" || !a.belt || d.belt === a.belt;
  const range = ageGroupRange(d.age_group);
  const ageOk = !range || a.age === null || (a.age >= range.min && a.age <= range.max);
  return beltOk && ageOk;
}

// I'm competing

/** The first reason the claim cannot be sent, in words, or null. */
export function claimProblem(pickedIds: readonly string[], newDivision: DivisionForm | null): string | null {
  if (newDivision) {
    const problem = divisionFormProblem(newDivision);
    if (problem) return problem;
  }
  if (pickedIds.length === 0 && !newDivision) return "Pick your division, or add it if it isn't listed.";
  return null;
}

/** The `p_new_division` for `member_claim_competition_entries`. */
export const newDivisionPayload = (f: DivisionForm) => ({
  format: f.format,
  belt: f.belt,
  age_group: f.age_group.trim(),
  weight_class: f.weight_class.trim(),
});

/** Results are asked for once the competition has started. */
export const resultsOpen = (startsOn: string, todayYmd: string) => !!startsOn && startsOn <= todayYmd;

// Add a competition

export interface MemberCompetitionForm {
  name: string;
  organiser: string;
  level: "" | CompetitionLevel;
  starts_on: string;
  ends_on: string;
  city: string;
  divisions: DivisionForm[];
}

export const emptyMemberCompetitionForm = (name = ""): MemberCompetitionForm => ({
  name,
  organiser: "",
  level: "",
  starts_on: "",
  ends_on: "",
  city: "",
  divisions: [],
});

/** The table's limits (`competitions` checks) in words; the first problem, or null. */
export function memberCompetitionProblem(f: MemberCompetitionForm): string | null {
  const name = f.name.trim();
  if (name.length < 2) return "Type the competition's name.";
  if (name.length > 160) return "The competition name is too long (at most 160 characters).";
  if (f.organiser.trim().length > 120) return "The organiser is too long (at most 120 characters).";
  if (f.city.trim().length > 120) return "The city is too long (at most 120 characters).";
  if (!f.starts_on) return "Pick the competition's first day.";
  if (f.ends_on && f.ends_on < f.starts_on) return "The competition ends before it starts.";
  for (const d of f.divisions) {
    const problem = divisionFormProblem(d);
    if (problem) return problem;
  }
  return null;
}

/** The `p_values` for `member_add_competition`. */
export function memberCompetitionPayload(f: MemberCompetitionForm) {
  const orNull = (v: string) => (v.trim() ? v.trim() : null);
  return {
    name: f.name.trim(),
    organiser: orNull(f.organiser),
    level: f.level || null,
    starts_on: f.starts_on,
    ends_on: f.ends_on || null,
    city: orNull(f.city),
    divisions: f.divisions.map(newDivisionPayload),
  };
}

// The athlete's own entries and Achievements

/** A row of `get_my_competition_entries()`: the people this account manages, every status. */
export interface MyCompetitionEntry {
  entry_id: string;
  competition_id: string;
  competition_name: string;
  starts_on: string;
  ends_on: string | null;
  city: string | null;
  competition_approval: string;
  division_id: string;
  division_label: string;
  member_id: string;
  athlete_name: string;
  status: string;
  decline_reason: string | null;
  result: string | null;
  result_status: string | null;
  proof_path: string | null;
  proof_url: string | null;
}

/** A waiting claim may be withdrawn; after the academy confirms it, only staff remove it. */
export const canWithdraw = (e: Pick<MyCompetitionEntry, "status">) => e.status === "waiting";

/** A result may be entered or changed until the academy confirms it; never on a declined entry. */
export const canEnterResult = (e: Pick<MyCompetitionEntry, "status" | "result_status">) =>
  e.status !== "declined" && e.result_status !== "confirmed";

/** The line under an own entry: the result, and whether the academy has confirmed it. */
export function ownResultLine(e: Pick<MyCompetitionEntry, "status" | "decline_reason" | "result" | "result_status">): string {
  if (e.status === "declined") return e.decline_reason ? `Not confirmed: ${e.decline_reason}` : "The academy did not confirm this entry.";
  if (!isCompetitionResult(e.result)) return "";
  return e.result_status === "confirmed" ? RESULT_LABEL[e.result] : `${RESULT_LABEL[e.result]} · waiting for confirmation`;
}

/**
 * Achievements' competition history: the person's confirmed entries, newest competition
 * first. A result shows only once confirmed - the row says when one is still waiting.
 */
export function competitionHistory(entries: MyCompetitionEntry[], memberId: string | null | undefined): MyCompetitionEntry[] {
  if (!memberId) return [];
  return entries
    .filter((e) => e.member_id === memberId && e.status === "confirmed")
    .sort((a, b) => b.starts_on.localeCompare(a.starts_on) || a.competition_name.localeCompare(b.competition_name));
}

/** Confirmed medals in a history: the line over Achievements' competitions. */
export function medalTally(entries: Pick<MyCompetitionEntry, "status" | "result" | "result_status">[]) {
  const counted = entries
    .filter((e) => e.status === "confirmed" && e.result_status === "confirmed" && isCompetitionResult(e.result))
    .map((e) => e.result);
  return {
    gold: counted.filter((r) => r === "gold").length,
    silver: counted.filter((r) => r === "silver").length,
    bronze: counted.filter((r) => r === "bronze").length,
  };
}

/** "2 gold · 1 bronze", or "" without medals. */
export function medalTallyLine(t: { gold: number; silver: number; bronze: number }): string {
  return (["gold", "silver", "bronze"] as const)
    .filter((k) => t[k] > 0)
    .map((k) => `${t[k]} ${k}`)
    .join(" · ");
}

/** A row of `get_portal_competitions()`. */
export interface PortalCompetitionRow {
  id: string;
  name: string;
  organiser: string | null;
  level: string | null;
  starts_on: string;
  ends_on: string | null;
  city: string | null;
  origin: string;
  approval: string;
  /** Its live News & Events item; a member-added competition has none. */
  item_slug: string | null;
  athlete_count: number;
  my_entries: number;
}

/** A competition's portal page: its item when it has one, else the competition page. */
export const portalCompetitionPath = (c: Pick<PortalCompetitionRow, "id" | "item_slug">) =>
  c.item_slug ? `/user/news/${c.item_slug}` : `/user/news/competition/${c.id}`;
