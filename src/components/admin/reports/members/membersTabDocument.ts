import type { ReportDocument } from "@/lib/reportExport";
import type { ReportRangePreset } from "@/types/report";
import { ADULT_MIN_AGE, getAgeFromDob } from "@/lib/agePolicy";
import { BELT_COLOR_ORDER, beltBase, type BeltBase } from "@/lib/beltUtils";
import { giSizeSummary } from "@/lib/giSizing";
import { programLabel } from "@/lib/memberProfileFields";
import type { SizeRow } from "@/components/merch/SizeGuideDialog";
import { memberInsights } from "@/components/admin/reports/reportInsights";
import { acquisitionByChannel, acquisitionInsights, areaInsight, membersByArea, UNKNOWN_KEY } from "./acquisitionReport";
import { activeMembersOn, notTrainingLately, renewalStats } from "./memberFollowUp";
import { buildGranularBuckets, daysDiff, isDateInRange, toDateOnly, type ChartGranularity } from "./membersReportAnalytics";
import type { ClassBookings, MembersData } from "./membersReportData";
import {
  breakdownTable,
  beltTable,
  endingSoonTable,
  giSizesTable,
  growthTable,
  inactiveTable,
  memberDirectoryTable,
  memberKpiList,
  newMembersTable,
  programInterestTable,
} from "./membersReportExport";
import {
  buildActiveNowSet,
  buildBeltDistributionData,
  buildExpiringSoonRows,
  buildGrowthData,
  buildInactiveExpiredNowSet,
  buildLatestMembershipByUser,
  buildMemberById,
  buildMemberTableRows,
  buildPreviousPeriod,
  buildRecentlyInactiveRows,
  buildRecentNewMembersRows,
  resolveChartRangeFromMembers,
} from "./membersReportSelectors";
import { programInterestInsight, programInterestRows } from "./programInterest";

/** How long ahead the Ending soon list looks when the Member tab opens (its picker offers 7, 14, 30). */
export const MEMBERS_ENDING_WINDOW = 7;

// The belt counts table: every belt (13 IBJJF kids belts + the adult ones), a bar belt in its plain colour.
const BELT_ORDER: string[] = ["no_belt", ...BELT_COLOR_ORDER];
const BASE_BELT_COLORS: Record<BeltBase, string> = {
  white: "#f3f4f6",
  grey: "#9E9E9E",
  yellow: "#FDD835",
  orange: "#FB8C00",
  green: "#43A047",
  blue: "#3b82f6",
  purple: "#8b5cf6",
  brown: "#a16207",
  black: "#4b5563",
};
const BELT_COLORS: Record<string, string> = {
  no_belt: "#9ca3af",
  ...Object.fromEntries(BELT_COLOR_ORDER.map((c) => [c, BASE_BELT_COLORS[beltBase(c)]])),
};

/**
 * The growth chart's step when the Member tab opens on a period (the file's Growth table uses it
 * too): by day up to a month, by week or month for a year, by year for All Time; a custom range by
 * its length. `fallback` is kept for a custom range with no dates yet.
 */
export function membersChartGranularity(
  preset: ReportRangePreset | string,
  from: string | null,
  to: string | null,
  fallback: ChartGranularity = "daily",
): ChartGranularity {
  if (["day", "yesterday", "last_7_days", "week", "last_week", "month", "last_month"].includes(preset)) return "daily";
  if (preset === "year") return "monthly";
  if (preset === "all") return "yearly";
  if (from && to) {
    const span = daysDiff(from, to);
    if (span <= 90) return "daily";
    if (span <= 365) return "weekly";
    return "monthly";
  }
  return fallback;
}

/**
 * Reports → Member's **Download** file: the tab's Download and Ask's "download laporan
 * member …" both build it here, from the tab's queries. `previousAttendance` is the comparison
 * period's check-ins (null until loaded); `classes` names the programs (`useClasses`).
 */
