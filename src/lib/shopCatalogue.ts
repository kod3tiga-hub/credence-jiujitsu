/**
 * The member shop's catalogue rules: what a card says
 * ("from Rp X", "Save up to Rp X", sold out), which options a picker offers, the bundle's live
 * saving and the category tabs. Prices go through `shopPriceNow` - the same rounding as SQL
 * `shop_price_now`, which `place_shop_order` charges - and stock is a variant's `stock`, which
 * open orders have already taken their units from.
 */

import type { CartBundleItem, CartCatalogue, CartProduct, CartVariant } from "@/lib/shopCart";
import { SHOP_CATEGORIES, saleIsOn, shopCategoryLabel, shopPriceNow } from "@/lib/shopProducts";

export interface ShopVariant extends CartVariant {
  size: string | null;
  colour: string | null;
  displayOrder: number;
}

export interface ShopCatalogueProduct extends CartProduct {
  name: string;
  description: string | null;
  category: string | null;
  images: string[];
  usesGiSizing: boolean;
  createdAt: string | null;
  /** Active options in the admin's order (a bundle has none of its own). */
  variants: ShopVariant[];
  items: CartBundleItem[];
}

export interface ShopCatalogue extends CartCatalogue {
  /** What the shop lists, in the admin's order: products with an option, bundles whose items are all on sale. */
  list: ShopCatalogueProduct[];
  products: Map<string, ShopCatalogueProduct>;
  variants: Map<string, ShopVariant>;
}

/** Builds the lookup maps and the list from the active products the member can see. */
export function buildShopCatalogue(products: ShopCatalogueProduct[]): ShopCatalogue {
  const byId = new Map(products.map((p) => [p.id, p]));
  const variants = new Map<string, ShopVariant>();
  for (const p of products) for (const v of p.variants) variants.set(v.id, v);
  const list = products.filter((p) =>
    p.isBundle ? p.items.length > 0 && p.items.every((i) => byId.has(i.productId)) : p.variants.length > 0,
  );
  return { list, products: byId, variants };
}

// Prices

/** What one unit of an option costs now (its product's sale applied). */
export function variantPriceNow(variant: ShopVariant, catalogue: ShopCatalogue, now = new Date()): number {
  const product = catalogue.products.get(variant.productId);
  return shopPriceNow(variant.price, product?.salePercent, product?.saleEndsAt, now);
}

/** The options a bundle item can take: its fixed one, else every option of its product. */
export function bundleItemChoices(item: CartBundleItem, catalogue: ShopCatalogue): ShopVariant[] {
  const options = catalogue.products.get(item.productId)?.variants ?? [];
  return item.fixedVariantId ? options.filter((v) => v.id === item.fixedVariantId) : options;
}

export interface ShopCardPrice {
  /** The price shown: the cheapest option in stock (any option when all are out), or the bundle's. */
  price: number;
  /** The same option's price before the sale, while one runs. */
  was: number | null;
  /** "from Rp X": the options in stock do not all cost the same. */
  from: boolean;
  /** The running sale, e.g. 15 (for "15% off"); null when none. */
  salePercent: number | null;
}

export function shopCardPrice(product: ShopCatalogueProduct, catalogue: ShopCatalogue, now = new Date()): ShopCardPrice {
  const salePercent = saleIsOn(product.salePercent, product.saleEndsAt, now) ? product.salePercent : null;
  if (product.isBundle) {
    const price = shopPriceNow(product.price, product.salePercent, product.saleEndsAt, now);
    return { price, was: salePercent ? product.price : null, from: false, salePercent };
  }
  const inStock = product.variants.filter((v) => v.stock > 0);
  const pool = inStock.length ? inStock : product.variants;
  const cheapest = pool.reduce((a, b) => (b.price < a.price ? b : a), pool[0]);
  const price = cheapest ? variantPriceNow(cheapest, catalogue, now) : 0;
  return {
    price,
    was: salePercent && cheapest ? cheapest.price : null,
    from: new Set(pool.map((v) => v.price)).size > 1,
    salePercent,
  };
}

/** Sum of the item prices bought one by one now, cheapest and dearest options in stock (null when an item has none). */
function bundleItemsRange(bundle: ShopCatalogueProduct, catalogue: ShopCatalogue, now: Date): { min: number; max: number } | null {
  let min = 0;
  let max = 0;
  for (const item of bundle.items) {
    const prices = bundleItemChoices(item, catalogue)
      .filter((v) => v.stock >= item.quantity)
      .map((v) => variantPriceNow(v, catalogue, now));
    if (!prices.length) return null;
    min += Math.min(...prices) * item.quantity;
    max += Math.max(...prices) * item.quantity;
  }
  return { min, max };
}

