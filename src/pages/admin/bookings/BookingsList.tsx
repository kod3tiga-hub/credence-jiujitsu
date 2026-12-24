import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import AdminBookingDialog from "@/components/admin/bookings/AdminBookingDialog";
import { useBookingScheduleEditor, type BookingScheduleEditor } from "./useBookingScheduleEditor";
import { bookingsQueryKey, buildClassGroups, countBookingsWithStatus, fetchBookingsData } from "./bookingsData";
import { supabase } from "@/integrations/supabase/client";
import { addDays, formatYmd, parseYmd, todayJakartaYmd } from "@/lib/format";
import { nowJakartaMinutes } from "@/lib/portalFormat";
import { beltBackground, beltCompactLabel, beltDotBackground, beltName as beltColorName, normalizeBelt, BELT_HEX } from "@/lib/beltUtils";
import { downloadReport, reportFileName, REPORT_FILE_FORMATS, type ReportFileFormat } from "@/lib/reportExport";
import { bookingExportFilters, buildByClassReport, buildFullListReport } from "./bookingsExport";
import { inferTrainingFormat } from "@/lib/scheduleClassColors";
import TrainingFormatBadge from "@/components/schedule/TrainingFormatBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Calendar as CalendarPicker } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import ThemedDatePicker from "@/components/ui/themed-date-picker";
import ExportButton from "@/components/shared/ExportButton";
import DataPaginationControls from "@/components/shared/DataPaginationControls";
import BeltAvatar from "@/components/shared/BeltAvatar";
import { CoachChip } from "@/components/shared/CoachChip";
import { BeltNotSetMark } from "@/components/shared/BeltNotSetMark";
import { StatusChip } from "@/components/shared/StatusChip";
import { bookingStatusTone, isLateCancellation, lastCancelWasLate } from "@/lib/bookingStatus";
import { SortIcon } from "@/components/shared/SortIcon";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUp,
  BarChart3,
  Ban,
  Bell,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  History,
  LayoutGrid,
  Loader2,
  LogIn,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  StickyNote,
  Table2,
  TrendingUp,
  Users,
  XCircle,
  Pencil,
  Plus,
  CalendarX,
  Camera,
} from "lucide-react";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { failureOf } from "@/lib/failureMessage";
import { FAILURE_NEXT_STALE, refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import type { CancelChoice } from "@/lib/cancelReasons";
import CancelBookingDialog from "./CancelBookingDialog";
import { ADMIN_LOAD_SAFETY, AdminLoadFailed, AdminLoading } from "@/components/admin/AdminLoadState";
import { RecoveryBox } from "@/components/shared/RecoveryBox";
import { loadFailed } from "@/lib/recoveryHelp";
import { cn } from "@/lib/utils";
import { canAccessAdminPath } from "@/lib/adminAccess";
import { perSessionReportUrl, recapRange } from "@/components/admin/reports/classes/classSessionsData";
import { StatBar } from "@/components/admin/StatBar";
import CoachCheckInPanel from "@/components/admin/bookings/CoachCheckInPanel";
import SessionPhotosPanel from "@/components/admin/bookings/SessionPhotosPanel";
import { useSessionPhotoCounts } from "@/hooks/useSessionPhotos";
import { useAuthContext } from "@/contexts/AuthContext";
import { BookingEvent, BookingNotification, CoachPreviousClass, CoachQuickView, CoachScheduleSlot, MemberQuickView, bulkCheckIn as bulkCheckInService, cancelBooking, notifyBookingStatus, setBookingStatus, getBookingEvents, getBookingNotifications, getCoachPreviousClasses, getCoachQuickView, getCoachSchedule, getMemberQuickView, resendConfirmation, sendClassReminder, updateBookingNote } from "@/services/bookings/bookingService";
import { getCoachUpcomingSessions } from "@/services/coaches/coachSessions";
import { UPCOMING_KIND_LABEL, type CoachUpcomingSession } from "@/lib/sessionCoach";
import { useClassCapacityLimits } from "@/hooks/useClassCapacityLimits";
import { effectiveCapacity } from "@/lib/classCapacity";
import { BookingView, DatePreset, StatusFilter, TypeFilter, BeltFilter, BookingSourceFilter, SortDir, CoachStat, BookingRow, BookingData, ClassGroup, normalizeText, toStatus, statusBucket, statusLabel, inferTypeGroup, typeGroupColors, beltKey, beltLabel, resolveColor, inferDefaultClassColors, BELT_SORT_ORDER, STATUS_SORT_ORDER, adminCheckInOpen, adminCheckInOpensLine, classGroupTiming, matchesCoachFilter, formatRangeLabel, formatHeaderDate, formatClassTime, getPresetRange, bookingMatchesStatus, statusFilterFromUrl, matchesFullList, WEEKDAY_OPTIONS, bookingStartHour, startHourLabel, bookingPersonKey, bookingRowMatchesSearch, quickViewTarget, memberPageId, memberSubline, classGroupHeading, classGroupSpecialLine, classGroupCapacity, classGroupCapacityLabel, classGroupAttendanceLine } from "./bookingsListHelpers";
import { SPECIAL_CLASS_TAG_CLS } from "@/lib/specialClasses";
import { ChildChip } from "@/components/shared/ChildChip";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS, FORM_TEXTAREA_CLS, SEGMENTED_GROUP_CLS, SEGMENTED_ITEM_CLS } from "@/lib/formStyles";
import { CANCEL_OR_DELETE_CLASS_LABEL, RESTORE_OR_DELETE_CLASS_LABEL, cancelledSlotBadge } from "@/components/admin/schedule/scheduleDeleteCopy";
import { SessionStatusChip } from "@/components/admin/SessionStatusChip";
import { SESSION_TIMING_LABEL, type SessionTiming } from "@/lib/sessionTiming";
import { useNowTick } from "@/hooks/useNowTick";
import OneMemberChip from "@/components/admin/OneMemberChip";
import SessionChip from "@/components/admin/SessionChip";
import { RecordLink, RecordRowLink, useRecordPathResolver } from "@/components/admin/RecordLink";
import { SESSION_CLASS_PARAM, SESSION_SCHEDULE_PARAM, sessionFromSearch, sessionGroupKey, sessionMarker } from "@/lib/recordLinks";


function BeltStrip({ rank, stripes }: { rank: string; stripes?: number | null }) {
  const color = normalizeBelt(rank);
  const n = Math.min(Math.max(0, stripes ?? 0), 4);
  const TIP_W = 12;
  return (
    <span
      className="inline-flex items-stretch shrink-0"
      style={{ width: 44, height: 9, borderRadius: 2, overflow: "hidden" }}
    >
      <span style={{ flex: 1, background: beltBackground(color) }} />
      <span className="relative shrink-0" style={{ width: TIP_W, background: "#1a1a1a" }}>
        {Array.from({ length: n }, (_, i) => (
          <span
            key={i}
            style={{
              position: "absolute",
              left: `${((i + 1) / (n + 1)) * 100}%`,
              top: 1.5,
              bottom: 1.5,
              width: 1.5,
              background: "rgba(255,255,255,0.9)",
              borderRadius: 1,
              transform: "translateX(-50%)",
            }}
          />
        ))}
      </span>
    </span>
  );
}

/** A booking's status as one-line pill: a coloured dot + the label, never wrapped. */
function BookingStatusChip({ status, className }: { status?: string | null; className?: string }) {
  return (
    <StatusChip tone={bookingStatusTone(status)} className={cn("gap-1.5 px-2 text-[10px] leading-4", className)}>
      <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
      {statusLabel(status)}
    </StatusChip>
  );
}


function CoachNameLink({
  coachName,
  onCoachClick,
  className,
}: {
  coachName: string;
  onCoachClick: (name: string) => void;
  className?: string;
}) {
  if (!coachName || coachName === "—") return <span className={className}>—</span>;
  // No coach on the session: a reminder, not a link - there is no coach profile to open.
  if (coachName.trim() === "Unassigned") {
    return (
      <span
        className={cn(className, "inline-flex items-center gap-1 font-semibold !text-amber-500")}
        title="No coach assigned — assign one in Schedule"
      >
        <AlertTriangle className="h-3 w-3 shrink-0" />
        No coach assigned
      </span>
    );
  }
  const names = coachName.split(" · ").map((n) => n.trim()).filter(Boolean);
  return (
    <span className="inline-flex items-center gap-0 overflow-hidden max-w-full">
      {names.map((name, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="text-foreground/40 shrink-0"> · </span>}
          {/* span (not button) - these render inside clickable By Class card buttons,
              and <button> inside <button> is invalid DOM nesting */}
          <span
            role="button"
            tabIndex={0}
            className={cn("cursor-pointer hover:text-accent hover:underline transition-colors truncate shrink min-w-0", className)}
            onClick={(e) => { e.stopPropagation(); onCoachClick(name); }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                onCoachClick(name);
              }
            }}
          >
            {name}
          </span>
        </Fragment>
      ))}
    </span>
  );
}

