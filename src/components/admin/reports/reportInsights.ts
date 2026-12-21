/**
 * Plain-language insights for the reports - the sentences an owner reads before the tables.
 *
 * Every rule here is deliberately simple and only speaks when there is enough data behind it
 * (a minimum base and a change of at least `MIN_CHANGE_PCT`), so a quiet week does not produce
 * "Bookings are up 100% (2 vs 1)". Each builder returns at most `MAX_INSIGHTS` lines, most
 * important first. All wording is English, like the rest of the admin panel.
 */
import { formatReportValue, reportChangePct } from "@/lib/reportExport";
import { formatSessionTime, type SessionRow } from "./classes/classSessionsData";
import { classKpis, summarizeByClass } from "./classes/classReportExport";
import type { CoachAttendanceRow } from "./coach/coachAttendanceData";
import type { CoachStat } from "./coach/coachReportData";
import { coachAttendanceTotals, type CoachTotals } from "./coach/coachReportExport";
import type { RenewalStats } from "./members/memberFollowUp";
import type { PendingPayment } from "./revenue/paymentLedgerData";
import type { PackageRevenuePoint, RevenueKpis } from "./revenue/revenueReportSelectors";

export const MIN_CHANGE_PCT = 10;
export const MAX_INSIGHTS = 5;

const int = (n: number) => formatReportValue(n, "int");
const pct0 = (n: number) => `${Math.round(n)}%`;

/**
 * "Bookings are up 18% on the same days last month (120 vs 102)." - or null when the change is
 * too small or the base too thin to mean anything.
 */
export function changeSentence(
  subject: string,
  current: number,
  previous: number | null | undefined,
  opts: { minBase?: number; format?: (n: number) => string; compareLabel?: string; plural?: boolean } = {},
): string | null {
  if (previous == null) return null;
  const { minBase = 5, format = int, compareLabel = "the previous period", plural = true } = opts;
  if (Math.max(current, previous) < minBase) return null;
  const change = reportChangePct(current, previous);
  if (change == null || Math.abs(change) < MIN_CHANGE_PCT) return null;
  const verb = plural ? "are" : "is";
  return `${subject} ${verb} ${change > 0 ? "up" : "down"} ${pct0(Math.abs(change))} on ${compareLabel} (${format(current)} vs ${format(previous)}).`;
}

const take = (lines: (string | null | undefined | false)[]) =>
  lines.filter((l): l is string => typeof l === "string" && l.length > 0).slice(0, MAX_INSIGHTS);

// Classes

export function classInsights(sessions: SessionRow[], previous: SessionRow[] | null, compareLabel?: string): string[] {
  if (sessions.length === 0) return ["No class sessions with bookings in this period."];
  const k = classKpis(sessions);
  const p = previous ? classKpis(previous) : null;
  const byClass = summarizeByClass(sessions);

  const busiest = [...byClass].filter((c) => c.sessions >= 2).sort((a, b) => b.avgBookings - a.avgBookings)[0];
  const quiet = [...byClass]
    .filter((c) => c.sessions >= 3 && c.avgCapPct > 0 && c.avgCapPct < 35)
    .sort((a, b) => a.avgCapPct - b.avgCapPct)[0];
  const noShowClass = [...byClass]
    .filter((c) => c.booked >= 10 && c.noShowRate >= 15)
    .sort((a, b) => b.noShowRate - a.noShowRate)[0];

  const byTime = new Map<string, { booked: number; sessions: number }>();
  for (const s of sessions) {
    const t = formatSessionTime(s.startTime);
    const cur = byTime.get(t) ?? { booked: 0, sessions: 0 };
    cur.booked += s.booked;
    cur.sessions += 1;
    byTime.set(t, cur);
  }
  const bestTime = [...byTime.entries()]
    .filter(([, v]) => v.sessions >= 2)
    .map(([time, v]) => ({ time, avg: v.booked / v.sessions }))
    .sort((a, b) => b.avg - a.avg)[0];

  return take([
    changeSentence("Bookings", k.bookings, p?.bookings, { minBase: 10, compareLabel }),
    p && k.bookings >= 10 && p.bookings >= 10 && Math.abs(k.attendanceRate - p.attendanceRate) >= 5
      ? `Check-in rate ${k.attendanceRate > p.attendanceRate ? "rose" : "fell"} to ${pct0(k.attendanceRate)} of bookings (was ${pct0(p.attendanceRate)}).`
      : null,
    busiest ? `${busiest.name} was the busiest class: ${formatReportValue(busiest.avgBookings, "decimal")} bookings per session over ${int(busiest.sessions)} sessions.` : null,
    quiet ? `${quiet.name} filled only ${pct0(quiet.avgCapPct)} of its capacity across ${int(quiet.sessions)} sessions.` : null,
    noShowClass ? `${noShowClass.name} had the most no-shows: ${pct0(noShowClass.noShowRate)} of its bookings.` : null,
    k.emptySessions > 0 ? `${int(k.emptySessions)} ${k.emptySessions === 1 ? "session" : "sessions"} ran with nobody booked.` : null,
    bestTime ? `${bestTime.time} is the strongest time slot (${formatReportValue(bestTime.avg, "decimal")} bookings per session).` : null,
  ]);
}

