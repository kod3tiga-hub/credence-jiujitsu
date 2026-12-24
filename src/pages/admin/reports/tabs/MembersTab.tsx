import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import type { ReportRangePreset } from "@/types/report";
import { useQuery } from "@tanstack/react-query";
import { AdminLoadFailed, AdminSlowLine, REPORT_LOAD_SAFETY } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { downloadReport, reportFileName, type ReportFileFormat } from "@/lib/reportExport";
import { todayJakartaYmd } from "@/lib/format";
import { useNavigate } from "react-router-dom";
import type { ComparisonPeriod, RegisterExportFn } from "../AdminReports";
import ReportDelta from "@/components/admin/reports/ReportDelta";
import ReportInsightsCard from "@/components/admin/reports/ReportInsightsCard";
import { ReportSection, ReportSectionNav } from "@/components/admin/reports/ReportSection";
import { memberInsights } from "@/components/admin/reports/reportInsights";
import { activeMembersOn, notTrainingLately, renewalStats } from "@/components/admin/reports/members/memberFollowUp";
import { SEGMENTED_GROUP_CLS, SEGMENTED_ITEM_CLS } from "@/lib/formStyles";
import { cn } from "@/lib/utils";
import RecentNewMembersTable from "@/components/admin/reports/members/RecentNewMembersTable";
import ExpiringSoonTable from "@/components/admin/reports/members/ExpiringSoonTable";
import RecentlyInactiveTable from "@/components/admin/reports/members/RecentlyInactiveTable";
import MembersKpiCards from "@/components/admin/reports/members/MembersKpiCards";
import MembersReportHighlightCard from "@/components/admin/reports/members/MembersReportHighlightCard";
import MembersReportTable from "@/components/admin/reports/members/MembersReportTable";
import {
  fetchAttendanceCounts,
  fetchClassBookings,
  fetchLastCheckIns,
  MEMBERS_REPORT_QUERY,
  fetchMembersReportData,
  type ClassBookings,
} from "@/components/admin/reports/members/membersReportData";
import MemberBreakdownPanel, { type BreakdownScope } from "@/components/admin/reports/members/MemberBreakdownPanel";
import ProgramInterestPanel from "@/components/admin/reports/members/ProgramInterestPanel";
import GiSizesPanel from "@/components/admin/reports/members/GiSizesPanel";
import {
  acquisitionByChannel,
  acquisitionInsights,
  areaInsight,
  isListedArea,
  membersByArea,
  UNKNOWN_KEY,
  type MemberPaid,
} from "@/components/admin/reports/members/acquisitionReport";
import { programInterestInsight, programInterestRows } from "@/components/admin/reports/members/programInterest";
import { giSizeSummary } from "@/lib/giSizing";
import { fetchSizeGuide, type SizeRow } from "@/components/merch/SizeGuideDialog";
import { programLabel, RESIDENCE_OTHER } from "@/lib/memberProfileFields";
import { ADULT_MIN_AGE, getAgeFromDob } from "@/lib/agePolicy";
import { ADULT_BELT_COLORS, KIDS_BELT_COLORS } from "@/lib/beltUtils";
import { useClasses } from "@/hooks/useContent";
import { membersChartGranularity, membersTabDocument } from "@/components/admin/reports/members/membersTabDocument";
import { REPORT_FILE_SLUG } from "@/lib/reportTabs";
import {
  toDateOnly,
  formatDate,
  isDateInRange,
  buildGranularBuckets,
  daysDiff,
  type ChartGranularity,
} from "@/components/admin/reports/members/membersReportAnalytics";
import {
  buildLatestMembershipByUser,
  buildActiveNowSet,
  buildInactiveExpiredNowSet,
  buildMemberById,
  buildKpis,
  resolveChartRangeFromMembers,
  buildGrowthData,
  buildNewMembersData,
  buildPeriodSummary,
  buildPreviousPeriod,
  buildNewMembersChartData,
  buildDonutData,
  sumDonutTotal,
  buildStatusBreakdown,
  buildBeltStripeDistribution,
  buildRecentNewMembersRows,
  buildExpiringSoonRows,
  buildRecentlyInactiveRows,
  buildMemberTableRows,
  selectMostActiveMember,
  type LastPayment,
  type MemberRow,
  type MembershipRow,
} from "@/components/admin/reports/members/membersReportSelectors";

