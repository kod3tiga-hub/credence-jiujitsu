import { useEffect, useRef, useState, type ReactNode } from "react";
import { useCoachCheckIn, useCoachCheckOut, useCoachRoster, type RosterPerson } from "@/hooks/useCoachPortal";
import type { TimetableSession } from "@/hooks/usePortalWeekSessions";
import { useBeltNotSet } from "@/components/shared/BeltNotSetMark";
import { jakartaTime, toMinutes } from "@/lib/portalFormat";
import { classLevelLabel } from "@/lib/classLevel";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { statusToneColor } from "@/lib/statusTone";
import { hhmm, ON_TIME_GRACE_MIN, TEACHING_TONE, type CoachAttendance, type TeachingLabel, type TeachingSession } from "@/services/portal/coachTeaching";
import { beltRingColor, beltWithStripes } from "@/components/portal/portalTheme";
import { Chip, Tag, ClassPhotoImg, PButton, PHOTO_OVERLAY, PortalAvatar, PortalDialog, PRIMARY_BTN, SECONDARY_BTN } from "@/components/portal/PortalUI";
import { DrawnCheck, useHasChanged, useHeldValue } from "@/components/portal/PortalMotion";
import { SessionPhotosSection } from "@/components/shared/SessionPhotosSection";
import { LOAD_SAFETY, PortalLoadFailed } from "@/components/portal/PortalLoadState";
import { AttendanceFailureBox, type AttendanceFailure } from "@/components/portal/CoachRecovery";
import { loadFailed } from "@/lib/recoveryHelp";

/**
 * Pieces the coach pages share: the photo session card, the Check In / Check Out dialogs (check-in
 * has no photo), the roster list and the class detail.
 */

export const toneOf = (label: string) => TEACHING_TONE[label as TeachingLabel] ?? TEACHING_TONE.Upcoming;

/** Extra line on a session: assisting, moved today, or a special class label. */
export function sessionTag(s: TimetableSession, coachId: string | null | undefined): string {
  if (s.special) return s.special.label;
  if (s.changed) return `Changed for today · was ${s.changed.replace("Moved from ", "")}`;
  if (coachId && s.coachIds.length > 1 && s.coachIds[0] !== coachId) return `Assisting · Lead: ${s.coach.split(" · ")[0]}`;
  return "";
}

const Pill = ({ children, dot }: { children: ReactNode; dot?: string }) => (
  <span className={cn("flex min-w-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-bold uppercase tracking-[.06em] text-white", PHOTO_OVERLAY)}>
    {dot && <span className="h-2 w-2 flex-none rounded-full" style={{ background: dot }} />}
    <span className="truncate">{children}</span>
  </span>
);

const StatusPill = ({ children, dot, className }: { children: ReactNode; dot: string; className?: string }) => (
  <span className={cn("flex flex-none items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[13px] font-semibold text-white", PHOTO_OVERLAY, className)}>
    <span className="h-2 w-2 rounded-full" style={{ background: dot }} />
    {children}
  </span>
);

