import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import ReportDelta from "@/components/admin/reports/ReportDelta";
import ReportInsightsCard from "@/components/admin/reports/ReportInsightsCard";
import { AdminLoadFailed, AdminSlowLine, REPORT_LOAD_SAFETY } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import type { RecordTarget } from "@/lib/recordLinks";
import type { FollowUpItem } from "@/components/admin/reports/overview/FollowUpList";
import FollowUpBoard, { type FollowUpListDef } from "@/components/admin/reports/overview/FollowUpBoard";
import ScoreCard from "@/components/admin/reports/overview/ScoreCard";
import {
  PACKAGE_REQUESTS_LINK,
  PENDING_PAYMENTS_LINK,
  usePackageRequestsWaiting,
  usePendingPayments,
  useUnpaidInvoices,
} from "@/components/admin/reports/usePendingPayments";
import { useClasses } from "@/hooks/useContent";
import { PROGRAM_DROP_IN, PROGRAM_PRIVATE, programLabel } from "@/lib/memberProfileFields";
import {
  classInsights,
  memberInsights,
  overviewInsights,
  revenueInsights,
} from "@/components/admin/reports/reportInsights";
import { fetchClassSessions } from "@/components/admin/reports/classes/classSessionsData";
import { classKpis } from "@/components/admin/reports/classes/classReportExport";
import {
  fetchAttendanceCounts,
  fetchBookedMemberIds,
  MEMBERS_REPORT_QUERY,
  fetchMembersReportData,
} from "@/components/admin/reports/members/membersReportData";
import {
  activeMembersOn,
  expiredNotRenewed,
  isActiveToday,
  membershipsEndingSoon,
  notTrainingLately,
  passesToConvert,
  renewalStats,
  signedUpNotBooked,
  type FollowUpRow,
} from "@/components/admin/reports/members/memberFollowUp";
import {
  followUpContext,
  lastCheckInsQuery,
  lastCheckInsSince,
  noCheckInDaysFromSearch,
} from "@/components/admin/reports/members/membersNotTraining";
import {
  EMPTY_PAYMENTS,
  EMPTY_PROOF_EDITED_IDS,
  fetchPaymentLedger,
  REVENUE_DATA_QUERY,
  filterPaymentsInRange,
} from "@/components/admin/reports/revenue/paymentLedgerData";
import {
  buildComparisonKpis,
  buildNeedsReviewPayments,
  buildPackageRevenue,
  buildRevenueKpis,
} from "@/components/admin/reports/revenue/revenueReportSelectors";
import { downloadReport, formatReportDate, reportFileName, type ReportFileFormat } from "@/lib/reportExport";
import { rangeDays } from "@/lib/reportPeriod";
import { addDays, formatIDR, formatYmd, parseYmd, todayJakartaYmd } from "@/lib/format";
import { followUpMessage, type FollowUpKind } from "@/lib/whatsapp";
import { SEGMENTED_GROUP_CLS, SEGMENTED_ITEM_CLS } from "@/lib/formStyles";
import { cn } from "@/lib/utils";
import { REPORT_FILE_SLUG, reportTabHref } from "@/lib/reportTabs";
import { overviewTabDocument, packageRequestAskedFor, packageRequestDaysWaiting } from "@/components/admin/reports/overview/overviewTabDocument";
import type { ReportDateRange } from "@/types/report";
import type { ComparisonPeriod, RegisterExportFn } from "../AdminReports";

// The look-ahead / look-back each follow-up list offers (the defaults are the *_DAYS below).
const ENDING_WINDOWS = [7, 14, 30] as const;
const ENDING_DAYS = 14;
const NOT_TRAINING_WINDOWS = [7, 14, 30] as const;
const EXPIRED_WINDOWS = [30, 60, 90] as const;
const NOT_BOOKED_WINDOWS = [7, 14, 30] as const;
/** Defaults - also what the insights above count with, so they do not move with a list's picker. */
const NOT_TRAINING_DAYS = 14;
const EXPIRED_WITHIN_DAYS = 30;
/** "Not booked yet": members who joined within this many days. */
const NOT_BOOKED_DAYS = 30;

const EMPTY_MAP = new Map<string, string>();
const EMPTY_COUNTS = new Map<string, number>();

interface Props {
  onRegisterExport: RegisterExportFn;
  dateRange: ReportDateRange;
  comparison: ComparisonPeriod | null;
}


