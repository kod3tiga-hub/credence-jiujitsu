/**
 * - **Maintenance Mode** - non-staff visitors see the Maintenance page instead of the site. Admins
 *   and moderators keep the whole site, and the sign-in pages stay open so they can get in.
 *   Enforced in the browser only: the data the site shows is public anyway.
 * - **Allow New Registrations** - off closes self sign-up. The browser hides the form, and
 *   `handle_new_user` refuses the account in the database, so an API call cannot skip it. Accounts an admin creates
 *   (Add Member, Import, Add Coach, sub-admins) are exempt.
 *
 * Both rows may be missing - the defaults are the open site.
 */

export const MAINTENANCE_MODE_KEY = "maintenance_mode";
export const ALLOW_REGISTRATIONS_KEY = "allow_registrations";

/** On only for an explicit "true": a missing row must never close the site. */
export const parseMaintenanceMode = (value: unknown): boolean =>
  String(value ?? "").trim().toLowerCase() === "true";

/** Open unless explicitly "false" - the same rule `handle_new_user` applies. */
export const parseAllowRegistrations = (value: unknown): boolean =>
  String(value ?? "").trim().toLowerCase() !== "false";

/**
 * Paths a non-staff visitor may still open while maintenance mode is on: signing in (so an
 * admin can reach the panel), resetting a password, the admin panel itself (its own guard
 * sends a non-staff account away), and the maintenance page.
 */
export function isMaintenanceExemptPath(pathname: string): boolean {
  return (
    pathname === "/auth" ||
    pathname === "/login" ||
    // The sign-up, like Sign In: someone already registering finishes; the start screen
    // itself says when new registrations are closed.
    pathname === "/register" ||
    pathname.startsWith("/register/") ||
    pathname === "/reset-password" ||
    pathname === "/maintenance" ||
    pathname === "/admin" ||
    pathname.startsWith("/admin/")
  );
}

/** Wording shown when sign-up is closed; the database refusal uses the same sentence. */
export const REGISTRATIONS_CLOSED_MESSAGE = "New registrations are closed at the moment.";