/** The design's photo card: class photo, kicker + status pills, time, name, line, actions. */
export function SessionCard({
  session, kicker, label, tag, line, lineLate, height = 250, muted, children, onOpen, compact,
}: {
  session: TimetableSession;
  kicker: string;
  label?: string;
  tag?: string;
  line: string;
  lineLate?: boolean;
  height?: number;
  muted?: boolean;
  children?: ReactNode;
  onOpen?: () => void;
  compact?: boolean;
}) {
  // A status that changes while the card is on screen (Check-in open → On Time → Checked out)
  // lands with a small pop; the first paint does not animate.
  const statusChanged = useHasChanged(label ?? "");
  const statusPill = label && <StatusPill key={label} dot={statusToneColor(toneOf(label))} className={statusChanged ? "portal-status-in" : undefined}>{label}</StatusPill>;
  const head = (
    <>
      <span className="flex items-baseline gap-2.5">
        <span className="text-[24px] font-semibold leading-[1.1] tracking-[-.01em] tabular-nums" style={{ color: muted ? "#a6a6a6" : "#ffffff" }}>{session.start}</span>
        <span className="whitespace-nowrap text-[15px] font-semibold text-portal-soft">{compact ? "WIB" : `– ${session.end} WIB`}</span>
      </span>
      <span className="text-[18px] font-semibold" style={{ color: muted ? "#a6a6a6" : "#ffffff" }}>{session.name}</span>
      <span className="text-[15px] [text-wrap:pretty]" style={{ color: lineLate ? "#fbbf24" : compact ? (muted ? "#e5e5e5" : "#a6a6a6") : "#a6a6a6" }}>{line}</span>
    </>
  );
  return (
    <div className="relative flex flex-col overflow-hidden rounded-xl border border-portal-edge bg-portal-card shadow-[0_8px_24px_rgba(0,0,0,.4)]">
      <div className="relative flex-none overflow-hidden bg-portal-raised" style={{ height }}>
        <div className="absolute inset-0" style={{ filter: muted ? "grayscale(1) brightness(.6)" : undefined }}>
          <ClassPhotoImg src={session.image} />
        </div>
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[72px] bg-[linear-gradient(180deg,rgba(10,10,10,.5)_0%,rgba(10,10,10,0)_100%)]" />
        <div className={cn("absolute flex items-center gap-2", compact ? "left-3 right-3 top-3" : "left-4 right-4 top-4 flex-wrap")}>
          <Pill dot="#8db097">{kicker}</Pill>
          {!compact && statusPill}
          {tag && <Pill>{tag}</Pill>}
          {compact && label && <span className="ml-auto">{statusPill}</span>}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-3.5 bg-portal-card p-4 text-white">
        {onOpen ? (
          <button type="button" onClick={onOpen} aria-label={`Class details for ${session.name}`} className="flex w-full flex-col gap-1 border-0 bg-transparent p-0 text-left">{head}</button>
        ) : (
          <div className="flex flex-col gap-1">{head}</div>
        )}
        {children && <div className="mt-auto flex flex-col gap-2.5">{children}</div>}
      </div>
    </div>
  );
}

export function WaitBar({ opensAt }: { opensAt: string }) {
  return (
    <div className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl border border-portal-edge bg-portal-raised text-[15px] font-medium text-portal-soft">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
      Check-in opens at {opensAt}
    </div>
  );
}

export function DoneBar() {
  return (
    <div className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl border border-portal-edge bg-portal-raised text-[15px] font-medium text-white">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M20 6 9 17l-5-5" /></svg>
      Session complete
    </div>
  );
}

export const opensAt = (s: { start: string }) => hhmm(toMinutes(s.start) - 30);

// Check in / check out