/** "Save up to Rp X" on a bundle's card: dearest picks bought one by one, less the bundle. 0 = no saving to show. */
export function bundleSaveUpTo(bundle: ShopCatalogueProduct, catalogue: ShopCatalogue, now = new Date()): number {
  const range = bundleItemsRange(bundle, catalogue, now);
  if (!range) return 0;
  return Math.max(0, range.max - shopPriceNow(bundle.price, bundle.salePercent, bundle.saleEndsAt, now));
}

/**
 * The live "Save Rp X" while the member picks: the picked options bought one by one, less the
 * bundle. Null until every item has its option (fixed or picked).
 */
export function bundlePickedSaving(
  bundle: ShopCatalogueProduct,
  picks: Record<string, string | undefined>,
  catalogue: ShopCatalogue,
  now = new Date(),
): number | null {
  let sum = 0;
  for (const item of bundle.items) {
    const variant = catalogue.variants.get(item.fixedVariantId ?? picks[item.id] ?? "");
    if (!variant) return null;
    sum += variantPriceNow(variant, catalogue, now) * item.quantity;
  }
  return Math.max(0, sum - shopPriceNow(bundle.price, bundle.salePercent, bundle.saleEndsAt, now));
}

export interface ShopSaleBanner {
  title: string;
  /** The names of the products on sale. */
  line: string;
  /** The soonest end among them; null when no running sale has an end. */
  endsAt: string | null;
}

/** "Member sale · up to 15% off" over the products whose sale runs now (Shop page and Home). */
export function shopSaleBanner(
  list: Pick<ShopCatalogueProduct, "name" | "salePercent" | "saleEndsAt">[],
  now = new Date(),
): ShopSaleBanner | null {
  const onSale = list.filter((p) => saleIsOn(p.salePercent, p.saleEndsAt, now));
  if (!onSale.length) return null;
  const best = Math.max(...onSale.map((p) => p.salePercent ?? 0));
  const ends = onSale.map((p) => p.saleEndsAt).filter((d): d is string => !!d).sort();
  return {
    title: `Member sale · ${onSale.length > 1 ? "up to " : ""}${best}% off`,
    line: onSale.map((p) => p.name).join(", "),
    endsAt: ends[0] ?? null,
  };
}

/** "Gi + Belt + 2× Rashguard": what a bundle holds. */
export function bundleContentsLine(bundle: Pick<ShopCatalogueProduct, "items">, catalogue: ShopCatalogue): string {
  return bundle.items
    .map((i) => `${i.quantity > 1 ? `${i.quantity}× ` : ""}${catalogue.products.get(i.productId)?.name ?? "Item"}`)
    .join(" + ");
}

// The public page

/**
 * What the public `/merch` page offers instead of a cart:
 * `sign_in` for a visitor, `order` (open the product in the member shop) for a member, and
 * `none` for staff and coaches - they do not order from the portal.
 */
export type PublicOrderAction = "sign_in" | "order" | "none";

export function publicOrderAction(viewer: { signedIn: boolean; isStaff: boolean; isCoach: boolean }): PublicOrderAction {
  if (!viewer.signedIn) return "sign_in";
  return viewer.isStaff || viewer.isCoach ? "none" : "order";
}

export const PUBLIC_ORDER_LABELS: Record<Exclude<PublicOrderAction, "none">, string> = {
  sign_in: "Sign in to order",
  order: "Order in the member shop",
};

// Stock

/** Units of a product left (all options); a bundle counts how many whole sets the stock still makes. */
export function productUnitsLeft(product: ShopCatalogueProduct, catalogue: ShopCatalogue): number {
  if (!product.isBundle) return product.variants.reduce((sum, v) => sum + Math.max(0, v.stock), 0);
  let sets = Infinity;
  for (const item of product.items) {
    const best = Math.max(0, ...bundleItemChoices(item, catalogue).map((v) => v.stock));
    sets = Math.min(sets, Math.floor(best / item.quantity));
  }
  return Number.isFinite(sets) ? sets : 0;
}

/** Sold out: no option in stock - for a bundle, one item has no option (or its fixed one) left. */
export const isProductSoldOut = (product: ShopCatalogueProduct, catalogue: ShopCatalogue) =>
  productUnitsLeft(product, catalogue) <= 0;

/** Few left at or below this many units (the list's amber "Only N left"). */
export const SHOP_FEW_LEFT = 3;

/** The card's stock line: "Sold out", "Only 2 left", or nothing when there is plenty. */
export function shopStockLine(units: number): { text: string; tone: "sold_out" | "few" } | null {
  if (units <= 0) return { text: "Sold out", tone: "sold_out" };
  if (units <= SHOP_FEW_LEFT) return { text: `Only ${units} left`, tone: "few" };
  return null;
}

// Picking an option

const norm = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();

