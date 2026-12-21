import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle, Download, Loader2, Receipt, XCircle } from "lucide-react";
import { PaymentActionFailure, withRecoveredNote, type PaymentActionKind } from "@/components/admin/memberships/PaymentActionFailure";
import { PaymentProofThumbnail } from "@/components/admin/memberships/PaymentProofThumbnail";
import CancelReasonPicker from "@/components/admin/cancelReasons/CancelReasonPicker";
import { useReasonPick } from "@/components/admin/cancelReasons/useReasonPrompt";
import { useAuthContext } from "@/contexts/AuthContext";
import { ImageLightbox } from "@/components/shared/ImageLightbox";
import { useConfirm } from "@/components/shared/ConfirmDialogProvider";
import { StatusChip } from "@/components/shared/StatusChip";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import ThemedDatePicker from "@/components/ui/themed-date-picker";
import { toast } from "@/hooks/use-toast";
import { useInvoiceDownload } from "@/hooks/useInvoiceDownload";
import { formatIDR, parseYmd, todayJakartaYmd } from "@/lib/format";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import {
  canCancelInvoice,
  canRecordDeskPayment,
  estimatedEndDate,
  invoicePeriodLabel,
  invoiceStatusMeta,
} from "@/lib/invoiceStatus";
import { MEMBER_SEES_REASON, reasonWithNote } from "@/lib/cancelReasons";
import { PAYMENT_METHOD_LABELS, paymentMethodLabel, paymentStatusMeta } from "@/lib/paymentStatus";
import { cn } from "@/lib/utils";
import { cancelReasonText, pendingPayment, type PaymentInvoice } from "@/services/memberships/invoiceService";
import { useDeskPayment } from "@/hooks/useDeskPayment";
import {
  denyPaymentProof,
  PAYMENT_METHODS,
  verifyPaymentProof,
  type PaymentActionFailureResult,
  type PaymentActionResult,
  type PaymentMethod,
} from "@/services/memberships/memberMembershipsService";
import { invalidatePaymentViews } from "@/services/memberships/paymentViews";

