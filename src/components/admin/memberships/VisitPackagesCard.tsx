import { Edit, Trash2 } from "lucide-react";
import { StatusChip } from "@/components/shared/StatusChip";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { FORM_LABEL_CLS } from "@/lib/formStyles";
import { formatIDR } from "@/lib/format";
import { isAdminOnlyPlan } from "@/lib/membershipStatus";
import { cn } from "@/lib/utils";
import { classesText, creditsText, validityText } from "@/lib/visitPass";
import type { VisitPackage } from "@/components/admin/memberships/VisitPackageDialog";

/**
 * The Visit Packages card of the Packages page: one row per Visit Pass - Daily Pass,
 * Free Trial, Open Mat Pass… - with its credits, validity, classes, audience, price, whether Pricing shows
 * it, and the Active switch.
 */
export function VisitPackagesCard<P extends VisitPackage>({
  packages,
  classes,
  onNew,
  onEdit,
  onDelete,
  onToggleActive,
}: {
  packages: P[];
  classes: ReadonlyArray<{ id: string; name: string }>;
  onNew: () => void;
  onEdit: (plan: P) => void;
  onDelete: (plan: P) => void;
  onToggleActive: (plan: P) => void;
}) {
  return (
    <div data-help="plans-visit-packages" className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={FORM_LABEL_CLS}>Visit Packages</p>
          <p className="mt-1 max-w-2xl text-xs text-muted-foreground">
            Packages counted in credits (1 credit = 1 class) that end after a number of days. A Free Trial is a Rp0
            visit package that only staff give out — use <span className="font-semibold text-foreground">Grant</span> on
            the Members list or a child's Family tab.
          </p>
        </div>
        <button
          type="button"
          onClick={onNew}
          data-help="plans-visit-add"
          className="flex items-center gap-2 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-background transition-colors hover:bg-accent/90"
        >
          <span className="text-base leading-none">+</span>
          New visit package
        </button>
      </div>

      {packages.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border py-6 text-center text-sm text-muted-foreground">
          No visit packages yet. Click <span className="font-semibold text-foreground">+ New visit package</span> to make one.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl bg-muted/20">
          <table className="w-full min-w-[820px]">
            <thead className="bg-muted/50">
              <tr className="border-b border-accent/20">
                {["Package", "Credits", "Valid for", "Classes", "Audience", "Price", "Sold", "Active"].map((label) => (
                  <th
                    key={label}
                    className={cn("p-3 text-xs font-black text-muted-foreground", label === "Price" ? "text-right" : "text-left")}
                  >
                    {label}
                  </th>
                ))}
                <th className="p-3 text-right text-xs font-black text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody>
              {packages.map((plan) => (
                <tr
                  key={plan.id}
                  data-help="plans-visit-row"
                  className={cn("border-b border-accent/10 hover:bg-muted/20", !plan.is_active && "text-muted-foreground")}
                >
                  <td className="p-3 align-middle">
                    <p className="text-sm font-semibold text-foreground">{plan.name}</p>
                    {plan.description && (
                      <p className="mt-0.5 max-w-[260px] truncate text-xs text-muted-foreground">{plan.description}</p>
                    )}
                  </td>
                  <td className="p-3 align-middle text-sm tabular-nums">{creditsText(plan.booking_limit ?? 1)}</td>
                  <td className="p-3 align-middle text-sm">{validityText(plan)}</td>
                  <td className="p-3 align-middle text-sm">{classesText(plan.class_access, classes)}</td>
                  <td className="p-3 align-middle text-sm">{(plan.target_audience || "").toLowerCase() === "kids" ? "Kids" : "Adults"}</td>
                  <td className="p-3 text-right align-middle text-sm font-bold tabular-nums text-accent">
                    {plan.price === 0 ? "Free" : formatIDR(plan.price)}
                  </td>
                  <td className="p-3 align-middle">
                    <StatusChip tone={isAdminOnlyPlan(plan) ? "neutral" : "success"} className="px-1.5 text-[10px] uppercase">
                      {isAdminOnlyPlan(plan) ? "Admin only" : "Public"}
                    </StatusChip>
                  </td>
                  <td className="p-3 align-middle">
                    <Tooltip delayDuration={0}>
                      <TooltipTrigger asChild>
                        <span data-help="plans-visit-switch" className="inline-flex">
                          <Switch
                            checked={plan.is_active}
                            onCheckedChange={() => onToggleActive(plan)}
                            aria-label={`${plan.is_active ? "Deactivate" : "Activate"} ${plan.name}`}
                          />
                        </span>
                      </TooltipTrigger>
                      <TooltipContent side="bottom">
                        {plan.is_active ? "Active — can be sold or granted" : "Inactive"}
                      </TooltipContent>
                    </Tooltip>
                  </td>
                  <td className="p-3 text-right align-middle">
                    <div className="flex items-center justify-end gap-1">
                      <Tooltip delayDuration={0}>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            data-help="plans-visit-edit"
                            className="h-8 w-8 hover:bg-accent/10 hover:text-foreground"
                            onClick={() => onEdit(plan)}
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Edit visit package</TooltipContent>
                      </Tooltip>
                      <Tooltip delayDuration={0}>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 rounded-md border border-transparent text-destructive hover:bg-destructive/10 hover:text-destructive"
                            onClick={() => onDelete(plan)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Delete visit package</TooltipContent>
                      </Tooltip>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