export function CheckInDialog({ session: sessionProp, open, onOpenChange, desktop, nowMin }: {
  session: TeachingSession | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  desktop: boolean;
  nowMin: number;
}) {
  const checkIn = useCoachCheckIn();
  // The caller clears the session on close; keep it on screen while the dialog animates out.
  const session = useHeldValue(sessionProp);
  const [busy, setBusy] = useState(false);
  // Phone: the recorded check-in shows itself (drawn check + On Time / Late) for a moment
  // before the dialog closes; a tap closes it at once.
  // `at` / `late` are null when Try again found an earlier check-in: its time is not this one.
  const [done, setDone] = useState<{ at: string | null; late: boolean | null } | null>(null);
  // A check-in that failed stays in the dialog with Try again; a fresh open starts clean.
  const [failure, setFailure] = useState<AttendanceFailure | null>(null);
  const closeTimer = useRef<number>();

  useEffect(() => {
    if (open) { setDone(null); setFailure(null); }
    return () => window.clearTimeout(closeTimer.current);
  }, [open]);

  const late = !!session && nowMin > toMinutes(session.start) + ON_TIME_GRACE_MIN;

  const confirm = async () => {
    if (!session) return;
    setBusy(true);
    const result = await checkIn(session);
    setBusy(false);
    if (result.success === false) return setFailure({ error: result.error, unclear: !!result.unclear });
    setFailure(null);
    // The recorded status; unknown only when Try again found an earlier check-in it could not read.
    const late = result.status === null ? null : result.status === "late";
    const at = result.recovered ? null : hhmm(nowMin);
    // Phone: the dialog's own success pill says it; the toast is for desktop only.
    if (desktop) {
      toast({ title: `Checked in${at ? ` ${at}` : ""}${late === null ? "" : ` · ${late ? "Late" : "On time"}`}.` });
      onOpenChange(false);
    }
    else {
      setDone({ at, late });
      closeTimer.current = window.setTimeout(() => onOpenChange(false), 1100);
    }
  };

  const row = (k: string, v: ReactNode) => (
    <div className="flex justify-between gap-3"><span className="text-[15px] text-portal-sub">{k}</span><span className="whitespace-nowrap text-[15px] font-semibold text-white">{v}</span></div>
  );
  return (
    <PortalDialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)} width={460} label="Check In" className={cn("gap-4", !desktop && "p-5")}>
      <div className="flex flex-col gap-1">
        <span className={cn("text-white", desktop ? "text-[26px] font-bold" : "text-[24px] font-semibold leading-[1.2]")}>Check In</span>
        <span className="truncate text-[15px] text-portal-sub">{session?.name} · {session?.start}–{session?.end}</span>
      </div>
      <div className={cn("flex flex-col gap-2 rounded-xl p-4", desktop ? "bg-portal-raised" : "bg-portal-chip")}>
        {row("Class starts", session?.start ?? "—")}
        {row("Checking in", hhmm(nowMin))}
        {row("Recorded as", <span style={{ color: statusToneColor(TEACHING_TONE[late ? "Late" : "On Time"]) }}>{late ? "Late" : "On Time"}</span>)}
      </div>
      <p className="-mt-1 m-0 text-[14px] text-portal-sub">On Time until {session ? hhmm(toMinutes(session.start) + ON_TIME_GRACE_MIN) : "—"}. Add session photos from the class page.</p>
      {failure && !done && session && <AttendanceFailureBox action="check-in" {...failure} session={session} onRetry={confirm} />}
      {done ? (
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          aria-live="polite"
          className="portal-success-in flex min-h-14 w-full items-center justify-center gap-2.5 rounded-xl bg-portal-sage text-[16px] font-bold text-portal-bg"
        >
          <DrawnCheck ring size={24} strokeWidth={2.25} />
          {done.at ? `Checked in · ${done.at}` : "Checked in"}
          {/* Dark chip on the sage pill: the tone's text colour stays readable. */}
          {done.late !== null && (
            <span className="portal-chip-pop whitespace-nowrap rounded-full bg-portal-bg px-2 py-0.5 text-[12px] font-bold" style={{ color: statusToneColor(TEACHING_TONE[done.late ? "Late" : "On Time"]) }}>
              {done.late ? "Late" : "On Time"}
            </span>
          )}
        </button>
      ) : (
      <div className={desktop ? "flex justify-end gap-2.5" : "grid grid-cols-[1fr_1.4fr] gap-2"}>
        <PButton tier="secondary" disabled={busy} onClick={() => onOpenChange(false)} className={desktop ? cn(SECONDARY_BTN, "min-h-12 px-5 text-[15px]") : "min-h-14 whitespace-nowrap rounded-xl border border-portal-edge bg-portal-card text-[16px] font-semibold text-white"}>Cancel</PButton>
        <PButton tier="primary" disabled={busy} onClick={confirm} className={cn(PRIMARY_BTN, desktop ? "min-h-12 px-6 text-[15px]" : "min-h-14 text-[16px]")}>
          {busy ? "Checking in…" : "Confirm Check In"}
        </PButton>
      </div>
      )}
    </PortalDialog>
  );
}

