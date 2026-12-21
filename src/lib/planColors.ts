import { resolveCardColor } from "@/lib/classCardColors";

// Sage scale for membership plan colors - index 0 = highest rank (most popular / highest value)
// Each step descends ~10% lightness: hsl(138 18% L%)
const PLAN_COLORS: readonly string[] = [
  "#c3d5ca", // sage-200  L=80%
  "#a5c0ad", // sage-300  L=70%
  "#8cb097", // sage-400  L=62% (base --sage)
  "#699776", // sage-500  L=50%
  "#50725a", // sage-600  L=38%
];

export function getPlanColor(planName: string, index: number): string {
  if (index < PLAN_COLORS.length) return PLAN_COLORS[index];
  // Continue the scale for overflow plans: drop 8% lightness per extra step
  const extra = index - PLAN_COLORS.length + 1;
  const lightness = Math.max(20, 30 - extra * 8);
  return `hsl(138 18% ${lightness}%)`;
}

// Per-package card color (membership_plans.card_color)
// Each package picks its own hex in Admin → Memberships. NULL / invalid values
// fall back to the audience defaults below.

/** Fallback accent used when a plan has no custom `card_color`. */
export const DEFAULT_PLAN_CARD_COLORS = {
  adults: "#8CB097", // sage-400 - same base as --accent
  kids: "#F59E0B", // amber-500
} as const;

/** Swatches offered in the plan editor; admins can still type any hex. */
export const PLAN_CARD_COLOR_PRESETS: ReadonlyArray<{ label: string; value: string }> = [
  { label: "Sage", value: DEFAULT_PLAN_CARD_COLORS.adults },
  { label: "Amber", value: DEFAULT_PLAN_CARD_COLORS.kids },
  { label: "Blue", value: "#3B82F6" },
  { label: "Purple", value: "#A855F7" },
  { label: "Pink", value: "#EC4899" },
  { label: "Rose", value: "#F43F5E" },
  { label: "Teal", value: "#14B8A6" },
  { label: "White", value: "#FFFFFF" },
];

/** Resolve a plan's card accent: custom hex when valid, else the audience default. */
export function resolvePlanCardColor(
  cardColor: string | null | undefined,
  audience: "adults" | "kids",
): string {
  return resolveCardColor(cardColor, DEFAULT_PLAN_CARD_COLORS[audience]);
}
