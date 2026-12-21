import type { QueryClient } from "@tanstack/react-query";
import { canAccessAdminPath } from "@/lib/adminAccess";
import { formatIDR } from "@/lib/format";
import { rangeDays } from "@/lib/reportPeriod";
import { nowJakartaMinutes } from "@/lib/portalFormat";
import type { StatusTone } from "@/lib/statusTone";
import { reportTabHref, type ReportTab } from "@/lib/reportTabs";
import type { ReportRangePreset } from "@/types/report";
import { getAgeOnDate } from "@/lib/agePolicy";
import { REFERRAL_CHANNELS } from "@/lib/memberProfileFields";
import { classKpis } from "@/components/admin/reports/classes/classReportExport";
import { fetchClassSessions, filterClassSessions, perSessionReportUrl, type SessionRow } from "@/components/admin/reports/classes/classSessionsData";
import { fetchClassSessionAttendees, type SessionRosters } from "@/components/admin/reports/classes/classSessionAttendees";
import { WAITING_PAYMENTS_COUNT_KEY, countWaitingPayments } from "@/services/memberships/paymentLedger";
import { PAYMENT_VIEW_QUERY } from "@/services/memberships/paymentViews";
import {
  MEMBERS_REPORT_QUERY,
  fetchMembersReportData,
  type MembersData,
} from "@/components/admin/reports/members/membersReportData";
import { EXPIRING_SOON_PATH, expiringSoonUrl, membersEndingRows } from "@/components/admin/reports/members/membersEnding";
import {
  NO_REFERRAL,
  activeAtDate,
  memberJoinDate,
  membersFromChannel,
  membersJoinedIn,
  referralChannelLabel,
  referralChannelOf,
  type MemberRow,
} from "@/components/admin/reports/members/membersReportSelectors";
import { reportPeriodUrl } from "@/hooks/useReportDateRange";
import { REVENUE_DATA_QUERY, fetchPaymentLedger, filterPaymentsInRange, getPaymentDateValue, type PaymentLedger } from "@/components/admin/reports/revenue/paymentLedgerData";
import {
  DEFAULT_REVENUE_FILTERS,
  PAYMENT_SOURCE_LABELS,
  REVENUE_METHOD_FILTER_OPTIONS,
  REVENUE_SOURCE_FILTER_OPTIONS,
  REVENUE_TX_TYPE_FILTER_OPTIONS,
  filterRevenuePayments,
  methodLabel,
  paymentForMember,
  paymentSourceOf,
  resolveTransactionType,
  revenueInPeriod,
  sumRevenue,
} from "@/components/admin/reports/revenue/revenueReportSelectors";
import {
  NOT_TRAINING_FOLLOW_UP,
  lastCheckInsQuery,
  lastCheckInsSince,
  membersNotTraining,
  notTrainingUrl,
} from "@/components/admin/reports/members/membersNotTraining";
import { PACKAGE_REQUESTS_KEY } from "@/hooks/usePackageRequests";
import { fetchPackageRequests } from "@/services/memberships/packageRequestService";
import { invoicesWithStatus } from "@/lib/invoiceStatus";
import { fetchAdminInvoices, type PaymentInvoice } from "@/services/memberships/invoiceService";
import { INCOMPLETE_REGISTRATIONS_COUNT_KEY, countIncompleteRegistrations } from "@/services/registration/incompleteRegistrations";
import { bookingsQueryKey, fetchBookingsData, runningSessions } from "@/pages/admin/bookings/bookingsData";
import {
  WEEKDAY_OPTIONS,
  bookingMatchesStatus,
  bookingStartHour,
  bookingWeekday,
  matchesFullList,
  startHourLabel,
  statusBucket,
  type BookingData,
  type BookingRow,
  type StatusFilter,
} from "@/pages/admin/bookings/bookingsListHelpers";
import { matchesShopOrderFilter } from "@/lib/shopOrderStatus";
import { ADMIN_SHOP_ORDERS_KEY, fetchAdminShopOrders, type AdminShopOrder } from "@/services/shop/shopOrderAdminData";
import { MEMBER_ATTENTION_KEY, fetchMemberAttention, membersWithGuardianLinkWaiting, type AttentionItem } from "@/services/members/attention";

/**
 * **Measures**: each
 * thing the academy counts, written in advance and counted by **the rule of the page that lists
 * it**, so Ask's Quick answers and the dashboard's built cards that read a measure always agree
 * with that page. No one assembles data by hand: a new number is a new measure here.
 *
 * A measure counts either straight from a count query (`kind: "count"`) or from the page's own
 * records (`kind: "records"`): the page's query (same cache key, so the two share one cache entry)
 * and the rule that picks the counted records from it. The number is how many records there are,
 * or `value` of them (rupiah for revenue).
 */

/** Ask's intents are the first measures; the dashboard adds its own after them. */
export type MeasureKey =
  | "payments_waiting"
  | "package_requests"
  | "bookings_today"
  | "checked_in_today"
  | "sessions_running"
  | "merch_orders"
  | "unpaid_invoices"
  | "unfinished_registrations"
  | "guardian_links"
  | "packages_ending"
  | "new_members"
  | "members_inactive"
  | "revenue"
  | "bookings"
  | "members_total"
  | "members_active"
  | "attendance_rate"
  | "revenue_per_member"
  | "average_age";

/**
 * How a number is written: a count, rupiah, a percentage (a rate) or years (an age). Lines share a
 * chart only within one unit.
 */
export type MeasureUnit = "count" | "idr" | "percent" | "years";

