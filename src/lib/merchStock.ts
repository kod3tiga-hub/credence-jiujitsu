/**
 * The stock label of the public `/merch` page (corner badges, the preview's meta row, the option
 * line). Units come from the shop catalogue (`productUnitsLeft()` / a variant's `stock`,
 * `src/lib/shopCatalogue.ts`), and "low" is the member shop's own line (`SHOP_FEW_LEFT`), so the
 * public page and the portal never disagree about what is running out.
 */

import { STATUS_TONE_TEXT, type StatusTone } from "@/lib/statusTone";
import { SHOP_FEW_LEFT } from "@/lib/shopCatalogue";

export type StockTone = "sold-out" | "low" | "in-stock";

/**
 * Stock label + status tone. Colour = who acts next (`src/lib/statusTone.ts`): sold out has
 * stopped, low stock is for the academy to restock, in stock is fine. `className` is the tone's
 * text colour.
 */
export function stockStatus(qty: number): { label: string; className: string; tone: StockTone; statusTone: StatusTone } {
  if (qty <= 0) return { label: "Sold Out", className: STATUS_TONE_TEXT.error, tone: "sold-out", statusTone: "error" };
  if (qty <= SHOP_FEW_LEFT) return { label: "Low Stock", className: STATUS_TONE_TEXT.warning, tone: "low", statusTone: "warning" };
  return { label: "In Stock", className: STATUS_TONE_TEXT.success, tone: "in-stock", statusTone: "success" };
}