export function CheckOutDialog({ session: sessionProp, attendance: attendanceProp, open, onOpenChange, desktop, nowMin }: {
  session: TeachingSession | null;
  attendance: CoachAttendance | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  desktop: boolean;
  nowMin: number;
}) {
  const session = useHeldValue(sessionProp);
  const attendance = useHeldValue(attendanceProp);
  const checkOut = useCoachCheckOut();
  const [busy, setBusy] = useState(false);
  // Phone: the recorded check-out shows itself (drawn check + minutes) before the dialog closes.
  // Null when Try again found an earlier check-out: its time and minutes are not this one's.
  const [done, setDone] = useState<{ at: string; minutes: number } | null | "recovered">(null);
  // A check-out that failed stays in the dialog with Try again.
  const [failure, setFailure] = useState<AttendanceFailure | null>(null);
  const closeTimer = useRef<number>();
  useEffect(() => {
    if (open) { setDone(null); setFailure(null); }
    return () => window.clearTimeout(closeTimer.current);
  }, [open]);
  const inMin = attendance ? toMinutes(jakartaTime(attendance.checked_in_at)) : 0;
  const minutes = attendance && session ? Math.max(0, nowMin - Math.max(inMin, toMinutes(session.start))) : 0;
  const confirm = async () => {
    if (!attendance) return;
    setBusy(true);
    const result = await checkOut(attendance.id);
    setBusy(false);
    if (result.success === false) return setFailure({ error: result.error, unclear: !!result.unclear });
    setFailure(null);
    if (desktop) {
      toast({ title: result.recovered ? "Checked out." : `Checked out ${hhmm(nowMin)} · ${minutes} minutes taught.` });
      onOpenChange(false);
    }
    else {
      setDone(result.recovered ? "recovered" : { at: hhmm(nowMin), minutes });
      closeTimer.current = window.setTimeout(() => onOpenChange(false), 1100);
    }
  };
  const row = (k: string, v: string) => (
    <div className="flex justify-between gap-3"><span className="text-[15px] text-portal-sub">{k}</span><span className="whitespace-nowrap text-[15px] font-semibold text-white">{v}</span></div>
  );
  return (
    <PortalDialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)} width={460} label="Check Out" className={cn("gap-4", !desktop && "p-5")}>
      <div className="flex flex-col gap-1">
        <span className={cn("text-white", desktop ? "text-[26px] font-bold" : "text-[24px] font-semibold leading-[1.2]")}>Check Out</span>
        <span className="truncate text-[15px] text-portal-sub">{session?.name} · {session?.start}–{session?.end}</span>
      </div>
      <div className={cn("flex flex-col gap-2 rounded-xl p-4", desktop ? "bg-portal-raised" : "bg-portal-chip")}>
        {row("Checked in", attendance ? jakartaTime(attendance.checked_in_at) : "—")}
        {row("Checking out", hhmm(nowMin))}
        {row("Minutes taught", `${minutes} minutes`)}
      </div>
      {failure && !done && session && <AttendanceFailureBox action="check-out" {...failure} session={session} onRetry={confirm} />}
      {done ? (
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          aria-live="polite"
          className="portal-success-in flex min-h-14 w-full items-center justify-center gap-2.5 rounded-xl bg-portal-sage text-[16px] font-bold text-portal-bg"
        >
          <DrawnCheck ring size={24} strokeWidth={2.25} />
          {done === "recovered" ? "Checked out" : (
            <>
              Checked out · {done.at}
              <span className="portal-chip-pop whitespace-nowrap rounded-full bg-portal-bg px-2 py-0.5 text-[12px] font-bold text-portal-sage">{done.minutes} min</span>
            </>
          )}
        </button>
      ) : (
      <div className={desktop ? "flex justify-end gap-2.5" : "grid grid-cols-[1fr_1.4fr] gap-2"}>
        <PButton tier="secondary" disabled={busy} onClick={() => onOpenChange(false)} className={desktop ? cn(SECONDARY_BTN, "min-h-12 px-5 text-[15px]") : "min-h-14 whitespace-nowrap rounded-xl border border-portal-edge bg-portal-card text-[16px] font-semibold text-white"}>Not Yet</PButton>
        <PButton tier="primary" disabled={busy} onClick={confirm} className={cn(PRIMARY_BTN, desktop ? "min-h-12 px-6 text-[15px]" : "min-h-14 text-[16px]")}>{busy ? "Checking out…" : "Confirm Check Out"}</PButton>
      </div>
      )}
    </PortalDialog>
  );
}

