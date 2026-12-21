/**
 * Cart rules shared by every place that builds the lines of a shop order - the admin desk sale
 * and the member cart. The database decides the real price and stock when the order is
 * placed (`shop_add_order_lines`); these helpers
 * mirror it so the screen shows the same total and never asks for more than the stock left.
 */

import { shopPriceNow } from "@/lib/shopProducts";

/** One cart line: a product variant, or a bundle with the buyer's pick per (non-fixed) item. */
export type ShopCartLine =
  | { variantId: string; quantity: number }
  | { bundleId: string; quantity: number; picks: { bundleItemId: string; variantId: string }[] };

export interface CartVariant {
  id: string;
  productId: string;
  price: number;
  /** What can still be sold - an open order already holds its units. */
  stock: number;
}

export interface CartBundleItem {
  id: string;
  productId: string;
  fixedVariantId: string | null;
  quantity: number;
}

export interface CartProduct {
  id: string;
  /** A bundle's own price; ignored for a product (each variant has its price). */
  price: number;
  salePercent: number | null;
  saleEndsAt: string | null;
  isBundle: boolean;
  items: CartBundleItem[];
}

export interface CartCatalogue {
  products: Map<string, CartProduct>;
  variants: Map<string, CartVariant>;
}

/** The variant a bundle item takes: its fixed one, else the buyer's pick (null = not picked yet). */
export function bundleItemVariantId(
  item: CartBundleItem,
  picks: { bundleItemId: string; variantId: string }[],
): string | null {
  return item.fixedVariantId ?? picks.find((p) => p.bundleItemId === item.id)?.variantId ?? null;
}

/** Bundle items still waiting for the buyer's pick. */
export function missingBundlePicks(line: ShopCartLine, catalogue: CartCatalogue): CartBundleItem[] {
  if (!("bundleId" in line)) return [];
  const bundle = catalogue.products.get(line.bundleId);
  return (bundle?.items ?? []).filter((item) => !bundleItemVariantId(item, line.picks));
}

/** The units of each variant one line takes from stock (a bundle item × its quantity × the line's). */
export function lineStockDemand(line: ShopCartLine, catalogue: CartCatalogue): Map<string, number> {
  const demand = new Map<string, number>();
  const add = (variantId: string | null, qty: number) => {
    if (variantId) demand.set(variantId, (demand.get(variantId) ?? 0) + qty);
  };
  if ("bundleId" in line) {
    for (const item of catalogue.products.get(line.bundleId)?.items ?? []) {
      add(bundleItemVariantId(item, line.picks), item.quantity * line.quantity);
    }
  } else {
    add(line.variantId, line.quantity);
  }
  return demand;
}

/** The first variant the whole cart asks more of than is left, or null when everything fits. */
export function cartStockShortfall(lines: ShopCartLine[], catalogue: CartCatalogue): string | null {
  const total = new Map<string, number>();
  for (const line of lines) {
    for (const [variantId, qty] of lineStockDemand(line, catalogue)) {
      total.set(variantId, (total.get(variantId) ?? 0) + qty);
    }
  }
  for (const [variantId, qty] of total) {
    if (qty > (catalogue.variants.get(variantId)?.stock ?? 0)) return variantId;
  }
  return null;
}

/** The price one unit of the line costs now (sale applied), or null when it is not in the catalogue. */
export function cartLineUnitPrice(line: ShopCartLine, catalogue: CartCatalogue, now = new Date()): number | null {
  if ("bundleId" in line) {
    const bundle = catalogue.products.get(line.bundleId);
    return bundle ? shopPriceNow(bundle.price, bundle.salePercent, bundle.saleEndsAt, now) : null;
  }
  const variant = catalogue.variants.get(line.variantId);
  const product = variant ? catalogue.products.get(variant.productId) : undefined;
  return variant && product ? shopPriceNow(variant.price, product.salePercent, product.saleEndsAt, now) : null;
}

/** What the cart costs now - the sum `shop_add_order_lines` will charge. */
export function cartTotal(lines: ShopCartLine[], catalogue: CartCatalogue, now = new Date()): number {
  return lines.reduce((sum, line) => sum + (cartLineUnitPrice(line, catalogue, now) ?? 0) * line.quantity, 0);
}

// Editing the member's cart

/** Most units of one line `place_shop_order` accepts. */
export const CART_MAX_QUANTITY = 99;

/** One key per line: a variant, or a bundle with exactly these picks (the same picks add up). */
export function cartLineKey(line: ShopCartLine): string {
  if (!("bundleId" in line)) return `v:${line.variantId}`;
  const picks = [...line.picks]
    .sort((a, b) => a.bundleItemId.localeCompare(b.bundleItemId))
    .map((p) => `${p.bundleItemId}=${p.variantId}`)
    .join(",");
  return `b:${line.bundleId}:${picks}`;
}

