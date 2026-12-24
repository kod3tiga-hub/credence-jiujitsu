import { useCallback, useState } from "react";
import { FRAME_CLS } from "@/lib/imageSpecs";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { useAuthContext } from "@/contexts/AuthContext";
import { useMyStockRequests, useShopCart, useShopCatalogue } from "@/hooks/usePortalShop";
import { addCartLine, cartRoomFor, type ShopCartLine } from "@/lib/shopCart";
import {
  bundleItemChoices, bundlePickedSaving, bundleSaveUpTo, chooseColour, chooseSize, chosenVariant, initialChoice, optionAxes,
  shopCardPrice, variantPriceNow, type OptionChoice, type ShopCatalogue, type ShopCatalogueProduct, type ShopVariant,
} from "@/lib/shopCatalogue";
import { shopPriceNow, variantLabel } from "@/lib/shopProducts";
import { shopOrderErrorMessage } from "@/lib/shopOrderStatus";
import { removeShopStockNotice, requestShopStockNotice } from "@/services/shop/shopOrderService";
import { memberStockRequestsKey } from "@/services/shop/shopMemberData";
import { formatIDR } from "@/lib/format";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { StickyActionBar, PageTitle, PButton, PortalDialog, PRIMARY_BTN, SECONDARY_BTN } from "@/components/portal/PortalUI";
import { PORTAL_PATHS } from "@/components/portal/portalRoutes";
import { BottomSheet } from "@/components/portal/PortalMotion";
import {
  CartButton, OptionPicker, PriceLine, ProductImage, QuantityStepper, SizeGuideTable, StockNote,
} from "@/components/portal/ShopParts";

/**
 * One product or bundle. A product: size × colour options, each with its own price and stock; a
 * sold-out option offers "Notify me". A bundle: an option per item (unless the academy fixed it),
 * with the saving against buying the picks one by one updating live. "Add to cart" never asks for
 * more than is left next to what the cart already holds.
 */

export default function ShopProduct() {
  const { id } = useParams();
  const desktop = useIsPortalDesktop();
  const catalogueQ = useShopCatalogue();
  const { data: catalogue, isPending } = catalogueQ;
  // Before the redirect below: a failed load is not a product that no longer exists.
  if (loadFailed(catalogueQ))
    return <PortalLoadFailed title="Couldn't load this product" safety={LOAD_SAFETY.shop} page="Shop product" queries={[catalogueQ]} />;
  if (isPending) return <PortalPageLoading />;
  const product = catalogue?.list.find((p) => p.id === id);
  if (!catalogue || !product) return <Navigate to={PORTAL_PATHS.shop} replace />;
  return <ProductView key={product.id} product={product} catalogue={catalogue} desktop={desktop} />;
}

/** One option of a bundle item with nothing picked yet → its axes with a single value pre-chosen. */
const startingChoices = (product: ShopCatalogueProduct, catalogue: ShopCatalogue) =>
  Object.fromEntries(product.items.filter((i) => !i.fixedVariantId).map((i) => [i.id, initialChoice(bundleItemChoices(i, catalogue))]));

