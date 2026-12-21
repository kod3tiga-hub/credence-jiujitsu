import { useEffect, useState } from "react";
import { Ban, CalendarPlus, CheckCircle, HandCoins, Loader2, PackageCheck, XCircle } from "lucide-react";
import { PaymentProofThumbnail } from "@/components/admin/memberships/PaymentProofThumbnail";
import CancelReasonPicker from "@/components/admin/cancelReasons/CancelReasonPicker";
import { useReasonPick } from "@/components/admin/cancelReasons/useReasonPrompt";
import { useAuthContext } from "@/contexts/AuthContext";
import { CoachChip } from "@/components/shared/CoachChip";
import { BuyerName } from "@/components/admin/merch/BuyerName";
import { ImageLightbox } from "@/components/shared/ImageLightbox";
import { StatusChip } from "@/components/shared/StatusChip";
import { useConfirm } from "@/components/shared/ConfirmDialogProvider";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { showFailureToast } from "@/components/shared/failureToast";
import { FailureWithCause } from "@/lib/failureMessage";
import { refuseWhileOffline } from "@/lib/offline";
import { formatIDR } from "@/lib/format";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, SEGMENTED_GROUP_CLS, SEGMENTED_ITEM_CLS } from "@/lib/formStyles";
import { MEMBER_SEES_REASON, reasonWithNote } from "@/lib/cancelReasons";
import { variantLabel } from "@/lib/shopProducts";
import {
  SHOP_CHECKOUT_METHOD_LABELS,
  SHOP_MAX_EXTEND_DAYS,
  SHOP_PAID_METHOD_LABELS,
  canExtendShopOrder,
  canMarkShopOrderPickedUp,
  canMarkShopOrderReady,
  canReviewShopProof,
  canStaffCancelShopOrder,
  groupShopOrderLines,
  needsPaidMethodOnPickup,
  shopOrderErrorMessage,
  shopOrderEventLabel,
  shopOrderStatusMeta,
  type ShopPaidMethod,
} from "@/lib/shopOrderStatus";
import { cn } from "@/lib/utils";
import { orderProofHistory, type AdminShopOrder } from "@/services/shop/shopOrderAdminData";
import {
  cancelShopOrder,
  denyShopOrderPayment,
  extendShopOrder,
  markShopOrderPickedUp,
  markShopOrderReady,
  verifyShopOrderPayment,
} from "@/services/shop/shopOrderService";
import { DESTRUCTIVE_BTN, DESTRUCTIVE_SOLID_BTN, PRIMARY_BTN, SECONDARY_BTN } from "@/components/admin/merch/merchButtons";
import { deadlineText, formatShopDay, formatShopStamp } from "@/components/admin/merch/shopOrderFormat";

const PAID_METHODS: ShopPaidMethod[] = ["cash", "qris", "transfer"];

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <div className="break-words text-sm text-foreground">{value}</div>
    </div>
  );
}

/** The Cancel and Deny steps' reason box, in the destructive tint. */
const REASON_BOX_CLS = "space-y-4 rounded-xl border border-destructive/30 bg-destructive/5 p-4";

type Step = "view" | "deny" | "cancel" | "pickup" | "extend";

interface ShopOrderDetailDialogProps {
  order: AdminShopOrder | null;
  onOpenChange: (open: boolean) => void;
  /** Called after any change, so the page reloads the orders and the stock. */
  onChanged: () => void;
}

/**
 * One shop order: who bought what at which locked price, the transfer proofs, the timeline, and the
 * next step the academy can take. Each button calls one order function (`shopOrderService.ts`); the
 * database checks the transition again, holds or releases the stock and sends the member's notice.
 */
