import { Link, useNavigate } from "react-router-dom";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { reasonWithNote } from "@/lib/cancelReasons";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { useMemberOrders } from "@/hooks/usePortalShop";
import type { MemberShopOrder } from "@/services/shop/shopMemberData";
import {
  SHOP_CHECKOUT_METHOD_LABELS, canSubmitShopProof, groupShopOrderLines, shopDeadlineLeftLabel, shopOrderDeadline,
  shopOrderStatusMeta,
} from "@/lib/shopOrderStatus";
import { variantLabel } from "@/lib/shopProducts";
import { formatIDR, todayJakartaYmd } from "@/lib/format";
import { dayMonthYear, jakartaYmd } from "@/lib/portalFormat";
import { cn } from "@/lib/utils";
import { Chip, PageTitle, PButton, PRIMARY_BTN, SECONDARY_BTN } from "@/components/portal/PortalUI";
import { PORTAL_PATHS, shopOrderPath } from "@/components/portal/portalRoutes";
import { useOrderProofUpload } from "@/components/portal/ShopParts";

/**
 * Each order: its number, what is in it, the total, the status chip (`shopOrderStatusMeta`), the
 * deadline, a denial reason, and "Upload payment proof" while a transfer order awaits payment. The
  * card opens the order page (`ShopOrder.tsx`) with the timeline and the member's Cancel.
 */

const orderItems = (o: MemberShopOrder) =>
  groupShopOrderLines(o.lines)
    .map(({ line }) => {
      const option = variantLabel(line.size, line.colour);
      return `${line.quantity > 1 ? `${line.quantity}× ` : ""}${line.productName}${option ? ` (${option})` : ""}`;
    })
    .join(", ");

function EmptyOrders({ desktop }: { desktop: boolean }) {
  const navigate = useNavigate();
  return (
    <div className={cn("flex flex-col items-start gap-3 rounded-xl border border-portal-edge bg-portal-card", desktop ? "p-6" : "px-4 py-6")}>
      <span className="text-[16px] font-bold text-white">No orders yet</span>
      <span className="text-[15px] leading-[1.5] text-portal-sub">Gear you order in the Shop shows up here until you collect it.</span>
      <PButton tier="secondary" onClick={() => navigate(PORTAL_PATHS.shop)} className={cn(SECONDARY_BTN, "min-h-11 px-4 text-[15px]")}>Go to Shop</PButton>
    </div>
  );
}

function OrderCard({ o, desktop, proof }: { o: MemberShopOrder; desktop: boolean; proof: ReturnType<typeof useOrderProofUpload> }) {
  const meta = shopOrderStatusMeta(o.status);
  const deadline = shopOrderDeadline({ status: o.status, checkoutMethod: o.checkoutMethod, expiresOn: o.expiresOn }, todayJakartaYmd());
  const needsProof = o.checkoutMethod === "transfer" && canSubmitShopProof(o.status);
  return (
    <section className={cn("flex flex-col gap-3", desktop ? "rounded-xl border border-portal-line bg-portal-card p-6" : "border-t border-portal-line px-0.5 pt-4")}>
      <Link to={shopOrderPath(o.id)} className="group flex items-start justify-between gap-3 text-inherit no-underline">
        <span className="flex min-w-0 flex-col gap-1">
          <span className={cn("font-bold text-white group-hover:underline", desktop ? "text-[18px]" : "text-[16px]")}>{orderItems(o) || "Order"}</span>
          <span className="text-[13px] text-portal-sub">
            {o.orderNumber} · {dayMonthYear(jakartaYmd(o.createdAt))} · {SHOP_CHECKOUT_METHOD_LABELS[o.checkoutMethod] ?? o.checkoutMethod}
          </span>
        </span>
        <span className="flex flex-shrink-0 flex-col items-end gap-1.5">
          <span className="whitespace-nowrap text-[16px] font-semibold text-white">{formatIDR(o.totalAmount)}</span>
          <Chip tone={meta.tone} shape={desktop ? "full" : "md"}>{meta.label}</Chip>
        </span>
      </Link>
      {deadline && (
        <span className="text-[14px] text-portal-soft">
          {deadline.kind === "pay" ? "Pay" : "Collect"} by {dayMonthYear(deadline.date)} · {shopDeadlineLeftLabel(deadline.daysLeft)}
        </span>
      )}
      {o.status === "awaiting_payment" && o.deniedReason && (
        <span className="text-[14px] leading-[1.5] text-portal-soft">Your last proof was not accepted: {reasonWithNote(o.deniedReason, o.deniedNote)}</span>
      )}
      {needsProof && (
        <PButton tier="primary" disabled={proof.busyId === o.id} onClick={() => proof.pick(o.id)} className={cn(PRIMARY_BTN, "min-h-12 px-6", desktop ? "self-start text-[15px]" : "w-full text-[16px]")}>
          {proof.busyId === o.id ? "Uploading…" : "Upload payment proof"}
        </PButton>
      )}
    </section>
  );
}

export default function Orders() {
  const desktop = useIsPortalDesktop();
  const ordersQ = useMemberOrders();
  const { data: orders = [], isPending } = ordersQ;
  const proof = useOrderProofUpload();
  if (loadFailed(ordersQ))
    return <PortalLoadFailed title="Couldn't load your orders" safety={LOAD_SAFETY.shop} page="My Orders" queries={[ordersQ]} />;
  if (isPending) return <PortalPageLoading />;
  return (
    <div className={cn("flex flex-col animate-portal-in", desktop ? "gap-6" : "gap-5")}>
      <PageTitle desktop={desktop}>{desktop ? "My orders" : "My Orders"}</PageTitle>
      {orders.length === 0 ? (
        <EmptyOrders desktop={desktop} />
      ) : (
        <div className={cn("flex flex-col", desktop ? "gap-4" : "gap-3")}>
          {orders.map((o) => <OrderCard key={o.id} o={o} desktop={desktop} proof={proof} />)}
        </div>
      )}
      {orders.length > 0 && <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">Open an order to see its steps, or to cancel it.</p>}
      {proof.field}
    </div>
  );
}
