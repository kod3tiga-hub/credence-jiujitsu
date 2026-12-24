import { StatusChip } from "@/components/shared/StatusChip";
import { STATUS_TONE_CLASS, STATUS_TONE_TEXT } from "@/lib/statusTone";
import { bookingStatusTone } from "@/lib/bookingStatus";
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useIsFetching, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminSearchBar } from "@/components/admin/search/AdminSearchBar";
import AdminBookingDialog from "@/components/admin/bookings/AdminBookingDialog";
import QuickActionsCard from "@/components/admin/dashboard/QuickActionsCard";
import RecentSessionsCard from "@/components/admin/dashboard/RecentSessionsCard";
import AppProblemsCard from "@/components/admin/dashboard/AppProblemsCard";
import DashboardCardGrid from "@/components/admin/dashboard/DashboardCardGrid";
import AddCardDialog from "@/components/admin/dashboard/AddCardDialog";
import BuiltCard from "@/components/admin/dashboard/BuiltCard";
import { DASHBOARD_CARD_CLS, KpiNumber } from "@/components/admin/dashboard/NumberCard";
import { TodayCard, todayCardReadsFor } from "@/components/admin/dashboard/TodayCards";
import { todayBookingsQuery } from "@/components/admin/dashboard/todayCardsData";
import { builtCardOffered, builtCardTitle } from "@/components/admin/dashboard/builtCards";
import { measureFor } from "@/components/admin/measures/measures";
import { useConfirm } from "@/components/shared/ConfirmDialogProvider";
import { RecoveryBox } from "@/components/shared/RecoveryBox";
import { HIDDEN_ANCHORS_ATTR, HIDDEN_LINE_ATTR, HIDDEN_PARTS_ATTR } from "@/components/admin/help/helpTarget";
import { useDashboardLayout } from "@/hooks/useDashboardLayout";
import { useCanSeeAppProblems } from "@/hooks/useAppProblems";
import {
  DASHBOARD_CARD_HELP_PARTS,
  DASHBOARD_CARD_IDS,
  DASHBOARD_KPIS_HELP_PART,
  MAX_BUILT_CARDS,
  dashboardCardLabel,
  isChangedTodayCard,
  isTodayCard,
  type BuiltLayoutEntry,
  type DashboardCardId,
  type DashboardLayoutEntry,
} from "@/lib/dashboardLayout";
import { useAuthContext } from "@/contexts/AuthContext";
import { canAccessAdminPath } from "@/lib/adminAccess";
import BeltAvatar from "@/components/shared/BeltAvatar";
import { supabase } from "@/integrations/supabase/client";
import { fetchNonMemberAccountIds, fetchStaffAccountIds } from "@/lib/staffAccounts";
import { fetchIncompleteRegistrations } from "@/services/registration/incompleteRegistrations";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { RECORD_ROW_CLS, RecordLink, RecordRowLink, useRecordPathResolver } from "@/components/admin/RecordLink";
import type { RecordTarget } from "@/lib/recordLinks";
import {
  todayJakartaYmd, formatIDR, formatDate,
} from "@/lib/format";
import {
  Calendar, CreditCard, ArrowRight,
  CheckCircle, Clock, X, PlusCircle, Ban,
  RotateCcw, RefreshCw, LogIn, Send, LayoutGrid, Plus, LayoutTemplate,
} from "lucide-react";
import { FailureWithCause } from "@/lib/failureMessage";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { ChildChip } from "@/components/shared/ChildChip";
import { bookingPersonName, childBookingMemberIds, fetchChildBookers } from "@/services/bookings/childBookers";

// SVG color constants (CSS vars can't be used inside <svg> attributes)
const ACCENT_SVG = "#8cb097";  // hsl(138 18% 62%) - sage/accent, for SVG strokes
const GREEN_SVG  = "#00e676";  // gym-green - success/attended
const RED_SVG    = "#f87171";  // gym-red - errors/cancel
const MUTED_SVG  = "#9a9aa8";  // muted text inside SVG / icon circles


interface RecentMember {
  id: string;
  name: string;
  avatar: string;
  email: string;
  joinedAt: string;
  beltRank: string | null;
  beltStripes: number | null;
}

interface RecentPayment {
  id: string;
  userId: string;
  memberName: string;
  memberAvatar: string;
  memberEmail: string;
  memberBeltRank: string | null;
  memberBeltStripes: number | null;
  planName: string;
  amount: number;
  date: string;
  status: string;
}

/** A payment row opens the member's Payments tab (a payment without an account stays plain text). */
const paymentTarget = (p: RecentPayment): RecordTarget => ({ type: "member", id: p.userId || null, tab: "payments" });

interface ActivityEvent {
  id: string;
  eventType: string;
  memberName: string;
  /** A child member's booking: the name is the child's, shown with `ChildChip`. */
  isChild: boolean;
  className: string;
  bookingDate: string;
  createdAt: string;
  note: string | null;
  byAdmin: boolean;
  /** The member's page and the session's; null for a booking that is gone. */
  memberTarget: RecordTarget | null;
  sessionTarget: RecordTarget | null;
}

/**
 * What the fixed cards and the payments and partnership banners read. Today's six rebuilt cards read their own data
 * (`todayCardsData.ts`); Today's bookings list shares the number card's.
 */
interface DashboardData {
  pendingPaymentsCount: number;
  /** Partnership inquiries still New; 0 for a moderator without the page (RLS). */
  newPartnershipCount: number;
  recentMembers: RecentMember[];
  recentPayments: RecentPayment[];
  recentActivity: ActivityEvent[];
}

function initials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");
}

function relTime(iso: string): string {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return "Just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 172800) return "Yesterday";
  return formatDate(iso);
}



const EVENT_COLOR: Record<string, string> = {
  checked_in:             GREEN_SVG,
  created:                ACCENT_SVG,
  cancelled:              RED_SVG,
  walk_in:                GREEN_SVG,
  undo:                   MUTED_SVG,
  marked_absent:          RED_SVG,
  resend_confirmation:    MUTED_SVG,
  class_reminder:         MUTED_SVG,
  note_updated:           MUTED_SVG,
};