export function membersTabDocument(input: {
  data: MembersData;
  classBookings: ClassBookings;
  giGuide: SizeRow[];
  classes: { id: string; name: string }[];
  attendanceByUser: Map<string, number>;
  previousAttendance: Map<string, number> | null;
  lastCheckIns: Map<string, string>;
  from: string | null;
  to: string | null;
  comparison: { from: string; to: string; label: string } | null;
  today: string;
  endingWindow?: number;
  chartGranularity: ChartGranularity;
}): ReportDocument {
  const { data, comparison, today, from, to } = input;
  const { members, memberships, planById, planTypeById, lastPaymentByUser, paidByMember } = data;
  const endingWindow = input.endingWindow ?? MEMBERS_ENDING_WINDOW;
  const joinedIn = (a: string | null, b: string | null) =>
    members.filter((m) => isDateInRange(toDateOnly(m.joined_at) || toDateOnly(m.created_at), a, b));

  const latest = buildLatestMembershipByUser(memberships);
  const activeNow = buildActiveNowSet(latest, today);
  const inactive = buildInactiveExpiredNowSet(members, latest, today);
  // NEW THIS PERIOD counts by the real member-since date (a legacy member imported this month is not new).
  const newMembers = joinedIn(from, to);
  const memberById = buildMemberById(members);
  const allIds = new Set(members.map((m) => m.id));
  const previousPeriod = buildPreviousPeriod(comparison, members);
  const previousActive = comparison ? activeMembersOn(memberships, comparison.to) : null;
  const sum = (m: Map<string, number>) => [...m.values()].reduce((s, n) => s + n, 0);
  const checkIns = sum(input.attendanceByUser);
  const previousCheckIns = input.previousAttendance ? sum(input.previousAttendance) : null;
  const renewal = from && to ? renewalStats(memberships, planTypeById, { from, to }) : null;
  const previousRenewal = comparison ? renewalStats(memberships, planTypeById, comparison) : null;
  const endingSoon = buildExpiringSoonRows(latest, allIds, memberById, today, Number.MAX_SAFE_INTEGER, endingWindow);
  const notTraining = notTrainingLately({ latest, memberships, memberById, planById, planTypeById, today }, input.lastCheckIns).length;

  // How members found us · where they live · signed up for vs trains in · Gi sizes.
  const previousJoiners = comparison ? joinedIn(comparison.from, comparison.to) : null;
  const newAcquisition = acquisitionByChannel(newMembers, { paidByMember, activeNow, previousMembers: previousJoiners });
  const allAcquisition = acquisitionByChannel(members, { paidByMember, activeNow });
  const allByArea = membersByArea(members, { paidByMember, activeNow });
  const labelOf = (key: string) => {
    if (key === UNKNOWN_KEY) return "Not answered";
    const label = programLabel(key, input.classes);
    return label === "—" ? "A removed class" : label;
  };
  const allProgramRows = programInterestRows(members, input.classBookings, labelOf);
  const giSizes = giSizeSummary(
    members.map((m) => {
      const age = getAgeFromDob(m.date_of_birth);
      return { id: m.id, height_cm: m.height_cm, weight_kg: m.weight_kg, isKid: age != null ? age < ADULT_MIN_AGE : m.member_type === "child" };
    }),
    input.giGuide,
    activeNow,
  );
  const acquisitionLines = [
    ...acquisitionInsights(newAcquisition),
    ...[areaInsight(allByArea), programInterestInsight(allProgramRows)].filter((l): l is string => !!l),
  ];

  const chartRange = resolveChartRangeFromMembers(from, to, members, today);
  const growth = buildGrowthData(buildGranularBuckets(chartRange.from, chartRange.to, input.chartGranularity), members, memberships);
  const phoneOf = (id: string) => {
    const m = memberById.get(id);
    return m?.phone || m?.guardian_phone || null;
  };

  return {
    title: "Members Report",
    period: { from, to },
    comparedWith: comparison,
    kpis: memberKpiList(
      {
        total: members.length,
        newMembers: newMembers.length,
        activeNow: activeNow.size,
        inactive: inactive.size,
        endingSoon: endingSoon.length,
        endingWindow,
        renewal,
        checkIns,
      },
      comparison
        ? { newMembers: previousPeriod?.count ?? 0, active: previousActive ?? 0, renewal: previousRenewal, checkIns: previousCheckIns ?? 0 }
        : null,
    ),
    insights: memberInsights({
      newMembers: newMembers.length,
      previousNewMembers: previousPeriod?.count ?? null,
      activeNow: activeNow.size,
      previousActive,
      renewal,
      endingSoon: endingSoon.length,
      endingWindow,
      notTraining,
      checkIns,
      previousCheckIns,
      compareLabel: comparison?.label,
      acquisition: acquisitionLines,
    }),
    tables: [
      endingSoonTable(endingSoon, endingWindow),
      inactiveTable(buildRecentlyInactiveRows(members, latest, allIds, memberById, today)),
      // Recent New Members follows the period like the rest of this report, not all time.
      newMembersTable(buildRecentNewMembersRows(newMembers, latest, today)),
      breakdownTable(newAcquisition, { title: "How Members Found Us", columnLabel: "Channel", scopeNote: "new members in the selected period" }),
      breakdownTable(allAcquisition, { title: "How Members Found Us (all)", columnLabel: "Channel", scopeNote: "all members" }),
      breakdownTable(allByArea, { title: "Where Members Live", columnLabel: "Area", scopeNote: "all members" }),
      programInterestTable(allProgramRows),
      giSizesTable(giSizes),
      memberDirectoryTable(
        buildMemberTableRows({ members, latestMembershipByUser: latest, planById, attendanceByUser: input.attendanceByUser, lastPaymentByUser, todayYmd: today }),
        phoneOf,
      ),
      growthTable(growth),
      beltTable(buildBeltDistributionData(members, BELT_ORDER, BELT_COLORS)),
    ],
  };
}
