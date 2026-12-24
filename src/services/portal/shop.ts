/**
 * Two shop helpers outside the catalogue rules: the sale countdown and the size-guide table
 * picker. Prices, sales and stock live in `src/lib/shopCatalogue.ts` / `src/lib/shopProducts.ts`;
 * the older storefront columns (`price`, `sale_price`, `size_stock`) are read by nothing.
 */

/** The banner's countdown: days, hours, minutes left (all zero once it has ended). */
export function saleCountdown(endsAt: string, now: number = Date.now()): { v: string; u: string }[] {
  const left = Math.max(0, new Date(endsAt).getTime() - now);
  const min = Math.floor(left / 60000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return [
    { v: pad(Math.floor(min / 1440)), u: "days" },
    { v: pad(Math.floor((min % 1440) / 60)), u: "hrs" },
    { v: pad(min % 60), u: "min" },
  ];
}

/** Which size-guide table fits a product (the admin keeps three: tees, gi, shorts). */
export function sizeGuideCategory(p: { uses_gi_sizing: boolean; category: string | null; name: string }): "gi" | "tees" | "shorts" {
  if (p.uses_gi_sizing || p.category === "gi") return "gi";
  const text = `${p.category || ""} ${p.name || ""}`.toLowerCase();
  if (/short|spat/.test(text)) return "shorts";
  return "tees";
}
