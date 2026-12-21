import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import ThemedDatePicker from "@/components/ui/themed-date-picker";
import { PackageFitNote } from "@/components/admin/memberships/PackageFitNote";
import { toast } from "@/hooks/use-toast";
import { useClasses } from "@/hooks/useContent";
import { PACKAGE_REQUESTS_KEY } from "@/hooks/usePackageRequests";
import { formatIDR, todayJakartaYmd } from "@/lib/format";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS, FORM_TEXTAREA_CLS } from "@/lib/formStyles";
import { audienceForDob, planFitsAudience } from "@/lib/packageAudience";
import { invalidateAwaitingPayment } from "@/services/memberships/awaitingPayment";
import { fetchMembershipPlans } from "@/services/memberships/memberMembershipsService";
import { approvePackageRequest, type PackageRequest } from "@/services/memberships/packageRequestService";
import { invalidatePaymentViews } from "@/services/memberships/paymentViews";
import { isAdminOnlyPlan } from "@/lib/membershipStatus";

/**
 * **Create Invoice** for a package request (`approve_package_request`): an ordinary Unpaid
 * invoice the member is told about, as for any invoice. Opened from Payments → Package
 * Requests and, after **Verify & create invoice**, from Member Detail →
 * Family. `beneficiaryDob` is the child's birth date for a child's request, else the account
 * holder's (`package_request_context`).
 */
export default function PackageRequestInvoiceDialog({ request, beneficiaryDob, onClose }: {
  request: PackageRequest | null;
  beneficiaryDob: string | null | undefined;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { data: classes = [] } = useClasses();
  const plansQ = useQuery({ queryKey: ["admin", "invoice-plans"], queryFn: fetchMembershipPlans, enabled: !!request });
  // Only the packages that fit who it is for (the child, else the account holder) - the
  // database refuses any other (plan_audience_problem), as in Create Invoice.
  const { audience, age } = audienceForDob(beneficiaryDob ?? null);
  const plans = useMemo(
    () => (plansQ.data ?? []).filter((p) => p.is_active && !isAdminOnlyPlan(p) && planFitsAudience(p, audience)),
    [plansQ.data, audience],
  );
  const [planId, setPlanId] = useState("");
  const [amount, setAmount] = useState("");
  const [startDate, setStartDate] = useState(todayJakartaYmd());
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!request) return;
    setPlanId(request.planId ?? "");
    setAmount("");
    setStartDate(todayJakartaYmd());
    setNotes("");
    setError("");
  }, [request]);

  const plan = plans.find((p) => p.id === planId) ?? null;
  const effectiveAmount = amount === "" ? plan?.price ?? 0 : Number(amount);

  const submit = async () => {
    if (!request) return;
    if (!planId) return setError("Choose the package to invoice.");
    if (!Number.isFinite(effectiveAmount) || effectiveAmount < 0) return setError("Enter an amount of 0 or more.");
    setSaving(true);
    const result = await approvePackageRequest(request.id, { planId, amount: effectiveAmount, startDate, notes });
    setSaving(false);
    if (result.success === false) return setError(result.error);
    toast({ title: "Invoice created", description: `${request.memberName} has been sent the invoice.` });
    void queryClient.invalidateQueries({ queryKey: PACKAGE_REQUESTS_KEY });
    invalidatePaymentViews(queryClient);
    invalidateAwaitingPayment(queryClient);
    onClose();
  };

  return (
    <Dialog open={!!request} onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className="max-w-lg rounded-3xl">
        <DialogHeader>
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">CREATE</span> <span className="text-foreground">INVOICE</span>
          </DialogTitle>
        </DialogHeader>
        {request && (
          <div className="space-y-4 py-2">
            <p className="text-sm text-muted-foreground">
              For <span className="font-semibold text-foreground">{request.memberName}</span>
              {request.childName ? <> · for {request.childName}</> : null}
            </p>
            <div className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>Package</Label>
              <Select value={planId || undefined} onValueChange={setPlanId}>
                <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}><SelectValue placeholder="Choose a package" /></SelectTrigger>
                <SelectContent>
                  {plans.map((p) => (<SelectItem key={p.id} value={p.id}>{p.name} · {formatIDR(p.price)}</SelectItem>))}
                </SelectContent>
              </Select>
              <PackageFitNote audience={audience} age={age} plan={plan} classes={classes} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Amount (Rp)</Label>
                <Input className={FORM_INPUT_CLS} inputMode="numeric" value={amount} placeholder={plan ? String(plan.price) : ""} onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))} />
              </div>
              <div className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Start date</Label>
                <ThemedDatePicker value={startDate} onChange={setStartDate} allowClear={false} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>Notes (shown to the member)</Label>
              <Textarea className={FORM_TEXTAREA_CLS} rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
        )}
        <DialogFooter className="flex flex-row items-center justify-end gap-2">
          <button type="button" onClick={onClose} disabled={saving} className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors">Cancel</button>
          <button type="button" onClick={submit} disabled={saving} className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Create Invoice
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
