import type { GiSizeSummary } from "@/lib/giSizing";

/**
 * GI SIZES - how many members wear each size of the gi size guide, from their height and weight
 * (giSizing.ts). For ordering stock: the active count is what sells this month, the full count
 * is the longer run.
 */
export default function GiSizesPanel({ summary, onOpenSizeGuide }: { summary: GiSizeSummary; onOpenSizeGuide: () => void }) {
  const widest = Math.max(1, ...summary.sizes.map((s) => s.members));
  const measured = summary.sizes.reduce((s, x) => s + x.members, 0);

  return (
    <div data-help="reports-gi-sizes" className="bg-card rounded-xl overflow-hidden">
      <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3 flex-wrap">
        <div>
          <h2 className="text-base font-black tracking-wide text-foreground">GI SIZES</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Each adult's size from their height and weight against the gi size guide — for ordering stock.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenSizeGuide}
          className="rounded-xl bg-card border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors"
        >
          Size guide
        </button>
      </div>

      {summary.sizes.length === 0 ? (
        <div className="mx-5 mb-5 h-[120px] rounded-xl bg-white/[0.02] flex items-center justify-center text-sm text-muted-foreground text-center px-4">
          The gi size guide is empty. Add the sizes in Merch → Products → Size Guide.
        </div>
      ) : measured === 0 ? (
        <div className="mx-5 mb-5 h-[120px] rounded-xl bg-white/[0.02] flex items-center justify-center text-sm text-muted-foreground text-center px-4">
          No adult has a height or weight on file yet.
        </div>
      ) : (
        <div className="px-5 pb-2 space-y-2.5">
          <div className="flex items-center justify-end gap-4 text-[10px] uppercase tracking-[0.18em] text-muted-foreground/60">
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-accent" />Active now</span>
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-accent/30" />All members</span>
          </div>
          {summary.sizes.map((s) => (
            <div key={s.size} className="flex items-center gap-3">
              <span className="w-10 shrink-0 text-sm font-black text-foreground">{s.size}</span>
              <div className="relative h-5 flex-1 rounded-md bg-white/[0.04] overflow-hidden">
                <div className="absolute inset-y-0 left-0 rounded-md bg-accent/30" style={{ width: `${(s.members / widest) * 100}%` }} />
                <div className="absolute inset-y-0 left-0 rounded-md bg-accent" style={{ width: `${(s.activeNow / widest) * 100}%` }} />
              </div>
              <span className="w-20 shrink-0 text-right text-sm tabular-nums">
                <span className="font-bold text-foreground">{s.activeNow}</span>
                <span className="text-muted-foreground"> / {s.members}</span>
              </span>
            </div>
          ))}
        </div>
      )}
      <p className="px-5 py-3 text-[11px] text-muted-foreground/70">
        The larger of the height size and the weight size is used.
        {summary.unmeasured > 0 ? ` ${summary.unmeasured} adult${summary.unmeasured === 1 ? " has" : "s have"} no height or weight on file.` : ""}
        {summary.kids > 0 ? ` ${summary.kids} kid${summary.kids === 1 ? " is" : "s are"} not counted — the guide has no kids' gi sizes.` : ""}
      </p>
    </div>
  );
}
