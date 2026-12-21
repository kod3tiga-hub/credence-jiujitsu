import { useCallback, useEffect, useRef, useState } from "react";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuthContext } from "@/contexts/AuthContext";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { useFamilyBooking, type FamilyBooking } from "@/hooks/useFamilyBooking";
import { spotsLine, useTimetable, type TimetableSession } from "@/hooks/usePortalWeekSessions";
import { friendsGoingLine, peopleKey, useSendFriendRequest, useSessionPeople, type SessionPerson } from "@/hooks/useSessionPeople";
import { ALREADY_BOOKED, bookClassForMember, bookingRulesFor, type BookableSlot } from "@/services/bookings/memberBookingService";
import { bookForLabel, membershipForSession, sessionStanding, type FamilyMember, type SessionStanding } from "@/services/portal/bookingStanding";
import { toast } from "@/hooks/use-toast";
import { classLevelLabel } from "@/lib/classLevel";
import { classJoinPhrase, combinedJoinRule } from "@/lib/classEligibility";
import { addDaysYmd, dayEyebrow, monthLong, nowJakartaMinutes, shortDay, weekdayOf } from "@/lib/portalFormat";
import { cn } from "@/lib/utils";
import { SPECIAL_CLASS_TAG_SOLID_CLS, SPECIAL_CLASS_TEXT_CLS } from "@/lib/specialClasses";
import { FRAME_CLS } from "@/lib/imageSpecs";
import { CoachChip } from "@/components/shared/CoachChip";
import { Tag,
  RowChevron, PageTitle, Chip, ClassPhotoImg, PButton, PortalAvatar, PortalDialog, PRIMARY_BTN, SECONDARY_BTN, Spinner,
} from "@/components/portal/PortalUI";
import { BottomSheet, DrawnCheck, useHasChanged, useHeldValue, useSwapClass } from "@/components/portal/PortalMotion";
import { FirstBookingPop } from "@/components/portal/Milestones";
import { claimFirstBookingPop } from "@/services/portal/milestones";
import { CancelBookingDialog, canCancelNow } from "@/components/portal/BookingDialogs";
import { BookingFailureBox, type BookingAttempt, type BookingMiss } from "@/components/portal/BookingRecovery";
import { SPECIAL_GLOW } from "@/components/portal/portalTheme";
import { BOOKING_INFO_PATH, PORTAL_PATHS, bookingDetailPath } from "@/components/portal/portalRoutes";
import type { PortalBooking } from "@/services/portal/memberTraining";

/**
 * Four weeks of the real timetable, each session's standing for whoever is booking, who else is
 * going, and booking for a guardian's children in the same step. Every booking still goes through
 * `bookClassForMember`, one per person, so the service and database rules are unchanged.
 */

const WINDOW_DAYS = 28;
const RULES = bookingRulesFor(false);

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dd = (ymd: string) => String(+ymd.slice(8, 10));
const mon = (ymd: string) => MON[+ymd.slice(5, 7) - 1];

