/**
 * The admin sidebar menu, shared by AdminSidebar.tsx (rendering) and the Access Management pages
 * (permission checklists), so both use the same VALID_ADMIN_PATHS whitelist.
 */

import { isValidAdminPath } from './adminNavPaths';
import { REPORT_TAB_LIST, reportTabHref, type ReportTab } from './reportTabs';
import { SETTINGS_HUB_PATH } from './adminAccess';

export interface NavChild {
  title: string;
  href: string;
  icon?: string;  // icon name for rendering in sidebar (e.g. "Calendar")
  /**
   * Pages that belong to this item but are not drawn in the sidebar (the Reports full-list
   * pages, opened with "Show more"). They are still found by the admin search, and while one
   * is open this item stays highlighted.
   */
  subPages?: NavChild[];
  /** One line under the title where a hub page lists its children (the Settings page). */
  description?: string;
  /**
   * An amber count of things waiting for the academy (Partnership: inquiries still New). While
   * the sub-menu is closed its parent shows the same count.
   */
  badge?: "partnership";
}

export interface NavItem {
  title: string;
  href: string;
  icon?: string;  // icon name for rendering in sidebar (e.g. "LayoutDashboard")
  badge?: "bookings" | "members" | "payments";
  children?: NavChild[];
  /**
   * A parent whose own href is a real page: clicking it opens that page and shows
   * its sub-menu. Without this flag a parent only toggles its sub-menu.
   */
  opensPage?: boolean;
  /**
   * Kept in the config (grantable, searchable, a Quick Actions option) but not drawn in the
   * sidebar: reached another way. Notifications is opened through the bell.
   */
  hiddenFromSidebar?: boolean;
  /**
   * The child a click on this parent opens: its most-used
   * page. A viewer who may not open it lands on the first child they may open
   * (`parentLandingHref`). Without it a parent opens its first child.
   */
  defaultHref?: string;
  /** A click only opens or closes its sub-menu and goes nowhere (the sidebar's Studio group). */
  menuOnly?: boolean;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
  /**
   * `"footer"`: the **Studio** group, drawn as one collapsible *Studio ▾* item at the bottom of the
   * sidebar menu (`studioNavItem`). Still read by the Access
   * Management checklist, Quick Actions and the admin search like any other group.
   */
  placement?: "footer";
}

export interface NavPermissionItem {
  path: string;        // route path - must be in VALID_ADMIN_PATHS
  label: string;       // display label for the checklist UI
  group: string;       // group label (DAILY, INSIGHT, etc.)
  parentLabel?: string; // parent nav item label for nested items
}

/** Full-list report pages per tab - see `NavChild.subPages`. */
const REPORT_SUB_PAGES: Record<ReportTab, NavChild[] | undefined> = {
  overview: undefined,
  classes: [{ title: "Per Session Report", href: "/admin/reports/classes/sessions" }],
  members: [
    { title: "Member Attendance", href: "/admin/reports/members/attendance" },
    { title: "Recent New Members", href: "/admin/reports/members/recent-new" },
    { title: "Expiring Soon", href: "/admin/reports/members/expiring-soon" },
    { title: "Recently Inactive", href: "/admin/reports/members/recently-inactive" },
  ],
  revenue: [{ title: "Payment Ledger", href: "/admin/reports/revenue/ledger" }],
  coach: [
    { title: "Coach Performance", href: "/admin/reports/coach/performance" },
    { title: "Coach Attendance", href: "/admin/reports/coach/attendance" },
  ],
};

