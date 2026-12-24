import type { StatusTone } from "@/lib/statusTone";
import { stockTone, variantLabel } from "@/lib/shopProducts";

/**
 * The admin inventory view (Merch Products → Inventory): one row per option
 * (variant) that is on sale, with what can still be sold, what open orders have set aside, the
 * low-stock flag and the open "Notify me" requests. Bundles hold no stock of their own (their
 * items do), so they have no rows. Pure - the page feeds it the product list and two count maps.
 */

/** Settings bounds of the shared low-stock line (`shop_settings.low_stock_threshold` CHECK). */
export const SHOP_LOW_STOCK_MIN = 0;
export const SHOP_LOW_STOCK_MAX = 100;

export interface InventoryVariantInput {
  id: string;
  size: string | null;
  colour: string | null;
  stock: number;
  is_active: boolean;
  display_order: number;
}

export interface InventoryProductInput {
  id: string;
  name: string;
  category: string | null;
  images: string[];
  is_active: boolean;
  is_bundle: boolean;
  display_order: number;
  variants: InventoryVariantInput[];
}

export interface InventoryRow {
  variantId: string;
  productId: string;
  productName: string;
  category: string | null;
  image: string | null;
  /** The product is switched off (hidden from the shop). */
  productHidden: boolean;
  /** "M · Black", or "" for a product sold as one option. */
  option: string;
  /** What can still be sold (the variant's stock - open orders already took theirs). */
  available: number;
  /** Units open orders hold, not yet handed over. */
  setAside: number;
  /** What should be on the shelf: available + set aside. */
  onShelf: number;
  /** Open "Notify me" requests (`notified_at IS NULL`). */
  requests: number;
  tone: StatusTone;
}

export type InventoryFilter = "all" | "restock" | "sold_out" | "requested";

export const INVENTORY_FILTERS: { value: InventoryFilter; label: string }[] = [
  { value: "all", label: "All options" },
  { value: "restock", label: "Low or sold out" },
  { value: "sold_out", label: "Sold out" },
  { value: "requested", label: "Has Notify me requests" },
];

export const isInventoryFilter = (value: string | null | undefined): value is InventoryFilter =>
  INVENTORY_FILTERS.some((f) => f.value === value);

/** Sold out first, then low, then the rest. */
const URGENCY: Record<string, number> = { error: 0, warning: 1 };

/** Sums `quantity` (or counts rows without one) per `variant_id`; rows without a variant are skipped. */
export function countByVariant(rows: { variant_id: string | null; quantity?: number | null }[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of rows) {
    if (!r.variant_id) continue;
    out.set(r.variant_id, (out.get(r.variant_id) ?? 0) + (r.quantity ?? 1));
  }
  return out;
}

/**
 * Every active option of every product (hidden products included - their stock still counts),
 * most urgent first: sold out, then at or below the low-stock line, then the rest; ties keep the
 * shop's product order and each product's option order.
 */
export function buildInventoryRows(
  products: InventoryProductInput[],
  setAside: Map<string, number>,
  requests: Map<string, number>,
  lowStockThreshold: number,
): InventoryRow[] {
  const rows: (InventoryRow & { productOrder: number; variantOrder: number })[] = [];
  for (const p of products) {
    if (p.is_bundle) continue;
    for (const v of p.variants) {
      if (!v.is_active) continue;
      const held = setAside.get(v.id) ?? 0;
      rows.push({
        variantId: v.id,
        productId: p.id,
        productName: p.name,
        category: p.category,
        image: p.images[0] ?? null,
        productHidden: !p.is_active,
        option: variantLabel(v.size, v.colour),
        available: v.stock,
        setAside: held,
        onShelf: v.stock + held,
        requests: requests.get(v.id) ?? 0,
        tone: stockTone(v.stock, lowStockThreshold),
        productOrder: p.display_order,
        variantOrder: v.display_order,
      });
    }
  }
  rows.sort(
    (a, b) =>
      (URGENCY[a.tone] ?? 2) - (URGENCY[b.tone] ?? 2) ||
      a.productOrder - b.productOrder ||
      a.productName.localeCompare(b.productName) ||
      a.variantOrder - b.variantOrder,
  );
  return rows.map(({ productOrder: _p, variantOrder: _v, ...row }) => row);
}

/** The rows the filter and the search box (product name or option) leave. */
export function filterInventoryRows(rows: InventoryRow[], filter: InventoryFilter, search: string): InventoryRow[] {
  const q = search.trim().toLowerCase();
  return rows.filter((r) => {
    if (filter === "restock" && r.tone === "neutral") return false;
    if (filter === "sold_out" && r.available > 0) return false;
    if (filter === "requested" && r.requests === 0) return false;
    return !q || r.productName.toLowerCase().includes(q) || r.option.toLowerCase().includes(q);
  });
}

export interface InventorySummary {
  options: number;
  low: number;
  soldOut: number;
  requests: number;
}

/** The StatBar numbers: options on sale, how many are low (not sold out), sold out, open requests. */
export function inventorySummary(rows: InventoryRow[]): InventorySummary {
  return {
    options: rows.length,
    low: rows.filter((r) => r.available > 0 && r.tone === "warning").length,
    soldOut: rows.filter((r) => r.available <= 0).length,
    requests: rows.reduce((n, r) => n + r.requests, 0),
  };
}

/** The sentence under the filters that says where the low-stock line sits. */
export function lowStockLineText(threshold: number): string {
  if (threshold <= 0) return "Only sold-out options are flagged.";
  return `An option with ${threshold} or fewer left is flagged as low stock.`;
}
