import { useState, type ReactNode } from "react";
import { AdminSlowLine } from "@/components/admin/AdminLoadState";
import { useQueryClient } from "@tanstack/react-query";
import { DollarSign, Eye, Search, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/shared/ConfirmDialogProvider";
import { StatusChip } from "@/components/shared/StatusChip";
import { PaymentProofThumbnail } from "@/components/admin/memberships/PaymentProofThumbnail";
import { ImageLightbox } from "@/components/shared/ImageLightbox";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import ThemedDatePicker from "@/components/ui/themed-date-picker";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { showFailureToast } from "@/components/shared/failureToast";
import { formatIDR, parseYmd, todayJakartaYmd, addDays, formatYmd } from "@/lib/format";
import {
  PAYMENT_STATUS_FILTER_OPTIONS,
  paymentMethodLabel,
  paymentStatusMeta,
  paymentStatusKind,
  type PaymentStatusKind,
} from "@/lib/paymentStatus";
import { formatPaymentMoment, formatTransferDate, paymentMembershipLabel, paymentTimeline } from "@/lib/paymentTimeline";
import { cn } from "@/lib/utils";
import { RecordLink, dialogOpenerProps } from "@/components/admin/RecordLink";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { deletedNothing, toastNotDeleted } from "@/lib/adminDelete";
import type { LedgerPayment } from "@/services/memberships/paymentLedger";
import { reasonWithNote } from "@/lib/cancelReasons";
import { invalidatePaymentViews } from "@/services/memberships/paymentViews";

/**
 * Admin → Memberships → Payments → **Payments** tab: every payment ever recorded (member uploads
 * and staff-recorded payments), with filters and the PAYMENT DETAIL dialog. Proofs waiting for a
 * decision sit in TO REVIEW above the tabs.
 */

type DateFilterPreset = "all" | "today" | "week" | "month" | "custom";

const MONTH_OPTIONS = [
  { value: "0", label: "Jan" },
  { value: "1", label: "Feb" },
  { value: "2", label: "Mar" },
  { value: "3", label: "Apr" },
  { value: "4", label: "May" },
  { value: "5", label: "Jun" },
  { value: "6", label: "Jul" },
  { value: "7", label: "Aug" },
  { value: "8", label: "Sep" },
  { value: "9", label: "Oct" },
  { value: "10", label: "Nov" },
  { value: "11", label: "Dec" },
];

/** The completed payment of a Paid invoice is that invoice's record; the database refuses to delete it. */
const isPaidInvoiceRecord = (p: LedgerPayment) =>
  p.invoice?.status === "paid" && paymentStatusKind(p.status) === "completed";

const SELECT_TRIGGER_CLS = cn(FORM_SELECT_TRIGGER_CLS, "mt-2");
const SECTION_LABEL_CLS = FORM_LABEL_CLS;

function PaymentStatusBadge({ status }: { status: string | null }) {
  const meta = paymentStatusMeta(status);
  return (
    <StatusChip tone={meta.tone} className="text-[11px]">
      {meta.label}
    </StatusChip>
  );
}

function DetailRow({ label, value, hint, mono }: { label: string; value: ReactNode; hint?: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] text-muted-foreground">
        {label}
        {hint && <span className="text-muted-foreground/60"> · {hint}</span>}
      </p>
      <p className={cn("break-words text-sm text-foreground", mono && "font-mono text-xs")}>{value}</p>
    </div>
  );
}

/** The paying account's name → their Member Detail; plain once the account is gone. */
function PayerName({ payment }: { payment: LedgerPayment }) {
  if (!payment.user?.full_name) return <>—</>;
  return <RecordLink to={{ type: "member", id: payment.user_id }}>{payment.user.full_name}</RecordLink>;
}

interface PaymentsLedgerTabProps {
  payments: LedgerPayment[];
  loading: boolean;
  /**
   * `?status=waiting` (Reports → "Waiting for verification", Ask's Quick answer): only unverified
   * payments (`isWaitingPayment`), all dates. Ask's number counts the same rows (`countWaitingPayments`).
   */
  startOnWaiting: boolean;
  /** Opens an invoice in the page's invoice dialog. */
  onOpenInvoice: (invoiceId: string) => void;
}