const MemberGrowthChart = lazy(() => import("@/components/admin/reports/members/MemberGrowthChart"));
const NewMembersChartPanel = lazy(() => import("@/components/admin/reports/members/NewMembersChartPanel"));
const ActiveInactivePanel = lazy(() => import("@/components/admin/reports/members/ActiveInactivePanel"));
const BeltDistributionPanel = lazy(() => import("@/components/admin/reports/members/BeltDistributionPanel"));

type Kpis = {
  allTimeMembers: number;
  newMembersFiltered: number;
  activeMembersNow: number;
  inactiveExpiredMembers: number;
};

type NewMembersMode = "count" | "cumulative";

// Shared series colors - keep green/blue identical across Membership Growth,
// New Members, and the Active/Inactive donut.
const SERIES_GREEN = "hsl(138, 18%, 62%)";
const SERIES_BLUE = "hsl(210, 60%, 58%)";

const CHART_COLORS = {
  cumulative: SERIES_GREEN,
  active: SERIES_BLUE,
  newMembers: SERIES_GREEN,
  donutActive: "hsl(142, 71%, 45%)",   // 2-way figures used by CSV/PDF export only
  donutInactive: "hsl(0, 72%, 58%)",
};

// Active/Inactive snapshot palette - green & blue match the growth chart; tan for expiring.
const STATUS_COLORS = {
  active: SERIES_GREEN,
  expiring: "hsl(38, 34%, 64%)",
  inactive: SERIES_BLUE,
};

// Adult and kids belts, for the belt × stripe charts (the file's belt table is built in membersTabDocument.ts).
const ADULT_BELT_ORDER: string[] = ADULT_BELT_COLORS;
const KIDS_BELT_ORDER: string[] = KIDS_BELT_COLORS;

const EXPIRING_WINDOWS = [7, 14, 30] as const;
const NOT_TRAINING_LOOKBACK_DAYS = 120;

// Stable empty fallbacks - referencing `new Map()` inline would break useMemo deps.
const EMPTY_PLAN_MAP = new Map<string, string>();
const EMPTY_CHECKINS = new Map<string, string>();
const EMPTY_MEMBERS: MemberRow[] = [];
const EMPTY_MEMBERSHIPS: MembershipRow[] = [];
const EMPTY_PAYMENT_MAP = new Map<string, LastPayment>();
const EMPTY_ATTENDANCE_MAP = new Map<string, number>();
const EMPTY_PAID_MAP = new Map<string, MemberPaid>();
const EMPTY_CLASSES: { id: string; name: string }[] = [];
const EMPTY_CLASS_BOOKINGS: ClassBookings = { booked: new Set(), byClass: new Map() };
const EMPTY_GUIDE: SizeRow[] = [];

interface Props {
  onRegisterExport: RegisterExportFn;
  dateRange: { from: string | null; to: string | null };
  comparison: ComparisonPeriod | null;
  rangePreset: string;
}

