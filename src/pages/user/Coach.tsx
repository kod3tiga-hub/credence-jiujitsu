import { useMemo, useRef, useState } from "react";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { useNavigate } from "react-router-dom";
import { useAuthContext } from "@/contexts/AuthContext";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { teachingOf, useClock, useCoachAttendance, useCoachDates, useCoachTimetable } from "@/hooks/useCoachPortal";
import type { TimetableSession } from "@/hooks/usePortalWeekSessions";
import { addDaysYmd, longDate, shortDay, toMinutes } from "@/lib/portalFormat";
import { cn } from "@/lib/utils";
import { useHasChanged } from "@/components/portal/PortalMotion";
import {
  CHECK_OUT_CLOSES_MIN, focusLine, focusOf, hhmm, rowLine, teachingState, type CoachAttendance, type TeachingKind, type TeachingLabel,
} from "@/services/portal/coachTeaching";
import { RowChevron, Chip, CountUp, PageTitle, PButton, PRIMARY_BTN } from "@/components/portal/PortalUI";
import {
  CheckInDialog, CheckOutDialog, DoneBar, RosterRow, ROSTER_NOTE, SessionCard, WaitBar, capacityLine, opensAt, sessionTag, toneOf, useSessionRoster,
} from "@/components/portal/CoachParts";
import { COACH_PATHS } from "@/components/portal/CoachShell";
import { NewsRibbon, PortalComingUp } from "@/components/portal/NewsParts";
import { InstallAppStrip } from "@/components/portal/InstallAppStrip";

/** News & Events pages opened from the coach home come back here. */
const COACH_BACK = { backLabel: "Coach", backTo: COACH_PATHS.home };

/**
 * Coach Check-In: today's sessions the coach teaches, the one to act on first, check in with a
 * photo and check out, the roster of the selected session, and the teaching tiles. Everything is
 * read off the Jakarta clock and re-rendered every 30 s; the RPCs stay the authority on every
 * window.
 */

export const coachClassPath = (date: string, scheduleId: string) => `${COACH_PATHS.cls}?date=${date}&session=${scheduleId}`;

interface Card {
  s: TimetableSession;
  att: CoachAttendance | undefined;
  kind: TeachingKind;
  label: TeachingLabel;
  start: string;
}

function useCoachHome() {
  const { coachId } = useAuthContext();
  const { today, from14 } = useCoachDates();
  const now = useClock();
  const { mine, isPending, queries: timetableQueries } = useCoachTimetable(today, 15);
  const attendanceQ = useCoachAttendance(from14);
  const { data: attendance = [], isPending: attPending } = attendanceQ;

  const cards = useMemo<Card[]>(() => (mine.get(today) ?? []).map((s) => {
    const att = attendance.find((a) => a.schedule_id === s.scheduleId && a.session_date === today);
    const st = teachingState(teachingOf(s), att, today, now);
    return { s, att, kind: st.kind, label: st.label, start: s.start };
  }), [mine, attendance, today, now]);

  const focus = focusOf(cards);
  const coDue = cards.find((c) => c.kind === "in" && now > toMinutes(c.s.end)) ?? null;
  const taught = attendance.length;
  const onTime = attendance.filter((a) => a.check_in_status === "on_time").length;
  const next = useMemo(() => {
    for (let i = 1; i <= 14; i += 1) {
      const date = addDaysYmd(today, i);
      const list = (mine.get(date) ?? []).filter((s) => !s.cancelled);
      if (list.length) return { s: list[0], more: list.length - 1, days: i };
    }
    return null;
  }, [mine, today]);

  return {
    coachId, today, now, cards, focus, coDue, next, isPending: isPending || attPending,
    /** Without the attendance a taught class would offer Check In again. */
    queries: [timetableQueries, attendanceQ],
    tiles: [
      { value: String(cards.filter((c) => c.kind !== "cancelled").length), label: "Sessions today" },
      { value: String(taught), label: "Last 14 days" },
      { value: taught ? `${Math.round((onTime / taught) * 100)}%` : "—", label: "On-time rate" },
    ],
  };
}

type H = ReturnType<typeof useCoachHome>;

