import type { ReportDocument, ReportKpi } from "@/lib/reportExport";
import { rangeDays } from "@/lib/reportPeriod";
import { ymdInJakarta } from "@/lib/format";
import { PROGRAM_PRIVATE, programLabel } from "@/lib/memberProfileFields";
import type { PackageRequest } from "@/services/memberships/packageRequestService";
import { classInsights, memberInsights, overviewInsights, revenueInsights } from "@/components/admin/reports/reportInsights";
import type { SessionRow } from "@/components/admin/reports/classes/classSessionsData";
import { classKpis, classSummaryTable } from "@/components/admin/reports/classes/classReportExport";
import { daysDiff } from "@/components/admin/reports/members/membersReportAnalytics";
import type { MembersData } from "@/components/admin/reports/members/membersReportData";
import {
  activeMembersOn,
  expiredNotRenewed,
  isActiveToday,
  membershipsEndingSoon,
  notTrainingLately,
  passesToConvert,
  renewalStats,
  signedUpNotBooked,
} from "@/components/admin/reports/members/memberFollowUp";
import { followUpContext } from "@/components/admin/reports/members/membersNotTraining";
import { followUpTable, packageRequestsTable } from "@/components/admin/reports/members/membersReportExport";
import { filterPaymentsInRange, type PendingPayment } from "@/components/admin/reports/revenue/paymentLedgerData";
import { buildComparisonKpis, buildNeedsReviewPayments, buildPackageRevenue, buildRevenueKpis } from "@/components/admin/reports/revenue/revenueReportSelectors";
import { packageRevenueTable, pendingPaymentsTable } from "@/components/admin/reports/revenue/revenueReportExport";
import type { RevenueLedgerData } from "@/components/admin/reports/revenue/revenueTabDocument";

/** The look-ahead / look-back each follow-up list opens on; the insights always count with these. */
export const OVERVIEW_WINDOWS = {
  ending: 14,
  notTraining: 14,
  expired: 30,
  /** "Not booked yet": members who joined within this many days. */
  notBooked: 30,
};

export type OverviewWindows = typeof OVERVIEW_WINDOWS;

type Classes = { id: string; name: string }[];

/** What a package request asks for: the package, or Private Class / the class when no package was picked. */
export const packageRequestAskedFor = (r: Pick<PackageRequest, "planName" | "program">, classes: Classes) =>
  r.planName ?? (r.program === PROGRAM_PRIVATE ? "Private Class" : r.program ? programLabel(r.program, classes) : "A package");

/** Whole days a request has waited, by Jakarta calendar day. */
export const packageRequestDaysWaiting = (createdAt: string, today: string) =>
  Math.max(0, daysDiff(ymdInJakarta(createdAt) || today, today));

/**
 * Reports → Overview's **Download** file, the Monthly Report: the tab's Download and
 * Ask's "download laporan bulanan …" both build it here. `from` / `to` are the dates the data is
 * read for; `period` is the range as the page holds it, for the file header. `pending` and
 * `packageRequests` are null for a viewer who may not open Payments (`usePendingPayments`); members,
 * the ledger and the booked ids may be null while they load, as on the tab.
 */
