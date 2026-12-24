/**
 * Where each member-portal route sits in the navigation: which sidebar item and phone tab
 * light up, the desktop breadcrumb, and the back link a sub-page shows. Keep the paths stable:
 * notification links and bookmarks use them.
 */

export type PortalSection = "home" | "book" | "bookings" | "progress" | "membership" | "shop" | "profile" | null;
export type PortalTab = "home" | "book" | "progress" | "profile" | null;

export const PORTAL_PATHS = {
  home: "/dashboard",
  book: "/user/book-class",
  bookings: "/user/schedule",
  progress: "/user/progress",
  trainingHistory: "/user/progress/history",
  achievements: "/user/progress/achievements",
  membership: "/user/membership",
  shop: "/user/merch",
  cart: "/user/merch/cart",
  orders: "/user/orders",
  profile: "/user/profile",
  family: "/user/family",
  friends: "/user/friends",
  notifications: "/user/notifications",
  news: "/user/news",
} as const;

export const bookingDetailPath = (id: string) => `/user/bookings/${id}`;
export const shopProductPath = (id: string) => `/user/merch/${id}`;
/** One order's page - SQL `shop_order_link()` builds the same path for its notices. */
export const shopOrderPath = (id: string) => `/user/orders/${id}`;
export const BOOKING_INFO_PATH = "/user/book-class/info";

/** A link can say where it came from, so the sub-page's back goes there ("Home", "Progress"…). */
export interface PortalBackState {
  backLabel?: string;
  backTo?: string;
}

interface RouteMeta {
  section: PortalSection;
  crumb: string;
  /** Desktop "‹ Back" link above the page. */
  desktopBack?: { label: string; to: string };
  /** Phone header: a hub shows the logo, a sub-page shows "‹ label". */
  mobileBack?: { label: string; to: string };
  tab: PortalTab;
}

