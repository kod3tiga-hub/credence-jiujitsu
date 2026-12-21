/**
 * The Members report's registration-answer breakdowns:
 *  - HOW MEMBERS FOUND US - by the "How did you hear about us?" channel (`referral_source`)
 *  - WHERE MEMBERS LIVE   - by the area of residence (`residence_area`) Both count with
 *    memberBreakdown; members who never answered (most legacy members) are "Not answered". Pure;
 *    MembersTab supplies the data.
 */
import { parseReferral, REFERRAL_CHANNELS, RESIDENCE_AREAS, residenceAreaForm, RESIDENCE_OTHER } from "@/lib/memberProfileFields";
import { formatReportValue } from "@/lib/reportExport";
import { memberBreakdown, UNKNOWN_KEY, type BreakdownSummary, type MemberPaid } from "./memberBreakdown";

export { UNKNOWN_KEY, type BreakdownRow, type BreakdownSummary, type MemberPaid } from "./memberBreakdown";

export const UNKNOWN_LABEL = "Not answered";

export interface AnsweredMember {
  id: string;
  referral_source?: string | null;
  residence_area?: string | null;
}

interface BreakdownOpts {
  paidByMember: ReadonlyMap<string, MemberPaid>;
  activeNow: ReadonlySet<string>;
  previousMembers?: ReadonlyArray<AnsweredMember> | null;
}

// How members found us

export function channelOf(referral: string | null | undefined): string {
  return parseReferral(referral).channel || UNKNOWN_KEY;
}

export function channelLabel(channel: string): string {
  if (channel === UNKNOWN_KEY) return UNKNOWN_LABEL;
  return REFERRAL_CHANNELS.find((c) => c.value === channel)?.label ?? channel;
}

export function acquisitionByChannel(members: ReadonlyArray<AnsweredMember>, opts: BreakdownOpts): BreakdownSummary {
  return memberBreakdown(members, {
    keyOf: (m) => channelOf(m.referral_source),
    labelOf: channelLabel,
    orderOf: (c) => REFERRAL_CHANNELS.findIndex((o) => o.value === c),
  }, { ...opts, totalLabel: "All channels" });
}

// Where members live

/** A listed area, or the area as typed (each typed area is its own row). */
export function areaOf(area: string | null | undefined): string {
  const form = residenceAreaForm(area);
  if (!form.residence_area) return UNKNOWN_KEY;
  return form.residence_area === RESIDENCE_OTHER ? form.residence_other : form.residence_area;
}

export function membersByArea(members: ReadonlyArray<AnsweredMember>, opts: BreakdownOpts): BreakdownSummary {
  return memberBreakdown(members, {
    keyOf: (m) => areaOf(m.residence_area),
    labelOf: (a) => (a === UNKNOWN_KEY ? UNKNOWN_LABEL : a),
    orderOf: (a) => {
      const i = RESIDENCE_AREAS.findIndex((o) => o.value === a);
      return i < 0 ? RESIDENCE_AREAS.length : i;
    },
  }, { ...opts, totalLabel: "All areas" });
}

/** Whether an area is on the picker's list (the Members list filters typed areas as "Other area"). */
export const isListedArea = (area: string) => RESIDENCE_AREAS.some((a) => a.value === area);

// Sentences

const int = (n: number) => formatReportValue(n, "int");
const pct0 = (n: number) => `${Math.round(n)}%`;

/** The fewest answered members before a breakdown says anything. */
export const MIN_ANSWERED_FOR_INSIGHT = 5;
/** A channel must convert this many points above the overall rate to be called out. */
export const CONVERSION_GAP_POINTS = 15;

const answered = (s: BreakdownSummary) => s.rows.filter((r) => r.key !== UNKNOWN_KEY);

/**
 * Sentences about the new members of the period, most useful first: the channel that brought
 * the most, the channel whose sign-ups pay most often, and a nudge when too few answered.
 * Silent below MIN_ANSWERED_FOR_INSIGHT answered sign-ups.
 */
export function acquisitionInsights(summary: BreakdownSummary): string[] {
  const lines: string[] = [];
  const known = answered(summary);
  const count = known.reduce((s, r) => s + r.members, 0);
  const unknown = summary.rows.find((r) => r.key === UNKNOWN_KEY)?.members ?? 0;
  const total = summary.total.members;

  if (count >= MIN_ANSWERED_FOR_INSIGHT) {
    const top = known[0];
    if (top && top.members >= 2) {
      lines.push(`${top.label} brought the most new members: ${int(top.members)} of ${int(count)} who said how they found us (${pct0((top.members / count) * 100)}).`);
    }
    const overall = (known.reduce((s, r) => s + r.paid, 0) / count) * 100;
    const best = known
      .filter((r) => r.members >= 3 && r.paidRate != null && r.paidRate >= overall + CONVERSION_GAP_POINTS)
      .sort((a, b) => (b.paidRate ?? 0) - (a.paidRate ?? 0) || b.members - a.members)[0];
    if (best) {
      lines.push(`New members from ${best.label} pay most often: ${int(best.paid)} of ${int(best.members)} (${pct0(best.paidRate ?? 0)}) against ${pct0(overall)} overall.`);
    }
  }
  if (total >= MIN_ANSWERED_FOR_INSIGHT && unknown / total >= 0.5) {
    lines.push(`${int(unknown)} of ${int(total)} new members have no answer for how they found us — ask at the desk so the channel report stays useful.`);
  }
  return lines;
}

/** "Most active members live in Kelapa Gading (12 of 30, 40%)." - over all members, by active count. */
export function areaInsight(summary: BreakdownSummary): string | null {
  const known = answered(summary).filter((r) => r.activeNow > 0).sort((a, b) => b.activeNow - a.activeNow);
  const active = known.reduce((s, r) => s + r.activeNow, 0);
  if (active < MIN_ANSWERED_FOR_INSIGHT || !known[0] || known[0].activeNow < 2) return null;
  const top = known[0];
  return `Most active members live in ${top.label}: ${int(top.activeNow)} of ${int(active)} whose area we know (${pct0((top.activeNow / active) * 100)}).`;
}
