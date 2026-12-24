import { StatusChip } from "@/components/shared/StatusChip";
import { FRAME_CLS } from "@/lib/imageSpecs";
import { STATUS_TONE_TEXT, type StatusTone } from "@/lib/statusTone";
import { Helmet } from "react-helmet-async";
import { isNewProduct } from "@/lib/merchNew";
import { useState, useMemo, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  ShoppingBag,
  MessageCircle,
  Package,
  Check,
  ChevronRight,
} from "lucide-react";
import { useAuthContext } from "@/contexts/AuthContext";
import { usePageSection } from "@/hooks/useContent";
import { useShopCatalogue } from "@/hooks/usePortalShop";
import { useAdminWhatsApp } from "@/hooks/useMembership";
import Footer from "@/components/Footer";
import { getOptimizedImageUrl, getImageFallbackUrl } from "@/lib/imageDelivery";
import HeroPhoto from "@/components/shared/HeroPhoto";
import { getSectionDefaults } from "@/lib/pageSectionDefaults";
import { SizeGuideDialog } from "@/components/merch/SizeGuideDialog";
import { formatIDR } from "@/lib/format";
import { stockStatus } from "@/lib/merchStock";
import {
  PUBLIC_ORDER_LABELS, SHOP_TAB_ALL, bundleContentsLine, bundleSaveUpTo, chooseColour, chooseSize, chosenVariant, colourState,
  inShopTab, initialChoice, isProductSoldOut, optionAxes, productUnitsLeft, publicOrderAction, shopCardPrice, shopTabs, sizeState,
  variantPriceNow, type OptionChoice, type ShopCatalogue, type ShopCatalogueProduct, type ShopVariant,
} from "@/lib/shopCatalogue";
import { shopCategoryLabel, variantLabel } from "@/lib/shopProducts";
import { shopProductPath } from "@/components/portal/portalRoutes";
import { cn } from "@/lib/utils";
import { MobileSwitch } from "@/components/mobile/mobileUi";
import MerchMobile from "@/components/mobile/pages/MerchMobile";
import { KICKER_CLS, PUBLIC_TYPE } from "@/lib/typeStyles";

/**
 * Public `/merch`: the shop's catalogue - `product_variants` / `bundle_items` through
 * `useShopCatalogue()`, the same rules as the member shop (`src/lib/shopCatalogue.ts`) - shown, not
 * sold. Ordering happens in the member shop's cart, so the buy panel offers **Sign in to order**
 * (or opens the product in the member shop for a signed-in member).
 */

/** Optional corner tag derived from real data (no fabricated "bestseller"). */
function productTag(p: ShopCatalogueProduct, catalogue: ShopCatalogue): { label: string; tone: StatusTone | "new" } | null {
  const units = productUnitsLeft(p, catalogue);
  // Sold out wins over every other tag - it is the one a shopper must not miss.
  if (units <= 0) return { label: "Sold Out", tone: "error" };
  const stock = stockStatus(units);
  if (stock.tone === "low") return { label: stock.label, tone: stock.statusTone };
  // A sale and "New" are not statuses, so they keep the brand sage.
  const price = shopCardPrice(p, catalogue);
  if (price.salePercent) return { label: `${price.salePercent}% Off`, tone: "new" };
  if (isNewProduct(p.createdAt)) return { label: "New Drop", tone: "new" };
  return null;
}

const categoryOf = (p: ShopCatalogueProduct) => (p.isBundle ? "Bundle" : p.category ? shopCategoryLabel(p.category) : "Gear");

const onImgError = (e: React.SyntheticEvent<HTMLImageElement>) => {
  const img = e.currentTarget;
  const fb = getImageFallbackUrl(img.src);
  if (fb !== img.src) img.src = fb;
};

