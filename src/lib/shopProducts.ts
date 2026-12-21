/**
 * Shop catalogue rules for the admin product & bundle editor.
 *
 * A product sells as size × colour **variants**, each with its own price and stock; a **bundle**
 * is built from real products (`bundle_items`) and has one price of its own. Both are saved by
 * the database function `save_shop_product`, which takes the stock as a change since the editor
 * opened, switches off a variant the editor left out, and keeps the older storefront columns in
 * step. These helpers are the pure
 * half: the variant grid the editor edits, prices, and the bundle saving.
 */

import type { StatusTone } from "@/lib/statusTone";

// Vocabulary

/** The shop's categories - the member shop's tabs, with Bundles = `is_bundle`. */
export const SHOP_CATEGORIES = [
  { value: "gi", label: "Gi" },
  { value: "rashguard", label: "Rashguard" },
  { value: "shorts", label: "Shorts" },
  { value: "accessories", label: "Accessories" },
] as const;

/** "Rashguard", or the stored word for an older category ("apparel" → "Apparel"). */
export function shopCategoryLabel(category: string | null | undefined): string {
  if (!category) return "No category";
  const known = SHOP_CATEGORIES.find((c) => c.value === category);
  return known ? known.label : category.charAt(0).toUpperCase() + category.slice(1);
}

export const STANDARD_SIZES = ["XS", "S", "M", "L", "XL", "XXL"] as const;
export const GI_SIZES = ["A0", "A1", "A2", "A3", "A4", "A5"] as const;

const KNOWN_SIZE_ORDER: readonly string[] = [...STANDARD_SIZES, ...GI_SIZES];

export const MAX_VARIANTS = 60;
export const MAX_BUNDLE_ITEMS = 10;
export const MAX_SIZE_LENGTH = 20;
export const MAX_COLOUR_LENGTH = 40;

/** "M · Black", "M", "Black", or "" for a product with one option. Mirrors SQL `shop_variant_label()`. */
export function variantLabel(size: string | null | undefined, colour: string | null | undefined): string {
  return [size?.trim(), colour?.trim()].filter(Boolean).join(" · ");
}