// Coaches

export function coachInsights(input: {
  stats: CoachStat[];
  attendance: CoachAttendanceRow[];
  current: CoachTotals;
  previous: CoachTotals | null;
  compareLabel?: string;
}): string[] {
  const { stats, attendance, current, previous, compareLabel } = input;
  const att = coachAttendanceTotals(attendance);
  const missedBy = [...attendance].filter((r) => r.missed > 0).sort((a, b) => b.missed - a.missed);
  const lateBy = [...attendance].filter((r) => r.late >= 2).sort((a, b) => b.late - a.late)[0];
  const busiest = [...stats].sort((a, b) => b.totalClasses - a.totalClasses)[0];
  const unlinked = attendance.filter((r) => !r.is_linked && r.assigned_sessions > 0);

  return take([
    att.missed > 0
      ? `${int(att.missed)} assigned ${att.missed === 1 ? "session was" : "sessions were"} not checked in by the coach${missedBy[0] ? ` — most by ${missedBy[0].coach_name} (${int(missedBy[0].missed)})` : ""}.`
      : att.assigned > 0 ? `Every assigned session that ended was checked in by its coach.` : null,
    lateBy ? `${lateBy.coach_name} checked in late ${int(lateBy.late)} times.` : null,
    changeSentence("Classes taught", current.classes, previous?.classes, { minBase: 5, compareLabel }),
    busiest && busiest.totalClasses > 0
      ? `${busiest.name} taught the most: ${int(busiest.totalClasses)} classes, ${formatReportValue(busiest.avgAttendance, "decimal")} students per class on average.`
      : null,
    unlinked.length > 0
      ? `${unlinked.map((r) => r.coach_name).join(", ")} ${unlinked.length === 1 ? "has" : "have"} no coach login, so their sessions can never be checked in.`
      : null,
  ]);
}

// Revenue

const idr = (n: number) => formatReportValue(n, "idr");

export function revenueInsights(input: {
  kpis: RevenueKpis;
  previous: RevenueKpis | null;
  packages: PackageRevenuePoint[];
  pending: PendingPayment[] | null;
  proofRiskCount: number;
  compareLabel?: string;
}): string[] {
  const { kpis, previous, packages, pending, proofRiskCount, compareLabel } = input;
  if (kpis.transactions === 0 && !pending?.length) return ["No completed payments in this period."];
  const top = packages[0];
  const revenueLine = changeSentence("Revenue", kpis.revenue, previous?.revenue, {
    minBase: 1, format: idr, compareLabel, plural: false,
  });
  const pendingTotal = pending?.reduce((s, p) => s + p.amount, 0) ?? 0;
  return take([
    revenueLine,
    top && kpis.revenue > 0
      ? `${top.name} brought in the most: ${idr(top.value)} from ${int(top.count)} ${top.count === 1 ? "payment" : "payments"} (${pct0((top.value / kpis.revenue) * 100)} of revenue).`
      : null,
    pending && pending.length > 0
      ? `${int(pending.length)} ${pending.length === 1 ? "payment" : "payments"} (${idr(pendingTotal)}) ${pending.length === 1 ? "is" : "are"} waiting for verification and not counted yet.`
      : null,
    changeSentence("Payments", kpis.transactions, previous?.transactions, { minBase: 5, compareLabel }),
    proofRiskCount > 0
      ? `${int(proofRiskCount)} completed ${proofRiskCount === 1 ? "payment has" : "payments have"} a missing or edited proof — worth a check.`
      : null,
  ]);
}

// Members