export default function BookingsList() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const resolveRecord = useRecordPathResolver();
  const initialDate = searchParams.get("date") || "";
  const initialView = (searchParams.get("view") as BookingView) || "by_class";
  const initialFrom = searchParams.get("from") || initialDate;
  const initialTo   = searchParams.get("to")   || initialDate;
  const initialPreset = (searchParams.get("preset") as DatePreset) || (initialFrom ? "custom" : "today");

  const [viewMode, setViewMode] = useState<BookingView>(initialView);
  const [datePreset, setDatePreset] = useState<DatePreset>(initialPreset);
  const [customFrom, setCustomFrom] = useState(initialFrom);
  const [customTo, setCustomTo] = useState(initialTo);
  const [selectedDay, setSelectedDay] = useState(initialDate || todayJakartaYmd());

  // By Class filters
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [coachFilter, setCoachFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [beltFilter, setBeltFilter] = useState<BeltFilter>("all");
  const [bookingSourceFilter, setBookingSourceFilter] = useState<BookingSourceFilter>("all");
  const [search, setSearch] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [flSearchFocused, setFlSearchFocused] = useState(false);

  // Full List filters (independent)
  // `?status=` (Ask: Bookings today / Checked in today) opens the Full List already filtered.
  const [flStatusFilter, setFlStatusFilter] = useState<StatusFilter>(() => statusFilterFromUrl(searchParams.get("status")));
  // `?coach=` / `?class=` (a dashboard card's bar) open it on one coach or class.
  const [flCoachFilter, setFlCoachFilter] = useState(() => searchParams.get("coach") || "all");
  const [flTypeFilter, setFlTypeFilter] = useState(() => searchParams.get("class") || "all");
  const [flBeltFilter, setFlBeltFilter] = useState<BeltFilter>("all");
  // `?dow=` / `?hour=` (a dashboard card's bar or heatmap cell): one weekday or start hour.
  const [flDayFilter, setFlDayFilter] = useState(() => searchParams.get("dow") || "all");
  // `?member=` (+ `memberName`): a dashboard card filtered to one person; cleared from its chip.
  const [flMember, setFlMember] = useState(() => searchParams.get("member") || "");
  const [flMemberName, setFlMemberName] = useState(() => searchParams.get("memberName") || "");
  const [flHourFilter, setFlHourFilter] = useState(() => searchParams.get("hour") || "all");
  const [flSourceFilter, setFlSourceFilter] = useState<BookingSourceFilter>("all");
  const [flSearch, setFlSearch] = useState("");

  // Book Members opens on the class card's slot and date.
  const [bookingTarget, setBookingTarget] = useState<{ scheduleId: string; date: string } | null>(null);

  const queryClient = useQueryClient();
  // Capacity 0 = unlimited - for every class while capacity limits are switched off.
  const capacityLimitsOn = useClassCapacityLimits();
  const [selectedClassKey, setSelectedClassKey] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const { user, isAdmin, isModerator, managedAdminPermissions } = useAuthContext();
  // Schedule's form and actions, opened from a session here.
  const canEditSchedule = canAccessAdminPath("/admin/classes/schedule", {
    isModerator,
    permissions: managedAdminPermissions,
  });
  const scheduleEditor = useBookingScheduleEditor({ selectedDay, enabled: canEditSchedule, isAdmin });
  // Bookings = do, Reports = read: the recap of these days is the Per Session Report.
  const canOpenRecap = canAccessAdminPath("/admin/reports/classes/sessions", {
    isModerator,
    permissions: managedAdminPermissions,
  });
  const [cancelTarget, setCancelTarget] = useState<BookingRow | null>(null);
  const [cancelLoading, setCancelLoading] = useState(false);

  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const onToggleHistory = (id: string) =>
    setExpandedHistoryId((prev) => (prev === id ? null : id));

  const [resendingId, setResendingId] = useState<string | null>(null);
  const [remindingScheduleId, setRemindingScheduleId] = useState<string | null>(null);

  // A `bookingPersonKey()`: the account id, or "member:<id>" for a child member (no account).
  const [memberDrawerUserId, setMemberDrawerUserId] = useState<string | null>(null);
  const [memberDrawerData, setMemberDrawerData] = useState<MemberQuickView | null>(null);
  const [memberDrawerLoading, setMemberDrawerLoading] = useState(false);
  const [memberDrawerError, setMemberDrawerError] = useState<{ error: string; cause?: unknown } | null>(null);
  const [memberDrawerAttempt, setMemberDrawerAttempt] = useState(0);

  useEffect(() => {
    if (!memberDrawerUserId) return;
    setMemberDrawerLoading(true);
    getMemberQuickView(quickViewTarget(memberDrawerUserId)).then((result) => {
      if ("error" in result) {
        setMemberDrawerError(result);
        setMemberDrawerData(null);
      } else {
        setMemberDrawerData(result.data);
        setMemberDrawerError(null);
      }
      setMemberDrawerLoading(false);
    });
  }, [memberDrawerUserId, memberDrawerAttempt]);

  const [coachDrawerName, setCoachDrawerName] = useState<string | null>(null);
  const [coachDrawerData, setCoachDrawerData] = useState<CoachQuickView | null>(null);
  const [coachDrawerSchedule, setCoachDrawerSchedule] = useState<CoachScheduleSlot[]>([]);
  const [coachDrawerLoading, setCoachDrawerLoading] = useState(false);
  const [coachDrawerScheduleLoading, setCoachDrawerScheduleLoading] = useState(false);
  const [coachDrawerError, setCoachDrawerError] = useState<string | null>(null);
  const [coachDrawerPrevClasses, setCoachDrawerPrevClasses] = useState<CoachPreviousClass[]>([]);
  const [coachDrawerPrevLoading, setCoachDrawerPrevLoading] = useState(false);
  const [coachDrawerToday, setCoachDrawerToday] = useState<CoachUpcomingSession[]>([]);
  const [coachDrawerTodayLoading, setCoachDrawerTodayLoading] = useState(false);

  useEffect(() => {
    if (!coachDrawerName) { setCoachDrawerData(null); setCoachDrawerSchedule([]); return; }
    setCoachDrawerLoading(true);
    setCoachDrawerError(null);
    getCoachQuickView(coachDrawerName).then((d) => {
      setCoachDrawerData(d);
      setCoachDrawerLoading(false);
      if (!d) setCoachDrawerError("Coach profile not found");
    });
  }, [coachDrawerName]);

  useEffect(() => {
    if (!coachDrawerData?.id) { setCoachDrawerSchedule([]); return; }
    setCoachDrawerScheduleLoading(true);
    getCoachSchedule(coachDrawerData.id).then((slots) => {
      setCoachDrawerSchedule(slots);
      setCoachDrawerScheduleLoading(false);
    });
  }, [coachDrawerData?.id]);

  useEffect(() => {
    if (!coachDrawerData?.id) { setCoachDrawerToday([]); return; }
    setCoachDrawerTodayLoading(true);
    // Today in Jakarta, with that date's changes and one-time sessions. A failed
    // read shows none, like the other lists in this drawer.
    getCoachUpcomingSessions(coachDrawerData.id, 1).catch(() => []).then((sessions) => {
      setCoachDrawerToday(sessions);
      setCoachDrawerTodayLoading(false);
    });
  }, [coachDrawerData?.id]);

  useEffect(() => {
    if (!coachDrawerData?.id) { setCoachDrawerPrevClasses([]); return; }
    setCoachDrawerPrevLoading(true);
    // The drawer's short list is a nice-to-have: a failed read shows none.
    getCoachPreviousClasses(coachDrawerData.id).catch(() => []).then((classes) => {
      setCoachDrawerPrevClasses(classes);
      setCoachDrawerPrevLoading(false);
    });
  }, [coachDrawerData?.id]);

  const handleResendConfirmation = async (bookingId: string) => {
    setResendingId(bookingId);
    const result = await resendConfirmation(bookingId, user?.id ?? "");
    setResendingId(null);
    if ("error" in result) {
      showFailureToast({ title: "Couldn't resend the confirmation", error: failureOf(result) });
    } else {
      toast({ title: "Confirmation resent" });
    }
  };

  const handleSendReminder = async (scheduleId: string, occurrenceDate: string) => {
    setRemindingScheduleId(scheduleId);
    const result = await sendClassReminder(scheduleId, occurrenceDate, user?.id ?? "");
    setRemindingScheduleId(null);
    if ("error" in result) {
      showFailureToast({ title: "Couldn't send the reminder", error: failureOf(result) });
    } else {
      toast({ title: "Reminder sent", description: `${result.count} member(s) notified.` });
    }
  };

  const handleNoteUpdate = (bookingId: string, note: string) => {
    queryClient.setQueryData<BookingData>(bookingsQueryKey(range), (prev) =>
      prev
        ? { ...prev, bookings: prev.bookings.map((b) => b.id === bookingId ? { ...b, notes: note } : b) }
        : prev,
    );
  };

  const isInitialMount = useRef(true);

  // Ask opened while this page is open changes only the address, not the page: apply the new
  // view, days and status filter it carries. The first address is read above.
  const lastSearch = useRef(searchParams.toString());
  useEffect(() => {
    const search = searchParams.toString();
    if (search === lastSearch.current) return;
    lastSearch.current = search;
    const view = searchParams.get("view") as BookingView | null;
    const date = searchParams.get("date");
    const from = searchParams.get("from") || date;
    const to = searchParams.get("to") || date;
    if (view) setViewMode(view);
    if (from && to) {
      setDatePreset("custom");
      setCustomFrom(from);
      setCustomTo(to);
    }
    if (date) setSelectedDay(date);
    setFlStatusFilter(statusFilterFromUrl(searchParams.get("status")));
    setFlCoachFilter(searchParams.get("coach") || "all");
    setFlTypeFilter(searchParams.get("class") || "all");
    setFlDayFilter(searchParams.get("dow") || "all");
    setFlHourFilter(searchParams.get("hour") || "all");
    setFlMember(searchParams.get("member") || "");
    setFlMemberName(searchParams.get("memberName") || "");
  }, [searchParams]);

  const range = useMemo(() => getPresetRange(datePreset, customFrom, customTo), [datePreset, customFrom, customTo]);

  // The page's data lives in bookingsData.ts, so Ask counts from the same records.
  const bookingsQuery = useQuery({
    queryKey: bookingsQueryKey(range),
    queryFn: (): Promise<BookingData> => fetchBookingsData(range),
    staleTime: 60_000,
  });
  // `isPending`, not `isLoading`: offline a first load is paused, not fetching, and must still read as loading.
  const { data, isPending: isLoading, isFetching, refetch, error: bookingsError } = bookingsQuery;
  // A failed first load is the recovery box in the body, never empty
  // classes and zero stats; a Refresh that fails keeps the list on screen and says so.
  const bookingsFailed = loadFailed(bookingsQuery);
  useEffect(() => {
    if (bookingsError && data) showFailureToast({ title: "Couldn't refresh the bookings", error: bookingsError, next: FAILURE_NEXT_STALE });
  }, [bookingsError, data]);

  const bookings = data?.bookings ?? [];
  const scheduledOccurrences = data?.scheduledOccurrences ?? [];
  const attendance30d = data?.attendance30d ?? {};
  const orphanCheckInKeys = data?.orphanCheckInKeys;

  const classGroups = useMemo(
    () => buildClassGroups({ bookings, scheduledOccurrences, orphanCheckInKeys }, capacityLimitsOn),
    [scheduledOccurrences, bookings, orphanCheckInKeys, capacityLimitsOn],
  );

  const coachOptions = useMemo(() => {
    const set = new Set<string>();
    classGroups
      .filter(g => g.occurrence_date === selectedDay)
      .forEach((group) => {
        const name = group.coach_name?.trim();
        if (name && name !== "Unassigned") set.add(name);
      });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [classGroups, selectedDay]);

  const typeOptions = useMemo<string[]>(() => {
    const todayOccs = scheduledOccurrences.filter(o => o.occurrence_date === selectedDay);
    const names = [...new Set(todayOccs.map(o => o.class_name).filter(Boolean))];
    return names.sort((a, b) => a.localeCompare(b));
  }, [scheduledOccurrences, selectedDay]);

  const statusOptions = useMemo(() => {
    const hasNotCheckedIn = bookings.some(b => statusBucket(b.status) === "not_checked_in");
    const hasCheckedIn    = bookings.some(b => statusBucket(b.status) === "checked_in");
    const hasCancelled    = bookings.some(b => statusBucket(b.status) === "cancelled");
    return [
      ...(hasNotCheckedIn ? [{ value: "not_checked_in" as StatusFilter, label: "Not Yet Check In" }] : []),
      ...(hasCheckedIn    ? [{ value: "checked_in"     as StatusFilter, label: "Checked In"       }] : []),
      ...(hasCancelled    ? [{ value: "cancelled"      as StatusFilter, label: "Cancelled"        }] : []),
    ];
  }, [bookings]);

  const beltOptions = useMemo(() => {
    const keys = [...new Set(bookings.map(b => beltKey(b.user_belt_rank)))];
    return (keys.sort((a, b) => (BELT_SORT_ORDER[a] ?? 0) - (BELT_SORT_ORDER[b] ?? 0)) as BeltFilter[]);
  }, [bookings]);

  const sourceOptions = useMemo(() => {
    const hasManual = bookings.some(b => b.is_manual);
    const hasSelf   = bookings.some(b => !b.is_manual);
    return [
      ...(hasSelf   ? [{ value: "self"   as BookingSourceFilter, label: "By User"           }] : []),
      ...(hasManual ? [{ value: "manual" as BookingSourceFilter, label: "Manual (By Admin)" }] : []),
    ];
  }, [bookings]);

  const flCoachOptions = useMemo(() => {
    const set = new Set<string>();
    bookings.forEach(b => {
      const name = b.coach_name?.trim();
      if (name && name !== "Unassigned") set.add(name);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [bookings]);

  // Start times found in the period's bookings (and one from the address, so it can be read and cleared).
  const flHourOptions = useMemo(() => {
    const hours = new Set(bookings.map(bookingStartHour).filter((h): h is string => !!h));
    if (flHourFilter !== "all") hours.add(flHourFilter);
    return [...hours].sort();
  }, [bookings, flHourFilter]);

  const flTypeOptions = useMemo(() => {
    const names = [...new Set(bookings.map(b => b.class_name).filter(Boolean))];
    return names.sort((a, b) => a.localeCompare(b));
  }, [bookings]);

  useEffect(() => {
    if (coachFilter !== "all" && !coachOptions.includes(coachFilter)) setCoachFilter("all");
  }, [coachOptions, coachFilter]);

  useEffect(() => {
    // Not while the bookings load: a coach from the address would be dropped before its rows arrive.
    if (!data) return;
    if (flCoachFilter !== "all" && !flCoachOptions.includes(flCoachFilter)) setFlCoachFilter("all");
  }, [data, flCoachOptions, flCoachFilter]);

  useEffect(() => {
    if (typeFilter !== "all" && !typeOptions.includes(typeFilter)) setTypeFilter("all");
  }, [typeOptions, typeFilter]);

  const matchesSharedFilters = (row: BookingRow, groupCoach?: string) => {
    const rowCoach = groupCoach || row.coach_name || "Unassigned";

    if (!bookingMatchesStatus(row.status, statusFilter)) return false;
    if (!matchesCoachFilter(rowCoach, coachFilter)) return false;
    if (bookingSourceFilter === "manual" && !row.is_manual) return false;
    if (bookingSourceFilter === "self" && row.is_manual) return false;
    if (typeFilter !== "all" && row.class_name !== typeFilter) return false;
    if (beltFilter !== "all" && beltKey(row.user_belt_rank) !== beltFilter) return false;

    return true;
  };

  const byClassFiltered = useMemo(() => {
    return classGroups.filter((group) => {
      if (group.occurrence_date !== selectedDay) return false;
      const byCoach = matchesCoachFilter(group.coach_name, coachFilter);
      const byType = typeFilter === "all" || group.class_name === typeFilter;
      if (!byCoach || !byType) return false;

      if (statusFilter === "all" && beltFilter === "all" && bookingSourceFilter === "all") return true;
      return group.bookings.some((booking) => matchesSharedFilters(booking, group.coach_name));
    });
  }, [classGroups, coachFilter, typeFilter, statusFilter, beltFilter, bookingSourceFilter, selectedDay]);

  // The session the address names (`?date=` + `?schedule_id=` / `?class_id=`): its card
  // is selected and a marker says so. A session in the address always wins over the current
  // selection; one that is not on the page says so instead of falling back to the first class.
  const urlSession = useMemo(() => sessionFromSearch(searchParams), [searchParams]);
  const urlSessionKey = urlSession ? sessionGroupKey(urlSession) : null;
  const urlSessionGroup = urlSessionKey ? classGroups.find((g) => g.key === urlSessionKey) ?? null : null;
  // Only a load that covers the session's day can say it does not exist.
  const urlSessionLoaded =
    !!urlSession && !!data && !isLoading && !bookingsFailed && range.from <= urlSession.date && urlSession.date <= range.to;
  const marker = sessionMarker(urlSession, classGroups, urlSessionLoaded);
  const [appliedSessionKey, setAppliedSessionKey] = useState<string | null>(null);
  const sessionPending = !!urlSessionKey && appliedSessionKey !== urlSessionKey;

  useEffect(() => {
    if (sessionPending) return;
    if (selectedClassKey && byClassFiltered.some((g) => g.key === selectedClassKey)) return;
    setSelectedClassKey(byClassFiltered[0]?.key ?? null);
  }, [byClassFiltered, selectedClassKey, sessionPending]);

  // "Show all classes this day" - and the admin choosing another card or day - drops the session from
  // the address. A replace, so Back still returns to where the admin came from; `lastSearch` is moved
  // first so the resync above does not read it as a new address and narrow the week to one day.
  const clearSessionFromAddress = useCallback(() => {
    const next = new URLSearchParams(searchParams);
    next.delete(SESSION_SCHEDULE_PARAM);
    next.delete(SESSION_CLASS_PARAM);
    lastSearch.current = next.toString();
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (!urlSessionKey) {
      if (appliedSessionKey !== null) setAppliedSessionKey(null);
      return;
    }
    if (sessionPending) {
      if (!urlSessionLoaded || !urlSession) return;
      if (selectedDay !== urlSession.date) setSelectedDay(urlSession.date);
      if (urlSessionGroup) setSelectedClassKey(urlSessionGroup.key);
      setAppliedSessionKey(urlSessionKey);
      return;
    }
    if (urlSessionGroup && selectedClassKey !== urlSessionKey) clearSessionFromAddress();
  }, [urlSessionKey, urlSessionLoaded, urlSessionGroup, urlSession, sessionPending, appliedSessionKey, selectedDay, selectedClassKey, clearSessionFromAddress]);

  const selectedClass = byClassFiltered.find((group) => group.key === selectedClassKey) || null;

  const classDetailRows = useMemo(() => {
    if (!selectedClass) return [];
    const q = search.trim().toLowerCase();
    return selectedClass.bookings.filter((row) => {
      if (q && !bookingRowMatchesSearch(row, q)) return false;
      return matchesSharedFilters(row, selectedClass.coach_name);
    });
  }, [selectedClass, statusFilter, coachFilter, typeFilter, beltFilter, bookingSourceFilter, search]);

  const searchSuggestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    const seen = new Set<string>();
    const out: { name: string; email: string }[] = [];
    for (const row of (selectedClass?.bookings ?? bookings)) {
      // A child has no account: one suggestion per child, not one for every child together.
      const person = bookingPersonKey(row);
      if (seen.has(person)) continue;
      if (bookingRowMatchesSearch(row, q)) {
        seen.add(person);
        out.push({ name: row.user_name, email: row.user_email });
        if (out.length >= 6) break;
      }
    }
    return out;
  }, [search, selectedClass, bookings]);

  const flSearchSuggestions = useMemo(() => {
    const q = flSearch.trim().toLowerCase();
    if (!q) return [];
    const seen = new Set<string>();
    const out: { name: string; email: string }[] = [];
    for (const row of bookings) {
      const person = bookingPersonKey(row);
      if (seen.has(person)) continue;
      if (bookingRowMatchesSearch(row, q)) {
        seen.add(person);
        out.push({ name: row.user_name, email: row.user_email });
        if (out.length >= 6) break;
      }
    }
    return out;
  }, [flSearch, bookings]);

  // The Full List's rule, shared with the dashboard's Bookings measure (matchesFullList).
  const fullListFiltered = useMemo(
    () =>
      bookings.filter((row) =>
        matchesFullList(row, {
          search: flSearch, status: flStatusFilter, coach: flCoachFilter, type: flTypeFilter, belt: flBeltFilter, source: flSourceFilter,
          day: flDayFilter, hour: flHourFilter, member: flMember || undefined,
        }),
      ),
    [bookings, flSearch, flStatusFilter, flCoachFilter, flTypeFilter, flBeltFilter, flSourceFilter, flDayFilter, flHourFilter, flMember],
  );

  const { sortedFullList, fullListClassCount } = useMemo(() => {
    const rows = [...fullListFiltered];
    rows.sort((a, b) => {
      const dateCompare = a.booking_date.localeCompare(b.booking_date);
      if (dateCompare !== 0) return dateCompare;
      const timeCompare = (a.class_time || "").localeCompare(b.class_time || "");
      if (timeCompare !== 0) return timeCompare;
      return a.user_name.localeCompare(b.user_name);
    });
    const classCount = new Set(rows.map((row) => `${row.booking_date}__${row.class_id || row.class_name}`)).size;
    return { sortedFullList: rows, fullListClassCount: classCount };
  }, [fullListFiltered]);

  const stats = useMemo(() => {
    // The same rule as the status filter and Ask's Quick answers (countBookingsWithStatus).
    const total = countBookingsWithStatus({ bookings }, "active_only");
    const checkedIn = countBookingsWithStatus({ bookings }, "checked_in");
    const pending = countBookingsWithStatus({ bookings }, "not_checked_in");
    const today = todayJakartaYmd();
    const classesToday = classGroups.filter((group) => group.occurrence_date === today).length;
    const avgFill = byClassFiltered.length
      ? Math.round(byClassFiltered.reduce((sum, group) => sum + group.fillRate, 0) / byClassFiltered.length)
      : 0;
    return { total, checkedIn, pending, classesToday, avgFill };
  }, [bookings, byClassFiltered, classGroups]);

  const sourceBreakdown = useMemo(() => {
    const active = bookings.filter((b) => toStatus(b.status) !== "cancelled");
    const selfBooked = active.filter((b) => !b.is_manual).length;
    const adminManual = active.filter((b) => b.is_manual).length;
    return [
      { name: "Self-Booked", value: selfBooked, color: "#6ee7b7" },
      { name: "Admin Manual", value: adminManual, color: "#c2993b" },
    ];
  }, [bookings]);

  const handleSelectRange = (fromIso: string, toIso: string) => {
    setDatePreset("custom");
    setCustomFrom(fromIso);
    setCustomTo(toIso);
    setSelectedDay(fromIso);
  };

  // On first mount: ensure 7-day window from the initial date param.
  // On every subsequent tab switch to by_class: snap to today.
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      if (viewMode === "by_class") {
        const fromDate = parseYmd(range.from);
        const expectedTo = formatYmd(addDays(fromDate, 6));
        if (range.to !== expectedTo) {
          setDatePreset("custom");
          setCustomFrom(range.from);
          setCustomTo(expectedTo);
        }
      }
      return;
    }
    if (viewMode !== "by_class") return;
    const today = todayJakartaYmd();
    const todayDate = new Date();
    todayDate.setHours(12, 0, 0, 0);
    setSelectedDay(today);
    setDatePreset("custom");
    setCustomFrom(today);
    setCustomTo(formatYmd(addDays(todayDate, 6)));
  }, [viewMode]);

  const classDateSet = useMemo(() => {
    return new Set(classGroups.map((g) => g.occurrence_date));
  }, [classGroups]);

  const classCountByDate = useMemo(() => {
    const map = new Map<string, number>();
    classGroups.forEach((g) => {
      map.set(g.occurrence_date, (map.get(g.occurrence_date) ?? 0) + 1);
    });
    return map;
  }, [classGroups]);

  const bookingCountByDate = useMemo(() => {
    const map = new Map<string, number>();
    bookings.forEach((b) => {
      if (toStatus(b.status) === "cancelled") return;
      map.set(b.booking_date, (map.get(b.booking_date) ?? 0) + 1);
    });
    return map;
  }, [bookings]);

  /** Downloads what the table shows: By Class = the selected day, Full List = the range, filters applied. */
  const exportFilteredData = (format: ReportFileFormat) => {
    const report = viewMode === "by_class"
      ? buildByClassReport(
          byClassFiltered,
          selectedDay,
          bookingExportFilters({ search: "", belt: beltFilter, coach: coachFilter, type: typeFilter, source: bookingSourceFilter, status: statusFilter }),
        )
      : buildFullListReport(
          sortedFullList,
          range,
          bookingExportFilters({ search: flSearch, belt: flBeltFilter, coach: flCoachFilter, type: flTypeFilter, source: flSourceFilter, status: flStatusFilter, day: flDayFilter, hour: flHourFilter }),
        );
    const slug = viewMode === "by_class" ? "bookings-by-class" : "bookings-full-list";
    return downloadReport(report, format, reportFileName(slug, report.period, format));
  };

  const updateBookingStatus = async (booking: BookingRow, nextStatus: "attended" | "no_show" | "confirmed") => {
    setActionLoading(booking.id);
    try {
      // Status + audit row are one database write; the notification follows it.
      const result = await setBookingStatus([booking.id], nextStatus);
      if ("error" in result) throw failureOf(result);

      await notifyBookingStatus(
        result.changedIds,
        nextStatus === "attended" ? "booking_checked_in" : nextStatus === "no_show" ? "booking_marked_absent" : "booking_restored",
      );

      if (nextStatus === "attended") {
        toast({ title: "Checked In", description: `${booking.user_name} marked as present.` });
      } else if (nextStatus === "no_show") {
        toast({ title: "Marked Absent", description: `${booking.user_name} marked as absent.` });
      } else {
        toast({ title: "Status Reverted", description: `${booking.user_name} reverted to confirmed.` });
      }

      await refetch();
    } catch (error) {
      showFailureToast({ title: `Couldn't update ${booking.user_name}'s booking`, error });
    } finally {
      setActionLoading(null);
    }
  };

  const bulkCheckIn = async (bookingIds: string[]) => {
    if (!bookingIds.length) return;
    const result = await bulkCheckInService(bookingIds);
    if ("error" in result) {
      showFailureToast({ title: "Couldn't check these members in", error: failureOf(result) });
      return;
    }
    toast({ title: "Bulk Check-In", description: `${result.count} member(s) checked in.` });
    await refetch();
  };

  const handleCancelConfirm = async (choice: CancelChoice, note: string, isLate: boolean) => {
    if (!cancelTarget || !user) return;
    if (refusedOffline(`Couldn't cancel ${cancelTarget.user_name}'s booking`)) return;
    setCancelLoading(true);
    const queryKey = bookingsQueryKey(range);
    const previousData = queryClient.getQueryData<BookingData>(queryKey);
    const targetId = cancelTarget.id;
    const name = cancelTarget.user_name;

    // Optimistic: flip the row to cancelled immediately so the UI reacts without waiting. Late follows
    // the database's rule (staffCancelIsLate: Member asked within 4 hours).
    queryClient.setQueryData<BookingData>(queryKey, (prev) =>
      prev
        ? { ...prev, bookings: prev.bookings.map((b) => b.id === targetId ? { ...b, status: "cancelled", late_cancel: isLate } : b) }
        : prev,
    );

    const result = await cancelBooking(targetId, choice, note);
    setCancelLoading(false);
    if (result.success) {
      setCancelTarget(null);
      toast({ title: "Booking cancelled", description: `${name}'s booking was cancelled. The member has been told.` });
      refetch();
    } else {
      // Roll back the optimistic write - the server rejected the change.
      queryClient.setQueryData(queryKey, previousData);
      showFailureToast({ title: `Couldn't cancel ${name}'s booking`, error: "error" in result ? failureOf(result) : null, unchanged: "Nothing was saved." });
    }
  };

  const openCancelModal = (booking: BookingRow) => {
    setCancelTarget(booking);
  };

  const formatAttendancePercent = (userId: string) => {
    const data = attendance30d[userId];
    if (!data || data.total === 0) return { percent: "—", fraction: "0/0", raw: -1 };
    const percent = Math.round((data.attended / data.total) * 100);
    return { percent: `${percent}%`, fraction: `${data.attended}/${data.total}`, raw: percent };
  };

  const openBookMembers = (group: ClassGroup) => {
    if (!group.schedule_id) return;
    setBookingTarget({ scheduleId: group.schedule_id, date: group.occurrence_date });
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="BOOKING MANAGEMENT"
        subtitle="Manage class bookings, check-ins, and capacity across the academy."
        actions={
          <>
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => refetch()}
                  disabled={isFetching}
                  className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none"
                  aria-label="Refresh"
                  data-help="bookings-refresh"
                >
                  <RefreshCw className={cn("w-4 h-4 text-foreground", isFetching && "animate-spin")} />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Refresh bookings</TooltipContent>
            </Tooltip>
            <span data-help="bookings-export" className="inline-flex">
              <ExportButton formats={REPORT_FILE_FORMATS} onExport={exportFilteredData} />
            </span>
            <div data-help="bookings-views" className={cn(SEGMENTED_GROUP_CLS, "w-full sm:w-auto")}>
              {([
                { key: "by_class" as BookingView, icon: LayoutGrid, label: "By Class", help: "bookings-view-by-class" },
                { key: "full_list" as BookingView, icon: Table2, label: "Full List", help: "bookings-view-full-list" },
                { key: "coach_stats" as BookingView, icon: BarChart3, label: "Coaches", help: "bookings-view-coaches" },
              ]).map(({ key, icon: Icon, label, help }) => (
                <button
                  key={key}
                  type="button"
                  data-help={help}
                  onClick={() => setViewMode(key)}
                  className={cn(
                    SEGMENTED_ITEM_CLS,
                    "flex-1 sm:flex-none",
                    viewMode === key
                      ? "bg-accent text-background"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Icon className="w-4 h-4" />{label}
                </button>
              ))}
            </div>
          </>
        }
      />

      {viewMode !== "coach_stats" && !bookingsFailed && (
        <div data-help="bookings-stats">
        <StatBar stats={[
          { label: "TOTAL", value: stats.total },
          { label: "CHECKED IN", value: stats.checkedIn, tone: "success" },
          { label: "PENDING", value: stats.pending },
          { label: "TODAY", value: stats.classesToday },
          { label: "AVG FILL", value: `${stats.avgFill}%` },
        ]} />
        </div>
      )}

      {viewMode !== "coach_stats" && !bookingsFailed && (
        <BookingSourceChart data={sourceBreakdown} />
      )}

      {/* Week Strip - only in By Class view */}
      {viewMode === "by_class" && (
        <div data-help="bookings-week-strip">
        <WeekStrip
          range={range}
          selectedDay={selectedDay}
          onSelectDay={setSelectedDay}
          onSelectRange={handleSelectRange}
          classDateSet={classDateSet}
          classCountByDate={classCountByDate}
          bookingCountByDate={bookingCountByDate}
        />
        </div>
      )}
      {viewMode === "by_class" && marker && (
        <div>
          <SessionChip
            label={marker && "label" in marker ? marker.label : null}
            missing={marker?.missing === true}
            onClear={clearSessionFromAddress}
          />
        </div>
      )}
      {viewMode === "by_class" && canOpenRecap && (
        <div className="flex justify-end">
          <button
            type="button"
            data-help="bookings-recap-link"
            onClick={() => {
              if (datePreset === "all_time") return navigate("/admin/reports/classes/sessions");
              const recap = recapRange(range.from, range.to, todayJakartaYmd());
              navigate(perSessionReportUrl(recap.from, recap.to));
            }}
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-accent"
          >
            Recap in Reports <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Date filter - Full List only */}
      {viewMode === "full_list" && (
        <div data-help="bookings-date-filter">
        <DateFilterBar
          preset={datePreset}
          from={range.from}
          to={range.to}
          onPresetChange={(preset) => setDatePreset(preset)}
          onCustomApply={(from, to) => {
            setCustomFrom(from);
            setCustomTo(to);
            setDatePreset("custom");
          }}
        />
        </div>
      )}

      {/* Filters - By Class */}
      {viewMode === "by_class" && (
        <div data-help="bookings-filters" className="flex flex-wrap items-center gap-2">
          <div data-help="bookings-search" className="relative w-full sm:w-1/3">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none z-10" />
            <Input
              placeholder="Search members…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              className={cn(FORM_INPUT_CLS, "pl-8 h-8 text-xs")}
            />
            {searchFocused && searchSuggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 z-50 rounded-xl border border-border bg-card shadow-lg overflow-hidden">
                {searchSuggestions.map((s) => (
                  <button
                    key={s.email || s.name}
                    type="button"
                    onMouseDown={(e) => { e.preventDefault(); setSearch(s.name); setSearchFocused(false); }}
                    className="w-full flex flex-col px-3 py-2 text-left hover:bg-accent/10 hover:text-foreground transition-colors"
                  >
                    <span className="text-xs font-semibold truncate">{s.name}</span>
                    {s.email && <span className="text-[10px] text-muted-foreground truncate">{s.email}</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
          <Select value={beltFilter} onValueChange={(v) => setBeltFilter(v as BeltFilter)}>
            <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "flex-1 min-w-[130px] h-8 text-xs", beltFilter !== "all" && "border-accent bg-accent/5")}><SelectValue placeholder="Belt" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Belts</SelectItem>
              {beltOptions.map(b => <SelectItem key={b} value={b}>{beltLabel(b)}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={coachFilter} onValueChange={setCoachFilter}>
            <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "flex-1 min-w-[150px] h-8 text-xs", coachFilter !== "all" && "border-accent bg-accent/5")}><SelectValue placeholder="All Coaches" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Coaches</SelectItem>
              {coachOptions.map(n => <SelectItem key={n} value={n}>{n}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "flex-1 min-w-[140px] h-8 text-xs", typeFilter !== "all" && "border-accent bg-accent/5")}><SelectValue placeholder="Class Type" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Classes</SelectItem>
              {typeOptions.map(n => <SelectItem key={n} value={n}>{n}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={bookingSourceFilter} onValueChange={(v) => setBookingSourceFilter(v as BookingSourceFilter)}>
            <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "flex-1 min-w-[150px] h-8 text-xs", bookingSourceFilter !== "all" && "border-accent bg-accent/5")}><SelectValue placeholder="Booking Source" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Bookings</SelectItem>
              {sourceOptions.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as StatusFilter)}>
            <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "flex-1 min-w-[130px] h-8 text-xs", statusFilter !== "all" && "border-accent bg-accent/5")}><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="active_only">Active only</SelectItem>
              {statusOptions.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Filters - Full List */}
      {viewMode === "full_list" && (
        <div className="flex flex-wrap items-center gap-2">
          {flMember && <OneMemberChip name={flMemberName} onClear={() => { setFlMember(""); setFlMemberName(""); }} />}
          <div data-help="bookings-search" className="relative w-full sm:w-1/3">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none z-10" />
            <Input
              placeholder="Search members…"
              value={flSearch}
              onChange={(e) => setFlSearch(e.target.value)}
              onFocus={() => setFlSearchFocused(true)}
              onBlur={() => setFlSearchFocused(false)}
              className={cn(FORM_INPUT_CLS, "pl-8 h-8 text-xs")}
            />
            {flSearchFocused && flSearchSuggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 z-50 rounded-xl border border-border bg-card shadow-lg overflow-hidden">
                {flSearchSuggestions.map((s) => (
                  <button
                    key={s.email || s.name}
                    type="button"
                    onMouseDown={(e) => { e.preventDefault(); setFlSearch(s.name); setFlSearchFocused(false); }}
                    className="w-full flex flex-col px-3 py-2 text-left hover:bg-accent/10 hover:text-foreground transition-colors"
                  >
                    <span className="text-xs font-semibold truncate">{s.name}</span>
                    {s.email && <span className="text-[10px] text-muted-foreground truncate">{s.email}</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
          <Select value={flBeltFilter} onValueChange={(v) => setFlBeltFilter(v as BeltFilter)}>
            <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "flex-1 min-w-[130px] h-8 text-xs", flBeltFilter !== "all" && "border-accent bg-accent/5")}><SelectValue placeholder="Belt" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Belts</SelectItem>
              {beltOptions.map(b => <SelectItem key={b} value={b}>{beltLabel(b)}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={flCoachFilter} onValueChange={setFlCoachFilter}>
            <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "flex-1 min-w-[150px] h-8 text-xs", flCoachFilter !== "all" && "border-accent bg-accent/5")}><SelectValue placeholder="All Coaches" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Coaches</SelectItem>
              {flCoachOptions.map(n => <SelectItem key={n} value={n}>{n}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={flTypeFilter} onValueChange={setFlTypeFilter}>
            <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "flex-1 min-w-[140px] h-8 text-xs", flTypeFilter !== "all" && "border-accent bg-accent/5")}><SelectValue placeholder="Class Type" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Classes</SelectItem>
              {flTypeOptions.map(n => <SelectItem key={n} value={n}>{n}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={flDayFilter} onValueChange={setFlDayFilter}>
            <SelectTrigger data-help="bookings-fl-day" className={cn(FORM_SELECT_TRIGGER_CLS, "flex-1 min-w-[120px] h-8 text-xs", flDayFilter !== "all" && "border-accent bg-accent/5")}><SelectValue placeholder="Day" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Days</SelectItem>
              {WEEKDAY_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={flHourFilter} onValueChange={setFlHourFilter}>
            <SelectTrigger data-help="bookings-fl-hour" className={cn(FORM_SELECT_TRIGGER_CLS, "flex-1 min-w-[120px] h-8 text-xs", flHourFilter !== "all" && "border-accent bg-accent/5")}><SelectValue placeholder="Start time" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Start Times</SelectItem>
              {flHourOptions.map(h => <SelectItem key={h} value={h}>{startHourLabel(h)}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={flStatusFilter} onValueChange={(v) => setFlStatusFilter(v as StatusFilter)}>
            <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "flex-1 min-w-[130px] h-8 text-xs", flStatusFilter !== "all" && "border-accent bg-accent/5")}><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="active_only">Active only</SelectItem>
              {statusOptions.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={flSourceFilter} onValueChange={(v) => setFlSourceFilter(v as BookingSourceFilter)}>
            <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "flex-1 min-w-[150px] h-8 text-xs", flSourceFilter !== "all" && "border-accent bg-accent/5")}><SelectValue placeholder="Booking Source" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Bookings</SelectItem>
              {sourceOptions.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )}

      {viewMode === "coach_stats" ? (
        <CoachStatsBody onCoachClick={setCoachDrawerName} />
      ) : bookingsFailed ? (
        <AdminLoadFailed title="Couldn't load the bookings" queries={[bookingsQuery]} />
      ) : isLoading ? (
        <AdminLoading preset="rows" slow />
      ) : viewMode === "by_class" ? (
        <ByClassBody
          classes={byClassFiltered}
          selectedKey={selectedClassKey}
          onSelect={(key) => setSelectedClassKey(key)}
          selectedClass={selectedClass}
          classDetailRows={classDetailRows}
          actionLoading={actionLoading}
          onUpdateStatus={updateBookingStatus}
          onBulkCheckIn={bulkCheckIn}
          onBookMembers={openBookMembers}
          onCancel={openCancelModal}
          formatAttendance={formatAttendancePercent}
          expandedHistoryId={expandedHistoryId}
          onToggleHistory={onToggleHistory}
          resendingId={resendingId}
          onResend={handleResendConfirmation}
          onViewMember={setMemberDrawerUserId}
          remindingScheduleId={remindingScheduleId}
          onSendReminder={handleSendReminder}
          onNoteUpdate={handleNoteUpdate}
          onCoachClick={setCoachDrawerName}
          selectedDay={selectedDay}
          scheduleEditor={scheduleEditor}
        />
      ) : (
        <FullListBody
          rows={sortedFullList}
          classCount={fullListClassCount}
          rangeLabel={formatRangeLabel(range.from, range.to)}
          actionLoading={actionLoading}
          onUpdateStatus={updateBookingStatus}
          onBulkCheckIn={bulkCheckIn}
          onCancel={openCancelModal}
          formatAttendance={formatAttendancePercent}
          expandedHistoryId={expandedHistoryId}
          onToggleHistory={onToggleHistory}
          resendingId={resendingId}
          onResend={handleResendConfirmation}
          onViewMember={setMemberDrawerUserId}
          onNoteUpdate={handleNoteUpdate}
          onCoachClick={setCoachDrawerName}
        />
      )}

      <AdminBookingDialog
        open={!!bookingTarget}
        onOpenChange={(v) => { if (!v) setBookingTarget(null); }}
        initialScheduleId={bookingTarget?.scheduleId}
        initialDate={bookingTarget?.date}
        onBooked={() => refetch()}
      />

      {/* Add / edit / remove a class without leaving Bookings */}
      {scheduleEditor.dialogs}

      <CancelBookingDialog
        target={cancelTarget}
        isAdmin={isAdmin}
        loading={cancelLoading}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancelConfirm}
      />

      <Sheet
        open={memberDrawerUserId !== null}
        onOpenChange={(open) => {
          if (!open) {
            setMemberDrawerUserId(null);
            setMemberDrawerData(null);
            setMemberDrawerError(null);
          }
        }}
      >
        <SheetContent side="right" className="w-full sm:w-96 sm:max-w-none overflow-y-auto p-0 gap-0">
          {/* Accessible label for screen readers (Radix Sheet requires a title) */}
          <SheetTitle className="sr-only">Member details</SheetTitle>
          <SheetDescription className="sr-only">Quick view of the selected member's profile and membership.</SheetDescription>
          {memberDrawerLoading && <AdminLoading preset="detail" />}

          {memberDrawerError && !memberDrawerLoading && (
            <div className="p-4 sm:p-6">
              {/* A read that failed (it has a cause) can be tried again; "Member not found" is an answer. */}
              {memberDrawerError.cause ? (
                <RecoveryBox
                  surface="admin"
                  title={memberDrawerError.error}
                  safety={ADMIN_LOAD_SAFETY}
                  error={memberDrawerError.cause}
                  onRetry={() => setMemberDrawerAttempt((n) => n + 1)}
                />
              ) : (
                <p className="text-sm text-destructive">{memberDrawerError.error}</p>
              )}
            </div>
          )}

          {!memberDrawerLoading && memberDrawerData && (() => {
            const d = memberDrawerData;
            // A coach training as a participant - flagged on their booking rows.
            const drawerIsCoach = bookings.some((b) => b.user_id === memberDrawerUserId && b.is_coach);
            const beltColor = d.belt_rank ? normalizeBelt(d.belt_rank) : null;
            const beltName = beltColor ? `${beltColorName(beltColor)} Belt` : null;
            const stripeLabel = (d.belt_stripes ?? 0) > 0
              ? ` · ${d.belt_stripes} stripe${d.belt_stripes === 1 ? "" : "s"}`
              : "";

            const fmtBookingDate = (iso: string) =>
              parseYmd(iso).toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short" });

            const fmtExpiry = (iso: string) =>
              parseYmd(iso).toLocaleDateString("en-US", { day: "2-digit", month: "short", year: "numeric" });

            const bookingPillColor = (status: string) => {
              const s = toStatus(status);
              if (s === "attended") return "#22c55e";
              if (s === "cancelled" || s === "no_show") return "#ef4444";
              return "#f59e0b";
            };

            return (
              <>
                <div className="p-4 sm:p-6 border-b border-border/50">
                  <div className="flex items-center gap-4">
                    <BeltAvatar
                      imageUrl={d.profile_photo_url ?? undefined}
                      beltRank={d.belt_rank ?? "white"}
                      stripes={d.belt_stripes ?? 0}
                      name={d.full_name ?? undefined}
                      size="md"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <h2 className="text-xl font-black leading-tight truncate">{d.full_name ?? "Member"}</h2>
                        {drawerIsCoach && <CoachChip />}
                        {d.is_child && <ChildChip />}
                      </div>
                      {beltName && (
                        <p className="text-xs text-muted-foreground mt-0.5">{beltName}{stripeLabel}</p>
                      )}
                      <div className="mt-1.5 space-y-0.5">
                        {d.is_child && (
                          <p className="text-xs text-muted-foreground truncate">
                            Guardian:{" "}
                            {d.guardian_name && d.guardian_account_id ? (
                              <RecordLink
                                to={{ type: "member", id: d.guardian_account_id, tab: "family" }}
                                onNavigate={() => setMemberDrawerUserId(null)}
                                className="font-semibold text-foreground"
                              >
                                <span data-help-private>{d.guardian_name}</span>
                              </RecordLink>
                            ) : (
                              <span className="font-semibold text-foreground">{d.guardian_name ?? "—"}</span>
                            )}
                          </p>
                        )}
                        {d.email && <p className="text-xs text-muted-foreground truncate">{d.email}</p>}
                        {d.phone && <p className="text-xs text-muted-foreground">{d.phone}</p>}
                        {d.join_date && (
                          <p className="text-xs text-muted-foreground/60">
                            Joined {new Date(d.join_date).toLocaleDateString("en-US", { day: "numeric", month: "long", year: "numeric" })}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-4 sm:p-6 border-b border-border/50">
                  <p className="text-[10px] font-semibold uppercase tracking-[2.2px] text-muted-foreground/60 mb-3">Membership</p>
                  {d.membership_plan ? (
                    <div className="relative rounded-xl bg-card border border-border p-4 pl-5">
                      <span
                        aria-hidden
                        className="absolute left-0 top-3 bottom-3 w-1 rounded-r"
                        style={{ background: d.membership_status === "active" ? "hsl(var(--accent))" : "hsl(var(--muted-foreground) / 0.4)" }}
                      />
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-sm font-bold leading-tight">{d.membership_plan}</span>
                        <StatusChip
                          tone={d.membership_status === "active" ? "success" : "neutral"}
                          className="text-[10px]"
                        >
                          {d.membership_status}
                        </StatusChip>
                      </div>
                      {d.membership_expires && (
                        <p className={cn("text-xs flex items-center gap-1", d.expiry_warning ? "text-amber-500" : "text-muted-foreground")}>
                          {d.expiry_warning && <AlertTriangle className="h-3 w-3 shrink-0" />}
                          Expires {fmtExpiry(d.membership_expires)}
                        </p>
                      )}
                      {d.sessions_remaining !== null && (
                        <p className="text-xs text-accent mt-1">{d.sessions_remaining} sessions remaining</p>
                      )}
                    </div>
                  ) : drawerIsCoach ? (
                    <p className="text-sm text-muted-foreground">Coach access — trains without a membership</p>
                  ) : (
                    <p className="text-sm text-muted-foreground italic">No active membership</p>
                  )}
                </div>

                <div className="p-4 sm:p-6">
                  <p className="text-[10px] font-semibold uppercase tracking-[2.2px] text-muted-foreground/60 mb-3">Recent Bookings</p>
                  {d.recent_bookings.length === 0 ? (
                    <p className="text-sm text-muted-foreground italic">No recent bookings</p>
                  ) : (
                    <div className="space-y-2">
                      {d.recent_bookings.map((b, i) => {
                        const bColor = resolveColor(b.card_border_color, inferDefaultClassColors(b.class_type, b.class_name).border);
                        // The row opens that session; the drawer closes as the address changes.
                        const session = { type: "session", date: b.booking_date, scheduleId: b.schedule_id } as const;
                        return (
                        <div key={i} className={cn("relative flex items-center justify-between rounded-lg bg-card border border-border px-3 py-2.5 pl-4", resolveRecord(session) && "cursor-pointer")}>
                          <span
                            aria-hidden
                            className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r"
                            style={{ background: bColor }}
                          />
                          <div className="min-w-0 mr-2">
                            <p className="text-sm font-semibold truncate"><RecordRowLink to={session} onNavigate={() => setMemberDrawerUserId(null)}>{b.class_name}</RecordRowLink></p>
                            <p className="text-xs text-muted-foreground">{fmtBookingDate(b.booking_date)}</p>
                          </div>
                          <BookingStatusChip status={b.status} />
                        </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* View Full Profile: a real link; none when the viewer cannot open Member Detail. */}
                {resolveRecord({ type: "member", id: memberPageId(memberDrawerUserId) }) && (
                  <div className="px-6 pb-6">
                    <Link
                      to={resolveRecord({ type: "member", id: memberPageId(memberDrawerUserId) })}
                      onClick={() => setMemberDrawerUserId(null)}
                      className="w-full flex items-center justify-center gap-1.5 text-xs text-muted-foreground hover:text-accent hover:bg-transparent transition-colors py-2"
                    >
                      View Full Profile <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                )}
              </>
            );
          })()}
        </SheetContent>
      </Sheet>

      {/* Coach Quick-View Drawer */}
      <Sheet
        open={coachDrawerName !== null}
        onOpenChange={(open) => {
          if (!open) { setCoachDrawerName(null); setCoachDrawerData(null); setCoachDrawerError(null); }
        }}
      >
        <SheetContent side="right" className="w-full sm:w-96 sm:max-w-none p-0 gap-0 flex flex-col">
          {/* Accessible label for screen readers (Radix Sheet requires a title) */}
          <SheetTitle className="sr-only">Coach details</SheetTitle>
          <SheetDescription className="sr-only">Quick view of the selected coach's profile and schedule.</SheetDescription>
          <div className="flex-1 overflow-y-auto min-h-0 [&::-webkit-scrollbar]:hidden" style={{ scrollbarWidth: "none" }}>
          {coachDrawerLoading && <AdminLoading preset="detail" />}
          {coachDrawerError && !coachDrawerLoading && (
            <div className="p-4 sm:p-6">
              <p className="text-sm text-destructive">{coachDrawerError}</p>
            </div>
          )}
          {!coachDrawerLoading && coachDrawerData && (() => {
            const d = coachDrawerData;
            const beltColor = d.belt_rank ? normalizeBelt(d.belt_rank) : "white";

            const DAYS_LABEL = ["S", "M", "T", "W", "T", "F", "S"];
            const scheduleTimes = [...new Set(coachDrawerSchedule.map(s => s.start_time))].sort();
            const scheduleGrid: Record<string, Record<number, typeof coachDrawerSchedule[0]>> = {};
            coachDrawerSchedule.forEach(s => {
              if (!scheduleGrid[s.start_time]) scheduleGrid[s.start_time] = {};
              scheduleGrid[s.start_time][s.day_of_week] = s;
            });
            const slotColor = (slot: typeof coachDrawerSchedule[0]) =>
              resolveColor(slot.card_border_color, inferDefaultClassColors(slot.class_type, slot.class_name).border);

            const beltHex = BELT_HEX[beltColor];
            const initials = (d.full_name ?? "?").trim().split(/\s+/).filter(Boolean).map((p: string) => p[0]).slice(0, 2).join("").toUpperCase();
            const heroUrl = d.profile_image || d.photo_url;

            return (
              <>
                {/* Hero photo - uses profile_image (rectangular crop), falls back to photo_url */}
                <div className="relative w-full shrink-0" style={{ paddingBottom: "133.33%" }}>
                  <div className="absolute inset-0 overflow-hidden bg-card">
                    {heroUrl ? (
                      <img src={heroUrl} alt={d.full_name} className="absolute inset-0 w-full h-full object-cover object-top" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <span className="text-7xl font-black text-muted-foreground/10">{initials}</span>
                      </div>
                    )}
                  </div>
                  {/* bottom gradient - name overlay */}
                  <div className="absolute inset-0 bg-gradient-to-t from-background via-background/50 to-transparent" />

                  {/* Overlay: belt badge + name + title */}
                  <div className="absolute bottom-0 left-0 right-0 px-6 pb-7">
                    <div className="flex items-center gap-2 mb-2">
                      <BeltStrip rank={beltColor} stripes={0} />
                      <span className="text-[11px] font-black tracking-[0.18em] uppercase" style={{ color: beltHex }}>
                        {beltColorName(beltColor)}
                      </span>
                    </div>
                    <h2 className="text-2xl font-black leading-tight text-foreground">{d.full_name}</h2>
                    {(d.title || d.experience_years != null) && (
                      <p className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground/70 mt-1 font-semibold">
                        {[d.title, d.experience_years != null ? `Since ${new Date().getFullYear() - d.experience_years}` : null].filter(Boolean).join(" · ")}
                      </p>
                    )}
                  </div>
                </div>

                <div className="p-4 sm:p-6 border-b border-border/50">
                  <p className="text-[10px] font-semibold uppercase tracking-[2.2px] text-muted-foreground/60 mb-3">Today's Classes</p>
                  {coachDrawerTodayLoading ? (
                    <AdminLoading preset="lines" />
                  ) : coachDrawerToday.length === 0 ? (
                    <p className="text-sm text-muted-foreground/50">No classes scheduled today.</p>
                  ) : (
                    <div className="space-y-2">
                      {coachDrawerToday.map(({ slot, kind }, i) => {
                        const c = resolveColor(slot.card_border_color, inferDefaultClassColors(slot.class_type, slot.class_name).border);
                        return (
                          <div key={i} className="relative rounded-lg bg-card border border-border px-3 py-2.5 pl-4">
                            <span aria-hidden className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r" style={{ background: c }} />
                            <p className={cn("text-sm font-semibold truncate", kind === "cancelled" && "line-through text-muted-foreground")}>{slot.class_name}</p>
                            <p className="text-xs text-muted-foreground">
                              {slot.start_time?.slice(0, 5)}
                              {kind !== "weekly" && ` · ${UPCOMING_KIND_LABEL[kind]}`}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="p-4 sm:p-6 border-b border-border/50">
                  <p className="text-[10px] font-semibold uppercase tracking-[2.2px] text-muted-foreground/60 mb-3">Previous Classes</p>
                  {coachDrawerPrevLoading ? (
                    <AdminLoading preset="lines" />
                  ) : coachDrawerPrevClasses.length === 0 ? (
                    <p className="text-sm text-muted-foreground/50">No previous classes found.</p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {coachDrawerPrevClasses.map((cls, i) => {
                        const cColor = resolveColor(cls.card_border_color, inferDefaultClassColors(cls.class_type, cls.class_name).border);
                        const session = { type: "session", date: cls.booking_date, scheduleId: cls.schedule_id } as const;
                        return (
                        <div key={i} className={cn("relative rounded-lg bg-card border border-border/50 px-3 py-2.5 pl-4", resolveRecord(session) && "cursor-pointer")}>
                          <span aria-hidden className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r" style={{ background: cColor }} />
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold truncate"><RecordRowLink to={session} onNavigate={() => setCoachDrawerName(null)}>{cls.class_name}</RecordRowLink></p>
                              <p className="text-xs text-muted-foreground mt-0.5">{formatHeaderDate(cls.booking_date)}{cls.class_time ? ` · ${cls.class_time}` : ""}</p>
                            </div>
                            <div className="text-right shrink-0">
                              <p className="text-xs font-semibold">{cls.attended_count}<span className="text-muted-foreground/50">/{cls.total_count}</span></p>
                              <p className="text-[10px] text-muted-foreground/50">attended</p>
                            </div>
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {d.specializations && d.specializations.length > 0 && (
                  <div className="p-4 sm:p-6 border-b border-border/50">
                    <p className="text-[10px] font-semibold uppercase tracking-[2.2px] text-muted-foreground/60 mb-3">Specializations</p>
                    <div className="flex flex-wrap gap-2">
                      {d.specializations.map((s, i) => (
                        <span key={i} className="rounded-full bg-accent/10 text-accent text-xs font-medium px-2.5 py-0.5">{s}</span>
                      ))}
                    </div>
                  </div>
                )}

                {(coachDrawerSchedule.length > 0 || coachDrawerScheduleLoading) && (
                  <div className="p-4 sm:p-6 border-b border-border/50">
                    <p className="text-[10px] font-semibold uppercase tracking-[2.2px] text-muted-foreground/60 mb-3">Weekly Schedule</p>
                    {coachDrawerScheduleLoading ? (
                      <AdminLoading preset="lines" />
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-[10px] border-separate border-spacing-y-0.5">
                          <thead>
                            <tr>
                              <th className="text-left font-semibold text-muted-foreground/40 pr-3 pb-2 w-12">TIME</th>
                              {DAYS_LABEL.map((dl, i) => (
                                <th key={i} className="font-black text-center pb-2 w-8 text-muted-foreground">{dl}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {scheduleTimes.map(t => (
                              <tr key={t}>
                                <td className="text-muted-foreground/40 pr-3 py-1">{t}</td>
                                {[0, 1, 2, 3, 4, 5, 6].map(day => (
                                  <td key={day} className="text-center py-1">
                                    {scheduleGrid[t]?.[day] ? (() => {
                                      const s = scheduleGrid[t][day];
                                      const c = slotColor(s);
                                      return (
                                        <span
                                          className="inline-block rounded font-semibold px-1 text-[9px] max-w-[28px] truncate"
                                          style={{ background: c + "26", color: c }}
                                          title={s.class_name}
                                        >
                                          {s.class_name.slice(0, 4).toUpperCase()}
                                        </span>
                                      );
                                    })() : (
                                      <span className="text-muted-foreground/20">·</span>
                                    )}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                <div className="px-6 pb-6 pt-2 flex flex-row gap-2">
                  {/* No coach page to open (no id resolved, or a moderator without Coaches): no button. */}
                  {resolveRecord({ type: "coach", id: coachDrawerData?.id }) && (
                    <Link
                      to={resolveRecord({ type: "coach", id: coachDrawerData?.id })}
                      onClick={() => setCoachDrawerName(null)}
                      className="flex-1 flex items-center justify-center gap-1.5 text-xs text-muted-foreground hover:text-accent transition-colors py-2"
                    >
                      Coach Detail <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => { setCoachDrawerName(null); navigate("/admin/classes/schedule"); }}
                    className="flex-1 flex items-center justify-center gap-1.5 text-xs text-muted-foreground hover:text-accent transition-colors py-2"
                  >
                    Full Schedule <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </>
            );
          })()}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

const EVENT_LABELS: Record<string, string> = {
  created: "Booking created",
  checked_in: "Checked in",
  marked_absent: "Marked absent",
  cancelled: "Cancelled",
  undo: "Status reversed",
  walk_in: "Walk-in check-in",
  promoted_from_waitlist: "Promoted from waitlist",
  resend_confirmation: "Confirmation resent",
  class_reminder: "Class reminder sent",
  note_updated: "Note updated",
};

function BookingSourceChart({
  data,
}: {
  data: { name: string; value: number; color: string }[];
}) {
  const total = data.reduce((s, d) => s + d.value, 0);
  if (total === 0) return null;

  return (
    <div className="bg-card p-4 rounded-xl transition-colors duration-200">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2">
          <span className="w-1 h-4 rounded-full bg-accent" aria-hidden />
          <span className="text-sm font-semibold uppercase tracking-wide">Booking Source</span>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {data.map((d) => (
            <span key={d.name} className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: d.color }} />
              {d.name} <span className="font-semibold text-foreground">{d.value}</span> · {Math.round((d.value / total) * 100)}%
            </span>
          ))}
        </div>
      </div>
      <div className="flex h-3 w-full rounded-full overflow-hidden gap-px">
        {data.map((d) =>
          d.value > 0 ? (
            <div
              key={d.name}
              style={{ width: `${(d.value / total) * 100}%`, background: d.color }}
              title={`${d.name}: ${d.value} (${Math.round((d.value / total) * 100)}%)`}
            />
          ) : null
        )}
      </div>
    </div>
  );
}

function formatEventTime(ts: string): string {
  const d = new Date(ts);
  const isToday = d.toDateString() === new Date().toDateString();
  const timeStr = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
  if (isToday) return `Today ${timeStr}`;
  return `${d.toLocaleDateString("en-US", { day: "numeric", month: "short" })} ${timeStr}`;
}

function EventTypeIcon({ eventType }: { eventType: string }) {
  const cls = "h-3.5 w-3.5 flex-shrink-0";
  switch (eventType) {
    case "checked_in":             return <CheckCircle2 className={cn(cls, "text-green-500")} />;
    case "marked_absent":          return <XCircle className={cn(cls, "text-red-500")} />;
    case "cancelled":              return <Ban className={cn(cls, "text-muted-foreground")} />;
    case "undo":                   return <RotateCcw className={cn(cls, "text-blue-400")} />;
    case "walk_in":                return <LogIn className={cn(cls, "text-accent")} />;
    case "promoted_from_waitlist": return <ArrowUp className={cn(cls, "text-amber-500")} />;
    case "created":                return <PlusCircle className={cn(cls, "text-accent")} />;
    case "resend_confirmation":    return <Send className={cn(cls, "text-muted-foreground")} />;
    case "class_reminder":         return <Bell className={cn(cls, "text-muted-foreground")} />;
    case "note_updated":           return <StickyNote className={cn(cls, "text-muted-foreground")} />;
    default:                       return <History className={cn(cls, "text-muted-foreground")} />;
  }
}

/**
 * Every step of one booking, oldest first: a re-book reads Booked → Cancelled → Booked on the same
 * row. The row keeps only its last cancel's late flag, so that one cancel carries the
 * **Late Cancel** label here - also after a re-book, when the Status column no longer shows it.
 */
function BookingHistoryTimeline({
  events,
  notifications,
  lastCancelLate,
}: {
  events: BookingEvent[];
  notifications: BookingNotification[];
  lastCancelLate: boolean;
}) {
  if (events.length === 0) {
    return <p className="px-6 py-3 text-xs text-muted-foreground italic">No history yet.</p>;
  }
  const lateEventId = lastCancelLate ? events.filter((ev) => ev.event_type === "cancelled").at(-1)?.id : undefined;
  return (
    <div className="px-6 py-3 space-y-2.5">
      {events.map((ev) => (
        <div key={ev.id} className="flex items-start gap-2.5">
          <div className="mt-0.5 flex-shrink-0">
            <EventTypeIcon eventType={ev.event_type} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-xs font-medium">
                {EVENT_LABELS[ev.event_type] ?? ev.event_type}
              </span>
              {ev.from_status && ev.to_status && (
                <span className="text-[10px] text-muted-foreground">
                  {ev.from_status} → {ev.to_status}
                </span>
              )}
              {ev.id === lateEventId && (
                <Badge variant="outline" className="text-[10px] border-orange-500/30 text-orange-600 bg-orange-500/10">
                  Late Cancel
                </Badge>
              )}
              <span className="ml-auto whitespace-nowrap text-[10px] text-muted-foreground">
                {ev.actor_name} · {formatEventTime(ev.created_at)}
              </span>
            </div>
            {ev.note && (
              <p className="mt-0.5 text-[11px] text-muted-foreground italic">{ev.note}</p>
            )}
          </div>
        </div>
      ))}
      {notifications.length > 0 && (
        <div className="mt-1 pt-3 border-t border-border/50">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-2">
            Notifications sent
          </p>
          <div className="space-y-2">
            {notifications.map((n) => (
              <div key={n.id} className="flex items-start gap-2 text-xs">
                <Bell className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <span className="font-medium">{n.title}</span>
                  <span className="text-muted-foreground"> — {n.message}</span>
                  <div className="text-[10px] text-muted-foreground/60 mt-0.5">
                    {formatEventTime(n.created_at)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ByClassBody({
  classes,
  selectedKey,
  onSelect,
  selectedClass,
  classDetailRows,
  actionLoading,
  onUpdateStatus,
  onBulkCheckIn,
  onBookMembers,
  onCancel,
  formatAttendance,
  expandedHistoryId,
  onToggleHistory,
  resendingId,
  onResend,
  onViewMember,
  remindingScheduleId,
  onSendReminder,
  onNoteUpdate,
  onCoachClick,
  selectedDay,
  scheduleEditor,
}: {
  classes: ClassGroup[];
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
  selectedClass: ClassGroup | null;
  classDetailRows: BookingRow[];
  actionLoading: string | null;
  onUpdateStatus: (booking: BookingRow, next: "attended" | "no_show" | "confirmed") => void;
  onBulkCheckIn: (bookingIds: string[]) => Promise<void>;
  onBookMembers: (group: ClassGroup) => void;
  onCancel: (booking: BookingRow) => void;
  formatAttendance: (userId: string) => { percent: string; fraction: string; raw: number };
  expandedHistoryId: string | null;
  onToggleHistory: (id: string) => void;
  resendingId: string | null;
  onResend: (bookingId: string) => void;
  onViewMember: (userId: string) => void;
  remindingScheduleId: string | null;
  onSendReminder: (scheduleId: string, occurrenceDate: string) => void;
  onNoteUpdate: (bookingId: string, note: string) => void;
  onCoachClick: (name: string) => void;
  selectedDay: string;
  scheduleEditor: BookingScheduleEditor;
}) {
  // Ticks so a card's In progress / Ended chip follows the clock while the page stays open.
  const now = useNowTick();
  const todayIso = formatYmd(now);
  const canAddClass = scheduleEditor.canAdd(selectedDay);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  // Session photos per card (keys match ClassGroup.key: `${date}__${schedule}` / `${date}__class__…`).
  const { data: photoCounts } = useSessionPhotoCounts(selectedDay || null, selectedDay || null);


  /** Ended = the session's end time has passed; until then members can still be booked in. */
  const isGroupEnded = (group: ClassGroup): boolean => {
    if (group.occurrence_date < todayIso) return true;
    if (group.occurrence_date > todayIso) return false;
    const endPart = group.class_time?.split(" - ")[1]?.trim();
    if (!endPart) return false;
    const [h, m] = endPart.split(":").map(Number);
    if (isNaN(h) || isNaN(m)) return false;
    return nowMinutes >= h * 60 + m;
  };

  /** A card action first opens that class on the right, then runs. */
  const runCardAction = (event: React.MouseEvent, group: ClassGroup, action: (group: ClassGroup) => void) => {
    event.stopPropagation();
    onSelect(group.key);
    action(group);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-4 items-start">
      <div data-help="bookings-class-list" className="bg-muted/30 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between bg-muted/50 border-b border-accent/20 p-3">
          <div className="flex items-center gap-2">
            <span className="w-1 h-4 rounded-full bg-accent" aria-hidden />
            <span className="text-sm font-semibold uppercase tracking-wide">Schedule · {classes.length}</span>
          </div>
          {canAddClass && (
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  data-help="bookings-add-class"
                  onClick={() => scheduleEditor.openAdd(selectedDay)}
                  aria-label="Add a class on this day"
                  className="rounded-xl bg-card border border-border p-1.5 hover:border-accent/50 transition-colors"
                >
                  <Plus className="w-4 h-4 text-foreground" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Add a class on this day</TooltipContent>
            </Tooltip>
          )}
        </div>

        <div className="p-2 space-y-2 max-h-[600px] overflow-y-auto scrollbar-hide">
          {classes.length === 0 ? (
            <div className="px-3 py-12 text-center space-y-3">
              <p className="text-sm text-muted-foreground">No classes for selected filters.</p>
              {canAddClass && (
                <button
                  type="button"
                  onClick={() => scheduleEditor.openAdd(selectedDay)}
                  className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors"
                >
                  + Add Class
                </button>
              )}
            </div>
          ) : (
            classes.map((group) => {
              const isSelected = selectedKey === group.key;
              const capacityLabel = classGroupCapacityLabel(classGroupCapacity(group));
              const specialLine = classGroupSpecialLine(group);
              // A running class stays bright with its chip; only a finished one is dimmed.
              const timing = classGroupTiming(group.occurrence_date, group.class_time);
              const isCancelledCard = scheduleEditor.isCancelled(group);
              const canEditCard = scheduleEditor.canEdit(group);
              const canRemoveCard = scheduleEditor.canRemove(group);
              const canBookCard = !isGroupEnded(group) && !!group.schedule_id && !!group.class_id;
              const hasCardActions = canEditCard || canRemoveCard || canBookCard;
              return (
                <div key={group.key} className="relative">
                <button
                  type="button"
                  data-help="bookings-class-card"
                  data-help-current={isSelected ? "" : undefined}
                  onClick={() => onSelect(group.key)}
                  className={cn(
                    "relative w-full cursor-pointer rounded-lg border p-3 pl-5 text-left transition-colors",
                    isSelected ? "border" : "bg-card border-border hover:[border-color:var(--card-color)]",
                    timing === "ended" && !isSelected ? "opacity-50 hover:opacity-70" : ""
                  )}
                  style={isSelected ? {
                    borderColor: group.borderColor,
                    backgroundColor: group.borderColor + "1a",
                  } : { "--card-color": group.borderColor } as React.CSSProperties}
                >
                  <span
                    aria-hidden
                    className="absolute left-0 top-2 h-[calc(100%-1rem)] w-1 rounded-r"
                    style={{ backgroundColor: group.borderColor }}
                  />
                  {/* Taller when the action buttons sit beside it, so they never cover the class name. */}
                  <p className={cn("text-[10px] uppercase tracking-wider text-muted-foreground", hasCardActions && "min-h-[22px]")}>
                    {formatClassTime(group.class_time)}
                  </p>
                  <p className="mt-1 text-sm font-bold flex items-center gap-1.5 min-w-0">
                    <span className="truncate min-w-0">{classGroupHeading(group)}</span>
                    {group.special && <SpecialClassTag label={group.special.label} />}
                    <TrainingFormatBadge format={inferTrainingFormat(group.class_type)} />
                  </p>
                  {specialLine && <p className="mt-0.5 text-[11px] text-muted-foreground truncate">{specialLine}</p>}
                  <p className="mt-0.5 text-xs text-muted-foreground truncate">
                    <CoachNameLink coachName={group.coach_name || "—"} onCoachClick={onCoachClick} className="text-xs text-muted-foreground" />
                  </p>

                  <div className="mt-2 flex items-center justify-between gap-2">
                    <Badge
                      variant="outline"
                      className={cn(
                        "text-[10px]",
                        group.booked > 0
                          ? "bg-accent/10 text-accent border-accent/30"
                          : "bg-transparent text-muted-foreground border-border"
                      )}
                    >
                      {group.booked} booked
                    </Badge>
                    <div className="flex items-center gap-1.5">
                      {(photoCounts?.get(group.key) ?? 0) > 0 && (
                        <span className="flex items-center gap-0.5 text-[10px] font-semibold text-muted-foreground" title="Session photos">
                          <Camera className="h-3 w-3" />{photoCounts?.get(group.key)}
                        </span>
                      )}
                      {group.pendingCount > 0 && (
                        <Badge variant="outline" className="text-[10px] bg-amber-500/10 text-amber-600 border-amber-500/30">
                          {group.pendingCount} pending
                        </Badge>
                      )}
                      <ClassGroupStatusChip timing={timing} cancelled={isCancelledCard} />
                    </div>
                  </div>

                  {capacityLabel ? (
                    <p className="mt-2 text-[10px] text-muted-foreground italic">
                      {capacityLabel}
                    </p>
                  ) : (
                    <div className="mt-2 flex items-center gap-2">
                      <div className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${Math.min(group.fillRate, 100)}%`, backgroundColor: group.dotColor }}
                        />
                      </div>
                      <span className="text-[10px] text-muted-foreground">
                        {group.booked}/{group.capacity || "—"}
                      </span>
                    </div>
                  )}
                </button>
                {hasCardActions && (
                  <div data-help="bookings-card-actions" className="absolute right-2 top-1.5 flex items-center gap-1">
                    {canEditCard && (
                      <Tooltip delayDuration={0}>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            data-help="bookings-card-edit"
                            onClick={(e) => runCardAction(e, group, scheduleEditor.openEdit)}
                            aria-label={`Edit ${group.class_name}`}
                            className="rounded-xl bg-card border border-border p-1.5 text-foreground hover:border-accent/50 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent side="top">Edit class</TooltipContent>
                      </Tooltip>
                    )}
                    {canRemoveCard && (
                      <Tooltip delayDuration={0}>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            data-help="bookings-card-remove"
                            onClick={(e) => runCardAction(e, group, scheduleEditor.requestRemove)}
                            aria-label={`${scheduleEditor.isCancelled(group) ? RESTORE_OR_DELETE_CLASS_LABEL : CANCEL_OR_DELETE_CLASS_LABEL}: ${group.class_name}`}
                            className="rounded-xl bg-card border border-destructive/50 p-1.5 text-destructive hover:bg-destructive hover:text-destructive-foreground hover:border-destructive transition-colors"
                          >
                            <CalendarX className="w-3.5 h-3.5" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent side="top">{scheduleEditor.isCancelled(group) ? RESTORE_OR_DELETE_CLASS_LABEL : CANCEL_OR_DELETE_CLASS_LABEL}</TooltipContent>
                      </Tooltip>
                    )}
                    {canBookCard && (
                      <Tooltip delayDuration={0}>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            data-help="bookings-card-book"
                            onClick={(e) => runCardAction(e, group, onBookMembers)}
                            aria-label={`New booking for ${group.class_name}`}
                            className="rounded-xl bg-accent border border-accent p-1.5 text-background hover:bg-accent/90 transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent side="top">New booking</TooltipContent>
                      </Tooltip>
                    )}
                  </div>
                )}
                </div>
              );
            })
          )}
        </div>
      </div>

      <div data-help="bookings-class-detail" className="bg-muted/30 rounded-xl overflow-hidden">
        {!selectedClass ? (
          <div className="flex flex-col items-center justify-center py-20 px-6 text-center">
            <Calendar className="mb-3 h-12 w-12 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">Select a class to view bookings.</p>
          </div>
        ) : (
          <ClassDetail
            group={selectedClass}
            rows={classDetailRows}
            actionLoading={actionLoading}
            onUpdateStatus={onUpdateStatus}
            onBulkCheckIn={onBulkCheckIn}
            onBookMembers={onBookMembers}
            onCancel={onCancel}
            formatAttendance={formatAttendance}
            expandedHistoryId={expandedHistoryId}
            onToggleHistory={onToggleHistory}
            resendingId={resendingId}
            onResend={onResend}
            onViewMember={onViewMember}
            onNoteUpdate={onNoteUpdate}
            remindingScheduleId={remindingScheduleId}
            onSendReminder={onSendReminder}
            onCoachClick={onCoachClick}
            scheduleEditor={scheduleEditor}
          />
        )}
      </div>
    </div>
  );
}

/** A Bookings class's state: Cancelled outranks the clock; an upcoming class has no chip. */
function ClassGroupStatusChip({ timing, cancelled }: { timing: SessionTiming; cancelled: boolean }) {
  if (cancelled) return <SessionStatusChip tone="cancelled" label={cancelledSlotBadge(true)} />;
  if (timing === "upcoming") return null;
  return <SessionStatusChip tone={timing === "in_progress" ? "live" : "ended"} label={SESSION_TIMING_LABEL[timing]} />;
}

/**
 * A special class's label ("Class Takeover", "Seminar") in the Schedule Manager's orange tag
 * (`SPECIAL_CLASS_TAG_CLS`) - a kind of session, not a status.
 */
function SpecialClassTag({ label, size = "sm" }: { label: string; size?: "sm" | "md" }) {
  return (
    <span
      className={cn(
        "shrink-0 rounded-sm font-bold uppercase tracking-wide",
        size === "md" ? "px-2 py-0.5 text-[10px] leading-none" : "px-1 text-[9px] leading-[14px]",
        SPECIAL_CLASS_TAG_CLS,
      )}
    >
      {label}
    </span>
  );
}

function ClassDetail({
  group,
  rows,
  actionLoading,
  onUpdateStatus,
  onBulkCheckIn,
  onBookMembers,
  onCancel,
  formatAttendance,
  expandedHistoryId,
  onToggleHistory,
  resendingId,
  onResend,
  onViewMember,
  remindingScheduleId,
  onSendReminder,
  onNoteUpdate,
  onCoachClick,
  scheduleEditor,
}: {
  group: ClassGroup;
  rows: BookingRow[];
  actionLoading: string | null;
  onUpdateStatus: (booking: BookingRow, next: "attended" | "no_show" | "confirmed") => void;
  onBulkCheckIn: (bookingIds: string[]) => Promise<void>;
  onBookMembers: (group: ClassGroup) => void;
  onCancel: (booking: BookingRow) => void;
  formatAttendance: (userId: string) => { percent: string; fraction: string; raw: number };
  expandedHistoryId: string | null;
  onToggleHistory: (id: string) => void;
  resendingId: string | null;
  onResend: (bookingId: string) => void;
  onViewMember: (userId: string) => void;
  remindingScheduleId: string | null;
  onSendReminder: (scheduleId: string, occurrenceDate: string) => void;
  onNoteUpdate: (bookingId: string, note: string) => void;
  onCoachClick: (name: string) => void;
  scheduleEditor: BookingScheduleEditor;
}) {
  // Open Mat and a class with no limit have no fill bar; only an Open Mat is called one.
  const noCapacityLimit = classGroupCapacity(group) !== "limited";
  const specialLine = classGroupSpecialLine(group);
  const canEditSession = scheduleEditor.canEdit(group);
  const canRemoveSession = scheduleEditor.canRemove(group);
  const fill = noCapacityLimit ? 0 : Math.min(group.fillRate, 100);

  const isClassPast = (() => {
    const todayIso = todayJakartaYmd();
    if (group.occurrence_date < todayIso) return true;
    if (group.occurrence_date > todayIso) return false;
    const endPart = group.class_time?.split(" - ")[1]?.trim();
    if (!endPart) return false;
    const [h, m] = endPart.split(":").map(Number);
    if (isNaN(h) || isNaN(m)) return false;
    // Jakarta time, never the device's clock (a device in UTC is hours behind WIB).
    return nowJakartaMinutes() >= h * 60 + m;
  })();

  const isToday = group.occurrence_date === todayJakartaYmd();
  const sessionCheckInOpen = adminCheckInOpen(group.occurrence_date, group.class_time);

  const [cdSortCol, setCdSortCol] = useState<string | null>(null);
  const [cdSortDir, setCdSortDir] = useState<SortDir>("asc");
  const [cdPage, setCdPage] = useState(1);
  const [cdRowsPerPage, setCdRowsPerPage] = useState(10);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isBulkLoading, setIsBulkLoading] = useState(false);
  const [cdHistoryCache, setCdHistoryCache] = useState<Record<string, BookingEvent[]>>({});
  const [cdNotifCache, setCdNotifCache] = useState<Record<string, BookingNotification[]>>({});
  const [cdHistoryLoadingId, setCdHistoryLoadingId] = useState<string | null>(null);
  const cdHistoryFetchingRef = useRef<Set<string>>(new Set());

  const { user, isModerator, managedAdminPermissions } = useAuthContext();
  const navigate = useNavigate();
  const coachUnassigned = (group.coach_name || "").trim() === "Unassigned";
  const canOpenSchedule = canAccessAdminPath("/admin/classes/schedule", {
    isModerator,
    permissions: managedAdminPermissions,
  });
  const [noteTarget, setNoteTarget] = useState<{ id: string; note: string } | null>(null);
  const [noteSaving, setNoteSaving] = useState(false);

  const handleSaveNote = async () => {
    if (!noteTarget) return;
    setNoteSaving(true);
    const result = await updateBookingNote(noteTarget.id, noteTarget.note, user?.id ?? "");
    setNoteSaving(false);
    if ("error" in result) {
      showFailureToast({ title: "Couldn't save the note", error: failureOf(result) });
    } else {
      toast({ title: "Note saved" });
      onNoteUpdate(noteTarget.id, noteTarget.note);
      setNoteTarget(null);
    }
  };

  useEffect(() => { setCdPage(1); setSelectedIds(new Set()); }, [rows]);
  useEffect(() => { setCdPage(1); }, [cdSortCol, cdSortDir]);

  useEffect(() => {
    const id = expandedHistoryId;
    if (!id || id in cdHistoryCache || cdHistoryFetchingRef.current.has(id)) return;
    cdHistoryFetchingRef.current.add(id);
    setCdHistoryLoadingId(id);
    getBookingEvents(id).then(async (result) => {
      cdHistoryFetchingRef.current.delete(id);
      setCdHistoryLoadingId((prev) => (prev === id ? null : prev));
      const events = "data" in result ? result.data : [];
      setCdHistoryCache((prev) => ({ ...prev, [id]: events }));
      if (events.length > 0) {
        const userId = rows.find((r) => r.id === id)?.user_id;
        if (userId) {
          const from = new Date(new Date(events[0].created_at).getTime() - 5000).toISOString();
          const to = new Date(new Date(events[events.length - 1].created_at).getTime() + 60000).toISOString();
          const notifResult = await getBookingNotifications(userId, from, to);
          setCdNotifCache((prev) => ({ ...prev, [id]: "data" in notifResult ? notifResult.data : [] }));
        }
      }
    });
  }, [expandedHistoryId]);

  const handleCdSort = (col: string) => {
    if (cdSortCol === col) setCdSortDir(d => d === "asc" ? "desc" : "asc");
    else { setCdSortCol(col); setCdSortDir("asc"); }
  };

  const sortedRows = useMemo(() => {
    if (!cdSortCol) return rows;
    return [...rows].sort((a, b) => {
      let cmp = 0;
      if (cdSortCol === "member") cmp = a.user_name.localeCompare(b.user_name);
      else if (cdSortCol === "coach") cmp = (a.coach_name || "").localeCompare(b.coach_name || "");
      else if (cdSortCol === "source") cmp = (a.is_manual ? 1 : 0) - (b.is_manual ? 1 : 0);
      else if (cdSortCol === "belt") cmp = (BELT_SORT_ORDER[beltKey(a.user_belt_rank)] ?? 5) - (BELT_SORT_ORDER[beltKey(b.user_belt_rank)] ?? 5);
      else if (cdSortCol === "status") cmp = (STATUS_SORT_ORDER[statusBucket(a.status)] ?? 3) - (STATUS_SORT_ORDER[statusBucket(b.status)] ?? 3);
      else if (cdSortCol === "att") {
        cmp = formatAttendance(a.user_id).raw - formatAttendance(b.user_id).raw;
      }
      return cdSortDir === "asc" ? cmp : -cmp;
    });
  }, [rows, cdSortCol, cdSortDir, formatAttendance]);

  const cdTotalItems = sortedRows.length;
  const cdTotalPages = Math.max(1, Math.ceil(cdTotalItems / cdRowsPerPage));
  const cdSafePage = Math.min(cdPage, cdTotalPages);
  const cdPageStart = (cdSafePage - 1) * cdRowsPerPage;
  const pagedRows = sortedRows.slice(cdPageStart, cdPageStart + cdRowsPerPage);

  const confirmedOnPage = pagedRows.filter(r => toStatus(r.status) === "confirmed" && adminCheckInOpen(r.booking_date, r.class_time));
  const allPageConfirmedSelected = confirmedOnPage.length > 0 && confirmedOnPage.every(r => selectedIds.has(r.id));
  const somePageSelected = confirmedOnPage.some(r => selectedIds.has(r.id));

  const toggleRow = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleAllOnPage = () => {
    if (allPageConfirmedSelected) {
      setSelectedIds(prev => { const next = new Set(prev); confirmedOnPage.forEach(r => next.delete(r.id)); return next; });
    } else {
      setSelectedIds(prev => { const next = new Set(prev); confirmedOnPage.forEach(r => next.add(r.id)); return next; });
    }
  };

  const handleBulkCheckIn = async () => {
    setIsBulkLoading(true);
    await onBulkCheckIn(Array.from(selectedIds));
    setIsBulkLoading(false);
    setSelectedIds(new Set());
  };

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3 bg-muted/50 border-b border-accent/20 p-4">
        <div className="min-w-0">
          <h2 className="text-2xl font-semibold flex items-center gap-2 min-w-0">
            <span className="truncate min-w-0">{classGroupHeading(group)}</span>
            {group.special && <SpecialClassTag label={group.special.label} size="md" />}
            <TrainingFormatBadge format={inferTrainingFormat(group.class_type)} className="text-[10px] px-2 py-0.5" />
          </h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            {specialLine && <span>{specialLine}</span>}
            <span className="inline-flex items-center gap-1.5">
              <Clock3 className="h-3.5 w-3.5" />
              {formatClassTime(group.class_time)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5" />
              <CoachNameLink coachName={group.coach_name || "—"} onCoachClick={onCoachClick} />
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5" />
              {formatHeaderDate(group.occurrence_date)}
            </span>
            <ClassGroupStatusChip
              timing={classGroupTiming(group.occurrence_date, group.class_time)}
              cancelled={scheduleEditor.isCancelled(group)}
            />
          </div>
        </div>
        <div className="flex items-center gap-2">
          {canEditSession && (
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  data-help="bookings-edit-class"
                  onClick={() => scheduleEditor.openEdit(group)}
                  aria-label="Edit class"
                  className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
                >
                  <Pencil className="w-4 h-4 text-foreground" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Edit class (this date or every week)</TooltipContent>
            </Tooltip>
          )}
          {canRemoveSession && (
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  data-help="bookings-remove-class"
                  onClick={() => scheduleEditor.requestRemove(group)}
                  aria-label={scheduleEditor.isCancelled(group) ? RESTORE_OR_DELETE_CLASS_LABEL : CANCEL_OR_DELETE_CLASS_LABEL}
                  className="rounded-xl bg-card border border-destructive/50 p-2 text-destructive hover:bg-destructive hover:text-destructive-foreground hover:border-destructive transition-colors"
                >
                  <CalendarX className="w-4 h-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{scheduleEditor.isCancelled(group) ? "Restore this date or delete every week" : "Cancel this date or delete every week"}</TooltipContent>
            </Tooltip>
          )}
          {!isClassPast && group.booked > 0 && !!group.schedule_id && (
            <button
              type="button"
              disabled={remindingScheduleId === group.schedule_id}
              onClick={() => onSendReminder(group.schedule_id!, group.occurrence_date)}
              aria-label="Send reminder"
              data-help="bookings-send-reminder"
              className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none"
            >
              {remindingScheduleId === group.schedule_id
                ? <Loader2 className="w-4 h-4 text-foreground animate-spin" />
                : <Bell className="w-4 h-4 text-foreground" />}
            </button>
          )}
          {!isClassPast && (
            <button
              type="button"
              data-help="bookings-new-booking"
              onClick={() => onBookMembers(group)}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2"
            >
              <span className="text-xl leading-none">+</span>New Booking
            </button>
          )}
        </div>
      </div>

      {/* Unassigned-coach reminder */}
      {coachUnassigned && !isClassPast && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/30 bg-amber-500/10 px-4 py-3">
          <p className="flex items-center gap-2 text-xs text-amber-500">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              <span className="font-semibold">No coach assigned.</span>{" "}
              {canEditSession ? "Assign a coach to this session." : "Assign a coach to this session in Schedule."}
            </span>
          </p>
          {canOpenSchedule && (
            <button
              type="button"
              data-help="bookings-assign-coach"
              onClick={() => (canEditSession ? scheduleEditor.openEdit(group) : navigate("/admin/classes/schedule"))}
              className="rounded-xl border border-amber-500/50 bg-card px-3 py-1.5 text-xs font-semibold text-amber-500 hover:bg-amber-500 hover:text-background hover:border-amber-500 transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              Assign Coach <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      <div className="flex items-center gap-3 bg-muted/20 border-b border-accent/10 px-4 py-3">
        <p className="text-xs font-medium text-muted-foreground whitespace-nowrap">
          Attendance
        </p>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full" style={{ width: `${fill}%`, backgroundColor: group.dotColor }} />
        </div>
        <p className="text-xs text-muted-foreground whitespace-nowrap">
          {classGroupAttendanceLine(group)}
        </p>
      </div>

      {!sessionCheckInOpen && rows.some(r => toStatus(r.status) === "confirmed") && (
        <p className="border-b border-accent/10 px-4 py-2 text-xs text-muted-foreground">
          {adminCheckInOpensLine(group.occurrence_date, group.class_time)}.
        </p>
      )}

      {selectedIds.size > 0 && (
        <div data-help="bookings-bulk-bar" className="flex items-center gap-3 bg-accent/10 border-b border-accent/30 px-4 py-2">
          <span className="text-xs font-semibold text-accent">{selectedIds.size} selected</span>
          <Button
            type="button"
            size="sm"
            disabled={isBulkLoading}
            onClick={handleBulkCheckIn}
            className="h-7 text-xs"
          >
            {isBulkLoading ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />}
            Check In Selected
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isBulkLoading}
            onClick={() => setSelectedIds(new Set())}
            className="h-7 text-xs text-muted-foreground"
          >
            Clear
          </Button>
        </div>
      )}

      {rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 py-20 px-6 text-center">
          <Users className="h-12 w-12 text-muted-foreground/40" />
          <p className="text-sm text-muted-foreground">
            0 booked / {noCapacityLimit ? "—" : group.capacity} slots
          </p>
        </div>
      ) : (
        <div data-help="bookings-member-table" className="overflow-x-auto">
          <table className="w-full min-w-[700px]">
            <thead className="bg-muted/50">
              <tr className="border-b border-accent/20">
                <th className="p-2.5 w-[4%]">
                  <Checkbox
                    checked={allPageConfirmedSelected}
                    data-indeterminate={!allPageConfirmedSelected && somePageSelected}
                    onCheckedChange={toggleAllOnPage}
                    disabled={confirmedOnPage.length === 0}
                    aria-label="Select all confirmed on this page"
                    data-help="bookings-select-all"
                  />
                </th>
                <th className="text-left p-2.5 font-black text-xs w-[20%] cursor-pointer select-none hover:text-foreground" onClick={() => handleCdSort("member")}>
                  <span className="inline-flex items-center">Member<SortIcon col="member" sortCol={cdSortCol} sortDir={cdSortDir} /></span>
                </th>
                <th className="text-left p-2.5 font-black text-xs w-[13%] cursor-pointer select-none hover:text-foreground" onClick={() => handleCdSort("coach")}>
                  <span className="inline-flex items-center">Coach<SortIcon col="coach" sortCol={cdSortCol} sortDir={cdSortDir} /></span>
                </th>
                <th className="text-left p-2.5 font-black text-xs w-[10%] cursor-pointer select-none hover:text-foreground" onClick={() => handleCdSort("source")}>
                  <span className="inline-flex items-center">Source<SortIcon col="source" sortCol={cdSortCol} sortDir={cdSortDir} /></span>
                </th>
                <th className="text-left p-2.5 font-black text-xs w-[10%] cursor-pointer select-none hover:text-foreground" onClick={() => handleCdSort("belt")}>
                  <span className="inline-flex items-center">Belt<SortIcon col="belt" sortCol={cdSortCol} sortDir={cdSortDir} /></span>
                </th>
                <th className="text-left p-2.5 font-black text-xs w-[12%] cursor-pointer select-none hover:text-foreground" onClick={() => handleCdSort("status")}>
                  <span className="inline-flex items-center">Status<SortIcon col="status" sortCol={cdSortCol} sortDir={cdSortDir} /></span>
                </th>
                <th className="text-left p-2.5 font-black text-xs w-[12%] cursor-pointer select-none hover:text-foreground" onClick={() => handleCdSort("att")}>
                  <span className="inline-flex items-center">30d Att.<SortIcon col="att" sortCol={cdSortCol} sortDir={cdSortDir} /></span>
                </th>
                <th className="text-left p-2.5 font-black text-xs w-[7%]">Sessions</th>
                <th className="text-right p-2.5 font-black text-xs w-[12%]">Actions</th>
              </tr>
            </thead>
            <tbody>
              {pagedRows.map((row) => {
                const status = toStatus(row.status);
                const working = actionLoading === row.id;
                const att = formatAttendance(row.user_id);
                const canCheckIn = status === "confirmed" && adminCheckInOpen(row.booking_date, row.class_time);
                return (
                  <Fragment key={row.id}>
                  <tr className={cn("border-b border-accent/10 hover:bg-muted/20", selectedIds.has(row.id) && "bg-accent/5")}>
                    <td className="p-2.5 align-middle">
                      {status === "confirmed" && (
                        <Checkbox
                          checked={selectedIds.has(row.id)}
                          onCheckedChange={() => toggleRow(row.id)}
                          disabled={!canCheckIn}
                          aria-label={`Select ${row.user_name}`}
                        />
                      )}
                    </td>
                    <td className="p-2.5 align-middle">
                      <button type="button" data-help="bookings-member-name" onClick={() => onViewMember(bookingPersonKey(row))} className="text-left hover:text-accent hover:underline transition-colors focus:outline-none">
                        <p className="flex items-center gap-1.5 text-sm font-semibold">
                          <span data-help-private className="truncate">{row.user_name}</span>
                          {row.is_coach && <CoachChip />}
                          {row.is_child && <ChildChip />}
                          {!row.is_coach && <BeltNotSetMark userId={row.user_id} memberId={row.member_id} />}
                        </p>
                        <p data-help-private className="text-[11px] text-muted-foreground truncate">{memberSubline(row)}</p>
                        {row.expiry_warning && (
                          <p className="flex items-center gap-0.5 text-[10px] text-amber-500 mt-0.5">
                            <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                            Expiring soon
                          </p>
                        )}
                      </button>
                    </td>
                    <td className="p-2.5 align-middle">
                      <CoachNameLink coachName={row.coach_name || "—"} onCoachClick={onCoachClick} className="text-xs text-foreground" />
                    </td>
                    <td className="p-2.5 align-middle">
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[10px]",
                          row.is_manual
                            ? "bg-muted/40 text-foreground border-border"
                            : "bg-muted/40 text-muted-foreground border-border"
                        )}
                      >
                        {row.is_manual ? "Manual" : "By User"}
                      </Badge>
                      {row.is_manual && row.booked_by_name && (
                        <p className="text-[11px] text-muted-foreground truncate mt-0.5">{row.booked_by_name}</p>
                      )}
                    </td>
                    <td className="p-2.5 align-middle">
                      {row.user_belt_rank ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full flex-shrink-0 border border-white/20" style={{ background: beltDotBackground(row.user_belt_rank) }} />
                          <span className="text-xs">{beltCompactLabel(row.user_belt_rank, row.user_belt_stripes)}</span>
                        </span>
                      ) : <span className="text-xs text-muted-foreground">—</span>}
                    </td>
                    <td className="p-2.5 align-middle">
                      <div className="flex flex-col gap-0.5 items-start">
                        <BookingStatusChip status={row.status} />
                        {isLateCancellation(row) && (
                          <Badge variant="outline" className="text-[10px] border-orange-500/30 text-orange-600 bg-orange-500/10">
                            Late Cancel
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="p-2.5 align-middle">
                      <p className="text-sm font-bold">{att.percent}</p>
                      <p className="text-[11px] text-muted-foreground">{att.fraction}</p>
                    </td>
                    <td className="p-2.5 align-middle">
                      {row.sessions_remaining === null ? (
                        <span className="text-xs text-muted-foreground/40">—</span>
                      ) : (
                        <span className={cn(
                          "text-sm font-bold",
                          row.sessions_remaining === 0 ? "text-red-500" :
                          row.sessions_remaining <= 3 ? "text-amber-500" :
                          "text-muted-foreground"
                        )}>
                          {row.sessions_remaining}
                        </span>
                      )}
                    </td>
                    <td className="p-2.5 align-middle text-right">
                      <div className="inline-flex items-center gap-1">
                        {status === "confirmed" && (
                          <>
                            <Tooltip delayDuration={0}>
                              <TooltipTrigger asChild>
                                <span className="inline-flex">
                                  <Button type="button" variant="ghost" size="icon" disabled={working || !canCheckIn}
                                    data-help="bookings-check-in" onClick={() => onUpdateStatus(row, "attended")}
                                    className="h-8 w-8 hover:bg-accent/10 hover:text-foreground">
                                    {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4 text-accent" />}
                                  </Button>
                                </span>
                              </TooltipTrigger>
                              <TooltipContent side="top">{canCheckIn ? "Check in" : adminCheckInOpensLine(row.booking_date, row.class_time)}</TooltipContent>
                            </Tooltip>
                            <Tooltip delayDuration={0}>
                              <TooltipTrigger asChild>
                                <Button type="button" variant="ghost" size="icon" disabled={working}
                                  data-help="bookings-mark-absent" onClick={() => onUpdateStatus(row, "no_show")}
                                  className="h-8 w-8 hover:bg-accent/10 hover:text-foreground">
                                  <XCircle className="h-4 w-4 text-destructive" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent side="top">Mark absent</TooltipContent>
                            </Tooltip>
                            <Tooltip delayDuration={0}>
                              <TooltipTrigger asChild>
                                <Button type="button" variant="ghost" size="icon" disabled={working}
                                  data-help="bookings-cancel" onClick={() => onCancel(row)}
                                  className="h-7 w-7 opacity-40 hover:opacity-100 hover:bg-accent/10 hover:text-foreground">
                                  <Ban className="h-3.5 w-3.5 text-muted-foreground" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent side="top">Cancel booking</TooltipContent>
                            </Tooltip>
                          </>
                        )}
                        {status === "confirmed" && row.is_manual && (
                          <Tooltip delayDuration={0}>
                            <TooltipTrigger asChild>
                              <Button type="button" variant="ghost" size="icon" disabled={resendingId === row.id}
                                data-help="bookings-resend" onClick={() => onResend(row.id)}
                                className="h-7 w-7 opacity-40 hover:opacity-100 hover:bg-accent/10 hover:text-foreground">
                                {resendingId === row.id
                                  ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  : <Send className="h-3.5 w-3.5 text-muted-foreground" />}
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent side="top">Resend confirmation</TooltipContent>
                          </Tooltip>
                        )}
                        {(status === "attended" || status === "no_show") && (
                          <Tooltip delayDuration={0}>
                            <TooltipTrigger asChild>
                              <Button type="button" variant="ghost" size="icon" disabled={working}
                                data-help="bookings-undo" onClick={() => onUpdateStatus(row, "confirmed")}
                                className="h-8 w-8 hover:bg-accent/10 hover:text-foreground">
                                {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent side="top">Undo</TooltipContent>
                          </Tooltip>
                        )}
                        <Tooltip delayDuration={0}>
                          <TooltipTrigger asChild>
                            <Button type="button" variant="ghost" size="icon"
                              data-help="bookings-history" onClick={() => onToggleHistory(row.id)}
                              className={cn("h-7 w-7 opacity-40 hover:opacity-100 hover:bg-accent/10 hover:text-foreground", expandedHistoryId === row.id && "opacity-100 text-accent")}>
                              <History className="h-3.5 w-3.5" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent side="top">View history</TooltipContent>
                        </Tooltip>
                        <Tooltip delayDuration={0}>
                          <Popover open={noteTarget?.id === row.id} onOpenChange={(open) => { if (!open) setNoteTarget(null); }}>
                            <TooltipTrigger asChild>
                              <PopoverTrigger asChild>
                                <Button type="button" variant="ghost" size="icon"
                                  data-help="bookings-note" onClick={() => setNoteTarget({ id: row.id, note: row.notes ?? "" })}
                                  className="h-7 w-7 opacity-40 hover:opacity-100 hover:bg-accent/10 hover:text-foreground">
                                  <StickyNote className={cn("h-3.5 w-3.5", row.notes ? "text-amber-500" : "text-muted-foreground")} />
                                </Button>
                              </PopoverTrigger>
                            </TooltipTrigger>
                            <PopoverContent className="w-80 rounded-xl border-border p-4 space-y-3" align="end">
                              <div className="space-y-1.5">
                                <Label htmlFor={`booking-note-${row.id}`} className={FORM_LABEL_CLS}>Admin Note</Label>
                                <Textarea id={`booking-note-${row.id}`} placeholder="Add admin note..."
                                  value={noteTarget?.id === row.id ? noteTarget.note : ""}
                                  onChange={(e) => setNoteTarget((prev) => prev ? { ...prev, note: e.target.value } : prev)}
                                  rows={3} className={cn(FORM_TEXTAREA_CLS, "text-sm")} />
                              </div>
                              <div className="flex justify-end gap-2">
                                <button type="button" onClick={() => setNoteTarget(null)}
                                  className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors">
                                  Cancel
                                </button>
                                <button type="button" disabled={noteSaving} onClick={handleSaveNote}
                                  className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none">
                                  {noteSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save
                                </button>
                              </div>
                            </PopoverContent>
                          </Popover>
                          <TooltipContent side="top">{row.notes ? "Edit note" : "Add note"}</TooltipContent>
                        </Tooltip>
                      </div>
                    </td>
                  </tr>
                  {expandedHistoryId === row.id && (
                    <tr>
                      <td colSpan={9} className="p-0 border-b border-accent/10 bg-muted/5">
                        {(cdHistoryLoadingId === row.id || !(row.id in cdHistoryCache)) ? (
                          <AdminLoading preset="lines" className="px-6 py-3" />
                        ) : (
                          <BookingHistoryTimeline events={cdHistoryCache[row.id] ?? []} notifications={cdNotifCache[row.id] ?? []} lastCancelLate={lastCancelWasLate(row)} />
                        )}
                      </td>
                    </tr>
                  )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {cdTotalItems > 0 && (
        <div className="pl-4 pr-20 pb-4">
          <DataPaginationControls
            totalItems={cdTotalItems}
            currentPage={cdSafePage}
            totalPages={cdTotalPages}
            rowsPerPage={cdRowsPerPage}
            onRowsPerPageChange={(rows) => { setCdRowsPerPage(rows); setCdPage(1); }}
            onPageChange={setCdPage}
            itemLabel="bookings"
          />
        </div>
      )}

      {/* Coach check-in for this session. A session whose slot was deleted shows it only when
          check-ins were recorded for it. */}
      {(group.schedule_id || group.has_recorded_check_ins) && (
        <div data-help="bookings-coach-checkin">
          <CoachCheckInPanel
            scheduleId={group.schedule_id}
            occurrenceDate={group.occurrence_date}
            classId={group.class_id}
            className={group.class_name}
          />
        </div>
      )}

      {/* Session photos: the coach's or staff's photos of this session. */}
      {(group.schedule_id || group.has_recorded_check_ins) && (
        <div data-help="bookings-session-photos">
          <SessionPhotosPanel
            scheduleId={group.schedule_id}
            occurrenceDate={group.occurrence_date}
            start={(group.class_time || "").slice(0, 5)}
            classId={group.class_id}
            className={group.class_name}
          />
        </div>
      )}
    </>
  );
}

function FullListBody({
  rows,
  classCount,
  rangeLabel,
  actionLoading,
  onUpdateStatus,
  onBulkCheckIn,
  onCancel,
  formatAttendance,
  expandedHistoryId,
  onToggleHistory,
  resendingId,
  onResend,
  onViewMember,
  onNoteUpdate,
  onCoachClick,
}: {
  rows: BookingRow[];
  classCount: number;
  rangeLabel: string;
  actionLoading: string | null;
  onUpdateStatus: (booking: BookingRow, next: "attended" | "no_show" | "confirmed") => void;
  onBulkCheckIn: (bookingIds: string[]) => Promise<void>;
  onCancel: (booking: BookingRow) => void;
  formatAttendance: (userId: string) => { percent: string; fraction: string; raw: number };
  expandedHistoryId: string | null;
  onToggleHistory: (id: string) => void;
  resendingId: string | null;
  onResend: (bookingId: string) => void;
  onViewMember: (userId: string) => void;
  onNoteUpdate: (bookingId: string, note: string) => void;
  onCoachClick: (name: string) => void;
}) {
  const { user } = useAuthContext();
  const [noteTarget, setNoteTarget] = useState<{ id: string; note: string } | null>(null);
  const [noteSaving, setNoteSaving] = useState(false);

  const handleSaveNote = async () => {
    if (!noteTarget) return;
    setNoteSaving(true);
    const result = await updateBookingNote(noteTarget.id, noteTarget.note, user?.id ?? "");
    setNoteSaving(false);
    if ("error" in result) {
      showFailureToast({ title: "Couldn't save the note", error: failureOf(result) });
    } else {
      toast({ title: "Note saved" });
      onNoteUpdate(noteTarget.id, noteTarget.note);
      setNoteTarget(null);
    }
  };

  const [flSortCol, setFlSortCol] = useState<string | null>(null);
  const [flSortDir, setFlSortDir] = useState<SortDir>("asc");
  const [flPage, setFlPage] = useState(1);
  const [flRowsPerPage, setFlRowsPerPage] = useState(10);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isBulkLoading, setIsBulkLoading] = useState(false);
  const [flHistoryCache, setFlHistoryCache] = useState<Record<string, BookingEvent[]>>({});
  const [flNotifCache, setFlNotifCache] = useState<Record<string, BookingNotification[]>>({});
  const [flHistoryLoadingId, setFlHistoryLoadingId] = useState<string | null>(null);
  const flHistoryFetchingRef = useRef<Set<string>>(new Set());

  useEffect(() => { setFlPage(1); setSelectedIds(new Set()); }, [rows]);
  useEffect(() => { setFlPage(1); }, [flSortCol, flSortDir]);

  useEffect(() => {
    const id = expandedHistoryId;
    if (!id || id in flHistoryCache || flHistoryFetchingRef.current.has(id)) return;
    flHistoryFetchingRef.current.add(id);
    setFlHistoryLoadingId(id);
    getBookingEvents(id).then(async (result) => {
      flHistoryFetchingRef.current.delete(id);
      setFlHistoryLoadingId((prev) => (prev === id ? null : prev));
      const events = "data" in result ? result.data : [];
      setFlHistoryCache((prev) => ({ ...prev, [id]: events }));
      if (events.length > 0) {
        const userId = rows.find((r) => r.id === id)?.user_id;
        if (userId) {
          const from = new Date(new Date(events[0].created_at).getTime() - 5000).toISOString();
          const to = new Date(new Date(events[events.length - 1].created_at).getTime() + 60000).toISOString();
          const notifResult = await getBookingNotifications(userId, from, to);
          setFlNotifCache((prev) => ({ ...prev, [id]: "data" in notifResult ? notifResult.data : [] }));
        }
      }
    });
  }, [expandedHistoryId]);

  const handleFlSort = (col: string) => {
    if (flSortCol === col) setFlSortDir(d => d === "asc" ? "desc" : "asc");
    else { setFlSortCol(col); setFlSortDir("asc"); }
  };

  const sortedRows = useMemo(() => {
    if (!flSortCol) return rows;
    return [...rows].sort((a, b) => {
      let cmp = 0;
      if (flSortCol === "member") cmp = a.user_name.localeCompare(b.user_name);
      else if (flSortCol === "class") cmp = a.class_name.localeCompare(b.class_name);
      else if (flSortCol === "coach") cmp = (a.coach_name || "").localeCompare(b.coach_name || "");
      else if (flSortCol === "date") cmp = a.booking_date.localeCompare(b.booking_date);
      else if (flSortCol === "time") cmp = (a.class_time || "").localeCompare(b.class_time || "");
      else if (flSortCol === "source") cmp = (a.is_manual ? 1 : 0) - (b.is_manual ? 1 : 0);
      else if (flSortCol === "belt") cmp = (BELT_SORT_ORDER[beltKey(a.user_belt_rank)] ?? 5) - (BELT_SORT_ORDER[beltKey(b.user_belt_rank)] ?? 5);
      else if (flSortCol === "status") cmp = (STATUS_SORT_ORDER[statusBucket(a.status)] ?? 3) - (STATUS_SORT_ORDER[statusBucket(b.status)] ?? 3);
      else if (flSortCol === "att") {
        cmp = formatAttendance(a.user_id).raw - formatAttendance(b.user_id).raw;
      }
      return flSortDir === "asc" ? cmp : -cmp;
    });
  }, [rows, flSortCol, flSortDir, formatAttendance]);

  const totalItems = sortedRows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / flRowsPerPage));
  const safePage = Math.min(flPage, totalPages);
  const pageStart = (safePage - 1) * flRowsPerPage;
  const pagedRows = sortedRows.slice(pageStart, pageStart + flRowsPerPage);

  const confirmedOnPage = pagedRows.filter(r => toStatus(r.status) === "confirmed" && adminCheckInOpen(r.booking_date, r.class_time));
  const allPageConfirmedSelected = confirmedOnPage.length > 0 && confirmedOnPage.every(r => selectedIds.has(r.id));
  const somePageSelected = confirmedOnPage.some(r => selectedIds.has(r.id));

  const toggleRow = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleAllOnPage = () => {
    if (allPageConfirmedSelected) {
      setSelectedIds(prev => { const next = new Set(prev); confirmedOnPage.forEach(r => next.delete(r.id)); return next; });
    } else {
      setSelectedIds(prev => { const next = new Set(prev); confirmedOnPage.forEach(r => next.add(r.id)); return next; });
    }
  };

  const handleBulkCheckIn = async () => {
    setIsBulkLoading(true);
    await onBulkCheckIn(Array.from(selectedIds));
    setIsBulkLoading(false);
    setSelectedIds(new Set());
  };

  if (sortedRows.length === 0) {
    return (
      <div className="bg-card rounded-xl py-20 text-center">
        <Calendar className="w-12 h-12 text-muted-foreground mx-auto mb-3 opacity-40" />
        <p className="text-muted-foreground">No bookings match the current filters.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        {totalItems} bookings across {classCount} classes · {rangeLabel}
      </p>
      {selectedIds.size > 0 && (
        <div data-help="bookings-bulk-bar" className="flex items-center gap-3 bg-accent/10 border border-accent/30 rounded-lg px-4 py-2">
          <span className="text-xs font-semibold text-accent">{selectedIds.size} selected</span>
          <Button
            type="button"
            size="sm"
            disabled={isBulkLoading}
            onClick={handleBulkCheckIn}
            className="h-7 text-xs"
          >
            {isBulkLoading ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />}
            Check In Selected
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isBulkLoading}
            onClick={() => setSelectedIds(new Set())}
            className="h-7 text-xs text-muted-foreground"
          >
            Clear
          </Button>
        </div>
      )}
      <div data-help="bookings-full-list" className="bg-muted/30 rounded-xl overflow-x-auto">
        <table className="w-full min-w-[900px]">
          <thead className="bg-muted/50">
            <tr className="border-b border-accent/20">
              <th className="p-2.5 w-[4%]">
                <Checkbox
                  checked={allPageConfirmedSelected}
                  data-indeterminate={!allPageConfirmedSelected && somePageSelected}
                  onCheckedChange={toggleAllOnPage}
                  disabled={confirmedOnPage.length === 0}
                  aria-label="Select all confirmed on this page"
                  data-help="bookings-select-all"
                />
              </th>
              <th className="text-left p-2.5 font-black text-xs w-[13%] cursor-pointer select-none hover:text-foreground" onClick={() => handleFlSort("member")}>
                <span className="inline-flex items-center">Member<SortIcon col="member" sortCol={flSortCol} sortDir={flSortDir} /></span>
              </th>
              <th className="text-left p-2.5 font-black text-xs w-[12%] cursor-pointer select-none hover:text-foreground" onClick={() => handleFlSort("class")}>
                <span className="inline-flex items-center">Class<SortIcon col="class" sortCol={flSortCol} sortDir={flSortDir} /></span>
              </th>
              <th className="text-left p-2.5 font-black text-xs w-[11%] cursor-pointer select-none hover:text-foreground" onClick={() => handleFlSort("coach")}>
                <span className="inline-flex items-center">Coach<SortIcon col="coach" sortCol={flSortCol} sortDir={flSortDir} /></span>
              </th>
              <th className="text-left p-2.5 font-black text-xs w-[9%] cursor-pointer select-none hover:text-foreground" onClick={() => handleFlSort("date")}>
                <span className="inline-flex items-center">Date<SortIcon col="date" sortCol={flSortCol} sortDir={flSortDir} /></span>
              </th>
              <th className="text-left p-2.5 font-black text-xs w-[7%] cursor-pointer select-none hover:text-foreground" onClick={() => handleFlSort("time")}>
                <span className="inline-flex items-center">Time<SortIcon col="time" sortCol={flSortCol} sortDir={flSortDir} /></span>
              </th>
              <th className="text-left p-2.5 font-black text-xs w-[7%] cursor-pointer select-none hover:text-foreground" onClick={() => handleFlSort("source")}>
                <span className="inline-flex items-center">Source<SortIcon col="source" sortCol={flSortCol} sortDir={flSortDir} /></span>
              </th>
              <th className="text-left p-2.5 font-black text-xs w-[7%] cursor-pointer select-none hover:text-foreground" onClick={() => handleFlSort("belt")}>
                <span className="inline-flex items-center">Belt<SortIcon col="belt" sortCol={flSortCol} sortDir={flSortDir} /></span>
              </th>
              <th className="text-left p-2.5 font-black text-xs w-[8%] cursor-pointer select-none hover:text-foreground" onClick={() => handleFlSort("status")}>
                <span className="inline-flex items-center">Status<SortIcon col="status" sortCol={flSortCol} sortDir={flSortDir} /></span>
              </th>
              <th className="text-left p-2.5 font-black text-xs w-[7%] cursor-pointer select-none hover:text-foreground" onClick={() => handleFlSort("att")}>
                <span className="inline-flex items-center">30d Att.<SortIcon col="att" sortCol={flSortCol} sortDir={flSortDir} /></span>
              </th>
              <th className="text-left p-2.5 font-black text-xs w-[6%]">Sessions</th>
              <th className="text-right p-2.5 font-black text-xs w-[7%]">Actions</th>
            </tr>
          </thead>
          <tbody>
            {pagedRows.map((row) => {
              const status = toStatus(row.status);
              const working = actionLoading === row.id;
              const att = formatAttendance(row.user_id);
              const canCheckIn = status === "confirmed" && adminCheckInOpen(row.booking_date, row.class_time);
              return (
                <Fragment key={row.id}>
                <tr className={cn("border-b border-accent/10 hover:bg-muted/20", selectedIds.has(row.id) && "bg-accent/5")}>
                  <td className="p-2.5 align-middle">
                    {status === "confirmed" && (
                      <Checkbox
                        checked={selectedIds.has(row.id)}
                        onCheckedChange={() => toggleRow(row.id)}
                        disabled={!canCheckIn}
                        aria-label={`Select ${row.user_name}`}
                      />
                    )}
                  </td>
                  <td className="p-2.5 align-middle">
                    <button type="button" data-help="bookings-member-name" onClick={() => onViewMember(bookingPersonKey(row))} className="text-left hover:text-accent hover:underline transition-colors focus:outline-none">
                      <p className="flex items-center gap-1.5 text-sm font-semibold">
                        <span data-help-private className="truncate">{row.user_name}</span>
                        {row.is_coach && <CoachChip />}
                        {row.is_child && <ChildChip />}
                        {!row.is_coach && <BeltNotSetMark userId={row.user_id} memberId={row.member_id} />}
                      </p>
                      <p data-help-private className="text-[11px] text-muted-foreground truncate">{memberSubline(row)}</p>
                      {row.expiry_warning && (
                        <p className="flex items-center gap-0.5 text-[10px] text-amber-500 mt-0.5">
                          <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                          Expiring soon
                        </p>
                      )}
                    </button>
                  </td>
                  <td className="p-2.5 align-middle">
                    <p className="text-sm font-semibold flex items-center gap-1.5 min-w-0">
                      <RecordLink to={{ type: "session", date: row.booking_date, scheduleId: row.schedule_id, classId: row.class_id }} className="truncate min-w-0">{row.class_name}</RecordLink>
                      <TrainingFormatBadge format={inferTrainingFormat(row.class_type)} />
                    </p>
                  </td>
                  <td className="p-2.5 align-middle">
                    <CoachNameLink coachName={row.coach_name || "—"} onCoachClick={onCoachClick} className="text-xs text-foreground" />
                  </td>
                  <td className="p-2.5 align-middle">
                    <p className="text-xs">{formatHeaderDate(row.booking_date)}</p>
                  </td>
                  <td className="p-2.5 align-middle">
                    <p className="text-xs">{formatClassTime(row.class_time)}</p>
                  </td>
                  <td className="p-2.5 align-middle">
                    <Badge
                      variant="outline"
                      className={cn(
                        "text-[10px]",
                        row.is_manual
                          ? "bg-muted/40 text-foreground border-border"
                          : "bg-muted/40 text-muted-foreground border-border"
                      )}
                    >
                      {row.is_manual ? "Manual" : "By User"}
                    </Badge>
                    {row.is_manual && row.booked_by_name && (
                      <p className="text-[11px] text-muted-foreground truncate mt-0.5">{row.booked_by_name}</p>
                    )}
                  </td>
                  <td className="p-2.5 align-middle">
                    {row.user_belt_rank ? (
                      <span className="inline-flex items-center gap-2 whitespace-nowrap">
                        <BeltStrip rank={row.user_belt_rank} stripes={row.user_belt_stripes} />
                        <span className="text-xs">{beltCompactLabel(row.user_belt_rank, row.user_belt_stripes)}</span>
                      </span>
                    ) : <span className="text-xs text-muted-foreground">—</span>}
                  </td>
                  <td className="p-2.5 align-middle">
                    <div className="flex flex-col gap-0.5 items-start">
                      <BookingStatusChip status={row.status} />
                      {isLateCancellation(row) && (
                        <Badge variant="outline" className="text-[10px] border-orange-500/30 text-orange-600 bg-orange-500/10">
                          Late Cancel
                        </Badge>
                      )}
                    </div>
                  </td>
                  <td className="p-2.5 align-middle">
                    <p className="text-sm font-bold">{att.percent}</p>
                    <p className="text-[11px] text-muted-foreground">{att.fraction}</p>
                  </td>
                  <td className="p-2.5 align-middle">
                    {row.sessions_remaining === null ? (
                      <span className="text-xs text-muted-foreground/40">—</span>
                    ) : (
                      <span className={cn(
                        "text-sm font-bold",
                        row.sessions_remaining === 0 ? "text-red-500" :
                        row.sessions_remaining <= 3 ? "text-amber-500" :
                        "text-muted-foreground"
                      )}>
                        {row.sessions_remaining}
                      </span>
                    )}
                  </td>
                  <td className="p-2.5 align-middle text-right">
                    <div className="inline-flex items-center gap-1">
                      {status === "confirmed" && (
                        <>
                          <Tooltip delayDuration={0}>
                            <TooltipTrigger asChild>
                              <span className="inline-flex">
                                <Button type="button" variant="ghost" size="icon" disabled={working || !canCheckIn}
                                  data-help="bookings-check-in" onClick={() => onUpdateStatus(row, "attended")}
                                  className="h-8 w-8 hover:bg-accent/10 hover:text-foreground">
                                  {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4 text-accent" />}
                                </Button>
                              </span>
                            </TooltipTrigger>
                            <TooltipContent side="top">{canCheckIn ? "Check in" : adminCheckInOpensLine(row.booking_date, row.class_time)}</TooltipContent>
                          </Tooltip>
                          <Tooltip delayDuration={0}>
                            <TooltipTrigger asChild>
                              <Button type="button" variant="ghost" size="icon" disabled={working}
                                data-help="bookings-mark-absent" onClick={() => onUpdateStatus(row, "no_show")}
                                className="h-8 w-8 hover:bg-accent/10 hover:text-foreground">
                                <XCircle className="h-4 w-4 text-destructive" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent side="top">Mark absent</TooltipContent>
                          </Tooltip>
                          <Tooltip delayDuration={0}>
                            <TooltipTrigger asChild>
                              <Button type="button" variant="ghost" size="icon" disabled={working}
                                data-help="bookings-cancel" onClick={() => onCancel(row)}
                                className="h-7 w-7 opacity-40 hover:opacity-100 hover:bg-accent/10 hover:text-foreground">
                                <Ban className="h-3.5 w-3.5 text-muted-foreground" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent side="top">Cancel booking</TooltipContent>
                          </Tooltip>
                        </>
                      )}
                      {status === "confirmed" && row.is_manual && (
                        <Tooltip delayDuration={0}>
                          <TooltipTrigger asChild>
                            <Button type="button" variant="ghost" size="icon" disabled={resendingId === row.id}
                              data-help="bookings-resend" onClick={() => onResend(row.id)}
                              className="h-7 w-7 opacity-40 hover:opacity-100 hover:bg-accent/10 hover:text-foreground">
                              {resendingId === row.id
                                ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                : <Send className="h-3.5 w-3.5 text-muted-foreground" />}
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent side="top">Resend confirmation</TooltipContent>
                        </Tooltip>
                      )}
                      {(status === "attended" || status === "no_show") && (
                        <Tooltip delayDuration={0}>
                          <TooltipTrigger asChild>
                            <Button type="button" variant="ghost" size="icon" disabled={working}
                              data-help="bookings-undo" onClick={() => onUpdateStatus(row, "confirmed")}
                              className="h-8 w-8 hover:bg-accent/10 hover:text-foreground">
                              {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent side="top">Undo</TooltipContent>
                        </Tooltip>
                      )}
                      <Tooltip delayDuration={0}>
                        <TooltipTrigger asChild>
                          <Button type="button" variant="ghost" size="icon"
                            data-help="bookings-history" onClick={() => onToggleHistory(row.id)}
                            className={cn("h-7 w-7 opacity-40 hover:opacity-100 hover:bg-accent/10 hover:text-foreground", expandedHistoryId === row.id && "opacity-100 text-accent")}>
                            <History className="h-3.5 w-3.5" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="top">View history</TooltipContent>
                      </Tooltip>
                      <Tooltip delayDuration={0}>
                        <Popover open={noteTarget?.id === row.id} onOpenChange={(open) => { if (!open) setNoteTarget(null); }}>
                          <TooltipTrigger asChild>
                            <PopoverTrigger asChild>
                              <Button type="button" variant="ghost" size="icon"
                                data-help="bookings-note" onClick={() => setNoteTarget({ id: row.id, note: row.notes ?? "" })}
                                className="h-7 w-7 opacity-40 hover:opacity-100 hover:bg-accent/10 hover:text-foreground">
                                <StickyNote className={cn("h-3.5 w-3.5", row.notes ? "text-amber-500" : "text-muted-foreground")} />
                              </Button>
                            </PopoverTrigger>
                          </TooltipTrigger>
                          <PopoverContent className="w-80 rounded-xl border-border p-4 space-y-3" align="end">
                            <div className="space-y-1.5">
                              <Label htmlFor={`booking-note-${row.id}`} className={FORM_LABEL_CLS}>Admin Note</Label>
                              <Textarea id={`booking-note-${row.id}`} placeholder="Add admin note..."
                                value={noteTarget?.id === row.id ? noteTarget.note : ""}
                                onChange={(e) => setNoteTarget((prev) => prev ? { ...prev, note: e.target.value } : prev)}
                                rows={3} className={cn(FORM_TEXTAREA_CLS, "text-sm")} />
                            </div>
                            <div className="flex justify-end gap-2">
                              <button type="button" onClick={() => setNoteTarget(null)}
                                className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors">
                                Cancel
                              </button>
                              <button type="button" disabled={noteSaving} onClick={handleSaveNote}
                                className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none">
                                {noteSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save
                              </button>
                            </div>
                          </PopoverContent>
                        </Popover>
                        <TooltipContent side="top">{row.notes ? "Edit note" : "Add note"}</TooltipContent>
                      </Tooltip>
                    </div>
                  </td>
                </tr>
                {expandedHistoryId === row.id && (
                  <tr>
                    <td colSpan={12} className="p-0 border-b border-accent/10 bg-muted/5">
                      {(flHistoryLoadingId === row.id || !(row.id in flHistoryCache)) ? (
                        <AdminLoading preset="lines" className="px-6 py-3" />
                      ) : (
                        <BookingHistoryTimeline events={flHistoryCache[row.id] ?? []} notifications={flNotifCache[row.id] ?? []} lastCancelLate={lastCancelWasLate(row)} />
                      )}
                    </td>
                  </tr>
                )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="pr-20">
        <DataPaginationControls
          totalItems={totalItems}
          currentPage={safePage}
          totalPages={totalPages}
          rowsPerPage={flRowsPerPage}
          onRowsPerPageChange={(rows) => { setFlRowsPerPage(rows); setFlPage(1); }}
          onPageChange={setFlPage}
          itemLabel="bookings"
        />
      </div>
    </div>
  );
}

function DateFilterBar({
  preset,
  from,
  to,
  onPresetChange,
  onCustomApply,
}: {
  preset: DatePreset;
  from: string;
  to: string;
  onPresetChange: (preset: DatePreset) => void;
  onCustomApply: (from: string, to: string) => void;
}) {
  const [pendingFrom, setPendingFrom] = useState(from);
  const [pendingTo, setPendingTo] = useState(to);

  useEffect(() => {
    setPendingFrom(from);
    setPendingTo(to);
  }, [from, to]);

  const isCustom = preset === "custom";
  const canApply = isCustom && !!pendingFrom && !!pendingTo && pendingFrom <= pendingTo;

  const PRESETS: { value: DatePreset; label: string }[] = [
    { value: "all_time",   label: "All Time"   },
    { value: "today",      label: "Today"      },
    { value: "yesterday",  label: "Yesterday"  },
    { value: "tomorrow",   label: "Tomorrow"   },
    { value: "this_week",  label: "This Week"  },
    { value: "this_month", label: "This Month" },
    { value: "custom",     label: "Custom"     },
  ];

  const fmtDate = (iso: string) => {
    if (!iso) return "";
    const d = new Date(`${iso}T00:00:00`);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={preset} onValueChange={(v) => onPresetChange(v as DatePreset)}>
        <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "h-8 w-[140px] text-xs")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PRESETS.map((p) => (
            <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* Custom picks dates with the app's date picker; a preset's dates are fixed, so they read as text. */}
      <div className="flex items-center gap-2">
        {isCustom ? (
          <>
            <ThemedDatePicker ariaLabel="Start date" placeholder="From" className="h-8 w-[140px] text-xs" value={pendingFrom} onChange={setPendingFrom} maxDate={pendingTo || undefined} />
            <span className="text-muted-foreground/40 text-xs select-none">→</span>
            <ThemedDatePicker ariaLabel="End date" placeholder="To" className="h-8 w-[140px] text-xs" value={pendingTo} onChange={setPendingTo} minDate={pendingFrom || undefined} />
          </>
        ) : (
          (pendingFrom || pendingTo) && (
            <span className="text-xs text-muted-foreground select-none tabular-nums">
              {fmtDate(pendingFrom)}{pendingTo && pendingTo !== pendingFrom ? ` → ${fmtDate(pendingTo)}` : ""}
            </span>
          )
        )}

        {isCustom && canApply && (
          <button
            type="button"
            onClick={() => onCustomApply(pendingFrom, pendingTo)}
            className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-background hover:bg-accent/90 transition-colors"
          >
            Apply
          </button>
        )}
      </div>
    </div>
  );
}


function WeekStrip({
  range,
  selectedDay,
  onSelectDay,
  onSelectRange,
  classDateSet,
  classCountByDate,
  bookingCountByDate,
}: {
  range: { from: string; to: string };
  selectedDay: string;
  onSelectDay: (dayIso: string) => void;
  onSelectRange: (fromIso: string, toIso: string) => void;
  classDateSet?: Set<string>;
  classCountByDate?: Map<string, number>;
  bookingCountByDate?: Map<string, number>;
}) {
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [hoveredDate, setHoveredDate] = useState<Date | null>(null);
  const todayIso = todayJakartaYmd();
  const fromDate = parseYmd(range.from);
  const toDate = parseYmd(range.to);

  const [displayMonth, setDisplayMonth] = useState<Date>(() => new Date(fromDate.getFullYear(), fromDate.getMonth(), 1));

  const monthNames = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  const currentYear = new Date().getFullYear();
  const yearOptions = Array.from({ length: currentYear + 5 - 1990 + 1 }, (_, i) => 1990 + i);

  // 7-day sliding window anchored at range.from.
  const days = Array.from({ length: 7 }, (_, i) => addDays(fromDate, i));
  const lastDay = days[6];

  const setSevenDayWindow = (start: Date) => {
    const startIso = formatYmd(start);
    const endIso = formatYmd(addDays(start, 6));
    onSelectRange(startIso, endIso);
  };

  const handleSelectDay = (date: Date) => onSelectDay(formatYmd(date));
  const handlePrevWeek = () => setSevenDayWindow(addDays(fromDate, -7));
  const handleNextWeek = () => setSevenDayWindow(addDays(fromDate, 7));
  const handleToday = () => {
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    setSevenDayWindow(today);
  };
  const handleCalendarSelect = (date: Date | undefined) => {
    setHoveredDate(null);
    if (date) setSevenDayWindow(date);
    setCalendarOpen(false);
  };

  const titleText =
    fromDate.getMonth() === lastDay.getMonth() && fromDate.getFullYear() === lastDay.getFullYear()
      ? fromDate.toLocaleDateString("en-US", { month: "long", year: "numeric" })
      : `${fromDate.toLocaleDateString("en-US", { month: "short" })} – ${lastDay.toLocaleDateString("en-US", { month: "short", year: "numeric" })}`;

  const rangeSubLabel =
    fromDate.getMonth() === lastDay.getMonth() && fromDate.getFullYear() === lastDay.getFullYear()
      ? `${fromDate.getDate()} – ${lastDay.getDate()} ${lastDay.toLocaleDateString("en-US", { month: "short" })}`
      : `${fromDate.getDate()} ${fromDate.toLocaleDateString("en-US", { month: "short" })} – ${lastDay.getDate()} ${lastDay.toLocaleDateString("en-US", { month: "short" })}`;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-center gap-3">
        <div className="flex items-center gap-1">
          <Popover
            open={calendarOpen}
            onOpenChange={(open) => {
              setCalendarOpen(open);
              if (!open) setHoveredDate(null);
            }}
          >
            <PopoverTrigger asChild>
              <button
                type="button"
                className="p-1 group"
                aria-label="Pick a date"
              >
                <Calendar className="w-4 h-4 text-muted-foreground scale-[1.2] transition-all duration-150 group-hover:scale-[1.56] group-hover:text-accent" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-auto p-0">
              <div className="grid grid-cols-2 gap-2 border-b border-border bg-card p-3">
                <div className="flex flex-col gap-1">
                  <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Month</span>
                  <Select
                    value={String(displayMonth.getMonth())}
                    onValueChange={(v) => setDisplayMonth(new Date(displayMonth.getFullYear(), Number(v), 1))}
                  >
                    <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "h-8 text-xs bg-background")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {monthNames.map((name, i) => <SelectItem key={name} value={String(i)} className="text-xs">{name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Year</span>
                  <Select
                    value={String(displayMonth.getFullYear())}
                    onValueChange={(v) => setDisplayMonth(new Date(Number(v), displayMonth.getMonth(), 1))}
                  >
                    <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "h-8 text-xs bg-background")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {yearOptions.map((y) => <SelectItem key={y} value={String(y)} className="text-xs">{y}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <CalendarPicker
                mode="single"
                selected={fromDate}
                month={displayMonth}
                onMonthChange={setDisplayMonth}
                onSelect={handleCalendarSelect}
                onDayMouseEnter={(date) => setHoveredDate(date)}
                onDayMouseLeave={() => setHoveredDate(null)}
                modifiers={{
                  inWindow: { from: fromDate, to: toDate },
                  ...(hoveredDate && {
                    previewWindow: { from: hoveredDate, to: addDays(hoveredDate, 6) },
                  }),
                }}
                modifiersClassNames={{
                  inWindow: "bg-accent/15 text-foreground",
                  previewWindow: "bg-accent/30 text-foreground ring-1 ring-inset ring-accent/50",
                }}
                captionLayout="buttons"
                classNames={{
                  month: "space-y-3",
                  caption: "grid grid-cols-[2rem_1fr_2rem] items-center gap-2",
                  caption_label: "text-center text-base font-semibold text-foreground",
                  nav: "contents",
                  nav_button: "h-8 w-8 rounded-xl bg-card border border-border p-0 text-foreground hover:border-accent/50 transition-colors inline-flex items-center justify-center",
                  nav_button_previous: "col-start-1 row-start-1",
                  nav_button_next: "col-start-3 row-start-1",
                  head_cell: "w-9 text-xs font-medium text-muted-foreground",
                  day: "h-9 w-9 rounded-md p-0 text-sm text-foreground hover:bg-accent/10",
                  day_today: "bg-accent/20 text-foreground",
                  day_selected: "bg-accent text-background hover:bg-accent/90",
                  day_outside: "text-muted-foreground/40",
                  day_disabled: "text-muted-foreground/25 opacity-50",
                }}
                className="p-4"
                initialFocus
              />
            </PopoverContent>
          </Popover>
        </div>

        <div className="w-px h-5 bg-border" aria-hidden />

        <button
          type="button"
          onClick={handlePrevWeek}
          aria-label="Previous week"
          className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
        >
          <ChevronLeft className="w-4 h-4 text-foreground" />
        </button>

        {/* Center: month title + date range */}
        <div className="flex flex-col items-center leading-tight px-6">
          <p className="text-base font-semibold">{titleText}</p>
          <p className="text-xs text-muted-foreground">{rangeSubLabel}</p>
        </div>

        <button
          type="button"
          onClick={handleNextWeek}
          aria-label="Next week"
          className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
        >
          <ChevronRight className="w-4 h-4 text-foreground" />
        </button>

        <div className="w-px h-5 bg-border" aria-hidden />

        <button
          type="button"
          onClick={handleToday}
          className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors shadow-none"
        >
          Today
        </button>
      </div>
      {/* Seven day chips stay seven across; below `sm` the strip scrolls sideways
          instead of squeezing each chip to ~50px. `overflow-x-auto` also clips
          vertically, so `pt-1.5` (cancelled by `-mt-1.5`) leaves room for the
          chips' 5px hover lift. */}
      <div className="-mx-1 -mt-1.5 overflow-x-auto px-1 pb-1 pt-1.5">
      <div className="grid grid-cols-7 gap-2 pb-2 min-w-[620px] lg:min-w-0">
        {days.map((date) => {
          const dateIso = formatYmd(date);
          const isSelected = dateIso === selectedDay;
          const isToday = dateIso === todayIso;
          const isPast = !isSelected && !isToday && dateIso < todayIso;
          const bookingCount = bookingCountByDate?.get(dateIso) ?? 0;
          const classCount = classCountByDate?.get(dateIso) ?? 0;

          return (
            <button
              key={dateIso}
              type="button"
              data-help="bookings-day"
              data-help-current={isSelected ? "" : undefined}
              onClick={() => handleSelectDay(date)}
              className={cn(
                "flex flex-col items-center gap-1 py-3 rounded-xl border transition-all",
                isSelected
                  ? "bg-accent text-background border-accent"
                  : isToday
                  ? "bg-card border-accent hover:-translate-y-[5px] hover:[box-shadow:0_5px_0_hsl(var(--accent))]"
                  : isPast
                  ? "bg-card border-white/5 opacity-50 hover:opacity-70"
                  : "bg-card border-white/10 hover:border-accent hover:-translate-y-[5px] hover:[box-shadow:0_5px_0_hsl(var(--accent))]"
              )}
            >
              <span
                className={cn(
                  "text-[11px] font-semibold uppercase tracking-wider leading-none",
                  isSelected ? "text-background/80" : isToday ? "text-accent" : "text-muted-foreground"
                )}
              >
                {date.toLocaleDateString("en-US", { weekday: "short" })}
                {isToday && (
                  <span className="normal-case"> (Today)</span>
                )}
              </span>
              <span className="text-2xl font-black leading-none">{date.getDate()}</span>
              <span
                className={cn(
                  "text-[10px] font-medium leading-snug min-h-[14px] text-center",
                  isSelected ? "text-background/70" : "text-muted-foreground/60"
                )}
              >
                {classCount > 0 || bookingCount > 0
                  ? `${classCount} ${classCount === 1 ? "Class" : "Classes"} · ${bookingCount} ${bookingCount === 1 ? "Booking" : "Bookings"}`
                  : ""}
              </span>
            </button>
          );
        })}
      </div>
      </div>
    </div>
  );
}

const NO_COACH_STATS: CoachStat[] = [];

function CoachStatsBody({ onCoachClick }: { onCoachClick: (name: string) => void }) {
  const [csDatePreset, setCsDatePreset] = useState<DatePreset>("this_month");
  const [csCustomFrom, setCsCustomFrom] = useState("");
  const [csCustomTo, setCsCustomTo] = useState("");
  const csRange = useMemo(() => getPresetRange(csDatePreset, csCustomFrom, csCustomTo), [csDatePreset, csCustomFrom, csCustomTo]);

  // One cached result per range; the query key drops a slow response once the range has changed.
  const coachStatsQuery = useQuery({
    queryKey: ["admin", "coach-breakdown", csRange.from, csRange.to],
    queryFn: async () => {
      const { data, error: err } = await supabase.rpc("get_coach_breakdown_metrics", {
        date_from: csRange.from,
        date_to: csRange.to,
      });
      if (err) throw err;
      return Array.isArray(data) ? (data as unknown as CoachStat[]) : [];
    },
    staleTime: 0,
  });
  const { data: rows = NO_COACH_STATS, isPending: csLoading } = coachStatsQuery;
  // A failed load is the recovery box, never "0 coaches" - and never the raw error text.
  const csFailed = loadFailed(coachStatsQuery);

  const totalBookings = useMemo(() => rows.reduce((s, r) => s + r.total_bookings, 0), [rows]);
  const totalAttended = useMemo(() => rows.reduce((s, r) => s + r.total_attended, 0), [rows]);

  return (
    <div className="space-y-6">
      {!csFailed && <StatBar
        stats={[
          { label: "COACHES", value: rows.length },
          { label: "CHECK-IN RATE", value: `${totalAttended}/${totalBookings}` },
        ]}
        itemClassName="py-6"
      />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <DateFilterBar
          preset={csDatePreset}
          from={csRange.from}
          to={csRange.to}
          onPresetChange={(preset) => setCsDatePreset(preset)}
          onCustomApply={(from, to) => {
            setCsCustomFrom(from);
            setCsCustomTo(to);
            setCsDatePreset("custom");
          }}
        />
      </div>


      {/* The scroll wrapper sits around the table only, so the card heading does not scroll with it. */}
      <div data-help="bookings-coach-table" className="bg-muted/30 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-accent/20">
          <div className="flex items-center gap-2">
            <span className="w-1 h-4 rounded-full bg-accent" aria-hidden />
            <span className="text-sm font-semibold uppercase tracking-wide">Coach Attendance Breakdown</span>
          </div>
        </div>
        {csFailed ? (
          <AdminLoadFailed title="Couldn't load the coach breakdown" queries={[coachStatsQuery]} className="m-4" />
        ) : csLoading ? (
          <AdminLoading preset="rows" slow className="p-4" />
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-16">No data for this period.</p>
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full min-w-[700px]">
            <thead className="bg-muted/50">
              <tr className="border-b border-accent/20">
                <th className="text-left p-3 pl-5 font-black text-xs">Coach</th>
                <th className="text-left p-3 font-black text-xs">Classes Led</th>
                <th className="text-left p-3 font-black text-xs">Total Bookings</th>
                <th className="text-left p-3 font-black text-xs">Checked In</th>
                <th className="text-left p-3 font-black text-xs">No-Show</th>
                <th className="text-left p-3 font-black text-xs">Avg Fill Rate</th>
                <th className="text-left p-3 font-black text-xs">Check-in Rate</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                  <tr key={row.coach_name} className="border-b border-accent/10 hover:bg-muted/20">
                    <td className="p-3">
                      <CoachNameLink coachName={row.coach_name || "—"} onCoachClick={onCoachClick} className="font-semibold text-sm text-foreground" />
                    </td>
                    <td className="p-3 text-sm">{row.total_occurrences}</td>
                    <td className="p-3 text-sm">{row.total_bookings}</td>
                    <td className="p-3 text-sm">{row.total_attended}</td>
                    <td className="p-3 text-sm">{row.total_no_show}</td>
                    <td className="p-3">
                      {row.avg_fill_rate === null ? (
                        <span className="text-xs text-muted-foreground">—</span>
                      ) : (
                        <div className="flex items-center gap-2 min-w-[100px]">
                          <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                            <div
                              className={cn("h-full rounded-full", row.avg_fill_rate >= 70 ? "bg-accent" : row.avg_fill_rate >= 40 ? "bg-gym-amber" : "bg-gym-red")}
                              style={{ width: `${Math.min(row.avg_fill_rate, 100)}%` }}
                            />
                          </div>
                          <span className="text-xs font-semibold w-9 text-right">{row.avg_fill_rate}%</span>
                        </div>
                      )}
                    </td>
                    <td className="p-3">
                      {row.check_in_rate === null ? (
                        <span className="text-xs text-muted-foreground">—</span>
                      ) : (
                        <div className="flex items-center gap-2 min-w-[100px]">
                          <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                            <div
                              className={cn("h-full rounded-full", row.check_in_rate >= 80 ? "bg-accent" : row.check_in_rate >= 60 ? "bg-gym-amber" : "bg-gym-red")}
                              style={{ width: `${Math.min(row.check_in_rate, 100)}%` }}
                            />
                          </div>
                          <span className="text-xs font-semibold w-9 text-right">{row.check_in_rate}%</span>
                        </div>
                      )}
                    </td>
                  </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>
    </div>
  );
}
