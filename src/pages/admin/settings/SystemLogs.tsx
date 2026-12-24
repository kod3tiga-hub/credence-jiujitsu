import { useState, useEffect, useMemo, useCallback } from "react";
import { downloadReport, reportFileName, REPORT_FILE_FORMATS, type ReportFileFormat } from "@/lib/reportExport";
import { todayJakartaYmd, addDays, formatYmd, parseYmd } from "@/lib/format";
import { useIsFetching, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminPageTabs } from "@/components/admin/AdminPageTabs";
import BookingActivityFeed, { type ActivityRow as BookingFeedRow } from "@/pages/admin/bookings/BookingActivityFeed";
import AppProblemsLog from "@/components/admin/logs/AppProblemsLog";
import { useAuthContext } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllPages, fetchByIdChunks } from "@/lib/supabasePaging";
import { fetchStaffAccountIds } from "@/lib/staffAccounts";
import { sessionDayLabel } from "@/lib/recordLinks";
import {
  ACTIVITY_KIND_LABELS,
  actionCounts,
  actorText,
  coachActivityStats,
  initialActivityTab,
  paymentActivityStats,
  resolveActor,
  seesMerchActivity,
  visibleActivityKinds,
  visibleActivityTabs,
  type ActivityCategory,
  type ActivityKind,
  type ActivityTab,
  type ActorInfo,
} from "@/lib/activityLog";
import { fetchActivityActors } from "@/services/activityLog/activityActors";
import { bookingEventLabel, bookingEventMessage, fetchBookingEventLog } from "@/services/bookings/bookingEventLog";
import { fetchMerchOrderLog, merchOrderAction, merchOrderEventMessage, merchOrderProof } from "@/services/activityLog/merchOrderLog";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { ScrollText, Search, RefreshCw } from "lucide-react";
import ExportButton from "@/components/shared/ExportButton";
import { StatBar } from "@/components/admin/StatBar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import ThemedDatePicker from "@/components/ui/themed-date-picker";
import DataPaginationControls from "@/components/shared/DataPaginationControls";
import LogRow from "@/components/admin/logs/LogRow";
import { FORM_INPUT_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import {
  type LogEntry,
  actionLabel,
  activityEntryLinks,
  friendlyTemplateDetails,
  getSourceLabel,
  parseDetails,
  getPaymentProofUrlFromDetails,
  parseDetailsObject,
  getObjectRecord,
} from "@/components/admin/logs/logUtils";

type TimeScope = "all_time" | "last_7_days" | "last_30_days" | "custom_range";
type SortOrder = "newest" | "oldest";

const toYmd = (value: unknown) => {
  if (typeof value !== "string") return "";
  return value.slice(0, 10);
};

const buildMembershipSignatureFromDetails = (userId: unknown, details: unknown): string | null => {
  if (typeof userId !== "string" || !userId) return null;

  const detailsObj = parseDetailsObject(details);
  const afterObj = getObjectRecord(detailsObj?.after ?? null);
  if (!afterObj) return null;

  const status = typeof afterObj.status === "string" ? afterObj.status.toLowerCase() : "";
  const startDate = toYmd(afterObj.start_date);
  const endDate = toYmd(afterObj.end_date);

  if (!status && !startDate && !endDate) return null;
  return `${userId}|${status}|${startDate}|${endDate}`;
};

const buildMembershipSignatureFromRow = (row: {
  user_id?: unknown;
  status?: unknown;
  start_date?: unknown;
  end_date?: unknown;
}) => {
  if (typeof row.user_id !== "string" || !row.user_id) return null;
  const status = typeof row.status === "string" ? row.status.toLowerCase() : "";
  const startDate = toYmd(row.start_date);
  const endDate = toYmd(row.end_date);
  return `${row.user_id}|${status}|${startDate}|${endDate}`;
};

const CATEGORIES: readonly ActivityCategory[] = ["members", "payments", "coaches", "schedule", "website", "staff"];
const asCategory = (value: unknown): ActivityCategory =>
  CATEGORIES.includes(value as ActivityCategory) ? (value as ActivityCategory) : "members";

/** What an empty tab says. */
const EMPTY_TAB_TEXT: Partial<Record<ActivityTab, string>> = {
  coaches: "No coach activity recorded yet. Coach check-ins and check-outs, session photos and coach changes appear here.",
  schedule: "No schedule or class changes recorded yet. Slots, cancelled sessions and class changes will appear here.",
  website: "No website changes in the last 30 days. Page, FAQ, testimonial and gallery edits appear here.",
};

/** `help` is the admin help assistant's anchor for each tab (data-help). */
const TAB_HELP: Record<ActivityTab, { help: string }> = {
  all: { help: "logs-tab-all" },
  members: { help: "logs-tab-members" },
  payments: { help: "logs-tab-payments" },
  bookings: { help: "logs-tab-booking" },
  coaches: { help: "logs-tab-coaches" },
  schedule: { help: "logs-tab-schedule" },
  website: { help: "logs-tab-website" },
  staff: { help: "logs-tab-staff" },
  problems: { help: "logs-tab-problems" },
};

const NO_LOGS: LogEntry[] = [];
const NO_BOOKING_ROWS: BookingFeedRow[] = [];

/** One `activity_logs` row, a record turned into an entry, or a booking event - before the By names are known. */
type RawEntry = Omit<LogEntry, "actor"> & { actor_id: string | null; actor_recorded: boolean };

const withActors = (rows: RawEntry[], actors: ReadonlyMap<string, ActorInfo>): LogEntry[] =>
  rows.map(({ actor_id, actor_recorded, ...row }) => ({ ...row, actor: resolveActor(actor_id, actor_recorded, actors) }));

/** Name lookups that the By column falls back on when the role lookup is refused. */
const actorsWithFallbackNames = (actors: Map<string, ActorInfo>, names: ReadonlyMap<string, string>) => {
  for (const [id, name] of names) if (!actors.has(id)) actors.set(id, { name, role: "member" });
  return actors;
};

/** `merch`: read the merch order steps too (the viewer holds the Merch Orders grant). */
async function fetchLogs({ merch }: { merch: boolean }): Promise<LogEntry[]> {
  // Every row, page by page: the API returns at most `max_rows` rows per request, so one read
  // would lose everything past the newest thousand of each source.
  const paged = <T,>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) =>
    fetchAllPages<T>(page).then((data) => ({ data, error: null }));

  const activityQuery = paged((from, to) => supabase
    .from("activity_logs")
    .select(`
      id,
      action,
      entity_type,
      entity_id,
      user_id,
      actor_id,
      actor_recorded,
      category,
      details,
      created_at,
      ip_address,
      users:users!activity_logs_user_id_fkey (full_name)
    `)
    .order("created_at", { ascending: false }).order("id").range(from, to));

  const membershipsQuery = paged((from, to) => supabase
    .from("user_memberships")
    .select(`
      id,
      user_id,
      status,
      start_date,
      end_date,
      created_at,
      activated_by,
      users:users!user_memberships_user_id_fkey (full_name),
      plan:membership_plans!user_memberships_plan_id_fkey (name)
    `)
    .order("created_at", { ascending: false }).order("id").range(from, to));

  const promotionsQuery = paged((from, to) => supabase
    .from("belt_promotions")
    .select("id, user_id, from_belt, to_belt, from_stripes, to_stripes, promotion_date, promoted_by, created_at")
    .order("created_at", { ascending: false }).order("id").range(from, to));

  const usersQuery = paged((from, to) => supabase
    .from("users")
    .select("id, full_name, created_at")
    .order("created_at", { ascending: false }).order("id").range(from, to));

  const staffIdsQuery = fetchStaffAccountIds();

  // Merch order steps are their own source (shop_order_events), like booking events.
  const merchQuery = merch
    ? fetchMerchOrderLog().then((data) => ({ data, error: null }))
    : Promise.resolve({ data: [] as Awaited<ReturnType<typeof fetchMerchOrderLog>>, error: null });

  const [activitySettled, membershipsSettled, merchSettled, promotionsSettled, usersSettled, staffSettled] = await Promise.allSettled([
    activityQuery,
    membershipsQuery,
    merchQuery,
    promotionsQuery,
    usersQuery,
    staffIdsQuery,
  ]);

  const activityRes = activitySettled.status === "fulfilled" ? activitySettled.value : { data: [] as any[], error: activitySettled.reason };
  const membershipsRes = membershipsSettled.status === "fulfilled" ? membershipsSettled.value : { data: [] as any[], error: membershipsSettled.reason };
  const merchRes = merchSettled.status === "fulfilled" ? merchSettled.value : { data: [] as any[], error: merchSettled.reason };
  const promotionsRes = promotionsSettled.status === "fulfilled" ? promotionsSettled.value : { data: [] as any[], error: promotionsSettled.reason };
  const usersRes = usersSettled.status === "fulfilled" ? usersSettled.value : { data: [] as any[], error: usersSettled.reason };
  // Every log source failed: a load failure, not "no activity". One source failing still shows
  // the others.
  const sources = [activityRes, membershipsRes, promotionsRes, ...(merch ? [merchRes] : [])];
  if (sources.every((r) => r.error)) throw sources[0].error;
  // Fail closed: if staff can't be resolved, list no fallback registrations rather than risk showing staff as members.
  const staffIds = staffSettled.status === "fulfilled" ? staffSettled.value : null;

  const userNameById = new Map<string, string>(
    (usersRes.data || []).map((u: any) => [String(u.id), String(u.full_name || "Member")])
  );

  // A child member has no users row, so its entries carry user_id NULL and name
  // the member in entity_id (entity_type "members") - resolve those names here.
  const childMemberIds = [...new Set(
    (activityRes.data || [])
      .filter((log: any) => !log.user_id && log.entity_type === "members" && log.entity_id)
      .map((log: any) => String(log.entity_id)),
  )];
  const memberNameById = new Map<string, string>();
  if (childMemberIds.length > 0) {
    const memberRows = await fetchByIdChunks(childMemberIds, (chunk) =>
      supabase.from("members").select("id, full_name").in("id", chunk).order("id"),
    ).catch(() => []);
    memberRows.forEach((m) => memberNameById.set(String(m.id), String(m.full_name || "Member")));
  }

  const activityData: RawEntry[] = (activityRes.data || []).map((log: any) => {
    const parsed = parseDetails(log.entity_type === "automation_settings" ? friendlyTemplateDetails(log.details) : log.details);
    const paymentProofUrl = getPaymentProofUrlFromDetails(log.details);
    const detailsObj = parseDetailsObject(log.details);
    // A coach profile with no login or a child member has no users row: the entry names them.
    // A schedule entry is about a class or a guest coach, which it names as its subject; a website,
    // settings or notification entry names its page section, item, template or recipients.
    const namedInEntry = detailsObj?.coach_name ?? detailsObj?.member_name ?? detailsObj?.subject;
    const links = activityEntryLinks({
      action: String(log.action || ""),
      entity_type: log.entity_type ? String(log.entity_type) : null,
      entity_id: log.entity_id ? String(log.entity_id) : null,
      user_id: log.user_id || null,
      details: log.details,
    });
    return {
      id: `activity-${log.id}`,
      action: String(log.action || "unknown"),
      kind: asCategory(log.category),
      actor_id: log.actor_id || null,
      actor_recorded: log.actor_recorded !== false,
      entity_type: (log.entity_type ? String(log.entity_type) : null),
      user_id: log.user_id || null,
      details: log.details,
      created_at: log.created_at,
      ip_address: log.ip_address ? String(log.ip_address) : null,
      source: "activity_logs" as const,
      message: parsed.message,
      changesText: parsed.changesText,
      beforeText: parsed.beforeText,
      afterText: parsed.afterText,
      changeRows: parsed.changeRows,
      user_name: log.users?.full_name
        || (log.entity_type === "members" ? memberNameById.get(String(log.entity_id)) : undefined)
        || (typeof namedInEntry === "string" ? namedInEntry : undefined)
        || "System",
      subject: links.subject,
      record: links.record,
      payment_proof_url: paymentProofUrl,
    };
  });

  const membershipActivitySignatures = new Set(
    (activityRes.data || [])
      .map((log: any) => buildMembershipSignatureFromDetails(log.user_id, log.details))
      .filter((signature): signature is string => Boolean(signature)),
  );

  // The records below are not log rows: their By is who the record names, else "Not recorded".
  const membershipsData: RawEntry[] = (membershipsRes.data || [])
    .filter((row: any) => {
      const signature = buildMembershipSignatureFromRow(row);
      if (!signature) return true;
      return !membershipActivitySignatures.has(signature);
    })
    .map((row: any) => {
      const details = {
        message: `Membership updated for ${row.users?.full_name || "member"}`,
        after: {
          plan_name: row.plan?.name || "-",
          status: row.status || "-",
          start_date: row.start_date || null,
          end_date: row.end_date || null,
        },
      };
      const parsed = parseDetails(details);
      return {
        id: `membership-${row.id}`,
        action: "membership",
        kind: "members",
        actor_id: row.activated_by || null,
        actor_recorded: false,
        entity_type: "user_memberships",
        user_id: row.user_id || null,
        details,
        created_at: row.created_at || row.start_date,
        ip_address: null,
        source: "memberships" as const,
        message: parsed.message,
        changesText: parsed.changesText,
        beforeText: parsed.beforeText,
        afterText: parsed.afterText,
        changeRows: parsed.changeRows,
        user_name: row.users?.full_name || "Member",
        subject: row.user_id ? { type: "account", id: row.user_id } : null,
      };
    });

  // Completed / denied payments have no Payment Record rows: every payment has an invoice, and
  // the invoice's own entries show its verified / denied / desk steps.

  const merchData: RawEntry[] = (merchRes.data || []).map((row) => {
    const message = merchOrderEventMessage(row);
    return {
      id: `merch-${row.id}`,
      action: merchOrderAction(row.event),
      kind: "payments",
      actor_id: row.actor_id,
      // An order step names its actor, or none for the expiry job: System.
      actor_recorded: true,
      entity_type: "shop_order_events",
      user_id: row.buyer_user_id,
      details: { message, order_id: row.order_id, order_number: row.order_number },
      created_at: row.created_at,
      ip_address: null,
      source: "merch_orders" as const,
      message,
      changesText: "-",
      beforeText: "-",
      afterText: "-",
      changeRows: [],
      user_name: row.buyer_name,
      // A walk-in buyer has no account: plain text.
      subject: row.buyer_user_id ? { type: "account", id: row.buyer_user_id } : null,
      record: { target: { type: "merch-order", id: row.order_id }, label: `Order ${row.order_number}` },
      payment_proof_url: merchOrderProof(row),
    };
  });

  const promotionsData: RawEntry[] = (promotionsRes.data || []).map((row: any) => {
    const userName = userNameById.get(String(row.user_id || "")) || "Member";
    const fromStripes = row.from_stripes ?? 0;
    const toStripes = row.to_stripes ?? 0;
    const toLabel = toStripes > 0 ? `${row.to_belt} (${toStripes} stripe${toStripes !== 1 ? "s" : ""})` : (row.to_belt || "next belt");
    const details = {
      message: `${userName} promoted to ${toLabel}`,
      before: { belt_rank: row.from_belt || null, stripes: fromStripes },
      after: { belt_rank: row.to_belt || null, stripes: toStripes, promotion_date: row.promotion_date || null },
    };
    const parsed = parseDetails(details);
    return {
      id: `promotion-${row.id}`,
      action: "promotion",
      kind: "members",
      actor_id: row.promoted_by || null,
      actor_recorded: false,
      entity_type: "belt_promotions",
      user_id: row.user_id || null,
      details,
      created_at: row.created_at || row.promotion_date,
      ip_address: null,
      source: "promotions" as const,
      message: parsed.message,
      changesText: parsed.changesText,
      beforeText: parsed.beforeText,
      afterText: parsed.afterText,
      changeRows: parsed.changeRows,
      user_name: userName,
      subject: row.user_id ? { type: "account", id: row.user_id } : null,
    };
  });

  const registrationData: RawEntry[] = (usersRes.data || [])
    .filter((row: any) => {
      const userId = String(row.id || "");
      if (!userId || !staffIds) return false;
      return !staffIds.has(userId);
    })
    .map((row: any) => {
      const details = {
        message: `Account created for ${row.full_name || "member"}`,
        after: {
          registration_type: "member_registration",
          status: "active",
          registered_at: row.created_at || null,
        },
      };
      const parsed = parseDetails(details);
      return {
        id: `registration-fallback-${row.id}`,
        action: "registration",
        kind: "members",
        actor_id: null,
        actor_recorded: false,
        entity_type: "users",
        user_id: row.id || null,
        details,
        created_at: row.created_at,
        ip_address: null,
        source: "registrations" as const,
        message: parsed.message,
        changesText: parsed.changesText,
        beforeText: parsed.beforeText,
        afterText: parsed.afterText,
        changeRows: parsed.changeRows,
        user_name: row.full_name || "Member",
        subject: row.id ? { type: "account", id: row.id } : null,
      };
    });

  const raw = [...activityData, ...membershipsData, ...merchData, ...promotionsData, ...registrationData];
  const actors = actorsWithFallbackNames(
    await fetchActivityActors(raw.map((r) => r.actor_id)).catch(() => new Map<string, ActorInfo>()),
    userNameById,
  );
  return withActors(raw, actors).sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

/** Every booking event as a log entry (the All tab, the Bookings numbers). */
async function fetchBookingLogEntries(): Promise<LogEntry[]> {
  const rows = await fetchBookingEventLog();
  const actors = await fetchActivityActors(rows.map((r) => r.actor_id)).catch(() => new Map<string, ActorInfo>());
  return rows.map((row) => ({
    id: `booking-${row.id}`,
    action: row.event_type,
    action_label: bookingEventLabel(row.event_type),
    kind: "bookings",
    actor: resolveActor(row.actor_id, true, actors),
    entity_type: "booking_events",
    user_id: row.member_user_id,
    details: null,
    created_at: row.created_at,
    ip_address: null,
    source: "booking_events",
    message: bookingEventMessage(row),
    changesText: "-",
    beforeText: row.from_status ?? "-",
    afterText: row.to_status ?? "-",
    changeRows: row.from_status || row.to_status
      ? [{ field: "Status", before: row.from_status ?? "-", after: row.to_status ?? "-" }]
      : [],
    user_name: row.member_name,
    // A child's booking names the child (members.id); a deleted booking names nobody.
    subject: row.member_user_id
      ? { type: "account", id: row.member_user_id }
      : row.member_child_id ? { type: "member", id: row.member_child_id } : null,
    record: row.session ? { target: { type: "session", ...row.session }, label: `Session · ${row.class_name} · ${sessionDayLabel(row.session.date)}` } : null,
  }));
}

export default function SystemLogs() {
  const queryClient = useQueryClient();
  const { isAdmin, isModerator, managedAdminPermissions } = useAuthContext();
  // Which tabs this viewer may open: all for an admin, a moderator's by their page grants.
  // The database decides which rows they read; this only keeps empty tabs out of the way.
  const viewer = useMemo(
    () => ({ isAdmin: !!isAdmin, isModerator: !!isModerator, permissions: managedAdminPermissions ?? [] }),
    [isAdmin, isModerator, managedAdminPermissions],
  );
  const tabs = useMemo(() => visibleActivityTabs(viewer), [viewer]);
  const kinds = useMemo(() => visibleActivityKinds(viewer), [viewer]);
  const [searchParams] = useSearchParams();
  const [rowsPerPage, setRowsPerPage] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [actionFilter, setActionFilter] = useState<string>("all");
  const [kindFilter, setKindFilter] = useState<"all" | ActivityKind>("all");
  // `?tab=problems` keeps opening App Problems (the dashboard card's title).
  const [chosenTab, setChosenTab] = useState<ActivityTab>(() => initialActivityTab(searchParams.get("tab"), tabs));
  const activeTab: ActivityTab = tabs.includes(chosenTab) ? chosenTab : (tabs[0] ?? "all");
  const [timeScope, setTimeScope] = useState<TimeScope>("all_time");
  const [sortOrder, setSortOrder] = useState<SortOrder>("newest");
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);
  const [dateFrom, setDateFrom] = useState(() => {
    return formatYmd(addDays(parseYmd(todayJakartaYmd()), -7));
  });
  const [dateTo, setDateTo] = useState(todayJakartaYmd());
  // The Bookings tab's own list hands its filtered rows up, for the download.
  const [bookingFeedRows, setBookingFeedRows] = useState<BookingFeedRow[]>(NO_BOOKING_ROWS);
  const onBookingRows = useCallback((rows: BookingFeedRow[]) => setBookingFeedRows(rows), []);

  const logsEnabled = kinds.some((kind) => kind !== "bookings");
  const merch = seesMerchActivity(viewer);
  const logsQuery = useQuery({
    queryKey: ["admin", "system-logs", { merch }],
    queryFn: () => fetchLogs({ merch }),
    staleTime: 60_000,
    enabled: logsEnabled,
  });
  const seesBookings = kinds.includes("bookings");
  const bookingLogQuery = useQuery({
    queryKey: ["admin", "system-logs", "booking-events"],
    queryFn: fetchBookingLogEntries,
    staleTime: 60_000,
    enabled: seesBookings && (activeTab === "all" || activeTab === "bookings"),
  });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data: activityLogs = NO_LOGS, isFetching: logsFetching, refetch } = logsQuery;
  const bookingLogs = bookingLogQuery.data ?? NO_LOGS;
  // The queries the list on screen is made of (a disabled one would read as pending forever).
  const listQueries = [
    ...(logsEnabled ? [logsQuery] : []),
    ...(activeTab === "all" && seesBookings ? [bookingLogQuery] : []),
  ];
  const loading = listQueries.some((q) => q.isPending);
  // The header refresh serves the tab on screen: App Problems has its own queries.
  const problemsFetching = useIsFetching({ queryKey: ["admin", "app-problems"] }) > 0;
  const bookingFetching = useIsFetching({ queryKey: ["admin", "booking-activity"] }) > 0;
  const isFetching =
    activeTab === "problems" ? problemsFetching
    : activeTab === "bookings" ? bookingFetching || bookingLogQuery.isFetching
    : logsFetching || bookingLogQuery.isFetching;

  const refresh = () => {
    if (activeTab === "problems") return queryClient.invalidateQueries({ queryKey: ["admin", "app-problems"] });
    if (activeTab === "bookings") {
      void queryClient.invalidateQueries({ queryKey: ["admin", "booking-activity"] });
      return bookingLogQuery.refetch();
    }
    if (seesBookings && activeTab === "all") void bookingLogQuery.refetch();
    return refetch();
  };

  // Only the kinds the viewer may see: a record source can be readable through another grant.
  const logs = useMemo(() => {
    const allowed = new Set<ActivityKind>(kinds);
    return [...activityLogs, ...bookingLogs].filter((log) => allowed.has(log.kind));
  }, [activityLogs, bookingLogs, kinds]);

  const tabLogs = useMemo(
    () => (activeTab === "all" ? logs : logs.filter((log) => log.kind === activeTab)),
    [logs, activeTab],
  );

  const tabCounts = useMemo(() => {
    const counts = new Map<ActivityKind, number>();
    for (const log of activityLogs) counts.set(log.kind, (counts.get(log.kind) ?? 0) + 1);
    if (bookingLogQuery.data) counts.set("bookings", bookingLogQuery.data.length);
    return counts;
  }, [activityLogs, bookingLogQuery.data]);

  // The numbers row counts the whole tab (filters aside): per kind on All, per action elsewhere.
  const tabStats = useMemo(() => {
    if (activeTab === "problems") return [];
    if (activeTab === "all") {
      return actionCounts(tabLogs.map((log) => ({ action: log.kind })), (kind) => ACTIVITY_KIND_LABELS[kind as ActivityKind] ?? kind);
    }
    if (tabLogs.length === 0) return [];
    if (activeTab === "coaches") return coachActivityStats(tabLogs);
    if (activeTab === "payments") return paymentActivityStats(tabLogs);
    const labelOf = new Map(tabLogs.map((log) => [log.action, actionLabel(log)]));
    return actionCounts(tabLogs, (action) => labelOf.get(action) ?? action);
  }, [tabLogs, activeTab]);

  // The action filter offers the actions this tab holds.
  const actionOptions = useMemo(() => {
    const options = new Map<string, string>();
    for (const log of tabLogs) if (!options.has(log.action)) options.set(log.action, actionLabel(log));
    return [...options.entries()].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [tabLogs]);

  const filteredLogs = tabLogs.filter((log) => {
    if (activeTab === "all" && kindFilter !== "all" && log.kind !== kindFilter) return false;
    if (activeTab !== "all" && actionFilter !== "all" && log.action !== actionFilter) return false;

    const logDate = new Date(log.created_at).getTime();
    if (Number.isNaN(logDate)) return false;
    const now = new Date();

    if (timeScope === "last_7_days") {
      const start = new Date(now);
      start.setDate(start.getDate() - 7);
      if (logDate < start.getTime()) return false;
    }

    if (timeScope === "last_30_days") {
      const start = new Date(now);
      start.setDate(start.getDate() - 30);
      if (logDate < start.getTime()) return false;
    }

    if (timeScope === "custom_range") {
      const fromTime = new Date(`${dateFrom}T00:00:00`).getTime();
      const toTime = new Date(`${dateTo}T23:59:59`).getTime();
      if (logDate < fromTime || logDate > toTime) return false;
    }

    const q = searchQuery.toLowerCase();
    return (
      (log.user_name ?? "").toLowerCase().includes(q) ||
      actorText(log.actor).toLowerCase().includes(q) ||
      log.action.toLowerCase().includes(q) ||
      actionLabel(log).toLowerCase().includes(q) ||
      log.message.toLowerCase().includes(q) ||
      log.changesText.toLowerCase().includes(q) ||
      log.beforeText.toLowerCase().includes(q) ||
      log.afterText.toLowerCase().includes(q)
    );
  }).sort((a, b) => {
    const aTime = new Date(a.created_at).getTime();
    const bTime = new Date(b.created_at).getTime();
    return sortOrder === "newest" ? bTime - aTime : aTime - bTime;
  });

  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, actionFilter, kindFilter, timeScope, dateFrom, dateTo, sortOrder, searchQuery, rowsPerPage]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / rowsPerPage));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const pageStartIndex = (safeCurrentPage - 1) * rowsPerPage;
  const pageEndIndexExclusive = pageStartIndex + rowsPerPage;
  const pagedLogs = filteredLogs.slice(pageStartIndex, pageEndIndexExclusive);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const tabLabel = (tab: ActivityTab) =>
    tab === "all" ? "All" : tab === "problems" ? "App Problems" : ACTIVITY_KIND_LABELS[tab];

  // Download: what the tab shows, with the By column. Bookings: the feed's filtered rows.
  const exportLogs = (fmt: ReportFileFormat) => {
    const today = todayJakartaYmd();
    const tab = tabLabel(activeTab);
    const rows = activeTab === "bookings"
      ? bookingFeedRows.map((row) => ({
          at: row.created_at,
          user: row.member_name,
          by: row.actor_name,
          action: bookingEventLabel(row.event_type),
          message: bookingEventMessage(row),
          source: getSourceLabel("booking_events"),
        }))
      : filteredLogs.map((log) => ({
          at: log.created_at,
          user: log.user_name ?? "",
          by: actorText(log.actor),
          action: actionLabel(log),
          message: log.message,
          source: getSourceLabel(log.source),
        }));
    return downloadReport(
      {
        title: "Activity Logs",
        period: { from: today, to: today },
        filters: [{ label: "Tab", value: tab }],
        tables: [{
          title: tab,
          columns: [
            { key: "at", label: "Timestamp (WIB)", type: "datetime" },
            { key: "user", label: "User" },
            { key: "by", label: "By" },
            { key: "action", label: "Action" },
            { key: "message", label: "Message" },
            { key: "source", label: "Source" },
          ],
          rows,
        }],
      },
      fmt,
      reportFileName(`activity-logs-${activeTab}`, { from: today, to: today }, fmt),
    );
  };

  const exportCount = activeTab === "bookings" ? bookingFeedRows.length : filteredLogs.length;
  const listFailed = loadFailed(...listQueries);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="ACTIVITY LOGS"
        subtitle="Who did what: members, payments, bookings, coaches, schedule, website and staff"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {activeTab !== "problems" && tabs.length > 0 && (
              <span data-help="logs-export" className="inline-flex">
                <ExportButton formats={REPORT_FILE_FORMATS} onExport={exportLogs} disabled={exportCount === 0} />
              </span>
            )}
            <button
              type="button"
              data-help="logs-refresh"
              onClick={() => void refresh()}
              disabled={isFetching}
              className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none"
              aria-label="Refresh"
            >
              <RefreshCw className={cn("w-4 h-4 text-foreground", isFetching && "animate-spin")} />
            </button>
          </div>
        }
      />

      {tabs.length === 0 ? (
        <div data-help="logs-empty" className="text-center py-12 text-muted-foreground">
          <ScrollText className="w-16 h-16 mx-auto mb-4 opacity-50" />
          <p>Your access does not open any kind of activity yet. Ask an admin to add the page you work on.</p>
        </div>
      ) : (
        <AdminPageTabs
          aria-label="Log type"
          data-help="logs-tabs"
          breakpoint="lg"
          value={activeTab}
          onValueChange={(tab) => { setChosenTab(tab); setActionFilter("all"); setKindFilter("all"); setExpandedLogId(null); }}
          items={tabs.map((tab) => ({
            value: tab,
            label: tabLabel(tab),
            help: TAB_HELP[tab].help,
            // All is the sum of the others; App Problems loads only when opened.
            count: tab === "all" || tab === "problems" ? null : tabCounts.get(tab) ?? null,
          }))}
        />
      )}

      {tabs.length === 0 ? null : activeTab === "problems" ? (
        <div data-help="logs-problems">
          <AppProblemsLog />
        </div>
      ) : (
        <>
          {/* Tab Stats - the whole tab, as the Bookings list's own filters don't change them either. */}
          {activeTab === "bookings" && tabStats.length > 0 && !bookingLogQuery.isPending && (
            <div data-help="logs-stats">
              <StatBar stats={tabStats} />
            </div>
          )}

          {activeTab === "bookings" ? (
            <div data-help="logs-booking-feed">
              <BookingActivityFeed hideHeader onFilteredRowsChange={onBookingRows} />
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    data-help="logs-search"
                    placeholder="Search logs..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className={cn(FORM_INPUT_CLS, "pl-9")}
                  />
                </div>
                {activeTab === "all" ? (
                  <Select value={kindFilter} onValueChange={(value) => setKindFilter(value as "all" | ActivityKind)}>
                    <SelectTrigger data-help="logs-kind-filter" className={cn(FORM_SELECT_TRIGGER_CLS, "w-[190px]", kindFilter !== "all" && "border-accent bg-accent/5")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Kinds</SelectItem>
                      {kinds.map((kind) => (
                        <SelectItem key={kind} value={kind}>{ACTIVITY_KIND_LABELS[kind]}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : actionOptions.length > 0 && (
                  <Select value={actionFilter} onValueChange={setActionFilter}>
                    <SelectTrigger data-help="logs-action-filter" className={cn(FORM_SELECT_TRIGGER_CLS, "w-[190px]", actionFilter !== "all" && "border-accent bg-accent/5")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Actions</SelectItem>
                      {actionOptions.map(({ value, label }) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                <Select value={timeScope} onValueChange={(value) => setTimeScope(value as TimeScope)}>
                  <SelectTrigger data-help="logs-time-filter" className={cn(FORM_SELECT_TRIGGER_CLS, "w-[160px]", timeScope !== "all_time" && "border-accent bg-accent/5")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all_time">All Time</SelectItem>
                    <SelectItem value="last_7_days">Last 7 Days</SelectItem>
                    <SelectItem value="last_30_days">Last 30 Days</SelectItem>
                    <SelectItem value="custom_range">Custom Range</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={sortOrder} onValueChange={(value) => setSortOrder(value as SortOrder)}>
                  <SelectTrigger data-help="logs-sort" className={cn(FORM_SELECT_TRIGGER_CLS, "w-[180px]", sortOrder !== "newest" && "border-accent bg-accent/5")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="newest">Newest to Oldest</SelectItem>
                    <SelectItem value="oldest">Oldest to Newest</SelectItem>
                  </SelectContent>
                </Select>
                {timeScope === "custom_range" && (
                  <>
                    <ThemedDatePicker className={cn("w-[160px] rounded-xl border-border", dateFrom && "border-accent bg-accent/5")} value={dateFrom} onChange={setDateFrom} maxDate={dateTo || undefined} placeholder="Any date" />
                    <ThemedDatePicker className={cn("w-[160px] rounded-xl border-border", dateTo && "border-accent bg-accent/5")} value={dateTo} onChange={setDateTo} minDate={dateFrom || undefined} placeholder="Any date" />
                  </>
                )}
              </div>

              {tabStats.length > 0 && !loading && !listFailed && (
                <div data-help="logs-stats">
                  <StatBar stats={tabStats} />
                </div>
              )}

              {/* Logs List - a failed read is the recovery box, never an empty log. */}
              {listFailed ? (
                <AdminLoadFailed title="Couldn't load the logs" queries={listQueries} />
              ) : loading ? (
                <div className="space-y-2">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <div key={i} className="h-16 bg-muted/30 rounded-xl animate-pulse" />
                  ))}
                  <AdminSlowLine />
                </div>
              ) : (
                <div data-help="logs-table" className="bg-muted/30 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[920px]">
                      <thead className="bg-muted/50 sticky top-0 z-10">
                        <tr className="border-b border-accent/20">
                          <th className="text-left p-3 font-black text-xs">Timestamp</th>
                          <th className="text-left p-3 font-black text-xs">Source</th>
                          <th className="text-left p-3 font-black text-xs">User</th>
                          <th className="text-left p-3 font-black text-xs">By</th>
                          <th className="text-left p-3 font-black text-xs">Action</th>
                          <th className="text-left p-3 font-black text-xs">Message</th>
                          {activeTab === "payments" && <th className="text-left p-3 font-black text-xs">Proof</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {pagedLogs.map((log) => (
                          <LogRow
                            key={log.id}
                            log={log}
                            isExpanded={expandedLogId === log.id}
                            onToggle={() => setExpandedLogId((cur) => (cur === log.id ? null : log.id))}
                            showPaymentProof={activeTab === "payments"}
                            hideIpColumn
                          />
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {filteredLogs.length > 0 ? (
                    <div data-help="logs-pagination" className="border-t border-accent/10 px-4 py-3">
                      <DataPaginationControls
                        totalItems={filteredLogs.length}
                        currentPage={safeCurrentPage}
                        totalPages={totalPages}
                        rowsPerPage={rowsPerPage}
                        onRowsPerPageChange={(rows) => {
                          setRowsPerPage(rows);
                          setCurrentPage(1);
                        }}
                        onPageChange={setCurrentPage}
                      />
                    </div>
                  ) : (
                    <div data-help="logs-empty" className="text-center py-12 text-muted-foreground">
                      <ScrollText className="w-16 h-16 mx-auto mb-4 opacity-50" />
                      <p>{tabLogs.length === 0 && EMPTY_TAB_TEXT[activeTab] ? EMPTY_TAB_TEXT[activeTab] : "No logs found"}</p>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