export default function ShopOrderDetailDialog({ order, onOpenChange, onChanged }: ShopOrderDetailDialogProps) {
  const confirm = useConfirm();
  const { isAdmin } = useAuthContext();
  const [step, setStep] = useState<Step>("view");
  // Cancel picks from the shop_order list, Deny from the payment-proof list shared with invoices;
  // a new step starts empty.
  const reasonPick = useReasonPick(step === "deny" ? "payment_proof" : "shop_order", `${order?.id}:${step}`, true, step === "deny" || step === "cancel");
  const [paidMethod, setPaidMethod] = useState<ShopPaidMethod | null>(null);
  const [extraDays, setExtraDays] = useState("3");
  const [busy, setBusy] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  useEffect(() => {
    setStep("view");
    setPaidMethod(null);
    setExtraDays("3");
  }, [order?.id]);

  if (!order) return null;

  const meta = shopOrderStatusMeta(order.status);
  const groups = groupShopOrderLines(order.lines);
  const proofs = orderProofHistory(order);
  const deadline = deadlineText(order);
  const buyer = order.isWalkIn ? `${order.buyerName} (walk-in)` : order.buyerName;

  /**
   * Runs one order function; `done` is the toast it ends with (it may read the function's result),
   * `failTitle` names the action when it fails. Each is one database function, so a refusal changed nothing.
   */
  const run = async <T,>(failTitle: string, action: () => Promise<T>, done: (result: T) => { title: string; description?: string }) => {
    setBusy(true);
    try {
      refuseWhileOffline("change");
      toast(done(await action()));
      onChanged();
      onOpenChange(false);
    } catch (e) {
      const known = shopOrderErrorMessage(e, "");
      showFailureToast({ title: failTitle, error: known ? new FailureWithCause(known, e) : e, unchanged: "The order is as it was." });
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    const ok = await confirm({
      title: "VERIFY PAYMENT",
      description: `Accept the ${formatIDR(order.totalAmount)} transfer for ${order.orderNumber}? The order becomes Ready for pickup and ${order.buyerName} is told to collect it.`,
      confirmLabel: "Verify Payment",
    });
    if (ok) await run("Couldn't verify the payment", () => verifyShopOrderPayment(order.id), () => ({ title: "Payment verified", description: "The member was told the order is ready for pickup." }));
  };

  const markReady = async () => {
    const ok = await confirm({
      title: "READY FOR PICKUP",
      description: `Is ${order.orderNumber} packed and waiting at the desk? ${order.buyerName} is told to come and collect it.`,
      confirmLabel: "Mark Ready",
    });
    if (ok) await run("Couldn't mark the order ready", () => markShopOrderReady(order.id), () => ({ title: "Order ready for pickup", description: "The member was told to collect it." }));
  };

  const pickUp = async () => {
    if (needsPaidMethodOnPickup(order)) {
      setPaidMethod(null);
      setStep("pickup");
      return;
    }
    const ok = await confirm({
      title: "PICKED UP",
      description: `Hand ${order.orderNumber} over to ${order.buyerName}? It was paid by bank transfer.`,
      confirmLabel: "Picked Up",
    });
    if (ok) await run("Couldn't mark the order picked up", () => markShopOrderPickedUp(order.id), () => ({ title: "Order picked up" }));
  };

  const days = Number(extraDays);
  const daysValid = Number.isInteger(days) && days >= 1 && days <= SHOP_MAX_EXTEND_DAYS;
  const reasonValid = reasonPick.ready;

  const deny = () => {
    const { choice, note } = reasonPick.answer();
    if (!choice) return;
    void run("Couldn't deny the proof", () => denyShopOrderPayment(order.id, choice, note), () => ({ title: "Proof denied", description: "The member was told why and can send a new proof." }));
  };

  const cancel = () => {
    const { choice, note } = reasonPick.answer();
    if (!choice) return;
    void run("Couldn't cancel the order", () => cancelShopOrder(order.id, choice, note), () => ({ title: "Order cancelled", description: order.isWalkIn ? "Its items are back on sale." : "Its items are back on sale and the member was told why." }));
  };

  return (
    <Dialog open={!!order} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="flex max-h-[90vh] w-full max-w-3xl flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:rounded-3xl">
        <DialogHeader className="shrink-0 px-6 pb-4 pt-6">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">ORDER</span> <span className="text-foreground">{order.orderNumber}</span>
          </DialogTitle>
        </DialogHeader>

        <div data-help="orders-detail" className="flex-1 space-y-5 overflow-y-auto px-6 pb-6">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-display text-3xl font-black tabular-nums text-accent">{formatIDR(order.totalAmount)}</span>
            <StatusChip tone={meta.tone} className="text-[11px]">{meta.label}</StatusChip>
            {order.source === "desk_sale" && (
              <span className="rounded-full border border-border px-2.5 py-0.5 text-[11px] text-muted-foreground">Desk sale</span>
            )}
            {order.source === "legacy" && (
              <span className="rounded-full border border-border px-2.5 py-0.5 text-[11px] text-muted-foreground">From the old order list</span>
            )}
            {deadline && <span className="text-xs text-muted-foreground">{deadline}</span>}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <section data-help-private className="space-y-3 rounded-xl border border-border bg-card p-4">
              <p className={FORM_LABEL_CLS}>Buyer</p>
              <Row label="Name" value={<span className="inline-flex flex-wrap items-center gap-2"><BuyerName order={order}>{buyer}</BuyerName>{order.isCoach && <CoachChip />}</span>} />
              {!order.isWalkIn && <Row label="Email" value={order.buyerEmail || "—"} />}
              {!order.isWalkIn && <Row label="Phone" value={order.buyerPhone || "—"} />}
            </section>
            <section className="space-y-3 rounded-xl border border-border bg-card p-4">
              <p className={FORM_LABEL_CLS}>Payment</p>
              <Row label="Chosen at checkout" value={SHOP_CHECKOUT_METHOD_LABELS[order.checkoutMethod] ?? order.checkoutMethod} />
              <Row label="Paid" value={order.paidMethod ? `${SHOP_PAID_METHOD_LABELS[order.paidMethod]} · ${formatShopStamp(order.paidAt)}` : "Not yet"} />
              <Row label="Ordered" value={formatShopStamp(order.createdAt)} />
              {order.pickedUpAt && <Row label="Picked up" value={formatShopStamp(order.pickedUpAt)} />}
            </section>
          </div>

          <div data-help="orders-detail-items" className="space-y-2">
            <p className={FORM_LABEL_CLS}>Items</p>
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              {groups.map(({ line, items }) => {
                const option = variantLabel(line.size, line.colour);
                const onSale = line.unitPrice < line.regularPrice;
                return (
                  <div key={line.id} className="border-b border-border/60 px-4 py-3 last:border-b-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">
                          {line.quantity}× {line.productName}
                          {option && <span className="font-normal text-muted-foreground"> · {option}</span>}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatIDR(line.unitPrice)} each
                          {onSale && <> · regular <span className="line-through">{formatIDR(line.regularPrice)}</span></>}
                        </p>
                      </div>
                      <span className="shrink-0 text-sm font-semibold tabular-nums">{formatIDR(line.lineTotal)}</span>
                    </div>
                    {items.length > 0 && (
                      <ul className="mt-2 space-y-0.5 border-l border-border pl-3 text-xs text-muted-foreground">
                        {items.map((item) => (
                          <li key={item.id}>
                            {item.quantity}× {item.productName}
                            {variantLabel(item.size, item.colour) && ` · ${variantLabel(item.size, item.colour)}`}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {order.adminNotes && (
            <div className="space-y-1.5">
              <p className={FORM_LABEL_CLS}>Note</p>
              <div className="whitespace-pre-wrap rounded-xl border border-border bg-card p-3 text-sm text-foreground/70">{order.adminNotes}</div>
            </div>
          )}

          {order.checkoutMethod === "transfer" && (
            <div data-help="orders-detail-proof" className="space-y-2">
              <p className={FORM_LABEL_CLS}>Transfer proof{proofs.length > 1 ? `s (${proofs.length})` : ""}</p>
              {order.deniedReason && order.status === "awaiting_payment" && (
                <p className="text-xs text-destructive">Last proof denied: {reasonWithNote(order.deniedReason, order.deniedNote)}</p>
              )}
              {proofs.length === 0 ? (
                <p className="rounded-xl border border-border bg-card p-3 text-sm text-muted-foreground">No payment proof sent yet.</p>
              ) : (
                proofs.map((p, i) => (
                  <div key={`${p.path}-${i}`} className="space-y-2 rounded-xl border border-border bg-card p-3">
                    <p className="text-xs text-muted-foreground">
                      {i === 0 ? "Latest" : "Earlier"}{p.sentAt ? ` · sent ${formatShopStamp(p.sentAt)}` : ""}
                    </p>
                    <PaymentProofThumbnail
                      url={p.path}
                      alt={`Payment proof for ${order.orderNumber}`}
                      onOpenImage={setLightboxSrc}
                      imageClassName={i === 0 ? "max-h-72" : "max-h-32"}
                      pdfFrameClassName={i === 0 ? "h-80" : "h-48"}
                    />
                  </div>
                ))
              )}
            </div>
          )}

          <div data-help="orders-detail-timeline" className="space-y-2">
            <p className={FORM_LABEL_CLS}>Timeline</p>
            <ol className="space-y-2 rounded-xl border border-border bg-card p-4">
              {order.events.map((e) => (
                <li key={e.id} className="flex gap-3 text-sm">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {shopOrderEventLabel(e.event)}
                      <span className="font-normal text-muted-foreground"> · {formatShopStamp(e.createdAt)}{e.actorName ? ` · ${e.actorName}` : ""}</span>
                    </p>
                    {e.note && e.event !== "proof_submitted" && <p className="break-words text-xs text-muted-foreground">{e.note}</p>}
                  </div>
                </li>
              ))}
              {order.events.length === 0 && <li className="text-sm text-muted-foreground">No steps recorded.</li>}
            </ol>
          </div>

          {step === "deny" && (
            <div className={REASON_BOX_CLS}>
              <p className={FORM_LABEL_CLS}>Deny this payment proof</p>
              <CancelReasonPicker
                context="payment_proof"
                value={reasonPick.pick}
                onChange={reasonPick.setPick}
                isAdmin={isAdmin}
                memberLine={MEMBER_SEES_REASON}
                helpPrefix="orders-deny"
                noteId="shop-order-deny-note"
              />
            </div>
          )}
          {step === "cancel" && (
            <div className={REASON_BOX_CLS}>
              <p className={FORM_LABEL_CLS}>Cancel this order</p>
              <CancelReasonPicker
                context="shop_order"
                value={reasonPick.pick}
                onChange={reasonPick.setPick}
                isAdmin={isAdmin}
                memberLine={order.isWalkIn ? null : MEMBER_SEES_REASON}
                helpPrefix="orders-cancel"
                noteId="shop-order-cancel-note"
              />
            </div>
          )}
          {step === "pickup" && (
            <div data-help="orders-pickup-method" className="space-y-2 rounded-xl border border-border bg-card p-4">
              <Label className={FORM_LABEL_CLS}>How did they pay? <span className="text-destructive">*</span></Label>
              <div className={cn(SEGMENTED_GROUP_CLS, "w-full sm:w-auto")}>
                {PAID_METHODS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPaidMethod(m)}
                    className={cn(SEGMENTED_ITEM_CLS, "flex-1 sm:flex-none", paidMethod === m ? "bg-accent text-background" : "text-muted-foreground hover:text-foreground")}
                  >
                    {SHOP_PAID_METHOD_LABELS[m]}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground">Take {formatIDR(order.totalAmount)}, then confirm.</p>
            </div>
          )}
          {step === "extend" && (
            <div data-help="orders-extend-days" className="space-y-1.5 rounded-xl border border-border bg-card p-4">
              <Label htmlFor="shop-order-extend" className={FORM_LABEL_CLS}>Extra days</Label>
              <Input
                id="shop-order-extend"
                type="number"
                inputMode="numeric"
                min={1}
                max={SHOP_MAX_EXTEND_DAYS}
                value={extraDays}
                onChange={(e) => setExtraDays(e.target.value)}
                className={cn(FORM_INPUT_CLS, "w-32")}
              />
              <p className="text-[11px] text-muted-foreground">
                1 to {SHOP_MAX_EXTEND_DAYS} days, counted from {order.expiresOn ? formatShopDay(order.expiresOn) : "today"} (or from today, if that has passed).
              </p>
            </div>
          )}
        </div>

        <DialogFooter className="flex shrink-0 flex-row flex-wrap items-center justify-end gap-2 border-t border-border/60 px-6 py-4">
          {step === "view" ? (
            <>
              <button type="button" disabled={busy} onClick={() => onOpenChange(false)} className={SECONDARY_BTN}>Close</button>
              {canStaffCancelShopOrder(order.status) && (
                <button type="button" data-help="orders-cancel" disabled={busy} onClick={() => setStep("cancel")} className={DESTRUCTIVE_BTN}>
                  <Ban className="h-4 w-4" /> Cancel Order
                </button>
              )}
              {canExtendShopOrder(order) && (
                <button type="button" data-help="orders-extend" disabled={busy} onClick={() => setStep("extend")} className={SECONDARY_BTN}>
                  <CalendarPlus className="h-4 w-4" /> Extend
                </button>
              )}
              {canReviewShopProof(order.status) && (
                <>
                  <button type="button" data-help="orders-deny" disabled={busy} onClick={() => setStep("deny")} className={DESTRUCTIVE_BTN}>
                    <XCircle className="h-4 w-4" /> Deny
                  </button>
                  <button type="button" data-help="orders-verify" disabled={busy} onClick={() => void verify()} className={PRIMARY_BTN}>
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />} Verify Payment
                  </button>
                </>
              )}
              {canMarkShopOrderReady(order.status) && (
                <button type="button" data-help="orders-ready" disabled={busy} onClick={() => void markReady()} className={canMarkShopOrderPickedUp(order) ? SECONDARY_BTN : PRIMARY_BTN}>
                  <PackageCheck className="h-4 w-4" /> Mark Ready
                </button>
              )}
              {canMarkShopOrderPickedUp(order) && (
                <button type="button" data-help="orders-picked-up" disabled={busy} onClick={() => void pickUp()} className={PRIMARY_BTN}>
                  <HandCoins className="h-4 w-4" /> Picked Up
                </button>
              )}
            </>
          ) : (
            <>
              <button type="button" disabled={busy} onClick={() => setStep("view")} className={SECONDARY_BTN}>Back</button>
              {step === "deny" && (
                <button
                  type="button"
                  data-help="orders-deny-confirm"
                  disabled={busy || !reasonValid}
                  onClick={deny}
                  className={DESTRUCTIVE_SOLID_BTN}
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />} Deny Proof
                </button>
              )}
              {step === "cancel" && (
                <button
                  type="button"
                  data-help="orders-cancel-confirm"
                  disabled={busy || !reasonValid}
                  onClick={cancel}
                  className={DESTRUCTIVE_SOLID_BTN}
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />} Cancel Order
                </button>
              )}
              {step === "pickup" && (
                <button
                  type="button"
                  data-help="orders-pickup-confirm"
                  disabled={busy || !paidMethod}
                  onClick={() => paidMethod && void run("Couldn't mark the order picked up", () => markShopOrderPickedUp(order.id, paidMethod), () => ({ title: "Order picked up", description: `Paid by ${SHOP_PAID_METHOD_LABELS[paidMethod]}.` }))}
                  className={PRIMARY_BTN}
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />} Paid & Picked Up
                </button>
              )}
              {step === "extend" && (
                <button
                  type="button"
                  data-help="orders-extend-confirm"
                  disabled={busy || !daysValid}
                  onClick={() => void run("Couldn't extend the deadline", () => extendShopOrder(order.id, days), (until) => ({
                    title: "Deadline extended",
                    description: `${order.orderNumber} now stays open until ${formatShopDay(until)}.`,
                  }))}
                  className={PRIMARY_BTN}
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />} Extend Deadline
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
