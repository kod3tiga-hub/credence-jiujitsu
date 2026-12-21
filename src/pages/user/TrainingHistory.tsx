import { useMemo, useState } from "react";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { useSearchParams } from "react-router-dom";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { useMemberTraining } from "@/hooks/useMemberPortal";
import { CLASS_KIND_LABEL, bookingStatusLabel, isAttendedStatus, type PortalBooking } from "@/services/portal/memberTraining";
import { mediumDate, monthLong } from "@/lib/portalFormat";
import { PageTitle, Chip, DESKTOP_SELECT, PortalSelect, SelectField, type PickerOption } from "@/components/portal/PortalUI";
import { bookingLabelTone } from "@/lib/bookingStatus";

/**
 * Training History: every past booking of the selected member, newest first, filtered by class
 * kind, month and status. A past booking nobody checked in or marked keeps its stored status,
 * Confirmed.
 */

const ALL_CLASSES = "All classes";
const ALL_MONTHS = "";
const STATUSES = ["Attended", "No Show", "Cancelled"];

const timeOf = (b: PortalBooking) => (b.start && b.end ? `${b.start}–${b.end}` : "");
const toneOf = bookingLabelTone;

export default function TrainingHistory() {
  const desktop = useIsPortalDesktop();
  const t = useMemberTraining();
  const [params] = useSearchParams();
  const [kind, setKind] = useState(ALL_CLASSES);
  const [month, setMonth] = useState(params.get("month") ?? ALL_MONTHS);
  const [status, setStatus] = useState("");

  const kinds = useMemo(() => {
    const present = new Set(t.history.map((b) => CLASS_KIND_LABEL[b.photo]));
    return ["Gi", "No-Gi", "Open Mat", "Kids"].filter((k) => present.has(k));
  }, [t.history]);
  const months = useMemo(() => Array.from(new Set(t.history.map((b) => b.date.slice(0, 7)))).sort().reverse(), [t.history]);

  const rows = t.history.filter(
    (b) =>
      (kind === ALL_CLASSES || CLASS_KIND_LABEL[b.photo] === kind) &&
      (!month || b.date.startsWith(month)) &&
      (!status || bookingStatusLabel(b.status) === status),
  );

  if (loadFailed(t.queries))
    return <PortalLoadFailed title="Couldn't load your training history" safety={LOAD_SAFETY.training} page="Training History" queries={t.queries} />;
  if (t.isPending) return <PortalPageLoading />;

  if (desktop) {
    const count = (label: string) => t.history.filter((b) => bookingStatusLabel(b.status) === label).length;
    const thStats = [
      { value: t.history.filter((b) => isAttendedStatus(b.status)).length, label: "Classes all time" },
      { value: count("Attended"), label: "Attended" },
      { value: count("No Show"), label: "No Show" },
      { value: count("Cancelled"), label: "Cancelled" },
    ];
    const cols = "170px minmax(160px,1fr) 120px 150px 110px";
    return (
      <div className="flex flex-col gap-6">
        <PageTitle desktop>Training history</PageTitle>
        <div className="grid grid-cols-4 rounded-xl border border-portal-line bg-portal-card">
          {thStats.map((x, i) => (
            <div key={x.label} className="flex flex-col gap-1 px-5 py-3.5" style={{ borderLeft: `1px solid ${i ? "#262626" : "transparent"}` }}>
              <span className="text-[24px] font-bold">{x.value}</span>
              <span className="text-[13px] text-portal-sub">{x.label}</span>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2.5">
          <PortalSelect ariaLabel="Class type" value={kind} onChange={setKind} className={DESKTOP_SELECT}
            options={[ALL_CLASSES, ...kinds].map((k) => ({ value: k, label: k }))} />
          <PortalSelect ariaLabel="Month" value={month} onChange={setMonth} className={DESKTOP_SELECT}
            options={[{ value: "", label: "All months" }, ...months.map((m) => ({ value: m, label: monthLong(m) }))]} />
          <PortalSelect ariaLabel="Status" value={status} onChange={setStatus} className={DESKTOP_SELECT}
            options={[{ value: "", label: "All statuses" }, ...STATUSES.map((s) => ({ value: s, label: s }))]} />
        </div>
        <div className="overflow-x-auto rounded-xl border border-portal-line bg-portal-card">
          <div className="grid min-w-[720px] gap-4 border-b border-portal-line px-5 py-3 text-[12px] font-bold uppercase tracking-[.06em] text-portal-dim" style={{ gridTemplateColumns: cols }}>
            <span>Date</span><span>Class</span><span>Time</span><span>Coach</span><span>Status</span>
          </div>
          {rows.map((b) => {
            const label = bookingStatusLabel(b.status);
            return (
              <div key={b.id} className="grid min-w-[720px] items-center gap-4 border-b border-portal-line px-5 py-3.5 text-[15px]" style={{ gridTemplateColumns: cols }}>
                <span className="text-portal-soft">{mediumDate(b.date)}</span>
                <span className="font-semibold">{b.name}</span>
                <span className="text-portal-soft">{timeOf(b)}</span>
                <span className="text-portal-soft">{b.coach}</span>
                <span><Chip tone={toneOf(label)}>{label}</Chip></span>
              </div>
            );
          })}
          {rows.length === 0 && <p className="m-0 px-5 py-6 text-[15px] text-portal-sub">No classes match these filters.</p>}
        </div>
      </div>
    );
  }

  const kindOptions: PickerOption[] = [ALL_CLASSES, ...kinds].map((k) => ({ value: k, label: k }));
  const monthOptions: PickerOption[] = [{ value: "", label: "All months" }, ...months.map((m) => ({ value: m, label: monthLong(m) }))];
  return (
    <div className="flex flex-col gap-5">
      <PageTitle desktop={false}>Training History</PageTitle>
      <div className="grid grid-cols-2 gap-2.5">
        <SelectField label="Class" options={kindOptions} value={kind} onChange={setKind} />
        <SelectField label="Month" options={monthOptions} value={month} onChange={setMonth} />
      </div>
      <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">{rows.length} {rows.length === 1 ? "class" : "classes"} shown, newest first.</p>
      <div className="flex flex-col gap-2.5">
        {rows.map((b) => {
          const label = bookingStatusLabel(b.status);
          return (
            <div key={b.id} className="flex items-start gap-3 border-b border-portal-line px-0.5 py-3">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-[14px] text-portal-sub">{mediumDate(b.date)}</span>
                <span className="line-clamp-2 text-[16px] font-bold text-white">{b.name}</span>
                <span className="truncate text-[14px] text-portal-sub">{[timeOf(b), b.coach].filter(Boolean).join(" · ")}</span>
              </div>
              <Chip tone={toneOf(label)} shape="md" className="flex-none">{label}</Chip>
            </div>
          );
        })}
      </div>
      {rows.length === 0 && <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">No training matches this filter.</p>}
    </div>
  );
}