/**
 * A measure's number as a card, a chart and Ask write it: rupiah in full, a count with thousands
 * dots, a rate as the Reports write it (`73.5%`), an age in years. "-" when it cannot be worked out -
 * a rate over no bookings is not 0 %.
 */
export function formatMeasure(unit: MeasureUnit, value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  if (unit === "idr") return formatIDR(value);
  if (unit === "percent") return `${value.toFixed(1)}%`;
  if (unit === "years") return `${value.toLocaleString("id-ID", { maximumFractionDigits: 1 })} yrs`;
  return value.toLocaleString("id-ID");
}

/**
 * The periods a built card can count over: the Reports presets (`presetRange()`), and the windows
 * ahead that Expiring Soon offers, for measures about what is still to come.
 */
export type MeasurePeriod = ReportRangePreset | "next_7_days" | "next_14_days" | "next_30_days";

/** Where the money came from (the Payment Ledger's `?source=`). */
export type MeasureRevenueSource = "membership" | "merch";

/**
 * The page filters a measure reads: the Payment Ledger's source, package, method and type; the
 * Bookings Full List's status, class and coach. A value is what the page's own filter holds.
 */
export type MeasureFilterKey =
  | "source" | "package" | "method" | "transactionType" | "status" | "class" | "coach" | "day" | "hour" | "referral"
  // One person: an account id or `child:<member id>`, and their name for the page's chip.
  | "member" | "memberName";

export type MeasureFilter = Partial<Record<MeasureFilterKey, string>>;

/** A filter's name in the Add card menu. */
export const FILTER_LABELS: Record<MeasureFilterKey, string> = {
  source: "Source",
  package: "Package",
  method: "Method",
  transactionType: "Type",
  status: "Status",
  class: "Class",
  coach: "Coach",
  day: "Day",
  hour: "Start time",
  referral: "How they found us",
  member: "Member",
  memberName: "Member",
};

/** What a chart by group can split a measure by. */
export type MeasureGroupKey = "class" | "coach" | "status" | "source" | "package" | "method" | "day" | "hour" | "referral";

export const GROUP_LABELS: Record<MeasureGroupKey, string> = {
  class: "By class",
  coach: "By coach",
  status: "By status",
  source: "By source",
  package: "By package",
  method: "By method",
  day: "By day of the week",
  hour: "By start time",
  referral: "By how they found us",
};

/** One record's group, and the page filter that opens the page on exactly that group. */
export interface MeasureGroupItem {
  key: string;
  label: string;
  filter: MeasureFilter;
}

export interface MeasureGroup<R> {
  of: (record: R) => MeasureGroupItem;
  /** Bars in this order of keys (a status, a day of the week); by size, largest first, when left out. */
  order?: readonly string[];
}

/** What one count is asked for: the dates (null for a measure with no period), the filter, today and now. */
export interface MeasureContext {
  period: { from: string; to: string } | null;
  filter: MeasureFilter;
  /** Today in Jakarta (`todayJakartaYmd()`). */
  today: string;
  /** Minutes since midnight in Jakarta; null = the moment the count is read. */
  now: number | null;
}

/** A count as React Query options: what Ask's answer and a number card read. */
export interface CountQuery {
  queryKey: readonly unknown[];
  /** `client` reads another query through its own cache entry (React Query's query function context). */
  queryFn: (context: { client: QueryClient }) => Promise<unknown>;
  /** Counts from what `queryFn` returns; without it, `queryFn` returns the number. */
  select?: (data: unknown) => number | null;
  staleTime?: number;
  refetchOnWindowFocus?: boolean;
  refetchInterval?: number;
}

/** The page's own query: the records a measure counts from. */
export interface SourceQuery<D> {
  queryKey: readonly unknown[];
  queryFn: (context: { client: QueryClient }) => Promise<D>;
  staleTime?: number;
  refetchOnWindowFocus?: boolean;
  refetchInterval?: number;
}

interface MeasureCommon {
  key: MeasureKey;
  /** The measure's name on a card and in the Add card menu. */
  label: string;
  /** The page it opens, for the link and the access check (`canAccessAdminPath`). */
  pagePath: string;
  pageTitle: string;
  /** The `data-help` part that flashes once the page opens. */
  part: string;
  /** The number's colour, as on the page's stat (src/lib/statusTone.ts: who acts next). */
  tone: StatusTone;
  unit: MeasureUnit;
  /** The Reports tab with this measure's charts and comparisons. */
  reportsTab?: ReportTab;
  /** The periods a built card may count it over; empty = it has none (it counts now, or today). */
  periods: readonly MeasurePeriod[];
  /** It counts what is still to come (packages ending): This Week and This Month run to their last day. */
  ahead?: boolean;
  /** Under the number of a measure with no period: when it is counted (`Right now` when left out). */
  asOf?: string;
  /**
   * How a built card shows it best, picked when the measure is chosen and marked **Suggested**: something waiting now → a number; over time → a line; by class, package or coach →
   * bars; people to follow up → a list. Written per measure, never worked out.
   */
  suggested: { show: string; groupBy?: MeasureGroupKey };
  /** The page's filters a built card may set. */
  filters: readonly MeasureFilterKey[];
  /**
   * A filter's choices as the page lists them, the first being what the page shows with no filter.
   * A filter left out here takes its choices from the data, through the group of the same name.
   */
  filterOptions?: Partial<Record<MeasureFilterKey, readonly { value: string; label: string }[]>>;
  /** `pagePath` with the page's filter and period, so the page opens on exactly the counted records. */
  url: (ctx: MeasureContext) => string;
}