/** Units in the cart - the number on the cart icon. */
export const cartItemCount = (lines: ShopCartLine[]) => lines.reduce((sum, line) => sum + line.quantity, 0);

/**
 * How many units of `line` fit next to `others`: the stock of every variant one unit takes,
 * less what the other lines already ask of it. 0 = none left (or not in the catalogue).
 */
export function maxLineQuantity(line: ShopCartLine, others: ShopCartLine[], catalogue: CartCatalogue): number {
  const taken = new Map<string, number>();
  for (const other of others) {
    for (const [variantId, qty] of lineStockDemand(other, catalogue)) {
      taken.set(variantId, (taken.get(variantId) ?? 0) + qty);
    }
  }
  const perUnit = lineStockDemand({ ...line, quantity: 1 }, catalogue);
  if (perUnit.size === 0) return 0;
  let max = CART_MAX_QUANTITY;
  for (const [variantId, need] of perUnit) {
    const left = (catalogue.variants.get(variantId)?.stock ?? 0) - (taken.get(variantId) ?? 0);
    max = Math.min(max, Math.floor(Math.max(0, left) / need));
  }
  return max;
}

/** The lines other than the one with this key. */
const without = (lines: ShopCartLine[], key: string) => lines.filter((l) => cartLineKey(l) !== key);

/** The most this cart line can be set to (its own quantity does not count against it). */
export const cartLineMax = (lines: ShopCartLine[], key: string, catalogue: CartCatalogue): number => {
  const line = lines.find((l) => cartLineKey(l) === key);
  return line ? maxLineQuantity(line, without(lines, key), catalogue) : 0;
};

/** How many more units of `line` can still go into the cart. */
export const cartRoomFor = (lines: ShopCartLine[], line: ShopCartLine, catalogue: CartCatalogue): number =>
  maxLineQuantity(line, lines, catalogue);

/** Adds a line, merged into an equal one (same variant, or same bundle with the same picks). */
export function addCartLine(lines: ShopCartLine[], line: ShopCartLine): ShopCartLine[] {
  const key = cartLineKey(line);
  const existing = lines.find((l) => cartLineKey(l) === key);
  if (!existing) return [...lines, line];
  return lines.map((l) =>
    l === existing ? { ...l, quantity: Math.min(CART_MAX_QUANTITY, l.quantity + line.quantity) } : l,
  );
}

/** Sets one line's quantity (below 1 removes it). */
export function setCartLineQuantity(lines: ShopCartLine[], key: string, quantity: number): ShopCartLine[] {
  if (quantity < 1) return without(lines, key);
  return lines.map((l) => (cartLineKey(l) === key ? { ...l, quantity: Math.min(CART_MAX_QUANTITY, Math.floor(quantity)) } : l));
}

export const removeCartLine = (lines: ShopCartLine[], key: string): ShopCartLine[] => without(lines, key);

/**
 * Whether a line can still be bought: its variant is on sale, or its bundle is with every item
 * having its variant (fixed or picked) on sale. A line that is not is shown with "Remove".
 */
export function isCartLineAvailable(line: ShopCartLine, catalogue: CartCatalogue): boolean {
  if (!("bundleId" in line)) return catalogue.variants.has(line.variantId);
  const bundle = catalogue.products.get(line.bundleId);
  if (!bundle || bundle.items.length === 0) return false;
  return bundle.items.every((item) => {
    const variantId = bundleItemVariantId(item, line.picks);
    return !!variantId && catalogue.variants.get(variantId)?.productId === item.productId;
  });
}

/** Whether a line takes units of this variant (to mark the line `place_shop_order` refused for stock). */
export const cartLineUsesVariant = (line: ShopCartLine, variantId: string, catalogue: CartCatalogue): boolean =>
  lineStockDemand(line, catalogue).has(variantId);

/** A stored cart, read back defensively: anything that is not a well-formed line is dropped. */
export function parseStoredCart(value: unknown): ShopCartLine[] {
  if (!Array.isArray(value)) return [];
  const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64;
  const qty = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 1 ? Math.min(v, CART_MAX_QUANTITY) : 0);
  const out: ShopCartLine[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const quantity = qty(r.quantity);
    if (!quantity) continue;
    if (isId(r.variantId)) {
      out.push({ variantId: r.variantId, quantity });
    } else if (isId(r.bundleId) && Array.isArray(r.picks)) {
      const picks = r.picks
        .filter((p): p is { bundleItemId: string; variantId: string } =>
          !!p && typeof p === "object" && isId((p as Record<string, unknown>).bundleItemId) && isId((p as Record<string, unknown>).variantId))
        .map((p) => ({ bundleItemId: p.bundleItemId, variantId: p.variantId }));
      out.push({ bundleId: r.bundleId, quantity, picks });
    }
  }
  return out.slice(0, 30);
}
