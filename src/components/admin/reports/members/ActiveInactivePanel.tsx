type StatusSlice = {
  name: string;
  value: number;
  rate: number;
  color: string;
};

type ActiveInactivePanelProps = {
  total: number;
  slices: StatusSlice[];
};

export default function ActiveInactivePanel({ total, slices }: ActiveInactivePanelProps) {
  const conicSlices = slices
    .filter((item) => item.value > 0)
    .reduce<{ color: string; end: number }[]>((acc, item) => {
      const previous = acc.length > 0 ? acc[acc.length - 1].end : 0;
      const end = previous + (item.value / Math.max(1, total)) * 100;
      acc.push({ color: item.color, end });
      return acc;
    }, []);

  const donutBackground = conicSlices.length
    ? `conic-gradient(${conicSlices.map((slice) => `${slice.color} 0 ${slice.end.toFixed(2)}%`).join(",")})`
    : "conic-gradient(hsl(var(--muted)) 0 100%)";

  return (
    <div data-help="reports-active-inactive" className="bg-card rounded-xl overflow-hidden">
      <div className="flex items-center justify-between gap-4 px-5 pt-5 pb-3 flex-wrap">
        <h2 className="text-base font-black tracking-wide text-foreground">ACTIVE / INACTIVE</h2>
        <span className="text-[10px] font-bold tracking-[0.18em] uppercase text-muted-foreground/45 whitespace-nowrap">
          Snapshot · {total.toLocaleString("id-ID")} Members
        </span>
      </div>

      {total === 0 ? (
        <div className="mx-5 mb-5 h-[180px] rounded-xl bg-white/[0.02] flex items-center justify-center text-sm text-muted-foreground">
          No membership status data for the selected period.
        </div>
      ) : (
        <div className="px-5 pb-5 flex items-center gap-6 flex-wrap">
          <div className="relative shrink-0" style={{ width: 168, height: 168 }}>
            <div
              className="w-full h-full rounded-full"
              style={{
                background: donutBackground,
                WebkitMaskImage: "radial-gradient(circle at center, transparent 0 54px, #000 55px)",
                maskImage: "radial-gradient(circle at center, transparent 0 54px, #000 55px)",
                WebkitMaskRepeat: "no-repeat",
                maskRepeat: "no-repeat",
                WebkitMaskSize: "100% 100%",
                maskSize: "100% 100%",
              }}
              role="img"
              aria-label="Active and inactive distribution"
            />
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <p className="text-3xl font-display font-black tabular-nums text-foreground leading-none">
                {total.toLocaleString("id-ID")}
              </p>
              <p className="text-[10px] tracking-[0.2em] uppercase text-muted-foreground/50 mt-1">Total</p>
            </div>
          </div>

          <div className="flex-1 min-w-[200px] divide-y divide-white/[0.06]">
            {slices.map((item) => (
              <div key={item.name} className="flex items-center gap-3 py-2.5">
                <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                <span className="flex-1 text-sm truncate">{item.name}</span>
                <span className="text-xs text-muted-foreground/60 tabular-nums w-9 text-right">{item.rate.toFixed(0)}%</span>
                <span className="text-sm font-black tabular-nums w-12 text-right">{item.value.toLocaleString("id-ID")}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