const formatDay = (value: string | null) =>
  value ? parseYmd(value.slice(0, 10)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—";

const formatStamp = (value: string | null) =>
  value
    ? `${new Date(value).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Jakarta" })} WIB`
    : "—";

const SECONDARY_BTN =
  "rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-accent/50 disabled:pointer-events-none disabled:opacity-50";
const PRIMARY_BTN =
  "flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90 disabled:pointer-events-none disabled:opacity-50";
const DESTRUCTIVE_BTN =
  "flex items-center gap-2 rounded-xl border border-destructive/50 bg-card px-4 py-2 text-sm font-semibold text-destructive transition-colors hover:border-destructive hover:bg-destructive hover:text-destructive-foreground disabled:pointer-events-none disabled:opacity-50";

/** The Deny step's reason box, in the destructive tint. */
const REASON_BOX_CLS = "space-y-4 rounded-xl border border-destructive/30 bg-destructive/5 p-4";

const ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/jpg", "image/webp", "application/pdf"];
const MAX_FILE_BYTES = 10 * 1024 * 1024;

export function InvoiceStatusBadge({ status }: { status: string | null }) {
  const meta = invoiceStatusMeta(status);
  return (
    <StatusChip tone={meta.tone} className="text-[11px]">
      {meta.label}
    </StatusChip>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <div className="break-words text-sm text-foreground">{value}</div>
    </div>
  );
}

type Step = "view" | "deny" | "record";

interface InvoiceDetailDialogProps {
  invoice: PaymentInvoice | null;
  onOpenChange: (open: boolean) => void;
}

/** One invoice: its member and package, every proof on it, and what the admin can do next. */
export default function InvoiceDetailDialog({ invoice, onOpenChange }: InvoiceDetailDialogProps) {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const { isAdmin } = useAuthContext();
  const { download, isBusy: isDownloading } = useInvoiceDownload();
  const [step, setStep] = useState<Step>("view");
  // Deny picks from the payment-proof list; a new step starts empty.
  const reasonPick = useReasonPick("payment_proof", `${invoice?.id}:${step}`, true, step === "deny");
  const [busy, setBusy] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  // Desk payment form
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [paidAt, setPaidAt] = useState(todayJakartaYmd());
  const [file, setFile] = useState<File | null>(null);
  const [deskNotes, setDeskNotes] = useState("");
  const [formError, setFormError] = useState("");
  // A failed Record Payment / Verify / Deny stays here until the next attempt (error recovery).
  const desk = useDeskPayment();
  const [decideFailure, setDecideFailure] = useState<{ kind: "verify" | "deny"; result: PaymentActionFailureResult; paymentId: string } | null>(null);
  const { clearFailure: clearDeskFailure } = desk;

  useEffect(() => {
    setDecideFailure(null);
    clearDeskFailure();
    setStep("view");
    setMethod("cash");
    setPaidAt(todayJakartaYmd());
    setFile(null);
    setDeskNotes("");
    setFormError("");
  }, [invoice?.id, clearDeskFailure]);

  if (!invoice) return null;

  const invoiceEnd = estimatedEndDate(invoice.startDate, invoice.planType, invoice.durationMonths, invoice.durationDays);
  const pending = pendingPayment(invoice);
  const forName = invoice.childName ? `${invoice.childName} (paid by ${invoice.memberName})` : invoice.memberName;

  const refresh = () => invalidatePaymentViews(queryClient);

  /** Runs a Record / Verify / Deny; done → toast and close, otherwise the dialog keeps the message. */
  const attempt = async (action: () => Promise<PaymentActionResult>, success: string) => {
    setBusy(true);
    try {
      const result = await action();
      if (result.status === "done") {
        toast({ title: success, description: withRecoveredNote(undefined, result.recovered) });
        onOpenChange(false);
      }
      return result;
    } finally {
      setBusy(false);
    }
  };

  /**
   * Verify / Deny on the proof this dialog opened with - or, on Try again, the one the failure
   * remembers: after a refresh the invoice may no longer list it as waiting.
   */
  const decide = (kind: "verify" | "deny", send: (args: { paymentId: string; unresolved: boolean }) => Promise<PaymentActionResult>, success: string) => {
    const paymentId = decideFailure?.kind === kind ? decideFailure.paymentId : pending?.id;
    if (!paymentId) return;
    const unresolved = decideFailure?.kind === kind && decideFailure.result.status === "unknown";
    setDecideFailure(null);
    return attempt(async () => {
      const result = await send({ paymentId, unresolved });
      refresh();
      if (result.status !== "done") setDecideFailure({ kind, result, paymentId });
      return result;
    }, success);
  };

  const goTo = (next: Step) => {
    setDecideFailure(null);
    clearDeskFailure();
    setStep(next);
  };

  const verify = async () => {
    if (!pending) return;
    const ok = await confirm({
      title: "VERIFY PAYMENT",
      description: `Verify the ${formatIDR(pending.amount)} payment for invoice ${invoice.invoiceNumber}? The ${invoice.planName} membership is activated immediately for ${invoice.childName || invoice.memberName}.`,
      confirmLabel: "Verify & Activate",
    });
    if (!ok) return;
    await sendVerify();
  };
  const sendVerify = () => decide("verify", verifyPaymentProof, "Payment verified — the membership is active.");

  const deny = () => {
    const { choice, note } = reasonPick.answer();
    return decide("deny", (args) => denyPaymentProof({ ...args, choice, note }), "Proof declined — the member was told why.");
  };

  const record = () => {
    if (!file) { setFormError("Attach the payment proof or receipt."); return; }
    if (!ACCEPTED_TYPES.includes(file.type) || file.size > MAX_FILE_BYTES) { setFormError("Use a JPG, PNG, WEBP or PDF file of 10 MB or less."); return; }
    if (paidAt > todayJakartaYmd()) { setFormError("The payment date cannot be in the future."); return; }
    setFormError("");
    setDecideFailure(null);
    return attempt(() =>
      desk.record({
        invoiceId: invoice.id,
        invoiceStatus: invoice.status,
        userId: invoice.userId,
        userName: invoice.memberName,
        planId: invoice.planId ?? "",
        amount: invoice.amount,
        paymentMethod: method,
        paidAt,
        membershipStartDate: invoice.startDate,
        notes: deskNotes,
        proofFile: file,
        processedBy: null,
        plans: [],
      }),
    "Payment recorded — the membership is active.");
  };

  const reasonValid = reasonPick.ready;
  const failure: { kind: PaymentActionKind; result: PaymentActionFailureResult } | null =
    decideFailure ?? (desk.failure ? { kind: "record", result: desk.failure } : null);
  const closed = failure?.result.status === "closed";
  // Read at render, so a retry sees this render's state (the last attempt's proof).
  const retry: Record<PaymentActionKind, () => unknown> = { verify: sendVerify, deny, record };

  return (
    <Dialog open={!!invoice} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="flex max-h-[90vh] w-full max-w-3xl flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:rounded-3xl">
        <DialogHeader className="shrink-0 px-6 pb-4 pt-6">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">INVOICE</span> <span className="text-foreground">{invoice.invoiceNumber}</span>
          </DialogTitle>
        </DialogHeader>

        <div data-help="invoices-detail" className="flex-1 space-y-5 overflow-y-auto px-6 pb-6">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-display text-3xl font-black tabular-nums text-accent">{formatIDR(invoice.amount)}</span>
            <InvoiceStatusBadge status={invoice.status} />
            {invoice.source === "legacy" && (
              <span className="rounded-full border border-border px-2.5 py-0.5 text-[11px] text-muted-foreground">From a payment before invoices</span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <section data-help-private className="space-y-3 rounded-xl border border-border bg-card p-4">
              <p className={FORM_LABEL_CLS}>Member</p>
              <Row label="For" value={forName} />
              <Row label="Email" value={invoice.memberEmail || "—"} />
              <Row label="Phone" value={invoice.memberPhone || "—"} />
            </section>
            <section className="space-y-3 rounded-xl border border-border bg-card p-4">
              <p className={FORM_LABEL_CLS}>Package</p>
              <Row label="Package" value={invoice.planName} />
              <Row label="Period" value={invoicePeriodLabel(invoice.planType, invoice.durationMonths, { durationDays: invoice.durationDays, visits: invoice.visits })} />
              <Row
                label="Start date"
                value={`${formatDay(invoice.startDate)}${invoice.status !== "paid" && invoice.status !== "cancelled" && invoiceEnd ? ` · until about ${formatDay(invoiceEnd)}` : ""}`}
              />
              <Row label="Created" value={formatStamp(invoice.createdAt)} />
              {invoice.paidAt && <Row label="Paid" value={formatStamp(invoice.paidAt)} />}
            </section>
          </div>

          {invoice.notes && (
            <div className="space-y-1.5">
              <p className={FORM_LABEL_CLS}>Notes</p>
              <div className="whitespace-pre-wrap rounded-xl border border-border bg-card p-3 text-sm text-foreground/70">{invoice.notes}</div>
            </div>
          )}

          {invoice.status === "cancelled" && (
            <div className="space-y-1.5">
              <p className={FORM_LABEL_CLS}>Reason for Cancellation</p>
              <div className="whitespace-pre-wrap rounded-xl border border-border bg-muted/30 p-3 text-sm text-foreground/80">
                {cancelReasonText(invoice) || "—"} <span className="text-muted-foreground">· {formatStamp(invoice.cancelledAt)}</span>
              </div>
            </div>
          )}

          <div data-help="invoices-detail-payments" className="space-y-2">
            <p className={FORM_LABEL_CLS}>Payment proofs ({invoice.payments.length})</p>
            {invoice.payments.length === 0 && (
              <p className="rounded-xl border border-border bg-card p-3 text-sm text-muted-foreground">No payment proof uploaded yet.</p>
            )}
            {invoice.payments.map((p) => (
              <div key={p.id} className="space-y-2 rounded-xl border border-border bg-card p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold">
                    {formatIDR(p.amount)} · {paymentMethodLabel(p.paymentMethod)}
                    <span className="font-normal text-muted-foreground"> · paid {formatDay(p.paidAt)} · {p.byMember ? `uploaded ${formatStamp(p.submittedAt)}` : "recorded by the academy"}</span>
                  </p>
                  <StatusChip tone={paymentStatusMeta(p.status).tone} className="text-[11px]">
                    {paymentStatusMeta(p.status).label}
                  </StatusChip>
                </div>
                {p.rejectionReason && (
                  <p className="text-xs text-destructive">Reason for Declining: {reasonWithNote(p.rejectionReason, p.rejectionNote)}</p>
                )}
                {p.notes && <p className="text-xs text-foreground/70">{p.notes}</p>}
                <PaymentProofThumbnail url={p.proofUrl} alt={`Payment proof for ${invoice.invoiceNumber}`} onOpenImage={setLightboxSrc} imageClassName="max-h-48" pdfFrameClassName="h-80" />
              </div>
            ))}
          </div>

          {step === "deny" && (
            <div className={REASON_BOX_CLS}>
              <p className={FORM_LABEL_CLS}>Decline this payment proof</p>
              <CancelReasonPicker
                context="payment_proof"
                value={reasonPick.pick}
                onChange={reasonPick.setPick}
                isAdmin={isAdmin}
                memberLine={MEMBER_SEES_REASON}
                helpPrefix="invoices-deny"
                noteId="invoice-deny-note"
              />
            </div>
          )}

          {step === "record" && (
            <div data-help="invoices-record-form" className="space-y-4 rounded-xl border border-border bg-card p-4">
              <p className={FORM_LABEL_CLS}>Record a payment taken at the desk</p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Payment Method</Label>
                  <Select value={method} onValueChange={(v) => setMethod(v as PaymentMethod)}>
                    <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {PAYMENT_METHODS.map((m) => <SelectItem key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Payment Date</Label>
                  <ThemedDatePicker value={paidAt} onChange={setPaidAt} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Proof / Receipt</Label>
                <Input type="file" accept={ACCEPTED_TYPES.join(",")} onChange={(e) => setFile(e.target.files?.[0] ?? null)} className={FORM_INPUT_CLS} />
                <p className="text-[11px] text-muted-foreground">JPG, PNG, WEBP or PDF · up to 10 MB</p>
              </div>
              <div className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Notes (optional)</Label>
                <Textarea rows={2} value={deskNotes} onChange={(e) => setDeskNotes(e.target.value)} className={cn(FORM_INPUT_CLS, "resize-none")} />
              </div>
              {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
            </div>
          )}

          {step === "view" && canCancelInvoice(invoice.status) && (
            <p className="text-xs text-muted-foreground">To cancel this invoice, set its package request to Cancelled: Package Requests → Update Status.</p>
          )}

          {failure && <PaymentActionFailure kind={failure.kind} result={failure.result} onRetry={retry[failure.kind]} />}
        </div>

        <DialogFooter className="flex shrink-0 flex-row flex-wrap items-center justify-end gap-2 border-t border-border/60 px-6 py-4">
          {step === "view" ? (
            <>
              <button type="button" disabled={busy} onClick={() => onOpenChange(false)} className={SECONDARY_BTN}>Close</button>
              <button
                type="button"
                data-help="invoices-download"
                disabled={busy || isDownloading(invoice.id)}
                onClick={() => void download(invoice)}
                className={cn(SECONDARY_BTN, "flex items-center gap-2")}
              >
                {isDownloading(invoice.id) ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Download PDF
              </button>
              {pending && (
                <>
                  <button type="button" data-help="invoices-deny" disabled={busy} onClick={() => goTo("deny")} className={DESTRUCTIVE_BTN}>
                    <XCircle className="h-4 w-4" /> Decline
                  </button>
                  <button type="button" data-help="invoices-verify" disabled={busy} onClick={() => void verify()} className={PRIMARY_BTN}>
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />} Verify
                  </button>
                </>
              )}
              {canRecordDeskPayment(invoice.status) && (
                <button type="button" data-help="invoices-record" disabled={busy} onClick={() => goTo("record")} className={PRIMARY_BTN}>
                  <Receipt className="h-4 w-4" /> Record Payment
                </button>
              )}
            </>
          ) : (
            <>
              <button type="button" disabled={busy} onClick={() => goTo("view")} className={SECONDARY_BTN}>Back</button>
              {step === "deny" && !closed && (
                <button type="button" data-help="invoices-deny-confirm" disabled={busy || !reasonValid} onClick={deny} className="flex items-center gap-2 rounded-xl bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground transition-colors hover:bg-destructive/90 disabled:pointer-events-none disabled:opacity-50">
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />} Decline Submission
                </button>
              )}
              {step === "record" && !closed && (
                <button type="button" data-help="invoices-record-confirm" disabled={busy} onClick={record} className={PRIMARY_BTN}>
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />} Record Payment
                </button>
              )}
            </>
          )}
        </DialogFooter>

        <ImageLightbox src={lightboxSrc} alt="Payment proof" open={!!lightboxSrc} onOpenChange={(o) => { if (!o) setLightboxSrc(null); }} />
      </DialogContent>
    </Dialog>
  );
}
