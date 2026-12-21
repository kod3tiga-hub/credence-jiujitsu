import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { FAILURE_NEXT_FORM_KEPT, refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import { ClassAccessPicker } from "@/components/admin/memberships/ClassAccessPicker";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { STATUS_TONE_TEXT } from "@/lib/statusTone";
import { cn } from "@/lib/utils";
import {
  VISIT_CREDITS_MAX,
  VISIT_CREDITS_MIN,
  VISIT_DAYS_MAX,
  emptyVisitPackageForm,
  validateVisitPackage,
  visitPackageFormFromPlan,
  visitPackageRow,
  type VisitPackageErrors,
  type VisitPackageForm,
  type VisitPackagePlan,
} from "@/lib/visitPackageForm";

/** A Visit Pass row as the Packages page loads it. */
export interface VisitPackage extends VisitPackagePlan {
  id: string;
  slug: string | null;
  access_track: string | null;
}

interface ClassChoice {
  id: string;
  name: string;
}

const slugOf = (name: string): string =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "visit-package";

const uniqueSlug = (name: string, takenSlugs: ReadonlyArray<string | null>): string => {
  const base = slugOf(name);
  const taken = new Set(takenSlugs.filter(Boolean));
  if (!taken.has(base)) return base;
  let suffix = 2;
  while (taken.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
};

/**
 * Create or edit one Visit package. One form for every pass - Daily Pass, Free Trial,
 * Open Mat Pass… - because they share one structure: credits, validity, classes, audience, sale channel.
 * Staff count in credits. The save writes `membership_plans` directly, like the monthly plan form;
 * the CHECKs repeat each limit.
 */
export function VisitPackageDialog({
  open,
  onOpenChange,
  plan,
  classes,
  takenSlugs,
  featuresFor,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The pass being edited; null = a new one. */
  plan: VisitPackage | null;
  classes: ReadonlyArray<ClassChoice>;
  /** Every plan's slug, so a new package never repeats one. */
  takenSlugs: ReadonlyArray<string | null>;
  /** The feature bullets a new pass starts with - the ones its audience's other passes show on Pricing. */
  featuresFor: (audience: "adult" | "kids") => string[];
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<VisitPackageForm>(emptyVisitPackageForm);
  const [errors, setErrors] = useState<VisitPackageErrors>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(plan ? visitPackageFormFromPlan(plan) : emptyVisitPackageForm());
    setErrors({});
  }, [open, plan]);

  const set = <K extends keyof VisitPackageForm>(key: K, value: VisitPackageForm[K]) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => ({ ...previous, [key]: undefined }));
  };

  const toggleClass = (classId: string) =>
    set("classIds", form.classIds.includes(classId) ? form.classIds.filter((id) => id !== classId) : [...form.classIds, classId]);

  const save = async () => {
    const checked = validateVisitPackage(form);
    if (checked.ok === false) {
      setErrors(checked.errors);
      return;
    }
    const title = plan ? "Couldn't save the visit package" : "Couldn't create the visit package";
    if (refusedOffline(title)) return;

    const row = visitPackageRow(checked.values, plan?.access_track);
    setSaving(true);
    try {
      const result = plan
        ? await supabase.from("membership_plans").update(row).eq("id", plan.id)
        : await supabase.from("membership_plans").insert({
            ...row,
            slug: uniqueSlug(row.name, takenSlugs),
            features: featuresFor(checked.values.audience),
          });
      if (result.error) {
        showFailureToast({ title, error: result.error, unchanged: "Nothing was saved.", next: FAILURE_NEXT_FORM_KEPT });
        return;
      }
      // The Packages page and the public pricing page (persisted for 24 h) both read the plans.
      await queryClient.invalidateQueries({ queryKey: ["admin", "membership-plans-manager"] });
      void queryClient.invalidateQueries({ queryKey: ["membership-plans"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "membership-plans-grant"] });
      onOpenChange(false);
      toast({ title: "Saved", description: `${row.name} saved.` });
    } finally {
      setSaving(false);
    }
  };

  const fieldError = (field: keyof VisitPackageForm) =>
    errors[field] ? <p className={cn("text-[11px] font-medium", STATUS_TONE_TEXT.error)}>{errors[field]}</p> : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] w-full max-w-xl flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:rounded-3xl">
        <DialogHeader className="shrink-0 px-6 pb-4 pt-6">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">{plan ? "EDIT" : "NEW"}</span>{" "}
            <span className="text-foreground">VISIT PACKAGE</span>
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          <div className="space-y-1.5">
            <Label htmlFor="visit-name" className={FORM_LABEL_CLS}>Package name</Label>
            <Input
              id="visit-name"
              data-help="plans-visit-form-name"
              value={form.name}
              onChange={(event) => set("name", event.target.value)}
              placeholder="Open Mat Pass"
              className={FORM_INPUT_CLS}
            />
            {fieldError("name")}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="visit-credits" className={FORM_LABEL_CLS}>Credits</Label>
              <Input
                id="visit-credits"
                data-help="plans-visit-form-credits"
                type="number"
                min={VISIT_CREDITS_MIN}
                max={VISIT_CREDITS_MAX}
                value={form.credits}
                onChange={(event) => set("credits", event.target.value)}
                className={FORM_INPUT_CLS}
              />
              <p className="text-[11px] text-muted-foreground">1 credit = 1 class, {VISIT_CREDITS_MIN}–{VISIT_CREDITS_MAX}.</p>
              {fieldError("credits")}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="visit-price" className={FORM_LABEL_CLS}>Price (IDR)</Label>
              <Input
                id="visit-price"
                data-help="plans-visit-form-price"
                type="number"
                min="0"
                value={form.price}
                onChange={(event) => set("price", event.target.value)}
                className={FORM_INPUT_CLS}
              />
              <p className="text-[11px] text-muted-foreground">Rp0 makes it a free trial.</p>
              {fieldError("price")}
            </div>
          </div>

          <div data-help="plans-visit-form-validity" className="space-y-1.5">
            <Label className={FORM_LABEL_CLS}>Valid for</Label>
            <div className="grid gap-4 sm:grid-cols-2">
              <Select value={form.validity} onValueChange={(value) => set("validity", value as VisitPackageForm["validity"])}>
                <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="days">A number of days</SelectItem>
                  <SelectItem value="unlimited">Unlimited</SelectItem>
                </SelectContent>
              </Select>
              {form.validity === "days" && (
                <Input
                  aria-label="Days the pass stays valid"
                  type="number"
                  min="1"
                  max={VISIT_DAYS_MAX}
                  value={form.days}
                  onChange={(event) => set("days", event.target.value)}
                  className={FORM_INPUT_CLS}
                />
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              {form.validity === "days"
                ? "Counted from the day the pass is granted or its payment is approved. Credits left after that day expire."
                : "No end date: the pass stays valid until all its credits are used."}
            </p>
            {fieldError("days")}
          </div>

          <div className="space-y-1.5">
            <Label className={FORM_LABEL_CLS}>Classes it opens</Label>
            <div data-help="plans-visit-form-classes">
              {classes.length === 0 ? (
                <div className="rounded-lg border border-border py-6 text-center text-sm text-muted-foreground">
                  No active classes are available.
                </div>
              ) : (
                <ClassAccessPicker classes={classes} selected={form.classIds} onToggle={toggleClass} />
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              {form.classIds.length === 0
                ? "None ticked: it opens every class of its audience."
                : `${form.classIds.length} of ${classes.length} classes ticked.`}
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>Audience</Label>
              <Select value={form.audience} onValueChange={(value) => set("audience", value as VisitPackageForm["audience"])}>
                <SelectTrigger data-help="plans-visit-form-audience" className={FORM_SELECT_TRIGGER_CLS}><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="adult">Adults</SelectItem>
                  <SelectItem value="kids">Kids</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>Sold</Label>
              <Select value={form.saleChannel} onValueChange={(value) => set("saleChannel", value as VisitPackageForm["saleChannel"])}>
                <SelectTrigger data-help="plans-visit-form-channel" className={FORM_SELECT_TRIGGER_CLS}><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="public">Show on Pricing</SelectItem>
                  <SelectItem value="admin_only">Admin only</SelectItem>
                </SelectContent>
              </Select>
              {fieldError("saleChannel")}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="visit-description" className={FORM_LABEL_CLS}>Description (optional)</Label>
            <Textarea
              id="visit-description"
              rows={2}
              value={form.description}
              onChange={(event) => set("description", event.target.value)}
              className={cn(FORM_INPUT_CLS, "resize-none")}
            />
            {fieldError("description")}
          </div>

          <div data-help="plans-visit-form-active" className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3">
            <div>
              <p className="text-sm font-semibold">Active</p>
              <p className="text-xs text-muted-foreground">An inactive pass can't be sold, granted or recorded.</p>
            </div>
            <Switch checked={form.isActive} onCheckedChange={(checked) => set("isActive", checked)} />
          </div>
        </div>

        <DialogFooter className="shrink-0 flex-row items-center justify-end gap-2 border-t border-border/60 px-6 py-4">
          <button type="button" onClick={() => onOpenChange(false)} className="rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-accent/50">Cancel</button>
          <button
            type="button"
            onClick={save}
            disabled={saving}
            data-help="plans-visit-form-save"
            className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90 disabled:pointer-events-none disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? "Saving..." : "Save package"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