export default function MembersTab({ onRegisterExport, dateRange, comparison, rangePreset }: Props) {
  const navigate = useNavigate();
  const [expiringWindow, setExpiringWindow] = useState<number>(7);
  const [newMembersMode, setNewMembersMode] = useState<NewMembersMode>("count");
  const [chartGranularity, setChartGranularity] = useState<ChartGranularity>("daily");
  const [acquisitionScope, setAcquisitionScope] = useState<BreakdownScope>("new");
  const [areaScope, setAreaScope] = useState<BreakdownScope>("all");
  const [programScope, setProgramScope] = useState<BreakdownScope>("new");
  const { data: liveClasses = EMPTY_CLASSES } = useClasses();
  const classBookingsQuery = useQuery({
    queryKey: ["admin", "members-report", "class-bookings"],
    queryFn: fetchClassBookings,
    staleTime: 60_000,
  });
  const { data: classBookings = EMPTY_CLASS_BOOKINGS } = classBookingsQuery;
  const { data: sizeGuide } = useQuery({ queryKey: ["size-guide"], queryFn: fetchSizeGuide, staleTime: 60_000 });

  const effectiveRange = useMemo(
    () => ({ from: dateRange.from, to: dateRange.to }),
    [dateRange.from, dateRange.to],
  );

  const membersQuery = useQuery({ ...MEMBERS_REPORT_QUERY, queryFn: fetchMembersReportData });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data, isPending: loading } = membersQuery;
  const members = data?.members ?? EMPTY_MEMBERS;
  const memberships = data?.memberships ?? EMPTY_MEMBERSHIPS;
  const planById = data?.planById ?? EMPTY_PLAN_MAP;
  const planTypeById = data?.planTypeById ?? EMPTY_PLAN_MAP;
  const lastPaymentByUser = data?.lastPaymentByUser ?? EMPTY_PAYMENT_MAP;
  const paidByMember = data?.paidByMember ?? EMPTY_PAID_MAP;

  const todayYmd = todayJakartaYmd();

  // Period-scoped engagement: attended bookings per member within the range
  const attFrom = effectiveRange.from || "2020-01-01";
  const attTo = effectiveRange.to || todayYmd;

  const attendanceQuery = useQuery({
    queryKey: ["admin", "members-engagement", attFrom, attTo],
    queryFn: () => fetchAttendanceCounts(attFrom, attTo),
    staleTime: 60_000,
  });
  const { data: attendanceByUser = EMPTY_ATTENDANCE_MAP } = attendanceQuery;

  const { data: previousAttendance = null } = useQuery({
    queryKey: ["admin", "members-engagement", comparison?.from, comparison?.to],
    queryFn: () => fetchAttendanceCounts(comparison!.from, comparison!.to),
    enabled: !!comparison,
    staleTime: 60_000,
  });

  // Last check-in per member - drives "not training lately".
  const checkInsSince = useMemo(() => {
    const d = new Date(`${todayYmd}T12:00:00`);
    d.setDate(d.getDate() - NOT_TRAINING_LOOKBACK_DAYS);
    return d.toISOString().slice(0, 10);
  }, [todayYmd]);
  const lastCheckInsQuery = useQuery({
    queryKey: ["admin", "members-engagement", "last-check-in", checkInsSince],
    queryFn: () => fetchLastCheckIns(checkInsSince),
    staleTime: 60_000,
  });
  const { data: lastCheckIns = EMPTY_CHECKINS } = lastCheckInsQuery;
  // Every figure on the tab reads these: a failed one is the recovery box, never zeros.
  const tabQueries = [membersQuery, classBookingsQuery, attendanceQuery, lastCheckInsQuery];

  const latestMembershipByUser = useMemo(
    () => buildLatestMembershipByUser(memberships),
    [memberships],
  );

  const activeNowSet = useMemo(
    () => buildActiveNowSet(latestMembershipByUser, todayYmd),
    [latestMembershipByUser, todayYmd],
  );

  const inactiveExpiredNowSet = useMemo(
    () => buildInactiveExpiredNowSet(members, latestMembershipByUser, todayYmd),
    [members, latestMembershipByUser, todayYmd],
  );

  const filteredMembers = useMemo(
    () =>
      members.filter((member) =>
        // NEW THIS PERIOD counts by the real member-since date, like the charts and NEW MEMBERS
        // (a legacy member imported this month is not new). Falls back to created_at.
        isDateInRange(toDateOnly(member.joined_at) || toDateOnly(member.created_at), effectiveRange.from, effectiveRange.to),
      ),
    [members, effectiveRange.from, effectiveRange.to],
  );

  const memberById = useMemo(() => buildMemberById(members), [members]);

  const allMemberIds = useMemo(
    () => new Set(members.map((member) => member.id)),
    [members],
  );

  // Comprehensive member directory rows (one per member, period-scoped attendance).
  const memberTableRows = useMemo(
    () =>
      buildMemberTableRows({
        members,
        latestMembershipByUser,
        planById,
        attendanceByUser,
        lastPaymentByUser,
        todayYmd,
      }),
    [members, latestMembershipByUser, planById, attendanceByUser, lastPaymentByUser, todayYmd],
  );

  const mostActiveMember = useMemo(
    () => selectMostActiveMember(memberTableRows),
    [memberTableRows],
  );

  const kpis: Kpis = useMemo(
    () => buildKpis(members.length, filteredMembers.length, activeNowSet.size, inactiveExpiredNowSet.size),
    [members.length, filteredMembers.length, activeNowSet.size, inactiveExpiredNowSet.size],
  );

  const chartRange = useMemo(
    () => resolveChartRangeFromMembers(effectiveRange.from, effectiveRange.to, members, todayYmd),
    [effectiveRange.from, effectiveRange.to, members, todayYmd],
  );

  const granularityOptions = useMemo((): ChartGranularity[] => {
    if (rangePreset === "day" || rangePreset === "yesterday") return ["daily"];
    if (rangePreset === "week" || rangePreset === "last_week" || rangePreset === "last_7_days") return ["daily", "weekly"];
    if (rangePreset === "month" || rangePreset === "last_month") return ["daily", "weekly", "monthly"];
    if (rangePreset === "year") return ["daily", "weekly", "monthly"];
    if (rangePreset === "all") return ["yearly", "monthly"];
    if (effectiveRange.from && effectiveRange.to) {
      const span = daysDiff(effectiveRange.from, effectiveRange.to);
      if (span <= 7) return ["daily"];
      if (span <= 90) return ["daily", "weekly", "monthly"];
      if (span <= 365) return ["weekly", "monthly"];
      return ["monthly", "yearly"];
    }
    return ["daily", "weekly", "monthly"];
  }, [rangePreset, effectiveRange.from, effectiveRange.to]);

  useEffect(() => {
    setChartGranularity((current) => membersChartGranularity(rangePreset, effectiveRange.from, effectiveRange.to, current));
  }, [rangePreset, effectiveRange.from, effectiveRange.to]);

  const buckets = useMemo(
    () => buildGranularBuckets(chartRange.from, chartRange.to, chartGranularity),
    [chartRange.from, chartRange.to, chartGranularity],
  );

  const growthData = useMemo(
    () => buildGrowthData(buckets, members, memberships),
    [buckets, members, memberships],
  );

  const newMembersData = useMemo(
    () => buildNewMembersData(buckets, members),
    [buckets, members],
  );

  const newMembersTotal = useMemo(
    () => newMembersData.reduce((sum, item) => sum + item.newMembers, 0),
    [newMembersData],
  );

  const periodSummary = useMemo(
    () => buildPeriodSummary(rangePreset as ReportRangePreset, effectiveRange.from, effectiveRange.to),
    [rangePreset, effectiveRange.from, effectiveRange.to],
  );

  const previousPeriod = useMemo(() => buildPreviousPeriod(comparison, members), [comparison, members]);

  // NEW THIS PERIOD counts by join date in the selected range, like the comparison count.
  const newMembersTrend = <ReportDelta current={filteredMembers.length} previous={previousPeriod?.count} />;
  const previousActive = useMemo(
    () => (comparison ? activeMembersOn(memberships, comparison.to) : null),
    [comparison, memberships],
  );
  const activeTrend = <ReportDelta current={activeNowSet.size} previous={previousActive} />;

  const totalCheckIns = useMemo(() => [...attendanceByUser.values()].reduce((s, n) => s + n, 0), [attendanceByUser]);
  const previousCheckIns = useMemo(
    () => (previousAttendance ? [...previousAttendance.values()].reduce((s, n) => s + n, 0) : null),
    [previousAttendance],
  );
  const renewal = useMemo(
    () => (effectiveRange.from && effectiveRange.to ? renewalStats(memberships, planTypeById, { from: effectiveRange.from, to: effectiveRange.to }) : null),
    [memberships, planTypeById, effectiveRange.from, effectiveRange.to],
  );
  const previousRenewal = useMemo(
    () => (comparison ? renewalStats(memberships, planTypeById, comparison) : null),
    [memberships, planTypeById, comparison],
  );

  const newMembersChartData = useMemo(
    () => buildNewMembersChartData(newMembersData, newMembersMode),
    [newMembersData, newMembersMode],
  );

  const isNewMembersEmpty = useMemo(
    () => newMembersChartData.every((item) => item.chartValue === 0),
    [newMembersChartData],
  );

  const donutData = useMemo(
    () => buildDonutData(kpis, CHART_COLORS.donutActive, CHART_COLORS.donutInactive),
    [kpis],
  );

  const activeInactiveTotal = useMemo(
    () => sumDonutTotal(donutData),
    [donutData],
  );

  const activeRate = useMemo(
    () => (activeInactiveTotal > 0 ? (kpis.activeMembersNow / activeInactiveTotal) * 100 : 0),
    [kpis.activeMembersNow, activeInactiveTotal],
  );

  const inactiveRate = useMemo(
    () => (activeInactiveTotal > 0 ? (kpis.inactiveExpiredMembers / activeInactiveTotal) * 100 : 0),
    [kpis.inactiveExpiredMembers, activeInactiveTotal],
  );

  // Belt × stripe distribution - separate adult and kids belts.
  const adultMembers = useMemo(() => members.filter((m) => m.member_type !== "child"), [members]);
  const kidMembers   = useMemo(() => members.filter((m) => m.member_type === "child"),  [members]);

  const adultBeltDistribution = useMemo(
    () => buildBeltStripeDistribution(adultMembers, ADULT_BELT_ORDER),
    [adultMembers],
  );
  const kidsBeltDistribution = useMemo(
    () => buildBeltStripeDistribution(kidMembers, KIDS_BELT_ORDER),
    [kidMembers],
  );

  const recentNewMembers = useMemo(
    // "Recent New Members" follows the shared date-range filter like the rest of this
    // report, not all-time - use the already-range-filtered member set.
    () => buildRecentNewMembersRows(filteredMembers, latestMembershipByUser, todayYmd),
    [filteredMembers, latestMembershipByUser, todayYmd],
  );

  const recentNewMembersPreview = useMemo(
    () => recentNewMembers.slice(0, 5),
    [recentNewMembers],
  );

  const expiringSoonMembers = useMemo(
    () => buildExpiringSoonRows(latestMembershipByUser, allMemberIds, memberById, todayYmd, Number.MAX_SAFE_INTEGER, expiringWindow),
    [latestMembershipByUser, allMemberIds, memberById, todayYmd, expiringWindow],
  );

  const expiringSoonMembersPreview = useMemo(
    () => expiringSoonMembers.slice(0, 5),
    [expiringSoonMembers],
  );

  // Three-way snapshot for the Active/Inactive donut - always the 7-day window, whatever the list shows.
  const expiringIn7 = useMemo(
    () => buildExpiringSoonRows(latestMembershipByUser, allMemberIds, memberById, todayYmd, Number.MAX_SAFE_INTEGER, 7).length,
    [latestMembershipByUser, allMemberIds, memberById, todayYmd],
  );
  const statusBreakdown = useMemo(
    () => buildStatusBreakdown(kpis.activeMembersNow, expiringIn7, kpis.inactiveExpiredMembers, STATUS_COLORS),
    [kpis.activeMembersNow, expiringIn7, kpis.inactiveExpiredMembers],
  );

  const notTrainingCount = useMemo(
    () => notTrainingLately({ latest: latestMembershipByUser, memberships, memberById, planById, planTypeById, today: todayYmd }, lastCheckIns).length,
    [latestMembershipByUser, memberships, memberById, planById, planTypeById, todayYmd, lastCheckIns],
  );

  // How members found us (acquisitionReport.ts)
  const previousJoiners = useMemo(
    () => (comparison
      ? members.filter((m) => isDateInRange(toDateOnly(m.joined_at) || toDateOnly(m.created_at), comparison.from, comparison.to))
      : null),
    [members, comparison],
  );
  const newAcquisition = useMemo(
    () => acquisitionByChannel(filteredMembers, { paidByMember, activeNow: activeNowSet, previousMembers: previousJoiners }),
    [filteredMembers, paidByMember, activeNowSet, previousJoiners],
  );
  const allAcquisition = useMemo(
    () => acquisitionByChannel(members, { paidByMember, activeNow: activeNowSet }),
    [members, paidByMember, activeNowSet],
  );
  // Where members live · Signed up for vs trains in · Gi sizes
  const newByArea = useMemo(
    () => membersByArea(filteredMembers, { paidByMember, activeNow: activeNowSet, previousMembers: previousJoiners }),
    [filteredMembers, paidByMember, activeNowSet, previousJoiners],
  );
  const allByArea = useMemo(
    () => membersByArea(members, { paidByMember, activeNow: activeNowSet }),
    [members, paidByMember, activeNowSet],
  );
  const programLabelOf = useMemo(
    () => (key: string) => (key === UNKNOWN_KEY ? "Not answered" : programLabel(key, liveClasses) === "—" ? "A removed class" : programLabel(key, liveClasses)),
    [liveClasses],
  );
  const newProgramRows = useMemo(
    () => programInterestRows(filteredMembers, classBookings, programLabelOf),
    [filteredMembers, classBookings, programLabelOf],
  );
  const allProgramRows = useMemo(
    () => programInterestRows(members, classBookings, programLabelOf),
    [members, classBookings, programLabelOf],
  );
  const programRows = programScope === "new" ? newProgramRows : allProgramRows;
  const giSizes = useMemo(
    () => giSizeSummary(
      members.map((m) => {
        const age = getAgeFromDob(m.date_of_birth);
        return { id: m.id, height_cm: m.height_cm, weight_kg: m.weight_kg, isKid: age != null ? age < ADULT_MIN_AGE : m.member_type === "child" };
      }),
      sizeGuide?.gi ?? EMPTY_GUIDE,
      activeNowSet,
    ),
    [members, sizeGuide, activeNowSet],
  );

  const acquisitionLines = useMemo(() => {
    const extra = [areaInsight(allByArea), programInterestInsight(allProgramRows)].filter((l): l is string => !!l);
    return [...acquisitionInsights(newAcquisition), ...extra];
  }, [newAcquisition, allByArea, allProgramRows]);

  const insights = useMemo(
    () => memberInsights({
      newMembers: filteredMembers.length,
      previousNewMembers: previousPeriod?.count ?? null,
      activeNow: activeNowSet.size,
      previousActive,
      renewal,
      endingSoon: expiringSoonMembers.length,
      endingWindow: expiringWindow,
      notTraining: notTrainingCount,
      checkIns: totalCheckIns,
      previousCheckIns,
      compareLabel: comparison?.label,
      acquisition: acquisitionLines,
    }),
    [filteredMembers.length, previousPeriod, activeNowSet.size, previousActive, renewal, expiringSoonMembers.length, expiringWindow, notTrainingCount, totalCheckIns, previousCheckIns, comparison?.label, acquisitionLines],
  );

  const recentlyInactiveMembers = useMemo(
    () => buildRecentlyInactiveRows(members, latestMembershipByUser, allMemberIds, memberById, todayYmd),
    [members, latestMembershipByUser, allMemberIds, memberById, todayYmd],
  );

  const recentlyInactiveMembersPreview = useMemo(
    () => recentlyInactiveMembers.slice(0, 5),
    [recentlyInactiveMembers],
  );

  const rangeLabel = `${effectiveRange.from || "all"}_to_${effectiveRange.to || "all"}`;

  const exportRef = useRef<(fmt: ReportFileFormat) => Promise<void>>(async () => {});
  useEffect(() => { onRegisterExport((fmt) => exportRef.current(fmt)); }, [onRegisterExport]);

  const goToMemberOps = () => {
    navigate("/admin/members");
  };

  exportRef.current = (fmt) =>
    downloadReport(
      membersTabDocument({
        data: { members, memberships, planById, planTypeById, lastPaymentByUser, paidByMember },
        classBookings,
        giGuide: sizeGuide?.gi ?? EMPTY_GUIDE,
        classes: liveClasses,
        attendanceByUser,
        previousAttendance,
        lastCheckIns,
        from: effectiveRange.from,
        to: effectiveRange.to,
        comparison,
        today: todayYmd,
        endingWindow: expiringWindow,
        chartGranularity,
      }),
      fmt,
      reportFileName(REPORT_FILE_SLUG.members, { from: effectiveRange.from, to: effectiveRange.to }, fmt),
    );

  if (loading) {
    return (
      <div className="space-y-6 pt-6">
        <div className="h-14 rounded-xl bg-muted/30 animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((item) => (
            <div key={item} className="h-28 rounded-xl bg-muted/30 animate-pulse" />
          ))}
        </div>
        <div className="h-80 rounded-xl bg-muted/30 animate-pulse" />
        <AdminSlowLine />
      </div>
    );
  }

  if (loadFailed(tabQueries)) {
    return (
      <div className="pt-4">
        <AdminLoadFailed title="Couldn't load the member figures" queries={tabQueries} safety={REPORT_LOAD_SAFETY} />
      </div>
    );
  }

  return (
    <div className="space-y-8 pt-2">
      <ReportSectionNav tab="members" sections={["summary", "highlights", "trends", "breakdown", "more", "lists"]} />

      <ReportSection tab="members" id="summary">
        <div data-help="reports-members-insights">
          <ReportInsightsCard insights={insights} />
        </div>

        {/* Summary metrics - Expiring Soon lives here */}
        <div data-help="reports-members-kpis">
          <MembersKpiCards
            kpis={kpis}
            trends={{ newMembersTrend, activeTrend }}
            expiringSoon={expiringSoonMembers.length}
            expiringWindow={expiringWindow}
            extraStats={renewal?.rate != null ? [{
              label: "RENEWAL RATE",
              value: `${Math.round(renewal.rate)}%`,
              tone: renewal.rate >= 70 ? "success" : renewal.rate >= 50 ? "warning" : "error",
              grade: true,
              sublabel: `${renewal.renewed}/${renewal.ended}`,
              trend: <ReportDelta current={renewal.rate} previous={previousRenewal?.rate ?? null} />,
            }] : []}
          />
        </div>
      </ReportSection>

      <ReportSection tab="members" id="highlights">
        {/* Highlight - most active member this period */}
        <MembersReportHighlightCard
          mostActive={mostActiveMember}
          periodLabel={periodSummary}
        />
      </ReportSection>

      <ReportSection tab="members" id="trends">
        <Suspense fallback={<div className="h-80 rounded-xl bg-muted/30 animate-pulse" />}>
          <MemberGrowthChart
            data={growthData}
            cumulativeColor={CHART_COLORS.cumulative}
            activeColor={CHART_COLORS.active}
            granularity={chartGranularity}
            granularityOptions={granularityOptions}
            onGranularityChange={setChartGranularity}
          />
        </Suspense>

        <Suspense fallback={<div className="h-96 rounded-xl bg-muted/30 animate-pulse" />}>
          <div className="grid lg:grid-cols-2 gap-6">
            <NewMembersChartPanel
              mode={newMembersMode}
              onModeChange={setNewMembersMode}
              isEmpty={isNewMembersEmpty}
              data={newMembersChartData}
              barColor={CHART_COLORS.newMembers}
            />
            <ActiveInactivePanel
              total={statusBreakdown.total}
              slices={statusBreakdown.slices}
            />
          </div>
        </Suspense>
      </ReportSection>

      <ReportSection tab="members" id="breakdown">
        <Suspense fallback={<div className="h-96 rounded-xl bg-muted/30 animate-pulse" />}>
          <MemberBreakdownPanel
            data-help="reports-acquisition"
            title="HOW MEMBERS FOUND US"
            subtitle="From “How did you hear about us?” — which channels bring members who pay and stay."
            columnLabel="Channel"
            summary={acquisitionScope === "new" ? newAcquisition : allAcquisition}
            scope={acquisitionScope}
            onScopeChange={setAcquisitionScope}
            onOpenRow={(channel) => navigate(`/admin/members?referral=${channel === UNKNOWN_KEY ? "none" : channel}`)}
          />

          <ProgramInterestPanel
            rows={programRows}
            scope={programScope}
            onScopeChange={setProgramScope}
            onOpenRow={(program) => navigate(`/admin/members?program=${encodeURIComponent(program === UNKNOWN_KEY ? "none" : program)}`)}
          />

          <BeltDistributionPanel
            adultDistribution={adultBeltDistribution}
            kidsDistribution={kidsBeltDistribution}
          />
        </Suspense>
      </ReportSection>

      <ReportSection tab="members" id="more" collapsed={{ summary: "Where members live and gi sizes", help: "reports-more-detail" }}>
        <Suspense fallback={<div className="h-96 rounded-xl bg-muted/30 animate-pulse" />}>
          <MemberBreakdownPanel
            data-help="reports-areas"
            title="WHERE MEMBERS LIVE"
            subtitle="From “Area of residence” — where to advertise, and which areas stay active."
            columnLabel="Area"
            summary={areaScope === "new" ? newByArea : allByArea}
            scope={areaScope}
            onScopeChange={setAreaScope}
            onOpenRow={(area) => navigate(`/admin/members?area=${encodeURIComponent(
              area === UNKNOWN_KEY ? "none" : isListedArea(area) ? area : RESIDENCE_OTHER,
            )}`)}
          />

          <GiSizesPanel summary={giSizes} onOpenSizeGuide={() => navigate("/admin/merch/products")} />
        </Suspense>
      </ReportSection>

      <ReportSection tab="members" id="lists">
        {/* Member directory (preview - full list lives on the Members ops page) */}
        <MembersReportTable
          rows={memberTableRows}
          formatDate={formatDate}
          resetSignal={rangeLabel}
          preview
          onShowMore={goToMemberOps}
          onOpenAttendance={() => navigate(
            effectiveRange.from && effectiveRange.to
              ? `/admin/reports/members/attendance?reportRange=custom&reportFrom=${effectiveRange.from}&reportTo=${effectiveRange.to}`
              : "/admin/reports/members/attendance?reportRange=all",
          )}
        />

        <div className="space-y-6">
          <RecentNewMembersTable
            rows={recentNewMembersPreview}
            totalFilteredMembers={filteredMembers.length}
            onShowMore={() => navigate(
              effectiveRange.from && effectiveRange.to
                ? `/admin/reports/members/recent-new?reportRange=custom&reportFrom=${effectiveRange.from}&reportTo=${effectiveRange.to}`
                : "/admin/reports/members/recent-new?reportRange=all",
            )}
            formatDate={formatDate}
          />

          <div className="grid lg:grid-cols-2 gap-6">
            <ExpiringSoonTable
              rows={expiringSoonMembersPreview}
              onShowMore={() => navigate(`/admin/reports/members/expiring-soon?window=${expiringWindow}`)}
              formatDate={formatDate}
              windowDays={expiringWindow}
              headerControl={
                <div data-help="reports-members-expiring-window" className={SEGMENTED_GROUP_CLS} role="group" aria-label="Ending within">
                  {EXPIRING_WINDOWS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setExpiringWindow(d)}
                      className={cn(SEGMENTED_ITEM_CLS, expiringWindow === d ? "bg-accent text-background" : "text-muted-foreground hover:text-foreground")}
                    >
                      {d}d
                    </button>
                  ))}
                </div>
              }
            />
            <RecentlyInactiveTable
              rows={recentlyInactiveMembersPreview}
              onShowMore={() => navigate("/admin/reports/members/recently-inactive")}
              formatDate={formatDate}
            />
          </div>
        </div>
      </ReportSection>

      {(!effectiveRange.from || !effectiveRange.to) && (
        <div className="text-xs text-muted-foreground">
          Showing full available timeline based on registered members.
        </div>
      )}
    </div>
  );
}