export function overviewTabDocument(input: {
  members: MembersData | null;
  ledger: RevenueLedgerData | null;
  sessions: SessionRow[];
  previousSessions: SessionRow[] | null;
  checkIns: Map<string, number>;
  previousCheckIns: Map<string, number> | null;
  lastCheckIns: Map<string, string>;
  pending: PendingPayment[] | null;
  packageRequests: PackageRequest[] | null;
  classes: Classes;
  bookedIds: Set<string> | null;
  from: string;
  to: string;
  period: { from: string | null; to: string | null };
  comparison: { from: string; to: string; label: string } | null;
  today: string;
  windows?: OverviewWindows;
}): ReportDocument {
  const w = input.windows ?? OVERVIEW_WINDOWS;
  const d = OVERVIEW_WINDOWS;
  const { from, to, comparison, today, pending, classes } = input;

  // Money
  const payments = input.ledger?.payments ?? [];
  const inRange = filterPaymentsInRange(payments, from, to);
  const revenue = buildRevenueKpis(inRange, rangeDays(from, to));
  const previousRevenue = buildComparisonKpis(payments, comparison);
  const packages = buildPackageRevenue(inRange, input.ledger?.plans ?? []);
  const proofRisk = buildNeedsReviewPayments(inRange, input.ledger?.proofEditedIds ?? new Set(), Number.MAX_SAFE_INTEGER).length;
  const pendingTotal = (pending ?? []).reduce((s, p) => s + p.amount, 0);

  // Members
  const data = input.members;
  const ctx = data ? followUpContext(data, today) : null;
  let figures: {
    activeNow: number;
    previousActive: number | null;
    newMembers: number;
    previousNew: number | null;
    renewal: ReturnType<typeof renewalStats>;
    previousRenewal: ReturnType<typeof renewalStats> | null;
  } | null = null;
  if (ctx && data) {
    const joinedIn = (a: string, b: string) =>
      data.members.filter((m) => {
        const day = (m.joined_at || m.created_at || "").slice(0, 10);
        return day >= a && day <= b;
      }).length;
    let activeNow = 0;
    ctx.latest.forEach((m) => { if (isActiveToday(m, ctx)) activeNow += 1; });
    figures = {
      activeNow,
      previousActive: comparison ? activeMembersOn(data.memberships, comparison.to) : null,
      newMembers: joinedIn(from, to),
      previousNew: comparison ? joinedIn(comparison.from, comparison.to) : null,
      renewal: renewalStats(data.memberships, ctx.planTypeById, { from, to }),
      previousRenewal: comparison ? renewalStats(data.memberships, ctx.planTypeById, comparison) : null,
    };
  }

  // Follow up - the lists at their windows, the insights at the defaults.
  const bookedIds = input.bookedIds;
  const endingSoon = ctx ? membershipsEndingSoon(ctx, w.ending) : [];
  const notTraining = ctx ? notTrainingLately(ctx, input.lastCheckIns, w.notTraining) : [];
  const expired = ctx ? expiredNotRenewed(ctx, w.expired) : [];
  const toConvert = ctx ? passesToConvert(ctx) : [];
  const notBooked = ctx && bookedIds
    ? signedUpNotBooked(ctx, bookedIds, { withinDays: w.notBooked, programLabel: (p) => programLabel(p, classes) })
    : [];

  // Training
  const classFigures = classKpis(input.sessions);
  const previousClassFigures = input.previousSessions ? classKpis(input.previousSessions) : null;
  const sum = (m: Map<string, number>) => [...m.values()].reduce((s, n) => s + n, 0);
  const totalCheckIns = sum(input.checkIns);
  const previousTotalCheckIns = input.previousCheckIns ? sum(input.previousCheckIns) : null;

  // What stands out
  const money = revenueInsights({ kpis: revenue, previous: previousRevenue, packages, pending, proofRiskCount: proofRisk, compareLabel: comparison?.label });
  const people = figures && ctx
    ? memberInsights({
        newMembers: figures.newMembers,
        previousNewMembers: figures.previousNew,
        activeNow: figures.activeNow,
        previousActive: figures.previousActive,
        renewal: figures.renewal,
        endingSoon: membershipsEndingSoon(ctx, d.ending).length,
        endingWindow: d.ending,
        notTraining: notTrainingLately(ctx, input.lastCheckIns, d.notTraining).length,
        checkIns: totalCheckIns,
        previousCheckIns: previousTotalCheckIns,
        compareLabel: comparison?.label,
        notBooked: bookedIds ? signedUpNotBooked(ctx, bookedIds, { withinDays: d.notBooked }).length : 0,
        notBookedWindow: d.notBooked,
      })
    : [];
  const training = classInsights(input.sessions, input.previousSessions, comparison?.label);

  const kpis: ReportKpi[] = [
    { label: "Revenue", value: revenue.revenue, type: "idr", previous: previousRevenue?.revenue },
    { label: "Payments", value: revenue.transactions, type: "int", previous: previousRevenue?.transactions },
  ];
  if (pending) kpis.push({ label: "Waiting for verification", value: pendingTotal, type: "idr", hint: `${pending.length} payments` });
  if (figures) {
    kpis.push(
      { label: "Active members", value: figures.activeNow, type: "int", previous: figures.previousActive },
      { label: "New members", value: figures.newMembers, type: "int", previous: figures.previousNew },
    );
    if (figures.renewal.rate != null) {
      kpis.push(
        { label: "Renewal rate", value: figures.renewal.rate, type: "pct", previous: figures.previousRenewal?.rate ?? null, hint: `${figures.renewal.renewed} of ${figures.renewal.ended} renewed` },
        { label: "Members lost", value: figures.renewal.lost, type: "int", previous: figures.previousRenewal?.lost ?? null },
      );
    }
  }
  kpis.push(
    { label: "Check-ins", value: totalCheckIns, type: "int", previous: previousTotalCheckIns },
    { label: "Class sessions", value: classFigures.sessions, type: "int", previous: previousClassFigures?.sessions },
    { label: "Capacity used", value: classFigures.avgCapPct, type: "pct", previous: previousClassFigures?.avgCapPct },
    { label: "No-show rate", value: classFigures.noShowRate, type: "pct", previous: previousClassFigures?.noShowRate },
  );

  const requests = input.packageRequests;
  return {
    title: "Monthly Report",
    period: input.period,
    comparedWith: comparison,
    kpis,
    insights: overviewInsights([money, people, training], 7),
    tables: [
      ...(pending ? [pendingPaymentsTable(pending)] : []),
      ...(requests
        ? [packageRequestsTable(requests.map((r) => ({
            member: r.memberName,
            child: r.childName,
            phone: r.memberPhone,
            asked: packageRequestAskedFor(r, classes),
            source: r.source === "signup" ? "Sign-up" : "Member portal",
            date: ymdInJakarta(r.createdAt) || r.createdAt.slice(0, 10),
            days: packageRequestDaysWaiting(r.createdAt, today),
          })))]
        : []),
      followUpTable("Not Booked Yet", `joined in the last ${w.notBooked} days, no booking yet`, notBooked, "Joined"),
      followUpTable(`Ending in ${w.ending} days`, "offer a renewal", endingSoon, "Ends on"),
      followUpTable("Not Training Lately", `active members with no check-in for ${w.notTraining}+ days`, notTraining, "Last check-in"),
      followUpTable("Expired, Not Renewed", `memberships that ended in the last ${w.expired} days`, expired, "Ended on"),
      followUpTable("Passes to Convert", "daily passes and free trials used up or nearly so", toConvert, "Started"),
      packageRevenueTable(packages, revenue.revenue),
      { ...classSummaryTable(input.sessions), title: "Classes" },
    ],
  };
}
