import { useMemo } from "react";
import { X } from "lucide-react";
import BeltAvatar from "@/components/shared/BeltAvatar";
import { StatBar } from "@/components/admin/StatBar";
import { RECORD_ROW_CLS, RecordLink, RecordRowLink, useRecordPathResolver } from "@/components/admin/RecordLink";
import { cn } from "@/lib/utils";
import { beltDisplayLabel } from "@/lib/beltUtils";
import { classLevelLabel } from "@/lib/classLevel";
import { pct, formatCoachTime, type CoachStat } from "./coachReportData";

// Attendance trend line (custom SVG)

function AttendanceTrend({ data }: { data: { label: string; value: number }[] }) {
  const W = 600, H = 150, PAD = 8;
  if (data.length === 0) {
    return <p className="text-xs text-muted-foreground py-8 text-center">No attendance to chart.</p>;
  }
  const max = Math.max(1, ...data.map((d) => d.value));
  const n = data.length;
  const xOf = (i: number) => (n === 1 ? W / 2 : PAD + (i / (n - 1)) * (W - 2 * PAD));
  const yOf = (v: number) => H - PAD - (v / max) * (H - 2 * PAD);
  const pts = data.map((d, i) => ({ x: xOf(i), y: yOf(d.value) }));
  const line = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const fill = `${line} L${pts[pts.length - 1].x.toFixed(1)},${H - PAD} L${pts[0].x.toFixed(1)},${H - PAD} Z`;
  // show ≤8 x labels
  const stride = Math.ceil(n / 8);

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full h-[150px]">
        <path d={fill} fill="hsl(var(--accent))" fillOpacity={0.1} />
        <path d={line} fill="none" stroke="hsl(var(--accent))" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        {pts.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={2.5} fill="hsl(var(--accent))" />
        ))}
      </svg>
      <div className="flex justify-between pt-1.5">
        {data.map((d, i) =>
          i % stride === 0 || i === n - 1 ? (
            <span key={i} className="text-[9px] text-muted-foreground tabular-nums">{d.label}</span>
          ) : null,
        )}
      </div>
    </div>
  );
}

interface Props {
  coach: CoachStat;
  onClose: () => void;
}

export default function CoachDetailPanel({ coach, onClose }: Props) {
  const pathOf = useRecordPathResolver();
  // Each class in the list opens that session in Bookings.
  const sessionOf = (c: CoachStat["classList"][number]) => ({ type: "session" as const, date: c.date, scheduleId: c.scheduleId });
  const trend = useMemo(() => {
    const byDate: Record<string, number> = {};
    for (const c of coach.classList) byDate[c.date] = (byDate[c.date] ?? 0) + c.attended;
    return Object.entries(byDate)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, value]) => ({ label: date.slice(5), value }));
  }, [coach]);

  return (
    <div data-help="report-coach-detail" className="bg-card rounded-xl overflow-hidden">
      <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-white/[0.06]">
        <div className="flex items-center gap-3 min-w-0">
          <BeltAvatar size="sm" imageUrl={coach.photo ?? undefined} beltRank={coach.beltRank} stripes={coach.beltDegree} name={coach.name} />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-black leading-tight">
                <RecordLink to={{ type: "coach", id: coach.missing ? null : coach.id }}>{coach.name}</RecordLink>
              </h2>
              <span className="inline-block rounded-full bg-accent/10 text-accent text-[10px] font-semibold px-2 py-0.5">{coach.specialization}</span>
            </div>
            <p data-help-private className="text-xs text-muted-foreground mt-0.5">
              {beltDisplayLabel(coach.beltRank, coach.beltDegree)} · {coach.phone}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors shrink-0"
          aria-label="Close coach detail"
          data-help="report-coach-detail-close"
        >
          <X className="w-4 h-4 text-foreground" />
        </button>
      </div>

      <div className="p-5 space-y-5">
        <StatBar
          className="border border-border/60"
          stats={[
            { label: "CLASSES HANDLED",    value: String(coach.totalClasses),       valueClass: "!text-xl !shrink !min-w-0 truncate" },
            { label: "AVG ATTENDANCE",     value: coach.avgAttendance.toFixed(1),    valueClass: "!text-xl !shrink !min-w-0 truncate" },
            { label: "AVG CAPACITY USAGE", value: pct(coach.avgCapacityUsage),       valueClass: "!text-xl !shrink !min-w-0 truncate" },
            { label: "MOST POPULAR CLASS", value: coach.mostPopular,                 valueClass: "!text-xl !shrink !min-w-0 truncate" },
          ]}
        />

        {/* Attendance trend */}
        <div className="bg-card rounded-xl border border-border/60 p-4">
          <h3 className="text-sm font-black tracking-wide text-accent mb-3">ATTENDANCE TREND</h3>
          <AttendanceTrend data={trend} />
        </div>

        {/* Class list */}
        <div className="rounded-xl border border-border/60 overflow-hidden">
          <div className="px-4 py-3 border-b border-border/60">
            <h3 className="text-sm font-black tracking-wide text-accent">CLASS LIST · {coach.classList.length}</h3>
          </div>
          <div
            className="max-h-[320px] overflow-auto
              [&::-webkit-scrollbar]:w-1.5
              [&::-webkit-scrollbar-track]:bg-transparent
              [&::-webkit-scrollbar-thumb]:bg-sage/40
              [&::-webkit-scrollbar-thumb]:rounded-full
              [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
            style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}
          >
            <table className="w-full min-w-[560px]">
              <thead className="bg-muted/50 sticky top-0 z-10">
                <tr className="border-b border-accent/20">
                  <th className="text-left p-3 font-black text-xs">Date</th>
                  <th className="text-left p-3 font-black text-xs">Class</th>
                  <th className="text-left p-3 font-black text-xs">Level</th>
                  <th className="text-right p-3 font-black text-xs">Attended / cap</th>
                </tr>
              </thead>
              <tbody>
                {coach.classList.map((c) => (
                  <tr key={c.key} className={cn("border-b border-accent/10 hover:bg-muted/20", pathOf(sessionOf(c)) && RECORD_ROW_CLS)}>
                    <td className="p-3 text-sm text-muted-foreground tabular-nums whitespace-nowrap">
                      <RecordRowLink to={sessionOf(c)}>{c.date.slice(5)} · {formatCoachTime(c.startTime)}</RecordRowLink>
                    </td>
                    <td className="p-3 text-sm font-semibold whitespace-nowrap">{c.className}</td>
                    <td className="p-3">
                      <span className="inline-block rounded-full bg-muted text-muted-foreground text-[10px] font-semibold px-2 py-0.5 whitespace-nowrap">
                        {c.skillLevel ? classLevelLabel(c.skillLevel) : "—"}
                      </span>
                    </td>
                    <td className="p-3 text-right text-sm tabular-nums">
                      <span className="text-accent font-bold">{c.attended}</span>
                      <span className="text-muted-foreground"> / {c.capacity || "—"}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <p className="text-xs text-muted-foreground/60">Tip: click another row in the table above to switch detail views.</p>
      </div>
    </div>
  );
}
