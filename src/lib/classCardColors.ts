// Per-class card colors set in the Class Manager (classes.card_dot_color /
// card_border_color). These take priority over any palette; the inferred hex is
// only a fallback for classes that have no custom color configured.

const normalizeText = (v?: string | null) => (v || "").toLowerCase().trim();

export const HEX_COLOR_REGEX = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/;

/** Returns `custom` when it's a valid hex color, otherwise `fallback`. */
export const resolveCardColor = (custom: string | null | undefined, fallback: string): string =>
  custom && HEX_COLOR_REGEX.test(custom) ? custom : fallback;

/**
 * Fallback hex colors inferred from class type/name when no custom color is set - the only copy.
 * Matches the studio's class colours: muted tones per age group, monochrome for the
 * classes open to everyone (All Level white, Beginner light grey, Open Mat grey). The age-group names
 * are checked before "kid", since Teens, Girls and Toddlers are all kids classes by type.
 */
export const inferClassHexColors = (
  classType?: string | null,
  className?: string | null,
): { dot: string; border: string } => {
  const type = normalizeText(classType);
  const name = normalizeText(className);
  const both = (hex: string) => ({ dot: hex, border: hex });

  if (name.includes("community")) return both("#14b8a6");
  if (name.includes("private") || type.includes("private")) return both("#f43f5e");
  if (name.includes("open mat") || type.includes("open")) return both("#8A8A8A");
  if (name.includes("teen")) return both("#D6AB81");
  if (name.includes("girl")) return both("#CB99CC");
  if (name.includes("toddler")) return both("#84D0D5");
  if (name.includes("kid") || type.includes("kid")) return both("#DCBA5D");
  if (name.includes("beginner") || name.includes("intro")) return both("#BDBDBD");
  if (name.includes("women") || type.includes("women")) return both("#ec4899");
  return both("#ffffff");
};

/** Subtle background tint from a 6-digit hex (appends ~12% alpha); transparent otherwise. */
export const tintColor = (hex: string, alpha = "1f"): string =>
  /^#[0-9a-fA-F]{6}$/.test(hex) ? `${hex}${alpha}` : "transparent";

/** Readable foreground for a solid hex background. */
export const contrastTextColor = (hex: string): "#111111" | "#ffffff" => {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return "#ffffff";
  const red = parseInt(hex.slice(1, 3), 16);
  const green = parseInt(hex.slice(3, 5), 16);
  const blue = parseInt(hex.slice(5, 7), 16);
  const luminance = (0.299 * red + 0.587 * green + 0.114 * blue) / 255;
  // 0.5, not 0.58: Open Mat's grey #8A8A8A (0.54) read white-on-grey at about 3.4: 1;
  // dark text gives it about 5.5: 1. The saturated colours (red, sky, rose) still get white.
  return luminance > 0.5 ? "#111111" : "#ffffff";
};
