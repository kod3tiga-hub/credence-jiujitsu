import { useMemo, useState } from "react";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { useLocation, useNavigate } from "react-router-dom";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import {
  teachingOf, useClock, useCoachAttendance, useCoachDates, useCoachParticipantBookings, useCoachTimetable,
} from "@/hooks/useCoachPortal";
import type { TimetableSession } from "@/hooks/usePortalWeekSessions";
import { daysBetween, monthLong, weekdayOf } from "@/lib/portalFormat";
import { cn } from "@/lib/utils";
import { teachingState } from "@/services/portal/coachTeaching";
import { RowChevron, Chip, PageTitle } from "@/components/portal/PortalUI";
import { ClassDetailBody, toneOf } from "@/components/portal/CoachParts";
import { COACH_PATHS } from "@/components/portal/CoachShell";
import { bookingDetailPath } from "@/components/portal/portalRoutes";
import { useSwapClass } from "@/components/portal/PortalMotion";
import { coachClassPath } from "@/pages/user/Coach";

/**
 * The coach's schedule: a month calendar of the classes they teach - or the whole studio - with the
 * selected day's classes beside it (desktop) or below it (phone). A class opens its detail with the
 * roster. Sessions an admin booked the coach into as a participant show as "Booked" and open that
 * booking.
 */

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const ymAdd = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number);
  const t = m - 1 + n;
  return `${y + Math.floor(t / 12)}-${String(((t % 12) + 12) % 12 + 1).padStart(2, "0")}`;
};
const lastDay = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
};
const dayLabel = (d: string, today: string, withYear: boolean) => {
  const [y, m, dd] = d.split("-").map(Number);
  const head = d === today ? "Today, " : `${WD[weekdayOf(d)]}, `;
  return `${head}${dd} ${withYear ? MONTHS[m - 1] : MONTHS[m - 1].slice(0, 3)}${withYear ? ` ${y}` : ""}`;
};

interface Row {
  s: TimetableSession;
  mine: boolean;
  booked: string | null;
  label: string;
}

function useSchedule() {
  const location = useLocation();
  const initial = (location.state || {}) as { date?: string; session?: string };
  const { today } = useCoachDates();
  const now = useClock();
  const thisYm = today.slice(0, 7);
  const [monthOff, setMonthOff] = useState(() => {
    if (!initial.date) return 0;
    const n = (ym: string) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7));
    return Math.max(-1, Math.min(1, n(initial.date) - n(thisYm)));
  });
  const [mode, setMode] = useState<"mine" | "all">("mine");
  const [sel, setSel] = useState(initial.date ?? today);
  const [drawer, setDrawer] = useState<{ date: string; session: string } | null>(initial.session && initial.date ? { date: initial.date, session: initial.session } : null);

  const from = `${ymAdd(thisYm, -1)}-01`;
  const to = lastDay(ymAdd(thisYm, 1));
  const { byDate, mine, isPending, coachId, queries: timetableQueries } = useCoachTimetable(from, daysBetween(from, to) + 1);
  const attendanceQ = useCoachAttendance(from);
  const { data: attendance = [], isPending: attPending } = attendanceQ;
  const { data: participant = new Map<string, string>() } = useCoachParticipantBookings(from);

  const rowsOn = (date: string): Row[] => {
    const all = byDate.get(date) ?? [];
    return all
      .map((s) => {
        const isMine = !!coachId && s.coachIds.includes(coachId);
        const booked = participant.get(`${s.scheduleId}|${date}`) ?? null;
        let label = "";
        if (s.cancelled) label = "Cancelled";
        else if (booked && !isMine) label = "Booked";
        else if (isMine) {
          const att = attendance.find((a) => a.schedule_id === s.scheduleId && a.session_date === date);
          const st = teachingState(teachingOf(s), att, today, now);
          label = date > today ? (mode === "all" ? "You teach" : "Upcoming") : st.label;
        }
        return { s, mine: isMine, booked, label };
      })
      .filter((r) => mode === "all" || r.mine || r.booked);
  };

  const ym = ymAdd(thisYm, monthOff);
  const cells = useMemo(() => {
    const first = `${ym}-01`;
    const lead = (weekdayOf(first) + 6) % 7;
    const n = Number(lastDay(ym).slice(8));
    const out: (string | null)[] = Array.from({ length: lead }, () => null);
    for (let d = 1; d <= n; d += 1) out.push(`${ym}-${String(d).padStart(2, "0")}`);
    while (out.length % 7) out.push(null);
    return out;
  }, [ym]);

  const drawerSession = drawer ? (byDate.get(drawer.date) ?? []).find((s) => s.scheduleId === drawer.session) ?? null : null;
  return {
    // Waits for the attendance too: before it arrives a taught class would offer Check In.
    today, now, coachId, isPending: isPending || attPending, queries: [timetableQueries, attendanceQ], mode, setMode, sel, setSel, monthOff, setMonthOff, ym, cells, rowsOn,
    drawer, setDrawer, drawerSession, drawerMine: !!drawerSession && !!coachId && drawerSession.coachIds.includes(coachId),
  };
}