const EVENT_LABEL: Record<string, string> = {
  checked_in:             "checked in",
  created:                "booking created",
  cancelled:              "booking cancelled",
  walk_in:                "walk-in check-in",
  undo:                   "status reversed",
  marked_absent:          "marked absent",
  resend_confirmation:    "confirmation resent",
  class_reminder:         "class reminder sent",
  note_updated:           "note updated",
};

function MemberAvatar({
  name, avatar, size = "w-8 h-8", textSize = "text-[11px]",
}: { name: string; avatar: string; size?: string; textSize?: string }) {
  if (avatar) {
    return (
      <img
        src={avatar}
        alt={name}
        className={cn(size, "rounded-full object-cover shrink-0 border border-accent/50")}
      />
    );
  }
  return (
    <div
      className={cn(
        size,
        "rounded-full flex items-center justify-center font-bold shrink-0",
        "border border-accent/50 text-accent",
        textSize,
      )}
      style={{ backgroundColor: "hsl(var(--secondary))" }}
    >
      {initials(name)}
    </div>
  );
}

function ActivityIcon({ eventType }: { eventType: string }) {
  const color = EVENT_COLOR[eventType] ?? MUTED_SVG;
  const cls = "w-3.5 h-3.5";
  const style = { color };
  switch (eventType) {
    case "checked_in":             return <CheckCircle className={cls} style={style} />;
    case "created":                return <PlusCircle  className={cls} style={style} />;
    case "cancelled":              return <X           className={cls} style={style} />;
    case "walk_in":                return <LogIn       className={cls} style={style} />;
    case "undo":                   return <RotateCcw   className={cls} style={style} />;
    case "marked_absent":          return <Ban         className={cls} style={style} />;
    case "resend_confirmation":    return <Send        className={cls} style={style} />;
    default:                       return <Clock       className={cls} style={style} />;
  }
}

async function fetchRecentActivity(): Promise<ActivityEvent[]> {
  const { data: events } = await supabase
    .from("booking_events")
    .select("id, booking_id, actor_id, event_type, note, created_at")
    .order("created_at", { ascending: false })
    .limit(10);

  if (!events?.length) return [];

  const bookingIds = [...new Set<string>((events as any[]).map((e: any) => e.booking_id))];

  // Staff actors (admins + moderators) - resolved server-side so a moderator's view labels them too.
  const [bookingsRes, adminSet] = await Promise.all([
    supabase
      .from("bookings")
      .select("id, user_id, member_id, schedule_id, class_id, class_name_snapshot, booking_date")
      .in("id", bookingIds),
    fetchStaffAccountIds(),
  ]);

  const bookingMap: Record<string, { user_id: string; member_id: string | null; schedule_id: string | null; class_id: string | null; class_name: string; booking_date: string }> = {};
  ((bookingsRes.data || []) as any[]).forEach((b) => {
    bookingMap[b.id] = {
      user_id: b.user_id,
      member_id: b.member_id ?? null,
      schedule_id: b.schedule_id ?? null,
      class_id: b.class_id ?? null,
      class_name: b.class_name_snapshot ?? "—",
      booking_date: b.booking_date,
    };
  });
  // A child's booking has no account (member_id only): named from members.
  const children = await fetchChildBookers(childBookingMemberIds(Object.values(bookingMap)));


  const userIds = [
    ...new Set<string>(
      Object.values(bookingMap).map((b) => b.user_id).filter(Boolean)
    ),
  ];
  const { data: users } = await supabase
    .from("users")
    .select("id, full_name")
    .in("id", userIds);

  const nameMap: Record<string, string> = {};
  ((users || []) as any[]).forEach((u) => { nameMap[u.id] = u.full_name ?? "Unknown"; });

  return (events as any[]).map((e) => {
    const found = bookingMap[e.booking_id];
    const booking = found ?? { user_id: "", member_id: null, schedule_id: null, class_id: null, class_name: "—", booking_date: "" };
    const person = bookingPersonName(booking, nameMap, children);
    return {
      id: e.id,
      eventType: e.event_type,
      memberName: person.name,
      isChild: person.isChild,
      className: booking.class_name,
      bookingDate: booking.booking_date,
      createdAt: e.created_at,
      note: e.note ?? null,
      byAdmin: adminSet.has(e.actor_id),
      memberTarget: found ? { type: "member", id: booking.user_id || booking.member_id } : null,
      sessionTarget: found ? { type: "session", date: booking.booking_date, scheduleId: booking.schedule_id, classId: booking.class_id } : null,
    };
  });
}

const CARD_CLS = DASHBOARD_CARD_CLS;

// Today's arrangement
const KPI_CARD_IDS = ["kpi-members", "kpi-today-bookings", "kpi-monthly-bookings", "kpi-active-memberships"] as const;

/**
 * The default layout, used while the cards are in today's order, so a dashboard nobody reordered
 * keeps it - a hidden card is simply left out. Once a card is moved, the page uses `DashboardCardGrid`.
 */
function TodayArrangement({ cards, shown }: { cards: Record<DashboardCardId, ReactNode>; shown: readonly DashboardCardId[] }) {
  const has = (id: DashboardCardId) => shown.includes(id);
  const kpis = KPI_CARD_IDS.filter(has);
  const pair = (["todays-bookings", "recent-sessions"] as const).filter(has);
  const left = pair.length > 0 || has("recent-payments") || has("memberships-revenue");
  const right = has("new-members") || has("app-problems") || has("activity");
  return (
    <>
      {has("quick-actions") && cards["quick-actions"]}

      {kpis.length > 0 && (
        <div data-help="dashboard-kpis" className="grid grid-cols-2 min-[1100px]:grid-cols-4 gap-4">
          {kpis.map((id) => <Fragment key={id}>{cards[id]}</Fragment>)}
        </div>
      )}

      {/* Booking Trend - full width */}
      {has("booking-trend") && cards["booking-trend"]}

      {/*  Main layout: Left (1.7fr) + Right (1fr)  both columns stretch to the
          taller one; the last card on each side (Memberships & Revenue, Activity)
          is `flex-1` and takes up the difference */}
      {(left || right) && (
        <div className={cn("grid grid-cols-1", left && right && "min-[1100px]:grid-cols-[1.7fr_1fr]", "gap-4")}>
          {left && (
            <div className="flex flex-col gap-4">
              {/* Today's Bookings + Recent Sessions */}
              {pair.length > 0 && (
                <div className={cn("grid grid-cols-1 gap-4", pair.length === 2 && "sm:grid-cols-2")}>
                  {pair.map((id) => <Fragment key={id}>{cards[id]}</Fragment>)}
                </div>
              )}
              {has("recent-payments") && cards["recent-payments"]}
              {has("memberships-revenue") && cards["memberships-revenue"]}
            </div>
          )}
          {right && (
            <div className="flex flex-col gap-4">
              {has("new-members") && cards["new-members"]}
              {has("app-problems") && cards["app-problems"]}
              {has("activity") && cards.activity}
            </div>
          )}
        </div>
      )}
    </>
  );
}

