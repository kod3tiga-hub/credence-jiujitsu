import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, Loader2, ShieldCheck } from "lucide-react";
import { AdminLoading } from "@/components/admin/AdminLoadState";
import { useConfirm } from "@/components/shared/ConfirmDialogProvider";
import { toast } from "@/hooks/use-toast";
import { todayJakartaYmd } from "@/lib/format";
import { nowJakartaMinutes, toMinutes } from "@/lib/portalFormat";
import { CHECK_IN_OPENS_MIN } from "@/services/portal/coachTeaching";
import { adminCheckInCoach, adminCheckOutCoach } from "@/services/coaches/coachAttendanceAdmin";
import { refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ImageLightbox } from "@/components/shared/ImageLightbox";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { FORM_LABEL_CLS } from "@/lib/formStyles";

/**
 * Coach check-in for one class session, shown inside the selected session panel.
 *
 * "Missed" is never stored: it is an assigned coach with no attendance row once the
 * session has ended, so the roster is assembled from the schedule, not the table.
 *
 * A session whose slot (or class) was deleted has no schedule left to read, so it shows
 * the check-ins recorded for it - matched by date and class - and no "missed" rows.
 *
 * Staff can check a coach in or out here - at the moment of the click, from 30 minutes before
 * the start, also after the class. Check-in takes no photo; a row that has one still shows it
 * in the detail dialog.
 */

interface Props {
  scheduleId: string | null;
  occurrenceDate: string;
  /** The card's class, used to match check-ins once the slot is gone. */
  classId?: string | null;
  className?: string;
}

interface AttendanceRow {
  id: string;
  coach_id: string;
  session_date: string;
  checked_in_at: string;
  check_in_status: "on_time" | "late";
  checked_out_at: string | null;
  scheduled_start_at: string;
  scheduled_end_at: string;
  photo_path: string | null;
  recorded_by: string | null;
  checked_out_by: string | null;
}

type RowStatus = "on_time" | "late" | "checked_out" | "missed" | "pending";

const STATUS_META: Record<RowStatus, { label: string; cls: string }> = {
  on_time:     { label: "On Time",     cls: "bg-green-600/10 text-green-500 border-green-600/30" },
  late:        { label: "Late",        cls: "bg-amber-500/10 text-amber-500 border-amber-500/30" },
  checked_out: { label: "Checked out", cls: "bg-accent/10 text-accent border-accent/30" },
  missed:      { label: "Missed",      cls: "bg-destructive/10 text-destructive border-destructive/30" },
  pending:     { label: "Not yet",     cls: "bg-muted text-muted-foreground border-border" },
};

const clockOf = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false }) : "—";
const minutesBetween = (fromIso: string, toIso: string) =>
  Math.max(0, Math.round((new Date(toIso).getTime() - new Date(fromIso).getTime()) / 60000));

/** Names of the staff who recorded a check-in or check-out by hand. */
async function fetchStaffNames(rows: AttendanceRow[]): Promise<Record<string, string>> {
  const ids = [...new Set(rows.flatMap((r) => [r.recorded_by, r.checked_out_by]).filter(Boolean))] as string[];
  if (!ids.length) return {};
  const { data } = await supabase.from("users").select("id, full_name").in("id", ids);
  const names: Record<string, string> = {};
  for (const u of (data as { id: string; full_name: string | null }[]) || []) names[u.id] = u.full_name || "Staff";
  return names;
}

