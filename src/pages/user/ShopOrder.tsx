import { useState } from "react";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { reasonWithNote } from "@/lib/cancelReasons";
import { useParams } from "react-router-dom";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { useInvalidateMemberShop, useMemberOrders } from "@/hooks/usePortalShop";
import { useAdminWhatsApp } from "@/hooks/useMembership";
import type { MemberShopOrder } from "@/services/shop/shopMemberData";
import { cancelShopOrder } from "@/services/shop/shopOrderService";
import {
  SHOP_CHECKOUT_METHOD_LABELS, SHOP_PAID_METHOD_LABELS, canMemberCancelShopOrder, canSubmitShopProof, groupShopOrderLines,
  memberShopCancelNote, memberShopEventLine, memberShopOrderNextStep, shopOrderErrorMessage, shopOrderStatusMeta,
} from "@/lib/shopOrderStatus";
import { variantLabel } from "@/lib/shopProducts";
import { formatIDR, todayJakartaYmd } from "@/lib/format";
import { dayMonthYear, jakartaTime, jakartaYmd } from "@/lib/portalFormat";
import { statusToneColor } from "@/lib/statusTone";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  Chip, Kicker, PButton, PortalDialog, PortalSheetDialog, PRIMARY_BTN, SECONDARY_BTN, Spinner,
} from "@/components/portal/PortalUI";
import { BankAccountRows } from "@/components/portal/BankAccounts";
import { DANGER_BTN } from "@/components/portal/BookingDialogs";
import { useOrderProofUpload } from "@/components/portal/ShopParts";
import { shopOrderPath } from "@/components/portal/portalRoutes";
import { useReadNotificationsLinkedTo } from "@/hooks/useMemberNotifications";

/**
 * One shop order - the member's receipt: what is in it at the
 * price paid, how it is paid, what happens next, and the status timeline from
 * `shop_order_events`. While it takes a payment it shows the academy's accounts and "Upload
 * payment proof"; until the payment is verified (transfer) or the order collected (desk) the
 * member can cancel it (`cancel_shop_order`). No PDF. Every order notice links here
 * (SQL `shop_order_link`).
 */

const stamp = (iso: string) => `${dayMonthYear(jakartaYmd(iso))} · ${jakartaTime(iso)}`;

function Items({ order }: { order: MemberShopOrder }) {
  return (
    <div className="flex flex-col">
      <Kicker>Items</Kicker>
      {groupShopOrderLines(order.lines).map(({ line, items }) => {
        const option = variantLabel(line.size, line.colour);
        return (
          <div key={line.id} className="flex items-start justify-between gap-3 border-b border-portal-line py-3">
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-[15px] font-semibold text-white">{line.productName}</span>
              <span className="text-[13px] text-portal-sub">
                {option ? `${option} · ` : ""}{line.quantity} × {formatIDR(line.unitPrice)}
              </span>
              {items.length > 0 && (
                <span className="text-[13px] leading-[1.5] text-portal-soft">
                  Includes {items.map((i) => {
                    const o = variantLabel(i.size, i.colour);
                    return `${i.quantity > 1 ? `${i.quantity}× ` : ""}${i.productName}${o ? ` (${o})` : ""}`;
                  }).join(", ")}
                </span>
              )}
            </span>
            <span className="whitespace-nowrap text-[15px] font-semibold text-white">{formatIDR(line.lineTotal)}</span>
          </div>
        );
      })}
      <div className="flex items-center justify-between gap-3 py-3">
        <span className="text-[16px] font-bold text-white">Total</span>
        <span className="text-[18px] font-bold text-white">{formatIDR(order.totalAmount)}</span>
      </div>
    </div>
  );
}

