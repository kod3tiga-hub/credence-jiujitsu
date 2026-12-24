/**
 * SHARED WHITELIST: Valid Admin Route Paths
 *
 * This is the canonical source of truth for grantable admin route paths.
 * Used by:
 * - Edge functions (create-managed-admin, update-managed-admin) to validate permissions
 * - Frontend (src/lib/adminNavConfig.ts) to build the permission checklist UI
 *
 * Security rules:
 * 1. Edge functions validate submitted paths against this list - no path injection
 * 2. Access Management route is intentionally excluded - cannot be granted to sub-admins
 * 3. When a new route is added: add it here AND to NAV_GROUPS in adminNavConfig.ts
 * 4. When a route is removed: remove from here; old permissions become inert (graceful degradation)
 */

export const VALID_ADMIN_PATHS = [
  // NOTE: '/admin' (Dashboard) is intentionally NOT here. It is always accessible
  // to sub-admins (ALWAYS_ALLOWED in AdminLayout). Listing it would make the
  // matcher `pathname.startsWith('/admin/')` grant access to every admin page.
  '/admin/bookings',
  '/admin/classes/list',
  '/admin/classes/schedule',
  '/admin/members',
  '/admin/coaches',
  '/admin/merch/products',
  '/admin/merch/orders',
  '/admin/content/homepage',
  '/admin/content/pages',
  '/admin/content/testimonials',
  '/admin/content/gallery',
  '/admin/content/faqs',
  '/admin/content/partnership',
  '/admin/memberships/plans',
  '/admin/memberships/payments',
  '/admin/news',
  '/admin/notifications',
  '/admin/members/notifications',
  '/admin/settings/logs',
  '/admin/reports',
  '/admin/settings/email-templates',
  // NOTE: '/admin/settings/backup' is intentionally NOT grantable. Restore performs a
  // full-table wipe (delete-all + bulk insert) with no per-action audit trail, and a
  // sub-admin's RLS-filtered SELECT would silently produce a partial backup that looks
  // complete. Super-admins only.
] as const;

export type ValidAdminPath = typeof VALID_ADMIN_PATHS[number];

/**
 * Validates a path against the whitelist.
 * Returns true only if the path is exactly in VALID_ADMIN_PATHS.
 */
export function isValidAdminPath(path: unknown): path is ValidAdminPath {
  return typeof path === 'string' && VALID_ADMIN_PATHS.includes(path as ValidAdminPath);
}
