import { useEffect, useMemo, useState } from "react";
import { FRAME_CLS } from "@/lib/imageSpecs";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { useNavigate } from "react-router-dom";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { useAdminWhatsApp } from "@/hooks/useMembership";
import { useMemberOrders, useShopCatalogue } from "@/hooks/usePortalShop";
import {
  SHOP_TAB_ALL, bundleContentsLine, bundleSaveUpTo, inShopTab, optionAxes, productUnitsLeft, shopCardPrice, shopSaleBanner, shopStockLine, shopTabs,
  type ShopCatalogueProduct,
} from "@/lib/shopCatalogue";
import { isOpenShopOrder, shopOrdersHint } from "@/lib/shopOrderStatus";
import { saleCountdown } from "@/services/portal/shop";
import { isNewProduct } from "@/lib/merchNew";
import { formatIDR } from "@/lib/format";
import { statusToneColor } from "@/lib/statusTone";
import { cn } from "@/lib/utils";
import { RowChevron, PageTitle, SECONDARY_BTN, PButton } from "@/components/portal/PortalUI";
import { PORTAL_PATHS, shopProductPath } from "@/components/portal/portalRoutes";
import { CartButton, PriceLine, ProductImage } from "@/components/portal/ShopParts";

/**
 * Category tabs (All · Gi · Rashguard · Shorts · Accessories · Bundles - only those with something
 * in them), a cart button with its count, and a card per product: "from Rp X" (cheapest option in
 * stock), the sale, "Save up to Rp X" on a bundle, and the stock line. Reads `product_variants` /
 * `bundle_items` through `useShopCatalogue()`; the rules are in `src/lib/shopCatalogue.ts`.
 */

/** Re-render every minute, so a sale's countdown and its end are live. */
function useMinute() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

interface CardView {
  product: ShopCatalogueProduct;
  price: ReturnType<typeof shopCardPrice>;
  saveUpTo: number;
  stock: ReturnType<typeof shopStockLine>;
  isNew: boolean;
  subline: string;
}

function useShop() {
  const catalogueQ = useShopCatalogue();
  const { data: catalogue, isPending } = catalogueQ;
  const { data: orders = [] } = useMemberOrders();
  const nowMs = useMinute();
  const { data: whatsapp } = useAdminWhatsApp();
  const [tab, setTab] = useState(SHOP_TAB_ALL);
  const waLink = whatsapp
    ? `https://wa.me/${String(whatsapp).replace(/\D/g, "")}?text=${encodeURIComponent("Hi! I'd like to know when the Credence shop restocks.")}`
    : "";

  const list = catalogue?.list;
  const tabs = useMemo(() => shopTabs(list ?? []), [list]);
  const active = tabs.some((t) => t.key === tab) ? tab : SHOP_TAB_ALL;
  const cards = useMemo((): CardView[] => {
    if (!catalogue) return [];
    const now = new Date(nowMs);
    return catalogue.list
      .filter((p) => inShopTab(p, active))
      .map((p) => {
        const { sizes } = optionAxes(p.variants);
        return {
          product: p,
          price: shopCardPrice(p, catalogue, now),
          saveUpTo: p.isBundle ? bundleSaveUpTo(p, catalogue, now) : 0,
          stock: shopStockLine(productUnitsLeft(p, catalogue)),
          isNew: isNewProduct(p.createdAt, nowMs),
          subline: p.isBundle
            ? bundleContentsLine(p, catalogue)
            : sizes.length > 1 ? `Sizes ${sizes[0]}–${sizes[sizes.length - 1]}` : sizes.length === 1 ? `Size ${sizes[0]}` : "",
        };
      });
  }, [catalogue, active, nowMs]);

  const sale = useMemo(() => shopSaleBanner(list ?? [], new Date(nowMs)), [list, nowMs]);
  const fresh = (list ?? []).filter((p) => isNewProduct(p.createdAt, nowMs));
  const openOrders = orders.filter((o) => isOpenShopOrder(o.status)).length;

  return { isPending, queries: [catalogueQ], empty: !list?.length, tabs, active, setTab, cards, sale, fresh, orders, openOrders, waLink, nowMs };
}

function EmptyShop({ waLink, desktop }: { waLink: string; desktop: boolean }) {
  return (
    <div className={cn("flex flex-col items-start gap-3 rounded-xl border border-portal-edge bg-portal-card", desktop ? "p-6" : "px-4 py-6")}>
      <span className="text-[16px] font-bold text-white">Nothing in the shop right now</span>
      <span className="text-[15px] leading-[1.5] text-portal-sub">New gear is added by the academy. Ask the front desk what is coming.</span>
      {waLink && (
        <a href={waLink} target="_blank" rel="noopener noreferrer" className={cn(SECONDARY_BTN, "min-h-11 px-4 text-[15px] text-white no-underline hover:text-white")}>
          Ask on WhatsApp
        </a>
      )}
    </div>
  );
}

