import { StatusChip } from "@/components/shared/StatusChip";
import { FRAME_CLS } from "@/lib/imageSpecs";
import { statusToneColor } from "@/lib/statusTone";
import { useEffect, useState } from "react";
import { Check, MessageCircle, Plus } from "lucide-react";
import { formatIDR } from "@/lib/format";
import { getImageFallbackUrl, getOptimizedImageUrl } from "@/lib/imageDelivery";
import { stockStatus } from "@/lib/merchStock";
import {
  PUBLIC_ORDER_LABELS, SHOP_TAB_ALL, bundleContentsLine, bundleSaveUpTo, chooseColour, chooseSize, chosenVariant, colourState,
  inShopTab, initialChoice, optionAxes, productUnitsLeft, shopCardPrice, sizeState, variantPriceNow,
  type OptionChoice, type PublicOrderAction, type ShopCatalogue, type ShopCatalogueProduct, type ShopVariant,
} from "@/lib/shopCatalogue";
import { shopCategoryLabel, variantLabel } from "@/lib/shopProducts";
import { cn } from "@/lib/utils";
import { MobileChip, MobilePlainHero } from "../mobileUi";

const PERKS = ["Free pickup at the academy", "Member perks at checkout", "Order in the member app or on WhatsApp"];

const onImgError = (e: React.SyntheticEvent<HTMLImageElement>) => {
  const img = e.currentTarget;
  const fb = getImageFallbackUrl(img.src);
  if (fb !== img.src) img.src = fb;
};

const categoryOf = (p: ShopCatalogueProduct) => (p.isBundle ? "Bundle" : p.category ? shopCategoryLabel(p.category) : "Merch");

const OPTION_BTN = "h-11 min-w-[56px] rounded-xl border px-3.5 text-[13px] font-semibold transition-[background-color,color,transform] active:scale-[0.93]";

/**
 * `/merch` below `lg`: the shop's catalogue - category chips that dim the rest of a two-column
 * grid, and a bottom sheet per product with its options (size × colour) or what a bundle holds. It
 * shows, it does not sell: the sheet's button is **Sign in to order** (or opens the product in the
 * member shop), and the page owns where it goes.
 */
