import { useMemo, useState } from "react";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { useFamilyBooking } from "@/hooks/useFamilyBooking";
import { CLASS_KIND_LABEL, bookingStatusLabel, isAttendedStatus, type PortalBooking } from "@/services/portal/memberTraining";
import { addDaysYmd, jakartaTime, mediumDate, monthLong, relativeDay, shortDay } from "@/lib/portalFormat";
import { cn } from "@/lib/utils";
import {
  FilterToggle, PresetChips, RowChevron, PageTitle, Chip, DateField, DESKTOP_SELECT, PButton, PortalAvatar, PortalSelect, SelectField, PRIMARY_BTN, SECONDARY_BTN,
  type PickerOption,
} from "@/components/portal/PortalUI";
import { CancelBookingDialog, checkInWindow, checkInOpensLine } from "@/components/portal/BookingDialogs";
import { bookingLabelTone } from "@/lib/bookingStatus";
import { cancelledByLine } from "@/lib/cancelReasons";
import { useAuthContext } from "@/contexts/AuthContext";
import { PORTAL_PATHS, bookingDetailPath } from "@/components/portal/portalRoutes";
import type { FamilyMember } from "@/services/portal/bookingStanding";

/**
  * My Bookings. Upcoming bookings open their booking page, where
 * Check In and Cancel live; History lists every past booking with its outcome. A guardian sees the
 * whole family (with a member filter on desktop); a selected child sees only their own.
 */

type Period = "all" | "30" | "custom" | string;
const STATUSES = ["Attended", "Cancelled", "No Show"];

const timeRange = (b: PortalBooking) => (b.start && b.end ? `${b.start}–${b.end}` : "");
const toneOf = bookingLabelTone;

function periodOk(date: string, period: Period, from: string, to: string, today: string): boolean {
  if (period === "all") return true;
  if (period === "custom") return (!from || date >= from) && (!to || date <= to);
  if (period === "30") return date >= addDaysYmd(today, -30);
  return date.startsWith(period);
}

