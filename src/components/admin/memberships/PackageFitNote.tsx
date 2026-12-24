import { audienceHint, classesInPlan, type AudienceClass, type AudienceFilter } from "@/lib/packageAudience";
import { FORM_LABEL_CLS } from "@/lib/formStyles";
import { isVisitPass } from "@/lib/membershipStatus";
import { visitPassResultLine, type VisitPassTerms } from "@/lib/visitPass";

/**
 * Under a package picker in the admin panel: which age group the list was narrowed to,
 * and - once a package is chosen - the classes it lets the member book (packageAudience.ts). A Visit Pass also
 * says what it gives and until when ("2 credits · valid until Dec 2, 2026"), counted from
 * `startDate`. Used by Create Invoice, Update Membership Status and Grant Membership.
 */
export function PackageFitNote({
  audience,
  age,
  plan,
  classes,
  startDate,
}: {
  audience: AudienceFilter;
  age: number | null;
  plan: ({ class_access?: unknown; target_audience?: string | null } & VisitPassTerms) | null;
  classes: ReadonlyArray<AudienceClass>;
  /** When the package starts (YYYY-MM-DD) - a Visit Pass's end date is counted from it. */
  startDate?: string;
}) {
  const included = plan ? classesInPlan(plan, classes) : [];
  const passLine = plan && startDate && isVisitPass(plan) ? visitPassResultLine(plan, startDate) : null;
  return (
    <div className="space-y-2">
      <p className="text-[11px] text-muted-foreground">{audienceHint(audience, age)}</p>
      {passLine && (
        <p className="rounded-xl border border-accent/30 bg-accent/5 px-3 py-2 text-xs">
          <span className="font-semibold text-foreground">Visit Pass</span>
          <span className="text-muted-foreground"> — {passLine}</span>
        </p>
      )}
      {plan && (
        <div className="space-y-1.5 rounded-xl border border-border bg-card p-3">
          <p className={FORM_LABEL_CLS}>Classes included</p>
          {included.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {included.map((c) => (
                <span key={c.id} className="rounded-full border border-accent/40 bg-accent/10 px-2.5 py-0.5 text-xs font-semibold text-foreground">
                  {c.name}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No active class is linked to this package yet.</p>
          )}
        </div>
      )}
    </div>
  );
}