/**
 * Reports → Overview: the page an owner reads at the end of the month and an admin opens every
 * morning. Top: how the period went against the comparison period (money, members, training) and
 * what stands out. Bottom: who to contact today, each with a WhatsApp button.
 */
export default function OverviewTab({ onRegisterExport, dateRange, comparison }: Props) {
  const navigate = useNavigate();
  const today = todayJakartaYmd();
  const from = dateRange.from || "2020-01-01";
  const to = dateRange.to || today;
  const [endingWindow, setEndingWindow] = useState<number>(ENDING_DAYS);
  // Ask opens this list on any window (`?followUp=not-training&noCheckIn=45`, membersNotTraining.ts);
  // a new address while the tab is open moves it too.
  const [searchParams] = useSearchParams();
  const noCheckInFromUrl = noCheckInDaysFromSearch(searchParams);
  const [notTrainingWindow, setNotTrainingWindow] = useState<number>(noCheckInFromUrl ?? NOT_TRAINING_DAYS);
  useEffect(() => {
    if (noCheckInFromUrl) setNotTrainingWindow(noCheckInFromUrl);
  }, [noCheckInFromUrl]);
  const [expiredWindow, setExpiredWindow] = useState<number>(EXPIRED_WITHIN_DAYS);
  const [notBookedWindow, setNotBookedWindow] = useState<number>(NOT_BOOKED_DAYS);

  // Data - the same query keys as the other tabs, so the cache is shared
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const membersQuery = useQuery({ ...MEMBERS_REPORT_QUERY, queryFn: fetchMembersReportData });
  const { data: membersData, isPending: membersLoading } = membersQuery;
  const ledgerQuery = useQuery({ ...REVENUE_DATA_QUERY, queryFn: fetchPaymentLedger });
  const { data: ledger, isPending: ledgerLoading } = ledgerQuery;
  const sessionsQuery = useQuery({
    queryKey: ["admin", "class-sessions", from, to],
    queryFn: () => fetchClassSessions(from, to),
    staleTime: 60_000,
  });
  const { data: sessions = [], isPending: sessionsLoading } = sessionsQuery;
  const sessionsFailed = loadFailed(sessionsQuery);
  const { data: previousSessions = null } = useQuery({
    queryKey: ["admin", "class-sessions", comparison?.from, comparison?.to],
    queryFn: () => fetchClassSessions(comparison!.from, comparison!.to),
    enabled: !!comparison,
    staleTime: 60_000,
  });
  const checkInsQuery = useQuery({
    queryKey: ["admin", "members-engagement", from, to],
    queryFn: () => fetchAttendanceCounts(from, to),
    staleTime: 60_000,
  });
  const { data: checkIns = EMPTY_COUNTS } = checkInsQuery;
  const { data: previousCheckIns = null } = useQuery({
    queryKey: ["admin", "members-engagement", comparison?.from, comparison?.to],
    queryFn: () => fetchAttendanceCounts(comparison!.from, comparison!.to),
    enabled: !!comparison,
    staleTime: 60_000,
  });
  // Far enough back for the widest window shown; Ask counts from the same query.
  const checkInsSince = lastCheckInsSince(today, notTrainingWindow);
  const lastCheckInsResult = useQuery(lastCheckInsQuery(checkInsSince));
  const { data: lastCheckIns = EMPTY_MAP } = lastCheckInsResult;
  const { pending } = usePendingPayments();
  const { unpaid: unpaidInvoices } = useUnpaidInvoices();
  const { requests: packageRequests } = usePackageRequestsWaiting();
  const { data: classes = [] } = useClasses();
  // A week of slack before the join window, in case a member-since date was set back by hand.
  const bookedSince = formatYmd(addDays(parseYmd(today), -(Math.max(...NOT_BOOKED_WINDOWS) + 7)));
  const bookedIdsQuery = useQuery({
    queryKey: ["admin", "booked-members", bookedSince],
    queryFn: () => fetchBookedMemberIds(bookedSince),
    staleTime: 60_000,
  });
  const { data: bookedIds } = bookedIdsQuery;
  // Members, money, check-ins and bookings feed every score and follow-up list: without one the
  // tab would show zeros and empty lists, so it shows the recovery box.
  // The class figures alone failing keeps the rest, with its own box below.
  const coreQueries = [membersQuery, ledgerQuery, checkInsQuery, lastCheckInsResult, bookedIdsQuery];

  // Money
  const payments = ledger?.payments ?? EMPTY_PAYMENTS;
  const plans = ledger?.plans;
  const proofEditedIds = ledger?.proofEditedIds ?? EMPTY_PROOF_EDITED_IDS;
  const paymentsInRange = useMemo(() => filterPaymentsInRange(payments, from, to), [payments, from, to]);
  const revenue = useMemo(() => buildRevenueKpis(paymentsInRange, rangeDays(from, to)), [paymentsInRange, from, to]);
  const previousRevenue = useMemo(() => buildComparisonKpis(payments, comparison), [payments, comparison]);
  const packages = useMemo(() => buildPackageRevenue(paymentsInRange, plans ?? []), [paymentsInRange, plans]);
  const proofRisk = useMemo(
    () => buildNeedsReviewPayments(paymentsInRange, proofEditedIds, Number.MAX_SAFE_INTEGER).length,
    [paymentsInRange, proofEditedIds],
  );
  const pendingTotal = (pending ?? []).reduce((s, p) => s + p.amount, 0);

  // Members
  const members = membersData?.members;
  const memberships = membersData?.memberships;
  const ctx = useMemo(() => {
    if (!membersData) return null;
    return followUpContext(membersData, today);
  }, [membersData, today]);

  const memberFigures = useMemo(() => {
    if (!ctx || !members || !memberships) return null;
    const joinedIn = (a: string, b: string) =>
      members.filter((m) => {
        const d = (m.joined_at || m.created_at || "").slice(0, 10);
        return d >= a && d <= b;
      }).length;
    let activeNow = 0;
    ctx.latest.forEach((m) => { if (isActiveToday(m, ctx)) activeNow += 1; });
    return {
      activeNow,
      previousActive: comparison ? activeMembersOn(memberships, comparison.to) : null,
      newMembers: joinedIn(from, to),
      previousNew: comparison ? joinedIn(comparison.from, comparison.to) : null,
      renewal: renewalStats(memberships, ctx.planTypeById, { from, to }),
      previousRenewal: comparison ? renewalStats(memberships, ctx.planTypeById, comparison) : null,
    };
  }, [ctx, members, memberships, comparison, from, to]);

  // Follow up
  const endingSoon = useMemo(() => (ctx ? membershipsEndingSoon(ctx, endingWindow) : []), [ctx, endingWindow]);
  const notTraining = useMemo(() => (ctx ? notTrainingLately(ctx, lastCheckIns, notTrainingWindow) : []), [ctx, lastCheckIns, notTrainingWindow]);
  const expired = useMemo(() => (ctx ? expiredNotRenewed(ctx, expiredWindow) : []), [ctx, expiredWindow]);
  // The insights read the default windows, so a list's picker never rewrites the summary.
  const endingDefaultCount = useMemo(() => (ctx ? membershipsEndingSoon(ctx, ENDING_DAYS).length : 0), [ctx]);
  const notTrainingDefaultCount = useMemo(
    () => (ctx ? notTrainingLately(ctx, lastCheckIns, NOT_TRAINING_DAYS).length : 0),
    [ctx, lastCheckIns],
  );
  const toConvert = useMemo(() => (ctx ? passesToConvert(ctx) : []), [ctx]);
  const notBooked = useMemo(
    () => (ctx && bookedIds
      ? signedUpNotBooked(ctx, bookedIds, { withinDays: notBookedWindow, programLabel: (p) => programLabel(p, classes) })
      : []),
    [ctx, bookedIds, classes, notBookedWindow],
  );
  const notBookedDefaultCount = useMemo(
    () => (ctx && bookedIds ? signedUpNotBooked(ctx, bookedIds, { withinDays: NOT_BOOKED_DAYS }).length : 0),
    [ctx, bookedIds],
  );

  // Training
  const classFigures = useMemo(() => classKpis(sessions), [sessions]);
  const previousClassFigures = useMemo(() => (previousSessions ? classKpis(previousSessions) : null), [previousSessions]);
  const totalCheckIns = useMemo(() => [...checkIns.values()].reduce((s, n) => s + n, 0), [checkIns]);
  const previousTotalCheckIns = useMemo(
    () => (previousCheckIns ? [...previousCheckIns.values()].reduce((s, n) => s + n, 0) : null),
    [previousCheckIns],
  );

  // What stands out
  const insights = useMemo(() => {
    const money = revenueInsights({
      kpis: revenue,
      previous: previousRevenue,
      packages,
      pending,
      proofRiskCount: proofRisk,
      compareLabel: comparison?.label,
    });
    const people = memberFigures
      ? memberInsights({
          newMembers: memberFigures.newMembers,
          previousNewMembers: memberFigures.previousNew,
          activeNow: memberFigures.activeNow,
          previousActive: memberFigures.previousActive,
          renewal: memberFigures.renewal,
          endingSoon: endingDefaultCount,
          endingWindow: ENDING_DAYS,
          notTraining: notTrainingDefaultCount,
          checkIns: totalCheckIns,
          previousCheckIns: previousTotalCheckIns,
          compareLabel: comparison?.label,
          notBooked: notBookedDefaultCount,
          notBookedWindow: NOT_BOOKED_DAYS,
        })
      : [];
    const training = classInsights(sessions, previousSessions, comparison?.label);
    return overviewInsights([money, people, training], 7);
  }, [revenue, previousRevenue, packages, pending, proofRisk, comparison?.label, memberFigures, endingDefaultCount, notTrainingDefaultCount, totalCheckIns, previousTotalCheckIns, sessions, previousSessions, notBookedDefaultCount]);

  // Rows → list items
  // A child row carries its members.id, which Member Detail opens like an account id.
  const memberTarget = (row: Pick<FollowUpRow, "id">): RecordTarget => ({ type: "member", id: row.id });

  const toItems = (rows: FollowUpRow[], kind: FollowUpKind): FollowUpItem[] =>
    rows.map((r) => ({
      key: `${kind}-${r.id}`,
      name: r.name,
      sub: [r.planName, r.contactName ? `guardian ${r.contactName}` : null].filter(Boolean).join(" · ") || null,
      detail: r.detail,
      phone: r.phone,
      message: followUpMessage(kind, { name: r.name, guardianName: r.contactName, date: r.date ? formatReportDate(r.date) : null }),
      contactLabel: r.contactName ? `Message the guardian, ${r.contactName}` : `Message ${r.name}`,
      to: memberTarget(r),
    }));

  const pendingItems: FollowUpItem[] = (pending ?? []).map((p) => ({
    key: `pending-${p.id}`,
    name: p.member,
    sub: p.planName,
    detail: `${formatIDR(p.amount)} · sent ${formatReportDate(p.submittedAt)}${p.hasProof ? "" : " · no proof"}`,
    phone: p.phone,
    message: followUpMessage("payment", { name: p.member }),
    contactLabel: `Message ${p.member}`,
    // A payment waiting for verification has no page of its own: the member's Payments tab lists it.
    to: { type: "member", id: p.user_id, tab: "payments" },
  }));

  const invoiceItems: FollowUpItem[] = (unpaidInvoices ?? []).map((i) => ({
    key: `invoice-${i.id}`,
    name: i.childName || i.memberName,
    sub: `${i.invoiceNumber} · ${i.planName}${i.childName ? ` · paid by ${i.memberName}` : ""}`,
    detail: `${formatIDR(i.amount)} · ${i.status === "denied" ? "proof declined" : `sent ${formatReportDate(i.createdAt)}`}`,
    phone: i.memberPhone,
    message: followUpMessage("invoice", { name: i.childName || i.memberName, guardianName: i.childName ? i.memberName : null, date: i.invoiceNumber }),
    contactLabel: `Message ${i.memberName}`,
    to: { type: "invoice", id: i.id },
  }));

  const isClassProgram = (p: string | null) => !!p && p !== PROGRAM_DROP_IN && p !== PROGRAM_PRIVATE;

  const notBookedItems: FollowUpItem[] = notBooked.map((r) => ({
    key: `not-booked-${r.id}`,
    name: r.name,
    sub: [r.planName, r.contactName ? `guardian ${r.contactName}` : null].filter(Boolean).join(" · ") || null,
    detail: r.detail,
    phone: r.phone,
    message: followUpMessage(r.hasMembership ? "firstClass" : "choosePackage", {
      name: r.name,
      guardianName: r.contactName,
      item: isClassProgram(r.program) ? programLabel(r.program, classes) : null,
    }),
    contactLabel: r.contactName ? `Message the guardian, ${r.contactName}` : `Message ${r.name}`,
    to: memberTarget(r),
  }));

  // What a request asks for: the package, or Private Class / the class when no package was picked.
  const askedFor = (r: { planName: string | null; program: string | null }) => packageRequestAskedFor(r, classes);
  const daysWaiting = (createdAt: string) => packageRequestDaysWaiting(createdAt, today);
  const requestItems: FollowUpItem[] = (packageRequests ?? []).map((r) => {
    const days = daysWaiting(r.createdAt);
    const isPrivate = !r.planId && r.program === PROGRAM_PRIVATE;
    return {
      key: `request-${r.id}`,
      name: r.childName || r.memberName,
      sub: [askedFor(r), r.childName ? `parent ${r.memberName}` : null].filter(Boolean).join(" · "),
      detail: `${days === 0 ? "Asked today" : `Waiting ${days} day${days === 1 ? "" : "s"}`} · ${r.source === "signup" ? "from sign-up" : "from the portal"}`,
      phone: r.memberPhone,
      message: followUpMessage(isPrivate ? "privateClass" : "packageRequest", {
        name: r.childName || r.memberName,
        guardianName: r.childName ? r.memberName : null,
        item: r.planName,
      }),
      contactLabel: `Message ${r.memberName}`,
      to: { type: "package-request", id: r.id },
    };
  });

  // Export: the monthly report
  const exportRef = useRef<(fmt: ReportFileFormat) => Promise<void>>(async () => {});
  exportRef.current = (fmt) => {
    const period = { from: dateRange.from, to: dateRange.to };
    return downloadReport(
      overviewTabDocument({
        members: membersData ?? null,
        ledger: ledger ?? null,
        sessions,
        previousSessions,
        checkIns,
        previousCheckIns,
        lastCheckIns,
        pending,
        packageRequests,
        classes,
        bookedIds: bookedIds ?? null,
        from,
        to,
        period,
        comparison,
        today,
        windows: { ending: endingWindow, notTraining: notTrainingWindow, expired: expiredWindow, notBooked: notBookedWindow },
      }),
      fmt,
      reportFileName(REPORT_FILE_SLUG.overview, period, fmt),
    );
  };
  useEffect(() => { onRegisterExport((fmt) => exportRef.current(fmt)); }, [onRegisterExport]);

  if (loadFailed(coreQueries)) {
    return (
      <div className="pt-4">
        <AdminLoadFailed title="Couldn't load the overview" queries={coreQueries} safety={REPORT_LOAD_SAFETY} />
      </div>
    );
  }

  if (membersLoading || ledgerLoading || sessionsLoading) {
    return (
      <div className="space-y-4 pt-4">
        <div className="h-32 rounded-xl bg-card animate-pulse" />
        <div className="h-[76px] rounded-xl bg-card animate-pulse" />
        <div className="h-[76px] rounded-xl bg-card animate-pulse" />
        <div className="grid lg:grid-cols-2 gap-4">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-64 rounded-xl bg-card animate-pulse" />)}
        </div>
        <AdminSlowLine />
      </div>
    );
  }

  const reviewButton = (to: string) => (
    <button
      type="button"
      onClick={() => navigate(to)}
      className="inline-flex items-center gap-1 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-background hover:bg-accent/90 transition-colors"
    >
      Review <ArrowRight className="w-3.5 h-3.5" />
    </button>
  );

  // The 7d / 14d / 30d switch in a list's header: how far ahead or back that list looks. A window
  // Ask opened that is not one of them is shown beside the switch, with none selected.
  const windowPicker = (options: readonly number[], value: number, onChange: (d: number) => void, label: string) => (
    <div className="flex items-center gap-2">
      {!options.includes(value) && <span className="text-xs text-muted-foreground tabular-nums">{value}d</span>}
      <div className={cn(SEGMENTED_GROUP_CLS, "h-8")} role="group" aria-label={label}>
        {options.map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => onChange(d)}
            className={cn(SEGMENTED_ITEM_CLS, "h-6 px-2 sm:px-2.5 text-xs sm:text-xs", value === d ? "bg-accent text-background" : "text-muted-foreground hover:text-foreground")}
          >
            {d}d
          </button>
        ))}
      </div>
    </div>
  );

  const followUpLists: FollowUpListDef[] = [
    ...(pending
      ? [{
          id: "payments", group: "Payments", help: "reports-followup-payments",
          title: "Payments to verify",
          description: "Members sent a payment proof that nobody has approved or declined yet.",
          items: pendingItems,
          emptyText: "No payments are waiting for verification.",
          tone: "amber" as const,
          action: pending.length > 0 ? reviewButton(PENDING_PAYMENTS_LINK) : undefined,
        }]
      : []),
    ...(unpaidInvoices
      ? [{
          id: "invoices", group: "Payments", help: "reports-followup-invoices",
          title: "Unpaid invoices",
          description: "Invoices a member has not paid yet, or whose proof you declined.",
          items: invoiceItems,
          emptyText: "Every invoice is paid or waiting for verification.",
          tone: "accent" as const,
        }]
      : []),
    ...(packageRequests
      ? [{
          id: "requests", group: "Payments", help: "reports-followup-requests",
          title: "Package requests",
          description: "Packages chosen at sign-up or in the portal (Private Class included) with no invoice yet — oldest first.",
          items: requestItems,
          emptyText: "No package requests are waiting.",
          tone: "accent" as const,
          action: packageRequests.length > 0 ? reviewButton(PACKAGE_REQUESTS_LINK) : undefined,
        }]
      : []),
    {
      id: "not-booked", group: "Members", help: "reports-followup-not-booked",
      title: "Not booked yet",
      description: `Members who joined in the last ${notBookedWindow} days and have not booked a class. Without a membership they cannot book — offer a package first.`,
      items: notBookedItems,
      emptyText: `Everyone who joined in the last ${notBookedWindow} days has booked a class.`,
      tone: "amber",
      range: `${notBookedWindow}d`,
      action: windowPicker(NOT_BOOKED_WINDOWS, notBookedWindow, setNotBookedWindow, "Joined within"),
    },
    {
      id: "ending", group: "Members", help: "reports-followup-ending",
      title: "Ending soon",
      description: "Active memberships that end soon — offer a renewal before they lapse.",
      items: toItems(endingSoon, "renewal"),
      emptyText: `No memberships end in the next ${endingWindow} days.`,
      tone: "amber",
      range: `${endingWindow}d`,
      action: windowPicker(ENDING_WINDOWS, endingWindow, setEndingWindow, "Ending within"),
    },
    {
      id: "not-training", group: "Members", help: "reports-followup-not-training",
      title: "Not training lately",
      description: `Active members with no check-in for ${notTrainingWindow} days or more.`,
      items: toItems(notTraining, "comeback"),
      emptyText: `Every active member has trained in the last ${notTrainingWindow} days.`,
      tone: "red",
      range: `${notTrainingWindow}d+`,
      action: windowPicker(NOT_TRAINING_WINDOWS, notTrainingWindow, setNotTrainingWindow, "No check-in for"),
    },
    {
      id: "expired", group: "Members", help: "reports-followup-expired",
      title: "Expired, not renewed",
      description: `Memberships that ended in the last ${expiredWindow} days with no new one.`,
      items: toItems(expired, "winBack"),
      emptyText: `Nobody's membership ended in the last ${expiredWindow} days without a renewal.`,
      tone: "red",
      range: `${expiredWindow}d`,
      action: windowPicker(EXPIRED_WINDOWS, expiredWindow, setExpiredWindow, "Ended within"),
    },
    {
      id: "convert", group: "Members", help: "reports-followup-convert",
      title: "Passes to convert",
      description: "Daily passes and free trials that are used up or have one session left.",
      items: toItems(toConvert, "convert"),
      emptyText: "No daily pass or free trial is about to run out.",
      tone: "accent",
    },
  ];

  const renewal = memberFigures?.renewal;

  return (
    <div className="space-y-8 pt-2">
      {/* A failed class read would read as 0 sessions; say so instead. */}
      {sessionsFailed && (
        <AdminLoadFailed
          title="Couldn't load the class figures"
          queries={[sessionsQuery]}
          safety="Nothing was changed — Class sessions and the training figures below are incomplete until they load."
        />
      )}

      {/*  How the period went  */}
      <div className="space-y-4">
        <div data-help="reports-overview-insights">
          <ReportInsightsCard insights={insights} title="This period at a glance" />
        </div>

        <div data-help="reports-overview-scorecard" className="grid gap-4 lg:grid-cols-3">
          <ScoreCard
            title="MONEY"
            hint="Completed payments only"
            lead={{
              label: "Revenue",
              value: formatIDR(revenue.revenue),
              trend: <ReportDelta current={revenue.revenue} previous={previousRevenue?.revenue} />,
            }}
            rows={[
              { label: "Payments", value: revenue.transactions.toLocaleString("id-ID"),
                trend: <ReportDelta current={revenue.transactions} previous={previousRevenue?.transactions} /> },
              ...(pending
                ? [{
                    label: "Waiting for verification",
                    value: formatIDR(pendingTotal),
                    note: `${pending.length.toLocaleString("id-ID")} ${pending.length === 1 ? "payment" : "payments"}`,
                    tone: "warning" as const,
                    onClick: () => navigate(PENDING_PAYMENTS_LINK),
                  }]
                : []),
            ]}
            link={{ label: "Open the Revenue report", onClick: () => navigate(reportTabHref("revenue")) }}
          />
          <ScoreCard
            title="MEMBERS"
            hint="Active = a usable membership today"
            lead={{
              label: "Active members",
              value: memberFigures ? memberFigures.activeNow.toLocaleString("id-ID") : "—",
              tone: "success",
              trend: memberFigures ? <ReportDelta current={memberFigures.activeNow} previous={memberFigures.previousActive} /> : undefined,
            }}
            rows={memberFigures && renewal ? [
              { label: "New members", value: memberFigures.newMembers.toLocaleString("id-ID"),
                trend: <ReportDelta current={memberFigures.newMembers} previous={memberFigures.previousNew} /> },
              renewal.rate != null
                ? { label: "Renewal rate", value: `${Math.round(renewal.rate)}%`,
                    note: `${renewal.renewed} of ${renewal.ended} renewed`,
                    trend: <ReportDelta current={renewal.rate} previous={memberFigures.previousRenewal?.rate ?? null} /> }
                : { label: "Renewal rate", value: "—", valueClass: "text-muted-foreground",
                    note: "No membership ended yet" },
              { label: "Members lost", value: renewal.lost.toLocaleString("id-ID"),
                tone: "error",
                trend: <ReportDelta current={renewal.lost} previous={memberFigures.previousRenewal?.lost ?? null} lowerIsBetter /> },
            ] : []}
            link={{ label: "Open the Member report", onClick: () => navigate(reportTabHref("members")) }}
          />
          <ScoreCard
            title="TRAINING"
            hint="Every session the timetable ran, booked or not"
            lead={{
              label: "Check-ins",
              value: totalCheckIns.toLocaleString("id-ID"),
              tone: "success",
              trend: <ReportDelta current={totalCheckIns} previous={previousTotalCheckIns} />,
            }}
            rows={[
              { label: "Class sessions", value: classFigures.sessions.toLocaleString("id-ID"),
                trend: <ReportDelta current={classFigures.sessions} previous={previousClassFigures?.sessions} /> },
              classFigures.cappedSessions > 0
                ? { label: "Capacity used", value: `${Math.round(classFigures.avgCapPct)}%`,
                    trend: <ReportDelta current={classFigures.avgCapPct} previous={previousClassFigures?.avgCapPct} /> }
                : { label: "Capacity used", value: "—", valueClass: "text-muted-foreground",
                    note: "No class has a maximum" },
              { label: "No-show rate", value: `${Math.round(classFigures.noShowRate)}%`,
                tone: classFigures.noShowRate >= 15 ? "error" : undefined,
                trend: <ReportDelta current={classFigures.noShowRate} previous={previousClassFigures?.noShowRate} lowerIsBetter /> },
            ]}
            link={{ label: "Open the Class report", onClick: () => navigate(reportTabHref("classes")) }}
          />
        </div>
      </div>

      {/*  Who to contact today 
          Set apart: these lists are about today and ignore the period above. */}
      <section data-help="reports-overview-followup" className="space-y-3 border-t border-border pt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-1">
          <h2 className="text-sm sm:text-base font-black tracking-wide text-foreground">
            FOLLOW UP <span className="text-muted-foreground/50 font-semibold">· TODAY</span>
          </h2>
          <span className="text-[11px] text-muted-foreground/70">Not affected by the date range</span>
        </div>
        <FollowUpBoard lists={followUpLists} openId={searchParams.get("followUp")} />
      </section>
    </div>
  );
}