const nextChip = (days: number) => (days === 1 ? "Tomorrow" : `In ${days} days`);
const nextLine = (n: NonNullable<H["next"]>) => {
  const cap = n.s.capacity ? `${n.s.booked} of ${n.s.capacity} booked. ` : `${n.s.booked} booked. `;
  return `${cap}Check-in opens ${n.days === 1 ? "tomorrow" : "on the day"} at ${opensAt(n.s)} WIB.${n.more > 0 ? ` ${n.more} more session${n.more > 1 ? "s" : ""} that day.` : ""}`;
};

function focusKicker(c: Card, now: number) {
  if (c.kind === "in" && now > toMinutes(c.s.end)) return "Check out now";
  return c.kind === "open" ? "Check in now" : c.kind === "in" ? "Teaching now" : "Next session";
}

function Actions({ c, onIn, onOut, desktop }: { c: Card; onIn: () => void; onOut: () => void; desktop: boolean }) {
  const cls = cn(PRIMARY_BTN, "min-h-[52px] w-full text-[17px]");
  // Check In → Check Out → Session complete: the new action fades in when the state changes.
  const changed = useHasChanged(c.kind);
  const action =
    c.kind === "open" ? <PButton tier="primary" onClick={onIn} className={cls}>Check In</PButton>
      : c.kind === "in" ? <PButton tier="primary" onClick={onOut} className={cls}>Check Out</PButton>
        : c.kind === "before" ? <WaitBar opensAt={opensAt(c.s)} />
          : c.kind === "done" && !desktop ? <DoneBar />
            : null;
  if (!action) return null;
  return <div key={c.kind} className={cn("flex flex-col", changed && "portal-fade-in")}>{action}</div>;
}

// Desktop

function Roster({ c, today }: { c: Card | undefined; today: string }) {
  const { data: people = [] } = useSessionRoster(c ? { scheduleId: c.s.scheduleId, date: today } : null);
  if (!c) return null;
  const cap = capacityLine(people.length, c.s.capacity);
  return (
    <aside className="sticky top-[92px] flex min-w-0 flex-[1_1_340px] flex-col gap-4 rounded-xl border border-portal-line bg-portal-card p-[22px]">
      <div className="flex flex-col gap-1">
        <span className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-sage">Roster</span>
        <span className="text-[22px] font-bold">{c.s.name}</span>
        <span className="text-[15px] text-portal-sub">Today · {c.s.start}–{c.s.end} WIB</span>
      </div>
      {c.kind === "cancelled" ? (
        <p className="m-0 text-[15px] text-portal-sub">This session is cancelled today. Members were notified.</p>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <div className="flex justify-between gap-3 text-[14px]"><span className="font-semibold text-white">{people.length} booked</span><span className="text-portal-sub">{cap.capLine}</span></div>
            <div className="h-1.5 overflow-hidden rounded-full bg-portal-line"><div className="h-full rounded-full bg-portal-sage transition-[width] duration-300" style={{ width: cap.pct }} /></div>
          </div>
          <div className="-mx-2 flex max-h-[440px] flex-col overflow-y-auto px-2">
            {people.map((p, i) => <RosterRow key={`${p.name}-${i}`} p={p} />)}
            {people.length === 0 && <p className="m-0 py-2 text-[15px] text-portal-sub">Nobody has booked this class yet.</p>}
          </div>
          <p className="m-0 text-[13px] leading-[1.5] text-portal-dim">{ROSTER_NOTE}</p>
        </>
      )}
    </aside>
  );
}

function NextCard({ h, desktop, onView }: { h: H; desktop: boolean; onView: () => void }) {
  const navigate = useNavigate();
  const n = h.next!;
  return (
    <SessionCard session={n.s} kicker={`Next session · ${n.days === 1 ? "Tomorrow" : shortDay(n.s.date)}`} tag={nextChip(n.days)} line={nextLine(n)} height={desktop ? 250 : 200}>
      <div className="flex gap-2.5">
        <PButton tier="primary" onClick={onView} className={cn(PRIMARY_BTN, "min-h-[52px] flex-1 text-[17px]")}>View class</PButton>
        <PButton tier="secondary" onClick={() => navigate(COACH_PATHS.schedule)} className="min-h-[52px] flex-1 whitespace-nowrap rounded-xl border border-portal-edge bg-transparent text-[17px] font-bold text-white">Open schedule</PButton>
      </div>
    </SessionCard>
  );
}