export default function Merch() {
  const { data: heroData } = usePageSection("merch", "hero");
  const hero = { ...getSectionDefaults("merch", "hero"), ...heroData };
  const { data: catalogData } = usePageSection("merch", "catalog");
  const catalog = { ...getSectionDefaults("merch", "catalog"), ...catalogData };
  // The stored photo; HeroPhoto sizes it to the screen.
  const heroBg = String(hero.background_image_url || "").trim();

  const { data: catalogue, isPending: loading } = useShopCatalogue();
  const products = useMemo(() => catalogue?.list ?? [], [catalogue]);
  const [selectedCategory, setSelectedCategory] = useState(SHOP_TAB_ALL);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [choice, setChoice] = useState<OptionChoice>({ size: null, colour: null });
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);
  const { user, isAdmin, isModerator, isCoach } = useAuthContext();
  const navigate = useNavigate();
  const previewRef = useRef<HTMLElement>(null);
  // Never hardcode the number - it is admin-editable in Site Settings.
  const { data: whatsappNumber } = useAdminWhatsApp();
  const orderAction = publicOrderAction({ signedIn: !!user, isStaff: isAdmin || isModerator, isCoach });

  // The member shop's tabs, so only categories with something in them appear.
  const categories = useMemo(() => shopTabs(products), [products]);
  const categoryLabel = categories.find((c) => c.key === selectedCategory)?.label ?? "All";

  const filteredProducts = useMemo(
    () => products.filter((p) => inShopTab(p, selectedCategory)),
    [products, selectedCategory],
  );

  const activeProduct = useMemo(
    () => products.find((p) => p.id === selectedId) ?? null,
    [products, selectedId],
  );

  // Preview defaults to the first product.
  useEffect(() => {
    if (!selectedId && products.length > 0) {
      setSelectedId(products[0].id);
      setChoice(initialChoice(products[0].variants));
    }
  }, [products, selectedId]);

  const variants = activeProduct?.variants ?? [];
  const { sizes, colours } = optionAxes(variants);
  const variant = chosenVariant(variants, choice);
  const available = activeProduct && catalogue ? productUnitsLeft(activeProduct, catalogue) : 0;
  const shownStock = variant ? variant.stock : available;
  const cardPrice = activeProduct && catalogue ? shopCardPrice(activeProduct, catalogue) : null;
  const price = variant && catalogue ? variantPriceNow(variant, catalogue) : cardPrice?.price ?? 0;
  const wasPrice = variant ? (cardPrice?.salePercent ? variant.price : null) : cardPrice?.was ?? null;
  const fromPrice = !variant && !!cardPrice?.from;
  const saveUpTo = activeProduct?.isBundle && catalogue ? bundleSaveUpTo(activeProduct, catalogue) : 0;

  const images = activeProduct?.images ?? [];
  const totalImages = images.length;

  const selectProduct = (p: ShopCatalogueProduct) => {
    setSelectedId(p.id);
    setChoice(initialChoice(p.variants));
    setActiveImageIdx(0);
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      requestAnimationFrame(() =>
        previewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
      );
    }
  };

  // The option is passed in so the mobile product sheet can reuse this with its own state.
  const openWhatsApp = (product: ShopCatalogueProduct, option: ShopVariant | null) => {
    if (!whatsappNumber || !catalogue) return;
    const label = option ? variantLabel(option.size, option.colour) : "";
    const unit = option ? variantPriceNow(option, catalogue) : shopCardPrice(product, catalogue).price;
    const message = encodeURIComponent(
      `Hi! I'm interested in ordering:\n\n` +
        `Product: ${product.name}\n` +
        (label ? `Option: ${label}\n` : "") +
        `Price: ${formatIDR(unit)}\n\n` +
        `Please let me know the next steps!`,
    );
    window.open(`https://wa.me/${whatsappNumber}?text=${message}`, "_blank");
  };

  /** Restock enquiry - used by the empty-store and all-sold-out states, where there is no product to quote. */
  const askAboutRestock = () => {
    if (!whatsappNumber) return;
    const message = encodeURIComponent(
      `Hi! I'd like to know when the Credence shop restocks. Please let me know!`,
    );
    window.open(`https://wa.me/${whatsappNumber}?text=${message}`, "_blank");
  };

  // Orders are placed in the member shop (cart + checkout) - this page only sends the shopper
  // there: to sign in first, then straight to the product.
  const goOrder = (product: ShopCatalogueProduct) => {
    const to = shopProductPath(product.id);
    navigate(orderAction === "sign_in" ? `/auth?returnTo=${encodeURIComponent(to)}` : to);
  };

  const allSoldOut = !!catalogue && products.length > 0 && products.every((p) => isProductSoldOut(p, catalogue));

  const heroStats = [
    { value: String(products.length || "—"), label: "Pieces in the shop" },
    { value: "Member", label: "Perks at checkout" },
    { value: "Pickup", label: "At the academy" },
  ];

  const countLabel =
    selectedCategory === SHOP_TAB_ALL
      ? `${filteredProducts.length} item${filteredProducts.length === 1 ? "" : "s"} · restocked monthly`
      : `${filteredProducts.length} item${filteredProducts.length === 1 ? "" : "s"} in ${categoryLabel}`;

  const soldOut = available <= 0;
  const optionHint = sizes.length && colours.length ? "a size and colour" : sizes.length ? "a size" : "a colour";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Helmet>
        <title>Merch Store | Credence Jiu Jitsu</title>
        <meta name="description" content="Shop official Credence Jiu Jitsu merchandise — gi, rash guards, and training gear for BJJ practitioners." />
        <meta property="og:title" content="Merch Store | Credence Jiu Jitsu" />
        <meta property="og:description" content="Shop official Credence Jiu Jitsu merchandise — gi, rash guards, and training gear." />
        <link rel="canonical" href="https://www.credencejiujitsu.com/merch" />
      </Helmet>

      {/* Mobile design below lg; the desktop page (children) is untouched and shows from lg. */}
      <MobileSwitch
        mobile={
          <MerchMobile
            hero={hero}
            catalogue={catalogue}
            loading={loading}
            tabs={categories}
            orderAction={orderAction}
            onOrder={goOrder}
            onWhatsApp={openWhatsApp}
            onRestock={askAboutRestock}
            onSizeGuide={() => setSizeGuideOpen(true)}
            restockLabel={catalog.restock_label}
          />
        }
      >
      <main>
        {/* Hero - editorial banner */}
        <section
          data-cms-section="hero"
          className="relative flex min-h-[54vh] flex-col overflow-hidden border-b border-border bg-background"
        >
          {heroBg && (
            <HeroPhoto url={heroBg} desktopOnly className="absolute inset-0 h-full w-full object-cover bw-technical" />
          )}
          {/* Bottom-heavy scrim keeps the editorial copy readable over any photo */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-background/60 via-background/40 to-background" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-background/85 via-background/30 to-transparent" />

          {/* Corner ticks - signature technical motif */}
          <span aria-hidden="true" className="pointer-events-none absolute right-6 top-6 h-11 w-11 border-r-2 border-t-2 border-accent" />
          <span aria-hidden="true" className="pointer-events-none absolute bottom-6 left-6 h-11 w-11 border-b-2 border-l-2 border-border" />

          <div className="container-custom relative z-10 flex flex-1 flex-col justify-end pb-14 pt-28 md:pb-16 md:pt-32">
            <div className="mb-4 inline-flex items-center gap-3">
              <span className="h-0.5 w-7 bg-accent" />
              <span className={cn(KICKER_CLS, "text-accent")} data-cms-section="hero" data-cms-field="kicker">{hero.kicker}</span>
            </div>
            <h1 className={`font-display font-black uppercase leading-[0.82] tracking-[-0.01em] text-[clamp(46px,9vw,108px)] ${PUBLIC_TYPE.displayTitle}`}>
              <span data-cms-section="hero" data-cms-field="heading_1" className="block text-white">
                {hero.heading_1}
              </span>
              <span data-cms-section="hero" data-cms-field="heading_2" className="block text-accent">
                {hero.heading_2}
              </span>
            </h1>
            {hero.subtitle && (
              <p
                data-cms-section="hero"
                data-cms-field="subtitle"
                className="mt-4 max-w-[480px] text-[15px] leading-relaxed text-white/75"
              >
                {hero.subtitle}
              </p>
            )}
            <div className="mt-7 flex flex-wrap gap-8">
              {heroStats.map((s) => (
                <div key={s.label}>
                  <div className="font-display text-[clamp(22px,2.6vw,30px)] font-black leading-none text-white tabular-nums">
                    {s.value}
                  </div>
                  <div className="mt-1.5 text-[11px] uppercase tracking-[0.12em] text-white/55">{s.label}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-background pt-10 md:pt-14">
          <div className="container-custom">
            <div className="mb-7 flex flex-wrap items-end justify-between gap-4 md:mb-9">
              <div data-cms-section="catalog">
                <h2 className={`font-display text-[clamp(26px,3vw,38px)] font-black uppercase leading-[0.88] tracking-[-0.01em] ${PUBLIC_TYPE.blockTitle}`}>
                  <span className="text-foreground" data-cms-section="catalog" data-cms-field="heading_1">{catalog.heading_1}</span>{" "}
                  <span className="text-accent" data-cms-section="catalog" data-cms-field="heading_2">{catalog.heading_2}</span>
                </h2>
                <p className="mt-1 text-[13px] text-foreground/60">{countLabel}</p>
              </div>
              <div className="inline-flex flex-wrap gap-1.5 rounded-full border border-border bg-card p-1.5">
                {categories.map((cat) => {
                  const isActive = selectedCategory === cat.key;
                  return (
                    <button
                      key={cat.key}
                      type="button"
                      onClick={() => setSelectedCategory(cat.key)}
                      className={cn(
                        "rounded-full px-4 py-1.5 font-barlow text-xs font-bold uppercase tracking-[0.06em] transition-colors",
                        isActive
                          ? "bg-accent text-accent-foreground"
                          : "text-foreground/55 hover:text-accent",
                      )}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Everything is listed but nothing is buyable - say so before the shopper clicks through. */}
            {!loading && allSoldOut && (
              <div className="mb-6 flex flex-col gap-3 rounded-xl border border-destructive/30 bg-destructive/[0.06] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-display text-sm font-black uppercase tracking-wider text-destructive">
                    Everything Is Sold Out
                  </p>
                  <p className="mt-1 text-sm text-foreground/70">
                    Every item is currently out of stock. Ask us about the next restock.
                  </p>
                </div>
                {whatsappNumber && (
                  <button
                    type="button"
                    onClick={askAboutRestock}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent/90"
                  >
                    <MessageCircle className="h-4 w-4" /> <span data-cms-section="catalog" data-cms-field="restock_label">{catalog.restock_label}</span>
                  </button>
                )}
              </div>
            )}

            {loading ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {[...Array(6)].map((_, i) => (
                  <div key={i} className="overflow-hidden rounded-lg border border-border bg-card">
                    <div className={cn("animate-pulse bg-muted", FRAME_CLS.product)} />
                    <div className="space-y-3 p-4">
                      <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
                      <div className="h-4 w-3/4 animate-pulse rounded bg-muted" />
                      <div className="h-4 w-1/2 animate-pulse rounded bg-muted" />
                    </div>
                  </div>
                ))}
              </div>
            ) : products.length === 0 ? (
              /* Nothing in the store at all - every product deleted or deactivated. */
              <div className="py-16 text-center">
                <Package className="mx-auto mb-4 h-16 w-16 text-muted-foreground/40" />
                <h3 className="mb-2 font-display text-2xl font-black uppercase tracking-wider text-white">
                  The Shop Is Empty
                </h3>
                <p className="mx-auto mb-6 max-w-md text-foreground/70">
                  There are no items listed right now. New drops are announced on WhatsApp — reach
                  out and we will let you know the moment stock lands.
                </p>
                {whatsappNumber && (
                  <button
                    type="button"
                    onClick={askAboutRestock}
                    className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent/90"
                  >
                    <MessageCircle className="h-4 w-4" /> <span data-cms-section="catalog" data-cms-field="restock_label">{catalog.restock_label}</span>
                  </button>
                )}
              </div>
            ) : filteredProducts.length === 0 ? (
              /* Store has products, but none in the chosen category. */
              <div className="py-16 text-center">
                <Package className="mx-auto mb-4 h-16 w-16 text-muted-foreground/40" />
                <h3 className="mb-2 font-display text-2xl font-black uppercase tracking-wider text-white">
                  Nothing In This Category
                </h3>
                <p className="mx-auto mb-6 max-w-md text-foreground/70">
                  No items match the filter you picked. Try another category, or view everything.
                </p>
                <button
                  type="button"
                  onClick={() => setSelectedCategory(SHOP_TAB_ALL)}
                  className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-accent/50"
                >
                  Show All Products
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredProducts.map((product) => {
                  const cardImg = product.images?.[0] || "";
                  const optImg = cardImg ? getOptimizedImageUrl(cardImg, { width: 640, quality: 78, format: "webp" }) : "";
                  const cardImg2 = product.images?.[1] || "";
                  const optImg2 = cardImg2 ? getOptimizedImageUrl(cardImg2, { width: 640, quality: 78, format: "webp" }) : "";
                  const isSel = product.id === selectedId;
                  const tag = catalogue ? productTag(product, catalogue) : null;
                  const soldOut = !!catalogue && isProductSoldOut(product, catalogue);
                  const card = catalogue ? shopCardPrice(product, catalogue) : null;
                  return (
                    <article
                      key={product.id}
                      onClick={() => selectProduct(product)}
                      className={cn(
                        "group cursor-pointer overflow-hidden rounded-lg border bg-card transition-colors",
                        isSel
                          ? "border-accent shadow-lg shadow-accent/20"
                          : "border-border hover:border-accent/50",
                      )}
                    >
                      <div
                        className={cn(
                          "relative overflow-hidden border-b border-border bg-muted/40 transition-[filter,opacity]",
                          FRAME_CLS.product,
                          soldOut && "opacity-60 grayscale",
                        )}
                      >
                        {optImg ? (
                          <>
                            <img
                              src={optImg}
                              alt={product.name}
                              loading="lazy"
                              onError={onImgError}
                              className={cn(
                                "h-full w-full object-cover transition-[transform,opacity] duration-300 group-hover:scale-105",
                                optImg2 && "group-hover:opacity-0",
                              )}
                            />
                            {optImg2 && (
                              <img
                                src={optImg2}
                                alt={`${product.name} alternate view`}
                                loading="lazy"
                                onError={onImgError}
                                className="absolute inset-0 h-full w-full object-cover opacity-0 transition-[transform,opacity] duration-300 group-hover:scale-105 group-hover:opacity-100"
                              />
                            )}
                          </>
                        ) : (
                          <div className="flex h-full w-full items-center justify-center">
                            <ShoppingBag className="h-14 w-14 text-muted-foreground/25" />
                          </div>
                        )}
                        {tag && (tag.tone === "new" ? (
                          <span className="absolute left-3 top-3 z-[3] rounded-full bg-accent px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.12em] text-accent-foreground">
                            {tag.label}
                          </span>
                        ) : (
                          <StatusChip tone={tag.tone} size="overlay" className="absolute left-3 top-3 z-[3] px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.12em]">
                            {tag.label}
                          </StatusChip>
                        ))}
                        {isSel && (
                          <span className="absolute bottom-3 right-3 z-[3] inline-flex items-center gap-1.5 rounded-full bg-accent px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.1em] text-accent-foreground">
                            <Check className="h-3 w-3" strokeWidth={3} />
                            Previewing
                          </span>
                        )}
                      </div>
                      <div className="p-4">
                        <div className="mb-1 text-[9px] font-bold uppercase tracking-[0.16em] text-foreground/60">
                          {categoryOf(product)}
                        </div>
                        <h3 className="font-display text-lg font-extrabold uppercase leading-none tracking-[-0.01em] text-foreground line-clamp-1">
                          {product.name}
                        </h3>
                        <div className="mt-3.5 flex items-center justify-between gap-2">
                          <span className="flex items-baseline gap-2">
                            <span className="font-display text-xl font-black text-foreground tabular-nums">
                              {card?.from && <span className="mr-1 text-[11px] font-bold uppercase tracking-[0.06em] text-foreground/60">from</span>}
                              {formatIDR(card?.price ?? 0)}
                            </span>
                            {card?.was && <span className="text-xs text-foreground/50 line-through tabular-nums">{formatIDR(card.was)}</span>}
                          </span>
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-[0.06em]",
                              isSel ? "text-accent" : "text-foreground/55",
                            )}
                          >
                            {isSel ? "Previewing" : "Preview"}
                            <ChevronRight className="h-3.5 w-3.5" />
                          </span>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Product preview (inline, updates on card click) */}
        {activeProduct && (
          <section
            id="preview"
            ref={previewRef}
            className="scroll-mt-24 bg-background pb-20 pt-12 md:pb-28 md:pt-16"
          >
            <div className="container-custom">
              <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 md:mb-7">
                <span className="h-0.5 w-5 bg-accent" />
                <span className={cn(KICKER_CLS, "text-accent")} data-cms-section="catalog" data-cms-field="preview_kicker">{catalog.preview_kicker}</span>
                <span className="text-xs text-foreground/60">— pick any item above</span>
              </div>

              <div className="overflow-hidden rounded-lg border border-border bg-background">
                <div className="grid lg:grid-cols-[1.05fr_1fr]">
                  {/* LEFT - gallery */}
                  <div className="group relative border-b border-border p-5 md:p-7 lg:border-b-0 lg:border-r">
                    <span aria-hidden="true" className="pointer-events-none absolute left-4 top-4 z-[4] h-6 w-6 border-l-2 border-t-2 border-accent" />
                    <span aria-hidden="true" className="pointer-events-none absolute right-4 top-4 z-[4] h-6 w-6 border-r-2 border-t-2 border-border" />

                    <div className={cn("relative overflow-hidden rounded-lg border border-border bg-card", FRAME_CLS.product)}>
                      {totalImages > 0 ? (
                        images.map((src, i) => (
                          <img
                            key={i}
                            src={getOptimizedImageUrl(src, { width: 900, quality: 82, format: "webp" })}
                            alt={i === activeImageIdx ? activeProduct.name : ""}
                            aria-hidden={i !== activeImageIdx}
                            onError={onImgError}
                            className={cn(
                              "bw-technical-hover absolute inset-0 h-full w-full object-cover transition-opacity duration-300",
                              i === activeImageIdx ? "z-[2] opacity-100" : "z-[1] opacity-0",
                            )}
                          />
                        ))
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <ShoppingBag className="h-16 w-16 text-muted-foreground/25" />
                        </div>
                      )}
                      <StatusChip tone={stockStatus(shownStock).statusTone} size="overlay" className="absolute left-3.5 top-3.5 z-[5] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em]">
                        {stockStatus(shownStock).label}
                      </StatusChip>
                      {totalImages > 1 && (
                        <span className="absolute bottom-3.5 right-4 z-[5] font-display text-[10px] font-bold uppercase tracking-[0.18em] text-white/70 tabular-nums">
                          {String(activeImageIdx + 1).padStart(2, "0")} / {String(totalImages).padStart(2, "0")}
                        </span>
                      )}
                    </div>

                    {totalImages > 1 && (
                      <div className="mt-3 grid grid-cols-4 gap-2.5">
                        {images.map((src, i) => (
                          <button
                            key={i}
                            type="button"
                            aria-label={`View image ${i + 1} of ${totalImages}`}
                            onClick={() => setActiveImageIdx(i)}
                            className={cn(
                              "relative overflow-hidden rounded-lg bg-card transition-colors",
                              FRAME_CLS.product,
                              i === activeImageIdx ? "border-2 border-accent" : "border border-border hover:border-accent/50",
                            )}
                          >
                            <img
                              src={getOptimizedImageUrl(src, { width: 200, quality: 70, format: "webp" })}
                              alt=""
                              aria-hidden="true"
                              onError={onImgError}
                              className="h-full w-full object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* RIGHT - buy panel */}
                  <div className="flex flex-col p-6 md:p-9">
                    <div className="mb-3.5 flex items-center gap-2.5">
                      <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-foreground/60">
                        {categoryOf(activeProduct)}
                      </span>
                      <span className="h-[3px] w-[3px] rounded-full bg-foreground/40" />
                      <span className={cn("text-[11px] font-bold", stockStatus(shownStock).className)}>
                        {stockStatus(shownStock).label}
                      </span>
                    </div>

                    <h3 className={`font-display text-[clamp(26px,3vw,38px)] font-black uppercase leading-[0.88] tracking-[-0.01em] ${PUBLIC_TYPE.blockTitle}`}>
                      {activeProduct.name}
                    </h3>
                    {activeProduct.description && (
                      <p className="mt-3 max-w-[420px] text-sm leading-relaxed text-foreground/70">
                        {activeProduct.description}
                      </p>
                    )}

                    <div className="mt-5 flex flex-wrap items-end gap-2.5">
                      {fromPrice && <span className="mb-1.5 text-[13px] font-bold uppercase tracking-[0.06em] text-foreground/60">from</span>}
                      <span className={`font-display text-[clamp(30px,3.4vw,42px)] font-black leading-none tracking-[-0.02em] text-foreground tabular-nums ${PUBLIC_TYPE.figure}`}>
                        {formatIDR(price)}
                      </span>
                      {wasPrice && <span className="mb-1.5 text-[15px] text-foreground/50 line-through tabular-nums">{formatIDR(wasPrice)}</span>}
                      <span className="mb-1.5 text-[13px] text-foreground/60">{activeProduct.isBundle ? "/ set" : "/ each"}</span>
                    </div>
                    {saveUpTo > 0 && (
                      <p className="mt-2 text-[13px] font-semibold text-accent">Save up to {formatIDR(saveUpTo)} on the set</p>
                    )}

                    <div className="my-6 h-px bg-border" />

                    {/* Options (size × colour) - or what a bundle holds */}
                    {activeProduct.isBundle && catalogue ? (
                      <div className="mb-6">
                        <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-foreground/60">In the set</span>
                        <p className="mt-2 text-sm leading-relaxed text-foreground/85">{bundleContentsLine(activeProduct, catalogue)}</p>
                        <p className="mt-1.5 text-xs text-foreground/60">You pick each item&rsquo;s size when you order.</p>
                      </div>
                    ) : sizes.length || colours.length ? (
                      <div className="mb-6 flex flex-col gap-4">
                        {sizes.length > 0 && (
                          <div>
                            <div className="mb-2.5 flex items-center justify-between">
                              <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-foreground/60">
                                {activeProduct.usesGiSizing ? "Select Cut" : "Select Size"}
                              </span>
                              <button
                                type="button"
                                onClick={() => setSizeGuideOpen(true)}
                                className="text-[11px] font-bold uppercase tracking-[0.04em] text-accent hover:underline"
                              >
                                Size Guide
                              </button>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {sizes.map((sz) => {
                                const state = sizeState(variants, sz, choice.colour);
                                const active = choice.size === sz;
                                return (
                                  <button
                                    key={sz}
                                    type="button"
                                    disabled={state !== "in_stock"}
                                    aria-pressed={active}
                                    onClick={() => setChoice((c) => chooseSize(variants, c, sz))}
                                    className={cn(
                                      "h-11 min-w-[50px] rounded-lg px-3.5 font-display text-sm font-bold tracking-[0.02em] transition-colors",
                                      active
                                        ? "bg-accent text-accent-foreground"
                                        : state !== "in_stock"
                                          ? "cursor-not-allowed border border-border text-muted-foreground/40 line-through opacity-55"
                                          : "border border-border text-foreground/85 hover:border-accent",
                                    )}
                                  >
                                    {sz}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                        {colours.length > 0 && (
                          <div>
                            <span className="mb-2.5 block text-[10px] font-bold uppercase tracking-[0.16em] text-foreground/60">Select Colour</span>
                            <div className="flex flex-wrap gap-2">
                              {colours.map((col) => {
                                const state = colourState(variants, col, choice.size);
                                const active = choice.colour === col;
                                return (
                                  <button
                                    key={col}
                                    type="button"
                                    disabled={state !== "in_stock"}
                                    aria-pressed={active}
                                    onClick={() => setChoice((c) => chooseColour(variants, c, col))}
                                    className={cn(
                                      "h-11 rounded-lg px-3.5 font-display text-sm font-bold tracking-[0.02em] transition-colors",
                                      active
                                        ? "bg-accent text-accent-foreground"
                                        : state !== "in_stock"
                                          ? "cursor-not-allowed border border-border text-muted-foreground/40 line-through opacity-55"
                                          : "border border-border text-foreground/85 hover:border-accent",
                                    )}
                                  >
                                    {col}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                        <p className={cn("text-xs", variant ? stockStatus(variant.stock).className : STATUS_TONE_TEXT.info)}>
                          {variant
                            ? `Selected: ${variantLabel(variant.size, variant.colour)} · ${stockStatus(variant.stock).label}`
                            : `Choose ${optionHint} to see its price and stock.`}
                        </p>
                      </div>
                    ) : (
                      <p className="mb-6 text-sm italic text-foreground/60">One size fits all.</p>
                    )}

                    {/* Primary CTA - ordering happens in the member shop's cart */}
                    <div className="mt-auto">
                      {orderAction === "none" ? (
                        <p className="text-sm text-foreground/60">Members order this from the member shop.</p>
                      ) : (
                        <button
                          type="button"
                          onClick={() => goOrder(activeProduct)}
                          disabled={soldOut}
                          className={cn(
                            "flex h-[52px] w-full items-center justify-center gap-2.5 rounded-xl px-5 font-display text-sm font-black uppercase tracking-[0.04em] transition-colors",
                            soldOut
                              ? "cursor-not-allowed bg-muted text-muted-foreground"
                              : "bg-accent text-accent-foreground hover:bg-accent/90 shadow-lg shadow-accent/30",
                          )}
                        >
                          <ShoppingBag className="h-4 w-4" />
                          <span>{soldOut ? "Sold Out" : PUBLIC_ORDER_LABELS[orderAction]}</span>
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => openWhatsApp(activeProduct, variant)}
                      disabled={!whatsappNumber}
                      className="mt-3 flex h-11 items-center justify-center gap-2 rounded-xl border border-border bg-card text-sm font-semibold text-foreground transition-colors hover:border-accent/50 disabled:opacity-50 disabled:pointer-events-none"
                    >
                      <MessageCircle className="h-4 w-4" />
                      Ask via WhatsApp
                    </button>

                    <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2.5 border-t border-border pt-5">
                      {["Free pickup at the academy", "Member perks at checkout", "Order in the member app or on WhatsApp"].map(
                        (t) => (
                          <span key={t} className="inline-flex items-center gap-2 text-xs text-foreground/70">
                            <Check className="h-3.5 w-3.5 text-accent" strokeWidth={2.5} />
                            {t}
                          </span>
                        ),
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>
      </MobileSwitch>

      <SizeGuideDialog open={sizeGuideOpen} onOpenChange={setSizeGuideOpen} />
      <Footer />
    </div>
  );
}
