import { useMemo, useState } from "react";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { teachingOf, useClock, useCoachAttendance, useCoachDates, useCoachSelf, useCoachTimetable } from "@/hooks/useCoachPortal";
import { addDaysYmd, daysBetween, dayMonthYear, monthLong, shortDay } from "@/lib/portalFormat";
import { historyRows, historyStats, type HistoryRow } from "@/services/portal/coachTeaching";
import { FilterToggle, PresetChips, Chip, DateField, PageTitle, SelectField } from "@/components/portal/PortalUI";
import { toneOf } from "@/components/portal/CoachParts";

/**
 * The coach's teaching history: every assigned session that has ended - On Time, Late, or Missed
 * when there was no check-in - with the check-in time and minutes taught. Desktop shows the last 14
 * days as a table; the phone filters by class and period.
 */

type Range = "7" | "14" | "30" | "month" | "lastMonth" | "all" | "custom";

function rangeOf(r: Range, today: string, allFrom: string, custom: { from: string; to: string }): { from: string; to: string; name: string } {
  const ym = today.slice(0, 7);
  const prevYm = addDaysYmd(`${ym}-01`, -1).slice(0, 7);
  if (r === "month") return { from: `${ym}-01`, to: today, name: monthLong(ym).split(" ")[0] };
  if (r === "lastMonth") return { from: `${prevYm}-01`, to: addDaysYmd(`${ym}-01`, -1), name: monthLong(prevYm).split(" ")[0] };
  if (r === "all") return { from: allFrom, to: today, name: "total" };
  if (r === "custom") {
    const from = custom.from || allFrom;
    const to = custom.to && custom.to < today ? custom.to : today;
    const label = custom.from || custom.to ? `${custom.from ? dayMonthYear(custom.from) : "the start"} – ${custom.to ? dayMonthYear(custom.to) : "today"}` : "any date";
    return { from, to, name: label };
  }
  return { from: addDaysYmd(today, -(Number(r) - 1)), to: today, name: `the last ${r} days` };
}

function useHistory(range: Range, custom: { from: string; to: string }) {
  const { today } = useCoachDates();
  const now = useClock();
  const { data: coach } = useCoachSelf();
  const created = coach?.created_at ? coach.created_at.slice(0, 10) : addDaysYmd(today, -365);
  const allFrom = created < addDaysYmd(today, -730) ? addDaysYmd(today, -730) : created;
  const r = rangeOf(range, today, allFrom, custom);
  const days = Math.max(1, daysBetween(r.from, r.to) + 1);
  const { mine, isPending, queries: timetableQueries } = useCoachTimetable(r.from, days);
  const attendanceQ = useCoachAttendance(r.from);
  const { data: attendance = [], isPending: attPending } = attendanceQ;
  const rows = useMemo(() => {
    const assigned = Array.from(mine.values()).flat().map(teachingOf);
    return historyRows(assigned, attendance.filter((a) => a.session_date <= r.to), today, now);
  }, [mine, attendance, r.to, today, now]);
  // Without the attendance every class would read Missed.
  return { rows, isPending: isPending || attPending, queries: [timetableQueries, attendanceQ], range: r };
}

function HistoryLoadFailed({ queries }: { queries: ReturnType<typeof useHistory>["queries"] }) {
  return <PortalLoadFailed title="Couldn't load your teaching history" safety={LOAD_SAFETY.coach} page="Coach history" queries={queries} />;
}

const minutesLabel = (m: number) => (m >= 60 ? `${Math.round(m / 60)} h` : `${m} min`);