function CoRem({ h, onOut, desktop }: { h: H; onOut: () => void; desktop: boolean }) {
  if (!h.coDue) return null;
  const en = toMinutes(h.coDue.s.end);
  return (
    <div role="alert" className={cn("flex items-center rounded-xl border border-[rgba(251,191,36,.35)] bg-[rgba(251,191,36,.08)]", desktop ? "min-h-14 gap-3 py-1.5 pl-4 pr-2" : "-mt-2 min-h-12 gap-2.5 py-1 pl-3 pr-1")}>
      {/* Pulses gently while a check-out is due (reduced motion: still). */}
      <svg width={desktop ? 20 : 18} height={desktop ? 20 : 18} viewBox="0 0 24 24" fill="none" stroke="#fbbf24" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="portal-due-icon flex-none animate-portal-pulse" aria-hidden><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>
      <span className={cn("min-w-0 flex-1 text-white", desktop ? "text-[16px]" : "text-[15px] leading-[1.5]")}>
        {h.coDue.s.name} ended {h.now - en} min ago. Check out by {hhmm(en + CHECK_OUT_CLOSES_MIN)} WIB.
      </span>
      <button type="button" onClick={onOut} className={cn("min-h-11 flex-none whitespace-nowrap bg-transparent text-[15px] font-bold text-portal-amber", desktop ? "rounded-xl border border-[rgba(251,191,36,.5)] px-4" : "border-0 px-3")}>Check Out</button>
    </div>
  );
}