/**
 * The sidebar, ordered by how often each menu is used.
 *  Group labels are free.
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: "DAILY",
    items: [
      {
        title: "Dashboard",
        href: "/admin",
        icon: "LayoutDashboard",
      },
      {
        title: "Bookings",
        href: "/admin/bookings",
        icon: "Calendar",
        badge: "bookings",
      },
      {
        title: "Memberships",
        href: "/admin/memberships",
        icon: "CreditCard",
        badge: "payments",
        defaultHref: "/admin/memberships/payments",
        children: [
          { title: "Plans", href: "/admin/memberships/plans", icon: "CreditCard" },
          { title: "Payments", href: "/admin/memberships/payments", icon: "Wallet" },
        ],
      },
      {
        title: "Members",
        href: "/admin/members",
        icon: "Users",
        badge: "members",
      },
      {
        // The bell at the top of the sidebar (desktop) and in the top bar (phone) opens it.
        title: "Notifications",
        href: "/admin/notifications",
        icon: "Bell",
        hiddenFromSidebar: true,
      },
    ],
  },
  {
    label: "INSIGHT",
    items: [
      {
        title: "Reports",
        href: "/admin/reports",
        icon: "BarChart3",
        defaultHref: reportTabHref("overview"),
        // One child per Reports tab, same names and order as the tab bar. The full-list
        // pages ("Show more") sit under them as subPages: not drawn in the sidebar, but
        // searchable and they keep their tab highlighted while open.
        children: REPORT_TAB_LIST.map((tab) => ({
          title: tab.label,
          href: reportTabHref(tab.value),
          subPages: REPORT_SUB_PAGES[tab.value],
        })),
      },
    ],
  },
  {
    label: "SETUP",
    items: [
      // Class List and Schedule are two top items because both are used as often.
      {
        title: "Class List",
        href: "/admin/classes/list",
        icon: "Award",
      },
      {
        title: "Schedule",
        href: "/admin/classes/schedule",
        icon: "CalendarClock",
      },
      {
        title: "Coaches",
        href: "/admin/coaches",
        icon: "Shield",
      },
      {
        title: "Send Notification",
        href: "/admin/members/notifications",
        icon: "MessageSquare",
      },
      {
        // News, events, competitions and announcements.
        title: "News & Events",
        href: "/admin/news",
        icon: "Megaphone",
      },
    ],
  },
  {
    label: "WEBSITE",
    items: [
      {
        title: "Content",
        href: "/admin/content",
        icon: "FileText",
        defaultHref: "/admin/content/homepage",
        children: [
          { title: "Homepage", href: "/admin/content/homepage", icon: "Home" },
          { title: "Pages", href: "/admin/content/pages", icon: "FileText" },
          { title: "Testimonials", href: "/admin/content/testimonials", icon: "MessageSquare" },
          { title: "Gallery", href: "/admin/content/gallery", icon: "Image" },
          { title: "FAQs", href: "/admin/content/faqs", icon: "HelpCircle" },
          // Inquiries from the /work-with-us form.
          { title: "Partnership", href: "/admin/content/partnership", icon: "Handshake", badge: "partnership" },
        ],
      },
      {
        title: "Merchandise",
        href: "/admin/merch",
        icon: "ShoppingBag",
        defaultHref: "/admin/merch/orders",
        children: [
          { title: "Products", href: "/admin/merch/products", icon: "ShoppingBag" },
          { title: "Orders", href: "/admin/merch/orders", icon: "CreditCard" },
        ],
      },
    ],
  },
  {
    label: "STUDIO",
    placement: "footer",
    items: [
      {
        title: "Activity Log",
        href: "/admin/settings/logs",
        icon: "FileText",
      },
      {
        // Opens the Settings page, which lists these (no third menu level in the Studio menu).
        title: "Settings",
        href: SETTINGS_HUB_PATH,
        icon: "Settings",
        opensPage: true,
        children: [
          { title: "Site Settings", href: "/admin/settings/site", icon: "SlidersHorizontal", description: "Configure your academy website settings." },
          { title: "Locations", href: "/admin/settings/locations", icon: "Home", description: "Manage academy locations." },
          { title: "Email Templates", href: "/admin/settings/email-templates", icon: "MessageSquare", description: "Manage automated email templates." },
          { title: "Backup", href: "/admin/settings/backup", icon: "FileText", description: "Back up and restore your academy database." },
          { title: "Change Password", href: "/admin/settings/password", icon: "KeyRound", description: "Update the password used to sign in to your admin account." },
        ],
      },
      {
        title: "Access Management",
        href: "/admin/access-management",
        icon: "ShieldCheck",
      },
      {
        // Not grantable (not in VALID_ADMIN_PATHS): always allowed, see ALWAYS_ALLOWED_ADMIN_PATHS.
        title: "User Manual",
        href: "/admin/help",
        icon: "BookOpen",
      },
    ],
  },
];

/** The groups drawn in the sidebar body, and the Studio group. */
export const sidebarGroups = (groups: NavGroup[]) => groups.filter((g) => g.placement !== "footer");
export const footerGroup = (groups: NavGroup[]) => groups.find((g) => g.placement === "footer") ?? null;

/**
 * The Studio group as one sidebar parent, *Studio ▾*: its pages become the sub-menu, one
 * level only - Settings keeps its own pages as `subPages` (listed on the Settings page), so Settings
 * stays highlighted while one of them is open. A click only opens the sub-menu (`menuOnly`).
 */
export function studioNavItem(group: NavGroup | null): NavItem | null {
  if (!group || group.items.length === 0) return null;
  return {
    title: "Studio",
    href: "",
    icon: "Building2",
    menuOnly: true,
    children: group.items.map((item) => ({
      title: item.title,
      href: item.href,
      icon: item.icon,
      ...(item.children?.length ? { subPages: item.children } : {}),
    })),
  };
}

/**
 * Where a click on a closed parent goes: its `defaultHref` when `children` (already filtered
 * to what this viewer may open) still holds it, else the first child left. `null` = nothing to open.
 */
export function parentLandingHref(item: Pick<NavItem, "defaultHref" | "children">): string | null {
  const children = item.children ?? [];
  return children.find((c) => c.href === item.defaultHref)?.href ?? children[0]?.href ?? null;
}

/**
 * Builds the flat list of all grantable permission items for the checklist UI.
 * Only includes items whose href is in VALID_ADMIN_PATHS.
 * Access Management is excluded (not grantable to sub-admins).
 */
export function getAllNavPermissions(): NavPermissionItem[] {
  const permissions: NavPermissionItem[] = [];

  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (item.children) {
        // Parent with children - add children whose hrefs are in VALID_ADMIN_PATHS.
        // If no children qualify (e.g. children use ?tab= query params), fall back to
        // adding the parent itself if its own href is in VALID_ADMIN_PATHS.
        const grantableChildren = item.children.filter((child) =>
          isValidAdminPath(child.href)
        );
        // A parent that is itself a page (Bookings) is grantable on its own too.
        if (item.opensPage && isValidAdminPath(item.href)) {
          permissions.push({
            path: item.href,
            label: item.title,
            group: group.label,
          });
        }
        if (grantableChildren.length > 0) {
          for (const child of grantableChildren) {
            permissions.push({
              path: child.href,
              label: child.title,
              group: group.label,
              parentLabel: item.title,
            });
          }
        } else if (!item.opensPage && item.href && isValidAdminPath(item.href)) {
          permissions.push({
            path: item.href,
            label: item.title,
            group: group.label,
          });
        }
      } else {
        // Leaf item
        if (isValidAdminPath(item.href)) {
          permissions.push({
            path: item.href,
            label: item.title,
            group: group.label,
          });
        }
      }
    }
  }

  return permissions;
}
