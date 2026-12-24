import type { NavGroup } from "@/lib/adminNavConfig";

/**
 * Show help tools - one switch in Admin → Settings → Site Settings. Off hides every help tool without a trace: the **Help**
 * button in page headers, the floating Help button, the User Manual (its page and its Studio
 * menu entry) and `?help=` walkthrough links.
 *
 * **Show Ask** - its own switch beside it, independent of it: off
 * hides **Ask** (`AdminAskButton`) and stops its unanswered-question log. Ask stays while only
 * Show help tools is off, minus **Show me how** (a walkthrough is a help tool).
 *
 * Both on by default. Only an admin can change them: Site Settings is not grantable, and the
 * database refuses anyone else's write to the rows.
 */

/** The `site_settings` row that holds the switch ('true' / 'false'). */
export const SHOW_HELP_TOOLS_KEY = "show_help_tools";

/** The `site_settings` row that holds the Show Ask switch ('true' / 'false'). */
export const SHOW_ASK_KEY = "show_ask";

/** Anything but an explicit "false" keeps a switch on - the default. Reads both switches. */
export const parseShowHelpTools = (value: unknown): boolean =>
  String(value ?? "").trim().toLowerCase() !== "false";

/** The User Manual page. */
export const USER_MANUAL_PATH = "/admin/help";

/** The menu groups without the help tool pages (the User Manual) while the tools are hidden. */
export function withoutHelpToolPages(groups: NavGroup[], shown: boolean): NavGroup[] {
  if (shown) return groups;
  return groups
    .map((group) => ({ ...group, items: group.items.filter((item) => item.href !== USER_MANUAL_PATH) }))
    .filter((group) => group.items.length > 0);
}