export interface CountMeasure extends MeasureCommon {
  kind: "count";
  count: (ctx: MeasureContext) => CountQuery;
}

export interface RecordsMeasure<D = never, R = never> extends MeasureCommon {
  kind: "records";
  source: (ctx: MeasureContext) => SourceQuery<D>;
  /** The records the page lists for this period and filter. */
  records: (data: D, ctx: MeasureContext) => R[];
  /** The number of those records; how many there are when left out. */
  value?: (records: R[]) => number | null;
  /**
   * The record's own date ("YYYY-MM-DD", Jakarta): when it joined, was paid, ends. A measure with one can
   * be drawn over time and compared with an earlier period; the buckets add up to the number.
   */
  dateOf?: (record: R) => string | null;
  /**
   * A count **at a date** rather than over a period (members with a live
   * package): the number is its value on the period's last day (today with no period), and a line shows
   * each point's last day, as the Reports' growth chart does. `records` is then not counted.
   */
  valueAt?: (data: D, date: string) => number | null;
  /**
   * The number over any dates, from the page's data - a measure made of two pages' figures. Takes the place of counting `records`; a line takes each point's dates.
   */
  valueIn?: (data: D, range: { from: string; to: string }) => number | null;
  /** Its value is a rate or an average: groups are not added up, stacked or cut into a donut. */
  ratio?: boolean;
  /** How a chart by group splits the records, each group opening the page on its own records. */
  groups?: Partial<Record<MeasureGroupKey, MeasureGroup<R>>>;
}

// `any` here: each measure keeps its own data and record types; the table holds them all.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Measure = CountMeasure | RecordsMeasure<any, any>;

/** A records measure with its types checked against each other, then stored as a `Measure`. */
const records = <D, R>(measure: Omit<RecordsMeasure<D, R>, "kind">): Measure => ({ kind: "records", ...measure }) as Measure;

/** Every past period of the Reports (the period picker's presets). */
const PAST_PERIODS: readonly MeasurePeriod[] = ["day", "yesterday", "last_7_days", "week", "last_week", "month", "last_month", "year", "custom", "all"];
/** The windows ahead of Expiring Soon, and any dates. */
const AHEAD_PERIODS: readonly MeasurePeriod[] = ["next_7_days", "next_14_days", "next_30_days", "week", "month", "custom"];

const BOOKINGS_PATH = "/admin/bookings";
const PAYMENTS_PATH = "/admin/memberships/payments";
const MEMBERS_PATH = "/admin/members";
const MERCH_ORDERS_PATH = "/admin/merch/orders";
const RECENT_NEW_MEMBERS_PATH = "/admin/reports/members/recent-new";
const PAYMENT_LEDGER_PATH = "/admin/reports/revenue/ledger";
export const REPORTS_PATH = "/admin/reports";

/** Today on Bookings: the page's own query for today, the range the Full List opens on. */
const todaysBookings = ({ today }: MeasureContext): SourceQuery<BookingData> => ({
  queryKey: bookingsQueryKey({ from: today, to: today }),
  queryFn: () => fetchBookingsData({ from: today, to: today }),
  staleTime: 60_000,
});

/** The Full List on today, with the page's status filter (`?status=`). */
const fullListToday = (today: string, status: StatusFilter) =>
  `${BOOKINGS_PATH}?view=full_list&from=${today}&to=${today}&status=${status}`;

/** Today's bookings with the Full List's status filter: the rows it lists and its stat counts. */
const bookingsWithStatus = (data: BookingData, status: StatusFilter) =>
  data.bookings.filter((row) => bookingMatchesStatus(row.status, status));

/** The Full List's Status choices; the first is what it counts with none chosen (its TOTAL stat). */
const BOOKING_STATUS_OPTIONS = [
  { value: "active_only", label: "Not cancelled" },
  { value: "not_checked_in", label: "Not yet checked in" },
  { value: "checked_in", label: "Checked in" },
  { value: "cancelled", label: "Cancelled" },
  { value: "all", label: "Every booking" },
] as const;

/** One member's attendance and their age today, for the average age. */
interface AttendeeAge {
  memberId: string;
  className: string;
  date: string;
  age: number | null;
}

/** The members' average age, each member once; null when none has a birth date. */
function averageAge(rows: AttendeeAge[]): number | null {
  const ages = new Map<string, number>();
  for (const r of rows) if (r.age != null) ages.set(r.memberId, r.age);
  if (ages.size === 0) return null;
  return [...ages.values()].reduce((sum, age) => sum + age, 0) / ages.size;
}

const PER_SESSION_PATH = "/admin/reports/classes/sessions";

/** The Per Session Report's own query for the period (same key as the page and the Classes tab). */
const classSessionsQuery = (period: { from: string; to: string }): SourceQuery<SessionRow[]> => ({
  queryKey: ["admin", "class-sessions", period.from, period.to],
  queryFn: () => fetchClassSessions(period.from, period.to),
  staleTime: 60_000,
});

/** The Per Session Report on the period, with its Class and Coach filters (`?class=`, `?coach=`). */
const sessionsReportUrl = (period: { from: string; to: string }, filter: MeasureFilter) => {
  const extra = Object.entries({ class: filter.class, coach: filter.coach })
    .filter(([, value]) => value)
    .map(([name, value]) => `&${name}=${encodeURIComponent(value!)}`)
    .join("");
  return `${perSessionReportUrl(period.from, period.to)}${extra}`;
};