function Tabs({ tabs, active, onPick, sticky }: { tabs: { key: string; label: string }[]; active: string; onPick: (k: string) => void; sticky: boolean }) {
  if (tabs.length <= 2) return null;
  return (
    <div
      role="tablist"
      aria-label="Categories"
      className={cn(
        "portal-noscroll flex gap-2 overflow-x-auto",
        sticky ? "sticky top-[calc(72px+env(safe-area-inset-top))] z-[5] -mx-6 border-b border-portal-line bg-portal-bg px-6 py-2" : "flex-wrap",
      )}
    >
      {tabs.map((t) => {
        const on = active === t.key;
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onPick(t.key)}
            className="min-h-10 flex-none whitespace-nowrap rounded-full border px-4 text-[15px] font-semibold"
            style={{ borderColor: on ? "#8db097" : "#333333", background: on ? "#8db097" : "transparent", color: on ? "#0a0a0a" : "#ffffff" }}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

const cornerBadge = (c: CardView) =>
  c.price.salePercent != null ? `${c.price.salePercent}% off` : c.product.isBundle ? "Bundle" : c.isNew ? "New" : null;

function StockText({ stock }: { stock: CardView["stock"] }) {
  if (!stock) return <span className="text-[13px] text-portal-dim">In stock</span>;
  return (
    <span className="text-[13px] font-semibold" style={{ color: stock.tone === "few" ? statusToneColor("warning") : "#8a8a8a" }}>
      {stock.text}
    </span>
  );
}

function ShopDesktop() {
  const navigate = useNavigate();
  const s = useShop();
  if (loadFailed(s.queries))
    return <PortalLoadFailed title="Couldn't load the shop" safety={LOAD_SAFETY.shop} page="Academy Shop" queries={s.queries} />;
  if (s.isPending) return <PortalPageLoading />;
  return (
    <div className="flex flex-col gap-6 animate-portal-in">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <PageTitle desktop>Shop</PageTitle>
          <span className="text-[15px] text-portal-sub">Add to your cart, pay by transfer or at the front desk, and collect at the academy.</span>
        </div>
        <div className="flex items-center gap-3">
          <PButton tier="secondary" onClick={() => navigate(PORTAL_PATHS.orders)} className={cn(SECONDARY_BTN, "min-h-12 px-5 text-[15px]")}>
            My orders{s.openOrders ? ` · ${s.openOrders} open` : ""}
          </PButton>
          <CartButton />
        </div>
      </div>
      {s.empty ? (
        <EmptyShop waLink={s.waLink} desktop />
      ) : (
        <>
          <Tabs tabs={s.tabs} active={s.active} onPick={s.setTab} sticky={false} />
          <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(230px,1fr))]">
            {s.cards.map((c) => {
              const badge = cornerBadge(c);
              return (
                <button
                  key={c.product.id}
                  type="button"
                  data-tier="ghost"
                  onClick={() => navigate(shopProductPath(c.product.id))}
                  className="flex flex-col overflow-hidden rounded-xl border border-portal-line bg-portal-card p-0 text-left text-white transition-[transform,border-color] duration-150 hover:-translate-y-0.5 hover:border-portal-edge-hi"
                >
                  <div className={cn("relative bg-portal-raised", FRAME_CLS.product)}>
                    <ProductImage product={c.product} width={480} className={c.stock?.tone === "sold_out" ? "opacity-50" : undefined} />
                    {badge && (
                      <span
                        className="pointer-events-none absolute left-2.5 top-2.5 rounded-md px-2 py-0.5 text-[11px] font-extrabold tracking-[.04em] text-portal-bg"
                        style={{ background: c.price.salePercent != null ? "#8db097" : "#ffffff" }}
                      >
                        {badge}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-1 px-4 pb-4 pt-3.5">
                    <span className="text-[16px] font-semibold">{c.product.name}</span>
                    {c.subline && <span className="text-[13px] leading-[1.5] text-portal-sub">{c.subline}</span>}
                    <span className="mt-1"><PriceLine price={c.price.price} was={c.price.was} from={c.price.from} size="sm" /></span>
                    {c.saveUpTo > 0 && <span className="text-[13px] font-semibold text-portal-sage">Save up to {formatIDR(c.saveUpTo)}</span>}
                    <StockText stock={c.stock} />
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function ShopMobile() {
  const navigate = useNavigate();
  const s = useShop();
  if (loadFailed(s.queries))
    return <PortalLoadFailed title="Couldn't load the shop" safety={LOAD_SAFETY.shop} page="Academy Shop" queries={s.queries} />;
  if (s.isPending) return <PortalPageLoading />;
  return (
    <div className="flex flex-col gap-5 animate-portal-in">
      <div className="flex items-center justify-between gap-3">
        <PageTitle desktop={false}>Academy Shop</PageTitle>
        <CartButton />
      </div>
      <p className="-mt-2 mb-0 text-[16px] leading-[1.5] text-portal-sub">Add to your cart, pay by transfer or at the front desk, and collect at the academy.</p>
      <button type="button" onClick={() => navigate(PORTAL_PATHS.orders)} className="flex min-h-14 w-full items-center gap-3 rounded-none border-0 border-b border-portal-line bg-transparent px-0.5 py-3 text-left">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-none" aria-hidden><path d="M21 8 12 3 3 8v8l9 5 9-5z" /><path d="m3 8 9 5 9-5" /></svg>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[16px] font-bold text-white">My Orders</span>
          <span className="text-[14px] text-portal-sub">{shopOrdersHint(s.orders)}</span>
        </div>
        <RowChevron />
      </button>
      {s.sale ? (
        <div className="flex flex-col gap-3 rounded-xl border border-[rgba(141,176,151,.3)] bg-[rgba(141,176,151,.1)] px-3.5 py-3">
          <div className="flex items-center gap-3">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-none" aria-hidden><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z" /><path d="M7 7h.01" /></svg>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[16px] font-bold text-white">{s.sale.title}</span>
              <span className="text-[14px] text-portal-sub">{s.sale.line}</span>
            </div>
          </div>
          {s.sale.endsAt && (
            <div className="flex gap-2" aria-label="Sale ends in">
              {saleCountdown(s.sale.endsAt, s.nowMs).map((c) => (
                <span key={c.u} className="flex min-w-[64px] flex-col items-center rounded-lg bg-portal-bg px-2.5 py-1.5">
                  <span className="text-[18px] font-bold tabular-nums text-white">{c.v}</span>
                  <span className="text-[12px] text-portal-sub">{c.u}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      ) : (
        s.fresh.length > 0 && (
          <div className="flex items-center gap-3 rounded-xl border border-[rgba(141,176,151,.3)] bg-[rgba(141,176,151,.1)] px-3.5 py-3">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-none" aria-hidden><path d="M12 2v4M12 18v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M2 12h4M18 12h4M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8" /></svg>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[16px] font-bold text-white">New drop</span>
              <span className="text-[14px] text-portal-sub">{s.fresh.map((p) => p.name).join(", ")}</span>
            </div>
          </div>
        )
      )}
      {s.empty ? (
        <EmptyShop waLink={s.waLink} desktop={false} />
      ) : (
        <div className="flex flex-col">
          <Tabs tabs={s.tabs} active={s.active} onPick={s.setTab} sticky />
          {s.cards.map((c) => {
            const badge = cornerBadge(c);
            const open = () => navigate(shopProductPath(c.product.id));
            return (
              <div key={c.product.id} className="flex gap-3 border-b border-portal-line py-3.5">
                <button type="button" onClick={open} aria-label={c.product.name} className="relative h-28 w-28 flex-none overflow-hidden rounded-xl border-0 bg-portal-raised p-0">
                  <ProductImage product={c.product} width={240} className={c.stock?.tone === "sold_out" ? "opacity-50" : undefined} />
                  {badge && (
                    <span className={cn("pointer-events-none absolute left-0 top-0 rounded-br-lg px-2 py-[3px] text-[12px] font-bold text-portal-bg", c.price.salePercent != null ? "bg-portal-sage" : "bg-white")}>{badge}</span>
                  )}
                </button>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <button type="button" onClick={open} className="flex flex-col gap-0.5 border-0 bg-transparent p-0 text-left">
                    <span className="line-clamp-2 text-[16px] font-bold leading-[1.3] text-white">{c.product.name}</span>
                    {c.subline && <span className="line-clamp-2 text-[13px] leading-[1.35] text-portal-sub">{c.subline}</span>}
                  </button>
                  {c.saveUpTo > 0 && <span className="text-[13px] font-semibold text-portal-sage">Save up to {formatIDR(c.saveUpTo)}</span>}
                  <StockText stock={c.stock} />
                  <div className="mt-auto flex items-end justify-between gap-2">
                    <span className="flex min-w-0 flex-col">
                      {c.price.was != null && <span className="whitespace-nowrap text-[12px] text-portal-dim line-through">{formatIDR(c.price.was)}</span>}
                      <span className="whitespace-nowrap text-[17px] font-bold text-white">
                        {c.price.from && <span className="mr-1 text-[12px] font-semibold text-portal-sub">from</span>}
                        {formatIDR(c.price.price)}
                      </span>
                    </span>
                    <PButton tier="secondary" onClick={open} className="min-h-11 min-w-[72px] flex-none rounded-full border border-portal-sage bg-transparent px-4 text-[15px] font-bold text-portal-sage">
                      View
                    </PButton>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function MerchStore() {
  const desktop = useIsPortalDesktop();
  return desktop ? <ShopDesktop /> : <ShopMobile />;
}