function useMyBookings() {
  const fam = useFamilyBooking();
  const { user } = useAuthContext();
  const [params] = useSearchParams();
  const [tab, setTab] = useState<"up" | "hist">(params.get("tab") === "history" ? "hist" : "up");
  const [who, setWho] = useState<string>("all");
  const [kind, setKind] = useState("All classes");
  const [status, setStatus] = useState("");
  const [period, setPeriod] = useState<Period>(params.get("month") ?? "all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [upFrom, setUpFrom] = useState("");
  const [upTo, setUpTo] = useState("");
  const today = fam.today;

  const memberOf = (b: PortalBooking) => fam.family.find((m) => m.id === b.memberId);
  /** "Cancelled by the academy · Coach unavailable" / "Cancelled at your request". */
  const cancelLine = (b: PortalBooking) => cancelledByLine(b.cancel ?? null, user?.id);
  const actingIds = new Set(fam.acting.map((m) => m.id));
  const scoped = fam.bookings.filter((b) => actingIds.has(b.memberId ?? "") && (who === "all" || b.memberId === who));
  const upcoming = scoped
    .filter((b) => b.status === "confirmed" && b.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
  const history = scoped
    .filter((b) => b.status !== "confirmed" || b.date < today)
    .sort((a, b) => b.date.localeCompare(a.date) || b.start.localeCompare(a.start));
  const kinds = ["Gi", "No-Gi", "Open Mat", "Kids"].filter((k) => history.some((b) => CLASS_KIND_LABEL[b.photo] === k));
  const months = Array.from(new Set(history.map((b) => b.date.slice(0, 7)))).sort().reverse();
  const histFiltered = history.filter(
    (b) =>
      (kind === "All classes" || (kind === "Special" ? !!b.special : CLASS_KIND_LABEL[b.photo] === kind)) &&
      (!status || bookingStatusLabel(b.status) === status) &&
      periodOk(b.date, period, from, to, today),
  );
  const countFor = (id: string) =>
    fam.bookings.filter((b) => (id === "all" ? actingIds.has(b.memberId ?? "") : b.memberId === id) && (tab === "hist" ? b.status !== "confirmed" || b.date < today : b.status === "confirmed" && b.date >= today)).length;

  return {
    fam, today, tab, setTab, who, setWho, kind, setKind, status, setStatus, period, setPeriod, from, setFrom, to, setTo,
    upFrom, setUpFrom, upTo, setUpTo, upcoming, history, histFiltered, kinds, months, memberOf, cancelLine, countFor,
    anyFilter: period !== "all" || !!status || kind !== "All classes",
    reset: () => { setPeriod("all"); setStatus(""); setKind("All classes"); setFrom(""); setTo(""); },
  };
}

type My = ReturnType<typeof useMyBookings>;

const periodOptions = (months: string[]): PickerOption[] => [
  { value: "all", label: "All time" },
  { value: "30", label: "Last 30 days" },
  ...months.map((m) => ({ value: m, label: monthLong(m) })),
  { value: "custom", label: "Custom dates" },
];

// Desktop

function MyBookingsDesktop({ m }: { m: My }) {
  const navigate = useNavigate();
  const [cancel, setCancel] = useState<{ booking: PortalBooking; forName: string | null } | null>(null);
  const kidOf = (b: PortalBooking) => { const mem = m.memberOf(b); return mem && !mem.isSelf ? mem : null; };
  const whoOpts: { id: string; label: string; member?: FamilyMember }[] = [
    { id: "all", label: "Everyone" },
    ...m.fam.family.map((f) => ({ id: f.id, label: f.first, member: f })),
  ];
  const cols = "150px minmax(160px,1fr) 120px 150px 110px";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <PageTitle desktop>My Bookings</PageTitle>
        <div className="flex flex-wrap items-center gap-2.5">
          {m.fam.guardian && (
            <div role="radiogroup" aria-label="Member" className="flex rounded-xl border border-portal-line bg-portal-card p-1">
              {whoOpts.map((w) => {
                const on = m.who === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => m.setWho(w.id)}
                    className="flex min-h-9 items-center gap-2 whitespace-nowrap rounded-[10px] pr-3.5 text-[14px] font-semibold"
                    style={{ paddingLeft: w.member ? 6 : 14, background: on ? "#8db097" : "transparent", color: on ? "#0a0a0a" : "#d9d9d9" }}
                  >
                    {w.member && <PortalAvatar photo={w.member.photo} name={w.member.name} size={22} fontSize={9} />}
                    {w.label}
                    <span className="text-[12px] opacity-75">{m.countFor(w.id)}</span>
                  </button>
                );
              })}
            </div>
          )}
          <div role="tablist" className="flex rounded-xl border border-portal-line bg-portal-card p-1">
            {([["up", "Upcoming"], ["hist", "History"]] as const).map(([k, label]) => {
              const on = m.tab === k;
              return (
                <button key={k} type="button" role="tab" aria-selected={on} onClick={() => m.setTab(k)} className="min-h-9 whitespace-nowrap rounded-[10px] px-[18px] text-[14px] font-semibold" style={{ background: on ? "#8db097" : "transparent", color: on ? "#0a0a0a" : "#d9d9d9" }}>
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {m.tab === "up" && (
        <>
          <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(320px,1fr))" }}>
            {m.upcoming.map((b) => {
              const kid = kidOf(b);
              return (
                <div key={b.id} className="flex flex-col gap-3.5 rounded-xl border border-portal-line bg-portal-card p-5 animate-portal-up-slow">
                  <div className="flex items-center justify-between gap-2.5">
                    <span className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-sage">{b.date === m.today ? `Today · ${shortDay(b.date)}` : shortDay(b.date)}</span>
                    {kid && m.fam.guardian && (
                      <span className="flex items-center gap-1.5 rounded-full border border-portal-edge bg-portal-chip py-0.5 pl-0.5 pr-2 text-[12px] font-medium text-white">
                        <PortalAvatar photo={kid.photo} name={kid.name} size={18} fontSize={8} />
                        For {kid.first}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-[28px] font-extrabold leading-none">{b.start}</span>
                    <span className="text-[18px] font-semibold">{b.name}</span>
                    <span className="text-[14px] text-portal-sub">{timeRange(b)} WIB{b.coach ? ` · ${b.coach}` : ""}</span>
                  </div>
                  <div className="flex gap-2">
                    <PButton tier="secondary" onClick={() => navigate(bookingDetailPath(b.id))} className={cn(SECONDARY_BTN, "min-h-11 flex-1 text-[15px]")}>View booking</PButton>
                    <button type="button" onClick={() => setCancel({ booking: b, forName: kid?.first ?? null })} className="min-h-11 whitespace-nowrap bg-transparent px-4 text-[15px] font-semibold text-portal-red">Cancel</button>
                  </div>
                </div>
              );
            })}
          </div>
          {m.upcoming.length === 0 && (
            <div className="flex items-center gap-3.5 rounded-xl border border-portal-line bg-portal-card p-7">
              <p className="m-0 flex-1 text-[17px]">{m.who === "all" ? "No upcoming bookings." : m.fam.family.find((f) => f.id === m.who)?.isSelf ? "You have no upcoming bookings." : `${m.fam.family.find((f) => f.id === m.who)?.first} has no upcoming bookings.`}</p>
              <PButton tier="primary" onClick={() => navigate(PORTAL_PATHS.book)} className={cn(PRIMARY_BTN, "min-h-11 px-5 text-[15px]")}>Book a class</PButton>
            </div>
          )}
        </>
      )}

      {m.tab === "hist" && (
        <div className="flex flex-col gap-3.5">
          <div className="flex flex-wrap items-end gap-2.5">
            <div className="flex flex-col gap-1.5"><span className="text-[13px] font-bold">Class</span>
              <PortalSelect ariaLabel="Class" value={m.kind} onChange={m.setKind} className={DESKTOP_SELECT}
                options={["All classes", ...m.kinds].map((k) => ({ value: k, label: k }))} />
            </div>
            <div className="flex flex-col gap-1.5"><span className="text-[13px] font-bold">Status</span>
              <PortalSelect ariaLabel="Status" value={m.status} onChange={m.setStatus} className={DESKTOP_SELECT}
                options={[{ value: "", label: "All statuses" }, ...STATUSES.map((s) => ({ value: s, label: s }))]} />
            </div>
            <div className="flex flex-col gap-1.5"><span className="text-[13px] font-bold">Period</span>
              <PortalSelect ariaLabel="Period" value={m.period} onChange={m.setPeriod} className={DESKTOP_SELECT} options={periodOptions(m.months)} />
            </div>
            {m.period === "custom" && (
              <>
                <DateField label="From" value={m.from} onChange={m.setFrom} maxDate={m.to || undefined} placeholder="Any date" field={DESKTOP_SELECT} labelClassName="text-[13px] font-bold" />
                <DateField label="To" value={m.to} onChange={m.setTo} minDate={m.from || undefined} placeholder="Any date" field={DESKTOP_SELECT} labelClassName="text-[13px] font-bold" />
              </>
            )}
            {m.anyFilter && <button type="button" onClick={m.reset} className="min-h-11 whitespace-nowrap bg-transparent px-3 text-[15px] font-bold text-portal-sage">Reset</button>}
          </div>
          <div className="overflow-x-auto rounded-xl border border-portal-line bg-portal-card">
            <div className="grid min-w-[720px] gap-4 border-b border-portal-line px-5 py-3 text-[12px] font-bold uppercase tracking-[.06em] text-portal-dim" style={{ gridTemplateColumns: cols }}>
              <span>Date</span><span>Class</span><span>Time</span><span>Coach</span><span>Status</span>
            </div>
            {m.histFiltered.map((b) => {
              const label = bookingStatusLabel(b.status);
              const mem = m.memberOf(b);
              return (
                <div key={b.id} className="grid min-w-[720px] items-center gap-4 border-b border-portal-line px-5 py-3.5 text-[15px] hover:bg-portal-card" style={{ gridTemplateColumns: cols }}>
                  <span className="text-portal-soft">{mediumDate(b.date)}</span>
                  <span className="min-w-0">
                    <span className="block font-semibold">{b.name}{m.fam.guardian && m.who === "all" && mem ? ` · ${mem.first}` : ""}</span>
                    {m.cancelLine(b) && <span className="block truncate text-[13px] text-portal-sub">{m.cancelLine(b)}</span>}
                  </span>
                  <span className="text-portal-soft">{timeRange(b)}</span>
                  <span className="text-portal-soft">{b.coach}</span>
                  <span><Chip tone={toneOf(label)}>{label}</Chip></span>
                </div>
              );
            })}
            {m.histFiltered.length === 0 && <p className="m-0 px-5 py-6 text-[15px] text-portal-sub">{m.anyFilter ? "No classes match these filters." : "No past bookings yet."}</p>}
          </div>
        </div>
      )}
      <CancelBookingDialog booking={cancel?.booking ?? null} open={!!cancel} onOpenChange={(o) => !o && setCancel(null)} desktop forName={cancel?.forName} />
    </div>
  );
}

// Phone

/** The note under an upcoming booking: when check-in opens, or that it is open now. */
function upcomingNote(b: PortalBooking, today: string): { text: string; live: boolean } {
  const w = checkInWindow(b, today);
  if (w === "open") return { text: "Check-in is open. Open the class to check in.", live: true };
  if (w === "done") return { text: `Checked in at ${b.checkedInAt ? jakartaTime(b.checkedInAt) : ""}.`, live: true };
  const rel = relativeDay(b.date, today);
  if (rel === "Today") return { text: `${checkInOpensLine(b, today)}.`, live: true };
  if (rel === "Tomorrow") return { text: `Check-in opens tomorrow at ${b.start}.`, live: false };
  return { text: `Check in at ${b.start} on ${mediumDate(b.date).replace(/ \d{4}$/, "")}.`, live: false };
}

function MyBookingsMobile({ m }: { m: My }) {
  const navigate = useNavigate();
  const [count, setCount] = useState(10);
  const up = m.upcoming.filter((b) => (!m.upFrom || b.date >= m.upFrom) && (!m.upTo || b.date <= m.upTo));
  const groups = useMemo(() => {
    const g = new Map<string, PortalBooking[]>();
    up.forEach((b) => g.set(b.date, [...(g.get(b.date) ?? []), b]));
    return Array.from(g, ([date, rows]) => ({ date, rows }));
  }, [up]);
  const attended = m.history.filter((b) => isAttendedStatus(b.status));
  const monthCount = attended.filter((b) => b.date.startsWith(m.today.slice(0, 7))).length;
  const pOpts = periodOptions(m.months);
  const kindOpts: PickerOption[] = ["All classes", ...m.kinds, "Special"].map((k) => ({ value: k, label: k }));
  const statusOpts: PickerOption[] = [{ value: "", label: "All statuses" }, ...STATUSES.map((s) => ({ value: s, label: s }))];
  const kidName = (b: PortalBooking) => { const mem = m.memberOf(b); return mem && !mem.isSelf && m.fam.guardian ? mem.first : null; };
  // Filters sit behind a button so the bookings come first; a dot shows when one is set.
  const [upFilter, setUpFilter] = useState(false);
  const [histFilter, setHistFilter] = useState(false);
  const thisMonth = m.today.slice(0, 7);
  const periodPresets: PickerOption[] = [{ value: "all", label: "All" }, { value: thisMonth, label: "This month" }, { value: "30", label: "Last 30 days" }];
  const setPeriod = (v: string) => { m.setPeriod(v); setCount(10); };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <PageTitle desktop={false}>My Bookings</PageTitle>
        {m.tab === "up" && m.upcoming.length > 0 && (
          <FilterToggle open={upFilter} active={!!(m.upFrom || m.upTo)} onClick={() => setUpFilter((o) => !o)} label="Filter by date" />
        )}
        {m.tab === "hist" && m.history.length > 0 && (
          <FilterToggle open={histFilter} active={m.kind !== "All classes" || !!m.status || !periodPresets.some((o) => o.value === m.period)} onClick={() => setHistFilter((o) => !o)} />
        )}
      </div>
      <div className="relative grid h-[53px] grid-cols-2 gap-1.5 rounded-xl border border-portal-edge bg-portal-card p-1.5">
        <span aria-hidden className="pointer-events-none absolute bottom-1.5 left-1.5 top-1.5 w-[calc(50%-9px)] rounded-md bg-portal-sage" style={{ transform: m.tab === "hist" ? "translateX(calc(100% + 6px))" : "translateX(0)", transition: "transform 250ms cubic-bezier(.34,1.3,.64,1)" }} />
        {([["up", `Upcoming (${m.upcoming.length})`], ["hist", `History (${m.history.length})`]] as const).map(([k, label]) => (
          <button key={k} type="button" data-tier-lock="1" aria-pressed={m.tab === k} onClick={() => m.setTab(k)} className="relative min-h-[37px] whitespace-nowrap rounded-md border-0 bg-transparent text-[16px] font-bold" style={{ color: m.tab === k ? "#0a0a0a" : "#ffffff", transition: "color 200ms cubic-bezier(.2,0,0,1)" }}>
            {label}
          </button>
        ))}
      </div>

      {m.tab === "up" && m.upcoming.length > 0 && (
        <div className="flex flex-col gap-5">
          <p className="-mt-1 m-0 px-0.5 text-[14px] leading-[1.5] text-portal-sub">Open a class and press <span className="font-semibold text-white">Check In</span> once it has started — it marks you present.</p>
          {upFilter && (
            <div className="portal-reveal -mt-2 grid grid-cols-2 items-end gap-2.5">
              <DateField label="From" value={m.upFrom} onChange={m.setUpFrom} maxDate={m.upTo || undefined} placeholder="Any date" />
              <DateField label="To" value={m.upTo} onChange={m.setUpTo} minDate={m.upFrom || undefined} placeholder="Any date" />
            </div>
          )}
          {groups.length === 0 && <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">No bookings between those dates.</p>}
          {groups.map((g) => (
            <div key={g.date}>
              <div className="mb-2.5 text-[13px] font-bold uppercase tracking-[.06em] text-portal-sage">{relativeDay(g.date, m.today) === "Today" || relativeDay(g.date, m.today) === "Tomorrow" ? relativeDay(g.date, m.today) : mediumDate(g.date).replace(/ \d{4}$/, "")}</div>
              <div className="flex flex-col gap-3">
                {g.rows.map((b) => {
                  const note = upcomingNote(b, m.today);
                  const kid = kidName(b);
                  return (
                    <button key={b.id} type="button" onClick={() => navigate(bookingDetailPath(b.id))} className="flex w-full items-start gap-3 border-0 border-b border-portal-line bg-transparent px-0.5 py-4 text-left">
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="whitespace-nowrap text-[15px] font-medium text-portal-sub">{timeRange(b)} WIB{kid ? ` · for ${kid}` : ""}</span>
                        <span className="line-clamp-2 text-[17px] font-semibold text-white">{b.name}</span>
                        {b.isManual && <span className="flex-none self-start whitespace-nowrap rounded-md border border-portal-edge bg-portal-chip px-2 py-0.5 text-[12px] font-medium text-portal-sub">Booked by studio</span>}
                        <div
                          className="mt-1.5 flex items-center gap-2.5 rounded-xl border px-3 py-2.5"
                          style={note.live ? { background: "rgba(141,176,151,.1)", borderColor: "rgba(141,176,151,.3)" } : { background: "#1f1f1f", borderColor: "#333333" }}
                        >
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={note.live ? "#8db097" : "#a6a6a6"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-none" aria-hidden><circle cx="12" cy="12" r="10" /><path d="M12 7v5l3 2" /></svg>
                          <span className="text-[14px] font-bold leading-[1.5]" style={{ color: note.live ? "#8db097" : "#a6a6a6" }}>{note.text}</span>
                        </div>
                      </div>
                      <RowChevron className="mt-1.5" />
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
      {m.tab === "up" && m.upcoming.length === 0 && (
        <div className="flex flex-col items-center gap-3 px-4 py-8">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#a6a6a6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>
          <p className="m-0 text-[16px] font-bold text-white">No Upcoming Classes</p>
          <PButton tier="primary" onClick={() => navigate(PORTAL_PATHS.book)} className={cn(PRIMARY_BTN, "min-h-[52px] w-full text-[17px]")}>Book a Class</PButton>
        </div>
      )}

      {m.tab === "hist" && m.history.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 border-y border-portal-line">
            {([[monthCount, "Classes this month"], [attended.length, "Classes all time"]] as const).map(([v, l], i) => (
              <div key={l} className="flex flex-col gap-1 px-3 py-3.5" style={{ borderLeft: i ? "1px solid #262626" : undefined }}>
                <span className="text-[18px] font-medium leading-[1.1] text-white">{v}</span>
                <span className="text-[13px] leading-[1.5] text-portal-sub">{l}</span>
              </div>
            ))}
          </div>
          <PresetChips label="Period" options={periodPresets} value={m.period} onChange={setPeriod} />
          {histFilter && (
            <div className="portal-reveal grid grid-cols-2 items-end gap-2.5">
              <SelectField label="Class" options={kindOpts} value={m.kind} onChange={(v) => { m.setKind(v); setCount(10); }} />
              <SelectField label="Status" options={statusOpts} value={m.status} onChange={(v) => { m.setStatus(v); setCount(10); }} />
              <div className="col-span-full"><SelectField label="Period" options={pOpts} value={m.period} onChange={setPeriod} /></div>
              {m.period === "custom" && (
                <div className="col-span-full grid grid-cols-2 gap-2.5">
                  <DateField label="From" value={m.from} onChange={m.setFrom} maxDate={m.to || undefined} placeholder="Any date" />
                  <DateField label="To" value={m.to} onChange={m.setTo} minDate={m.from || undefined} placeholder="Any date" />
                </div>
              )}
            </div>
          )}
          {m.histFiltered.length === 0 && <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">No classes match this filter.</p>}
          {m.histFiltered.slice(0, count).map((b) => {
            const label = bookingStatusLabel(b.status);
            const kid = kidName(b);
            return (
              <button key={b.id} type="button" onClick={() => navigate(bookingDetailPath(b.id))} className="flex min-h-14 w-full items-center gap-3 border-0 border-b border-portal-line bg-transparent px-0.5 py-3 text-left">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="line-clamp-2 text-[16px] font-semibold text-white">{b.name}{kid ? ` · ${kid}` : ""}</span>
                  <span className="truncate text-[14px] text-portal-sub">{mediumDate(b.date)}</span>
                  {m.cancelLine(b) && <span className="line-clamp-2 text-[14px] text-portal-sub">{m.cancelLine(b)}</span>}
                </div>
                <Chip tone={toneOf(label)} shape="md" className="flex-none">{label}</Chip>
              </button>
            );
          })}
          {count < m.histFiltered.length && (
            <button type="button" onClick={() => setCount(m.histFiltered.length)} className="min-h-12 w-full whitespace-nowrap rounded-xl border border-portal-edge bg-portal-card text-[16px] font-bold text-white">Show more</button>
          )}
        </div>
      )}
      {m.tab === "hist" && m.history.length === 0 && (
        <div className="flex flex-col items-center gap-3 px-4 py-8">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#a6a6a6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="10" /><path d="M12 7v5l3 2" /></svg>
          <p className="m-0 text-[16px] font-bold text-white">No Past Bookings</p>
          <p className="m-0 text-center text-[14px] leading-[1.5] text-portal-sub">Classes you attend will be listed here.</p>
        </div>
      )}

    </div>
  );
}

export default function MySchedule() {
  const desktop = useIsPortalDesktop();
  const m = useMyBookings();
  if (loadFailed(m.fam.queries))
    return <PortalLoadFailed title="Couldn't load your bookings" safety={LOAD_SAFETY.bookings} page="My Bookings" queries={[m.fam.queries]} />;
  if (m.fam.isPending) return <PortalPageLoading />;
  return desktop ? <MyBookingsDesktop m={m} /> : <MyBookingsMobile m={m} />;
}