function CoachDesktop({ h, onIn, onOut }: { h: H; onIn: (c: Card) => void; onOut: (c: Card) => void }) {
  const navigate = useNavigate();
  const [sel, setSel] = useState<string | null>(null);
  const selId = sel ?? h.focus?.s.scheduleId ?? h.cards[0]?.s.scheduleId;
  const selected = h.cards.find((c) => c.s.scheduleId === selId);
  const rows = [...h.cards].sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
  const viewNext = () => h.next && navigate(COACH_PATHS.schedule, { state: { date: h.next.s.date, session: h.next.s.scheduleId } });
  return (
    <div className="flex flex-col gap-6 animate-portal-in">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-1.5">
          <span className="text-[15px] text-portal-sub">{longDate(h.today)}</span>
          <PageTitle desktop>Coach Check-In</PageTitle>
        </div>
        <div className="grid grid-cols-[repeat(3,minmax(120px,auto))] rounded-xl border border-portal-line bg-portal-card">
          {h.tiles.map((t, i) => (
            <button key={t.label} type="button" onClick={() => navigate(i === 0 ? COACH_PATHS.schedule : COACH_PATHS.history)} className="flex flex-col gap-1 border-0 bg-transparent px-5 py-3 text-left" style={{ borderLeft: i ? "1px solid #262626" : undefined }}>
              <CountUp value={t.value} className="text-[22px] font-semibold leading-[1.1] text-white" />
              <span className="whitespace-nowrap text-[13px] text-portal-sub">{t.label}</span>
            </button>
          ))}
        </div>
      </div>
      <CoRem h={h} onOut={() => h.coDue && onOut(h.coDue)} desktop />
      {h.cards.length === 0 ? (
        <div className="flex flex-col gap-3.5">
          <div className="flex items-center gap-3 text-[17px] text-portal-soft">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#a6a6a6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>
            No sessions to teach today.
          </div>
          {h.next && <div className="max-w-[640px]"><NextCard h={h} desktop onView={viewNext} /></div>}
        </div>
      ) : (
        <div className="flex flex-wrap items-start gap-6">
          <div className="flex min-w-0 flex-[1.45_1_480px] flex-col gap-6">
            {h.focus ? (
              <SessionCard
                session={h.focus.s}
                kicker={focusKicker(h.focus, h.now)}
                label={h.focus.label}
                tag={sessionTag(h.focus.s, h.coachId)}
                line={focusLine(teachingOf(h.focus.s), h.focus.kind, h.focus.att, h.now).text}
                lineLate={focusLine(teachingOf(h.focus.s), h.focus.kind, h.focus.att, h.now).late}
              >
                <Actions c={h.focus} onIn={() => onIn(h.focus!)} onOut={() => onOut(h.focus!)} desktop />
              </SessionCard>
            ) : (
              <>
                <div className="flex items-center gap-3 rounded-xl border border-[rgba(141,176,151,.35)] bg-[rgba(141,176,151,.06)] p-6 text-[18px] font-semibold text-portal-sage">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="10" /><path d="m8 12 3 3 5-6" /></svg>
                  All of today’s sessions are done.
                </div>
                {h.next && <NextCard h={h} desktop onView={viewNext} />}
              </>
            )}
            <section className="flex flex-col gap-3">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="m-0 text-[13px] font-bold uppercase tracking-[.06em] text-portal-sub">Today’s sessions</h2>
                <button type="button" onClick={() => navigate(COACH_PATHS.schedule)} className="min-h-9 border-0 bg-transparent p-0 text-[14px] font-bold text-portal-sage">Full schedule</button>
              </div>
              <div className="flex flex-col overflow-hidden rounded-xl border border-portal-line bg-portal-card">
                {rows.map((c, i) => {
                  const on = c.s.scheduleId === selId;
                  const muted = c.kind === "done" || c.kind === "missed" || c.kind === "cancelled";
                  const ink = muted ? "#a6a6a6" : "#ffffff";
                  return (
                    <div key={c.s.key} className="grid grid-cols-[96px_minmax(0,1fr)_auto] items-center gap-4 py-3.5 pr-4" style={{ borderTop: i ? "1px solid #262626" : undefined, background: on ? "#161616" : "transparent", boxShadow: `inset 3px 0 0 ${on ? "#8db097" : "transparent"}` }}>
                      <button type="button" onClick={() => setSel(c.s.scheduleId)} className="flex flex-col gap-0.5 border-0 bg-transparent py-0 pl-5 pr-0 text-left">
                        <span className="text-[18px] font-semibold" style={{ color: ink }}>{c.s.start}</span>
                        <span className="text-[13px] text-portal-dim">{c.s.end}</span>
                      </button>
                      <button type="button" onClick={() => setSel(c.s.scheduleId)} className="flex min-w-0 flex-col gap-1 border-0 bg-transparent p-0 text-left">
                        <span className="flex min-w-0 items-center gap-2.5">
                          <span className="truncate text-[17px] font-semibold" style={{ color: ink }}>{c.s.name}</span>
                          <Chip tone={toneOf(c.label)} className="flex-none">{c.label}</Chip>
                        </span>
                        <span className="truncate text-[14px] text-portal-sub">{rowLine(teachingOf(c.s), c.kind, c.att, sessionTag(c.s, h.coachId))}</span>
                      </button>
                      <div className="flex items-center gap-2">
                        {c.kind === "open" && <PButton tier="primary" onClick={() => onIn(c)} className="min-h-10 whitespace-nowrap rounded-xl border-0 bg-portal-sage px-4 text-[15px] font-bold text-portal-bg">Check In</PButton>}
                        {c.kind === "in" && <PButton tier="primary" onClick={() => onOut(c)} className="min-h-10 whitespace-nowrap rounded-xl border-0 bg-portal-sage px-4 text-[15px] font-bold text-portal-bg">Check Out</PButton>}
                        {c.kind === "done" && <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M20 6 9 17l-5-5" /></svg>}
                        <button type="button" aria-label="Show roster" onClick={() => setSel(c.s.scheduleId)} className="flex h-9 w-9 items-center justify-center border-0 bg-transparent">
                          <RowChevron />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
          <Roster c={selected} today={h.today} />
        </div>
      )}
    </div>
  );
}

// Phone

function CoachMobile({ h, onIn, onOut }: { h: H; onIn: (c: Card) => void; onOut: (c: Card) => void }) {
  const navigate = useNavigate();
  const row = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(0);
  const slides = h.focus ? [h.focus, ...h.cards.filter((c) => c !== h.focus).sort((a, b) => toMinutes(a.start) - toMinutes(b.start))] : [...h.cards].sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
  const goTo = (i: number) => {
    const el = row.current?.children[i] as HTMLElement | undefined;
    if (el && row.current) row.current.scrollTo({ left: el.offsetLeft - 24, behavior: "smooth" });
  };
  const kickerOf = (c: Card) => {
    if (c.kind === "in" && h.now > toMinutes(c.s.end)) return "Check out now";
    if (c === h.focus) return focusKicker(c, h.now);
    return c.kind === "done" ? "Taught today" : c.kind === "missed" ? "Missed" : c.kind === "cancelled" ? "Cancelled" : c.kind === "in" ? "Teaching now" : "Later today";
  };
  const lineOf = (c: Card) => {
    const t = teachingOf(c.s);
    if (c === h.focus || (c.kind === "in")) return focusLine(t, c.kind, c.att, h.now);
    if (c.kind === "cancelled") return { text: "Session cancelled. No check-in needed.", late: false };
    if (c.kind === "before") return { text: `Check-in opens at ${opensAt(c.s)} WIB, 30 minutes before the start.`, late: false };
    if (c.kind === "missed") return { text: "The session ended with no check-in.", late: false };
    if (c.kind === "coClosed") return { text: "Check-out closed 60 minutes after the session ended. The academy records the end time.", late: false };
    return { text: rowLine(t, c.kind, c.att), late: false };
  };
  const open = (c: Card) => navigate(coachClassPath(h.today, c.s.scheduleId), { state: { backLabel: "Coach", backTo: COACH_PATHS.home } });
  return (
    <div className="flex flex-col gap-6 animate-portal-in">
      <div className="flex flex-col gap-1.5">
        <span className="whitespace-nowrap text-[14px] text-portal-sub">{longDate(h.today, false)} · now {hhmm(h.now)}</span>
        <PageTitle desktop={false}>Coach Check-In</PageTitle>
      </div>
      <CoRem h={h} onOut={() => h.coDue && onOut(h.coDue)} desktop={false} />
      <div className="-mt-2 empty:hidden">
        <InstallAppStrip />
      </div>
      <div className="-mt-2 flex flex-col gap-3">
        {slides.length > 0 && (
          <>
            <div
              ref={row}
              onScroll={(e) => {
                const r = e.currentTarget;
                const w = (r.children[0] as HTMLElement | undefined)?.offsetWidth ?? 1;
                setIdx(Math.min(slides.length - 1, Math.round(r.scrollLeft / (w + 12))));
              }}
              className="portal-noscroll -mx-6 flex snap-x snap-mandatory gap-3 overflow-x-auto px-6 [overscroll-behavior-x:contain] [scroll-padding:0_24px]"
            >
              {slides.map((c) => {
                const muted = c.kind === "done" || c.kind === "missed" || c.kind === "cancelled";
                const line = lineOf(c);
                return (
                  <div key={c.s.key} className="w-[calc(100%-20px)] flex-none snap-start">
                    <SessionCard session={c.s} kicker={kickerOf(c)} label={["Check-in open", "Missed", "Cancelled"].includes(c.label) ? undefined : c.label} tag={sessionTag(c.s, h.coachId)} line={line.text} lineLate={line.late} height={200} muted={muted} compact onOpen={() => open(c)}>
                      {c.kind === "before" && c !== h.focus ? (
                        <PButton tier="primary" onClick={() => open(c)} className={cn(PRIMARY_BTN, "min-h-[52px] w-full text-[17px]")}>View class</PButton>
                      ) : (
                        <Actions c={c} onIn={() => onIn(c)} onOut={() => onOut(c)} desktop={false} />
                      )}
                    </SessionCard>
                  </div>
                );
              })}
              <button type="button" onClick={() => navigate(COACH_PATHS.schedule)} aria-label="See full schedule" className="flex min-h-[340px] w-[136px] flex-none snap-end flex-col items-center justify-center gap-3 self-stretch rounded-xl border border-portal-edge bg-portal-card p-3 text-white">
                <span className="flex h-[52px] w-[52px] items-center justify-center rounded-full bg-portal-sage">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#0a0a0a" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></svg>
                </span>
                <span className="text-center text-[15px] font-bold leading-[1.3]">Full schedule</span>
              </button>
            </div>
            <div className="-my-[19px] flex justify-center">
              {slides.map((c, i) => (
                <button key={c.s.key} type="button" aria-label={`Session ${i + 1}`} onClick={() => goTo(i)} className="flex h-11 items-center border-0 bg-transparent px-[3px]">
                  <span className="h-1.5 rounded-full transition-[width,background-color] duration-200" style={{ width: i === idx ? 20 : 6, background: i === idx ? "#8db097" : "#333333" }} />
                </button>
              ))}
            </div>
          </>
        )}
        {!h.focus && h.cards.length > 0 && (
          <div className="flex items-center gap-2.5 py-1 text-[16px] font-semibold text-portal-sage">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="10" /><path d="m8 12 3 3 5-6" /></svg>
            All of today’s sessions are done.
          </div>
        )}
        {h.cards.length === 0 && (
          <div className="flex items-center gap-2.5 border-b border-portal-line py-4">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#a6a6a6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>
            <p className="m-0 flex-1 text-[16px] text-white">No sessions to teach today.</p>
            <button type="button" onClick={() => navigate(COACH_PATHS.schedule)} className="min-h-11 whitespace-nowrap border-0 bg-transparent px-1 text-[15px] font-bold text-portal-sage">Schedule</button>
          </div>
        )}
        {!h.focus && h.next && (
          <NextCard h={h} desktop={false} onView={() => navigate(coachClassPath(h.next!.s.date, h.next!.s.scheduleId), { state: { backLabel: "Coach", backTo: COACH_PATHS.home } })} />
        )}
      </div>
      <div className="flex flex-col">
        <div className="grid grid-cols-3 border-y border-portal-line">
          {h.tiles.map((t, i) => (
            <button key={t.label} type="button" onClick={() => navigate(i === 0 ? COACH_PATHS.schedule : COACH_PATHS.history)} className="flex flex-col gap-1 border-0 bg-transparent px-3 py-4 text-left" style={{ borderLeft: i ? "1px solid #262626" : undefined }}>
              <CountUp value={t.value} className="text-[18px] font-medium leading-[1.1] text-white" />
              <span className="text-[13px] leading-[1.3] text-portal-sub">{i === 0 ? "Today" : t.label}</span>
            </button>
          ))}
        </div>
        <button type="button" onClick={() => navigate(COACH_PATHS.history)} className="flex min-h-16 w-full items-center gap-3 border-0 border-b border-portal-line bg-transparent py-3 text-left">
          <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-[rgba(141,176,151,.1)]">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5M12 7v5l4 2" /></svg>
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[16px] font-semibold text-white">Last 14 days</span>
            <span className="truncate text-[14px] text-portal-sub">Your check-ins and minutes taught</span>
          </div>
          <RowChevron />
        </button>
      </div>
    </div>
  );
}

export default function CoachPortal() {
  const desktop = useIsPortalDesktop();
  const h = useCoachHome();
  const [ciFor, setCiFor] = useState<Card | null>(null);
  const [coFor, setCoFor] = useState<Card | null>(null);
  if (loadFailed(h.queries))
    return <PortalLoadFailed title="Couldn't load today's classes" safety={LOAD_SAFETY.coach} page="Coach home" queries={h.queries} />;
  if (h.isPending) return <PortalPageLoading />;
  const view = desktop
    ? <CoachDesktop h={h} onIn={setCiFor} onOut={setCoFor} />
    : <CoachMobile h={h} onIn={setCiFor} onOut={setCoFor} />;
  return (
    <>
      <NewsRibbon back={COACH_BACK} />
      {view}
      <PortalComingUp desktop={desktop} back={COACH_BACK} />
      <CheckInDialog session={ciFor ? teachingOf(ciFor.s) : null} open={!!ciFor} onOpenChange={(o) => !o && setCiFor(null)} desktop={desktop} nowMin={h.now} />
      <CheckOutDialog session={coFor ? teachingOf(coFor.s) : null} attendance={coFor?.att ?? null} open={!!coFor} onOpenChange={(o) => !o && setCoFor(null)} desktop={desktop} nowMin={h.now} />
    </>
  );
}