const joinAnd = (names: string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

function toSlot(s: TimetableSession): BookableSlot {
  return {
    id: s.scheduleId,
    class_id: s.classId,
    class_name: s.special?.title || s.className,
    class_type: s.classType,
    coach_name: s.coach,
    start_time: `${s.start}:00`,
    end_time: `${s.end}:00`,
    capacity: s.capacity,
    booked_count: s.booked,
    training_format: s.trainingFormat,
    category: s.category,
  };
}

type Filter = "All" | "Adults" | "Kids" | "Open Mat";
const matchesFilter = (s: TimetableSession, f: Filter) =>
  f === "All" || (f === "Kids" ? s.isKids : f === "Open Mat" ? s.photo === "openmat" : !s.isKids && s.photo !== "openmat");

function useBook() {
  const { user } = useAuthContext();
  const fam = useFamilyBooking();
  const today = fam.today;
  const last = addDaysYmd(today, WINDOW_DAYS - 1);
  const { byDate, isPending, queries: timetableQueries } = useTimetable(today, WINDOW_DAYS);
  const [params] = useSearchParams();
  const linkDate = params.get("date");
  const linkSession = params.get("session");
  const startDay = linkDate && linkDate >= today && linkDate <= last ? linkDate : today;
  const [day, setDay] = useState(startDay);
  const [sel, setSel] = useState<string | null>(linkSession && linkDate ? `${linkSession}|${linkDate}` : null);
  const [pending, setPending] = useState<string | null>(null);
  // The last booking that failed, kept on screen beside its session until it is tried again,
  // the day changes or the sheet closes - not a fading toast.
  const [failure, setFailure] = useState<BookingAttempt | null>(null);
  const clearFailure = useCallback(() => setFailure(null), []);
  const [now, setNow] = useState(nowJakartaMinutes());
  useEffect(() => {
    const id = window.setInterval(() => setNow(nowJakartaMinutes()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const sessions = byDate.get(day) ?? [];
  const standingOf = (s: TimetableSession): SessionStanding => sessionStanding(s, fam.acting, fam.bookedIndex, today, now);
  const people = useSessionPeople(sessions.map((s) => ({ scheduleId: s.scheduleId, date: s.date })));
  const peopleOf = (s: TimetableSession) => people.get(peopleKey(s.scheduleId, s.date)) ?? [];

  /**
   * Resolves true when at least one booking went in (the sheet shows its success right away).
   * Whoever didn't get in is kept in `failure` with the service's own words, for the recovery
   * message on screen; trying again books only them, and those already booked stay listed.
   */
  const book = async (s: TimetableSession, members: FamilyMember[], desktop: boolean): Promise<boolean> => {
    if (!user || !members.length) return false;
    setPending(s.key);
    const ok: FamilyMember[] = [];
    const failed: BookingMiss[] = [];
    for (const m of members) {
      const result = await bookClassForMember({
        userId: user.id,
        memberId: m.id === user.id ? null : m.id,
        isChildBooking: !m.isSelf,
        membership: membershipForSession(m, s.date, today),
        slot: toSlot(s),
        bookingDate: s.date,
      });
      // Already booked is where the person wanted to be - Try again after a lost answer lands here.
      if (result.success || result.error === ALREADY_BOOKED) ok.push(m);
      else failed.push({ member: m, error: result.error, unclear: !!result.unclear });
    }
    setPending(null);
    fam.invalidate();
    const earlier = failure?.sessionKey === s.key ? failure.booked.filter((m) => !members.some((x) => x.id === m.id)) : [];
    if (failed.length) {
      setFailure({ sessionKey: s.key, booked: [...earlier, ...ok], failed });
      setSel(s.key); // a row's own Book button: the detail panel shows this session and its message
    } else setFailure(null);
    if (!ok.length) return false;
    const forNames = ok.map((m) => (m.isSelf ? "you" : m.first));
    const forKids = fam.guardian && ok.some((m) => !m.isSelf);
    // Phone, booking for yourself: the sheet's "Booked ✓" already says it - no toast on top.
    // A family booking keeps its toast, which names who was booked.
    if (desktop || forKids)
      toast({
        title: desktop
          ? `Class booked. ${s.name}${forKids ? ` for ${forNames.join(" & ")}` : ""}${ok.length > 1 ? ` · ${ok.length} separate bookings.` : " is in My Bookings."}`
          : `Class Booked! ${s.name} for ${ok.map((m) => (m.isSelf ? "You" : m.first)).join(" & ")}${ok.length > 1 ? `. ${ok.length} separate bookings.` : "."}`,
      });
    return true;
  };

  /**
   * The failure to show for this session, as it stands now: anyone the timetable now shows as
   * booked (a lost answer that had gone through) moves to Booked. Null when nothing is left.
   * `members` = who Try again books.
   */
  const failureFor = (s: TimetableSession, st: SessionStanding): { attempt: BookingAttempt; members: FamilyMember[] } | null => {
    if (!failure || failure.sessionKey !== s.key) return null;
    const nowBooked = new Set(st.booked.map((a) => a.member.id));
    // A refusal for someone the timetable no longer lets book (now full, started, locked) is left
    // to the page's own Class Full / Class started line - Try again could not work for them.
    const canStill = new Set(st.open.map((a) => a.member.id));
    const failed = failure.failed.filter((f) => !nowBooked.has(f.member.id) && (f.unclear || canStill.has(f.member.id)));
    if (!failed.length) return null;
    const landed = failure.failed.filter((f) => nowBooked.has(f.member.id)).map((f) => f.member);
    return {
      attempt: { ...failure, booked: [...failure.booked, ...landed], failed },
      members: fam.acting.filter((m) => failed.some((f) => f.member.id === m.id)),
    };
  };

  return { fam, today, last, day, setDay, sel, setSel, sessions, standingOf, peopleOf, pending, book, failureFor, clearFailure, isPending: isPending || fam.isPending, byDate, now, queries: [fam.queries, timetableQueries] };
}

type Book = ReturnType<typeof useBook>;

/** The member's own booking for a session (self first), for "View booking" / Cancel. */
function bookingFor(fam: FamilyBooking, s: TimetableSession, memberId?: string): PortalBooking | undefined {
  const ids = memberId ? [memberId] : fam.acting.map((m) => m.id);
  for (const id of ids) {
    const bid = fam.bookedIndex.get(`${id}|${s.key}`);
    if (bid) return fam.bookings.find((b) => b.id === bid);
  }
  return undefined;
}

const Check = ({ size = 16, color = "#8db097", width = 2.5 }: { size?: number; color?: string; width?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" className="flex-none" aria-hidden><path d="M20 6 9 17l-5-5" /></svg>
);
const ChevronRight = () => <RowChevron />;
/** The "Who's attending?" tick: draws itself when ticked; already-ticked rows just show it. */
function AttendeeTick({ on }: { on: boolean }) {
  const changed = useHasChanged(String(on));
  return on ? <DrawnCheck size={16} color="#0a0a0a" strokeWidth={3} play={changed} /> : <span aria-hidden className="h-4 w-4" />;
}
const AddFriendIcon = ({ color = "#ffffff" }: { color?: string }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M19 8v6M22 11h-6" /></svg>
);

function Ring({ person, size, border = 3, fontSize = 12 }: { person: Pick<SessionPerson, "photo" | "name" | "ring" | "initials">; size: number; border?: number; fontSize?: number }) {
  // The ring sits outside `size`, so the photo keeps its size.
  return <PortalAvatar photo={person.photo} name={person.name} size={size - 2 * border} ring={person.ring} ringWidth={border} fontSize={fontSize} />;
}

const COACH_TAG = "rounded-md border-[rgba(141,176,151,.3)] bg-[rgba(141,176,151,.1)] px-2 py-0.5 text-[12px] font-medium normal-case tracking-normal text-portal-sage";

function RulesDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <PortalDialog open={open} onOpenChange={onOpenChange} width={500} label="How booking works">
      <span className="text-[24px] font-bold">How booking works</span>
      {RULES.map((r) => (
        <div key={r} className="flex gap-3 border-t border-portal-line py-2.5">
          <span className="mt-[9px] h-1.5 w-1.5 flex-none rounded-full bg-portal-sage" />
          <span className="text-[15px] leading-[1.5] text-portal-soft">{r}</span>
        </div>
      ))}
      <PButton tier="primary" onClick={() => onOpenChange(false)} className={cn(PRIMARY_BTN, "min-h-12 self-end px-6 text-[15px]")}>Got it</PButton>
    </PortalDialog>
  );
}

/** A person from the class list: their belt, the class, and Add friend. */
function PersonDrawer({ person, cls, onClose, isChildViewer }: { person: SessionPerson | null; cls: string; onClose: () => void; isChildViewer: boolean }) {
  const navigate = useNavigate();
  const send = useSendFriendRequest();
  if (!person) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label={person.name} className="portal fixed inset-0 z-[85] flex justify-end font-sans text-white">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative flex h-full w-[min(420px,100%)] flex-col gap-5 overflow-y-auto border-l border-portal-edge bg-portal-card p-7 animate-portal-in">
        <button type="button" aria-label="Close" onClick={onClose} className="flex h-10 w-10 items-center justify-center self-end rounded-xl border border-portal-edge bg-transparent">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M18 6 6 18M6 6l12 12" /></svg>
        </button>
        <Ring person={person} size={88} border={4} fontSize={28} />
        <div className="flex flex-col gap-1">
          <span className="text-[28px] font-bold">{person.name}</span>
          <span className="text-[16px] text-portal-soft">{person.belt}</span>
        </div>
        <div className="border-y border-portal-line">
          <div className="flex justify-between gap-3 py-3"><span className="text-[15px] text-portal-sub">Class</span><span className="text-right text-[15px] font-semibold">{cls}</span></div>
        </div>
        {!person.isFriend && !person.requested && !person.isCoach && !person.isChild && !person.isYou && !isChildViewer && (
          <PButton tier="primary" onClick={() => send(person)} className={cn(PRIMARY_BTN, "min-h-12 px-6 text-[16px]")}>Add friend</PButton>
        )}
        {person.requested && !person.isFriend && (
          <div className="flex min-h-12 items-center rounded-xl border border-portal-edge px-4 text-[15px] text-portal-sub">Friend request sent</div>
        )}
        {person.isFriend && (
          <PButton tier="secondary" onClick={() => navigate(`/user/profile/${person.id}`, { state: { backLabel: "Book", backTo: `${window.location.pathname}${window.location.search}`, cls, isCoach: person.isCoach } })} className={cn(SECONDARY_BTN, "min-h-12 px-6 text-[16px]")}>View profile</PButton>
        )}
        <p className="m-0 text-[14px] leading-[1.5] text-portal-dim">
          {person.isCoach ? "Coaches can’t be added as friends." : isChildViewer ? "Your guardian approves friends for you." : "Friends can see each other’s belt and training progress."}
        </p>
      </div>
    </div>
  );
}

// Desktop

function BookDesktop({ b }: { b: Book }) {
  const navigate = useNavigate();
  const { fam, today } = b;
  const send = useSendFriendRequest();
  const [rulesOpen, setRulesOpen] = useState(false);
  const [allPeople, setAllPeople] = useState<string | null>(null);
  const [famSel, setFamSel] = useState<Record<string, string[]>>({});
  const [person, setPerson] = useState<{ p: SessionPerson; cls: string } | null>(null);
  const [cancel, setCancel] = useState<{ booking: PortalBooking; forName: string | null } | null>(null);

  const offset = Math.max(0, Math.round((new Date(`${b.day}T12:00:00Z`).getTime() - new Date(`${today}T12:00:00Z`).getTime()) / 86_400_000));
  const wk = Math.floor(offset / 7);
  const weekStart = addDaysYmd(today, wk * 7);
  const weekDays = Array.from({ length: 7 }, (_, j) => addDaysYmd(weekStart, j));
  const wkLabel = `${wk === 0 ? "This week · " : wk === 1 ? "Next week · " : ""}${shortDay(weekStart)} – ${shortDay(addDaysYmd(weekStart, 6))}`;
  const pick = (d: string) => { b.setDay(d); b.setSel(null); b.clearFailure(); };

  const rows = b.sessions.map((s) => ({ s, st: b.standingOf(s) }));
  const selKey = (b.sel && rows.some((r) => r.s.key === b.sel) ? b.sel : null) ?? rows.find((r) => r.st.state === "bookable")?.s.key ?? rows[0]?.s.key ?? null;
  const detail = rows.find((r) => r.s.key === selKey);
  const who = fam.acting.find((m) => m.id === fam.activeId) ?? fam.acting[0];
  const sub = `${fam.activeIsChild ? `Booking for ${who?.first} · Kids classes and family events` : `Booking for ${who?.first} · Adults classes, Open Mat and events`} · Book up to 4 weeks ahead`;

  // A render function, not a component: a component defined here would remount (and replay
  // its entry animation) on every render.
  const renderDetail = () => {
    if (!detail) return null;
    const { s, st } = detail;
    const people = b.peopleOf(s);
    const friends = people.filter((p) => p.isFriend && !p.isYou);
    const bookedN = s.booked;
    const lim = allPeople === s.key ? people.length : Math.min(people.length, 5);
    const def = st.open.some((a) => a.member.isSelf) ? [fam.activeId!] : st.open.slice(0, 1).map((a) => a.member.id);
    const selIds = (famSel[s.key] ?? def).filter((id) => st.open.some((a) => a.member.id === id));
    const selected = st.open.filter((a) => selIds.includes(a.member.id)).map((a) => a.member);
    const showAtt = fam.guardian && st.attendees.length > 1 && !["locked", "cancelled", "started"].includes(st.state);
    const selfBooking = bookingFor(fam, s);
    const pendingHere = b.pending === s.key;
    const bookedLabel = st.booked.length > 1 ? `${joinAnd(st.booked.map((a) => (a.member.isSelf ? "You" : a.member.first)))} are booked` : st.booked[0]?.member.isSelf ? "You’re booked" : `${st.booked[0]?.member.first} is booked`;
    const when = `${dayEyebrow(s.date, today)} · ${s.start}–${s.end} WIB`;
    const failed = b.failureFor(s, st);
    return (
      <aside
        className="sticky top-[92px] flex min-w-0 flex-[1_1_340px] flex-col overflow-hidden rounded-xl border bg-portal-card animate-portal-up-slow"
        style={{ borderColor: s.special ? "rgba(141,176,151,.6)" : "#262626", boxShadow: s.special ? SPECIAL_GLOW : "none" }}
      >
        <div className="relative h-[180px] bg-portal-raised">
          <ClassPhotoImg src={s.image} />
          <span className="absolute inset-0 bg-[linear-gradient(180deg,rgba(18,18,18,0)_30%,#121212_100%)]" />
        </div>
        <div className="flex flex-col gap-[18px] px-[22px] pb-[22px] pt-1">
          <div className="flex flex-col gap-1.5">
            {s.special?.posterUrl && (
              <div className={cn("relative mb-1.5 w-full max-w-[336px] self-center overflow-hidden rounded-xl border border-[rgba(141,176,151,.4)] bg-portal-raised", FRAME_CLS.poster)}>
                <img src={s.special.posterUrl} alt={`${s.name} poster`} className="absolute inset-0 h-full w-full object-cover" />
              </div>
            )}
            {s.special && <span className={cn("self-start rounded-md px-[9px] py-[3px] text-[11px] font-extrabold uppercase tracking-[.06em]", SPECIAL_CLASS_TAG_SOLID_CLS)}>{s.special.label}</span>}
            <span className="text-[26px] font-bold leading-[1.15]">{s.name}</span>
            <span className="text-[16px] text-portal-soft">{when}</span>
          </div>
          <div className="border-y border-portal-line">
            {[["Coach", s.coach], ["Level", s.level ? classLevelLabel(s.level) : "All levels"], ...(s.joinLabel ? [["Who can join", s.joinLabel]] : []), ["Spots", spotsLine(s)]].map(([k, v], j) => (
              <div key={k} className="flex justify-between gap-3 py-[11px]" style={{ borderTop: `1px solid ${j ? "#262626" : "transparent"}` }}>
                <span className="text-[15px] text-portal-sub">{k}</span><span className="text-right text-[15px] font-semibold">{v}</span>
              </div>
            ))}
          </div>
          {s.description && <p className="m-0 text-[15px] leading-[1.55] text-portal-soft [text-wrap:pretty]">{s.description}</p>}
          {friends.length > 0 && (
            <div className="flex items-center gap-3 rounded-xl border border-[rgba(141,176,151,.25)] bg-[rgba(141,176,151,.06)] px-3.5 py-3">
              <span className="flex flex-none">
                {friends.slice(0, 3).map((f, j) => (
                  <span key={f.id} style={{ marginLeft: j ? -6 : 0 }}><PortalAvatar photo={f.photo} name={f.name} size={28} ring={f.ring} fontSize={11} /></span>
                ))}
              </span>
              <span className="min-w-0 flex-1 text-[15px] leading-[1.5]">{joinAnd(friends.map((f) => f.first))} {friends.length === 1 ? "is" : "are"} going</span>
            </div>
          )}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="whitespace-nowrap text-[13px] font-bold uppercase tracking-[.06em] text-portal-sage">Who’s booked · {bookedN}</span>
              <span className="whitespace-nowrap text-[14px] text-portal-sub">{s.capacity ? `${bookedN} of ${s.capacity} spots booked` : `${bookedN} booked`}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-portal-line">
              <div className="h-full rounded-full bg-portal-sage transition-[width] duration-300 ease-out" style={{ width: `${s.capacity ? Math.min(100, Math.round((bookedN / s.capacity) * 100)) : bookedN ? 100 : 0}%` }} />
            </div>
            <div className="flex flex-col">
              {people.slice(0, lim).map((p) => (
                <div key={p.id} className="flex min-h-14 items-center gap-3 border-b border-portal-line py-1.5">
                  {/* A child (first name only, no account) opens nothing: no profile, no friend request. */}
                  {p.isChild ? (
                    <span className="flex min-w-0 flex-1 items-center gap-3">
                      <Ring person={p} size={36} />
                      <span className="flex min-w-0 flex-1 flex-col gap-px">
                        <span className="truncate text-[15px] font-semibold text-white">{p.name}</span>
                        <span className="text-[13px] text-portal-sub">{p.belt}</span>
                      </span>
                    </span>
                  ) : (
                    <button type="button" onClick={() => setPerson({ p, cls: `${s.name} · ${dayEyebrow(s.date, today)}` })} className="flex min-w-0 flex-1 items-center gap-3 bg-transparent p-0 text-left">
                      <Ring person={p} size={36} />
                      <span className="flex min-w-0 flex-1 flex-col gap-px">
                        <span className="truncate text-[15px] font-semibold text-white">{p.name}</span>
                        <span className="text-[13px] text-portal-sub">{p.belt}</span>
                      </span>
                    </button>
                  )}
                  {p.isCoach && <CoachChip className={COACH_TAG} />}
                  {!p.isFriend && !p.requested && !p.isYou && !p.isCoach && !p.isChild && !fam.activeIsChild && (
                    <button type="button" aria-label={`Add ${p.name} as a friend`} onClick={() => send(p)} className="flex h-9 w-9 flex-none items-center justify-center rounded-full border border-portal-edge bg-transparent"><AddFriendIcon /></button>
                  )}
                  {p.requested && !p.isFriend && <span className="flex-none whitespace-nowrap text-[12px] text-portal-sub">Requested</span>}
                  {p.isFriend && <span className="flex-none whitespace-nowrap rounded-full border border-[rgba(141,176,151,.30)] bg-[rgba(141,176,151,.10)] px-2 py-0.5 text-[12px] font-medium text-portal-sage">Friend</span>}
                  {p.isYou && <span className="flex-none whitespace-nowrap rounded-full border border-white/[.12] bg-white/[.06] px-2 py-0.5 text-[12px] font-medium text-portal-soft">You</span>}
                </div>
              ))}
            </div>
            {lim < people.length && (
              <PButton tier="secondary" onClick={() => setAllPeople(s.key)} className={cn(SECONDARY_BTN, "min-h-11 w-full text-[15px]")}>Show all {people.length}</PButton>
            )}
            {bookedN > people.length && people.length > 0 && (lim >= people.length) && (
              <p className="m-0 text-[14px] text-portal-sub">And {bookedN - people.length} more members.</p>
            )}
            {bookedN === 0 && <p className="m-0 text-[15px] text-portal-sub">Nobody has booked this class yet.</p>}
            {bookedN > 0 && people.length === 0 && <p className="m-0 text-[15px] text-portal-sub">{bookedN} {bookedN === 1 ? "member has" : "members have"} booked.</p>}
          </div>
          {showAtt && (
            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-sub">Who’s attending</span>
              {st.attendees.map((a) => {
                const on = selIds.includes(a.member.id);
                const selectable = a.can && !pendingHere;
                const booking = a.booked ? bookingFor(fam, s, a.member.id) : undefined;
                return (
                  <div
                    key={a.member.id}
                    className="flex min-h-14 items-center gap-3 rounded-xl border px-3 py-1.5"
                    style={{ borderColor: on || a.booked ? "rgba(141,176,151,.45)" : "#262626", background: on ? "rgba(141,176,151,.06)" : "transparent" }}
                  >
                    {selectable && (
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={on}
                        aria-label={a.member.name}
                        onClick={() => setFamSel({ ...famSel, [s.key]: on ? selIds.filter((x) => x !== a.member.id) : [...selIds, a.member.id] })}
                        className="flex h-6 w-6 flex-none items-center justify-center rounded-md border-2 p-0"
                        style={{ borderColor: on ? "#8db097" : "#4d4d4d", background: on ? "#8db097" : "transparent" }}
                      >
                        <span style={{ opacity: on ? 1 : 0 }}><Check size={14} color="#0a0a0a" width={3} /></span>
                      </button>
                    )}
                    {a.booked && <Check size={20} />}
                    <PortalAvatar photo={a.member.photo} name={a.member.name} size={32} />
                    <span className="flex min-w-0 flex-1 flex-col gap-px">
                      <span className="text-[15px] font-semibold">{a.member.isSelf && a.member.id === fam.activeId ? "You" : a.member.name}</span>
                      <span className="text-[13px]" style={{ color: a.booked ? "#8db097" : "#a6a6a6" }}>{a.booked ? "Booked" : a.can ? a.uses ?? membershipForSession(a.member, s.date, today)?.plan?.name ?? "Open to everyone" : a.reason}</span>
                    </span>
                    {a.booked && booking && (
                      <button type="button" onClick={() => setCancel({ booking, forName: a.member.isSelf ? null : a.member.first })} className="min-h-9 flex-none whitespace-nowrap bg-transparent px-2 text-[14px] font-semibold text-portal-red">Cancel</button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {/* Which package this booking uses: a visit from a pass, or the monthly package. */}
          {!showAtt && st.open.length === 1 && st.open[0].uses && !pendingHere && (
            <p className="m-0 text-[14px] leading-[1.5] text-portal-sage">{st.open[0].uses}</p>
          )}
          {st.open.length > 0 && !pendingHere && (
            <PButton
              tier="primary"
              disabled={!selected.length}
              onClick={() => b.book(s, selected, true)}
              className="min-h-[52px] w-full whitespace-nowrap rounded-xl text-[17px] font-bold"
              style={{ background: selected.length ? "#8db097" : "#1f1f1f", color: selected.length ? "#0a0a0a" : "#8a8a8a", cursor: selected.length ? "pointer" : "not-allowed" }}
            >
              {showAtt ? bookForLabel(selected, fam.guardian) : st.btnLabel}
            </PButton>
          )}
          {pendingHere && <span className="flex min-h-[52px] w-full items-center justify-center rounded-xl bg-portal-sage"><Spinner /></span>}
          {!pendingHere && st.booked.length > 0 && st.open.length === 0 && (
            <div className="flex items-center gap-2.5">
              <span className="flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-xl border border-[rgba(141,176,151,.5)] text-[16px] font-bold text-portal-sage"><Check size={18} />{bookedLabel}</span>
              {selfBooking && (
                <PButton tier="secondary" onClick={() => navigate(bookingDetailPath(selfBooking.id), { state: { backLabel: "Book", backTo: PORTAL_PATHS.book } })} className={cn(SECONDARY_BTN, "min-h-[52px] px-4 text-[15px]")}>View booking</PButton>
              )}
            </div>
          )}
          {!pendingHere && !st.booked.length && ["locked", "full", "started", "cancelled"].includes(st.state) && (
            <div className="flex min-h-[52px] items-center justify-center rounded-xl border border-portal-edge px-3 text-center text-[15px] text-portal-sub">{st.lockReason || st.lockLabel}</div>
          )}
          {failed && <BookingFailureBox attempt={failed.attempt} classTitle={s.name} date={s.date} onRetry={() => b.book(s, failed.members, true)} />}
          <button type="button" onClick={() => setRulesOpen(true)} className="-mt-1.5 min-h-9 self-start bg-transparent p-0 text-[14px] font-semibold text-portal-sage">How booking works</button>
        </div>
      </aside>
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-1.5">
          <PageTitle desktop>Book a class</PageTitle>
          <span className="text-[15px] text-portal-sub">{sub}</span>
        </div>
      </div>
      <div className="-mb-3 flex items-center justify-between gap-3">
        <span className="text-[16px] font-bold">{wkLabel}</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={b.day === today}
            onClick={() => pick(today)}
            className="flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border bg-transparent px-3 text-[14px] font-semibold"
            style={{ borderColor: b.day === today ? "#333333" : "#8db097", color: b.day === today ? "#ffffff" : "#8db097", opacity: b.day === today ? 0.4 : 1 }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /></svg>
            Today
          </button>
          {[[-1, "Previous week", "m15 18-6-6 6-6"], [1, "Next week", "m9 18 6-6-6-6"]].map(([dir, label, d]) => {
            const disabled = dir === -1 ? wk === 0 : wk === 3;
            return (
              <button key={label as string} type="button" aria-label={label as string} disabled={disabled} onClick={() => pick(addDaysYmd(today, (wk + (dir as number)) * 7))} className="flex h-9 w-9 items-center justify-center rounded-xl border border-portal-edge bg-transparent" style={{ opacity: disabled ? 0.4 : 1 }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d as string} /></svg>
              </button>
            );
          })}
        </div>
      </div>
      <div role="tablist" aria-label="Day" className="grid grid-cols-7 gap-2">
        {weekDays.map((d, j) => {
          const on = b.day === d;
          const n = (b.byDate.get(d) ?? []).length;
          return (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => pick(d)}
              className={cn(
                "flex flex-col items-start gap-0.5 rounded-xl border px-3.5 py-3 text-left text-white transition-all",
                // The admin Bookings date strip's hover: lift 5px onto a sage ledge.
                on
                  ? "border-portal-sage"
                  : "border-portal-line hover:-translate-y-[5px] hover:border-portal-sage hover:[box-shadow:0_5px_0_#8db097]",
              )}
              style={{ background: on ? "rgba(141,176,151,.10)" : "#121212" }}
            >
              <span className="text-[13px] font-semibold" style={{ color: on ? "#8db097" : "#a6a6a6" }}>{d === today ? "Today" : WD[weekdayOf(d)]}</span>
              <span className="text-[24px] font-bold leading-[1.1]">{dd(d)}{wk > 0 && (j === 0 || dd(d) === "1") ? ` ${mon(d)}` : ""}</span>
              <span className="text-[12px] text-portal-dim">{n ? `${n} ${n === 1 ? "class" : "classes"}` : "No classes"}</span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[1.3_1_460px] flex-col overflow-hidden rounded-xl border border-portal-line bg-portal-card">
          {rows.map(({ s, st }, i) => {
            const on = s.key === selKey;
            const pendingHere = b.pending === s.key;
            const ink = st.state === "cancelled" || st.state === "started" ? "#8a8a8a" : "#ffffff";
            const select = () => b.setSel(s.key);
            return (
              <div
                key={s.key}
                className="relative grid items-center gap-4 overflow-hidden py-[18px] pl-0 pr-[18px]"
                style={{
                  // A poster gets a 4:5 column about as tall as the homepage EventCard's (144 × 180).
                  gridTemplateColumns: `92px ${s.special?.posterUrl ? "144px " : ""}minmax(0,1fr) auto`,
                  borderTop: `1px solid ${i ? "#262626" : "transparent"}`,
                  background: on ? "#161616" : s.special ? "rgba(141,176,151,.05)" : "transparent",
                  boxShadow: `inset 3px 0 0 ${on ? "#8db097" : s.special ? "rgba(141,176,151,.5)" : "transparent"}`,
                }}
              >
                {s.special && (
                  <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
                    <span className="absolute bottom-0 top-0 w-[40%] animate-portal-shimmer bg-[linear-gradient(100deg,transparent,rgba(185,211,192,.14),transparent)]" />
                  </span>
                )}
                <button type="button" onClick={select} className="relative flex flex-col gap-0.5 bg-transparent py-0 pl-5 pr-0 text-left">
                  <span className="text-[18px] font-semibold" style={{ color: ink }}>{s.start}</span>
                  <span className="text-[13px] text-portal-dim">{s.end}</span>
                </button>
                {s.special?.posterUrl && (
                  <button type="button" onClick={select} aria-label={`${s.name} poster`} className={cn("relative block w-full overflow-hidden rounded-xl border border-[rgba(141,176,151,.5)] bg-portal-raised p-0 shadow-[0_8px_24px_rgba(0,0,0,.4)]", FRAME_CLS.poster)}>
                    <ClassPhotoImg src={s.special.posterUrl} />
                  </button>
                )}
                <button type="button" onClick={select} className="relative flex min-w-0 items-center gap-4 bg-transparent p-0 text-left">
                  <span className="flex min-w-0 flex-1 flex-col gap-[5px]">
                    <span className="flex flex-wrap items-center gap-2">
                      {s.special && <span className={cn("rounded-md px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-[.08em]", SPECIAL_CLASS_TAG_SOLID_CLS)}>{s.special.label}</span>}
                      <span className="text-[17px] font-semibold" style={{ color: ink }}>{s.name}</span>
                      {s.changed && <span className="whitespace-nowrap rounded-full border border-[rgba(251,191,36,.3)] bg-[rgba(251,191,36,.10)] px-2 py-0.5 text-[12px] text-portal-amber">{s.changed}</span>}
                    </span>
                    <span className="text-[14px] text-portal-sub">{[s.coach, spotsLine(s)].filter(Boolean).join(" · ")}</span>
                  </span>
                </button>
                <div className="relative flex items-center">
                  {st.state === "bookable" && !pendingHere && (
                    <PButton tier="primary" onClick={() => (st.open.length === 1 ? b.book(s, [st.open[0].member], true) : select())} className={cn(PRIMARY_BTN, "min-h-[42px] min-w-[124px] px-4 text-[15px]")}>{st.btnLabel}</PButton>
                  )}
                  {pendingHere && <span className="flex min-h-[42px] min-w-[124px] items-center justify-center rounded-xl bg-portal-sage"><Spinner /></span>}
                  {st.state === "booked" && !pendingHere && (
                    <span className="flex min-h-[42px] min-w-[124px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[rgba(141,176,151,.5)] px-3 text-[15px] font-bold text-portal-sage"><Check />{st.bookedLabel}</span>
                  )}
                  {!["bookable", "booked"].includes(st.state) && !pendingHere && (
                    <span className="min-w-[124px] whitespace-nowrap text-center text-[14px] text-portal-dim">{st.lockLabel}</span>
                  )}
                </div>
              </div>
            );
          })}
          {rows.length === 0 && <p className="m-0 p-7 text-[16px] text-portal-sub">No classes on this day.</p>}
        </div>
        {renderDetail()}
      </div>
      <RulesDialog open={rulesOpen} onOpenChange={setRulesOpen} />
      <PersonDrawer person={person?.p ?? null} cls={person?.cls ?? ""} onClose={() => setPerson(null)} isChildViewer={fam.activeIsChild} />
      <CancelBookingDialog booking={cancel?.booking ?? null} open={!!cancel} onOpenChange={(o) => !o && setCancel(null)} desktop forName={cancel?.forName} />
    </div>
  );
}

// Phone

const STAR = "M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z";

function Faces({ people }: { people: SessionPerson[] }) {
  return (
    <div className="flex pr-1.5">
      {people.slice(0, 3).map((p) => (
        <span key={p.id} className="-mr-1.5"><PortalAvatar photo={p.photo} name={p.name} size={18} ring={p.ring} fontSize={9} /></span>
      ))}
    </div>
  );
}

/** The phone's class sheet: detail, who's going, who's attending, and the booking button. */
function ClassSheet({ b, s, open, onClose }: { b: Book; s: TimetableSession; open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { fam } = b;
  const send = useSendFriendRequest();
  const st = b.standingOf(s);
  const [othersAll, setOthersAll] = useState(false);
  const [famPick, setFamPick] = useState<string[] | null>(null);
  const [cancel, setCancel] = useState<{ booking: PortalBooking; forName: string | null } | null>(null);
  // The booking just went in: show "Booked" with the drawn check at once, without waiting for
  // the timetable to refetch (the button would flash back to "Book Class" in between). The
  // success stays until the timetable shows the new booking - at least 1.2 s, at most 6 s.
  const [bookedFrom, setBookedFrom] = useState<number | null>(null); // bookings on the session before
  const [shownLongEnough, setShownLongEnough] = useState(false);
  const justBooked = bookedFrom !== null;
  useEffect(() => {
    if (bookedFrom === null) return;
    setShownLongEnough(false);
    const min = window.setTimeout(() => setShownLongEnough(true), 1200);
    const cap = window.setTimeout(() => setBookedFrom(null), 6000);
    return () => { window.clearTimeout(min); window.clearTimeout(cap); };
  }, [bookedFrom]);
  const bookedNow = st.booked.length;
  const footerPhase = justBooked || st.state === "booked" ? "booked" : st.state;
  const footerChanged = useHasChanged(footerPhase);
  useEffect(() => {
    if (bookedFrom !== null && shownLongEnough && bookedNow > bookedFrom) setBookedFrom(null);
  }, [bookedFrom, shownLongEnough, bookedNow]);
  // A member's very first booking gets a small medal chip (no particles), once per device.
  const [firstFor, setFirstFor] = useState<{ name: string | null } | null>(null);
  const bookNow = async (members: FamilyMember[]) => {
    const before = st.booked.length;
    const first = members.find((m) => !fam.bookings.some((x) => x.memberId === m.id));
    if (!(await b.book(s, members, false))) return;
    setBookedFrom(before);
    if (first && claimFirstBookingPop(first.id)) setFirstFor({ name: first.isSelf ? null : first.first });
  };
  const people = b.peopleOf(s);
  const friends = s.isKids ? [] : people.filter((p) => p.isFriend && !p.isYou);
  const others = people.filter((p) => !p.isYou && !friends.includes(p));
  const shown = othersAll ? others : others.slice(0, 4);
  const busy = b.pending === s.key;
  const famOn = fam.guardian && st.attendees.some((a) => a.member.isKid) && !["full", "started", "cancelled", "locked"].includes(st.state);
  const canList = st.open;
  const sel = canList.filter((a) => (famPick ? famPick.includes(a.member.id) : canList.length === 1 || a.member.isKid));
  const famBtn = bookForLabel(sel.map((a) => a.member), true);
  const selfBooking = bookingFor(fam, s, fam.activeId ?? undefined) ?? bookingFor(fam, s);
  const cancelBlocked = selfBooking ? !canCancelNow(selfBooking) : true;
  const left = s.capacity ? Math.max(0, s.capacity - s.booked) : 0;
  const lockBox = st.state === "locked" && !st.booked.length;
  const ageLock = lockBox && !st.attendees.length;
  const memLock = lockBox && st.attendees.length > 0;
  const failed = b.failureFor(s, st);

  return (
    <>
    <BottomSheet
      open={open}
      onClose={onClose}
      label={s.name}
      zIndex={60}
      overlayClassName="bg-black/[.65]"
      className="h-[calc(100%-4rem)] overflow-hidden"
      header={
        <div className="cursor-grab px-4 pt-2">
          <div className="mx-auto h-1 w-10 rounded-full bg-portal-faint" />
          <div className="mt-1 flex items-center justify-between gap-3">
            <span className="truncate text-[14px] text-portal-sub">{dayEyebrow(s.date, b.today)}</span>
            <button type="button" onClick={onClose} className="flex min-h-11 items-center gap-1.5 whitespace-nowrap bg-transparent px-1 text-[15px] font-semibold text-white">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M18 6 6 18M6 6l12 12" /></svg>Close
            </button>
          </div>
        </div>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 pb-6 pt-1">
        {s.special && (
          <div className="flex flex-col gap-2.5">
            {s.special.posterUrl && (
              <div className={cn("w-full flex-none overflow-hidden rounded-xl border border-portal-edge bg-portal-raised", FRAME_CLS.poster)}>
                <img src={s.special.posterUrl} alt={`${s.name} poster`} className="h-full w-full object-cover" />
              </div>
            )}
            <span className={cn("text-[13px] font-bold uppercase tracking-[.06em]", SPECIAL_CLASS_TEXT_CLS)}>{s.special.label}</span>
          </div>
        )}
        <div className="flex flex-col gap-1">
          <span className="flex items-baseline gap-2">
            <span className="whitespace-nowrap text-[24px] font-semibold leading-[1.1] tracking-[-.01em] tabular-nums">{s.start} – {s.end}</span>
            <span className="text-[15px] font-semibold text-portal-sub">WIB</span>
          </span>
          <span className="text-[20px] font-semibold leading-[1.25] [text-wrap:balance]">{s.name}</span>
          <span className="text-[15px] text-portal-sub">{[s.coach, s.level ? classLevelLabel(s.level) : "", s.joinLabel].filter(Boolean).join(" · ")}</span>
        </div>
        {s.description && <p className="m-0 -mt-2 text-[15px] leading-[1.5] text-portal-sub">{s.description}</p>}
        {famOn && (
          <div className="flex flex-col gap-1">
            <span className="text-[20px] font-semibold">Who’s attending?</span>
            <div role="group" aria-label="Who's attending" className="flex flex-col">
              {st.attendees.map((a) => {
                const on = sel.some((x) => x.member.id === a.member.id);
                const booking = a.booked ? bookingFor(fam, s, a.member.id) : undefined;
                return (
                  <div key={a.member.id} className="flex items-center gap-3 border-b border-portal-line">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => { if (!a.can) return; const cur = sel.map((x) => x.member.id); setFamPick(on ? cur.filter((x) => x !== a.member.id) : [...cur, a.member.id]); }}
                      className="flex min-h-[68px] min-w-0 flex-1 items-center gap-3 bg-transparent py-2.5 text-left"
                      style={{ cursor: a.can ? "pointer" : "default" }}
                    >
                      <PortalAvatar photo={a.member.photo} name={a.member.name} size={44} fontSize={14} />
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-[16px] font-semibold" style={{ color: a.can || a.booked ? "#ffffff" : "#8a8a8a" }}>{a.member.isSelf ? "You" : a.member.first}</span>
                        <span className="text-[14px] leading-[1.35]" style={{ color: a.booked ? "#8db097" : "#a6a6a6" }}>{a.reason}</span>
                      </span>
                      {a.can && (
                        <span className="flex h-[26px] w-[26px] flex-none items-center justify-center rounded-md border-2 transition-colors duration-150 ease-portal-out" style={{ borderColor: on ? "#8db097" : "#4d4d4d", background: on ? "#8db097" : "transparent" }}>
                          <AttendeeTick on={on} />
                        </span>
                      )}
                    </button>
                    {a.booked && !a.member.isSelf && booking && (
                      <button type="button" onClick={() => setCancel({ booking, forName: a.member.first })} className="min-h-11 flex-none whitespace-nowrap bg-transparent px-1 text-[14px] font-semibold text-portal-red">Cancel</button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {!famOn && canList.length === 1 && canList[0].uses && (
          <p className="m-0 text-[15px] leading-[1.5] text-portal-sage">{canList[0].uses}</p>
        )}
        <div className="flex flex-col gap-2">
          <div className="flex justify-between gap-3">
            <span className="text-[15px] text-white">{s.booked} booked</span>
            <span className="text-[15px] font-semibold" style={{ color: st.full ? "#a6a6a6" : "#ffffff" }}>{!s.capacity ? "No spot limit" : st.full ? "No spots left" : `${left} spots left`}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-portal-line">
            <div className="h-full rounded-full bg-portal-sage" style={{ width: `${s.capacity ? Math.min(100, Math.round((s.booked / s.capacity) * 100)) : 0}%` }} />
          </div>
        </div>
        {friends.length > 0 && (
          <div className="flex flex-col">
            <span className="mb-1 text-[13px] font-bold uppercase tracking-[.06em] text-portal-sage">Friends going · {friends.length}</span>
            {friends.map((p) => (
              <div key={p.id} className="flex items-center gap-2 border-b border-portal-line">
                <button type="button" onClick={() => navigate(`/user/profile/${p.id}`, { state: { backLabel: "Class details", backTo: `${PORTAL_PATHS.book}?date=${s.date}&session=${s.scheduleId}`, cls: `${s.name} · ${dayEyebrow(s.date, b.today)}`, isCoach: p.isCoach } })} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 bg-transparent py-2 text-left">
                  <Ring person={p} size={44} fontSize={13} />
                  <div className="flex min-w-0 flex-1 flex-col gap-px"><span className="line-clamp-2 text-[16px] font-semibold text-white">{p.name}</span><span className="text-[14px] text-portal-sub">{p.belt}</span></div>
                  {p.isCoach && <CoachChip className={COACH_TAG} />}
                </button>
              </div>
            ))}
          </div>
        )}
        {others.length > 0 && (
          <div className="flex flex-col">
            <span className="mb-1 text-[13px] font-bold uppercase tracking-[.06em] text-portal-sub">Also going · {others.length}</span>
            {shown.map((p) => (
              <div key={p.id} className="flex items-center gap-2 border-b border-portal-line">
                {/* A child (first name only, no account) opens nothing: no profile, no friend request. */}
                {p.isChild ? (
                  <div className="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2">
                    <Ring person={p} size={40} fontSize={13} />
                    <div className="flex min-w-0 flex-1 flex-col gap-px"><span className="line-clamp-2 text-[16px] font-semibold text-white">{p.name}</span><span className="text-[14px] text-portal-sub">{p.belt}</span></div>
                  </div>
                ) : (
                  <button type="button" onClick={() => navigate(`/user/profile/${p.id}`, { state: { backLabel: "Class details", backTo: `${PORTAL_PATHS.book}?date=${s.date}&session=${s.scheduleId}`, cls: `${s.name} · ${dayEyebrow(s.date, b.today)}`, isCoach: p.isCoach } })} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 bg-transparent py-2 text-left">
                    <Ring person={p} size={40} fontSize={13} />
                    <div className="flex min-w-0 flex-1 flex-col gap-px"><span className="line-clamp-2 text-[16px] font-semibold text-white">{p.name}</span><span className="text-[14px] text-portal-sub">{p.belt}</span></div>
                    {p.isCoach && <CoachChip className={COACH_TAG} />}
                  </button>
                )}
                {!p.isFriend && !p.requested && !p.isCoach && !p.isChild && !fam.activeIsChild && (
                  <button type="button" aria-label={`Add ${p.first} as a friend`} onClick={() => send(p)} className="flex min-h-11 flex-none items-center gap-1 whitespace-nowrap rounded-xl border border-portal-edge bg-transparent px-2.5 text-[14px] font-semibold text-white">
                    <AddFriendIcon color="#8db097" />Add
                  </button>
                )}
                {p.requested && !p.isFriend && <span className="flex-none px-1 text-[14px] text-portal-sub">Requested</span>}
              </div>
            ))}
            {!othersAll && others.length > 4 && (
              <button type="button" onClick={() => setOthersAll(true)} className={cn(SECONDARY_BTN, "mt-3 min-h-12 w-full text-[16px]")}>Show all {others.length}</button>
            )}
          </div>
        )}
        {s.booked > people.length && (
          <p className="m-0 text-[14px] text-portal-sub">{people.length ? `and ${s.booked - people.length} more members` : `${s.booked} ${s.booked === 1 ? "member has" : "members have"} booked.`}</p>
        )}
      </div>
      {/* A cancel (Booked → Book Class) or any other change of state crossfades the actions.
          "Just booked" counts as booked, so the booking's own success never replays. */}
      <div key={footerPhase} className={cn("flex flex-none flex-col gap-2 border-t border-portal-edge bg-portal-card px-4 pt-3 pb-[calc(28px+env(safe-area-inset-bottom))]", footerChanged && "portal-fade-in")}>
        {failed && <BookingFailureBox attempt={failed.attempt} classTitle={s.name} date={s.date} onRetry={() => bookNow(failed.members)} />}
        {famOn && !canList.length && (
          <div className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[rgba(141,176,151,.3)] bg-[rgba(141,176,151,.12)] text-[16px] font-bold text-portal-sage">Everyone eligible is booked</div>
        )}
        {famOn && justBooked && (
          <div className="portal-success-in flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-[rgba(141,176,151,.3)] bg-[rgba(141,176,151,.12)] text-[16px] font-bold text-portal-sage">Booked<DrawnCheck size={18} /></div>
        )}
        {famOn && justBooked && firstFor && <FirstBookingPop forName={firstFor.name} />}
        {famOn && !justBooked && canList.length > 0 && (
          <>
            <p className="m-0 text-center text-[14px] text-portal-sub">{sel.length > 1 ? "Each person gets their own booking. Notifications go to you." : "Notifications for this class go to you."}</p>
            <PButton
              tier="primary"
              disabled={!sel.length || busy}
              onClick={() => bookNow(sel.map((a) => a.member))}
              className="flex min-h-[52px] w-full items-center justify-center gap-2.5 whitespace-nowrap rounded-xl text-[17px] font-bold"
              style={{ background: sel.length ? "#8db097" : "#1f1f1f", color: sel.length ? "#0a0a0a" : "#8a8a8a" }}
            >
              {busy ? <><Spinner />Booking…</> : famBtn}
            </PButton>
          </>
        )}
        {!famOn && st.state === "bookable" && !justBooked && (
          <PButton tier="primary" disabled={busy} aria-busy={busy} onClick={() => bookNow(st.open.map((a) => a.member).slice(0, 1))} className={cn(PRIMARY_BTN, "min-h-[52px] w-full gap-2.5 text-[17px]")}>
            {busy ? <><Spinner />Booking…</> : "Book Class"}
          </PButton>
        )}
        {!famOn && (st.state === "booked" || justBooked) && (
          <>
            <div className={cn("flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[rgba(141,176,151,.3)] bg-[rgba(141,176,151,.12)] text-[16px] font-bold text-portal-sage", justBooked && "portal-success-in")}>Booked<DrawnCheck size={18} play={justBooked} /></div>
            {firstFor && <FirstBookingPop forName={firstFor.name} />}
            {selfBooking && (
              <button type="button" disabled={cancelBlocked} onClick={() => setCancel({ booking: selfBooking, forName: null })} className={cn(SECONDARY_BTN, "min-h-12 w-full text-[16px]")} style={{ opacity: cancelBlocked ? 0.5 : 1, cursor: cancelBlocked ? "default" : "pointer" }}>Cancel Booking</button>
            )}
            {selfBooking && cancelBlocked && <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">Can’t cancel less than 4 hours before class</p>}
          </>
        )}
        {st.state === "full" && (
          <><button type="button" disabled className={cn(SECONDARY_BTN, "min-h-12 w-full cursor-default text-[16px] opacity-50")}>Class Full</button><p className="m-0 text-[14px] leading-[1.5] text-portal-sub">All places are taken. There is no waiting list.</p></>
        )}
        {st.state === "started" && (
          <><button type="button" disabled className={cn(SECONDARY_BTN, "min-h-12 w-full cursor-default text-[16px] opacity-50")}>Class started</button><p className="m-0 text-[14px] leading-[1.5] text-portal-sub">This class has begun and can no longer be booked.</p></>
        )}
        {st.state === "cancelled" && (
          <><button type="button" disabled className={cn(SECONDARY_BTN, "min-h-12 w-full cursor-default text-[16px] opacity-50")}>Cancelled</button><p className="m-0 text-[14px] leading-[1.5] text-portal-sub">This session is cancelled for this date.</p></>
        )}
        {ageLock && (
          <div className="rounded-xl border border-portal-edge p-3"><p className="m-0 text-[16px] font-semibold text-white">Your plan doesn't cover this class</p><p className="m-0 mt-0.5 text-[14px] leading-[1.5] text-portal-sub">This session is for a different age group.</p></div>
        )}
        {memLock && (
          <>
            <div className="rounded-xl border border-portal-edge p-3"><p className="m-0 text-[16px] font-semibold text-white">{st.lockLabel}</p><p className="m-0 mt-0.5 text-[14px] leading-[1.5] text-portal-sub">{st.lockReason}.</p></div>
            {st.lockLabel === "Membership required" && (
              <button type="button" onClick={() => navigate(PORTAL_PATHS.membership)} className={cn(SECONDARY_BTN, "min-h-12 w-full text-[16px]")}>Go to Membership</button>
            )}
          </>
        )}
      </div>
    </BottomSheet>
    <CancelBookingDialog booking={cancel?.booking ?? null} open={!!cancel} onOpenChange={(o) => !o && setCancel(null)} desktop={false} forName={cancel?.forName} />
    </>
  );
}

function BookMobile({ b }: { b: Book }) {
  const navigate = useNavigate();
  const { fam, today } = b;
  const [filter, setFilter] = useState<Filter>("All");
  const offset = Math.round((new Date(`${b.day}T12:00:00Z`).getTime() - new Date(`${today}T12:00:00Z`).getTime()) / 86_400_000);
  const [winStart, setWinStart] = useState(Math.min(24, Math.floor(Math.max(0, offset) / 4) * 4));
  const [sheet, setSheet] = useState<string | null>(b.sel);
  const days = Array.from({ length: 4 }, (_, k) => addDaysYmd(today, winStart + k));
  const monthA = monthLong(days[0].slice(0, 7)), monthB = monthLong(days[3].slice(0, 7));
  const weekMonth = monthA === monthB ? monthA : `${monthA.split(" ")[0]} – ${monthB}`;
  const actingIds = new Set(fam.acting.map((m) => m.id));
  const upcoming = fam.bookings
    .filter((x) => actingIds.has(x.memberId ?? "") && x.status === "confirmed" && x.date >= today && !x.sessionCancelled)
    .sort((x, y) => x.date.localeCompare(y.date) || x.start.localeCompare(y.start));
  const next = upcoming[0];
  const rows = b.sessions.filter((s) => matchesFilter(s, filter));
  const listKey = `${b.day}|${filter}`;
  const swap = useSwapClass(listKey);
  const sheetSession = b.sessions.find((s) => s.key === sheet) ?? (sheet ? Array.from(b.byDate.values()).flat().find((s) => s.key === sheet) : undefined);
  // The sheet keeps its session while it slides away; a fresh open starts a fresh sheet.
  const heldSession = useHeldValue(sheetSession);
  const sheetSeq = useRef(0);
  const wasOpen = useRef(false);
  if (!!sheetSession && !wasOpen.current) sheetSeq.current += 1;
  wasOpen.current = !!sheetSession;
  const { clearFailure } = b;
  const closeSheet = useCallback(() => { setSheet(null); clearFailure(); }, [clearFailure]);

  const rowOpen = (s: TimetableSession, st: SessionStanding) => {
    if (st.state === "cancelled") return toast({ title: `${s.name} on ${shortDay(s.date)} is cancelled.`, tone: "info" });
    if (st.state === "locked" && !st.booked.length) {
      // With nobody listed, the reason is the class's own sentence ("Toddlers is for ages 4–5. Rafi is 7.").
      return toast({ title: st.attendees.length ? `${st.lockReason}.` : st.lockReason || `This class is for ${classJoinPhrase(combinedJoinRule(s.joinRule, s.specialRule)) ?? "other members"}.`, tone: "info" });
    }
    setSheet(s.key);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <PageTitle desktop={false}>Book a Class</PageTitle>
        <button type="button" aria-label="Booking information" title="Booking information" onClick={() => navigate(BOOKING_INFO_PATH)} className="-mr-2.5 flex h-11 w-11 flex-none items-center justify-center rounded-full bg-transparent">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#a6a6a6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></svg>
        </button>
      </div>
      <button type="button" onClick={() => navigate(PORTAL_PATHS.bookings, { state: { backLabel: "Booking", backTo: PORTAL_PATHS.book } })} className="-mt-2 flex min-h-16 w-full items-center gap-3 border-y border-portal-line bg-transparent px-0.5 py-2.5 text-left">
        <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-[rgba(141,176,151,.1)]">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18M9 15l2 2 4-4" /></svg>
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[16px] font-semibold text-white">My bookings</span>
            <Tag shape="md" className="flex-none">{upcoming.length} upcoming</Tag>
          </div>
          <span className="text-[14px] leading-[1.5] text-portal-sub">{next ? `Next: ${next.date === today ? "Today" : shortDay(next.date)} ${next.start} · ${next.name}` : "No classes booked yet"}</span>
        </div>
        <ChevronRight />
      </button>

      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[15px] font-medium text-portal-sub">{weekMonth}</span>
          <div className="flex gap-1">
            {[[-4, "Earlier days", "m15 18-6-6 6-6"], [4, "Later days", "m9 18 6-6-6-6"]].map(([step, label, d]) => {
              const disabled = step === -4 ? winStart === 0 : winStart >= WINDOW_DAYS - 4;
              return (
                <button key={label as string} type="button" aria-label={label as string} disabled={disabled} onClick={() => setWinStart(Math.min(WINDOW_DAYS - 4, Math.max(0, winStart + (step as number))))} className="flex h-11 w-11 items-center justify-center rounded-xl border border-portal-edge bg-transparent" style={{ opacity: disabled ? 0.4 : 1 }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d as string} /></svg>
                </button>
              );
            })}
          </div>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {days.map((d) => {
            const sel = b.day === d;
            const isToday = d === today;
            const booked = fam.bookings.some((x) => actingIds.has(x.memberId ?? "") && x.date === d && (x.status === "confirmed" || x.status === "attended"));
            return (
              <button
                key={d}
                type="button"
                onClick={() => b.setDay(d)}
                className="relative flex min-h-14 flex-col items-center justify-center gap-px rounded-xl border pb-2 pt-1.5"
                style={{ background: sel ? "#8db097" : "#121212", borderColor: sel ? "#8db097" : isToday ? "rgba(141,176,151,.35)" : "transparent" }}
              >
                <span className="text-[13px] font-medium leading-[1.1]" style={{ color: sel ? "rgba(10,10,10,.75)" : "#a6a6a6" }}>{isToday ? "Today" : WD[weekdayOf(d)]}</span>
                <span className="whitespace-nowrap text-[20px] font-semibold leading-[1.1]" style={{ color: sel ? "#0a0a0a" : isToday ? "#8db097" : "#ffffff" }}>{dd(d)}</span>
                <span className="text-[12px] leading-[1.1]" style={{ color: sel ? "rgba(10,10,10,.75)" : "#a6a6a6" }}>{mon(d)}</span>
                <span className="absolute bottom-1 left-1/2 h-[5px] w-[5px] -translate-x-1/2 rounded-full" style={{ background: booked ? (sel ? "#0a0a0a" : "#8db097") : "transparent" }} />
              </button>
            );
          })}
        </div>
      </div>

      <div className="portal-noscroll -mx-6 flex gap-2 overflow-x-auto px-6">
        {(["All", "Adults", "Kids", "Open Mat"] as Filter[]).map((f) => {
          const on = filter === f;
          return (
            <button key={f} type="button" onClick={() => setFilter(f)} className="min-h-10 flex-none whitespace-nowrap rounded-full border px-4 text-[14px] font-medium" style={{ background: on ? "#8db097" : "transparent", borderColor: on ? "#8db097" : "#333333", color: on ? "#0a0a0a" : "#ffffff" }}>{f}</button>
          );
        })}
      </div>

      <div key={listKey} className={cn("-mt-2 flex flex-col", swap)}>
        {rows.map((s) => {
          const st = b.standingOf(s);
          const people = b.peopleOf(s);
          const friends = fam.activeIsChild || s.isKids ? [] : people.filter((p) => p.isFriend && !p.isYou);
          const dim = st.state === "started" || st.state === "cancelled";
          const lockReason = st.state === "locked" && st.attendees.length ? st.lockReason : "";
          // Coach and availability on their own lines - sharing one line cuts both off on a phone.
          // Started / full / cancelled say so on the right already, so no second copy here.
          const availability =
            st.state === "cancelled" || st.full || st.state === "started" ? ""
              : st.state === "locked" && !st.attendees.length ? s.joinLabel ?? "Not open to you"
              : s.capacity ? `${Math.max(0, s.capacity - s.booked)} spots left` : "No spot limit";
          const statusBtn = (
            <>
              {st.state === "bookable" && (
                <button type="button" onClick={() => setSheet(s.key)} className="flex min-h-11 flex-none items-center whitespace-nowrap bg-transparent p-0">
                  <span className="flex h-9 items-center gap-[5px] rounded-xl border border-portal-sage px-3 text-[14px] font-semibold text-portal-sage">Book Class</span>
                </button>
              )}
              {st.state === "booked" && (
                <button type="button" onClick={() => setSheet(s.key)} className="flex min-h-11 flex-none items-center whitespace-nowrap bg-transparent p-0">
                  <span className="flex h-9 items-center gap-[5px] px-1 text-[14px] font-medium text-portal-sage"><Check size={14} />Booked</span>
                </button>
              )}
              {["full", "locked", "started"].includes(st.state) && <span className="flex-none whitespace-nowrap text-[13px] text-portal-dim">{st.lockLabel}</span>}
              {st.state === "cancelled" && <span className="flex-none whitespace-nowrap text-[13px] text-portal-red">Cancelled</span>}
            </>
          );
          if (s.special)
            return (
              <div key={s.key} className="my-3 flex flex-col gap-3 rounded-xl border border-portal-sage bg-[rgba(141,176,151,.08)] p-4">
                <button type="button" onClick={() => rowOpen(s, st)} className="flex w-full flex-col gap-2.5 bg-transparent p-0 text-left">
                  <div className="flex items-center gap-2">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-none" aria-hidden><path d={STAR} /></svg>
                    <span className={cn("text-[13px] font-bold uppercase tracking-[.06em]", SPECIAL_CLASS_TEXT_CLS)}>{s.special.label}</span>
                    <span className="ml-auto whitespace-nowrap text-[14px] font-bold text-white">{s.start}–{s.end} WIB</span>
                  </div>
                  <div className="flex items-start gap-3">
                    {s.special.posterUrl && (
                      <div className={cn("relative w-[96px] flex-none overflow-hidden rounded-lg border border-[rgba(141,176,151,.4)] bg-portal-raised", FRAME_CLS.poster)}><ClassPhotoImg src={s.special.posterUrl} /></div>
                    )}
                    <div className="flex min-w-0 flex-col gap-2.5">
                      <span className="text-[24px] font-semibold leading-[1.15] text-white [text-wrap:balance]">{s.name}</span>
                      <div className="flex flex-col gap-0.5">
                        <span className="text-[14px] text-white">{s.coach}</span>
                        <span className="text-[14px] text-portal-sub">{s.isOpen ? "All ages · no membership needed · No capacity limit" : `${s.level ? classLevelLabel(s.level) : "All levels"} · ${st.full ? "Full" : s.capacity ? `${Math.max(0, s.capacity - s.booked)} spots left` : "No spot limit"}`}</span>
                      </div>
                    </div>
                  </div>
                  <span
                    className="self-start whitespace-nowrap rounded-md border px-2 py-0.5 text-[12px] font-medium"
                    style={s.isOpen ? { background: "rgba(141,176,151,.10)", borderColor: "rgba(141,176,151,.35)", color: "#8db097" } : { background: "#1f1f1f", borderColor: "#333333", color: "#d9d9d9" }}
                  >
                    {s.isOpen ? "Open to everyone" : "Same rules as regular classes"}
                  </span>
                  {friends.length > 0 && <div className="flex items-center gap-2"><Faces people={friends} /><span className="text-[14px] text-portal-sage">{friendsGoingLine(friends)}</span></div>}
                </button>
                {st.state === "bookable" && <PButton tier="primary" onClick={() => setSheet(s.key)} className={cn(PRIMARY_BTN, "min-h-12 w-full text-[16px]")}>Book Class</PButton>}
                {st.state === "booked" && (
                  <button type="button" onClick={() => setSheet(s.key)} className="flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl border border-[rgba(141,176,151,.3)] bg-[rgba(141,176,151,.12)] text-[16px] font-bold text-portal-sage">Booked<Check /></button>
                )}
                {["full", "locked", "started", "cancelled"].includes(st.state) && (
                  <span className="flex min-h-12 items-center justify-center rounded-xl border border-portal-edge text-[15px] font-semibold text-portal-sub">{st.lockLabel}</span>
                )}
                {lockReason && <span className="text-[13px] leading-[1.5] text-portal-amber">{lockReason}</span>}
                {st.famNote && <span className="text-[13px] leading-[1.5] text-portal-sage">{st.famNote}</span>}
              </div>
            );
          return (
            <div key={s.key} className="flex items-center gap-3 border-b border-portal-line py-[18px]">
              <button type="button" onClick={() => rowOpen(s, st)} className="flex min-w-0 flex-1 items-start gap-3 bg-transparent p-0 text-left">
                <div className="flex w-[76px] flex-none flex-col gap-0.5 border-r border-portal-line pt-px">
                  <span className="whitespace-nowrap text-[20px] font-semibold leading-[1.1] tabular-nums" style={{ color: dim ? "#8a8a8a" : "#ffffff" }}>{s.start}</span>
                  <span className="whitespace-nowrap text-[13px] text-portal-dim">{s.end} WIB</span>
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="line-clamp-2 text-[17px] font-semibold leading-[1.25]" style={{ color: dim ? "#8a8a8a" : "#ffffff" }}>{s.name}</span>
                    {s.trainingFormat && !s.isKids && s.photo !== "openmat" && (
                      <Tag className="flex-none">{s.trainingFormat.toLowerCase().includes("no") ? "No-Gi" : "Gi"}</Tag>
                    )}
                  </div>
                  <span className="truncate text-[14px]" style={{ color: dim ? "#8a8a8a" : "#a6a6a6" }}>{s.coach}</span>
                  {availability && <span className="text-[13px]" style={{ color: dim ? "#8a8a8a" : "#a6a6a6" }}>{availability}</span>}
                  {lockReason && <span className="text-[13px] leading-[1.5] text-portal-amber">{lockReason}</span>}
                  {st.famNote && <span className="text-[13px] leading-[1.5] text-portal-sage">{st.famNote}</span>}
                  {/* A changed session is for the member to notice. */}
                  {s.changed && <Chip tone="info" className="flex-none self-start">{s.changed}</Chip>}
                  {friends.length > 0 && <div className="flex items-center gap-2"><Faces people={friends} /><span className="truncate text-[13px] text-portal-sage">{friendsGoingLine(friends)}</span></div>}
                </div>
              </button>
              {statusBtn}
            </div>
          );
        })}
        {rows.length === 0 && (
          <div className="flex flex-col items-center gap-2 px-2 py-8 text-center">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#a6a6a6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>
            <p className="m-0 text-[16px] font-semibold text-white">No Classes Scheduled</p>
            <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">{b.sessions.length === 0 ? "Nothing is on the mat this day. Pick another day." : "No classes match this filter. Choose “All” to see everything."}</p>
          </div>
        )}
      </div>
      {heldSession && <ClassSheet key={`${heldSession.key}-${sheetSeq.current}`} b={b} s={heldSession} open={!!sheetSession} onClose={closeSheet} />}
    </div>
  );
}

export default function BookClass() {
  const desktop = useIsPortalDesktop();
  const b = useBook();
  if (loadFailed(b.queries))
    return <PortalLoadFailed title="Couldn't load the class schedule" safety={LOAD_SAFETY.bookings} page="Book a Class" queries={b.queries} />;
  if (b.isPending) return <PortalPageLoading />;
  return desktop ? <BookDesktop b={b} /> : <BookMobile b={b} />;
}

