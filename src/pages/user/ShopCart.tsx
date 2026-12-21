import { useRef, useState } from "react";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { useNavigate } from "react-router-dom";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { useAdminWhatsApp } from "@/hooks/useMembership";
import {
  orderProofProblem, useInvalidateMemberShop, useMemberOrders, useShopCart, useShopCatalogue, useShopRules,
} from "@/hooks/usePortalShop";
import {
  cartLineKey, cartLineMax, cartLineUnitPrice, cartLineUsesVariant, cartStockShortfall, cartTotal, isCartLineAvailable,
  removeCartLine, setCartLineQuantity, type ShopCartLine,
} from "@/lib/shopCart";
import type { ShopCatalogue, ShopCatalogueProduct } from "@/lib/shopCatalogue";
import { variantLabel } from "@/lib/shopProducts";
import {
  SERVER_SHOP_ORDER_MESSAGES, SHOP_CHECKOUT_METHOD_LABELS, countUnpaidShopOrders, outOfStockVariantId, shopOrderErrorMessage,
  type ShopCheckoutMethod,
} from "@/lib/shopOrderStatus";
import { placeShopOrder, submitShopOrderProof } from "@/services/shop/shopOrderService";
import { formatIDR } from "@/lib/format";
import { dayMonthYear } from "@/lib/portalFormat";
import { statusToneColor } from "@/lib/statusTone";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { BankAccountRows } from "@/components/portal/BankAccounts";
import { PageTitle, PButton, PRIMARY_BTN, SECONDARY_BTN, StickyActionBar } from "@/components/portal/PortalUI";
import { PORTAL_PATHS, shopOrderPath, shopProductPath } from "@/components/portal/portalRoutes";
import { ProductImage, QuantityStepper } from "@/components/portal/ShopParts";

/**
 * Cart and checkout. The cart is this browser's (`useShopCart()`); a line can never ask for more
 * than is left, a line no longer for sale is shown with Remove, and the member picks how to pay.
 * `place_shop_order` locks the price and holds the stock; a transfer order then asks for its proof
 * right here, a desk order is reserved for collection.
 */

const UNPAID_LIMIT_MESSAGE = SERVER_SHOP_ORDER_MESSAGES.find((m) => m.startsWith("You already have the most unpaid orders")) as string;

interface LineView {
  key: string;
  line: ShopCartLine;
  product: ShopCatalogueProduct | null;
  detail: string;
  unit: number | null;
  max: number;
  available: boolean;
  short: boolean;
}

function describeLine(line: ShopCartLine, catalogue: ShopCatalogue): { product: ShopCatalogueProduct | null; detail: string } {
  if ("bundleId" in line) {
    const bundle = catalogue.products.get(line.bundleId) ?? null;
    const detail = (bundle?.items ?? [])
      .map((item) => {
        const name = catalogue.products.get(item.productId)?.name ?? "Item";
        const variantId = item.fixedVariantId ?? line.picks.find((p) => p.bundleItemId === item.id)?.variantId;
        const v = variantId ? catalogue.variants.get(variantId) : undefined;
        const option = v ? variantLabel(v.size, v.colour) : "";
        return `${item.quantity > 1 ? `${item.quantity}× ` : ""}${name}${option ? ` · ${option}` : ""}`;
      })
      .join(", ");
    return { product: bundle, detail };
  }
  const v = catalogue.variants.get(line.variantId);
  return { product: v ? catalogue.products.get(v.productId) ?? null : null, detail: v ? variantLabel(v.size, v.colour) : "" };
}