function useBuyState(product: ShopCatalogueProduct, catalogue: ShopCatalogue) {
  const { lines, update } = useShopCart();
  const [choice, setChoice] = useState<OptionChoice>(() => initialChoice(product.variants));
  const [itemChoices, setItemChoices] = useState<Record<string, OptionChoice>>(() => startingChoices(product, catalogue));
  const [qty, setQty] = useState(1);
  const now = new Date();

  const variant = product.isBundle ? null : chosenVariant(product.variants, choice);
  const pickedFor = (itemId: string) => {
    const item = product.items.find((i) => i.id === itemId);
    if (!item) return null;
    if (item.fixedVariantId) return catalogue.variants.get(item.fixedVariantId) ?? null;
    return chosenVariant(bundleItemChoices(item, catalogue), itemChoices[itemId] ?? { size: null, colour: null });
  };
  const picked = Object.fromEntries(product.items.map((i) => [i.id, pickedFor(i.id)?.id]));
  const allPicked = product.isBundle && product.items.every((i) => !!picked[i.id]);

  const line: ShopCartLine | null = product.isBundle
    ? allPicked
      ? {
          bundleId: product.id,
          quantity: 1,
          picks: product.items.filter((i) => !i.fixedVariantId).map((i) => ({ bundleItemId: i.id, variantId: picked[i.id] as string })),
        }
      : null
    : variant
      ? { variantId: variant.id, quantity: 1 }
      : null;

  const itemShort = product.isBundle && allPicked && product.items.some((i) => (catalogue.variants.get(picked[i.id] as string)?.stock ?? 0) < i.quantity);
  const soldOut = product.isBundle ? itemShort : !!variant && variant.stock <= 0;
  const room = line && !soldOut ? cartRoomFor(lines, line, catalogue) : 0;
  const q = Math.max(1, Math.min(qty, Math.max(1, room)));
  const unit = product.isBundle
    ? shopPriceNow(product.price, product.salePercent, product.saleEndsAt, now)
    : variant ? variantPriceNow(variant, catalogue, now) : null;

  const add = () => {
    if (!line || room <= 0) return false;
    update((current) => addCartLine(current, { ...line, quantity: q }));
    setQty(1);
    return true;
  };

  const { sizes, colours } = optionAxes(product.variants);
  const missing = product.isBundle
    ? "Pick every item"
    : sizes.length && !choice.size ? "Choose a size" : colours.length && !choice.colour ? "Choose a colour" : "Choose an option";
  // A bundle item with no option on sale at all can never be picked.
  const unpickable = product.isBundle && product.items.some((i) => bundleItemChoices(i, catalogue).length === 0);
  const label = unpickable
    ? "Sold out"
    : !line
    ? missing
    : soldOut ? "Sold out"
      : room <= 0 ? "All that is left is in your cart"
        : `Add to cart · ${formatIDR((unit ?? 0) * q)}`;

  return {
    choice,
    setSize: (s: string) => { setChoice((c) => chooseSize(product.variants, c, s)); setQty(1); },
    setColour: (c: string) => { setChoice((x) => chooseColour(product.variants, x, c)); setQty(1); },
    itemChoices,
    setItemSize: (itemId: string, variants: ShopVariant[], s: string) =>
      setItemChoices((all) => ({ ...all, [itemId]: chooseSize(variants, all[itemId] ?? { size: null, colour: null }, s) })),
    setItemColour: (itemId: string, variants: ShopVariant[], c: string) =>
      setItemChoices((all) => ({ ...all, [itemId]: chooseColour(variants, all[itemId] ?? { size: null, colour: null }, c) })),
    variant, picked, qty: q, setQty, room, soldOut, unit, ready: !!line && !soldOut && room > 0, label, add,
  };
}