export function portalRouteMeta(pathname: string): RouteMeta {
  const p = pathname.replace(/\/+$/, "") || "/";
  if (p === "/dashboard" || p === "/user/dashboard") return { section: "home", crumb: "Home", tab: "home" };
  if (p === "/user/book-class") return { section: "book", crumb: "Book", tab: "book" };
  if (p === "/user/book-class/info")
    return { section: "book", crumb: "Book · Booking information", tab: "book", mobileBack: { label: "Booking", to: PORTAL_PATHS.book } };
  if (p === "/user/schedule")
    return { section: "bookings", crumb: "My Bookings", tab: "book", mobileBack: { label: "Booking", to: PORTAL_PATHS.book } };
  if (p.startsWith("/user/bookings/"))
    return {
      section: "bookings", crumb: "My Bookings · Booking", tab: "book",
      desktopBack: { label: "My Bookings", to: PORTAL_PATHS.bookings },
      mobileBack: { label: "My Bookings", to: PORTAL_PATHS.bookings },
    };
  if (p === "/user/progress") return { section: "progress", crumb: "Progress", tab: "progress" };
  if (p === "/user/progress/history")
    return {
      section: "progress", crumb: "Progress · Training history", tab: "progress",
      desktopBack: { label: "Progress", to: PORTAL_PATHS.progress },
      mobileBack: { label: "Progress", to: PORTAL_PATHS.progress },
    };
  if (p === "/user/progress/achievements")
    return {
      section: "progress", crumb: "Progress · Achievements", tab: "progress",
      desktopBack: { label: "Progress", to: PORTAL_PATHS.progress },
      mobileBack: { label: "Progress", to: PORTAL_PATHS.progress },
    };
  if (p.startsWith("/user/membership/")) {
    const sub = p.slice("/user/membership/".length);
    const m = { label: "Membership", to: PORTAL_PATHS.membership };
    const plans = { label: "Plans", to: `${PORTAL_PATHS.membership}/plans` };
    const invoices = { label: "Invoices", to: `${PORTAL_PATHS.membership}/invoices` };
    const [crumb, back] =
      sub === "plans" ? ["Membership · Plans", m]
        : sub.startsWith("plans/") ? ["Membership · Plan", plans]
          : sub === "invoices" ? ["Membership · Invoices", m]
          : sub.startsWith("invoices/") ? ["Membership · Invoice", invoices]
          : sub === "upload" ? ["Membership · Upload proof", invoices]
            : sub === "payments" ? ["Membership · Payments", m]
              : sub === "how-to" ? ["Membership · How to purchase", m]
                : ["Membership", m];
    return { section: "membership", crumb, tab: "home", desktopBack: back, mobileBack: back };
  }
  if (p === "/user/membership")
    return { section: "membership", crumb: "Membership", tab: "home", mobileBack: { label: "Home", to: PORTAL_PATHS.home } };
  if (p.startsWith("/user/complete/"))
    return { section: "home", crumb: "Home · Finish your profile", tab: "home", desktopBack: { label: "Home", to: PORTAL_PATHS.home }, mobileBack: { label: "Home", to: PORTAL_PATHS.home } };
  if (p === "/user/merch") return { section: "shop", crumb: "Shop", tab: "profile", mobileBack: { label: "Home", to: PORTAL_PATHS.home } };
  if (p === PORTAL_PATHS.cart)
    return {
      section: "shop", crumb: "Shop · Cart", tab: "profile",
      desktopBack: { label: "Shop", to: PORTAL_PATHS.shop },
      mobileBack: { label: "Shop", to: PORTAL_PATHS.shop },
    };
  if (p.startsWith("/user/merch/"))
    return {
      section: "shop", crumb: "Shop · Item", tab: "profile",
      desktopBack: { label: "Shop", to: PORTAL_PATHS.shop },
      mobileBack: { label: "Shop", to: PORTAL_PATHS.shop },
    };
  if (p === "/user/orders")
    return {
      section: "shop", crumb: "Shop · My orders", tab: "profile",
      desktopBack: { label: "Shop", to: PORTAL_PATHS.shop },
      mobileBack: { label: "Shop", to: PORTAL_PATHS.shop },
    };
  if (p.startsWith("/user/orders/"))
    return {
      section: "shop", crumb: "Shop · My orders · Order", tab: "profile",
      desktopBack: { label: "My orders", to: PORTAL_PATHS.orders },
      mobileBack: { label: "My Orders", to: PORTAL_PATHS.orders },
    };
  if (p === "/user/profile" || p === "/profile") return { section: "profile", crumb: "Profile", tab: "profile" };
  if (p.startsWith("/user/profile/")) {
    const sub = p.slice("/user/profile/".length);
    const profile = { label: "Profile", to: PORTAL_PATHS.profile };
    const settings = { label: "Settings", to: `${PORTAL_PATHS.profile}/settings` };
    const personal = { label: "Personal Info", to: `${PORTAL_PATHS.profile}/personal` };
    const progress = { label: "Progress", to: PORTAL_PATHS.progress };
    const own: Record<string, [string, { label: string; to: string }]> = {
      personal: ["Profile · Personal info", profile],
      settings: ["Profile · Settings", profile],
      story: ["Profile · Share your story", settings],
      language: ["Profile · Language", settings],
      notifications: ["Profile · Notifications", settings],
      privacy: ["Profile · Privacy", settings],
      legal: ["Profile · Legal and about", settings],
      "edit/personal": ["Profile · Personal info", personal],
      "edit/details": ["Profile · Personal info", personal],
      "edit/health": ["Profile · Personal info", personal],
      "edit/emergency": ["Profile · Personal info", personal],
      "edit/bio": ["Profile · Personal info", personal],
      "edit/bjj": ["Profile · BJJ info", progress],
      "edit/belt": ["Profile · BJJ info", progress],
      "edit/account": ["Profile · Account", settings],
    };
    const key = sub.startsWith("legal") ? "legal" : sub;
    if (own[key]) return { section: "profile", crumb: own[key][0], tab: "profile", mobileBack: own[key][1] };
  }
  if (p === "/user/family" || p === "/user/friends")
    return { section: "profile", crumb: p === "/user/family" ? "Profile · Family" : "Profile · Friends", tab: "profile", mobileBack: { label: "Profile", to: PORTAL_PATHS.profile } };
  if (p.startsWith("/user/profile/"))
    return { section: "profile", crumb: "Profile · Member", tab: "profile", mobileBack: { label: "Friends", to: PORTAL_PATHS.friends } };
  if (p === PORTAL_PATHS.news)
    return {
      section: "home", crumb: "News & Events", tab: "home",
      desktopBack: { label: "Home", to: PORTAL_PATHS.home },
      mobileBack: { label: "Home", to: PORTAL_PATHS.home },
    };
  if (p.startsWith(`${PORTAL_PATHS.news}/`))
    return {
      section: "home", crumb: "News & Events · Post", tab: "home",
      desktopBack: { label: "News & Events", to: PORTAL_PATHS.news },
      mobileBack: { label: "News & Events", to: PORTAL_PATHS.news },
    };
  if (p === "/user/notifications")
    return {
      section: null, crumb: "Notifications", tab: null,
      desktopBack: { label: "Home", to: PORTAL_PATHS.home },
      mobileBack: { label: "Home", to: PORTAL_PATHS.home },
    };
  return { section: null, crumb: "", tab: null };
}

/** The back link, letting the link that opened the page override the default. */
export function resolveBack(
  fallback: { label: string; to: string } | undefined,
  state: unknown,
): { label: string; to: string } | undefined {
  const s = (state || {}) as PortalBackState;
  if (s.backLabel && s.backTo) return { label: s.backLabel, to: s.backTo };
  return fallback;
}
