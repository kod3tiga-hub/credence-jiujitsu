import ReportDelta from "@/components/admin/reports/ReportDelta";
import { SEGMENTED_GROUP_CLS, SEGMENTED_ITEM_CLS } from "@/lib/formStyles";
import { formatIDR } from "@/lib/format";
import { cn } from "@/lib/utils";
import { UNKNOWN_KEY, type BreakdownRow, type BreakdownSummary } from "./memberBreakdown";

export type BreakdownScope = "new" | "all";

const SCOPES: { value: BreakdownScope; label: string }[] = [
  { value: "new", label: "New this period" },
  { value: "all", label: "All members" },
];

const pct = (n: number | null) => (n == null ? "—" : `${Math.round(n)}%`);
const int = (n: number) => n.toLocaleString("id-ID");

/**
 * A Members report panel that splits members by one registration answer (HOW MEMBERS FOUND US,
 * WHERE MEMBERS LIVE - memberBreakdown.ts): members, how many have paid, how many are active
 * today and what they have paid. A row opens the Members list filtered to that group.
 */
export default function MemberBreakdownPanel({
  title,
  subtitle,
  columnLabel,
  summary,
  scope,
  onScopeChange,
  onOpenRow,
  "data-help": dataHelp,
}: {
  title: string;
  subtitle: string;
  /** Header of the first column ("Channel", "Area"). */
  columnLabel: string;
  summary: BreakdownSummary;
  scope: BreakdownScope;
  onScopeChange: (scope: BreakdownScope) => void;
  onOpenRow: (key: string) => void;
  "data-help"?: string;
}) {
  const { rows, total } = summary;
  const widest = Math.max(1, ...rows.map((r) => r.members));
  const showDelta = scope === "new" && total.previous != null;

  const cells = (r: BreakdownRow, isTotal = false) => (
    <>
      <td className="p-3 text-right">
        <span className={cn("text-sm tabular-nums text-foreground", isTotal ? "font-black" : "font-bold")}>{int(r.members)}</span>
        {showDelta && <div className="mt-1 flex justify-end"><ReportDelta current={r.members} previous={r.previous} /></div>}
      </td>
      <td className="p-3 text-right text-sm tabular-nums text-muted-foreground">
        <span className="text-foreground">{int(r.paid)}</span> <span className="text-xs">· {pct(r.paidRate)}</span>
      </td>
      <td className="p-3 text-right text-sm tabular-nums text-muted-foreground">
        <span className="text-foreground">{int(r.activeNow)}</span> <span className="text-xs">· {pct(r.activeRate)}</span>
      </td>
      <td className={cn("p-3 text-right text-sm tabular-nums", isTotal ? "font-black text-foreground" : "text-muted-foreground")}>
        {formatIDR(r.revenue)}
      </td>
    </>
  );

  return (
    <div data-help={dataHelp} className="bg-card rounded-xl overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3 flex-wrap">
        <div>
          <h2 className="text-base font-black tracking-wide text-foreground">{title}</h2>
          <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>
        </div>
        <div className={SEGMENTED_GROUP_CLS} role="group" aria-label="Members counted">
          {SCOPES.map((s) => (
            <button
              key={s.value}
              type="button"
              onClick={() => onScopeChange(s.value)}
              className={cn(SEGMENTED_ITEM_CLS, scope === s.value ? "bg-accent text-background" : "text-muted-foreground hover:text-foreground")}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="mx-5 mb-5 h-[140px] rounded-xl bg-white/[0.02] flex items-center justify-center text-sm text-muted-foreground text-center px-4">
          {scope === "new" ? "No new members in the selected period." : "No members yet."}
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead className="bg-muted/50">
                <tr className="border-b border-accent/20">
                  <th className="text-left p-3 font-black text-xs">{columnLabel}</th>
                  <th className="text-right p-3 font-black text-xs">Members</th>
                  <th className="text-right p-3 font-black text-xs">Paid</th>
                  <th className="text-right p-3 font-black text-xs">Active now</th>
                  <th className="text-right p-3 font-black text-xs">Paid to date</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr
                    key={r.key}
                    onClick={() => onOpenRow(r.key)}
                    title="Open these members in the Members list"
                    className="border-b border-accent/10 hover:bg-muted/20 cursor-pointer"
                  >
                    <td className="p-3 min-w-[220px]">
                      <div className="flex items-center justify-between gap-3">
                        <span className={cn("text-sm", r.key === UNKNOWN_KEY ? "text-muted-foreground italic" : "text-foreground font-semibold")}>{r.label}</span>
                        <span className="text-xs tabular-nums text-muted-foreground/70">{pct(r.share)}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                        <div
                          className={cn("h-full rounded-full", r.key === UNKNOWN_KEY ? "bg-muted-foreground/40" : "bg-accent")}
                          style={{ width: `${(r.members / widest) * 100}%` }}
                        />
                      </div>
                    </td>
                    {cells(r)}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-muted/30">
                  <td className="p-3 text-xs font-black uppercase tracking-wide text-foreground">{total.label}</td>
                  {cells(total, true)}
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="px-5 py-3 text-[11px] text-muted-foreground/70">
            Paid = at least one accepted payment · Active now = a usable membership today · Paid to date = every accepted payment by these members.
            {scope === "new" ? " New this period counts by member-since date." : ""}
          </p>
        </>
      )}
    </div>
  );
}
