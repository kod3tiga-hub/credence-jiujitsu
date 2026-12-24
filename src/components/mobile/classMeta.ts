import { inferClassHexColors, resolveCardColor } from "@/lib/classCardColors";

/**
 * Class category + colour as the mobile guest pages show them. The category comes from
 * `classes.category` (never the stale `class_type`), the colour from the Class Manager's
 * card colour with the inferred palette as fallback - the same rule the schedule cards use.
 */
export const CLASS_CATEGORY_LABELS: Record<string, string> = { adults: "Adults", kids: "Kids", open: "Open Mat" };
export const CLASS_CATEGORY_ORDER = ["adults", "kids", "open"];

export function classCategoryOf(item: { category?: string | null }) {
  return String(item.category || "").toLowerCase().trim();
}

export function classColorOf(item: { card_dot_color?: string | null; class_type?: string | null; name?: string | null }) {
  return resolveCardColor(item.card_dot_color, inferClassHexColors(item.class_type, item.name).dot);
}

/** The categories that actually have a class, in display order. */
export function presentCategories(items: { category?: string | null }[]) {
  const present = new Set(items.map(classCategoryOf).filter((c) => CLASS_CATEGORY_LABELS[c]));
  return CLASS_CATEGORY_ORDER.filter((c) => present.has(c));
}

/** "Beginner Class" → "Beginner": the cards are small, the word "class" adds nothing. */
export function compactClassName(name: string) {
  return name.replace(/\s+class$/i, "").trim();
}