export default function ShopCart() {
  const desktop = useIsPortalDesktop();
  const navigate = useNavigate();
  const catalogueQ = useShopCatalogue();
  const { data: catalogue, isPending, refetch } = catalogueQ;
  const { data: orders = [] } = useMemberOrders();
  const { data: rules } = useShopRules();
  const { lines, update } = useShopCart();
  const invalidate = useInvalidateMemberShop();
  const [method, setMethod] = useState<ShopCheckoutMethod | null>(null);
  const [busy, setBusy] = useState(false);
  const [refusedVariant, setRefusedVariant] = useState<string | null>(null);
  const [placed, setPlaced] = useState<{ id: string; method: ShopCheckoutMethod; total: number } | null>(null);

  if (placed) return <OrderPlaced {...placed} desktop={desktop} />;
  if (loadFailed(catalogueQ))
    return <PortalLoadFailed title="Couldn't load your cart" safety={LOAD_SAFETY.cart} page="Cart" queries={[catalogueQ]} />;
  if (isPending || !catalogue) return <PortalPageLoading />;

  const shortVariant = cartStockShortfall(lines, catalogue) ?? refusedVariant;
  const views: LineView[] = lines.map((line) => {
    const key = cartLineKey(line);
    const available = isCartLineAvailable(line, catalogue);
    return {
      key,
      line,
      ...describeLine(line, catalogue),
      unit: available ? cartLineUnitPrice(line, catalogue) : null,
      max: available ? cartLineMax(lines, key, catalogue) : 0,
      available,
      short: available && !!shortVariant && cartLineUsesVariant(line, shortVariant, catalogue),
    };
  });
  const sellable = views.filter((v) => v.available).map((v) => v.line);
  const total = cartTotal(sellable, catalogue);
  const unavailable = views.some((v) => !v.available);
  const short = views.some((v) => v.short);
  const atLimit = !!rules && countUnpaidShopOrders(orders) >= rules.maxUnpaidOrders;
  const blocker = !lines.length
    ? null
    : unavailable ? "Remove the items that are no longer for sale."
      : short ? "Lower the quantity marked below — there is not enough left."
        : atLimit ? UNPAID_LIMIT_MESSAGE
          : !method ? "Choose how you will pay." : null;
  const canPlace = !!lines.length && !blocker && !busy;

  const setQty = (key: string, n: number) => { setRefusedVariant(null); update((cur) => setCartLineQuantity(cur, key, n)); };
  const remove = (key: string) => { setRefusedVariant(null); update((cur) => removeCartLine(cur, key)); };

  const place = async () => {
    if (!canPlace || !method) return;
    setBusy(true);
    try {
      const id = await placeShopOrder(lines, method);
      update(() => []);
      invalidate();
      setPlaced({ id, method, total });
    } catch (e) {
      const variantId = outOfStockVariantId(e);
      if (variantId) {
        setRefusedVariant(variantId);
        void refetch();
      }
      toast({ title: "Error", description: shopOrderErrorMessage(e, "Could not place your order. Please try again."), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const methods: { value: ShopCheckoutMethod; line: string }[] = [
    { value: "transfer", line: `Transfer and upload the proof within ${rules?.transferExpiryDays ?? 3} days. We tell you when it is ready to collect.` },
    { value: "desk", line: `We set it aside. Pay and collect at the front desk within ${rules?.deskExpiryDays ?? 7} days.` },
  ];

  const lineList = (
    <div className="flex flex-col">
      {views.map((v) => (
        <div key={v.key} className="flex gap-3 border-b border-portal-line py-3.5 first:pt-0">
          <button
            type="button"
            onClick={() => v.product && navigate(shopProductPath(v.product.id))}
            aria-label={v.product?.name ?? "Item"}
            className="h-20 w-20 flex-none overflow-hidden rounded-xl border-0 bg-portal-raised p-0"
          >
            {v.product && <ProductImage product={v.product} width={200} className={v.available ? undefined : "opacity-40"} />}
          </button>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-[16px] font-bold leading-[1.3] text-white">{v.product?.name ?? "No longer for sale"}</span>
            {v.detail && <span className="text-[13px] leading-[1.4] text-portal-sub">{v.detail}</span>}
            {!v.available && <span className="text-[13px] font-semibold" style={{ color: statusToneColor("error") }}>No longer for sale</span>}
            {v.short && (
              <span className="text-[13px] font-semibold" style={{ color: statusToneColor("warning") }}>
                {v.max > 0 ? `Only ${v.max} left for this line` : "Sold out — remove it"}
              </span>
            )}
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
              {v.available ? (
                <QuantityStepper compact value={v.line.quantity} max={Math.max(v.max, v.short ? 0 : v.line.quantity)} onChange={(n) => setQty(v.key, n)} />
              ) : <span />}
              <span className="flex items-center gap-3">
                {v.unit != null && <span className="text-[16px] font-bold text-white">{formatIDR(v.unit * v.line.quantity)}</span>}
                <button type="button" onClick={() => remove(v.key)} className="min-h-10 border-0 bg-transparent px-1 text-[14px] font-bold text-portal-sub hover:text-white">Remove</button>
              </span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );

  const checkout = (
    <div className="flex flex-col gap-3">
      <span className="text-[14px] font-bold text-white">How will you pay?</span>
      <div role="radiogroup" aria-label="Payment method" className="flex flex-col gap-2">
        {methods.map((m) => {
          const on = method === m.value;
          return (
            <button
              key={m.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setMethod(m.value)}
              className="flex flex-col gap-1 rounded-xl border px-4 py-3 text-left"
              style={{ borderColor: on ? "#8db097" : "#333333", background: on ? "rgba(141,176,151,.12)" : "transparent" }}
            >
              <span className="text-[16px] font-bold text-white">{SHOP_CHECKOUT_METHOD_LABELS[m.value]}</span>
              <span className="text-[14px] leading-[1.45] text-portal-sub">{m.line}</span>
            </button>
          );
        })}
      </div>
      <div className="flex items-baseline justify-between gap-3 border-t border-portal-line pt-3">
        <span className="text-[15px] text-portal-sub">Total</span>
        <span className="text-[22px] font-extrabold text-white">{formatIDR(total)}</span>
      </div>
      {blocker && <span className="text-[14px] leading-[1.45]" style={{ color: statusToneColor("warning") }}>{blocker}</span>}
    </div>
  );

  const placeButton = (
    <PButton
      tier={canPlace ? "primary" : undefined}
      disabled={!canPlace}
      onClick={place}
      className={cn("min-h-[52px] w-full whitespace-nowrap rounded-xl border-0 px-6 text-[17px] font-bold", canPlace ? PRIMARY_BTN : "")}
      style={canPlace ? undefined : { background: "#1f1f1f", color: "#8a8a8a" }}
    >
      {busy ? "Placing order…" : `Place order · ${formatIDR(total)}`}
    </PButton>
  );

  const empty = (
    <div className={cn("flex flex-col items-start gap-3 rounded-xl border border-portal-edge bg-portal-card", desktop ? "p-6" : "px-4 py-6")}>
      <span className="text-[16px] font-bold text-white">Your cart is empty</span>
      <span className="text-[15px] leading-[1.5] text-portal-sub">Pick a size or a bundle in the Shop and add it here.</span>
      <PButton tier="secondary" onClick={() => navigate(PORTAL_PATHS.shop)} className={cn(SECONDARY_BTN, "min-h-11 px-4 text-[15px]")}>Go to Shop</PButton>
    </div>
  );

  if (desktop)
    return (
      <div className="flex flex-col gap-6 animate-portal-in">
        <PageTitle desktop>Cart</PageTitle>
        {!lines.length ? empty : (
          <div className="grid items-start gap-7 [grid-template-columns:minmax(0,1.4fr)_minmax(300px,1fr)]">
            <section className="rounded-xl border border-portal-line bg-portal-card p-5">{lineList}</section>
            <section className="flex flex-col gap-4 rounded-xl border border-portal-line bg-portal-card p-5">
              {checkout}
              {placeButton}
              <span className="text-[13px] leading-[1.5] text-portal-sub">Pickup at the academy only. The price is fixed when you place the order.</span>
            </section>
          </div>
        )}
      </div>
    );

  return (
    <div className="flex flex-col gap-5 animate-portal-in">
      <PageTitle desktop={false}>Cart</PageTitle>
      {!lines.length ? empty : (
        <>
          {lineList}
          {checkout}
          <span className="text-[13px] leading-[1.5] text-portal-sub">Pickup at the academy only. The price is fixed when you place the order.</span>
          <StickyActionBar>{placeButton}</StickyActionBar>
        </>
      )}
    </div>
  );
}

/** After checkout: how to pay (transfer: the accounts and the proof upload; desk: collect by the date). */
function OrderPlaced({ id, method, total, desktop }: { id: string; method: ShopCheckoutMethod; total: number; desktop: boolean }) {
  const navigate = useNavigate();
  const { data: orders = [] } = useMemberOrders();
  const { data: whatsapp } = useAdminWhatsApp();
  const invalidate = useInvalidateMemberShop();
  const order = orders.find((o) => o.id === id);
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const waLink = whatsapp ? `https://wa.me/${String(whatsapp).replace(/\D/g, "")}` : "";
  const by = order?.expiresOn ? dayMonthYear(order.expiresOn.slice(0, 10)) : null;

  const onFile = async (file: File | null) => {
    if (!file) return;
    const problem = orderProofProblem(file);
    if (problem) {
      toast({ title: "Error", description: problem, variant: "destructive" });
      return;
    }
    setUploading(true);
    try {
      await submitShopOrderProof(id, file);
      invalidate();
      toast({ title: "Payment proof sent. The academy will check it." });
      navigate(shopOrderPath(id));
    } catch (e) {
      toast({ title: "Error", description: shopOrderErrorMessage(e, "Could not send the payment proof. Please try again."), variant: "destructive" });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className={cn("flex flex-col gap-5 animate-portal-in", desktop ? "max-w-[560px]" : "pt-6")}>
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[rgba(141,176,151,.14)]">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M20 6 9 17l-5-5" /></svg>
      </span>
      <div className="flex flex-col gap-2">
        <PageTitle desktop={desktop}>{method === "transfer" ? "Order placed" : "Order reserved"}</PageTitle>
        <span className="text-[15px] text-portal-sub">{order ? `${order.orderNumber} · ` : ""}{formatIDR(order?.totalAmount ?? total)}</span>
        <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">
          {method === "transfer"
            ? `Transfer the total${by ? ` by ${by}` : ""} and upload your payment proof. The academy checks it and tells you when your order is ready to collect.`
            : `We have set it aside for you. Pay and collect it at the front desk${by ? ` by ${by}` : ""}.`}
        </p>
      </div>
      {method === "transfer" && <BankAccountRows compact waLink={waLink} />}
      <div className="flex flex-col gap-2">
        {method === "transfer" && (
          <>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" onChange={(e) => onFile(e.target.files?.[0] || null)} />
            <PButton tier="primary" disabled={uploading} onClick={() => fileRef.current?.click()} className={cn(PRIMARY_BTN, "min-h-[52px] w-full text-[17px]")}>
              {uploading ? "Uploading…" : "Upload payment proof"}
            </PButton>
          </>
        )}
        <PButton tier="secondary" onClick={() => navigate(shopOrderPath(id))} className={cn(SECONDARY_BTN, "min-h-[52px] w-full bg-portal-card text-[17px] font-bold")}>View Order</PButton>
        <button type="button" onClick={() => navigate(PORTAL_PATHS.shop)} className="min-h-11 border-0 bg-transparent text-[15px] font-bold text-portal-sage">Back to Shop</button>
      </div>
    </div>
  );
}