/** Recent New Members' How they found us list, "All" first (the page's own list). */
const REFERRAL_FILTER_OPTIONS = [
  { value: "", label: "All channels" },
  ...REFERRAL_CHANNELS.map((c) => ({ value: c.value, label: c.label })),
  { value: NO_REFERRAL, label: referralChannelLabel(NO_REFERRAL) },
];

/** The measure's period; a measure with periods is never asked for without one. */
const periodOf = (ctx: MeasureContext) => {
  if (!ctx.period) throw new Error("This measure counts over a period.");
  return ctx.period;
};

export const MEASURES: Record<MeasureKey, Measure> = {
  // Payments → Payments tab → status Waiting for Verification, all dates (PaymentsLedgerTab).
  payments_waiting: {
    kind: "count",
    key: "payments_waiting",
    // Waiting now → number.
    suggested: { show: "number" },
    label: "Payments waiting for verification",
    pagePath: PAYMENTS_PATH,
    pageTitle: "Payments",
    part: "payments-table",
    // The academy has to act, like WAITING FOR VERIFICATION on the page.
    tone: "warning",
    unit: "count",
    periods: [],
    filters: [],
    url: () => `${PAYMENTS_PATH}?status=waiting`,
    count: () => ({ queryKey: WAITING_PAYMENTS_COUNT_KEY, queryFn: countWaitingPayments, ...PAYMENT_VIEW_QUERY }),
  },
  // Payments → TO REVIEW → the package-request panel, kept open (`?requests=pending`) even when empty.
  package_requests: records<unknown[], unknown>({
    key: "package_requests",
    // Waiting now → number.
    suggested: { show: "number" },
    label: "Package requests",
    pagePath: PAYMENTS_PATH,
    pageTitle: "Payments",
    part: "invoices-requests",
    // The academy reviews each request, like REQUESTS on the page.
    tone: "warning",
    unit: "count",
    periods: [],
    filters: [],
    url: () => `${PAYMENTS_PATH}?requests=pending`,
    // The panel's own query (usePendingPackageRequests): it lists every row, as does the REQUESTS stat.
    source: () => ({ queryKey: PACKAGE_REQUESTS_KEY, queryFn: () => fetchPackageRequests("pending"), staleTime: 30_000 }),
    records: (rows) => rows,
  }),
  // Bookings → Full List → today → Status: everything but cancellations (the TOTAL stat).
  bookings_today: records({
    key: "bookings_today",
    // Today → number.
    suggested: { show: "number" },
    label: "Today's bookings",
    pagePath: BOOKINGS_PATH,
    pageTitle: "Bookings",
    part: "bookings-full-list",
    tone: "neutral",
    unit: "count",
    periods: [],
    asOf: "Today",
    filters: [],
    url: ({ today }) => fullListToday(today, "active_only"),
    source: todaysBookings,
    records: (data) => bookingsWithStatus(data, "active_only"),
  }),
  // Bookings → Full List → today → Status: Checked In (the CHECKED IN stat).
  checked_in_today: records({
    key: "checked_in_today",
    // Today → number.
    suggested: { show: "number" },
    label: "Checked in today",
    pagePath: BOOKINGS_PATH,
    pageTitle: "Bookings",
    part: "bookings-full-list",
    tone: "success",
    unit: "count",
    periods: [],
    asOf: "Today",
    filters: [],
    url: ({ today }) => fullListToday(today, "checked_in"),
    source: todaysBookings,
    records: (data) => bookingsWithStatus(data, "checked_in"),
  }),
  // Bookings → By Class on today: the cards with the green In progress chip.
  sessions_running: records({
    key: "sessions_running",
    // Right now → number.
    suggested: { show: "number" },
    label: "Sessions running",
    pagePath: BOOKINGS_PATH,
    pageTitle: "Bookings",
    part: "bookings-class-list",
    tone: "success",
    unit: "count",
    periods: [],
    filters: [],
    url: ({ today }) => `${BOOKINGS_PATH}?date=${today}`,
    source: todaysBookings,
    records: (data, { today, now }) => runningSessions(data, today, now ?? nowJakartaMinutes()),
  }),
  // Merch → Orders → Status: Waiting on the academy (`?status=staff_turn`): a proof to check, a desk order to pack.
  merch_orders: records<AdminShopOrder[], AdminShopOrder>({
    key: "merch_orders",
    // Waiting now → number.
    suggested: { show: "number" },
    label: "Merch orders waiting on the academy",
    pagePath: MERCH_ORDERS_PATH,
    pageTitle: "Merch Orders",
    part: "orders-table",
    tone: "warning",
    unit: "count",
    periods: [],
    filters: [],
    url: () => `${MERCH_ORDERS_PATH}?status=staff_turn`,
    // The inbox's own query and refresh; its status filter keeps the same orders.
    source: () => ({
      queryKey: ADMIN_SHOP_ORDERS_KEY,
      queryFn: fetchAdminShopOrders,
      staleTime: 0,
      refetchInterval: 60_000,
      refetchOnWindowFocus: true,
    }),
    records: (orders) => orders.filter((o) => matchesShopOrderFilter(o.status, "staff_turn")),
  }),
  // Payments → Invoices tab → status Unpaid (`?tab=invoices&status=unpaid`).
  unpaid_invoices: records<PaymentInvoice[], PaymentInvoice>({
    key: "unpaid_invoices",
    // Waiting now → number.
    suggested: { show: "number" },
    label: "Unpaid invoices",
    pagePath: PAYMENTS_PATH,
    pageTitle: "Payments",
    part: "invoices-table",
    // The member pays next, like UNPAID on the page.
    tone: "info",
    unit: "count",
    periods: [],
    filters: [],
    url: () => `${PAYMENTS_PATH}?tab=invoices&status=unpaid`,
    // The page's invoices query; the tab's filter and the UNPAID stat use invoicesWithStatus too.
    source: () => ({ queryKey: ["admin", "invoices"], queryFn: fetchAdminInvoices, ...PAYMENT_VIEW_QUERY }),
    records: (invoices) => invoicesWithStatus(invoices, "unpaid"),
  }),
  // Members → Registration status: Registration incomplete (`?registration=incomplete`).
  unfinished_registrations: {
    kind: "count",
    key: "unfinished_registrations",
    // Waiting now → number.
    suggested: { show: "number" },
    label: "Unfinished registrations",
    pagePath: MEMBERS_PATH,
    pageTitle: "Members",
    part: "members-list",
    // The person finishes their own sign-up.
    tone: "info",
    unit: "count",
    periods: [],
    filters: [],
    url: () => `${MEMBERS_PATH}?registration=incomplete`,
    // listedIncompleteRegistrations(), the rule the page marks its rows with (staff and coaches left out).
    count: () => ({ queryKey: INCOMPLETE_REGISTRATIONS_COUNT_KEY, queryFn: countIncompleteRegistrations, staleTime: 0 }),
  },
  // Members → Needs attention: Guardian link to verify (`?attention=guardian_link`), child rows only.
  guardian_links: records<AttentionItem[], string>({
    key: "guardian_links",
    // Waiting now → number.
    suggested: { show: "number" },
    label: "Guardian links waiting for verification",
    pagePath: MEMBERS_PATH,
    pageTitle: "Members",
    part: "members-list",
    // The academy verifies the link, as Needs attention on the page.
    tone: "warning",
    unit: "count",
    periods: [],
    filters: [],
    url: () => `${MEMBERS_PATH}?attention=guardian_link`,
    // Needs attention's own query (useMemberAttention).
    source: () => ({ queryKey: MEMBER_ATTENTION_KEY, queryFn: fetchMemberAttention, staleTime: 0, refetchOnWindowFocus: true }),
    // A child with two links waiting is one row.
    records: (items) => [...membersWithGuardianLinkWaiting(items)],
  }),
  // Reports → Expiring Soon, on the period (`?from=…&to=…`).
  packages_ending: records<MembersData, { endDate: string }>({
    key: "packages_ending",
    // People to follow up → list.
    suggested: { show: "list" },
    label: "Packages ending",
    pagePath: EXPIRING_SOON_PATH,
    pageTitle: "Expiring Soon",
    part: "report-expiring-table",
    reportsTab: "members",
    // The academy messages each member to offer a renewal.
    tone: "warning",
    unit: "count",
    periods: AHEAD_PERIODS,
    ahead: true,
    filters: [],
    url: (ctx) => expiringSoonUrl(periodOf(ctx)),
    source: () => ({ ...MEMBERS_REPORT_QUERY, queryFn: fetchMembersReportData }),
    records: (data, ctx) => membersEndingRows(data, periodOf(ctx), ctx.today),
    dateOf: (row) => row.endDate,
  }),
  // Reports → Recent New Members, on the period (`?reportRange=custom&…`).
  new_members: records<MembersData, MemberRow>({
    key: "new_members",
    // Over time → line.
    suggested: { show: "line" },
    label: "New members",
    pagePath: RECENT_NEW_MEMBERS_PATH,
    pageTitle: "Recent New Members",
    part: "report-recent-new-table",
    reportsTab: "members",
    tone: "neutral",
    unit: "count",
    periods: PAST_PERIODS,
    url: (ctx) => `${reportPeriodUrl(RECENT_NEW_MEMBERS_PATH, periodOf(ctx))}${ctx.filter.referral ? `&referral=${ctx.filter.referral}` : ""}`,
    // The Members report's own data (staff and coaches already left out), counted as the page lists it,
    // with its How they found us filter.
    source: () => ({ ...MEMBERS_REPORT_QUERY, queryFn: fetchMembersReportData }),
    records: (data, ctx) => membersFromChannel(membersJoinedIn(data.members, periodOf(ctx)), ctx.filter.referral),
    dateOf: memberJoinDate,
    filters: ["referral"],
    filterOptions: { referral: REFERRAL_FILTER_OPTIONS },
    groups: {
      referral: {
        of: (member) => {
          const channel = referralChannelOf(member);
          return { key: channel, label: referralChannelLabel(channel), filter: { referral: channel } };
        },
      },
    },
  }),
  // Reports → Overview → Follow up → Not training lately, its window set to the period's days (`?noCheckIn=`).
  members_inactive: records<[MembersData, Map<string, string>], unknown>({
    key: "members_inactive",
    // People to follow up → list.
    suggested: { show: "list" },
    label: "Members not training",
    pagePath: REPORTS_PATH,
    pageTitle: "Reports",
    part: `reports-followup-${NOT_TRAINING_FOLLOW_UP}`,
    // The list's red: the academy messages each member to come back.
    tone: "error",
    unit: "count",
    // No check-in since the period's first day.
    periods: ["last_7_days", "week", "month", "custom"],
    filters: [],
    url: (ctx) => notTrainingUrl(notTrainingDays(ctx)),
    // The list's two queries (the Members report and the last check-ins), read through their own cache entries.
    source: (ctx) => {
      const days = notTrainingDays(ctx);
      const lastCheckIns = lastCheckInsQuery(lastCheckInsSince(ctx.today, days));
      return {
        queryKey: ["admin", "members-not-training", ctx.today, days],
        queryFn: ({ client }) =>
          Promise.all([client.fetchQuery({ ...MEMBERS_REPORT_QUERY, queryFn: fetchMembersReportData }), client.fetchQuery(lastCheckIns)]),
        staleTime: 60_000,
      };
    },
    records: ([data, last], ctx) => membersNotTraining(data, last, notTrainingDays(ctx), ctx.today),
  }),
  // Reports → Payment Ledger, on the period, and its Source filter when one is set.
  revenue: records<{ payments: PaymentLedger[] }, PaymentLedger>({
    key: "revenue",
    // Over time → line.
    suggested: { show: "line" },
    label: "Revenue",
    pagePath: PAYMENT_LEDGER_PATH,
    pageTitle: "Payment Ledger",
    part: "report-ledger-table",
    reportsTab: "revenue",
    tone: "neutral",
    unit: "idr",
    periods: PAST_PERIODS,
    filters: ["source", "package", "method", "transactionType", "member"],
    // The ledger's own lists; Package takes its choices from the payments (the group below).
    filterOptions: {
      source: REVENUE_SOURCE_FILTER_OPTIONS,
      method: REVENUE_METHOD_FILTER_OPTIONS,
      transactionType: REVENUE_TX_TYPE_FILTER_OPTIONS,
    },
    // The ledger reads `?source=`, `?packageId=`, `?method=` and `?transactionType=`.
    url: (ctx) => {
      const { source, package: packageId, method, transactionType, member, memberName } = ctx.filter;
      const extra = Object.entries({ source, packageId, method, transactionType, member, memberName: member ? memberName : undefined })
        .filter(([, value]) => value && value !== "all")
        .map(([name, value]) => `&${name}=${encodeURIComponent(value!)}`)
        .join("");
      return `${reportPeriodUrl(PAYMENT_LEDGER_PATH, periodOf(ctx))}${extra}`;
    },
    // The ledger's own query (also the Revenue tab's), filtered and totalled as the ledger does (`revenueInPeriod`).
    source: () => ({ ...REVENUE_DATA_QUERY, queryFn: fetchPaymentLedger }),
    records: (data, ctx) => {
      const { from, to } = periodOf(ctx);
      return filterRevenuePayments(filterPaymentsInRange(data.payments, from, to), {
        ...DEFAULT_REVENUE_FILTERS,
        source: ctx.filter.source ?? "all",
        packageId: ctx.filter.package ?? "all",
        method: ctx.filter.method ?? "all",
        transactionType: ctx.filter.transactionType ?? "all",
      }).filter((p) => !ctx.filter.member || paymentForMember(p, ctx.filter.member));
    },
    value: sumRevenue,
    dateOf: getPaymentDateValue,
    groups: {
      source: {
        of: (p) => {
          const source = paymentSourceOf(p);
          return { key: source, label: PAYMENT_SOURCE_LABELS[source], filter: { source } };
        },
      },
      // The ledger's transaction types keep the bars adding up: a package, a payment with no package, a merch order.
      package: {
        of: (p) => {
          const type = resolveTransactionType(p);
          if (type === "standard") return { key: `plan:${p.plan_id}`, label: p.plan?.name || "Package", filter: { package: p.plan_id! } };
          return { key: type, label: type === "merch" ? "Merch orders" : "No package", filter: { transactionType: type } };
        },
      },
      method: {
        of: (p) => {
          const method = p.payment_method || "unknown";
          return { key: method, label: methodLabel(method), filter: { method } };
        },
      },
    },
  }),
  // Reports → Members → the growth chart's TOTAL line: everyone who had joined by that day (staff and coaches left out).
  members_total: records<MembersData, MemberRow>({
    key: "members_total",
    // Over time → line.
    suggested: { show: "line" },
    label: "Total members",
    pagePath: REPORTS_PATH,
    pageTitle: "Reports",
    part: "reports-growth-chart",
    reportsTab: "members",
    tone: "neutral",
    unit: "count",
    periods: PAST_PERIODS,
    filters: [],
    url: (ctx) => reportPeriodUrl(reportTabHref("members"), membersTabPeriod(ctx)),
    source: () => ({ ...MEMBERS_REPORT_QUERY, queryFn: fetchMembersReportData }),
    // The members counted on the period's last day (buildGrowthData's cumulativeAllTime).
    records: (data, ctx) => data.members.filter((m) => joinedBy(m, ctx.period?.to ?? ctx.today)),
    valueAt: (data, date) => data.members.filter((m) => joinedBy(m, date)).length,
    dateOf: memberJoinDate,
  }),
  // Reports → Members → the growth chart's ACTIVE line: members holding a live package that day (activeAtDate).
  members_active: records<MembersData, unknown>({
    key: "members_active",
    // Over time → line.
    suggested: { show: "line" },
    label: "Active members",
    pagePath: REPORTS_PATH,
    pageTitle: "Reports",
    part: "reports-growth-chart",
    reportsTab: "members",
    tone: "neutral",
    unit: "count",
    periods: PAST_PERIODS.filter((p) => p !== "all"),
    filters: [],
    url: (ctx) => reportPeriodUrl(reportTabHref("members"), membersTabPeriod(ctx)),
    source: () => ({ ...MEMBERS_REPORT_QUERY, queryFn: fetchMembersReportData }),
    records: () => [],
    valueAt: (data, date) => activeAtDate(date, data.memberships),
  }),
  // Reports → Per Session Report: ATTENDANCE RATE (classKpis: attended ÷ booked) over the Class / Coach filters.
  attendance_rate: records<SessionRow[], SessionRow>({
    key: "attendance_rate",
    // By class → bars by class.
    suggested: { show: "bars", groupBy: "class" },
    label: "Attendance rate",
    pagePath: PER_SESSION_PATH,
    pageTitle: "Per Session Report",
    part: "report-sessions-kpis",
    reportsTab: "classes",
    tone: "neutral",
    unit: "percent",
    ratio: true,
    periods: PAST_PERIODS.filter((p) => p !== "all"),
    filters: ["class", "coach"],
    url: (ctx) => sessionsReportUrl(periodOf(ctx), ctx.filter),
    // The report's own query (same key as the page and the Classes tab).
    source: (ctx) => classSessionsQuery(periodOf(ctx)),
    records: (sessions, ctx) =>
      filterClassSessions(sessions, { filterClass: ctx.filter.class ?? "all", filterCoach: ctx.filter.coach ?? "all", filterLevel: "all" }),
    // The report's rule, except that a period with nothing booked is "-", not 0 %.
    value: (sessions) => {
      const k = classKpis(sessions);
      return k.bookings > 0 ? k.attendanceRate : null;
    },
    dateOf: (session) => session.bookingDate,
    groups: {
      class: { of: (s) => ({ key: s.className, label: s.className, filter: { class: s.className } }) },
    },
  }),
  // Reports → Revenue: the Payment Ledger's revenue over the period ÷ the members with a live package on its
  // last day (the growth chart's ACTIVE line). A ratio is its own measure; no active member → "-".
  revenue_per_member: records<[{ payments: PaymentLedger[] }, MembersData], unknown>({
    key: "revenue_per_member",
    // Over time → line.
    suggested: { show: "line" },
    label: "Revenue per active member",
    pagePath: REPORTS_PATH,
    pageTitle: "Reports",
    part: "reports-revenue-kpis",
    reportsTab: "revenue",
    tone: "neutral",
    unit: "idr",
    periods: PAST_PERIODS.filter((p) => p !== "all"),
    filters: [],
    url: (ctx) => reportPeriodUrl(reportTabHref("revenue"), periodOf(ctx)),
    source: () => ({
      queryKey: ["admin", "revenue-per-member"],
      queryFn: ({ client }) =>
        Promise.all([
          client.fetchQuery({ ...REVENUE_DATA_QUERY, queryFn: fetchPaymentLedger }),
          client.fetchQuery({ ...MEMBERS_REPORT_QUERY, queryFn: fetchMembersReportData }),
        ]),
      staleTime: 60_000,
    }),
    records: () => [],
    valueIn: ([ledger, members], range) => {
      const active = activeAtDate(range.to, members.memberships);
      return active > 0 ? revenueInPeriod(ledger.payments, range) / active : null;
    },
  }),
  // Reports → Per Session Report: the average age (today, agePolicy) of the members who attended in the
  // period, each counted once per class; staff and coaches left out (the members report has none, and a
  // coach's attendance is skipped). Nobody with a birth date → "-".
  average_age: records<[SessionRow[], SessionRosters, MembersData], AttendeeAge>({
    key: "average_age",
    // By class → bars by class.
    suggested: { show: "bars", groupBy: "class" },
    label: "Average member age",
    pagePath: PER_SESSION_PATH,
    pageTitle: "Per Session Report",
    part: "report-sessions-table",
    reportsTab: "classes",
    tone: "neutral",
    unit: "years",
    ratio: true,
    periods: PAST_PERIODS.filter((p) => p !== "all"),
    filters: ["class", "coach"],
    url: (ctx) => sessionsReportUrl(periodOf(ctx), ctx.filter),
    source: (ctx) => {
      const period = periodOf(ctx);
      return {
        queryKey: ["admin", "average-age", period.from, period.to],
        queryFn: ({ client }) =>
          Promise.all([
            client.fetchQuery(classSessionsQuery(period)),
            client.fetchQuery({
              queryKey: ["admin", "class-session-attendees", period.from, period.to],
              queryFn: () => fetchClassSessionAttendees(period.from, period.to),
              staleTime: 60_000,
            }),
            client.fetchQuery({ ...MEMBERS_REPORT_QUERY, queryFn: fetchMembersReportData }),
          ]),
        staleTime: 60_000,
      };
    },
    records: ([sessions, rosters, members], ctx) => {
      const born = new Map(members.members.map((m) => [m.id, m.date_of_birth ?? null]));
      const kept = filterClassSessions(sessions, { filterClass: ctx.filter.class ?? "all", filterCoach: ctx.filter.coach ?? "all", filterLevel: "all" });
      return kept.flatMap((s) =>
        (rosters.attended.get(s.key) ?? [])
          .filter((a) => a.kind !== "coach" && born.has(a.id))
          .map((a) => ({ memberId: a.id, className: s.className, date: s.bookingDate, age: getAgeOnDate(born.get(a.id), ctx.today) })),
      );
    },
    value: averageAge,
    dateOf: (r) => r.date,
    groups: {
      class: { of: (r) => ({ key: r.className, label: r.className, filter: { class: r.className } }) },
    },
  }),
  // Bookings → Full List over the period, with its Status, Class and Coach filters (`?status=…&class=…&coach=…`).
  bookings: records<BookingData, BookingRow>({
    key: "bookings",
    // By class → bars by class.
    suggested: { show: "bars", groupBy: "class" },
    label: "Bookings",
    pagePath: BOOKINGS_PATH,
    pageTitle: "Bookings",
    part: "bookings-full-list",
    tone: "neutral",
    unit: "count",
    periods: [...PAST_PERIODS, "next_7_days", "next_14_days", "next_30_days"],
    filters: ["status", "class", "coach", "day", "hour", "member"],
    // The Full List's Status list; with none chosen it counts what its TOTAL stat counts (not cancelled).
    filterOptions: { status: BOOKING_STATUS_OPTIONS, day: [{ value: "", label: "All days" }, ...WEEKDAY_OPTIONS] },
    url: (ctx) => {
      const { from, to } = periodOf(ctx);
      const { status = "active_only", class: className, coach, day, hour, member, memberName } = ctx.filter;
      const extra = Object.entries({ class: className, coach, dow: day, hour, member, memberName: member ? memberName : undefined })
        .filter(([, value]) => value)
        .map(([name, value]) => `&${name}=${encodeURIComponent(value!)}`)
        .join("");
      return `${BOOKINGS_PATH}?view=full_list&from=${from}&to=${to}&status=${status}${extra}`;
    },
    // The page's own query for the period (same cache key as the page on those dates).
    source: (ctx) => {
      const period = periodOf(ctx);
      return { queryKey: bookingsQueryKey(period), queryFn: () => fetchBookingsData(period), staleTime: 60_000 };
    },
    records: (data, ctx) =>
      data.bookings.filter((row) =>
        matchesFullList(row, {
          status: (ctx.filter.status ?? "active_only") as StatusFilter,
          type: ctx.filter.class,
          coach: ctx.filter.coach,
          day: ctx.filter.day,
          hour: ctx.filter.hour,
          member: ctx.filter.member,
        }),
      ),
    dateOf: (row) => row.booking_date,
    groups: {
      class: { of: (row) => ({ key: row.class_name, label: row.class_name, filter: { class: row.class_name } }) },
      coach: {
        of: (row) => {
          const coach = row.coach_name?.trim() || "Unassigned";
          return { key: coach, label: coach, filter: { coach } };
        },
      },
      status: {
        of: (row) => {
          const bucket = statusBucket(row.status);
          const option = BOOKING_STATUS_OPTIONS.find((o) => o.value === bucket);
          return { key: bucket, label: option?.label ?? "Other", filter: option ? { status: bucket } : {} };
        },
        order: ["not_checked_in", "checked_in", "cancelled", "other"],
      },
      // Bookings by day of the week and by start time: the Full List's Day and Start time filters.
      day: {
        of: (row) => {
          const day = bookingWeekday(row);
          return { key: day, label: WEEKDAY_OPTIONS.find((o) => o.value === day)?.label ?? day, filter: { day } };
        },
        order: WEEKDAY_OPTIONS.map((o) => o.value),
      },
      hour: {
        of: (row) => {
          const hour = bookingStartHour(row);
          return hour ? { key: hour, label: startHourLabel(hour), filter: { hour } } : { key: "none", label: "No time", filter: {} };
        },
        order: [...Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0")), "none"],
      },
    },
  }),
};

/** The growth chart's rule: a member counts from their join date (`joined_at`, else `created_at`). */
const joinedBy = (member: MemberRow, date: string) => {
  const joined = memberJoinDate(member);
  return !!joined && joined <= date;
};

/** The Members tab opened on the period, or on today when the question had none (Ask's "today"). */
const membersTabPeriod = (ctx: MeasureContext) => ctx.period ?? { from: ctx.today, to: ctx.today };

/** The days a Not training window covers, today included: `no check-in for N+ days`. */
function notTrainingDays(ctx: MeasureContext) {
  const { from, to } = periodOf(ctx);
  return rangeDays(from, to);
}

export const MEASURE_KEYS = Object.keys(MEASURES) as MeasureKey[];

export const measureFor = (key: string): Measure | null => (key in MEASURES ? MEASURES[key as MeasureKey] : null);

/** A records measure's number from its page's data: its value at the period's end, or its records counted. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function measureValue(measure: RecordsMeasure<any, any>, data: unknown, ctx: MeasureContext): number | null {
  if (measure.valueIn) return measure.valueIn(data, ctx.period ?? { from: ctx.today, to: ctx.today });
  if (measure.valueAt) return measure.valueAt(data, ctx.period?.to ?? ctx.today);
  const value = measure.value ?? ((rows: unknown[]) => rows.length);
  return value(measure.records(data, ctx));
}

/** The measure's number for one context, as React Query options. */
export function measureCountQuery(measure: Measure, ctx: MeasureContext): CountQuery {
  if (measure.kind === "count") return measure.count(ctx);
  return {
    ...measure.source(ctx),
    select: (data: unknown) => measureValue(measure, data, ctx),
  } as CountQuery;
}

/** The measure has a period to choose (a built card's Period step). */
export const measureHasPeriod = (measure: Measure) => measure.periods.length > 0;

/** The measures whose page the viewer may open - a moderator never gets one from a page they cannot open. */
export function measuresFor(viewer: { isModerator: boolean; permissions?: string[] | null }): Measure[] {
  return MEASURE_KEYS.map((key) => MEASURES[key]).filter((measure) => canAccessAdminPath(measure.pagePath, viewer));
}