export default function CoachCheckInPanel({ scheduleId, occurrenceDate, classId = null, className = "" }: Props) {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<{ name: string; row: AttendanceRow } | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [busyCoach, setBusyCoach] = useState<string | null>(null);
  const slotDeleted = !scheduleId;
  const confirm = useConfirm();
  const queryClient = useQueryClient();

  const enabled = open && (!!scheduleId || !!classId || !!className);
  const { data, isPending } = useQuery({
    queryKey: ["admin", "coach-attendance", scheduleId, occurrenceDate, classId, className],
    enabled,
    staleTime: 30_000,
    queryFn: async () => {
      if (slotDeleted) {
        // Only what was recorded survives: the check-ins for this date and class.
        const base = supabase
          .from("coach_session_attendance")
          .select("id, coach_id, session_date, checked_in_at, check_in_status, checked_out_at, scheduled_start_at, scheduled_end_at, photo_path, recorded_by, checked_out_by")
          .is("schedule_id", null)
          .eq("session_date", occurrenceDate);
        const { data: recorded } = await (classId
          ? base.eq("class_id", classId)
          : base.is("class_id", null).eq("class_name_snapshot", className));

        const rowsRecorded = (recorded || []) as AttendanceRow[];
        const coachIds = [...new Set(rowsRecorded.map((r) => r.coach_id))];
        const names: Record<string, string> = {};
        if (coachIds.length > 0) {
          const { data: coaches } = await supabase.from("coaches").select("id, full_name").in("id", coachIds);
          for (const c of coaches || []) names[c.id] = c.full_name || "Coach";
        }
        const attendance = new Map<string, AttendanceRow>();
        for (const row of rowsRecorded) attendance.set(row.coach_id, row);
        const staffNames = await fetchStaffNames(rowsRecorded);
        return { coachIds, names, attendance, staffNames, startTime: null as string | null, endTime: null as string | null };
      }

      // Who was assigned to teach: the template, with this date's override applied.
      const [slotRes, overrideRes, attendanceRes] = await Promise.all([
        supabase
          .from("class_schedule")
          .select("coach_id, extra_coach_ids, start_time, end_time")
          .eq("id", scheduleId as string)
          .maybeSingle(),
        supabase
          .from("schedule_overrides")
          .select("coach_id, extra_coach_ids, start_time, end_time")
          .eq("schedule_id", scheduleId as string)
          .eq("override_date", occurrenceDate)
          .maybeSingle(),
        supabase
          .from("coach_session_attendance")
          .select("id, coach_id, session_date, checked_in_at, check_in_status, checked_out_at, scheduled_start_at, scheduled_end_at, photo_path, recorded_by, checked_out_by")
          .eq("schedule_id", scheduleId as string)
          .eq("session_date", occurrenceDate),
      ]);

      const slot = slotRes.data as any;
      const ov = overrideRes.data as any;
      const mainCoach: string | null = ov?.coach_id ?? slot?.coach_id ?? null;
      const extra: string[] = ov?.extra_coach_ids ?? slot?.extra_coach_ids ?? [];
      const endTime: string | null = ov?.end_time ?? slot?.end_time ?? null;
      const startTime: string | null = ov?.start_time ?? slot?.start_time ?? null;

      const coachIds = [...new Set([mainCoach, ...extra].filter(Boolean))] as string[];
      const names: Record<string, string> = {};
      if (coachIds.length > 0) {
        const { data: coaches } = await supabase
          .from("coaches")
          .select("id, full_name")
          .in("id", coachIds);
        for (const c of ((coaches as any[]) || [])) names[c.id] = c.full_name || "Coach";
      }

      const attendance = new Map<string, AttendanceRow>();
      for (const row of ((attendanceRes.data as AttendanceRow[]) || [])) {
        attendance.set(row.coach_id, row);
      }

      const staffNames = await fetchStaffNames([...attendance.values()]);
      return { coachIds, names, attendance, staffNames, startTime, endTime };
    },
  });

  const rows = useMemo(() => {
    if (!data) return [];
    const sessionEnded =
      !!data.endTime && new Date(`${occurrenceDate}T${data.endTime}`).getTime() < Date.now();

    return data.coachIds.map((coachId) => {
      const row = data.attendance.get(coachId) ?? null;
      const status: RowStatus = row
        ? (row.checked_out_at ? "checked_out" : row.check_in_status)
        : sessionEnded
          ? "missed"
          : "pending";
      return { coachId, name: data.names[coachId] || "Coach", row, status };
    });
  }, [data, occurrenceDate]);

  // Staff may check a coach in from 30 minutes before the start (Jakarta), with no closing time.
  const today = todayJakartaYmd();
  const checkInOpen = !slotDeleted && !!data?.startTime && (
    occurrenceDate < today
    || (occurrenceDate === today && nowJakartaMinutes() >= toMinutes(data.startTime) - CHECK_IN_OPENS_MIN)
  );

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "coach-attendance"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "coach-attendance-report"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "coach-reports"] });
  };

  const checkIn = async (coachId: string, name: string) => {
    if (!scheduleId) return;
    const ok = await confirm({
      title: "CHECK IN COACH",
      description: `Record ${name} as checked in now? On Time or Late is decided by the time of this click.`,
      confirmLabel: "Check in",
    });
    if (!ok) return;
    if (refusedOffline(`Couldn't check in ${name}`)) return;
    setBusyCoach(coachId);
    const result = await adminCheckInCoach(coachId, scheduleId, occurrenceDate);
    setBusyCoach(null);
    refresh();
    if (result.success === false) {
      // A refusal the function raised keeps its words ("Check-in opens 30 minutes before…").
      showFailureToast({ title: `Couldn't check in ${name}`, error: result.cause, unchanged: "Nothing was recorded." });
      return;
    }
    toast({ title: `${name} checked in · ${result.data === "late" ? "Late" : "On Time"}` });
  };

  const checkOut = async (coachId: string, name: string, row: AttendanceRow) => {
    const ok = await confirm({
      title: "CHECK OUT COACH",
      description: `Record ${name} as checked out now?`,
      confirmLabel: "Check out",
    });
    if (!ok) return;
    if (refusedOffline(`Couldn't check out ${name}`)) return;
    setBusyCoach(coachId);
    const result = await adminCheckOutCoach(row.id);
    setBusyCoach(null);
    refresh();
    if (result.success === false) {
      showFailureToast({ title: `Couldn't check out ${name}`, error: result.cause, unchanged: "Nothing was recorded." });
      return;
    }
    toast({ title: `${name} checked out` });
  };

  const openDetail = async (name: string, row: AttendanceRow) => {
    setDetail({ name, row });
    setPhotoUrl(null);
    setPhotoFailed(false);
    if (!row.photo_path) return;
    const { data: signed } = await supabase.storage
      .from("coach-attendance-photos")
      .createSignedUrl(row.photo_path, 300);
    if (signed?.signedUrl) setPhotoUrl(signed.signedUrl);
    else setPhotoFailed(true);
  };

  if (!scheduleId && !classId && !className) return null;

  return (
    <div className="border-t border-border">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-4 py-3 text-sm font-medium hover:bg-muted/30 transition-colors"
      >
        <span className="flex items-center gap-2">
          <ShieldCheck className="h-3.5 w-3.5 text-muted-foreground" />
          Coach Check-in
          {data && (
            <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground leading-none">
              {rows.filter((r) => r.row).length}/{rows.length}
            </span>
          )}
        </span>
        {open ? <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" /> : <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />}
      </button>

      {open && (
        <div className="px-4 pb-4">
          {/* isPending, not isLoading: offline a first load is paused and isLoading is false. */}
          {enabled && isPending ? (
            <AdminLoading preset="rows" count={2} />
          ) : rows.length === 0 ? (
            <p className="py-3 text-center text-xs italic text-muted-foreground">
              {slotDeleted ? "No coach check-in was recorded for this session." : "No coach is assigned to this session."}
            </p>
          ) : (
            <>
            {slotDeleted && (
              <p className="pb-2 text-[11px] text-muted-foreground">
                This session's schedule slot was deleted. The check-ins recorded for it are kept.
              </p>
            )}
            <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-xs">
              <thead>
                <tr className="border-b border-border text-left text-[10px] uppercase tracking-wide text-muted-foreground">
                  <th className="pb-2 pr-3 font-medium">Coach</th>
                  <th className="pb-2 pr-3 font-medium">Status</th>
                  <th className="pb-2 pr-3 font-medium">Scheduled</th>
                  <th className="pb-2 pr-3 font-medium">Actual</th>
                  <th className="pb-2 pr-3 font-medium">Taught</th>
                  <th className="pb-2 font-medium" />
                </tr>
              </thead>
              <tbody>
                {rows.map(({ coachId, name, row, status }) => {
                  const meta = STATUS_META[status];
                  return (
                    <tr key={coachId} className="border-b border-border/40 last:border-0">
                      <td className="py-2 pr-3 font-medium">{name}</td>
                      <td className="py-2 pr-3">
                        <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-semibold", meta.cls)}>
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap text-muted-foreground tabular-nums">
                        {data?.startTime
                          ? `${data.startTime.slice(0, 5)} – ${data.endTime?.slice(0, 5) ?? ""}`
                          : row
                            ? `${clockOf(row.scheduled_start_at)} – ${clockOf(row.scheduled_end_at)}`
                            : "—"}
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap text-muted-foreground tabular-nums">
                        {row ? `${clockOf(row.checked_in_at)} – ${clockOf(row.checked_out_at)}` : "—"}
                      </td>
                      <td className="py-2 pr-3 text-muted-foreground tabular-nums">
                        {row?.checked_out_at ? `${minutesBetween(row.checked_in_at, row.checked_out_at)} min` : "—"}
                      </td>
                      <td className="py-2">
                        <span className="flex items-center justify-end gap-1">
                          {!row && checkInOpen && (
                            <button
                              type="button"
                              disabled={busyCoach === coachId}
                              onClick={() => void checkIn(coachId, name)}
                              data-help="bookings-coach-checkin-action"
                              className="whitespace-nowrap rounded-lg border border-accent/40 px-2 py-1 text-[11px] font-semibold text-accent transition-colors hover:bg-accent/10 disabled:pointer-events-none disabled:opacity-50"
                            >
                              {busyCoach === coachId ? "Checking in…" : "Check in"}
                            </button>
                          )}
                          {row && !row.checked_out_at && !slotDeleted && (
                            <button
                              type="button"
                              disabled={busyCoach === coachId}
                              onClick={() => void checkOut(coachId, name, row)}
                              className="whitespace-nowrap rounded-lg border border-border px-2 py-1 text-[11px] font-semibold text-foreground transition-colors hover:border-accent/50 disabled:pointer-events-none disabled:opacity-50"
                            >
                              {busyCoach === coachId ? "Checking out…" : "Check out"}
                            </button>
                          )}
                          {row && (
                            <button
                              type="button"
                              onClick={() => void openDetail(name, row)}
                              className="whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-accent/10 hover:text-accent"
                            >
                              View detail
                            </button>
                          )}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
            </>
          )}
        </div>
      )}

      <Dialog open={!!detail} onOpenChange={(o) => { if (!o) { setDetail(null); setPhotoUrl(null); setLightboxSrc(null); } }}>
        <DialogContent className="max-w-2xl w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
          <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
            <DialogTitle className="text-2xl font-black tracking-wider">
              <span className="text-muted-foreground/50">COACH</span>{" "}
              <span className="text-foreground">CHECK-IN</span>
            </DialogTitle>
          </DialogHeader>

          {detail && (
            <div
              className="flex-1 space-y-4 overflow-y-auto px-6 pb-6
                [&::-webkit-scrollbar]:w-1.5
                [&::-webkit-scrollbar-track]:bg-transparent
                [&::-webkit-scrollbar-thumb]:bg-sage/40
                [&::-webkit-scrollbar-thumb]:rounded-full
                [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
              style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-[11px] text-muted-foreground">Coach</p>
                  <p className="text-sm font-semibold text-foreground">{detail.name}</p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-[11px] text-muted-foreground">Status</p>
                  <p className="text-sm font-semibold text-foreground">
                    {detail.row.check_in_status === "late" ? "Late" : "On Time"}
                    {detail.row.checked_out_at ? " · checked out" : ""}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-[11px] text-muted-foreground">Scheduled</p>
                  <p className="text-sm text-foreground tabular-nums">
                    {clockOf(detail.row.scheduled_start_at)} – {clockOf(detail.row.scheduled_end_at)}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-[11px] text-muted-foreground">Actual</p>
                  <p className="text-sm text-foreground tabular-nums">
                    {clockOf(detail.row.checked_in_at)} – {clockOf(detail.row.checked_out_at)}
                    {detail.row.checked_out_at
                      ? ` · ${minutesBetween(detail.row.checked_in_at, detail.row.checked_out_at)} min`
                      : ""}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-border bg-card p-4">
                <p className="text-[11px] text-muted-foreground">Recorded by</p>
                <p className="text-sm text-foreground">
                  Check-in: {detail.row.recorded_by ? (data?.staffNames[detail.row.recorded_by] || "Staff") : "the coach"}
                  {detail.row.checked_out_at
                    ? ` · Check-out: ${detail.row.checked_out_by ? (data?.staffNames[detail.row.checked_out_by] || "Staff") : "the coach"}`
                    : ""}
                </p>
              </div>

              {detail.row.photo_path && (
              <div className="space-y-1.5">
                <p className={FORM_LABEL_CLS}>Check-in Photo</p>
                {photoUrl ? (
                  <button type="button" onClick={() => setLightboxSrc(photoUrl)} className="block w-full">
                    <img
                      src={photoUrl}
                      alt={`Check-in photo from ${detail.name}`}
                      className="max-h-80 w-full rounded-xl border border-border object-contain bg-background"
                    />
                  </button>
                ) : (
                  <div className="flex h-40 items-center justify-center rounded-xl border border-border bg-card">
                    {photoFailed
                      ? <p className="text-xs text-muted-foreground">The photo could not be shown.</p>
                      : <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
                  </div>
                )}
              </div>
              )}
            </div>
          )}

          <ImageLightbox
            src={lightboxSrc}
            alt="Coach check-in photo"
            open={!!lightboxSrc}
            onOpenChange={(o) => { if (!o) setLightboxSrc(null); }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
