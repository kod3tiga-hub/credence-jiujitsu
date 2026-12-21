/**
 * What a homepage section shows when a field is left empty. The section component falls
 * back to these, and its tab in Admin → Homepage shows them as placeholders, so an empty
 * field reads exactly like the screen. A field with no entry here shows nothing when empty.
 */

/** Hero (`Hero.tsx`, `HeroMobile.tsx`): only the two button links fall back. */
export const HERO_SECTION_FALLBACKS = {
  cta_primary_url: "/register",
  cta_secondary_url: "/schedule",
} as const;

/** Links that would send a guest to Sign In; the hero's main button sends them to sign-up instead. */
export const HERO_SIGN_IN_PATHS = ["/auth", "/login"];

/** Closing CTA (`CTASection.tsx`, `CTAMobile.tsx`). */
export const CTA_SECTION_FALLBACKS = {
  button_url: "/register",
} as const;

/** Community (`Community.tsx`, `CommunityMobile.tsx`). */
export const COMMUNITY_SECTION_FALLBACKS = {
  story_text: "Our Story",
  story_url: "/about",
} as const;

/** How many of the Community tags are shown; the rest are kept but not displayed. */
export const COMMUNITY_MAX_TAGS = 4;

/**
 * The "see more" link of the sections that use the shared section form (ManagedSectionTab).
 * An empty label shows this label and an empty link goes to this page - on desktop and on
 * phones alike. FAQ has no page of its own, so its link only shows with a label and a link.
 */
export const SECTION_LINK_FALLBACKS: Record<string, { cta_text: string; cta_url: string }> = {
  schedule: { cta_text: "View full schedule", cta_url: "/schedule" },
  gallery: { cta_text: "View full gallery", cta_url: "/gallery" },
  testimonials: { cta_text: "All reviews", cta_url: "/testimonials" },
  pricing: { cta_text: "Full Pricing", cta_url: "/pricing" },
};

/** How many cards a section shows when its "how many" field is empty. */
export const SECTION_ITEM_LIMITS: Record<string, number> = {
  gallery: 12,
  classes: 6,
  coaches: 3,
};

/** The label above the Pricing heading when its field is empty. */
export const PRICING_BADGE_FALLBACK = "Membership";

/** Header (`Header.tsx`): rules the navbar applies to the CMS menu, shared with its tab. */
type HeaderNavItem = { label?: string; href?: string; children?: HeaderNavItem[] } | null | undefined;

/** The removed FAQ page: a menu item or sub-link to it is left out. */
export const isRemovedNavItem = (item: HeaderNavItem) =>
  String(item?.label || "").trim().toLowerCase() === "faq" || item?.href === "/faq";

/**
 * The Classes menu: its dropdown is filled with the live classes from Class List
 * (plus the next special class), so sub-links saved on it are never shown.
 */
export const isClassesMenuItem = (item: HeaderNavItem) =>
  String(item?.label || "").trim().toLowerCase() === "classes" ||
  item?.href === "/classes" ||
  Boolean(item?.children?.some((child) => child?.href === "/classes"));

/** Header phone menu (`Header.tsx`, below `lg`): its Join button and Instagram card. */
export const HEADER_SECTION_FALLBACKS = {
  join_text: "Join",
  instagram_card_text: "Follow us on Instagram",
} as const;

/** Footer (`Footer.tsx`, `FooterMobile.tsx`): the three column headings. */
export const FOOTER_SECTION_FALLBACKS = {
  academy_title: "The Academy",
  resources_title: "Resources",
  contact_title: "Contact Us",
} as const;

/**
 * Footer legal links (Privacy, Terms, Cookies). Their pages are fixed; only the labels are
 * editable. An empty label shows the desktop text, or the short one on a phone.
 */
export const FOOTER_LEGAL_LINKS = [
  { key: "privacy_text", to: "/privacy", desktop: "Privacy Policy", phone: "Privacy" },
  { key: "terms_text", to: "/terms", desktop: "Terms of Service", phone: "Terms" },
  { key: "cookie_text", to: "/cookie-policy", desktop: "Cookie Policy", phone: "Cookies" },
] as const;