// Roster and class detail

/** True when a health note says more than "None". */
const hasHealthNote = (p: RosterPerson) =>
  !!p.support || (!!p.medical && !/^(none|no|-|n\/a|tidak ada)\.?$/i.test(p.medical.trim()));

export function RosterRow({ p, size = 36 }: { p: RosterPerson; size?: number }) {
  const [open, setOpen] = useState(false);
  const beltNotSet = useBeltNotSet({ memberId: p.memberId });
  const health = hasHealthNote(p);
  return (
    <div className="flex flex-col border-b border-portal-line">
    <div className="flex items-center gap-3 py-1.5" style={{ minHeight: size === 36 ? 56 : 64 }}>
      <PortalAvatar name={p.name} size={size - 6} ring={beltRingColor(p.belt)} ringWidth={3} fontSize={size === 36 ? 12 : 13} />
      <span className="flex min-w-0 flex-1 flex-col gap-px">
        <span className={cn("truncate font-semibold text-white", size === 36 ? "text-[15px]" : "text-[16px]")}>{p.name}</span>
        <span className={cn("truncate text-portal-sub", size === 36 ? "text-[13px]" : "text-[14px]")}>{beltWithStripes(p.belt, p.stripes)}{p.isChild ? " · Kids" : ""}</span>
      </span>
      {beltNotSet && <span className="flex-none whitespace-nowrap rounded-full border border-[rgba(56,189,248,.4)] bg-[rgba(56,189,248,.1)] px-2 py-0.5 text-[12px] font-medium text-[#7dd3fc]">Belt not set</span>}
      {p.noPhotos && <span className="flex-none whitespace-nowrap rounded-full border border-[rgba(248,113,113,.4)] bg-[rgba(248,113,113,.1)] px-2 py-0.5 text-[12px] font-medium text-portal-red">No photos</span>}
      {health && (
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="-my-2.5 flex min-h-11 flex-none items-center border-0 bg-transparent p-0">
          <span className="whitespace-nowrap rounded-full border border-[rgba(251,191,36,.4)] bg-[rgba(251,191,36,.1)] px-2 py-0.5 text-[12px] font-medium text-portal-amber">Health note</span>
        </button>
      )}
      {p.pass && <span className="flex-none whitespace-nowrap rounded-full border border-dashed border-portal-off px-2 py-0.5 text-[12px] font-medium text-portal-soft">{p.pass}</span>}
    </div>
    {health && open && (
      <div className="mb-2 flex flex-col gap-1 rounded-xl bg-portal-raised px-3 py-2.5 text-[14px] leading-[1.5] text-portal-soft">
        {p.medical && <span><span className="font-semibold text-white">Medical:</span> {p.medical}</span>}
        {p.support && <span><span className="font-semibold text-white">Comfort note:</span> {p.support}</span>}
        <span className="text-[12px] text-portal-sub">Confidential — for the coaches of this class only.</span>
      </div>
    )}
    </div>
  );
}

export const ROSTER_NOTE = "Ring = belt colour · dashed tag = Visit Pass or Free Trial guest · “No photos” = do not photograph or film.";

export function useSessionRoster(s: { scheduleId: string; date: string } | null) {
  return useCoachRoster(s?.scheduleId ?? null, s?.date ?? null);
}

/** Booked count, capacity line and bar width for a session (capacity 0 = no limit). */
export function capacityLine(booked: number, capacity: number): { capLine: string; pct: string } {
  if (!capacity) return { capLine: "No spot limit", pct: booked ? "100%" : "0%" };
  return { capLine: `${booked} of ${capacity} spots`, pct: `${Math.min(100, Math.round((booked / capacity) * 100))}%` };
}