/** "Notify me" on a sold-out option: one back-in-stock notice, which the member can take back before it is sent. */
function NotifyMe({ variant, product }: { variant: ShopVariant; product: ShopCatalogueProduct }) {
  const { user } = useAuthContext();
  const queryClient = useQueryClient();
  const { data: requested } = useMyStockRequests();
  const [busy, setBusy] = useState(false);
  const on = !!requested?.has(variant.id);
  const name = [product.name, variantLabel(variant.size, variant.colour)].filter(Boolean).join(" · ");

  const run = async () => {
    if (!user || busy) return;
    setBusy(true);
    try {
      if (on) await removeShopStockNotice(user.id, variant.id);
      else await requestShopStockNotice(variant.id);
      await queryClient.invalidateQueries({ queryKey: memberStockRequestsKey(user.id) });
      toast(on ? { title: "Request removed.", tone: "info" } : { title: "We’ll let you know when it’s back." });
    } catch (e) {
      toast({ title: "Error", description: shopOrderErrorMessage(e, "Could not save your request. Please try again."), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-portal-edge bg-portal-card p-4">
      <span className="text-[15px] leading-[1.5] text-portal-soft">
        {on ? `You’ll get one notification when ${name} is back in stock.` : `${name} is sold out. Get one notification when it is back.`}
      </span>
      <PButton tier="secondary" disabled={busy} onClick={run} className={cn(SECONDARY_BTN, "min-h-11 self-start px-4 text-[15px]")}>
        {busy ? "Saving…" : on ? "Remove request" : "Notify me"}
      </PButton>
    </div>
  );
}

function SizeGuideLink({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="min-h-9 border-0 bg-transparent p-0 text-[14px] font-bold text-portal-sage">
      Size guide
    </button>
  );
}

function BundleItems({ product, catalogue, buy, onGuide }: {
  product: ShopCatalogueProduct;
  catalogue: ShopCatalogue;
  buy: ReturnType<typeof useBuyState>;
  onGuide: (p: ShopCatalogueProduct) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <span className="text-[14px] font-bold text-white">What’s in the bundle</span>
      {product.items.map((item) => {
        const itemProduct = catalogue.products.get(item.productId);
        if (!itemProduct) return null;
        const options = bundleItemChoices(item, catalogue);
        const pick = buy.picked[item.id] ? catalogue.variants.get(buy.picked[item.id] as string) : undefined;
        const fixed = item.fixedVariantId ? catalogue.variants.get(item.fixedVariantId) : undefined;
        const out = pick && pick.stock < item.quantity;
        return (
          <div key={item.id} className="flex flex-col gap-3 rounded-xl border border-portal-line bg-portal-card p-3.5">
            <div className="flex items-center gap-3">
              <span className="h-14 w-14 flex-none overflow-hidden rounded-lg bg-portal-raised"><ProductImage product={itemProduct} width={160} /></span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[15px] font-bold text-white">{item.quantity > 1 ? `${item.quantity}× ` : ""}{itemProduct.name}</span>
                <span className="text-[13px] text-portal-sub">
                  {pick ? `${formatIDR(variantPriceNow(pick, catalogue) * item.quantity)} if bought alone` : "Choose an option"}
                </span>
              </span>
            </div>
            {fixed ? (
              <span className="text-[14px] text-portal-soft">{variantLabel(fixed.size, fixed.colour) || "One option"} · set by the academy</span>
            ) : optionAxes(options).sizes.length + optionAxes(options).colours.length > 0 ? (
              <OptionPicker
                variants={options}
                choice={buy.itemChoices[item.id] ?? { size: null, colour: null }}
                onSize={(s) => buy.setItemSize(item.id, options, s)}
                onColour={(c) => buy.setItemColour(item.id, options, c)}
                guide={optionAxes(options).sizes.length > 0 && itemProduct.category !== "accessories" ? <SizeGuideLink onOpen={() => onGuide(itemProduct)} /> : undefined}
              />
            ) : null}
            {out && <StockNote text={`${variantLabel(pick.size, pick.colour) || itemProduct.name} is sold out. Pick another option.`} few />}
          </div>
        );
      })}
    </div>
  );
}

function ProductView({ product, catalogue, desktop }: { product: ShopCatalogueProduct; catalogue: ShopCatalogue; desktop: boolean }) {
  const navigate = useNavigate();
  const buy = useBuyState(product, catalogue);
  const [img, setImg] = useState(0);
  const [guideFor, setGuideFor] = useState<ShopCatalogueProduct | null>(null);
  const closeGuide = useCallback(() => setGuideFor(null), []);
  const card = shopCardPrice(product, catalogue);
  const photos = product.images.slice(0, 4);
  const hasSizes = optionAxes(product.variants).sizes.length > 0 && product.category !== "accessories";

  // Live while the member picks: exact once every item has its option, "up to" before.
  const saving = (() => {
    if (!product.isBundle) return null;
    const exact = bundlePickedSaving(product, buy.picked, catalogue);
    if (exact != null) return exact > 0 ? `You save ${formatIDR(exact)} with these picks` : null;
    const upTo = bundleSaveUpTo(product, catalogue);
    return upTo > 0 ? `Save up to ${formatIDR(upTo)}` : null;
  })();

  const stockLine = (() => {
    if (product.isBundle || !buy.variant) return null;
    const n = buy.variant.stock;
    if (n <= 0) return null;
    return { text: n <= 3 ? `Only ${n} left` : "In stock", few: n <= 3 };
  })();

  const onAdd = () => {
    if (!buy.add()) return;
    toast({ title: "Added to your cart." });
  };

  // Price: the chosen option's, else the card's "from".
  const price = buy.unit != null
    ? { price: buy.unit, was: card.salePercent != null ? (product.isBundle ? product.price : buy.variant?.price ?? null) : null, from: false }
    : { price: card.price, was: card.was, from: card.from };

  const details = (
    <>
      <div className="flex flex-col gap-2">
        <PageTitle desktop={desktop}>{product.name}</PageTitle>
        <PriceLine price={price.price} was={price.was} from={price.from} salePercent={card.salePercent} size={desktop ? "lg" : "md"} />
        {saving && <span className="text-[15px] font-semibold text-portal-sage">{saving}</span>}
        {product.description && <p className="m-0 mt-1 text-[16px] leading-[1.55] text-portal-soft">{product.description}</p>}
      </div>
      {product.isBundle ? (
        <BundleItems product={product} catalogue={catalogue} buy={buy} onGuide={setGuideFor} />
      ) : (
        <OptionPicker
          variants={product.variants}
          choice={buy.choice}
          onSize={buy.setSize}
          onColour={buy.setColour}
          guide={hasSizes ? <SizeGuideLink onOpen={() => setGuideFor(product)} /> : undefined}
        />
      )}
      {stockLine && <StockNote text={stockLine.text} few={stockLine.few} />}
      {!product.isBundle && buy.variant && buy.variant.stock <= 0 && <NotifyMe variant={buy.variant} product={product} />}
      {buy.ready && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-[14px] font-bold text-white">Quantity</span>
          <QuantityStepper value={buy.qty} max={buy.room} onChange={buy.setQty} />
        </div>
      )}
    </>
  );

  const addButton = (
    <PButton
      tier={buy.ready ? "primary" : undefined}
      disabled={!buy.ready}
      onClick={onAdd}
      className={cn("min-h-[52px] w-full whitespace-nowrap rounded-xl border-0 px-6 text-[17px] font-bold", buy.ready ? PRIMARY_BTN : "")}
      style={buy.ready ? undefined : { background: "#1f1f1f", color: "#8a8a8a" }}
    >
      {buy.label}
    </PButton>
  );

  const guide = guideFor && (desktop ? (
    <PortalDialog open onOpenChange={(v) => !v && closeGuide()} label="Size guide" width={520} className="gap-4">
      <span className="text-[22px] font-semibold">Size guide · {guideFor.name}</span>
      <SizeGuideTable product={guideFor} enabled />
      <span className="text-[14px] text-portal-sub">Between sizes? Pick the larger one. Gi shrink slightly after the first wash.</span>
      <PButton tier="secondary" onClick={closeGuide} className={cn(SECONDARY_BTN, "min-h-11 self-end px-5 text-[15px]")}>Done</PButton>
    </PortalDialog>
  ) : (
    <BottomSheet open onClose={closeGuide} label="Size guide" zIndex={65} className="gap-4 px-6 pb-10 pt-5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[24px] font-semibold">Size Guide</span>
        <button type="button" onClick={closeGuide} className="min-h-11 bg-transparent px-1 text-[16px] font-bold text-portal-sage">Done</button>
      </div>
      <SizeGuideTable product={guideFor} enabled />
      <span className="text-[14px] text-portal-sub">Between sizes? Pick the larger one. Gi shrink slightly after the first wash.</span>
    </BottomSheet>
  ));

  if (desktop)
    return (
      <div className="flex flex-col gap-5 animate-portal-in">
        <div className="flex justify-end"><CartButton /></div>
        <div className="grid items-start gap-7 [grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr))]">
          <div className="flex flex-col gap-2">
            <div className={cn("relative overflow-hidden rounded-xl border border-portal-line bg-portal-raised", FRAME_CLS.product)}>
              <ProductImage product={product} index={img} width={900} />
            </div>
            {photos.length > 1 && (
              <div className="grid grid-cols-4 gap-2">
                {photos.map((_, n) => (
                  <button key={n} type="button" aria-label={`Photo ${n + 1}`} onClick={() => setImg(n)} className={cn("overflow-hidden rounded-md border-2 bg-portal-raised p-0", FRAME_CLS.product)} style={{ borderColor: img === n ? "#8db097" : "transparent" }}>
                    <ProductImage product={product} index={n} width={200} />
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex flex-col gap-[18px]">
            {details}
            {addButton}
            <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">
              Pay by transfer or at the front desk when you check out, then collect at the academy.{" "}
              <button type="button" onClick={() => navigate(PORTAL_PATHS.cart)} className="border-0 bg-transparent p-0 font-bold text-portal-sage">View cart</button>
            </p>
          </div>
        </div>
        {guide}
      </div>
    );

  return (
    <div className="flex flex-col gap-5 animate-portal-in">
      <div className="relative flex flex-col gap-2">
        <div className={cn("w-full overflow-hidden rounded-xl bg-portal-raised", FRAME_CLS.product)}><ProductImage product={product} index={img} width={800} /></div>
        <CartButton className="absolute right-3 top-3 border-white/15 bg-[rgba(10,10,10,.55)] backdrop-blur-sm" />
        {photos.length > 1 && (
          <div className="grid grid-cols-4 gap-2">
            {photos.map((_, n) => (
              <button key={n} type="button" aria-label={`Photo ${n + 1}`} onClick={() => setImg(n)} className={cn("overflow-hidden rounded-md border-2 bg-portal-raised p-0", FRAME_CLS.product)} style={{ borderColor: img === n ? "#8db097" : "transparent" }}>
                <ProductImage product={product} index={n} width={200} />
              </button>
            ))}
          </div>
        )}
      </div>
      {details}
      <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">Pay by transfer or at the front desk when you check out, then collect at the academy. There is no card payment in the app.</p>
      <StickyActionBar>{addButton}</StickyActionBar>
      {guide}
    </div>
  );
}