export function memberInsights(input: {
  newMembers: number;
  previousNewMembers: number | null;
  activeNow: number;
  previousActive: number | null;
  renewal: RenewalStats | null;
  endingSoon: number;
  endingWindow: number;
  notTraining: number;
  checkIns: number;
  previousCheckIns: number | null;
  compareLabel?: string;
  /** Registration-answer sentences (acquisitionInsights, areaInsight, …) - at most three are used. */
  acquisition?: string[];
  /** Members who joined in the last `notBookedWindow` days and have never booked (signedUpNotBooked). */
  notBooked?: number;
  notBookedWindow?: number;
}): string[] {
  const r = input.renewal;
  return take([
    changeSentence("Active members", input.activeNow, input.previousActive, { minBase: 5, compareLabel: input.compareLabel }),
    r && r.ended > 0
      ? `${int(r.renewed)} of ${int(r.ended)} memberships that ended were renewed (${pct0(r.rate ?? 0)})${r.lost > 0 ? ` — ${int(r.lost)} ${r.lost === 1 ? "member has" : "members have"} not come back yet` : ""}.`
      : null,
    changeSentence("New members", input.newMembers, input.previousNewMembers, { minBase: 3, compareLabel: input.compareLabel }),
    ...(input.acquisition ?? []).slice(0, 3),
    input.endingSoon > 0
      ? `${int(input.endingSoon)} ${input.endingSoon === 1 ? "membership ends" : "memberships end"} in the next ${input.endingWindow} days — a good moment to offer a renewal.`
      : null,
    input.notTraining > 0
      ? `${int(input.notTraining)} active ${input.notTraining === 1 ? "member hasn't" : "members haven't"} checked in for 2 weeks or more.`
      : null,
    input.notBooked
      ? `${int(input.notBooked)} ${input.notBooked === 1 ? "member" : "members"} who joined in the last ${input.notBookedWindow ?? 30} days ${input.notBooked === 1 ? "hasn't" : "haven't"} booked a class yet.`
      : null,
    changeSentence("Check-ins", input.checkIns, input.previousCheckIns, { minBase: 10, compareLabel: input.compareLabel }),
  ]);
}

// Overview

/**
 * The owner's summary: the most important line of each area first (money, members, training),
 * then the second line of each, until `max` lines. Duplicates and "no data" placeholders are dropped.
 */
export function overviewInsights(groups: string[][], max = 6): string[] {
  const out: string[] = [];
  const longest = Math.max(0, ...groups.map((g) => g.length));
  for (let i = 0; i < longest && out.length < max; i++) {
    for (const g of groups) {
      const line = g[i];
      if (!line || line.startsWith("No ") || out.includes(line)) continue;
      out.push(line);
      if (out.length >= max) break;
    }
  }
  return out;
}

// How a finding is shown

export type InsightTone = "good" | "attention" | "neutral";

/** Wording the builders above use for something that needs a look. */
const ATTENTION_PATTERNS = [
  /\bdown \d/, /\bfell\b/, /\bfilled only\b/, /most no-shows/, /nobody booked/, /not checked in/,
  /checked in late/, /no coach login/, /waiting for verification/, /missing or edited proof/,
  /not come back/, /\bends? in the next\b/, /\bhaven't\b|\bhasn't\b/, /have no answer/, /but only/,
];
/** Wording for a change in the right direction. */
const GOOD_PATTERNS = [/\bup \d/, /\brose\b/, /^Every assigned session/];

/**
 * Whether a finding is good news, needs attention, or is just information - read from the
 * sentences the builders above write, so it needs no second copy of their rules.
 * Every changeSentence subject is a "higher is better" figure, so "up" is good and "down" is not.
 */
export function insightTone(line: string): InsightTone {
  if (ATTENTION_PATTERNS.some((p) => p.test(line))) return "attention";
  if (GOOD_PATTERNS.some((p) => p.test(line))) return "good";
  return "neutral";
}

/** Money, times, counts and percentages - the part of a finding the eye should land on. */
// A number that is part of a package name ("Adults 3 Months") is not a figure.
const FIGURE = /(Rp\s?\d[\d.]*(?:,\d+)?|\d{1,2}:\d{2}|[+-]?\d[\d.,]*%?(?![\d.,]*\s(?:Months?|Days?|Weeks?)\b))/g;

/** A finding split into plain text and its figures, in order (figures marked `strong`). */
export function insightParts(line: string): { text: string; strong: boolean }[] {
  const parts: { text: string; strong: boolean }[] = [];
  let last = 0;
  for (const m of line.matchAll(FIGURE)) {
    const at = m.index ?? 0;
    // A trailing "." or "," belongs to the sentence, not the number ("18 sessions." / "12.").
    const figure = m[0].replace(/[.,]+$/, "");
    if (at > last) parts.push({ text: line.slice(last, at), strong: false });
    parts.push({ text: figure, strong: true });
    last = at + figure.length;
  }
  if (last < line.length) parts.push({ text: line.slice(last), strong: false });
  return parts;
}