/** What a Help walkthrough says over a card the viewer hid. */
const HIDDEN_CARD_LINE = "This card is hidden on your dashboard — open **Edit dashboard** to show it.";

/** What Help says over a part of one of today's six once it was changed in the Add card menu. */
const CHANGED_CARD_LINE =
  "You changed this card on your dashboard — in **Edit dashboard**, its **Back to the standard card** button brings it back.";

/** The fixed cards among layout entries (the ones the page keeps mounted while hidden). */
const fixedIds = (entries: readonly DashboardLayoutEntry[]): DashboardCardId[] =>
  entries.flatMap((entry) => (entry.kind === "fixed" ? [entry.id] : []));

/**
 * Today's cards among layout entries - the fixed ones and the six rebuilt ones still drawn as today's:
 * the cards with Help anchors and a place in today's arrangement (a built card has neither).
 */
const todayIds = (entries: readonly DashboardLayoutEntry[]): DashboardCardId[] =>
  entries.flatMap((entry) => (isTodayCard(entry) ? [entry.id] : []));

/** Today's six rebuilt cards that were changed, so they no longer draw today's parts. */
const changedIds = (entries: readonly DashboardLayoutEntry[]): DashboardCardId[] =>
  entries.flatMap((entry) => (isChangedTodayCard(entry) ? [entry.id] : []));

/** The Help anchors of the hidden cards; the four numbers' shared anchor once all four are hidden. */
function hiddenHelpParts(hidden: readonly DashboardCardId[]): string[] {
  const parts = hidden.flatMap((id) => DASHBOARD_CARD_HELP_PARTS[id]);
  return KPI_CARD_IDS.every((id) => hidden.includes(id)) ? [DASHBOARD_KPIS_HELP_PART, ...parts] : parts;
}

// Loading skeleton
function DashboardSkeleton() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="flex items-start justify-between -mt-[10px]">
        <div className="space-y-2">
          <div className="h-4 w-44 rounded bg-muted/40" />
          <div className="h-3 w-56 rounded bg-muted/25" />
        </div>
        <div className="flex gap-2 mt-[2px]">
          <div className="h-9 w-9 rounded-xl bg-muted/30" />
          <div className="h-9 w-32 rounded-xl bg-muted/30" />
        </div>
      </div>

      <div className="grid grid-cols-2 min-[1100px]:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className={cn(CARD_CLS, "flex flex-col p-5")}>
            <div className="flex items-center justify-between mb-4">
              <div className="h-4 w-28 rounded bg-muted/40" />
              <div className="h-8 w-8 rounded-lg bg-muted/30" />
            </div>
            <div className="h-12 w-24 rounded bg-muted/40 mb-2" />
            <div className="h-3 w-32 rounded bg-muted/25 mb-3" />
            <div className="h-6 w-28 rounded-full bg-muted/30" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 min-[1100px]:grid-cols-[1.7fr_1fr] gap-4 items-start">
        <div className="flex flex-col gap-4">
          <div className={cn(CARD_CLS, "h-72")} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className={cn(CARD_CLS, "h-64")} />
            <div className={cn(CARD_CLS, "h-64")} />
          </div>
          <div className={cn(CARD_CLS, "h-56")} />
        </div>
        <div className="flex flex-col gap-4">
          <div className={cn(CARD_CLS, "h-64")} />
          <div className={cn(CARD_CLS, "h-72")} />
        </div>
      </div>
    </div>
  );
}

