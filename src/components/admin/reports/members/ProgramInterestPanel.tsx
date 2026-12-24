import { SEGMENTED_GROUP_CLS, SEGMENTED_ITEM_CLS } from "@/lib/formStyles";
import { cn } from "@/lib/utils";
import { UNKNOWN_KEY } from "./memberBreakdown";
import type { BreakdownScope } from "./MemberBreakdownPanel";
import type { ProgramRow } from "./programInterest";

const SCOPES: { value: BreakdownScope; label: string }[] = [
  { value: "new", label: "New this period" },
  { value: "all", label: "All members" },
];

const pct = (n: number | null) => (n == null ? "" : ` · ${Math.round(n)}%`);

/**
 * SIGNED UP FOR vs TRAINS IN - "Which class are you registering for?" against the classes
 * members actually book (programInterest.ts). A row opens the Members list on that answer.
 */
export default function ProgramInterestPanel({
  rows,
  scope,
  onScopeChange,
  onOpenRow,
}: {
  rows: ProgramRow[];
  scope: BreakdownScope;
  onScopeChange: (scope: BreakdownScope) => void;
  onOpenRow: (key: string) => void;
}) {
  return (
    <div data-help="reports-program-interest" className="bg-card rounded-xl overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3 flex-wrap">
        <div>
          <h2 className="text-base font-black tracking-wide text-foreground">SIGNED UP FOR vs TRAINS IN</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            The class members chose when they registered, against the classes they book. A big gap means the timetable or level does not fit what they came for.
          </p>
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
            <table className="w-full min-w-[760px]">
              <thead className="bg-muted/50">
                <tr className="border-b border-accent/20">
                  <th className="text-left p-3 font-black text-xs">Registered for</th>
                  <th className="text-right p-3 font-black text-xs">Members</th>
                  <th className="text-right p-3 font-black text-xs">Booked a class</th>
                  <th className="text-right p-3 font-black text-xs">Booked that class</th>
                  <th className="text-left p-3 font-black text-xs">Mostly trains in</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const lowTakeUp = r.bookedChosenRate != null && r.members >= 4 && r.bookedChosenRate < 50;
                  return (
                    <tr
                      key={r.key}
                      onClick={() => onOpenRow(r.key)}
                      title="Open these members in the Members list"
                      className="border-b border-accent/10 hover:bg-muted/20 cursor-pointer"
                    >
                      <td className={cn("p-3 text-sm", r.key === UNKNOWN_KEY ? "text-muted-foreground italic" : "text-foreground font-semibold")}>{r.label}</td>
                      <td className="p-3 text-right text-sm font-bold tabular-nums text-foreground">{r.members.toLocaleString("id-ID")}</td>
                      <td className="p-3 text-right text-sm tabular-nums text-muted-foreground">
                        <span className="text-foreground">{r.bookedAny.toLocaleString("id-ID")}</span>
                        <span className="text-xs">{pct(r.bookedAnyRate)}</span>
                      </td>
                      <td className={cn("p-3 text-right text-sm tabular-nums", lowTakeUp ? "text-amber-400" : "text-muted-foreground")}>
                        {r.bookedChosen == null ? "—" : (
                          <>
                            <span className={lowTakeUp ? undefined : "text-foreground"}>{r.bookedChosen.toLocaleString("id-ID")}</span>
                            <span className="text-xs">{pct(r.bookedChosenRate)}</span>
                          </>
                        )}
                      </td>
                      <td className="p-3 text-sm text-muted-foreground">
                        {!r.mostlyIn ? "—" : r.mostlyIn.classId === r.key
                          ? <span className="text-accent">The same class</span>
                          : <>{r.mostlyIn.label} <span className="text-xs">({r.mostlyIn.members})</span></>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="px-5 py-3 text-[11px] text-muted-foreground/70">
            Bookings of any status except cancelled, all time · Mostly trains in = the class most of the group books most · Drop-in and Private Class have no single class to compare.
          </p>
        </>
      )}
    </div>
  );
}
