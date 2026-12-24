import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { showFailureToast } from "@/components/shared/failureToast";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import ThemedDatePicker from "@/components/ui/themed-date-picker";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { runningMemberships } from "@/lib/membershipStatus";
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from "@/lib/formStyles";
import { useClasses } from "@/hooks/useContent";
import { audienceForDob, isKidsPlanAudience } from "@/lib/packageAudience";
import { PackageFitNote } from "@/components/admin/memberships/PackageFitNote";
import { todayJakartaYmd } from "@/lib/format";
import { STATUS_TONE_NOTE_CLASS, STATUS_TONE_TEXT } from "@/lib/statusTone";
import { invalidateFamilyViews } from "@/services/members/familyViews";
import { isVisitPass } from "@/lib/membershipStatus";
import { creditsText, heldPackageDetail, visitPassResultLine, visitPassTermsText } from "@/lib/visitPass";

interface PlanOption {
  id: string;
  name: string;
  plan_type: string | null;
  target_audience: string | null;
  duration_months: number | null;
  price: number | null;
  booking_limit: number | null;
  duration_days: number | null;
  class_access: unknown;
}


const idr = (n: number | null) =>
  n == null ? "" : new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(n);
const isKidsPlan = (a: string | null) => isKidsPlanAudience(a);