/** Pages that were removed; a footer link to one is left out (the editor marks it). */
export const FOOTER_REMOVED_PATHS = ["/faq", "/classes"];

export const isShownFooterLink = (link: { href?: string } | null | undefined) =>
  !FOOTER_REMOVED_PATHS.includes(String(link?.href || "").trim());

/** Special Classes (`SpecialClasses.tsx`, `SpecialClassesMobile.tsx`, `useViewSpecialClass`). */
export const SPECIAL_CLASSES_SECTION_FALLBACKS = {
  section_id: "special-classes",
  primary_button_url: "/schedule",
} as const;

/** Location (`LocationSection.tsx`, `LocationMobile.tsx`). */
export const LOCATION_SECTION_FALLBACKS = {
  badge_text: "Credence BJJ Academy",
  heading: "VISIT",
  heading_accent: "ACADEMY.",
  map_button_text: "Get Directions",
  hours_heading_text: "Opening Hours",
  hours_empty_text: "Hours coming soon",
  address_label: "Address",
  open_text: "Open Now",
  closed_text: "Closed",
  whatsapp_text: "WhatsApp a coach",
} as const;

/**
 * Every content key the section reads.
 */
export const LOCATION_SECTION_KEYS = [
  "badge_text",
  "heading",
  "heading_accent",
  "address_label",
  "whatsapp_text",
  "open_text",
  "closed_text",
  "hours_heading_text",
  "hours_empty_text",
  "map_button_text",
  "offer_text",
  "location_image_url",
] as const;

/**
 * Work With Us teaser (`WorkWithUs.tsx`, `WorkWithUsMobile.tsx`).
 * English default text - the studio edits it in Admin → Homepage → Work With Us. The numbers have
 * no fallback: they are typed by the owner, and the row stays hidden until one is.
 */
export const WORK_WITH_US_SECTION_FALLBACKS = {
  badge_text: "Work With Us",
  heading: "Grow your brand",
  heading_accent: "on the mats.",
  subtitle: "We partner with brands, events and creators who want to reach a community that trains with purpose.",
  button_text: "Partner With Us",
} as const;

/** The teaser's button always goes to the full page. */
export const WORK_WITH_US_PATH = "/work-with-us";

/** How many numbers the teaser shows; more are kept but not displayed. */
export const WORK_WITH_US_MAX_STATS = 4;

type TeaserStat = { value?: unknown; label?: unknown } | null | undefined;

/** The teaser's numbers that have a value, at most four, in the saved order. */
export function workWithUsStats(stats: unknown): { value: string; label: string; index: number }[] {
  if (!Array.isArray(stats)) return [];
  return (stats as TeaserStat[])
    .map((stat, index) => ({ value: String(stat?.value ?? "").trim(), label: String(stat?.label ?? "").trim(), index }))
    .filter((stat) => stat.value)
    .slice(0, WORK_WITH_US_MAX_STATS);
}

/**
 * The footer's fixed "Work with us" link: added to the Academy column unless the
 * Footer tab already lists a link to the page.
 */
export const FOOTER_WORK_WITH_US_LINK = { label: "Work with us", href: WORK_WITH_US_PATH } as const;

export function withWorkWithUsLink<T extends { label: string; href: string }>(links: T[]): (T | typeof FOOTER_WORK_WITH_US_LINK)[] {
  return links.some((link) => String(link?.href || "").trim() === WORK_WITH_US_PATH) ? links : [...links, FOOTER_WORK_WITH_US_LINK];
}

/**
 * Coming up (`ComingUp.tsx`, `ComingUpMobile.tsx`).
 * English default text - the studio edits it in Admin → Homepage → Coming Up. The cards themselves
 * come from News & Events and the special classes; the section hides while there are none.
 */
export const COMING_UP_SECTION_FALLBACKS = {
  badge_text: "What's On",
  heading: "Coming",
  heading_accent: "up.",
  subtitle: "Events, competitions and special classes at Credence — and the latest from the academy.",
  button_text: "All News & Events",
} as const;

/** The section's button always opens the News & Events archive. */
export const NEWS_ARCHIVE_PATH = "/news";