function Timeline({ order }: { order: MemberShopOrder }) {
  const steps = order.events
    .map((e) => ({ e, line: memberShopEventLine(e, order.checkoutMethod) }))
    .filter((s) => s.line);
  return (
    <div className="flex flex-col">
      <Kicker>Timeline</Kicker>
      <ol className="m-0 flex list-none flex-col p-0">
        {steps.map(({ e, line }, i) => (
          <li key={e.id} className="relative flex gap-3 pb-4 last:pb-0">
            {i < steps.length - 1 && <span aria-hidden className="absolute left-[5px] top-4 h-full w-px bg-portal-line" />}
            <span aria-hidden className="mt-1.5 h-[11px] w-[11px] flex-none rounded-full" style={{ background: i === steps.length - 1 ? "#8db097" : "#3a3a3a" }} />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-[15px] font-semibold text-white">{line!.label}</span>
              <span className="text-[13px] text-portal-sub">{stamp(e.createdAt)}</span>
              {line!.detail && <span className="break-words text-[14px] leading-[1.5] text-portal-soft">{line!.detail}</span>}
            </span>
          </li>
        ))}
        {steps.length === 0 && <li className="text-[15px] text-portal-sub">No steps recorded yet.</li>}
      </ol>
    </div>
  );
}

function CancelOrderDialog({ order, open, onOpenChange, desktop }: {
  order: MemberShopOrder;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  desktop: boolean;
}) {
  const invalidate = useInvalidateMemberShop();
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    setBusy(true);
    try {
      await cancelShopOrder(order.id);
      invalidate();
      toast({ title: "Order cancelled." });
      onOpenChange(false);
    } catch (e) {
      toast({ title: "Error", description: shopOrderErrorMessage(e, "Could not cancel the order. Please try again."), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };
  const close = (o: boolean) => !busy && onOpenChange(o);
  const note = memberShopCancelNote(order.status);
  if (desktop)
    return (
      <PortalDialog open={open} onOpenChange={close} width={440} label="Cancel order">
        <span className="text-[24px] font-bold">Cancel this order?</span>
        <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">{order.orderNumber} · {formatIDR(order.totalAmount)}. {note}</p>
        <div className="mt-1 flex justify-end gap-2.5">
          <PButton tier="secondary" disabled={busy} onClick={() => onOpenChange(false)} className={cn(SECONDARY_BTN, "min-h-12 px-5 text-[15px]")}>Keep order</PButton>
          <PButton tier="secondary" disabled={busy} aria-busy={busy} onClick={confirm} className={DANGER_BTN}>{busy ? "Cancelling…" : "Cancel order"}</PButton>
        </div>
      </PortalDialog>
    );
  return (
    <PortalSheetDialog
      open={open}
      onOpenChange={close}
      label="Cancel Order"
      actions={
        <>
          <PButton tier="secondary" disabled={busy} onClick={() => onOpenChange(false)} className="min-h-[52px] whitespace-nowrap rounded-xl border border-portal-edge bg-portal-card text-[16px] font-bold text-white">Keep Order</PButton>
          <PButton tier="primary" disabled={busy} aria-busy={busy} onClick={confirm} className="flex min-h-[52px] items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-portal-danger text-[16px] font-bold text-portal-bg disabled:opacity-50">
            {busy && <Spinner />}Cancel Order
          </PButton>
        </>
      }
    >
      <div className="mb-2.5 text-[24px] font-semibold leading-[1.2]">Cancel Order</div>
      <p className="m-0 mb-2.5 text-[16px] font-semibold leading-[1.5] text-white">{order.orderNumber}<br />{formatIDR(order.totalAmount)}</p>
      <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">{note}</p>
    </PortalSheetDialog>
  );
}

export default function ShopOrder() {
  const desktop = useIsPortalDesktop();
  const { id } = useParams();
  const ordersQ = useMemberOrders();
  const { data: orders = [], isPending } = ordersQ;
  const { data: whatsapp } = useAdminWhatsApp();
  const proof = useOrderProofUpload();
  const [cancelling, setCancelling] = useState(false);
  // The order's own page: opening it reads its updates (late pop-up).
  useReadNotificationsLinkedTo(id ? shopOrderPath(id) : undefined);
  if (loadFailed(ordersQ))
    return <PortalLoadFailed title="Couldn't load this order" safety={LOAD_SAFETY.shop} page="Order details" queries={[ordersQ]} />;
  if (isPending) return <PortalPageLoading />;
  const order = orders.find((o) => o.id === id);
  if (!order) return <p className="m-0 text-[16px] text-portal-sub">This order is not available.</p>;

  const waLink = whatsapp ? `https://wa.me/${String(whatsapp).replace(/\D/g, "")}` : "";
  const meta = shopOrderStatusMeta(order.status);
  const next = memberShopOrderNextStep(order, todayJakartaYmd(), dayMonthYear, formatIDR);
  const takesProof = order.checkoutMethod === "transfer" && canSubmitShopProof(order.status);
  const canCancel = canMemberCancelShopOrder(order);
  const rows: [string, string][] = [
    ["Order", order.orderNumber],
    ["Placed", dayMonthYear(jakartaYmd(order.createdAt))],
    ["Payment", SHOP_CHECKOUT_METHOD_LABELS[order.checkoutMethod] ?? order.checkoutMethod],
    ...(order.paidMethod ? [["Paid by", SHOP_PAID_METHOD_LABELS[order.paidMethod] ?? order.paidMethod] as [string, string]] : []),
    ["Pickup", "At the academy"],
  ];
  const btn = desktop ? "min-h-12 self-start px-6 text-[16px]" : "min-h-[52px] w-full text-[17px]";

  const header = (
    <div className="flex flex-wrap items-center gap-2">
      <span data-portal-title={desktop ? undefined : ""} className={cn("font-extrabold text-white", desktop ? "text-[30px]" : "text-[22px]")}>{order.orderNumber}</span>
      <Chip tone={meta.tone} shape="md" className="flex-none">{meta.label}</Chip>
    </div>
  );

  const status = (
    <>
      {next && <p className="m-0 text-[15px] leading-[1.5] text-portal-soft">{next}</p>}
      {order.status === "awaiting_payment" && order.deniedReason && (
        <div className="rounded-xl border p-4" style={{ borderColor: statusToneColor("error", 0.3), background: statusToneColor("error", 0.1) }}>
          <p className="m-0 text-[15px] font-bold" style={{ color: statusToneColor("error") }}>Payment proof not accepted</p>
          <p className="m-0 mt-1 text-[15px] leading-[1.5] text-white">{reasonWithNote(order.deniedReason, order.deniedNote)}</p>
          <p className="m-0 mt-1 text-[14px] text-portal-sub">Upload a new proof below.</p>
        </div>
      )}
    </>
  );

  const bank = takesProof && (
    <div className="flex flex-col gap-2">
      <Kicker>Transfer to</Kicker>
      <BankAccountRows waLink={waLink} />
    </div>
  );

  const uploadButton = takesProof && (
    <PButton tier="primary" disabled={proof.busyId === order.id} onClick={() => proof.pick(order.id)} className={cn(PRIMARY_BTN, btn)}>
      {proof.busyId === order.id ? "Uploading…" : "Upload payment proof"}
    </PButton>
  );

  const details = (
    <div className="border-t border-portal-line">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3 border-b border-portal-line py-[11px]">
          <span className="text-[15px] text-portal-sub">{k}</span>
          <span className="text-right text-[15px] font-semibold text-white">{v}</span>
        </div>
      ))}
    </div>
  );

  const cancelButton = canCancel && (
    <PButton tier="secondary" onClick={() => setCancelling(true)} className={cn("whitespace-nowrap rounded-xl border border-portal-edge font-bold text-portal-red", desktop ? "min-h-12 self-start bg-transparent px-5 text-[15px]" : "min-h-[52px] w-full bg-portal-card text-[16px]")}>
      {desktop ? "Cancel order" : "Cancel Order"}
    </PButton>
  );

  const dialog = <CancelOrderDialog order={order} open={cancelling} onOpenChange={setCancelling} desktop={desktop} />;

  if (desktop)
    return (
      <div className="grid items-start gap-6 animate-portal-in" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,380px),1fr))" }}>
        <section className="flex flex-col gap-4 rounded-xl border border-portal-line bg-portal-card p-6">
          {header}
          {status}
          {uploadButton}
          <Items order={order} />
          {details}
          {cancelButton}
        </section>
        <div className="flex flex-col gap-6">
          {bank && <section className="flex flex-col gap-3.5 rounded-xl border border-portal-line bg-portal-card p-6">{bank}</section>}
          <section className="flex flex-col gap-4 rounded-xl border border-portal-line bg-portal-card p-6"><Timeline order={order} /></section>
        </div>
        {proof.field}
        {dialog}
      </div>
    );

  return (
    <div className="flex flex-col gap-5 animate-portal-in">
      {header}
      {status}
      {bank}
      {uploadButton}
      <Items order={order} />
      {details}
      <Timeline order={order} />
      {cancelButton}
      {proof.field}
      {dialog}
    </div>
  );
}
