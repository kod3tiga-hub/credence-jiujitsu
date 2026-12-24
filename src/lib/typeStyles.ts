/**
 * Shared text styles for the public pages.
 *
 * The kicker is the small uppercase label above a section heading ("─ OUR SCHEDULE ─").
 *  Add the colour and spacing at the call
 * site: `cn(KICKER_CLS, "mb-2 text-accent")`.
 */
export const KICKER_CLS = "text-[11px] font-semibold uppercase tracking-[0.22em]";

/**
 * Each value is the **desktop step only** (`lg:`, 1024 px and up) and goes after the heading's own
 * phone sizes. Every interior
 * page uses these steps; the homepage keeps its full-size `.section-heading` except the
 * Collaborator section (Work With Us teaser).
 *
 * Keep the leading after the size when combining with `cn`: tailwind-merge drops a `leading-*` that
 * comes before a font size.
 */
export const PUBLIC_TYPE = {
  /** Page title, the hero h1 of an interior page: 60 → 40 px. A title that wraps to two lines gets 1.15 line spacing. */
  pageTitle: "lg:text-[40px] lg:leading-[1.15]",
  /** The line under a page title: 20 → 16 px. */
  pageSubtitle: "lg:text-base",
  /** Big editorial titles (the Merch hero, a coach's name): 108–130 → at most 80 px. */
  displayTitle: "lg:text-[clamp(56px,5.6vw,80px)]",
  /** A section heading inside a page (`.section-heading`, 76 px): → at most 50 px. */
  sectionTitle: "lg:text-[clamp(34px,3.5vw,50px)] lg:leading-[0.95]",
  /** A medium heading (a block inside a section, 36–52 px): → at most 32 px. */
  blockTitle: "lg:text-[clamp(24px,2.3vw,32px)]",
  /** The closing band heading (`PageCtaBand`): 60 → 40 px. */
  ctaTitle: "lg:text-[40px] lg:leading-[1.1]",
  /** Display figures (stats, step numbers, a price): 40–48 → at most 32 px. */
  figure: "lg:text-[clamp(24px,2.2vw,32px)]",
} as const;
