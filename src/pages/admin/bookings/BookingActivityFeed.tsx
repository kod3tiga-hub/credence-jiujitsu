import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import DataPaginationControls from "@/components/shared/DataPaginationControls";
import {
  ArrowUp,
  Ban,
  Bell,
  CheckCircle2,
  History,
  LogIn,
  PlusCircle,
  RotateCcw,
  ScrollText,
  Search,
  Send,
  StickyNote,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { addDays, formatYmd, parseYmd, todayJakartaYmd } from "@/lib/format";
import { toast } from "@/hooks/use-toast";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import ThemedDatePicker from "@/components/ui/themed-date-picker";
import { FORM_INPUT_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { ChildChip } from "@/components/shared/ChildChip";
import { bookingPersonName, childBookingMemberIds, fetchChildBookers } from "@/services/bookings/childBookers";
import { BOOKING_EVENT_LABELS } from "@/services/bookings/bookingEventLog";
import { fetchActivityActors } from "@/services/activityLog/activityActors";
import { actorText, resolveActor, type ActivityActor, type ActorInfo } from "@/lib/activityLog";
import { ActorBy } from "@/components/admin/logs/ActorBy";
import { RecordLink } from "@/components/admin/RecordLink";
import type { RecordTarget } from "@/lib/recordLinks";

type DatePreset = "today" | "yesterday" | "this_week" | "this_month" | "all_time" | "custom";

export interface ActivityRow {
  id: string;
  created_at: string;
  event_type: string;
  from_status: string | null;
  to_status: string | null;
  note: string | null;
  /** Who did it (the By column): a person, or System for a reminder sent by the database. */
  actor: ActivityActor;
  actor_name: string;
  member_name: string;
  /** A child member's booking: the child's name, `ChildChip`, and the guardian. */
  member_is_child: boolean;
  guardian_name: string | null;
  class_name: string;
  booking_date: string;
  /** The member's page and the session's; null for a booking that is gone ("-"). */
  member_target: RecordTarget | null;
  session_target: RecordTarget | null;
}

// Helpers (kept in step with BookingsList)

const EVENT_LABELS = BOOKING_EVENT_LABELS;

const ALL_EVENT_TYPES = Object.keys(EVENT_LABELS);

function EventIcon({ eventType, className }: { eventType: string; className?: string }) {
  const cls = cn("w-3.5 h-3.5 flex-shrink-0", className);
  switch (eventType) {
    case "checked_in":            return <CheckCircle2 className={cn(cls, "text-green-500")} />;
    case "marked_absent":         return <XCircle className={cn(cls, "text-red-500")} />;
    case "cancelled":             return <Ban className={cn(cls, "text-muted-foreground")} />;
    case "undo":                  return <RotateCcw className={cn(cls, "text-blue-400")} />;
    case "walk_in":               return <LogIn className={cn(cls, "text-accent")} />;
    case "promoted_from_waitlist":return <ArrowUp className={cn(cls, "text-amber-500")} />;
    case "resend_confirmation":   return <Send className={cn(cls, "text-muted-foreground")} />;
    case "class_reminder":        return <Bell className={cn(cls, "text-muted-foreground")} />;
    case "note_updated":          return <StickyNote className={cn(cls, "text-muted-foreground")} />;
    case "created":               return <PlusCircle className={cn(cls, "text-accent")} />;
    default:                      return <History className={cn(cls, "text-muted-foreground")} />;
  }
}

function formatEventTime(ts: string): string {
  const d = new Date(ts);
  const isToday = d.toDateString() === new Date().toDateString();
  const timeStr = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
  if (isToday) return `Today ${timeStr}`;
  return `${d.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" })} ${timeStr}`;
}

function getPresetRange(preset: DatePreset, customFrom: string, customTo: string): { from: string; to: string } {
  const today = todayJakartaYmd();
  if (preset === "today")      return { from: today, to: today };
  if (preset === "yesterday")  { const y = formatYmd(addDays(parseYmd(today), -1)); return { from: y, to: y }; }
  if (preset === "this_week")  return { from: formatYmd(addDays(parseYmd(today), -6)), to: today };
  if (preset === "this_month") return { from: formatYmd(addDays(parseYmd(today), -29)), to: today };
  if (preset === "all_time")   return { from: "2000-01-01", to: "2099-12-31" };
  return { from: customFrom || today, to: customTo || today };
}

/** Booking events created in [from, to], each joined to its member, class and actor. */
async function fetchBookingActivity(range: { from: string; to: string }): Promise<ActivityRow[]> {
  // Step 1 - booking_events in date range (created_at, not booking_date)
  const { data: events, error: eventsError } = await supabase
    .from("booking_events")
    .select("id, booking_id, actor_id, event_type, from_status, to_status, note, created_at")
    .gte("created_at", `${range.from}T00:00:00`)
    .lte("created_at", `${range.to}T23:59:59`)
    .order("created_at", { ascending: false });

  if (eventsError) throw eventsError;
  if (!events || events.length === 0) return [];

  // Step 2 - batch fetch booking info (member user_id, class name, date)
  const bookingIds = [...new Set<string>((events as any[]).map((e: any) => e.booking_id))];
  const { data: bookings } = await supabase
    .from("bookings")
    .select("id, user_id, member_id, schedule_id, class_id, class_name_snapshot, booking_date")
    .in("id", bookingIds);

  const bookingMap: Record<string, { user_id: string; member_id: string | null; schedule_id: string | null; class_id: string | null; class_name: string; booking_date: string }> = {};
  ((bookings || []) as any[]).forEach((b: any) => {
    bookingMap[b.id] = {
      user_id: b.user_id,
      member_id: b.member_id ?? null,
      schedule_id: b.schedule_id ?? null,
      class_id: b.class_id ?? null,
      class_name: b.class_name_snapshot ?? "Unknown class",
      booking_date: b.booking_date,
    };
  });
  // A child's booking has no account (member_id only): named from members.
  const children = await fetchChildBookers(childBookingMemberIds(Object.values(bookingMap)));

  // Step 3 - batch fetch names (members + actors)
  const allUserIds = [
    ...new Set<string>([
      ...(events as any[]).map((e: any) => e.actor_id),
      ...Object.values(bookingMap).map((b) => b.user_id),
    ].filter(Boolean)),
  ];
  const { data: users } = await supabase
    .from("users")
    .select("id, full_name")
    .in("id", allUserIds);

  const nameMap: Record<string, string> = {};
  ((users || []) as any[]).forEach((u: any) => { nameMap[u.id] = u.full_name ?? "Unknown"; });
  // Roles for the By column; without them the names still show (as members would).
  const actors = await fetchActivityActors((events as any[]).map((e: any) => e.actor_id)).catch(() => new Map<string, ActorInfo>());
  for (const [id, name] of Object.entries(nameMap)) if (!actors.has(id)) actors.set(id, { name, role: "member" });

  // Step 4 - assemble
  return (events as any[]).map((e: any) => {
    const found = bookingMap[e.booking_id];
    const booking = found ?? { user_id: "", member_id: null, schedule_id: null, class_id: null, class_name: "—", booking_date: "—" };
    const person = bookingPersonName(booking, nameMap, children);
    const actor = resolveActor(e.actor_id ?? null, true, actors);
    return {
      id: e.id,
      created_at: e.created_at,
      event_type: e.event_type,
      from_status: e.from_status ?? null,
      to_status: e.to_status ?? null,
      note: e.note ?? null,
      actor,
      actor_name: actorText(actor),
      member_name: person.name,
      member_is_child: person.isChild,
      guardian_name: person.guardianName,
      class_name: booking.class_name,
      booking_date: booking.booking_date,
      // A child's booking opens the child's page (members.id); a coach's account, Coach Detail via Member Detail.
      member_target: found ? { type: "member", id: booking.user_id || booking.member_id } : null,
      session_target: found ? { type: "session", date: booking.booking_date, scheduleId: booking.schedule_id, classId: booking.class_id } : null,
    };
  });
}

const NO_ROWS: ActivityRow[] = [];

interface BookingActivityFeedProps {
  hideHeader?: boolean;
  /** The rows the filters leave, for the Activity Log's download of this tab. */
  onFilteredRowsChange?: (rows: ActivityRow[]) => void;
}

export default function BookingActivityFeed({ hideHeader = false, onFilteredRowsChange }: BookingActivityFeedProps) {

  const [datePreset, setDatePreset] = useState<DatePreset>("this_week");
  const [customFrom, setCustomFrom] = useState(todayJakartaYmd());
  const [customTo, setCustomTo] = useState(todayJakartaYmd());

  const [eventTypeFilter, setEventTypeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");

  const [page, setPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(20);

  const range = useMemo(
    () => getPresetRange(datePreset, customFrom, customTo),
    [datePreset, customFrom, customTo],
  );

  // One cached result per date range; refetched on every visit.
  // Every control that changes the range already resets the page to 1.
  const activityQuery = useQuery({
    queryKey: ["admin", "booking-activity", range.from, range.to],
    queryFn: () => fetchBookingActivity(range),
    staleTime: 0,
  });
  const { data: rows = NO_ROWS, isPending: loading } = activityQuery;

  // Client-side filter + sort + pagination
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (eventTypeFilter !== "all" && r.event_type !== eventTypeFilter) return false;
        if (q && !r.member_name.toLowerCase().includes(q) && !r.class_name.toLowerCase().includes(q) && !(r.guardian_name ?? "").toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        const diff = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        return sortOrder === "newest" ? -diff : diff;
      });
  }, [rows, eventTypeFilter, search, sortOrder]);

  useEffect(() => { onFilteredRowsChange?.(filtered); }, [filtered, onFilteredRowsChange]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / rowsPerPage));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * rowsPerPage, safePage * rowsPerPage);

  return (
    <div className="space-y-6">
      {!hideHeader && (
        <AdminPageHeader
          title="ACTIVITY LOG"
          subtitle="Gym-wide audit trail of all booking events."
        />
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            className={cn(FORM_INPUT_CLS, "pl-9")}
            placeholder="Search member or class…"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          />
        </div>
        <Select value={eventTypeFilter} onValueChange={(v) => { setEventTypeFilter(v); setPage(1); }}>
          <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "w-[180px]", eventTypeFilter !== "all" && "border-accent bg-accent/5")}>
            <SelectValue placeholder="All Events" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Events</SelectItem>
            {ALL_EVENT_TYPES.map((t) => (
              <SelectItem key={t} value={t}>{EVENT_LABELS[t]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={datePreset} onValueChange={(v) => { setDatePreset(v as DatePreset); setPage(1); }}>
          <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "w-[160px]", datePreset !== "this_week" && "border-accent bg-accent/5")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="today">Today</SelectItem>
            <SelectItem value="yesterday">Yesterday</SelectItem>
            <SelectItem value="this_week">Last 7 Days</SelectItem>
            <SelectItem value="this_month">Last 30 Days</SelectItem>
            <SelectItem value="all_time">All Time</SelectItem>
            <SelectItem value="custom">Custom Range</SelectItem>
          </SelectContent>
        </Select>
        <Select value={sortOrder} onValueChange={(v) => { setSortOrder(v as "newest" | "oldest"); setPage(1); }}>
          <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "w-[180px]", sortOrder !== "newest" && "border-accent bg-accent/5")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="newest">Newest to Oldest</SelectItem>
            <SelectItem value="oldest">Oldest to Newest</SelectItem>
          </SelectContent>
        </Select>
        {datePreset === "custom" && (
          <>
            <ThemedDatePicker
              className={cn("w-[160px] rounded-xl border-border", customFrom && "border-accent bg-accent/5")}
              value={customFrom}
              maxDate={customTo || undefined}
              onChange={(v) => { setCustomFrom(v); setPage(1); }}
            />
            <ThemedDatePicker
              className={cn("w-[160px] rounded-xl border-border", customTo && "border-accent bg-accent/5")}
              value={customTo}
              minDate={customFrom || undefined}
              onChange={(v) => { setCustomTo(v); setPage(1); }}
            />
          </>
        )}
      </div>

      {/* Table - a failed read is the recovery box, never an empty list. */}
      {loadFailed(activityQuery) ? (
        <AdminLoadFailed title="Couldn't load the booking activity" queries={[activityQuery]} />
      ) : loading ? (
        <div className="space-y-2">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-16 bg-muted/30 rounded-xl animate-pulse" />
          ))}
          <AdminSlowLine />
        </div>
      ) : (
        <div className="bg-muted/30 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[840px]">
              <thead className="bg-muted/50 sticky top-0 z-10">
                <tr className="border-b border-accent/20">
                  <th className="text-left p-3 font-black text-xs">Timestamp</th>
                  <th className="text-left p-3 font-black text-xs">Event</th>
                  <th className="text-left p-3 font-black text-xs">Member</th>
                  <th className="text-left p-3 font-black text-xs">Class / Date</th>
                  <th className="text-left p-3 font-black text-xs">Status Change</th>
                  <th className="text-left p-3 font-black text-xs">By</th>
                  <th className="text-left p-3 font-black text-xs">Note</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((row) => (
                  <tr key={row.id} className="border-b border-accent/10 hover:bg-muted/20">
                    <td className="p-3 text-xs text-muted-foreground whitespace-nowrap">
                      {formatEventTime(row.created_at)}
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-1.5">
                        <EventIcon eventType={row.event_type} />
                        <span className="text-xs font-medium">
                          {EVENT_LABELS[row.event_type] ?? row.event_type}
                        </span>
                      </div>
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-1.5 text-sm font-semibold">
                        <RecordLink to={row.member_target} data-help-private>{row.member_name}</RecordLink>
                        {row.member_is_child && <ChildChip />}
                      </div>
                      {row.member_is_child && row.guardian_name && (
                        <div data-help-private className="text-[10px] text-muted-foreground">Guardian: {row.guardian_name}</div>
                      )}
                    </td>
                    <td className="p-3">
                      <div className="text-xs font-medium">
                        <RecordLink to={row.session_target}>{row.class_name}</RecordLink>
                      </div>
                      {row.booking_date !== "—" && (
                        <div className="text-[10px] text-muted-foreground">{row.booking_date}</div>
                      )}
                    </td>
                    <td className="p-3 text-xs text-muted-foreground whitespace-nowrap">
                      {row.from_status && row.to_status
                        ? `${row.from_status} → ${row.to_status}`
                        : row.to_status ?? row.from_status ?? "—"}
                    </td>
                    <td className="p-3 text-xs text-muted-foreground"><ActorBy actor={row.actor} /></td>
                    <td className="p-3 text-xs text-muted-foreground italic">{row.note ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {filtered.length > 0 ? (
            <div className="border-t border-accent/10 px-4 py-3">
              <DataPaginationControls
                totalItems={filtered.length}
                currentPage={safePage}
                totalPages={totalPages}
                rowsPerPage={rowsPerPage}
                onRowsPerPageChange={(r) => { setRowsPerPage(r); setPage(1); }}
                onPageChange={setPage}
                itemLabel="events"
              />
            </div>
          ) : (
            <div className="text-center py-12 text-muted-foreground">
              <ScrollText className="w-16 h-16 mx-auto mb-4 opacity-50" />
              <p>No booking events found</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