const same = (a: string | null | undefined, b: string | null | undefined) =>
  (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

// Prices

/** Whether a percentage sale is running now. Mirrors SQL `shop_price_now()`. */
export function saleIsOn(salePercent: number | null | undefined, saleEndsAt: string | null | undefined, now = new Date()): boolean {
  return salePercent != null && salePercent >= 1 && salePercent <= 99 && (!saleEndsAt || new Date(saleEndsAt) > now);
}

/** The price a buyer pays now: the base price minus a running sale, rounded to the rupiah. */
export function shopPriceNow(base: number, salePercent: number | null | undefined, saleEndsAt: string | null | undefined, now = new Date()): number {
  return saleIsOn(salePercent, saleEndsAt, now) ? Math.round((base * (100 - (salePercent as number))) / 100) : base;
}

/** Lowest and highest of a list of prices, or null for none. */
export function priceRange(prices: number[]): { min: number; max: number } | null {
  if (prices.length === 0) return null;
  return { min: Math.min(...prices), max: Math.max(...prices) };
}

// Stock

/**
 * The chip tone of a variant's stock (colour = who acts next, `src/lib/statusTone.ts`): sold out
 * is stopped (red), at or below the shared low-stock line the academy has to restock (amber).
 */
export function stockTone(stock: number, lowStockThreshold: number): StatusTone {
  if (stock <= 0) return "error";
  return stock <= lowStockThreshold ? "warning" : "neutral";
}

// The variant grid

/**
 * One row of the editor's variant table. `id` is the saved variant (null = new); `stockSeen` is
 * its stock when the editor opened, so the save adds only the change the admin typed.
 */
export interface VariantDraft {
  key: string;
  id: string | null;
  size: string | null;
  colour: string | null;
  price: number | null;
  stock: number;
  stockSeen: number | null;
}

let draftKeySeq = 0;
const newKey = () => `v${++draftKeySeq}`;

export function newVariantDraft(size: string | null, colour: string | null, price: number | null): VariantDraft {
  return { key: newKey(), id: null, size, colour, price, stock: 0, stockSeen: null };
}

/** The editor's rows for a saved product (its active variants), or one blank option for a new one. */
export function draftsFromVariants(
  variants: { id: string; size: string | null; colour: string | null; price: number; stock: number; is_active: boolean; display_order: number }[],
): VariantDraft[] {
  const active = variants.filter((v) => v.is_active).sort((a, b) => a.display_order - b.display_order);
  if (active.length === 0) return [newVariantDraft(null, null, null)];
  return sortDrafts(
    active.map((v) => ({
      key: newKey(),
      id: v.id,
      size: v.size,
      colour: v.colour,
      price: Number(v.price),
      stock: v.stock,
      stockSeen: v.stock,
    })),
  );
}

/** Sizes in table order. */
export function draftSizes(rows: VariantDraft[]): string[] {
  const out: string[] = [];
  for (const r of rows) if (r.size && !out.some((s) => same(s, r.size))) out.push(r.size);
  return out;
}

/** Colours in the order they were added. */
export function draftColours(rows: VariantDraft[]): string[] {
  const out: string[] = [];
  for (const r of rows) if (r.colour && !out.some((c) => same(c, r.colour))) out.push(r.colour);
  return out;
}

/** Known sizes in their natural order (XS…XXL, A0…A5), any other size after them as added. */
export function sortDrafts(rows: VariantDraft[]): VariantDraft[] {
  const colours = draftColours(rows);
  const others = draftSizes(rows).filter((s) => !KNOWN_SIZE_ORDER.includes(s.toUpperCase()));
  const sizeRank = (s: string | null) => {
    if (!s) return -1;
    const known = KNOWN_SIZE_ORDER.indexOf(s.toUpperCase());
    return known >= 0 ? known : KNOWN_SIZE_ORDER.length + others.findIndex((o) => same(o, s));
  };
  const colourRank = (c: string | null) => (c ? colours.findIndex((x) => same(x, c)) : -1);
  return [...rows].sort((a, b) => sizeRank(a.size) - sizeRank(b.size) || colourRank(a.colour) - colourRank(b.colour));
}

/**
 * Adds a size. The first size goes onto the rows already there (a one-option product becomes
 * size S); a later size adds one row per colour. `price` fills the new rows.
 */
export function addSize(rows: VariantDraft[], size: string, price: number | null): VariantDraft[] {
  const value = size.trim();
  if (!value || draftSizes(rows).some((s) => same(s, value))) return rows;
  if (draftSizes(rows).length === 0) return sortDrafts(rows.map((r) => ({ ...r, size: value })));
  const colours = draftColours(rows);
  const added = (colours.length ? colours : [null]).map((c) => newVariantDraft(value, c, price));
  return sortDrafts([...rows, ...added]);
}

/** Takes a size out. The last size is only cleared from its rows (one row per colour stays). */
export function removeSize(rows: VariantDraft[], size: string): VariantDraft[] {
  if (draftSizes(rows).length > 1) return rows.filter((r) => !same(r.size, size));
  return collapse(rows.map((r) => (same(r.size, size) ? { ...r, size: null } : r)));
}

/** Adds a colour: the first goes onto the rows already there, a later one adds one row per size. */
export function addColour(rows: VariantDraft[], colour: string, price: number | null): VariantDraft[] {
  const value = colour.trim();
  if (!value || draftColours(rows).some((c) => same(c, value))) return rows;
  if (draftColours(rows).length === 0) return sortDrafts(rows.map((r) => ({ ...r, colour: value })));
  const sizes = draftSizes(rows);
  const added = (sizes.length ? sizes : [null]).map((s) => newVariantDraft(s, value, price));
  return sortDrafts([...rows, ...added]);
}

/** Takes a colour out. The last colour is only cleared from its rows (one row per size stays). */
export function removeColour(rows: VariantDraft[], colour: string): VariantDraft[] {
  if (draftColours(rows).length > 1) return rows.filter((r) => !same(r.colour, colour));
  return collapse(rows.map((r) => (same(r.colour, colour) ? { ...r, colour: null } : r)));
}

/** Clears every size (switching between standard and Gi sizes). */
export function clearSizes(rows: VariantDraft[]): VariantDraft[] {
  return draftSizes(rows).reduce((acc, s) => removeSize(acc, s), rows);
}

/** One row per size × colour: when two rows became the same option, the first one stays. */
function collapse(rows: VariantDraft[]): VariantDraft[] {
  const out: VariantDraft[] = [];
  for (const r of rows) if (!out.some((o) => same(o.size, r.size) && same(o.colour, r.colour))) out.push(r);
  return sortDrafts(out);
}

/** Removes one row (an option not sold, e.g. Black in A0). A product always keeps one row. */
export function removeDraft(rows: VariantDraft[], key: string): VariantDraft[] {
  return rows.length <= 1 ? rows : rows.filter((r) => r.key !== key);
}

/** The size × colour pairs of the grid that have no row - offered back as "add" chips. */
export function missingCombos(rows: VariantDraft[]): { size: string | null; colour: string | null }[] {
  const sizes = draftSizes(rows);
  const colours = draftColours(rows);
  if (sizes.length === 0 || colours.length === 0) return [];
  const out: { size: string | null; colour: string | null }[] = [];
  for (const s of sizes) for (const c of colours) if (!rows.some((r) => same(r.size, s) && same(r.colour, c))) out.push({ size: s, colour: c });
  return out;
}

export function addCombo(rows: VariantDraft[], size: string | null, colour: string | null, price: number | null): VariantDraft[] {
  if (rows.some((r) => same(r.size, size) && same(r.colour, colour))) return rows;
  return sortDrafts([...rows, newVariantDraft(size, colour, price)]);
}

/** Whether every row has the same price (the editor then opens with "Same price for all" on). */
export function allSamePrice(rows: VariantDraft[]): boolean {
  return rows.every((r) => r.price === rows[0]?.price);
}

/** The `p_variants` JSON of `save_shop_product`; with `sharedPrice` every row gets that price. */
export function toVariantsPayload(rows: VariantDraft[], sharedPrice: number | null) {
  return rows.map((r) => ({
    id: r.id,
    size: r.size,
    colour: r.colour,
    price: sharedPrice ?? r.price,
    stock: r.stock,
    stock_seen: r.stockSeen,
  }));
}

/** First problem the admin can fix before saving, or null. The database checks the same. */
export function variantDraftProblem(rows: VariantDraft[], sharedPrice: number | null): string | null {
  if (rows.length === 0) return "Add at least one option with a price and stock.";
  if (rows.length > MAX_VARIANTS) return `A product can have at most ${MAX_VARIANTS} options.`;
  const prices = rows.map((r) => sharedPrice ?? r.price);
  if (prices.some((p) => p == null || !(p > 0))) return "Every option needs a price above 0.";
  if (rows.some((r) => !Number.isInteger(r.stock) || r.stock < 0 || r.stock > 9999)) return "Stock must be a whole number from 0 to 9999.";
  return null;
}

// Bundles

export interface BundleItemDraft {
  key: string;
  id: string | null;
  productId: string;
  /** Null = the member picks the option; set = the admin fixed it (e.g. belt = White). */
  fixedVariantId: string | null;
  quantity: number;
}

export function newBundleItemDraft(productId: string): BundleItemDraft {
  return { key: newKey(), id: null, productId, fixedVariantId: null, quantity: 1 };
}

export function bundleItemDraftsFrom(
  items: { id: string; product_id: string; fixed_variant_id: string | null; quantity: number; display_order: number }[],
): BundleItemDraft[] {
  return [...items]
    .sort((a, b) => a.display_order - b.display_order)
    .map((i) => ({ key: newKey(), id: i.id, productId: i.product_id, fixedVariantId: i.fixed_variant_id, quantity: i.quantity }));
}

export function toItemsPayload(items: BundleItemDraft[]) {
  return items.map((i) => ({ id: i.id, product_id: i.productId, fixed_variant_id: i.fixedVariantId, quantity: i.quantity }));
}

/** The variants a bundle item can be sold as: the fixed one, or every active option of its product. */
export function bundleItemOptions<V extends { id: string; is_active: boolean }>(item: Pick<BundleItemDraft, "fixedVariantId">, variants: V[]): V[] {
  const active = variants.filter((v) => v.is_active);
  return item.fixedVariantId ? active.filter((v) => v.id === item.fixedVariantId) : active;
}

/**
 * What the items cost bought one by one at their regular prices - cheapest and dearest picks -
 * and the most a member saves with the bundle ("Save up to Rp X"). Null while an
 * item has no option to price.
 */
export function bundleSaving(
  items: Pick<BundleItemDraft, "productId" | "fixedVariantId" | "quantity">[],
  variantsByProduct: Record<string, { id: string; price: number; is_active: boolean }[]>,
  bundlePriceNow: number,
): { itemsMin: number; itemsMax: number; saveUpTo: number } | null {
  if (items.length === 0) return null;
  let itemsMin = 0;
  let itemsMax = 0;
  for (const item of items) {
    const range = priceRange(bundleItemOptions(item, variantsByProduct[item.productId] ?? []).map((v) => Number(v.price)));
    if (!range) return null;
    itemsMin += range.min * item.quantity;
    itemsMax += range.max * item.quantity;
  }
  return { itemsMin, itemsMax, saveUpTo: Math.max(0, itemsMax - bundlePriceNow) };
}

// Server messages

/**
 * Every sentence `save_shop_product` raises, word for word. `shopProductErrorMessage` shows one of these, or the fallback.
 */
export const SERVER_SHOP_PRODUCT_MESSAGES = [
  "Your session has expired. Please sign in again.",
  "You do not have permission to change shop products.",
  "The product could not be read. Reload the page and try again.",
  "Give the product a name.",
  "A product name can be at most 120 characters.",
  "A product can have at most 5 photos.",
  "This product no longer exists. Reload the page.",
  "A product cannot become a bundle after it is created, or a bundle a product.",
  "A sale must be a whole percentage from 1 to 99.",
  "Set a bundle price above 0.",
  "Add at least one option with a price and stock.",
  "A product can have at most 60 options.",
  "A size can be at most 20 characters and a colour at most 40.",
  "Two options have the same size and colour.",
  "Every option needs a price above 0.",
  "Stock must be a whole number from 0 to 9999.",
  "A bundle needs at least one item.",
  "A bundle can hold at most 10 items.",
  "An item quantity must be from 1 to 20.",
  "An item in this bundle is no longer in the shop. Reload the page.",
  "A bundle can only hold products, not other bundles.",
  "The fixed option of an item is no longer offered. Pick another.",
  "An option you took out is the fixed choice in a bundle. Change that bundle first.",
] as const;

const errorField = (error: unknown, key: "message" | "code") =>
  error && typeof error === "object" && key in error ? String((error as Record<string, unknown>)[key] ?? "") : "";

export function shopProductErrorMessage(error: unknown, fallback: string): string {
  const message = errorField(error, "message");
  const matches = (SERVER_SHOP_PRODUCT_MESSAGES as readonly string[]).filter((m) => message.includes(m));
  return matches.sort((a, b) => b.length - a.length)[0] ?? fallback;
}

/** Deleting a product refused because orders or a bundle still point at it (foreign key, 23503). */
export const PRODUCT_IN_USE_MESSAGE =
  "This product has orders or is part of a bundle, so it cannot be deleted. Switch it off with Active instead.";

export function isProductInUseError(error: unknown): boolean {
  return errorField(error, "code") === "23503";
}