export default function PaymentsLedgerTab({ payments, loading, startOnWaiting, onOpenInvoice }: PaymentsLedgerTabProps) {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState("");
  const [filterMethod, setFilterMethod] = useState("all");
  // A proof sent last month still needs an answer, so the waiting view spans all dates.
  const [filterStatus, setFilterStatus] = useState<"all" | PaymentStatusKind>(() => (startOnWaiting ? "waiting" : "all"));
  const [dateFilterPreset, setDateFilterPreset] = useState<DateFilterPreset>(() => (startOnWaiting ? "all" : "week"));
  const [selectedMonth, setSelectedMonth] = useState(String(new Date().getMonth()));
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");

  // Payment detail dialog + full-screen proof viewer
  const [detailDialogOpen, setDetailDialogOpen] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState<LedgerPayment | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const normalizeDigits = (value?: string | null) => (value || "").replace(/\D/g, "");

  const handleDelete = async (id: string) => {
    if (!(await confirm({
      title: "DELETE PAYMENT",
      description: "Delete this payment record?",
      confirmLabel: "Delete",
      destructive: true,
    }))) return;
    const { data: removed, error } = await supabase.from("payment_history").delete().eq("id", id).select("id");
    if (error) {
      // An invoice rule's refusal is the database's own wording (P0001), so it still shows.
      showFailureToast({ title: "Couldn't delete the payment", error });
      return;
    }
    if (deletedNothing(removed)) { toastNotDeleted(); return; }
    toast({ title: "Payment deleted" });
    invalidatePaymentViews(queryClient);
  };

  const openPaymentDetail = (payment: LedgerPayment) => {
    setSelectedPayment(payment);
    setDetailDialogOpen(true);
  };

  const resolveDateRange = () => {
    // Jakarta calendar days, never toISOString(): a local midnight is the day before in UTC,
    // which would move "This month" back a day at both ends.
    const to = todayJakartaYmd();

    if (dateFilterPreset === "all") {
      return { from: null, to: null };
    }

    if (dateFilterPreset === "today") {
      return { from: to, to };
    }

    if (dateFilterPreset === "week") {
      return { from: formatYmd(addDays(parseYmd(to), -6)), to };
    }

    if (dateFilterPreset === "month") {
      const year = parseYmd(to).getFullYear();
      const monthIndex = Number(selectedMonth);
      return {
        from: formatYmd(new Date(year, monthIndex, 1, 12)),
        to: formatYmd(new Date(year, monthIndex + 1, 0, 12)),
      };
    }

    return {
      from: customFrom || null,
      to: customTo || null,
    };
  };

  const { from: dateFrom, to: dateTo } = resolveDateRange();

  const filtered = payments.filter((p) => {
    const q = searchQuery.trim().toLowerCase();
    const qDigits = normalizeDigits(searchQuery);
    const name = p.user?.full_name || "";
    const email = p.user?.email || "";
    const phone = p.user?.phone || "";
    const matchSearch =
      name.toLowerCase().includes(q) ||
      email.toLowerCase().includes(q) ||
      phone.toLowerCase().includes(q) ||
      (qDigits.length > 0 && normalizeDigits(phone).includes(qDigits)) ||
      (p.invoice?.invoice_number || "").toLowerCase().includes(q);
    const matchMethod = filterMethod === "all" || p.payment_method === filterMethod;
    const matchStatus = filterStatus === "all" || paymentStatusKind(p.status) === filterStatus;
    const dateValue = (p.paid_at || p.created_at || "").split("T")[0] || null;
    const matchDate =
      !!dateValue &&
      (!dateFrom || dateValue >= dateFrom) &&
      (!dateTo || dateValue <= dateTo);
    return matchSearch && matchMethod && matchStatus && matchDate;
  });

  const selectedTimeline = selectedPayment ? paymentTimeline(selectedPayment) : null;

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div data-help="payments-filters" className="grid gap-4 rounded-xl bg-muted/30 p-4 sm:grid-cols-2 xl:grid-cols-4">
        <div>
          <Label>Search</Label>
          <div className="relative mt-2">
            <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
            <Input
              data-help="payments-search"
              placeholder="Name, email, phone or invoice number..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={cn(FORM_INPUT_CLS, "pl-10")}
            />
          </div>
        </div>
        <div>
          <Label>Status</Label>
          <Select value={filterStatus} onValueChange={(value) => setFilterStatus(value as "all" | PaymentStatusKind)}>
            <SelectTrigger data-help="payments-status-filter" className={cn(SELECT_TRIGGER_CLS, filterStatus !== "all" && "border-accent bg-accent/5")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAYMENT_STATUS_FILTER_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Payment Method</Label>
          <Select value={filterMethod} onValueChange={setFilterMethod}>
            <SelectTrigger data-help="payments-method-filter" className={cn(SELECT_TRIGGER_CLS, filterMethod !== "all" && "border-accent bg-accent/5")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Methods</SelectItem>
              <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
              <SelectItem value="cash">Cash</SelectItem>
              <SelectItem value="other">Other</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Transfer Date</Label>
          <Select value={dateFilterPreset} onValueChange={(value) => setDateFilterPreset(value as DateFilterPreset)}>
            <SelectTrigger data-help="payments-date-filter" className={SELECT_TRIGGER_CLS}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Time</SelectItem>
              <SelectItem value="today">Today</SelectItem>
              <SelectItem value="week">This Week</SelectItem>
              <SelectItem value="month">Month</SelectItem>
              <SelectItem value="custom">Custom Range</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {dateFilterPreset === "month" && (
        <div className="rounded-xl bg-muted/20 p-4">
          <div className="max-w-xs">
            <Label>Month</Label>
            <Select value={selectedMonth} onValueChange={setSelectedMonth}>
              <SelectTrigger className={SELECT_TRIGGER_CLS}><SelectValue /></SelectTrigger>
              <SelectContent>
                {MONTH_OPTIONS.map((month) => (
                  <SelectItem key={month.value} value={month.value}>{month.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      {dateFilterPreset === "custom" && (
        <div className="grid gap-4 rounded-xl bg-muted/20 p-4 sm:grid-cols-2">
          <div>
            <Label>From</Label>
            <ThemedDatePicker className="mt-2" value={customFrom} onChange={setCustomFrom} maxDate={customTo || undefined} />
          </div>
          <div>
            <Label>To</Label>
            <ThemedDatePicker className="mt-2" value={customTo} onChange={setCustomTo} minDate={customFrom || undefined} />
          </div>
        </div>
      )}

      {/* Table */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded bg-muted/30" />)}
          <AdminSlowLine />
        </div>
      ) : (
        <>
        <div data-help="payments-table" className="hidden lg:block overflow-hidden rounded-xl bg-muted/30">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px]">
              <thead className="sticky top-0 z-10 bg-muted/50">
                <tr className="border-b border-accent/20">
                  <th className="p-3 text-left text-xs font-black">Member</th>
                  <th className="p-3 text-left text-xs font-black">Invoice</th>
                  <th className="p-3 text-left text-xs font-black">Package</th>
                  <th className="p-3 text-left text-xs font-black">Amount</th>
                  <th className="p-3 text-left text-xs font-black">Method</th>
                  <th className="p-3 text-left text-xs font-black">Transfer Date</th>
                  <th className="p-3 text-left text-xs font-black">Status</th>
                  <th className="p-3 text-left text-xs font-black">Notes</th>
                  <th className="p-3 text-left text-xs font-black">Proof</th>
                  <th className="p-3 text-right text-xs font-black">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => (
                  <tr key={p.id} data-help="payments-row" className="cursor-pointer border-b border-accent/10 hover:bg-accent/5" onClick={() => openPaymentDetail(p)}>
                    <td className="p-3 text-sm">
                      <div data-help-private>
                        <p className="font-semibold"><PayerName payment={p} /></p>
                        <p className="text-xs text-muted-foreground">{p.user?.email}</p>
                        {p.user?.phone && <p className="text-xs text-muted-foreground">{p.user.phone}</p>}
                      </div>
                    </td>
                    <td className="whitespace-nowrap p-3 text-sm">
                      {p.invoice ? (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); onOpenInvoice(p.invoice!.id); }}
                          className="font-semibold text-accent underline-offset-2 hover:underline"
                        >
                          {p.invoice.invoice_number}
                        </button>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="p-3 text-sm">
                      {p.package_name ? (
                        <span className="whitespace-nowrap rounded bg-accent/10 px-2 py-1 text-xs text-accent">{p.package_name}</span>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="p-3 text-sm font-bold text-accent">{formatIDR(p.amount)}</td>
                    <td className="p-3 text-sm">{paymentMethodLabel(p.payment_method)}</td>
                    <td className="whitespace-nowrap p-3 text-sm">{formatTransferDate(p.paid_at)}</td>
                    <td className="p-3 text-sm"><PaymentStatusBadge status={p.status} /></td>
                    <td className="max-w-[220px] p-3 text-sm">
                      <span className="block truncate text-xs text-muted-foreground">{p.notes || "—"}</span>
                    </td>
                    <td className="p-3 text-sm">
                      {p.payment_proof_url ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={(e) => { e.stopPropagation(); openPaymentDetail(p); }}
                          aria-label="View payment proof"
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                      ) : "—"}
                    </td>
                    <td className="p-3 text-right text-sm">
                      {!isPaidInvoiceRecord(p) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        data-help="payments-row-delete"
                        onClick={(e) => { e.stopPropagation(); void handleDelete(p.id); }}
                        className="text-destructive hover:text-destructive"
                        aria-label="Delete payment"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                      )}
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr><td colSpan={10} className="py-12 text-center text-muted-foreground">
                    <DollarSign className="mx-auto mb-4 h-16 w-16 opacity-50" /><p>No payments in this period</p>
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Below lg the columns are unreadable; the same rows render as cards and
            open the same payment detail dialog. */}
        <div data-help="payments-table" className="lg:hidden space-y-2">
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-border bg-card py-12 text-center text-muted-foreground">
              <DollarSign className="mx-auto mb-4 h-12 w-12 opacity-50" />
              <p>No payments in this period</p>
            </div>
          ) : (
            filtered.map((p) => (
              <div
                key={p.id}
                data-help="payments-row"
                {...dialogOpenerProps(() => openPaymentDetail(p))}
                className="flex w-full cursor-pointer items-start gap-3 rounded-xl border border-border bg-card p-3 text-left transition-colors hover:border-accent/50"
              >
                <div className="min-w-0 flex-1">
                  <p data-help-private className="truncate text-sm font-semibold"><PayerName payment={p} /></p>
                  <p className="truncate text-xs text-muted-foreground">
                    {p.package_name || "No package"} · {paymentMethodLabel(p.payment_method)}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {formatTransferDate(p.paid_at)}{p.invoice ? ` · ${p.invoice.invoice_number}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="text-sm font-bold text-accent">{formatIDR(p.amount)}</span>
                  <PaymentStatusBadge status={p.status} />
                </div>
              </div>
            ))
          )}
        </div>
        </>
      )}

      {/* Payment Detail Dialog */}
      <Dialog
        open={detailDialogOpen}
        onOpenChange={(open) => {
          setDetailDialogOpen(open);
          if (!open) setLightboxSrc(null);
        }}
      >
        <DialogContent className="flex max-h-[90vh] w-full max-w-3xl flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:rounded-3xl">
          <DialogHeader className="shrink-0 px-6 pb-4 pt-6">
            <DialogTitle className="text-2xl font-black tracking-wider">
              <span className="text-muted-foreground/50">PAYMENT</span>{" "}
              <span className="text-foreground">DETAIL</span>
            </DialogTitle>
          </DialogHeader>

          {selectedPayment && (
            <div data-help="payments-detail" className="flex-1 space-y-5 overflow-y-auto px-6 pb-6">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-display text-3xl font-black tabular-nums text-accent">
                  {formatIDR(selectedPayment.amount)}
                </span>
                <PaymentStatusBadge status={selectedPayment.status} />
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <section data-help-private className="space-y-3 rounded-xl border border-border bg-card p-4">
                  <p className={SECTION_LABEL_CLS}>Member</p>
                  <DetailRow label="Name" value={<PayerName payment={selectedPayment} />} />
                  <DetailRow label="Email" value={selectedPayment.user?.email || "—"} />
                  <DetailRow label="Phone" value={selectedPayment.user?.phone || "—"} />
                </section>

                <section className="space-y-3 rounded-xl border border-border bg-card p-4">
                  <p className={SECTION_LABEL_CLS}>Membership</p>
                  <DetailRow label="Package" value={selectedPayment.package_name || "—"} />
                  {selectedPayment.invoice && (
                    <div className="min-w-0">
                      <p className="text-[11px] text-muted-foreground">Invoice</p>
                      <button
                        type="button"
                        onClick={() => {
                          const invoiceId = selectedPayment.invoice!.id;
                          setDetailDialogOpen(false);
                          onOpenInvoice(invoiceId);
                        }}
                        className="text-sm font-semibold text-accent underline-offset-2 hover:underline"
                      >
                        {selectedPayment.invoice.invoice_number}
                      </button>
                    </div>
                  )}
                  <DetailRow
                    label="Membership ID"
                    value={paymentMembershipLabel(selectedPayment)}
                    mono={!!selectedPayment.membership_id}
                  />
                </section>

                <section className="space-y-3 rounded-xl border border-border bg-card p-4 md:col-span-2">
                  <p className={SECTION_LABEL_CLS}>Payment</p>
                  <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                    <DetailRow label="Payment ID" value={selectedPayment.id} mono />
                    <DetailRow label="Method" value={paymentMethodLabel(selectedPayment.payment_method)} />
                    <DetailRow
                      label="Transfer Date"
                      hint="as entered on the form"
                      value={formatTransferDate(selectedPayment.paid_at)}
                    />
                    {selectedTimeline?.entries.map((entry) => (
                      <DetailRow key={entry.label} label={entry.label} value={formatPaymentMoment(entry.at)} />
                    ))}
                    {selectedTimeline?.actorLabel && (
                      <DetailRow
                        label={selectedTimeline.actorLabel}
                        value={selectedPayment.processed_by_name || "—"}
                      />
                    )}
                  </div>
                </section>
              </div>

              {selectedPayment.rejection_reason && (
                <div className="space-y-1.5">
                  <p className={SECTION_LABEL_CLS}>Reason for Declining</p>
                  <div className="whitespace-pre-wrap rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-foreground/80">
                    {reasonWithNote(selectedPayment.rejection_reason, selectedPayment.rejection_note)}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <p className={SECTION_LABEL_CLS}>Notes</p>
                <div className="whitespace-pre-wrap rounded-xl border border-border bg-card p-3 text-sm text-foreground/70">
                  {selectedPayment.notes || "—"}
                </div>
              </div>

              <div data-help="payments-detail-proof" className="space-y-1.5">
                <p className={SECTION_LABEL_CLS}>Payment Proof</p>
                <PaymentProofThumbnail
                  url={selectedPayment.payment_proof_url}
                  alt={`Payment proof from ${selectedPayment.user?.full_name || "member"}`}
                  onOpenImage={setLightboxSrc}
                />
              </div>
            </div>
          )}

          <ImageLightbox
            src={lightboxSrc}
            alt="Payment proof"
            open={!!lightboxSrc}
            onOpenChange={(open) => { if (!open) setLightboxSrc(null); }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