export default function GrantMembershipDialog({
  open,
  onOpenChange,
  memberId,
  memberName,
  preferKids,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  memberId: string | null;
  memberName: string;
  preferKids?: boolean;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [planId, setPlanId] = useState("");
  const [startDate, setStartDate] = useState(() => todayJakartaYmd());
  const [audience, setAudience] = useState<"kids" | "adults">(preferKids ? "kids" : "adults");

  const { data: plans = [] } = useQuery({
    queryKey: ["admin", "membership-plans-grant"],
    queryFn: async (): Promise<PlanOption[]> => {
      const { data } = await supabase
        .from("membership_plans")
        .select("id, name, plan_type, target_audience, duration_months, duration_days, price, booking_limit, class_access")
        .eq("is_active", true)
        .order("duration_months", { ascending: true });
      return (data || []) as PlanOption[];
    },
  });

  // What the member holds today, so the admin sees it. A monthly package is replaced by a grant; a Visit Pass
  // is added beside it.
  const { data: held = [] } = useQuery({
    queryKey: ["admin", "member-current-membership", memberId],
    enabled: open && !!memberId,
    queryFn: async () => {
      const { data } = await supabase
        .from("user_memberships")
        .select("status, start_date, end_date, bookings_remaining, plan:membership_plans!user_memberships_plan_id_fkey(name, plan_type)")
        .eq("member_id", memberId!)
        .in("status", ["active", "pending"])
        .order("created_at", { ascending: false });
      type HeldRow = { status: string | null; start_date: string | null; end_date: string | null; bookings_remaining: number | null; plan: { name: string | null; plan_type: string | null } | null };
      const rows = (data ?? []) as HeldRow[];
      return runningMemberships(rows);
    },
  });
  const current = held[0] ?? null;

  // The member's age decides the program; the Kids/Adults switch is only offered when the
  // birth date is missing (admin_grant_member_membership refuses a package of the other age group).
  const { data: classes = [] } = useClasses({ enabled: open });
  const { data: dob } = useQuery({
    queryKey: ["admin", "member-dob", memberId],
    enabled: open && !!memberId,
    queryFn: async () => {
      const { data } = await supabase.from("members").select("date_of_birth").eq("id", memberId!).maybeSingle();
      return (data?.date_of_birth as string | null) ?? null;
    },
  });
  const { audience: ageAudience, age } = audienceForDob(dob);
  const ageKnown = ageAudience === "kids" || ageAudience === "adults";
  useEffect(() => {
    if (ageAudience === "kids" || ageAudience === "adults") { setAudience(ageAudience); setPlanId(""); }
  }, [ageAudience]);

  const filteredPlans = useMemo(
    () => plans.filter((p) => (audience === "kids" ? isKidsPlan(p.target_audience) : !isKidsPlan(p.target_audience))),
    [plans, audience],
  );

  const selectedPlan = useMemo(() => plans.find((p) => p.id === planId) || null, [plans, planId]);
  const isVisit = isVisitPass(selectedPlan);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!memberId || !planId) throw new Error("Pick a plan.");
      const { error } = await supabase.rpc("admin_grant_member_membership", {
        p_member_id: memberId,
        p_plan_id: planId,
        p_start_date: startDate || undefined,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      // A Visit Pass says what it gave: "2 credits · valid until Dec 2, 2026".
      const given = selectedPlan && startDate ? visitPassResultLine(selectedPlan, startDate) : null;
      toast({
        title: "Membership granted",
        description: given
          ? `${memberName} now has ${selectedPlan?.name}: ${given}.`
          : `${memberName} now has an active membership.`,
      });
      invalidateFamilyViews(qc);
      qc.invalidateQueries({ queryKey: ["admin", "member-current-membership", memberId] });
      setPlanId("");
      onOpenChange(false);
    },
    onError: (e: unknown) => {
      showFailureToast({ title: "Couldn't grant the membership", error: e });
    },
  });

  // Default-select first plan in the audience when the filter changes / opens.
  const setAudienceAndReset = (a: "kids" | "adults") => { setAudience(a); setPlanId(""); };
  const mismatch = !ageKnown && preferKids && audience === "adults";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-help="family-grant-dialog" className="max-w-md w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">{current && !isVisit ? "CHANGE" : "GRANT"}</span>{" "}
            <span className="text-foreground">MEMBERSHIP</span>
          </DialogTitle>
          <p className="text-xs text-muted-foreground">For <span data-help-private className="font-semibold text-foreground">{memberName}</span></p>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {/* what the member holds - granting a monthly package replaces it, a Visit Pass is added beside it */}
          {held.length > 0 && (
            <div data-help="family-grant-current" className={STATUS_TONE_NOTE_CLASS.warning}>
              {held.map((m, index) => (
                <p key={index}>
                  {index === 0 ? "Currently: " : "Also: "}
                  <span className="font-semibold">{m.plan?.name || "Membership"}</span> · {heldPackageDetail({ ...m, plan_type: m.plan?.plan_type })}
                </p>
              ))}
              <p>{isVisit ? "A Visit Pass is added next to these." : "Granting a monthly package replaces the current one."}</p>
            </div>
          )}

          {/* audience filter */}
          <div data-help="family-grant-program" className="space-y-1.5">
            <Label className={FORM_LABEL_CLS}>Program</Label>
            {ageKnown ? (
              <p className="rounded-xl border border-border bg-card px-3 py-2 text-sm font-semibold capitalize">{audience}</p>
            ) : (
            <div className="flex gap-2">
              {(["kids", "adults"] as const).map((a) => (
                <button key={a} type="button" onClick={() => setAudienceAndReset(a)}
                  className={cn("flex-1 rounded-xl border px-3 py-2 text-sm font-semibold capitalize transition-colors",
                    audience === a ? "bg-accent text-background border-accent" : "bg-card text-foreground border-border hover:border-accent/50")}>
                  {a}
                </button>
              ))}
            </div>
            )}
            {mismatch && (
              <p className={cn("text-xs", STATUS_TONE_TEXT.warning)}>This member is in the kids program — only grant an adults plan if you're sure.</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label className={FORM_LABEL_CLS}>Plan</Label>
            <Select value={planId} onValueChange={setPlanId}>
              <SelectTrigger data-help="family-grant-plan" className={FORM_INPUT_CLS}><SelectValue placeholder={`Select a ${audience} plan`} /></SelectTrigger>
              <SelectContent>
                {filteredPlans.length === 0 && <div className="px-2 py-1.5 text-sm text-muted-foreground">No {audience} plans.</div>}
                {filteredPlans.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} · {isVisitPass(p) ? `${visitPassTermsText(p)} · ` : ""}{p.price === 0 ? "Free" : idr(p.price)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <PackageFitNote audience={ageAudience} age={age} plan={selectedPlan} classes={classes} startDate={startDate} />
          </div>

          <div data-help="family-grant-start" className="space-y-1.5">
            <Label className={FORM_LABEL_CLS}>Start date</Label>
            <ThemedDatePicker value={startDate} onChange={setStartDate} allowClear={false} className="h-10" />
            <p className="text-xs text-muted-foreground">
              {isVisit && !selectedPlan?.duration_days && !selectedPlan?.duration_months
                ? `This pass has no end date: it stays valid until all ${creditsText(selectedPlan?.booking_limit ?? 1)} are used.`
                : "End date is computed from the plan validity."}
            </p>
          </div>
        </div>

        <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
          <button type="button" onClick={() => onOpenChange(false)}
            className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors">Cancel</button>
          <button type="button" onClick={() => mutation.mutate()} disabled={!planId || mutation.isPending} data-help="family-grant-confirm"
            className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none">
            <Save className="w-4 h-4" /> {mutation.isPending ? "Granting…" : "Grant"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