type S = ReturnType<typeof useSchedule>;

function MonthNav({ c, className }: { c: S; className?: string }) {
  const btn = (dir: -1 | 1) => {
    const off = dir < 0 ? c.monthOff <= -1 : c.monthOff >= 1;
    return (
      <button type="button" disabled={off} aria-label={dir < 0 ? "Previous month" : "Next month"} onClick={() => c.setMonthOff(c.monthOff + dir)} className="-my-1 flex h-11 w-11 flex-none items-center justify-center border-0 bg-transparent" style={{ opacity: off ? 0.4 : 1 }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={dir < 0 ? "m15 18-6-6 6-6" : "m9 18 6-6-6-6"} /></svg>
      </button>
    );
  };
  return (
    <div className={cn("flex items-center gap-1 rounded-xl border border-portal-line bg-portal-card p-1", className)}>
      {btn(-1)}
      <span className="min-w-[150px] flex-1 whitespace-nowrap text-center text-[16px] font-semibold">{monthLong(c.ym)}</span>
      {btn(1)}
    </div>
  );
}

function openRow(r: Row, c: S, navigate: ReturnType<typeof useNavigate>, desktop: boolean) {
  if (r.booked && !r.mine) return navigate(bookingDetailPath(r.booked), { state: { backLabel: "Schedule", backTo: COACH_PATHS.schedule } });
  if (desktop) return c.setDrawer({ date: r.s.date, session: r.s.scheduleId });
  navigate(coachClassPath(r.s.date, r.s.scheduleId), { state: { backLabel: "Schedule", backTo: COACH_PATHS.schedule } });
}

function Desktop({ c }: { c: S }) {
  const navigate = useNavigate();
  const rows = c.rowsOn(c.sel);
  const past = c.sel < c.today;
  return (
    <div className="flex flex-col gap-6 animate-portal-in">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <PageTitle desktop>My Schedule</PageTitle>
        <div className="flex items-center gap-3">
          <div role="radiogroup" aria-label="Show" className="flex rounded-xl border border-portal-line bg-portal-card p-1">
            {([["mine", "My classes"], ["all", "All studio"]] as const).map(([k, label]) => {
              const on = c.mode === k;
              return (
                <button key={k} type="button" role="radio" aria-checked={on} onClick={() => c.setMode(k)} className="min-h-9 whitespace-nowrap rounded-[10px] border-0 px-4 text-[14px] font-semibold" style={{ background: on ? "#8db097" : "transparent", color: on ? "#0a0a0a" : "#d9d9d9" }}>{label}</button>
              );
            })}
          </div>
          <MonthNav c={c} />
        </div>
      </div>
      <div className="flex flex-wrap items-start gap-6">
        <div className="min-w-0 flex-[1.6_1_520px] overflow-hidden rounded-xl border border-portal-line bg-portal-card">
          <div className="grid grid-cols-7 border-b border-portal-line">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((w) => <span key={w} className="px-3 py-2.5 text-[12px] font-bold uppercase tracking-[.06em] text-portal-dim">{w}</span>)}
          </div>
          <div className="grid grid-cols-7">
            {c.cells.map((d, i) => {
              if (!d) return <span key={`b${i}`} className="min-h-[104px] border-b border-r border-portal-line bg-portal-bg" />;
              const isSel = d === c.sel, isToday = d === c.today, isPast = d < c.today;
              const items = c.rowsOn(d).slice(0, 3);
              return (
                <button
                  key={d}
                  type="button"
                  aria-label={`${WD[weekdayOf(d)]} ${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`}
                  onClick={() => c.setSel(d)}
                  className="flex min-h-[104px] flex-col items-stretch gap-1 border-0 border-b border-r border-portal-line p-2 text-left hover:bg-portal-hover"
                  style={{ background: isSel ? "rgba(141,176,151,.08)" : "transparent", boxShadow: `inset 0 0 0 ${isSel ? "2px" : "0"} #8db097` }}
                >
                  <span className="flex h-[26px] min-w-[26px] items-center justify-center self-start rounded-full px-1.5 text-[14px]" style={{ background: isToday ? "#8db097" : "transparent", color: isToday ? "#0a0a0a" : isPast ? "#8a8a8a" : "#ffffff", fontWeight: isToday || isSel ? 700 : 500 }}>
                    {Number(d.slice(8))}
                  </span>
                  {items.map((r) => (
                    <span
                      key={r.s.key}
                      className="block truncate rounded-md px-1.5 py-0.5 text-[12px] leading-[1.3]"
                      style={{ background: r.mine ? (isPast ? "rgba(141,176,151,.08)" : "rgba(141,176,151,.16)") : "#1c1c1c", color: r.mine ? (isPast ? "#7d9585" : "#b9d3c0") : isPast ? "#8a8a8a" : "#a6a6a6", textDecoration: r.s.cancelled ? "line-through" : undefined }}
                    >
                      {r.s.start} {r.s.name}
                    </span>
                  ))}
                </button>
              );
            })}
          </div>
        </div>
        <section className="sticky top-[92px] flex min-w-0 flex-[1_1_320px] flex-col gap-3 rounded-xl border border-portal-line bg-portal-card p-[22px]">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[20px] font-bold">{dayLabel(c.sel, c.today, false)}</span>
            <span className="whitespace-nowrap text-[13px] text-portal-sub">{rows.length} {rows.length === 1 ? "class" : "classes"}</span>
          </div>
          <div className="flex flex-col">
            {rows.map((r) => (
              <button key={r.s.key} type="button" data-tier="ghost" onClick={() => openRow(r, c, navigate, true)} className="flex w-full items-start gap-3.5 border-0 border-t border-portal-line bg-transparent px-1 py-3.5 text-left hover:bg-portal-hover">
                <span className="mt-1.5 h-2.5 w-2.5 flex-none rounded-full" style={{ background: r.mine ? "#8db097" : "#4d4d4d" }} />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex items-center gap-2">
                    <span className="text-[16px] font-semibold" style={{ color: past ? "#d9d9d9" : "#ffffff" }}>{r.s.name}</span>
                    {r.label && <Chip tone={toneOf(r.label)} className="flex-none">{r.label}</Chip>}
                  </span>
                  <span className="text-[14px] text-portal-soft">{r.s.start} – {r.s.end} WIB</span>
                  <span className="text-[13px] text-portal-sub">{r.s.coach}</span>
                </span>
                <RowChevron className="mt-1" />
              </button>
            ))}
            {rows.length === 0 && (
              <p className="m-0 border-t border-portal-line py-3.5 text-[15px] leading-[1.5] text-portal-sub">
                {c.mode === "mine" ? "You don’t teach on this day. Switch to All studio to see the full timetable." : "The studio has no classes on this day."}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 text-[13px] text-portal-sub">
            <span className="h-2 w-2 rounded-full bg-portal-sage" />You teach
            <span className="ml-2.5 h-2 w-2 rounded-full bg-portal-faint" />Other coach
          </div>
        </section>
      </div>
      {c.drawer && c.drawerSession && (
        <div role="dialog" aria-modal="true" aria-label="Class detail" className="portal fixed inset-0 z-[80] flex justify-end font-sans text-white">
          <div className="absolute inset-0 bg-black/60" onClick={() => c.setDrawer(null)} />
          <div className="relative flex h-full w-[min(480px,100%)] flex-col gap-[22px] overflow-y-auto border-l border-portal-edge bg-portal-card p-7 animate-portal-in">
            <button type="button" aria-label="Close" onClick={() => c.setDrawer(null)} className="absolute right-7 top-7 flex h-10 w-10 items-center justify-center rounded-xl border border-portal-edge bg-transparent">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M18 6 6 18M6 6l12 12" /></svg>
            </button>
            <ClassDetailBody s={c.drawerSession} mine={c.drawerMine} desktop when={`${c.drawer.date === c.today ? "Today · " : ""}${dayLabel(c.drawer.date, "", false)} · ${c.drawerSession.start}–${c.drawerSession.end} WIB`} />
          </div>
        </div>
      )}
    </div>
  );
}

function Mobile({ c }: { c: S }) {
  const navigate = useNavigate();
  const [filterOpen, setFilterOpen] = useState(false);
  const rows = c.rowsOn(c.sel);
  const swap = useSwapClass(`${c.sel}|${c.mode}`);
  const filtered = c.mode === "all";
  return (
    <div className="flex flex-col gap-5 animate-portal-in">
      <PageTitle desktop={false}>My Schedule</PageTitle>
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <MonthNav c={c} className="min-h-12 min-w-0 flex-1" />
          <button type="button" aria-label="Filter classes" aria-expanded={filterOpen} onClick={() => setFilterOpen((v) => !v)} className="relative flex h-12 w-12 flex-none items-center justify-center rounded-xl border" style={{ background: filterOpen ? "rgba(141,176,151,.10)" : "#121212", borderColor: filterOpen ? "#8db097" : "#333333" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={filterOpen ? "#8db097" : "#ffffff"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 6h18M7 12h10M10 18h4" /></svg>
            {filtered && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-portal-sage" />}
          </button>
        </div>
        {filterOpen && (
          <div role="radiogroup" aria-label="Show" className="portal-reveal flex gap-2">
            {([["mine", "My classes"], ["all", "All studio"]] as const).map(([k, label]) => {
              const on = c.mode === k;
              return (
                <button key={k} type="button" role="radio" aria-checked={on} onClick={() => c.setMode(k)} className="min-h-10 whitespace-nowrap rounded-full border px-3.5 text-[14px] font-semibold" style={{ background: on ? "rgba(141,176,151,.10)" : "transparent", borderColor: on ? "#8db097" : "#333333", color: on ? "#8db097" : "#ffffff" }}>{label}</button>
              );
            })}
          </div>
        )}
      </div>
      <div className="flex flex-col">
        <div className="flex flex-col gap-1.5 pb-3">
          <div className="grid grid-cols-7 gap-0.5">
            {["M", "T", "W", "T", "F", "S", "S"].map((w, i) => <span key={i} className="pb-1 pt-0.5 text-center text-[12px] font-medium text-portal-dim">{w}</span>)}
            {c.cells.map((d, i) => {
              if (!d) return <span key={`b${i}`} className="h-12" />;
              const on = d === c.sel, isToday = d === c.today, has = c.rowsOn(d).length > 0;
              return (
                <button key={d} type="button" onClick={() => c.setSel(d)} aria-label={`${WD[weekdayOf(d)]} ${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`} className="flex h-12 flex-col items-center justify-center gap-[3px] border-0 bg-transparent p-0">
                  <span className="flex h-[34px] w-[34px] items-center justify-center rounded-full text-[15px]" style={{ background: on ? "#8db097" : isToday ? "rgba(141,176,151,.14)" : "transparent", color: on ? "#0a0a0a" : d < c.today ? "#8a8a8a" : "#ffffff", fontWeight: on || isToday ? 700 : 500 }}>
                    {Number(d.slice(8))}
                  </span>
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: has ? (on ? "#8db097" : d < c.today ? "#5b7a64" : "#8db097") : "transparent" }} />
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-3.5">
            <span className="flex items-center gap-1.5 px-2 text-[13px] text-portal-sub"><span className="h-1.5 w-1.5 rounded-full bg-portal-sage" />{c.mode === "mine" ? "Days you teach" : "Days with studio classes"}</span>
          </div>
        </div>
        <div className="flex flex-col gap-1 border-t border-portal-line pb-1 pt-4">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[20px] font-semibold leading-[1.25] text-white">{dayLabel(c.sel, c.today, true)}</span>
            <span className="whitespace-nowrap text-[13px] text-portal-sub">{rows.length} {rows.length === 1 ? "class" : "classes"}</span>
          </div>
          <div key={`${c.sel}|${c.mode}`} className={cn("flex flex-col pt-2", swap)}>
            {rows.map((r) => (
              <button key={r.s.key} type="button" onClick={() => openRow(r, c, navigate, false)} className="relative flex w-full gap-3.5 border-0 bg-transparent p-0 text-left">
                <div className="flex w-3 flex-none flex-col items-center">
                  <span className="mt-[5px] h-3 w-3 flex-none rounded-full" style={{ background: r.mine ? "#8db097" : "#4d4d4d" }} />
                  <span className="mt-1 w-0 flex-1 border-l-2 border-dashed border-portal-edge" />
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-2 pb-[18px]">
                  <div className="flex items-start gap-2.5">
                    <span className="min-w-0 flex-1 text-[17px] font-semibold leading-[1.3]" style={{ color: c.sel < c.today ? "#d9d9d9" : "#ffffff" }}>{r.s.name}</span>
                    {r.label && <Chip tone={toneOf(r.label)} className="flex-none">{r.label}</Chip>}
                  </div>
                  <span className="flex items-center gap-2 text-[15px] text-white">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#a6a6a6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-none" aria-hidden><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>
                    {r.s.start} – {r.s.end} WIB
                  </span>
                  <span className="flex items-center gap-2 text-[14px] text-portal-sub">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#a6a6a6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-none" aria-hidden><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="4" /></svg>
                    <span className="min-w-0 truncate">{r.s.coach}</span>
                  </span>
                  <span className="mt-2.5 h-px bg-portal-line" />
                </div>
              </button>
            ))}
            {rows.length === 0 && (
              <p className="m-0 pb-5 pt-2 text-[16px] leading-[1.5] text-portal-sub">
                {c.mode === "mine" ? "You don’t teach on this day. Show All studio to see the full timetable." : "The studio has no classes on this day."}
              </p>
            )}
          </div>
        </div>
      </div>
      {c.sel === c.today && (
        <button type="button" onClick={() => navigate(COACH_PATHS.home)} className="flex min-h-[52px] w-full items-center gap-3 border-0 border-y border-portal-line bg-transparent p-0 text-left">
          <span className="flex-1 text-[15px] text-white">Check in and out from the Coach tab</span>
          <RowChevron />
        </button>
      )}
    </div>
  );
}

export default function CoachSchedule() {
  const desktop = useIsPortalDesktop();
  const c = useSchedule();
  if (loadFailed(c.queries))
    return <PortalLoadFailed title="Couldn't load your schedule" safety={LOAD_SAFETY.coach} page="Coach schedule" queries={c.queries} />;
  if (c.isPending) return <PortalPageLoading />;
  return desktop ? <Desktop c={c} /> : <Mobile c={c} />;
}
