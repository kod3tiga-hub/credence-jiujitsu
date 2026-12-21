import { VALID_ADMIN_PATHS } from "@/lib/adminNavPaths";

/**
 * Page-level access for staff accounts - the rule `AdminLayout` enforces, shared
 * so other surfaces (sidebar, dashboard quick actions) only offer pages the viewer
 * can open.
 *
 * Full admins can open every admin page. A moderator (sub-admin) can open:
 * - the always-allowed pages below, and
 * - a page whose governing grantable path (see `governingAdminPath`) they hold.
 * Access Management is never open to a moderator.
 */

/** The Settings page: lists the settings pages the viewer can open (the Studio menu's Settings). */
export const SETTINGS_HUB_PATH = "/admin/settings";

/**
 * The User Manual and the Settings page are open to everyone, and list only the pages the
 * viewer can open; Change Password is on every Settings page.
 */
export const ALWAYS_ALLOWED_ADMIN_PATHS = ["/admin", "/admin/settings/password", "/admin/help", SETTINGS_HUB_PATH] as const;

/**
 * The most specific grantable path that covers `path`. A nested page that is itself
 * grantable is governed by its own grant, not by its parent's: holding
 * `/admin/members` opens the member list but not `/admin/members/notifications`.
 */
export function governingAdminPath(path: string): string | null {
  let best: string | null = null;
  for (const grantable of VALID_ADMIN_PATHS) {
    const covers = path === grantable || path.startsWith(`${grantable}/`);
    if (covers && (!best || grantable.length > best.length)) best = grantable;
  }
  return best;
}

export function canAccessAdminPath(
  pathname: string,
  viewer: { isModerator: boolean; permissions?: string[] | null },
): boolean {
  if (!viewer.isModerator) return true;

  const path = pathname.split(/[?#]/)[0];
  if (path === "/admin/access-management" || path.startsWith("/admin/access-management/")) return false;
  if ((ALWAYS_ALLOWED_ADMIN_PATHS as readonly string[]).includes(path)) return true;

  const governing = governingAdminPath(path);
  return !!governing && (viewer.permissions ?? []).includes(governing);
}
