import { NAV_GROUPS } from "@/lib/adminNavConfig";
import { canAccessAdminPath } from "@/lib/adminAccess";
import { withoutHelpToolPages } from "@/lib/helpTools";

/**
 * Dashboard quick actions - the pages a staff account pins to the top of the admin
 * dashboard. Choices are saved per account in `admin_quick_actions`.
 */

export const MAX_QUICK_ACTIONS = 4;

/** Shown until an account saves its own choice. */
export const DEFAULT_QUICK_ACTION_PATHS = [
  "/admin/memberships/payments",
  "/admin/bookings",
  "/admin/members",
  "/admin/members/notifications",
] as const;

export interface QuickActionOption {
  path: string;
  title: string;
  group: string;
  parentTitle?: string;
  icon?: string;
}

export interface QuickActionViewer {
  isModerator: boolean;
  permissions?: string[] | null;
}

/**
 * Every sidebar destination the viewer may open, except the Dashboard itself.
 * A parent with real child pages contributes its children; a parent whose children
 * are only `?tab=` shortcuts (Reports) contributes itself. The User Manual is left out while
 * Site Settings → Show help tools is off (src/lib/helpTools.ts).
 */
export function getQuickActionOptions(
  viewer: QuickActionViewer,
  { helpTools = true }: { helpTools?: boolean } = {},
): QuickActionOption[] {
  const options: QuickActionOption[] = [];
  const seen = new Set<string>();

  const add = (option: QuickActionOption) => {
    if (seen.has(option.path) || !canAccessAdminPath(option.path, viewer)) return;
    seen.add(option.path);
    options.push(option);
  };

  for (const group of withoutHelpToolPages(NAV_GROUPS, helpTools)) {
    for (const item of group.items) {
      if (item.href === "/admin") continue;

      const pageChildren = (item.children ?? []).filter((child) => !child.href.includes("?"));
      if (item.opensPage) {
        add({ path: item.href, title: item.title, group: group.label, icon: item.icon });
      }
      if (pageChildren.length > 0) {
        for (const child of pageChildren) {
          add({
            path: child.href,
            title: child.title,
            group: group.label,
            parentTitle: item.title,
            icon: child.icon ?? item.icon,
          });
        }
      } else {
        add({ path: item.href, title: item.title, group: group.label, icon: item.icon });
      }
    }
  }

  return options;
}

/**
 * The shortcuts to render. A saved choice is honoured in its saved order, minus any
 * page the viewer can no longer open. Without a saved choice the defaults are used,
 * topped up from the remaining options so a moderator still gets a full row.
 */
export function resolveQuickActions(
  savedPaths: readonly string[] | null | undefined,
  options: QuickActionOption[],
): QuickActionOption[] {
  const byPath = new Map(options.map((option) => [option.path, option] as const));
  const hasSaved = !!savedPaths && savedPaths.length > 0;
  const picked: QuickActionOption[] = [];

  const push = (path: string) => {
    const option = byPath.get(path);
    if (option && !picked.includes(option) && picked.length < MAX_QUICK_ACTIONS) picked.push(option);
  };

  (hasSaved ? savedPaths : DEFAULT_QUICK_ACTION_PATHS).forEach(push);
  if (!hasSaved) options.forEach((option) => push(option.path));

  return picked;
}