/** The sizes and colours the options come in, in the admin's order (empty = the product has none). */
export function optionAxes(variants: ShopVariant[]): { sizes: string[]; colours: string[] } {
  const sorted = [...variants].sort((a, b) => a.displayOrder - b.displayOrder);
  const sizes: string[] = [];
  const colours: string[] = [];
  for (const v of sorted) {
    if (v.size && !sizes.some((s) => norm(s) === norm(v.size))) sizes.push(v.size);
    if (v.colour && !colours.some((c) => norm(c) === norm(v.colour))) colours.push(v.colour);
  }
  return { sizes, colours };
}

export interface OptionChoice {
  size: string | null;
  colour: string | null;
}

/** The option matching a choice, once every axis the product has is chosen. */
export function chosenVariant(variants: ShopVariant[], choice: OptionChoice): ShopVariant | null {
  const { sizes, colours } = optionAxes(variants);
  if (sizes.length && !choice.size) return null;
  if (colours.length && !choice.colour) return null;
  return (
    variants.find(
      (v) => (!sizes.length || norm(v.size) === norm(choice.size)) && (!colours.length || norm(v.colour) === norm(choice.colour)),
    ) ?? null
  );
}

/**
 * A size button's state with the colour chosen so far: `missing` = no option of that size
 * (in that colour), `sold_out` = every such option is out.
 */
export function sizeState(variants: ShopVariant[], size: string, colour: string | null): "in_stock" | "sold_out" | "missing" {
  const matches = variants.filter((v) => norm(v.size) === norm(size) && (!colour || norm(v.colour) === norm(colour)));
  if (!matches.length) return "missing";
  return matches.some((v) => v.stock > 0) ? "in_stock" : "sold_out";
}

/** A colour button's state with the size chosen so far. */
export function colourState(variants: ShopVariant[], colour: string, size: string | null): "in_stock" | "sold_out" | "missing" {
  const matches = variants.filter((v) => norm(v.colour) === norm(colour) && (!size || norm(v.size) === norm(size)));
  if (!matches.length) return "missing";
  return matches.some((v) => v.stock > 0) ? "in_stock" : "sold_out";
}

/** The choice a picker opens with: an axis with a single value is chosen for the member. */
export function initialChoice(variants: ShopVariant[]): OptionChoice {
  const { sizes, colours } = optionAxes(variants);
  return { size: sizes.length === 1 ? sizes[0] : null, colour: colours.length === 1 ? colours[0] : null };
}

/** Choosing a size keeps the colour only when that size comes in it (and vice versa). */
export function chooseSize(variants: ShopVariant[], choice: OptionChoice, size: string): OptionChoice {
  const keep = choice.colour && sizeState(variants, size, choice.colour) !== "missing";
  return { size, colour: keep ? choice.colour : optionAxes(variants).colours.length === 1 ? choice.colour : null };
}

export function chooseColour(variants: ShopVariant[], choice: OptionChoice, colour: string): OptionChoice {
  const keep = choice.size && colourState(variants, colour, choice.size) !== "missing";
  return { colour, size: keep ? choice.size : optionAxes(variants).sizes.length === 1 ? choice.size : null };
}

// Tabs

export const SHOP_TAB_ALL = "all";
export const SHOP_TAB_BUNDLES = "bundles";

/** The tab a product sits under: its category, or Bundles. */
export const shopTabOf = (product: Pick<ShopCatalogueProduct, "isBundle" | "category">) =>
  product.isBundle ? SHOP_TAB_BUNDLES : (product.category || "other").toLowerCase();

/**
 * The shop's tabs: All, then Gi · Rashguard · Shorts · Accessories · Bundles - only
 * those with something in them. An older category (the shirt's "apparel") gets its own
 * tab after the four, until the admin moves the product.
 */
export function shopTabs(list: Pick<ShopCatalogueProduct, "isBundle" | "category">[]): { key: string; label: string }[] {
  const present = new Set(list.map(shopTabOf));
  const known: string[] = SHOP_CATEGORIES.map((c) => c.value);
  const tabs = [{ key: SHOP_TAB_ALL, label: "All" }];
  for (const c of SHOP_CATEGORIES) if (present.has(c.value)) tabs.push({ key: c.value, label: c.label });
  for (const key of present) {
    if (key !== SHOP_TAB_BUNDLES && !known.includes(key)) tabs.push({ key, label: key === "other" ? "Other" : shopCategoryLabel(key) });
  }
  if (present.has(SHOP_TAB_BUNDLES)) tabs.push({ key: SHOP_TAB_BUNDLES, label: "Bundles" });
  return tabs;
}

export const inShopTab = (product: Pick<ShopCatalogueProduct, "isBundle" | "category">, tab: string) =>
  tab === SHOP_TAB_ALL || shopTabOf(product) === tab;
