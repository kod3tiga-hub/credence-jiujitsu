import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { SHOP_CATALOGUE_KEY } from "@/services/shop/shopMemberData";
import { Filter, Package, RefreshCw, Search, Settings } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { StatBar } from "@/components/admin/StatBar";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import DeskSaleDialog from "@/components/admin/merch/DeskSaleDialog";
import ShopOrderDetailDialog from "@/components/admin/merch/ShopOrderDetailDialog";
import { deadlineText, formatShopDay } from "@/components/admin/merch/shopOrderFormat";
import ShopSettingsDialog from "@/components/admin/merch/ShopSettingsDialog";
import { CoachChip } from "@/components/shared/CoachChip";
import { BuyerName } from "@/components/admin/merch/BuyerName";
import { dialogOpenerProps } from "@/components/admin/RecordLink";
import { StatusChip } from "@/components/shared/StatusChip";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatIDR, ymdInJakarta } from "@/lib/format";
import { FORM_INPUT_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { variantLabel } from "@/lib/shopProducts";
import {
  SHOP_CHECKOUT_METHOD_LABELS,
  SHOP_ORDER_INBOX_FILTER_OPTIONS,
  SHOP_PAID_METHOD_LABELS,
  groupShopOrderLines,
  matchesShopOrderFilter,
  shopOrderFilterFromUrl,
  shopOrderStatusMeta,
  type ShopOrderFilter,
  type ShopOrderStatus,
} from "@/lib/shopOrderStatus";
import { cn } from "@/lib/utils";
import { ADMIN_SHOP_ORDERS_KEY, fetchAdminShopOrders, type AdminShopOrder } from "@/services/shop/shopOrderAdminData";

/**
 * Admin → Merch → **Orders** - the order inbox. Every shop order with its
 * lines, proofs and timeline; clicking one opens it with the next step the academy can take
 * (Verify / Deny / Mark Ready / Picked Up / Extend / Cancel Order), each one a database
 * function. **Desk Sale** records a sale paid on the spot; **Shop settings** holds the order
 * expiry and the unpaid-order limit. `?status=<filter>` opens it filtered, `?order=<id>` on one order.
 */

const NO_ORDERS: AdminShopOrder[] = [];
const digits = (v: string) => v.replace(/\D/g, "");

/** "2× Gi · A2, 1× Starter Bundle" - the top-level lines of an order. */
const itemsSummary = (order: AdminShopOrder) =>
  groupShopOrderLines(order.lines)
    .map(({ line }) => {
      const option = variantLabel(line.size, line.colour);
      return `${line.quantity}× ${line.productName}${option ? ` · ${option}` : ""}`;
    })
    .join(", ");

const paymentText = (order: AdminShopOrder) =>
  order.paidMethod
    ? `Paid · ${SHOP_PAID_METHOD_LABELS[order.paidMethod]}`
    : SHOP_CHECKOUT_METHOD_LABELS[order.checkoutMethod] ?? order.checkoutMethod;

function OrderStatus({ order }: { order: AdminShopOrder }) {
  const meta = shopOrderStatusMeta(order.status);
  const deadline = deadlineText(order);
  return (
    <div className="space-y-1">
      <StatusChip tone={meta.tone} data-help="orders-status-badge">{meta.label}</StatusChip>
      {deadline && <p className="text-[11px] text-muted-foreground">{deadline}</p>}
    </div>
  );
}

function Buyer({ order }: { order: AdminShopOrder }) {
  return (
    <div data-help-private className="min-w-0">
      <p className="flex items-center gap-2 truncate font-semibold">
        <BuyerName order={order} />
        {order.isCoach && <CoachChip />}
      </p>
      <p className="truncate text-xs text-muted-foreground">{order.isWalkIn ? "Walk-in" : order.buyerEmail}</p>
    </div>
  );
}

export default function MerchOrders() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  // `?status=<filter>` (Ask's Merch orders waiting: `staff_turn`) opens the inbox already filtered.
  const statusFromUrl = searchParams.get("status");
  const [statusFilter, setStatusFilter] = useState<ShopOrderFilter>(() => shopOrderFilterFromUrl(statusFromUrl));
  // Also when the inbox is already open (Ask opened on this page).
  useEffect(() => {
    if (statusFromUrl) setStatusFilter(shopOrderFilterFromUrl(statusFromUrl));
  }, [statusFromUrl]);
  const [search, setSearch] = useState("");
  // `?order=<id>` opens that order (adminShopOrderPath(), from the Revenue report's ledger).
  const [selectedId, setSelectedId] = useState<string | null>(() => searchParams.get("order"));
  const [deskSaleOpen, setDeskSaleOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const ordersQuery = useQuery({
    queryKey: [...ADMIN_SHOP_ORDERS_KEY],
    queryFn: fetchAdminShopOrders,
    staleTime: 0,
    // A member's proof or a new order shows within a minute while the page is open.
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data: orders = NO_ORDERS, isPending: isLoading, isFetching } = ordersQuery;

  /** An order step changes the order, its timeline and the stock of its items. */
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: [...ADMIN_SHOP_ORDERS_KEY] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "merch-products"] });
    void queryClient.invalidateQueries({ queryKey: [...SHOP_CATALOGUE_KEY] });
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qDigits = digits(search);
    return orders.filter((o) => {
      if (!matchesShopOrderFilter(o.status, statusFilter)) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.buyerName.toLowerCase().includes(q) ||
        o.buyerEmail.toLowerCase().includes(q) ||
        (qDigits.length > 0 && digits(o.buyerPhone).includes(qDigits)) ||
        o.lines.some((l) => l.productName.toLowerCase().includes(q))
      );
    });
  }, [orders, search, statusFilter]);

  const count = (s: ShopOrderStatus) => orders.filter((o) => o.status === s).length;
  const stat = (label: string, s: ShopOrderStatus) => ({
    label,
    value: count(s),
    tone: shopOrderStatusMeta(s).tone,
    onClick: () => setStatusFilter(statusFilter === s ? "all" : s),
    isActive: statusFilter === s,
  });

  const selected = orders.find((o) => o.id === selectedId) ?? null;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="MERCH ORDERS"
        subtitle="Check payments, hand orders over, and record sales made at the desk."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={refresh}
              disabled={isFetching}
              className="rounded-xl border border-border bg-card p-2 transition-colors hover:border-accent/50 disabled:pointer-events-none disabled:opacity-50"
              aria-label="Refresh"
            >
              <RefreshCw className={cn("h-4 w-4 text-foreground", isFetching && "animate-spin")} />
            </button>
            <button
              type="button"
              data-help="orders-settings"
              onClick={() => setSettingsOpen(true)}
              className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground transition-colors hover:border-accent/50"
            >
              <Settings className="h-4 w-4" />Shop Settings
            </button>
            <button
              type="button"
              data-help="orders-desk-sale"
              onClick={() => setDeskSaleOpen(true)}
              className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90"
            >
              <span className="text-xl leading-none">+</span>Desk Sale
            </button>
          </div>
        }
      />

      {/* A failed load is the recovery box, never zero counts and "No orders yet". */}
      {loadFailed(ordersQuery) ? (
        <AdminLoadFailed title="Couldn't load the orders" queries={[ordersQuery]} />
      ) : (<>
      <div data-help="orders-stats">
        <StatBar
          stats={[
            stat("WAITING FOR VERIFICATION", "waiting_verification"),
            stat("RESERVED", "reserved"),
            stat("AWAITING PAYMENT", "awaiting_payment"),
            stat("READY FOR PICKUP", "ready_for_pickup"),
            stat("PICKED UP", "picked_up"),
            { label: "ALL ORDERS", value: orders.length, onClick: () => setStatusFilter("all"), isActive: statusFilter === "all" },
          ]}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            data-help="orders-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Order number, buyer, phone or product"
            className={cn(FORM_INPUT_CLS, "pl-9")}
          />
        </div>
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as ShopOrderFilter)}>
          <SelectTrigger
            data-help="orders-status-filter"
            className={cn(FORM_SELECT_TRIGGER_CLS, "w-full sm:w-[220px]", statusFilter !== "all" && "border-accent bg-accent/5")}
          >
            <Filter className="mr-2 h-4 w-4" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SHOP_ORDER_INBOX_FILTER_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded bg-muted/30" />)}
          <AdminSlowLine />
        </div>
      ) : (
        <>
          <div data-help="orders-table" className="hidden overflow-hidden rounded-xl bg-muted/30 lg:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px]">
                <thead className="sticky top-0 z-10 bg-muted/50">
                  <tr className="border-b border-accent/20">
                    <th className="p-3 text-left text-xs font-black">Order</th>
                    <th className="p-3 text-left text-xs font-black">Buyer</th>
                    <th className="p-3 text-left text-xs font-black">Items</th>
                    <th className="p-3 text-left text-xs font-black">Total</th>
                    <th className="p-3 text-left text-xs font-black">Payment</th>
                    <th className="p-3 text-left text-xs font-black">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((o) => (
                    <tr
                      key={o.id}
                      data-help="orders-row"
                      onClick={() => setSelectedId(o.id)}
                      className="cursor-pointer border-b border-accent/10 hover:bg-accent/5"
                    >
                      <td className="whitespace-nowrap p-3 text-sm">
                        <p className="font-semibold">{o.orderNumber}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatShopDay(ymdInJakarta(o.createdAt))}{o.source === "desk_sale" ? " · Desk sale" : ""}
                        </p>
                      </td>
                      <td className="max-w-[220px] p-3 text-sm"><Buyer order={o} /></td>
                      <td className="max-w-[300px] p-3 text-sm text-foreground/80"><p className="line-clamp-2">{itemsSummary(o)}</p></td>
                      <td className="whitespace-nowrap p-3 text-sm font-bold text-accent">{formatIDR(o.totalAmount)}</td>
                      <td className="whitespace-nowrap p-3 text-sm text-muted-foreground">{paymentText(o)}</td>
                      <td className="p-3 text-sm"><OrderStatus order={o} /></td>
                    </tr>
                  ))}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-muted-foreground">
                        <Package className="mx-auto mb-4 h-12 w-12 opacity-50" />
                        <p>{orders.length === 0 ? "No orders yet" : "No orders match these filters"}</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div data-help="orders-table" className="space-y-2 lg:hidden">
            {filtered.length === 0 ? (
              <div className="rounded-xl border border-border bg-card py-12 text-center text-muted-foreground">
                <Package className="mx-auto mb-4 h-12 w-12 opacity-50" />
                <p>{orders.length === 0 ? "No orders yet" : "No orders match these filters"}</p>
              </div>
            ) : (
              filtered.map((o) => (
                <div
                  key={o.id}
                  data-help="orders-row"
                  {...dialogOpenerProps(() => setSelectedId(o.id))}
                  className="flex w-full cursor-pointer items-start gap-3 rounded-xl border border-border bg-card p-3 text-left transition-colors hover:border-accent/50"
                >
                  <div className="min-w-0 flex-1 space-y-1 text-sm">
                    <p className="text-xs font-semibold text-muted-foreground">
                      {o.orderNumber} · {formatShopDay(ymdInJakarta(o.createdAt))}{o.source === "desk_sale" ? " · Desk sale" : ""}
                    </p>
                    <Buyer order={o} />
                    <p className="line-clamp-2 text-xs text-foreground/80">{itemsSummary(o)}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                    <span className="text-sm font-bold text-accent">{formatIDR(o.totalAmount)}</span>
                    <OrderStatus order={o} />
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}
      </>)}

      <ShopOrderDetailDialog order={selected} onOpenChange={(o) => !o && setSelectedId(null)} onChanged={refresh} />
      <DeskSaleDialog open={deskSaleOpen} onOpenChange={setDeskSaleOpen} onRecorded={refresh} />
      <ShopSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  );
}
