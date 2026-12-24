import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Search } from "lucide-react";
import { z } from "zod";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import ThemedDatePicker from "@/components/ui/themed-date-picker";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { useClasses } from "@/hooks/useContent";
import { formatIDR, todayJakartaYmd } from "@/lib/format";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { estimatedEndDate, invoiceErrorMessage, invoicePeriodLabel } from "@/lib/invoiceStatus";
import { nextMembershipStartDate } from "@/lib/membershipStatus";
import { audienceForDob, planFitsAudience } from "@/lib/packageAudience";
import { cn } from "@/lib/utils";
import { createInvoice } from "@/services/memberships/invoiceService";
import { fetchMemberMembershipUsers, fetchMembershipPlans } from "@/services/memberships/memberMembershipsService";
import { invalidateAwaitingPayment } from "@/services/memberships/awaitingPayment";
import { PackageFitNote } from "@/components/admin/memberships/PackageFitNote";
import { isAdminOnlyPlan } from "@/lib/membershipStatus";

/** Create Invoice: the member can then upload a payment proof against this invoice, and only against it. */

const SELF = "__self__";

const invoiceSchema = z.object({
  userId: z.string().min(1, "Choose a member."),
  planId: z.string().min(1, "Choose a package."),
  amount: z.number({ invalid_type_error: "Enter the amount." }).min(0, "Enter an amount of 0 or more."),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the start date."),
  notes: z.string().max(500, "Notes can be at most 500 characters."),
});

interface CreateInvoiceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Preselect a member (from Member Detail). */
  initialUserId?: string | null;
  onCreated?: (invoiceId: string) => void;
}