/** The class detail body - the desktop drawer and the phone page. */
export function ClassDetailBody({ s, mine, when, desktop, limit }: { s: TimetableSession; mine: boolean; when: string; desktop: boolean; limit?: number }) {
  const rosterQ = useSessionRoster(s);
  const { data: roster = [], isPending } = rosterQ;
  const rosterFailed = loadFailed(rosterQ);
  const [all, setAll] = useState(false);
  const shown = limit && !all ? roster.slice(0, limit) : roster;
  const cap = capacityLine(roster.length, s.capacity);
  const facts: [string, string][] = [["Coach", s.coach || "—"], ["Level", s.level ? classLevelLabel(s.level) : "All levels"], ...(s.room ? [["Location", s.room] as [string, string]] : [])];
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span data-portal-title={desktop ? undefined : ""} className={desktop ? "text-[28px] font-bold leading-[1.15]" : "text-[26px] font-semibold leading-[1.2] text-white [text-wrap:balance]"}>{s.name}</span>
          {mine && <Tag tone="accent">You teach</Tag>}
          {s.cancelled && <Chip tone={TEACHING_TONE.Cancelled}>Cancelled</Chip>}
        </div>
        <span className={cn("text-[16px]", desktop ? "text-portal-soft" : "text-white")}>{when}</span>
      </div>
      <div className="border-y border-portal-line">
        {facts.map(([k, v], i) => (
          <div key={k} className="flex items-baseline justify-between gap-3 py-3" style={{ borderTop: i ? "1px solid #262626" : undefined }}>
            <span className="flex-none text-[15px] text-portal-sub">{k}</span>
            <span className="min-w-0 text-right text-[15px] font-semibold text-white">{v}</span>
          </div>
        ))}
      </div>
      {s.description && (
        desktop ? <p className="m-0 text-[16px] leading-[1.55] text-portal-soft">{s.description}</p> : (
          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-sage">About the class</span>
            <p className="m-0 text-[16px] leading-[1.55] text-portal-soft [text-wrap:pretty]">{s.description}</p>
          </div>
        )
      )}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between gap-3">
          <span className="whitespace-nowrap text-[13px] font-bold uppercase tracking-[.06em] text-portal-sage">Who’s booked{rosterFailed ? "" : ` · ${roster.length}`}</span>
          {!rosterFailed && <span className="whitespace-nowrap text-[14px] text-portal-sub">{cap.capLine}</span>}
        </div>
        {!rosterFailed && <div className="h-1.5 overflow-hidden rounded-full bg-portal-line"><div className="h-full rounded-full bg-portal-sage" style={{ width: cap.pct }} /></div>}
        {/* Never "Nobody has booked" (nor an empty bar) when the list did not load. */}
        {rosterFailed && (
          <PortalLoadFailed title="Couldn't load who's booked" safety={LOAD_SAFETY.roster} page="Class details" queries={[rosterQ]} />
        )}
        <div className="flex flex-col">{shown.map((p, i) => <RosterRow key={`${p.name}-${i}`} p={p} size={desktop ? 36 : 40} />)}</div>
        {limit && !all && roster.length > limit && (
          <button type="button" onClick={() => setAll(true)} className="min-h-12 w-full whitespace-nowrap rounded-xl border border-portal-edge bg-transparent text-[16px] font-semibold text-white">Show all {roster.length}</button>
        )}
        {!isPending && !rosterFailed && roster.length === 0 && <p className="m-0 text-[15px] text-portal-sub">Nobody has booked this class yet.</p>}
        <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">{ROSTER_NOTE}</p>
      </div>
      {mine && !s.cancelled && (
        <SessionPhotosSection
          variant="portal"
          desktop={desktop}
          canAdd
          noPhotosCount={roster.filter((p) => p.noPhotos).length}
          target={{ scheduleId: s.scheduleId, date: s.date, start: s.start, classId: s.classId, className: s.name }}
        />
      )}
    </>
  );
}