export default function MerchMobile({
  hero,
  catalogue,
  loading,
  tabs,
  orderAction,
  onOrder,
  onWhatsApp,
  onRestock,
  restockLabel = "Ask About Restock",
  onSizeGuide,
}: {
  hero: { heading_1?: string; heading_2?: string; subtitle?: string };
  catalogue: ShopCatalogue | undefined;
  loading: boolean;
  /** The member shop's tabs (`shopTabs()`). */
  tabs: { key: string; label: string }[];
  orderAction: PublicOrderAction;
  onOrder: (product: ShopCatalogueProduct) => void;
  onWhatsApp: (product: ShopCatalogueProduct, option: ShopVariant | null) => void;
  onRestock: () => void;
  /** Admin → Pages → Merch → Catalog. */
  restockLabel?: string;
  onSizeGuide: () => void;
}) {
  const [category, setCategory] = useState(SHOP_TAB_ALL);
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [lastId, setLastId] = useState<string | null>(null);
  const [choice, setChoice] = useState<OptionChoice>({ size: null, colour: null });
  const products = catalogue?.list ?? [];

  const open = (p: ShopCatalogueProduct) => {
    setSheetId(p.id);
    setLastId(p.id);
    setChoice(initialChoice(p.variants));
  };
  const close = () => setSheetId(null);

  useEffect(() => {
    if (!sheetId) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [sheetId]);

  const product = products.find((p) => p.id === (sheetId || lastId)) || null;
  const variants = product?.variants ?? [];
  const { sizes, colours } = optionAxes(variants);
  const variant = chosenVariant(variants, choice);
  const available = product && catalogue ? productUnitsLeft(product, catalogue) : 0;
  const status = stockStatus(variant ? variant.stock : available);
  const soldOut = available <= 0;
  const card = product && catalogue ? shopCardPrice(product, catalogue) : null;
  const price = variant && catalogue ? variantPriceNow(variant, catalogue) : card?.price ?? 0;
  const saveUpTo = product?.isBundle && catalogue ? bundleSaveUpTo(product, catalogue) : 0;
  const optionHint = sizes.length && colours.length ? "a size and colour" : sizes.length ? "a size" : "a colour";

  return (
    <div className="theme-dark bg-background text-white lg:hidden">
      <MobilePlainHero heading={hero.heading_1} accent={hero.heading_2} subtitle={hero.subtitle} />

      <section className="bg-background pb-10 pt-1">
        {tabs.length > 2 ? (
          <div className="scrollbar-hide flex gap-2 overflow-x-auto px-5 pb-4">
            {tabs.map((t) => (
              <MobileChip key={t.key} on={category === t.key} onClick={() => setCategory(t.key)}>
                {t.label}
              </MobileChip>
            ))}
          </div>
        ) : null}

        {loading ? (
          <div className="grid grid-cols-2 gap-2 px-4" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              // Not a photo frame: the loading block stands in for the whole card, photo and text.
              <div key={i} className="aspect-[3/4] animate-pulse rounded-[14px] bg-[#121212]" />
            ))}
          </div>
        ) : products.length > 0 && catalogue ? (
          <div className="grid grid-cols-2 gap-2 px-4">
            {products.map((p) => {
              const st = stockStatus(productUnitsLeft(p, catalogue));
              const price = shopCardPrice(p, catalogue);
              const dimmed = !inShopTab(p, category);
              const photo = p.images[0] || "";
              return (
                <div
                  key={p.id}
                  className={cn("overflow-hidden rounded-[14px] border border-[#262626] bg-[#121212] transition-opacity duration-200", dimmed && "opacity-20")}
                >
                  <button type="button" onClick={() => open(p)} className="block w-full text-left text-white active:bg-white/[0.04]">
                    <div className={cn("relative bg-[#161616]", FRAME_CLS.product)}>
                      {photo ? (
                        <img
                          src={getOptimizedImageUrl(photo, { width: 480, quality: 78, format: "webp" })}
                          alt={p.name}
                          loading="lazy"
                          decoding="async"
                          onError={onImgError}
                          className="h-full w-full object-cover"
                        />
                      ) : null}
                      <StatusChip tone={st.statusTone} size="overlay" className="absolute left-2 top-2 px-2 py-[3px] text-[11px] font-bold uppercase tracking-[0.12em]">
                        {st.label}
                      </StatusChip>
                    </div>
                    <div className="px-3 pb-3 pt-2.5">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">{categoryOf(p)}</p>
                      <p className="mt-1 truncate text-base font-bold">{p.name}</p>
                      <div className="mt-2 flex items-center justify-between gap-1.5">
                        <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-[13px] font-medium text-neutral-300">
                          <span>{price.from ? "from " : ""}{formatIDR(price.price)}</span>
                          {price.was ? <span className="text-[12px] text-white/45 line-through">{formatIDR(price.was)}</span> : null}
                        </span>
                        <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full border border-white/[0.16] text-accent">
                          <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
                        </span>
                      </div>
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="mx-5 rounded-[14px] border border-dashed border-[#333] px-4 py-8 text-center">
            <p className="text-base font-bold">The shop is empty</p>
            <p className="mt-1 text-[13px] leading-normal text-neutral-300">
              New drops are announced on WhatsApp — reach out and we will let you know the moment stock lands.
            </p>
            <button type="button" onClick={onRestock} className="mt-1.5 min-h-[44px] text-[13px] font-semibold text-accent">
              {restockLabel}
            </button>
          </div>
        )}
      </section>

      {/* Product sheet. z-50 on purpose: it sits later in the DOM than the header and the
          trial bar (also z-50), so it covers them, while the Size Guide dialog - portalled
          to the end of <body> at z-50 - still opens above it. */}
      <div
        onClick={close}
        className={cn("fixed inset-0 z-50 bg-black/60 transition-opacity duration-300", sheetId ? "opacity-100" : "pointer-events-none opacity-0")}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-hidden={!sheetId}
        aria-label={product?.name || "Product"}
        className={cn(
          "fixed inset-x-0 bottom-0 z-50 flex max-h-[88vh] flex-col rounded-t-3xl border-t border-[#333] bg-[#121212] text-white transition-transform duration-450 ease-sheet",
          sheetId ? "translate-y-0" : "translate-y-[105%]",
        )}
      >
        {product && catalogue ? (
          <>
            <div className="flex justify-center pb-1 pt-2.5" aria-hidden="true">
              <span className="h-1 w-10 rounded-full bg-[#444]" />
            </div>
            <div className="scrollbar-hide flex-1 overflow-y-auto px-5 pb-[max(28px,env(safe-area-inset-bottom))] pt-2">
              <div className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-3.5">
                <div className={cn("relative overflow-hidden rounded-xl bg-[#1a1a1a]", FRAME_CLS.product)}>
                  {product.images[0] ? (
                    <img
                      src={getOptimizedImageUrl(product.images[0], { width: 240, quality: 78, format: "webp" })}
                      alt={product.name}
                      onError={onImgError}
                      className="h-full w-full object-cover"
                    />
                  ) : null}
                </div>
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">
                    {categoryOf(product)}
                    <span className={status.className}>· {status.label}</span>
                  </p>
                  <h3 className="mt-1.5 font-display text-[32px] font-semibold leading-[0.95]">{product.name}</h3>
                  <p className="mt-2 text-base font-semibold">
                    {!variant && card?.from ? "from " : ""}
                    {formatIDR(price)}
                  </p>
                  {saveUpTo > 0 ? <p className="mt-1 text-[13px] font-medium text-accent">Save up to {formatIDR(saveUpTo)}</p> : null}
                </div>
              </div>

              {product.isBundle ? (
                <div className="mt-[22px]">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/60">In the set</p>
                  <p className="mt-2 text-[15px] leading-normal">{bundleContentsLine(product, catalogue)}</p>
                  <p className="mt-1.5 text-[13px] text-white/60">You pick each item&rsquo;s size when you order.</p>
                </div>
              ) : sizes.length || colours.length ? (
                <>
                  {sizes.length > 0 ? (
                    <>
                      <div className="mt-[22px] flex items-center justify-between">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/60">
                          {product.usesGiSizing ? "Select Cut" : "Select Size"}
                        </p>
                        <button type="button" onClick={onSizeGuide} className="text-[13px] font-medium text-accent">
                          Size Guide
                        </button>
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {sizes.map((label) => {
                          const out = sizeState(variants, label, choice.colour) !== "in_stock";
                          const on = choice.size === label;
                          return (
                            <button
                              key={label}
                              type="button"
                              disabled={out}
                              onClick={() => setChoice((c) => chooseSize(variants, c, label))}
                              aria-pressed={on}
                              className={cn(OPTION_BTN, on ? "border-white bg-white text-background" : "border-[#333] bg-transparent text-white", out && "line-through opacity-35")}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  ) : null}
                  {colours.length > 0 ? (
                    <>
                      <p className="mt-[18px] text-[11px] font-semibold uppercase tracking-[0.2em] text-white/60">Select Colour</p>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {colours.map((label) => {
                          const out = colourState(variants, label, choice.size) !== "in_stock";
                          const on = choice.colour === label;
                          return (
                            <button
                              key={label}
                              type="button"
                              disabled={out}
                              onClick={() => setChoice((c) => chooseColour(variants, c, label))}
                              aria-pressed={on}
                              className={cn(OPTION_BTN, on ? "border-white bg-white text-background" : "border-[#333] bg-transparent text-white", out && "line-through opacity-35")}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  ) : null}
                  <p className="mt-2 text-[13px]" style={{ color: variant ? statusToneColor(status.statusTone) : statusToneColor("info") }}>
                    {variant ? `Selected: ${variantLabel(variant.size, variant.colour)} · ${status.label}` : `Choose ${optionHint} to see its price and stock.`}
                  </p>
                </>
              ) : (
                <p className="mt-[22px] text-[13px] italic text-white/60">One size fits all.</p>
              )}

              <div className="mt-5">
                {soldOut ? (
                  <button
                    type="button"
                    onClick={() => onWhatsApp(product, variant)}
                    className="flex h-[54px] w-full items-center justify-center gap-2 rounded-xl border border-[#333] text-[13px] font-bold uppercase tracking-[0.04em] text-white"
                  >
                    {restockLabel}
                  </button>
                ) : orderAction === "none" ? (
                  <p className="text-[13px] text-white/60">Members order this from the member shop.</p>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOrder(product)}
                    className="flex h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-accent text-[13px] font-bold uppercase tracking-[0.04em] text-background transition-transform active:scale-[0.97]"
                  >
                    {PUBLIC_ORDER_LABELS[orderAction]}
                  </button>
                )}
              </div>
              {!soldOut ? (
                <button
                  type="button"
                  onClick={() => onWhatsApp(product, variant)}
                  className="mt-2 flex min-h-[44px] w-full items-center justify-center gap-2 text-[13px] font-medium text-white/70"
                >
                  <MessageCircle className="h-4 w-4 text-accent" />
                  Ask via WhatsApp
                </button>
              ) : null}

              <div className="mt-4 flex flex-col gap-2">
                {PERKS.map((perk) => (
                  <span key={perk} className="flex items-center gap-2 text-[13px] text-white/65">
                    <Check className="h-[13px] w-[13px] text-accent" strokeWidth={2.4} />
                    {perk}
                  </span>
                ))}
              </div>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