export default function CreateInvoiceDialog({ open, onOpenChange, initialUserId, onCreated }: CreateInvoiceDialogProps) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [userId, setUserId] = useState("");
  const [forMember, setForMember] = useState(SELF);
  const [planId, setPlanId] = useState("");
  const [amount, setAmount] = useState("");
  const [startDate, setStartDate] = useState(todayJakartaYmd());
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const membersQ = useQuery({ queryKey: ["admin", "invoice-members"], queryFn: fetchMemberMembershipUsers, enabled: open });
  const plansQ = useQuery({ queryKey: ["admin", "invoice-plans"], queryFn: fetchMembershipPlans, enabled: open });

  // Children the chosen account manages: an invoice can be for one of them.
  const childrenQ = useQuery({
    queryKey: ["admin", "invoice-children", userId],
    enabled: open && !!userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("guardian_relationships")
        .select("member:members(id, full_name, date_of_birth)")
        .eq("guardian_account_id", userId)
        .eq("verification_status", "verified");
      if (error) throw error;
      return ((data || []) as any[])
        .map((r) => r.member)
        .filter(Boolean) as Array<{ id: string; full_name: string; date_of_birth: string | null }>;
    },
  });

  const { data: classes = [] } = useClasses({ enabled: open });
  const members = useMemo(() => membersQ.data ?? [], [membersQ.data]);
  const member = members.find((m) => m.id === userId) ?? null;
  const children = childrenQ.data ?? [];

  // Only the packages for the age of the person the invoice is for (the account, or the
  // chosen child) - create_payment_invoice refuses any other (plan_audience_problem).
  const beneficiaryDob = forMember === SELF
    ? member?.date_of_birth ?? null
    : children.find((c) => c.id === forMember)?.date_of_birth ?? null;
  const { audience, age } = audienceForDob(beneficiaryDob);
  const plans = useMemo(
    () => (plansQ.data ?? []).filter((p) => p.is_active && !isAdminOnlyPlan(p) && planFitsAudience(p, audience)),
    [plansQ.data, audience],
  );
  const plan = plans.find((p) => p.id === planId) ?? null;

  // Switching to someone of another age group drops a package that no longer fits.
  useEffect(() => {
    if (planId && plansQ.data && !plans.some((p) => p.id === planId)) {
      setPlanId("");
      setAmount("");
    }
  }, [plans, planId, plansQ.data]);

  // Reset each time the dialog opens; preselect the member it was opened for.
  useEffect(() => {
    if (!open) return;
    setSearch("");
    setUserId(initialUserId ?? "");
    setForMember(SELF);
    setPlanId("");
    setAmount("");
    setStartDate(todayJakartaYmd());
    setNotes("");
    setError("");
  }, [open, initialUserId]);

  // The start date follows the member's current plan: the day after it ends, else today.
  useEffect(() => {
    if (!member) return;
    setStartDate(forMember === SELF ? nextMembershipStartDate(member.membership ?? null) : todayJakartaYmd());
  }, [member, forMember]);

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return members
      .filter((m) => (m.full_name || "").toLowerCase().includes(q) || (m.email || "").toLowerCase().includes(q))
      .slice(0, 8);
  }, [members, search]);

  const effectiveAmount = amount === "" ? plan?.price ?? 0 : Number(amount);

  const submit = async () => {
    const parsed = invoiceSchema.safeParse({ userId, planId, amount: effectiveAmount, startDate, notes });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || "Please check the form.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      const id = await createInvoice({
        userId,
        childMemberId: forMember === SELF ? null : forMember,
        planId,
        amount: effectiveAmount,
        startDate,
        notes,
      });
      toast({ title: "Invoice created", description: `${member?.full_name || "The member"} can now upload the payment proof.` });
      void queryClient.invalidateQueries({ queryKey: ["admin", "invoices"] });
      invalidateAwaitingPayment(queryClient);
      onOpenChange(false);
      onCreated?.(id);
    } catch (e) {
      setError(invoiceErrorMessage(e, "The invoice could not be created. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !saving && onOpenChange(o)}>
      <DialogContent className="flex max-h-[90vh] w-full max-w-2xl flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:rounded-3xl">
        <DialogHeader className="shrink-0 px-6 pb-4 pt-6">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">CREATE</span> <span className="text-foreground">INVOICE</span>
          </DialogTitle>
        </DialogHeader>

        <div data-help="invoices-form" className="flex-1 space-y-4 overflow-y-auto px-6 pb-5">
          <div data-help="invoices-form-member" className="space-y-1.5">
            <Label className={FORM_LABEL_CLS}>Member</Label>
            {member ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3 py-2">
                <div data-help-private className="min-w-0">
                  <p className="truncate text-sm font-semibold">{member.full_name || member.email}</p>
                  <p className="truncate text-xs text-muted-foreground">{member.email}</p>
                </div>
                <button
                  type="button"
                  onClick={() => { setUserId(""); setForMember(SELF); }}
                  className="shrink-0 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold hover:border-accent/50"
                >
                  Change
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search by name or email"
                    className={cn(FORM_INPUT_CLS, "pl-9")}
                  />
                </div>
                {matches.length > 0 && (
                  <div className="max-h-56 space-y-1 overflow-y-auto rounded-xl border border-border bg-card p-1">
                    {matches.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => { setUserId(m.id); setSearch(""); }}
                        className="flex w-full flex-col rounded-lg px-3 py-2 text-left hover:bg-accent/10"
                      >
                        <span data-help-private className="text-sm font-semibold">{m.full_name || m.email}</span>
                        <span data-help-private className="text-xs text-muted-foreground">{m.email}</span>
                      </button>
                    ))}
                  </div>
                )}
                {search.trim() && matches.length === 0 && !membersQ.isLoading && (
                  <p className="text-xs text-muted-foreground">No member matches “{search.trim()}”.</p>
                )}
              </div>
            )}
          </div>

          {member && children.length > 0 && (
            <div className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>Invoice for</Label>
              <Select value={forMember} onValueChange={setForMember}>
                <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={SELF}>{member.full_name || member.email} (the account)</SelectItem>
                  {children.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.full_name} (child)</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div data-help="invoices-form-package" className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>Package</Label>
              <Select value={planId} onValueChange={(v) => { setPlanId(v); setAmount(""); }}>
                <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}><SelectValue placeholder="Choose a package" /></SelectTrigger>
                <SelectContent>
                  {plans.length === 0 && <div className="px-2 py-1.5 text-sm text-muted-foreground">No package for this age group.</div>}
                  {plans.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.name} · {formatIDR(p.price)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>Amount</Label>
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                value={amount === "" ? String(plan?.price ?? "") : amount}
                onChange={(e) => setAmount(e.target.value)}
                className={FORM_INPUT_CLS}
              />
              {plan && <p className="text-[11px] text-muted-foreground">Package price: {formatIDR(plan.price)}</p>}
            </div>
            <div className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>Start Date</Label>
              <ThemedDatePicker value={startDate} onChange={setStartDate} />
            </div>
            <div className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>Period</Label>
              <div className="flex min-h-10 items-center rounded-xl border border-border bg-muted/30 px-3 text-sm text-foreground/80">
                {plan
                  ? `${invoicePeriodLabel(plan.plan_type, plan.duration_months, { durationDays: plan.duration_days, visits: plan.booking_limit })}${estimatedEndDate(startDate, plan.plan_type, plan.duration_months, plan.duration_days) ? ` · until ${estimatedEndDate(startDate, plan.plan_type, plan.duration_months, plan.duration_days)}` : ""}`
                  : "—"}
              </div>
            </div>
          </div>

          {member && <PackageFitNote audience={audience} age={age} plan={plan} classes={classes} />}

          <div className="space-y-1.5">
            <Label className={FORM_LABEL_CLS}>Notes (optional)</Label>
            <Textarea
              rows={3}
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Shown to the member on the invoice"
              className={cn(FORM_INPUT_CLS, "resize-none")}
            />
          </div>

          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter className="flex shrink-0 flex-row items-center justify-end gap-2 border-t border-border/60 px-6 py-4">
          <button
            type="button"
            disabled={saving}
            onClick={() => onOpenChange(false)}
            className="rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-accent/50 disabled:pointer-events-none disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            data-help="invoices-form-submit"
            disabled={saving}
            onClick={() => void submit()}
            className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90 disabled:pointer-events-none disabled:opacity-50"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Create Invoice
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