function Desktop() {
  const { rows, isPending, queries } = useHistory("14", { from: "", to: "" });
  if (loadFailed(queries)) return <HistoryLoadFailed queries={queries} />;
  if (isPending) return <PortalPageLoading />;
  const st = historyStats(rows);
  const stats: [string, string][] = [[String(st.taught), "Sessions taught"], [`${st.onTimePct}%`, "On time"], [minutesLabel(st.minutes), "Time on the mat"]];
  const cols = "grid-cols-[130px_minmax(140px,1fr)_120px_110px_130px_110px]";
  return (
    <div className="flex flex-col gap-6 animate-portal-in">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-1.5">
          <PageTitle desktop>Last 14 Days</PageTitle>
          <span className="text-[15px] text-portal-sub">Your check-ins and minutes taught</span>
        </div>
        <div className="grid grid-cols-[repeat(3,minmax(120px,auto))] rounded-xl border border-portal-line bg-portal-card">
          {stats.map(([v, l], i) => (
            <div key={l} className="flex flex-col gap-1 px-5 py-3" style={{ borderLeft: i ? "1px solid #262626" : undefined }}>
              <span className="text-[22px] font-semibold">{v}</span>
              <span className="whitespace-nowrap text-[13px] text-portal-sub">{l}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="overflow-x-auto rounded-xl border border-portal-line bg-portal-card">
        <div className={`grid ${cols} min-w-[800px] gap-4 border-b border-portal-line px-5 py-3 text-[12px] font-bold uppercase tracking-[.06em] text-portal-dim`}>
          <span>Date</span><span>Class</span><span>Time</span><span>Checked in</span><span>Minutes taught</span><span>Status</span>
        </div>
        {rows.map((r) => (
          <div key={r.key} className={`grid ${cols} min-w-[800px] items-center gap-4 border-b border-portal-line px-5 py-3.5 text-[15px] hover:bg-portal-card`}>
            <span className="text-portal-soft">{shortDay(r.date)}</span>
            <span className="font-semibold">{r.name}</span>
            <span className="text-portal-soft">{r.start}–{r.end}</span>
            <span className="text-portal-soft">{r.inTime ?? "—"}</span>
            <span className="text-portal-soft">{r.minutes != null ? `${r.minutes} min` : r.inTime ? "Not checked out" : "—"}</span>
            <span><Chip tone={toneOf(r.status)}>{r.status}</Chip></span>
          </div>
        ))}
        {rows.length === 0 && <p className="m-0 px-5 py-4 text-[15px] text-portal-sub">No sessions in the last 14 days.</p>}
      </div>
    </div>
  );
}

const RANGES: [Range, string][] = [["7", "Last 7 days"], ["14", "Last 14 days"], ["30", "Last 30 days"], ["month", "This month"], ["lastMonth", "Last month"], ["all", "All time"], ["custom", "Custom dates"]];

function Mobile() {
  const [range, setRange] = useState<Range>("14");
  const [cls, setCls] = useState("All");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const [count, setCount] = useState(10);
  const [filterOpen, setFilterOpen] = useState(false);
  const { rows, isPending, queries, range: r } = useHistory(range, custom);
  const presets = [{ value: "month", label: "This month" }, { value: "30", label: "Last 30 days" }, { value: "all", label: "All" }];
  const classes = Array.from(new Set(rows.map((x) => x.name))).sort();
  const shown: HistoryRow[] = rows.filter((x) => cls === "All" || x.name === cls);
  const st = historyStats(shown);
  return (
    <div className="flex flex-col gap-5 animate-portal-in">
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <PageTitle desktop={false}>History</PageTitle>
          <FilterToggle open={filterOpen} active={cls !== "All" || !presets.some((o) => o.value === range)} onClick={() => setFilterOpen((o) => !o)} />
        </div>
        {/* One tap for the common periods; class, other periods and dates behind the filter button. */}
        <div className="my-1"><PresetChips label="Period" options={presets} value={range} onChange={(v) => { setRange(v as Range); setCount(10); }} /></div>
        {filterOpen && (
          <div className="portal-reveal grid grid-cols-2 gap-2.5">
            <SelectField label="Class" options={[{ value: "All", label: "All classes" }, ...classes.map((c) => ({ value: c, label: c }))]} value={cls} onChange={(v) => { setCls(v); setCount(10); }} />
            <SelectField label="Period" options={RANGES.map(([value, label]) => ({ value, label }))} value={range} onChange={(v) => { setRange(v as Range); setCount(10); }} />
            {range === "custom" && (
              <div className="col-span-2 grid grid-cols-2 gap-2.5">
                <DateField label="From" value={custom.from} onChange={(v) => { setCustom((c) => ({ ...c, from: v })); setCount(10); }} maxDate={custom.to || undefined} placeholder="Any date" />
                <DateField label="To" value={custom.to} onChange={(v) => { setCustom((c) => ({ ...c, to: v })); setCount(10); }} minDate={custom.from || undefined} placeholder="Any date" />
              </div>
            )}
          </div>
        )}
        {shown.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-[14px] leading-[1.5] text-portal-sub">
              {shown.length} {shown.length === 1 ? "session" : "sessions"}{cls === "All" ? "" : ` of ${cls}`}{range === "all" ? " in total" : ` in ${r.name}`}
            </span>
            <div className="grid grid-cols-3 border-y border-portal-line">
              {([[String(st.taught), "Taught"], [String(st.missed), "Missed"], [`${st.onTimePct}%`, "On time"]] as const).map(([v, l], i) => (
                <div key={l} className="flex flex-col gap-1 px-3 py-3.5" style={{ borderLeft: i ? "1px solid #262626" : undefined }}>
                  <span className="text-[18px] font-medium leading-[1.1] text-white">{v}</span>
                  <span className="text-[13px] leading-[1.5] text-portal-sub">{l}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      {loadFailed(queries) ? <HistoryLoadFailed queries={queries} /> : isPending ? <PortalPageLoading /> : shown.length > 0 ? (
        <div className="flex flex-col border-t border-portal-line">
          {shown.slice(0, count).map((x) => (
            <div key={x.key} className="flex items-start gap-3 border-b border-portal-line py-3.5">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-[16px] font-semibold leading-[1.3] text-white">{x.name}</span>
                <span className="truncate text-[13px] text-portal-sub">{shortDay(x.date)} · {x.start}–{x.end}</span>
                <span className="truncate text-[13px] text-portal-sub">{x.inTime ? `Checked in ${x.inTime}` : "No check-in"}</span>
              </div>
              <div className="flex flex-shrink-0 flex-col items-end gap-1.5">
                <Chip tone={toneOf(x.status)}>{x.status}</Chip>
                <span className="whitespace-nowrap text-[13px] text-portal-sub">{x.minutes != null ? `${x.minutes} minutes taught` : x.inTime ? "Not checked out" : "Not taught"}</span>
              </div>
            </div>
          ))}
          {count < shown.length && (
            <button type="button" onClick={() => setCount(shown.length)} className="mt-2 min-h-12 w-full whitespace-nowrap rounded-xl border border-portal-edge bg-transparent text-[16px] font-semibold text-white">Show more</button>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-2.5 py-2">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#a6a6a6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /></svg>
          <p className="m-0 text-[16px] text-white">{rows.length === 0 && range === "all" ? "No check-ins recorded yet." : "No sessions match these filters."}</p>
        </div>
      )}
    </div>
  );
}

export default function CoachHistory() {
  const desktop = useIsPortalDesktop();
  return desktop ? <Desktop /> : <Mobile />;
}