export default function AdminDashboard() {
  const navigate = useNavigate();
  const pathOf = useRecordPathResolver();
  const queryClient = useQueryClient();
  // The sessions card opens the Per Session Report; a moderator without Reports does not get it.
  const { user, isAdmin, isModerator, managedAdminPermissions } = useAuthContext();
  const canSeeSessions = canAccessAdminPath("/admin/reports/classes/sessions", { isModerator, permissions: managedAdminPermissions });
  // App problems this week: admins only, never a moderator.
  const canSeeProblems = useCanSeeAppProblems();
  // Edit dashboard: this account's card order and hidden cards.
  const offeredCards = useMemo(
    () =>
      new Set<DashboardCardId>(
        DASHBOARD_CARD_IDS.filter(
          (id) => (id !== "recent-sessions" || canSeeSessions) && (id !== "app-problems" || canSeeProblems),
        ),
      ),
    [canSeeSessions, canSeeProblems],
  );
  // Built cards: shown only while every measure on them comes from a page this person may open.
  const viewer = useMemo(() => ({ isModerator, permissions: managedAdminPermissions }), [isModerator, managedAdminPermissions]);
  // A built card on one person checks they still exist against Members' directory.
  const mayReadMembers = canAccessAdminPath("/admin/members", viewer);
  const layout = useDashboardLayout(user?.id, offeredCards, (entry) => builtCardOffered(entry, viewer));
  // Add card: closed (null), adding a card ("new"), or changing a saved one.
  const [cardMenu, setCardMenu] = useState<"new" | BuiltLayoutEntry | null>(null);
  const confirm = useConfirm();
  const [dismissed, setDismissed] = useState(false);
  const [partnershipDismissed, setPartnershipDismissed] = useState(false);
  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [clockTime, setClockTime] = useState(() =>
    new Date().toLocaleTimeString("en-GB", {
      hour: "2-digit", minute: "2-digit", second: "2-digit",
      timeZone: "Asia/Jakarta", hour12: false,
    })
  );


  const loadDashboard = async (): Promise<DashboardData> => {
    try {
      const [pendingRes, partnershipRes, recentUsersRes, recentPayRes, recentActivity, nonMemberIds, incomplete] = await Promise.all([
        supabase.from("payment_history").select("*", { count: "exact", head: true })
          .eq("status", "pending"),
        supabase.from("partnership_inquiries").select("id", { count: "exact", head: true })
          .eq("status", "new"),
        supabase.from("users").select("id, full_name, email, created_at, joined_at, belt_rank, belt_stripes")
          .order("joined_at", { ascending: false, nullsFirst: false }).limit(20),
        supabase.from("payment_history")
          .select("id, user_id, amount, paid_at, created_at, membership_id, user:users!payment_history_user_id_fkey(full_name, email, belt_rank, belt_stripes)")
          .eq("status", "completed").order("created_at", { ascending: false }).limit(5),
        fetchRecentActivity(),
        fetchNonMemberAccountIds(),
        fetchIncompleteRegistrations(),
      ]);

      // Not members: staff (admins + moderators), coach accounts and unfinished sign-ups.
      const recentMembers: RecentMember[] = (recentUsersRes.data || [])
        .filter((u: any) => !nonMemberIds.has(u.id) && !incomplete.has(u.id))
        .slice(0, 5)
        .map((u: any) => ({
          id: u.id, name: u.full_name || "—", avatar: "",
          email: u.email || "—", joinedAt: u.joined_at ?? u.created_at,
          beltRank: u.belt_rank ?? null, beltStripes: u.belt_stripes ?? null,
        }));

      const basePayments = (recentPayRes.data || []) as any[];
      const membershipIds = basePayments.filter((p) => p.membership_id).map((p) => p.membership_id);
      const planMap: Record<string, string> = {};
      if (membershipIds.length > 0) {
        const { data: memberships } = await supabase
          .from("user_memberships")
          .select("id, plan:membership_plans(name)")
          .in("id", membershipIds);
        ((memberships || []) as any[]).forEach((m) => { planMap[m.id] = m.plan?.name || "No package"; });
      }
      const recentPayments: RecentPayment[] = basePayments.map((p) => ({
        id:                 p.id,
        userId:             p.user_id ?? "",
        memberName:         (p.user as any)?.full_name || "Unknown",
        memberAvatar:       "",
        memberEmail:        (p.user as any)?.email || "—",
        memberBeltRank:     (p.user as any)?.belt_rank ?? null,
        memberBeltStripes:  (p.user as any)?.belt_stripes ?? null,
        planName:           p.membership_id ? (planMap[p.membership_id] ?? "No package") : "No package",
        amount:             p.amount ?? 0,
        date:               p.paid_at || p.created_at,
        status:             p.status ?? "completed",
      }));

      return {
        pendingPaymentsCount:   pendingRes.count ?? 0,
        newPartnershipCount:    partnershipRes.count ?? 0,
        recentMembers,
        recentPayments,
        recentActivity,
      };
    } catch (err) {
      // The raw text stays off screen: it reaches the developer through Copy details.
      throw new FailureWithCause("Couldn't load the dashboard. Try again in a moment.", err);
    }
  };

  const dashboardQuery = useQuery({
    queryKey: ["admin", "dashboard"],
    queryFn: loadDashboard,
    staleTime: 60_000,
  });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data, isPending: isLoading } = dashboardQuery;
  // Today's bookings list shares its read with the Today's Bookings number.
  const todayBookingsRead = useQuery(todayBookingsQuery);
  // Today's six rebuilt cards read their own data; their reads start here, beside the page's,
  // so the first paint is the whole dashboard at once. A card changed or hidden reads nothing.
  const todayCardReads = useQueries({ queries: todayCardReadsFor(layout.cards) });
  const painted = useRef(false);
  // Every dashboard read sits under `["admin", "dashboard"]`: Refresh and a new booking reload them all.
  const isFetching = useIsFetching({ queryKey: ["admin", "dashboard"] }) > 0;
  const reloadDashboard = () => queryClient.invalidateQueries({ queryKey: ["admin", "dashboard"] });

  useEffect(() => {
    let id: ReturnType<typeof setInterval> | undefined;
    const tick = () =>
      setClockTime(
        new Date().toLocaleTimeString("en-GB", {
          hour: "2-digit", minute: "2-digit", second: "2-digit",
          timeZone: "Asia/Jakarta", hour12: false,
        })
      );
    const start = () => {
      if (id) return;
      tick();
      id = setInterval(tick, 1000);
    };
    const stop = () => {
      if (id) { clearInterval(id); id = undefined; }
    };
    const handleVisibility = () => {
      if (document.hidden) stop();
      else start();
    };
    if (!document.hidden) start();
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  // A failed read is the recovery box - never zeros.
  if (loadFailed(dashboardQuery)) {
    return (
      <div data-help="dashboard-retry" className="mx-auto max-w-xl pt-10">
        <AdminLoadFailed title="Couldn't load the dashboard" queries={[dashboardQuery]} />
      </div>
    );
  }

  // Only the first paint waits for today's cards: a card shown later (Edit dashboard, a hidden one shown
  // again) loads in its own place rather than turning the page back into the skeleton.
  const waitForCards = !painted.current && (todayBookingsRead.isPending || todayCardReads.some((read) => read.isPending));
  if (isLoading || layout.loading || !data || waitForCards) {
    return (
      <div className="space-y-3">
        <DashboardSkeleton />
        <AdminSlowLine />
      </div>
    );
  }

  painted.current = true;
  const d = data;
  const today = todayJakartaYmd();
  const todayBookings = todayBookingsRead.data ?? [];

  // The dashboard cards - each built once, then placed in
  // today's arrangement or in the saved order (`DashboardCardGrid`). Today's six rebuilt cards
  // are drawn as today's by `TodayCard` until changed, then as the built card they became.
  // A built card's name in the edit controls ("Hide Revenue · Merch"); one whose measure is gone is "this card".
  const layoutCardLabel = (entry: DashboardLayoutEntry) => {
    if (isTodayCard(entry)) return dashboardCardLabel(entry.id);
    const measure = measureFor(entry.measures[0] ?? "");
    return measure ? builtCardTitle(measure, entry.filter) : "this card";
  };
  const cardNode: Record<DashboardCardId, ReactNode> = {
    "quick-actions": <QuickActionsCard cardClassName={CARD_CLS} pendingPaymentsCount={d.pendingPaymentsCount} />,
    "kpi-members": <TodayCard id="kpi-members" />,
    "kpi-today-bookings": <TodayCard id="kpi-today-bookings" />,
    "kpi-monthly-bookings": <TodayCard id="kpi-monthly-bookings" />,
    "kpi-active-memberships": <TodayCard id="kpi-active-memberships" />,
    "booking-trend": <TodayCard id="booking-trend" />,
    "todays-bookings": (
      <div data-help="dashboard-today" className={cn(CARD_CLS, "p-4")}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm sm:text-base font-black tracking-wide text-accent">TODAY'S BOOKINGS</h2>
          <Tooltip delayDuration={300}>
            <TooltipTrigger asChild>
              <Button size="sm" variant="ghost" data-help="dashboard-all-bookings" className="text-xs text-muted-foreground hover:text-accent hover:bg-transparent transition-colors"
                onClick={() => navigate("/admin/bookings")}>
                All bookings <ArrowRight className="w-3.5 h-3.5 ml-1" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Go to all bookings</TooltipContent>
          </Tooltip>
        </div>
        {loadFailed(todayBookingsRead) ? (
          <AdminLoadFailed title="Couldn't load today's bookings" queries={[todayBookingsRead]} />
        ) : todayBookings.length === 0 ? (
          <div className="text-center py-10">
            <Calendar className="w-10 h-10 mx-auto mb-2 opacity-20 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">No bookings for today</p>
          </div>
        ) : (
          <div data-help="dashboard-today-list" className="space-y-1">
            {todayBookings.slice(0, 6).map((b) => {
              // The row opens the session; the name opens the person's page.
              const session: RecordTarget = { type: "session", date: today, scheduleId: b.scheduleId || null, classId: b.classId };
              return (
              <Tooltip key={b.id} delayDuration={300}>
                <TooltipTrigger asChild>
                  <div
                    data-help="dashboard-today-row"
                    data-help-private
                    className={cn("flex items-center gap-3 px-2.5 rounded-lg hover:bg-muted/20 transition-colors min-h-[44px]", pathOf(session) && RECORD_ROW_CLS)}>
                    <BeltAvatar name={b.memberName} imageUrl={b.memberAvatar} beltRank={b.memberBeltRank ?? undefined} stripes={b.memberBeltStripes ?? 0} size="xs" />
                    <div className="flex-1 min-w-0">
                      <p className="flex items-center gap-1.5 text-sm font-semibold min-w-0">
                        <RecordLink to={{ type: "member", id: b.personId }} className="truncate">{b.memberName}</RecordLink>
                        {b.isChild && <ChildChip />}
                      </p>
                      <p className="text-[11px] truncate text-muted-foreground">
                        <RecordRowLink to={session}>{b.isChild && b.guardianName ? `${b.className} · Guardian: ${b.guardianName}` : b.className}</RecordRowLink>
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[11px] font-mono mb-0.5 text-muted-foreground">
                        {b.timeSlot}
                      </p>
                      <StatusChip tone={bookingStatusTone(b.status)} className="px-1.5 text-[10px] uppercase">
                        {b.status}
                      </StatusChip>
                    </div>
                  </div>
                </TooltipTrigger>
                <TooltipContent side="bottom">Open this class to check in or manage members</TooltipContent>
              </Tooltip>
              );
            })}
            {todayBookings.length > 6 && (
              <p className="text-center text-xs pt-1 text-muted-foreground">
                +{todayBookings.length - 6} more
              </p>
            )}
          </div>
        )}
      </div>
    ),
    "recent-sessions": <RecentSessionsCard cardClassName={CARD_CLS} />,
    "recent-payments": (
      <div data-help="dashboard-payments" className={cn(CARD_CLS, "overflow-hidden")}>
        <div className="flex items-center justify-between px-4 py-3 border-b border-accent/20">
          <h2 className="text-sm sm:text-base font-black tracking-wide text-accent">
            RECENT COMPLETED PAYMENTS
          </h2>
          <Tooltip delayDuration={300}>
            <TooltipTrigger asChild>
              <Button size="sm" variant="ghost" data-help="dashboard-all-payments" className="text-xs text-muted-foreground hover:text-accent hover:bg-transparent transition-colors"
                onClick={() => navigate("/admin/memberships/payments")}>
                All payments <ArrowRight className="w-3.5 h-3.5 ml-1" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Go to all payments</TooltipContent>
          </Tooltip>
        </div>
        {d.recentPayments.length === 0 ? (
          <div className="text-center py-10">
            <CreditCard className="w-10 h-10 mx-auto mb-2 opacity-20 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">No recent payments</p>
          </div>
        ) : (
          <>
          {/* Mobile: below `sm` each payment is a card row - four fixed columns collide on a phone
              (the date runs under the amount). */}
          <div className="divide-y divide-accent/10 sm:hidden">
            {d.recentPayments.map((p) => (
              <div
                key={p.id}
                data-help="dashboard-payment-row"
                data-help-private
                className={cn("w-full flex items-center gap-2.5 px-4 py-3 text-left hover:bg-muted/20 transition-colors", pathOf(paymentTarget(p)) && RECORD_ROW_CLS)}
              >
                <BeltAvatar name={p.memberName} imageUrl={p.memberAvatar} beltRank={p.memberBeltRank ?? undefined} stripes={p.memberBeltStripes ?? 0} size="xs" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-xs truncate"><RecordRowLink to={paymentTarget(p)}>{p.memberName}</RecordRowLink></p>
                  <p className="text-[10px] text-muted-foreground truncate">
                    {p.planName} · {formatDate(p.date)}
                  </p>
                </div>
                <span className="text-xs font-bold text-accent whitespace-nowrap shrink-0">{formatIDR(p.amount)}</span>
              </div>
            ))}
          </div>
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-sm table-fixed">
              <colgroup>
                <col style={{ width: "36%" }} />
                <col style={{ width: "24%" }} />
                <col style={{ width: "20%" }} />
                <col style={{ width: "20%" }} />
              </colgroup>
              <thead>
                <tr className="border-b border-accent/20 bg-muted/50">
                  {(["Member", "Plan", "Date", "Amount"] as const).map((h) => (
                    <th
                      key={h}
                      className={cn(
                        "py-3 text-xs font-black",
                        h === "Amount" ? "text-right pr-4" : "text-left pl-4"
                      )}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.recentPayments.map((p) => (
                  <Tooltip key={p.id} delayDuration={300}>
                    <TooltipTrigger asChild>
                      <tr
                        data-help="dashboard-payment-row"
                        data-help-private
                        className={cn("hover:bg-muted/20 transition-colors border-b border-accent/10", pathOf(paymentTarget(p)) && RECORD_ROW_CLS)}
                      >
                        <td className="pl-4 pr-2 py-3">
                          <div className="flex items-center gap-2.5">
                            <BeltAvatar name={p.memberName} imageUrl={p.memberAvatar} beltRank={p.memberBeltRank ?? undefined} stripes={p.memberBeltStripes ?? 0} size="xs" />
                            <div className="min-w-0">
                              <p className="font-semibold text-xs truncate"><RecordRowLink to={paymentTarget(p)}>{p.memberName}</RecordRowLink></p>
                              <p className="text-[10px] truncate text-muted-foreground">{p.memberEmail}</p>
                            </div>
                          </div>
                        </td>
                        <td className="pl-4 pr-2 py-3">
                          <span className="text-xs px-2 py-1 rounded bg-accent/10 text-accent">{p.planName}</span>
                        </td>
                        <td className="pl-4 pr-2 py-3 text-xs whitespace-nowrap text-muted-foreground">
                          {formatDate(p.date)}
                        </td>
                        <td className="pr-4 py-3 text-right">
                          <span className="text-xs font-bold text-accent">{formatIDR(p.amount)}</span>
                        </td>
                      </tr>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">Open this member's payment history</TooltipContent>
                  </Tooltip>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>
    ),
    // `flex-1` inside lets it grow so both columns end on the same line (today's arrangement)
    "memberships-revenue": <TodayCard id="memberships-revenue" />,
    "new-members": (
      <div data-help="dashboard-new-members" className={cn(CARD_CLS, "p-4")}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm sm:text-base font-black tracking-wide text-accent">NEW MEMBERS</h2>
          <Tooltip delayDuration={300}>
            <TooltipTrigger asChild>
              <Button size="sm" variant="ghost" data-help="dashboard-all-members" className="text-xs text-muted-foreground hover:text-accent hover:bg-transparent transition-colors"
                onClick={() => navigate("/admin/members")}>
                All members <ArrowRight className="w-3.5 h-3.5 ml-1" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Go to all members</TooltipContent>
          </Tooltip>
        </div>
        {d.recentMembers.length === 0 ? (
          <p className="text-sm text-center py-6 text-muted-foreground">No members yet</p>
        ) : (
          <div data-help="dashboard-new-member-list">
            {d.recentMembers.map((m) => (
              <Tooltip key={m.id} delayDuration={300}>
                <TooltipTrigger asChild>
                  <div
                    data-help="dashboard-new-member-row"
                    data-help-private
                    className={cn("flex items-center gap-3 px-1 rounded-lg hover:bg-muted/20 transition-colors min-h-[48px]", pathOf({ type: "member", id: m.id }) && RECORD_ROW_CLS)}
                  >
                    <BeltAvatar name={m.name} imageUrl={m.avatar} beltRank={m.beltRank ?? undefined} stripes={m.beltStripes ?? 0} size="xs" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold truncate"><RecordRowLink to={{ type: "member", id: m.id, tab: "registrations" }}>{m.name}</RecordRowLink></p>
                      <p className="text-[11px] truncate text-muted-foreground">{m.email}</p>
                    </div>
                    <p className="text-[11px] whitespace-nowrap shrink-0 text-muted-foreground">
                      {relTime(m.joinedAt)}
                    </p>
                  </div>
                </TooltipTrigger>
                <TooltipContent side="bottom">Open this member's profile</TooltipContent>
              </Tooltip>
            ))}
          </div>
        )}
      </div>
    ),
    activity: (
      <div data-help="dashboard-activity" className={cn(CARD_CLS, "p-4 flex-1")}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm sm:text-base font-black tracking-wide text-accent">ACTIVITY LOG</h2>
          <Tooltip delayDuration={300}>
            <TooltipTrigger asChild>
              <Button size="sm" variant="ghost" data-help="dashboard-all-activity" className="text-xs text-muted-foreground hover:text-accent hover:bg-transparent transition-colors"
                onClick={() => navigate("/admin/settings/logs?tab=bookings")}>
                All activity <ArrowRight className="w-3.5 h-3.5 ml-1" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">See full activity log</TooltipContent>
          </Tooltip>
        </div>
        {d.recentActivity.length === 0 ? (
          <div className="text-center py-10">
            <Clock className="w-10 h-10 mx-auto mb-2 opacity-20 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">No recent activity</p>
          </div>
        ) : (
          <div className="space-y-0.5">
            {d.recentActivity.map((evt) => {
              const color = EVENT_COLOR[evt.eventType] ?? MUTED_SVG;
              const label = EVENT_LABEL[evt.eventType] ?? evt.eventType;
              return (
                <div key={evt.id}
                  data-help="dashboard-activity-row"
                  data-help-private
                  className="flex items-start gap-3 p-2.5 rounded-lg hover:bg-muted/20 transition-colors">
                  <div
                    className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5"
                    style={{ backgroundColor: `${color}1a`, border: `1px solid ${color}40` }}
                  >
                    <ActivityIcon eventType={evt.eventType} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm leading-snug">
                      <RecordLink to={evt.memberTarget} className="font-bold">{evt.memberName}</RecordLink>{" "}
                      {evt.isChild && <><ChildChip className="align-middle" />{" "}</>}
                      <span className="text-muted-foreground">{label}</span>
                    </p>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <p className="text-[11px] truncate text-muted-foreground">
                        <RecordLink to={evt.sessionTarget}>{evt.className}{evt.bookingDate ? ` · ${evt.bookingDate}` : ""}</RecordLink>
                      </p>
                      <span className={cn(
                        "shrink-0 text-[9px] font-semibold px-1.5 py-0.5 rounded-full uppercase tracking-wider",
                        // Who made the booking - a source, not a status, so grey either way.
                        evt.byAdmin
                          ? "bg-muted text-foreground"
                          : "bg-muted text-muted-foreground"
                      )}>
                        {evt.byAdmin ? "Admin" : "Member"}
                      </span>
                    </div>
                  </div>
                  <p className="text-[11px] whitespace-nowrap shrink-0 text-muted-foreground">
                    {relTime(evt.createdAt)}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    ),
    "app-problems": <AppProblemsCard />,
  };

  return (
    <div className="space-y-4">
      <AdminBookingDialog
        open={bookingModalOpen}
        onOpenChange={setBookingModalOpen}
        onBooked={() => void reloadDashboard()}
      />

      {/* Add card / Change this card: changes the edit, saved with it. */}
      <AddCardDialog
        open={cardMenu !== null}
        onOpenChange={(open) => !open && setCardMenu(null)}
        viewer={viewer}
        editing={cardMenu === "new" ? null : cardMenu}
        atLimit={layout.builtCount >= MAX_BUILT_CARDS}
        onSave={(spec) => {
          if (cardMenu && cardMenu !== "new") layout.changeBuilt(cardMenu.id, spec);
          else layout.addBuilt(spec);
          setCardMenu(null);
        }}
      />

      <AdminPageHeader
        title="DASHBOARD"
        time={clockTime}
        actions={
          layout.editing ? (
            <>
              <button
                type="button"
                data-help="dashboard-add-card"
                disabled={layout.busy}
                onClick={() => setCardMenu("new")}
                className="rounded-xl bg-card border border-border px-3 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
              >
                <Plus className="w-4 h-4" />Add card
              </button>
              <button
                type="button"
                data-help="dashboard-layout-reset"
                disabled={layout.busy}
                onClick={async () => {
                  const ok = await confirm({
                    title: "RESET DASHBOARD",
                    description: "Your card order and hidden cards go back to the default layout. This is saved straight away.",
                    confirmLabel: "Reset",
                  });
                  if (ok) await layout.reset();
                }}
                className="rounded-xl bg-card border border-border px-3 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
              >
                <RotateCcw className="w-4 h-4" />Reset to default
              </button>
              {/* The admin only: the edit becomes the default every staff account starts from. */}
              {isAdmin && (
                <button
                  type="button"
                  data-help="dashboard-layout-make-default"
                  disabled={layout.busy}
                  onClick={async () => {
                    const ok = await confirm({
                      title: "MAKE THIS THE DEFAULT",
                      description:
                        "This layout becomes the default dashboard: what staff without a layout of their own see, what Reset to default brings back, and what a new staff account starts with. It is also saved as your own dashboard. Moderators see only the cards for pages they can open.",
                      confirmLabel: "Make default",
                    });
                    if (ok) await layout.makeDefault();
                  }}
                  className="rounded-xl bg-card border border-border px-3 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
                >
                  <LayoutTemplate className="w-4 h-4" />Make my layout the default
                </button>
              )}
              <button
                type="button"
                data-help="dashboard-layout-cancel"
                disabled={layout.busy}
                onClick={layout.cancelEditing}
                className="rounded-xl bg-card border border-border px-3 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none"
              >
                Cancel
              </button>
              <button
                type="button"
                data-help="dashboard-layout-save"
                disabled={layout.busy}
                onClick={() => void layout.save()}
                className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors disabled:opacity-50 disabled:pointer-events-none"
              >
                {layout.busy ? "Saving…" : "Save"}
              </button>
            </>
          ) : (
          <>
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  data-help="dashboard-refresh"
                  onClick={() => {
                    void reloadDashboard();
                    queryClient.invalidateQueries({ queryKey: ["admin", "class-sessions"] });
                  }}
                  disabled={isFetching}
                  className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none"
                  aria-label="Refresh"
                >
                  <RefreshCw className={cn("w-4 h-4 text-foreground", isFetching && "animate-spin")} />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Refresh dashboard</TooltipContent>
            </Tooltip>
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                {/* The span keeps the tooltip while the button waits for the saved layout. */}
                <span className="inline-flex">
                  <button
                    type="button"
                    data-help="dashboard-edit"
                    onClick={layout.startEditing}
                    disabled={!layout.canEdit}
                    className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none"
                    aria-label="Edit dashboard"
                  >
                    <LayoutGrid className="w-4 h-4 text-foreground" />
                  </button>
                </span>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                {layout.canEdit || layout.loading ? "Edit dashboard: hide or move cards" : "Couldn't load your layout. Refresh the page to edit it."}
              </TooltipContent>
            </Tooltip>
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  data-help="dashboard-new-booking"
                  onClick={() => setBookingModalOpen(true)}
                  className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2"
                >
                  <span className="text-xl leading-none">+</span>New Booking
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Create a manual booking</TooltipContent>
            </Tooltip>
          </>
          )
        }
      />

      {/*  Search: every admin page plus members, coaches, classes, plans  */}
      <AdminSearchBar />

      {/*  Pending payment verification  */}
      {!dismissed && d.pendingPaymentsCount > 0 && (
        <div
          data-help="dashboard-pending"
          className={cn(
            CARD_CLS,
            "flex flex-col gap-4 border border-gym-amber/30 p-5 sm:flex-row sm:items-center",
          )}
        >
          <div className="flex min-w-0 flex-1 items-center gap-5">
            <p className={cn("text-[64px] font-display font-black leading-none tabular-nums tracking-[-0.015em]", STATUS_TONE_TEXT.warning)}>
              <KpiNumber value={d.pendingPaymentsCount} />
            </p>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-base font-display font-black uppercase tracking-[0.12em] text-accent">
                  Pending Verification
                </p>
                <StatusChip tone="warning" className="py-1">
                  Action needed
                </StatusChip>
              </div>
              <p className="mt-1.5 text-xs text-foreground">
                {d.pendingPaymentsCount === 1 ? "A payment proof is" : "Payment proofs are"} waiting for review.
                Verifying a payment activates the member's membership.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              data-help="dashboard-review-payments"
              onClick={() => navigate("/admin/memberships/payments")}
              className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90"
            >
              Review payments <ArrowRight className="h-4 w-4" />
            </button>
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  data-help="dashboard-hide-pending"
                  onClick={() => setDismissed(true)}
                  className="rounded-xl border border-border bg-card p-2 transition-colors hover:border-accent/50"
                  aria-label="Hide until next visit"
                >
                  <X className="h-4 w-4 text-foreground" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Hide until next visit</TooltipContent>
            </Tooltip>
          </div>
        </div>
      )}

      {/*  New partnership inquiries (the /work-with-us form)  */}
      {!partnershipDismissed && d.newPartnershipCount > 0 && (
        <div
          data-help="dashboard-partnership"
          className={cn(
            CARD_CLS,
            "flex flex-col gap-4 border border-gym-amber/30 p-5 sm:flex-row sm:items-center",
          )}
        >
          <div className="flex min-w-0 flex-1 items-center gap-5">
            <p className={cn("text-[64px] font-display font-black leading-none tabular-nums tracking-[-0.015em]", STATUS_TONE_TEXT.warning)}>
              <KpiNumber value={d.newPartnershipCount} />
            </p>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-base font-display font-black uppercase tracking-[0.12em] text-accent">
                  Partnership Inquiries
                </p>
                <StatusChip tone="warning" className="py-1">
                  Reply needed
                </StatusChip>
              </div>
              <p className="mt-1.5 text-xs text-foreground">
                {d.newPartnershipCount === 1 ? "A sponsor or partner is" : "Sponsors or partners are"} waiting for a reply.
                Answer on WhatsApp, then mark the inquiry Contacted.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              data-help="dashboard-review-partnership"
              onClick={() => navigate("/admin/content/partnership")}
              className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90"
            >
              Review inquiries <ArrowRight className="h-4 w-4" />
            </button>
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => setPartnershipDismissed(true)}
                  className="rounded-xl border border-border bg-card p-2 transition-colors hover:border-accent/50"
                  aria-label="Hide until next visit"
                >
                  <X className="h-4 w-4 text-foreground" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Hide until next visit</TooltipContent>
            </Tooltip>
          </div>
        </div>
      )}

      {layout.loadFailed && (
        <RecoveryBox
          surface="admin"
          title="Couldn't load your dashboard layout"
          safety="Your saved layout is safe. The standard cards are shown until it loads."
          error={layout.loadError}
          onRetry={layout.retryLoad}
        />
      )}

      {layout.editing && (
        <div data-help="dashboard-layout-note" className={cn(CARD_CLS, "border border-accent/30 px-4 py-3 text-sm text-foreground")}>
          <p>
            <strong className="text-accent">Editing your dashboard.</strong>{" "}
            Use the arrows (or drag the handle on a computer) to move a card, and the eye to hide or show it.
            <strong>Add card</strong> makes a card of your own; its pencil changes it and the bin removes it.
            Click <strong>Save</strong> to keep it. Only your account sees this layout; the search bar and the
            payments and partnership banners always stay at the top.
          </p>
        </div>
      )}

      {layout.arrangement === "today" ? (
        <TodayArrangement cards={cardNode} shown={todayIds(layout.cards)} />
      ) : (
        <DashboardCardGrid
          cards={layout.cards}
          editing={layout.editing}
          renderCard={(_, entry) =>
            isTodayCard(entry) ? cardNode[entry.id] : <BuiltCard spec={entry} mayReadMembers={mayReadMembers} />
          }
          onToggle={layout.toggle}
          onMove={layout.move}
          onReorder={layout.reorder}
          labelOf={layoutCardLabel}
          onEditBuilt={(entry) => setCardMenu(entry)}
          onRemoveBuilt={(entry) => layout.removeBuilt(entry.id)}
          onRestoreToday={(entry) => layout.restoreToday(entry.id)}
          // The pencil opens the menu on a card's measures: only where this person may open their pages.
          canEditBuilt={(entry) => builtCardOffered(entry, viewer)}
        />
      )}

      {/* Hidden cards stay mounted out of sight, listing every Help anchor they can draw, so a
          walkthrough step over one says the card is hidden. A
          hidden Recent sessions card still loads its sessions, as it does for everyone today. Today's
          six rebuilt cards are only listed, never mounted: a hidden one reads nothing. */}
      {todayIds(layout.hiddenCards).length > 0 && (
        <div
          hidden
          {...{
            [HIDDEN_PARTS_ATTR]: "",
            [HIDDEN_ANCHORS_ATTR]: hiddenHelpParts(todayIds(layout.hiddenCards)).join(" "),
            [HIDDEN_LINE_ATTR]: HIDDEN_CARD_LINE,
          }}
        >
          {fixedIds(layout.hiddenCards).map((id) => <Fragment key={id}>{cardNode[id]}</Fragment>)}
        </div>
      )}
      {/* One of today's six changed with the Add card menu no longer draws today's parts: Help says so. */}
      {changedIds([...layout.cards, ...layout.hiddenCards]).length > 0 && (
        <div
          hidden
          {...{
            [HIDDEN_PARTS_ATTR]: "",
            [HIDDEN_ANCHORS_ATTR]: hiddenHelpParts(changedIds([...layout.cards, ...layout.hiddenCards])).join(" "),
            [HIDDEN_LINE_ATTR]: CHANGED_CARD_LINE,
          }}
        />
      )}
    </div>
  );
}
