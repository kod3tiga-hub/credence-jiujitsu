import type { HelpSection, HelpTopic, PageHelp } from "./adminHelpTypes";

/**
 * Every admin page that has a help assistant: each `pages/<name>Help.ts` default-exports one
 * `PageHelp` and is picked up here by itself - adding a page never means editing this file.
 * A page without a help file shows no Help button.
 */
const modules = import.meta.glob<{ default: PageHelp }>("./pages/*Help.ts", { eager: true });

export const HELP_SECTIONS: HelpSection[] = ["DAILY", "INSIGHT", "SETUP", "WEBSITE", "STUDIO"];

export const ADMIN_HELP_PAGES: PageHelp[] = Object.values(modules)
  .map((m) => m.default)
  .sort((a, b) => HELP_SECTIONS.indexOf(a.section) - HELP_SECTIONS.indexOf(b.section) || a.order - b.order || a.title.localeCompare(b.title));

/**
 * Static admin routes that sit where a `:param` route would also match. Keep in step with
 * App.tsx, so `/admin/members/list` never opens the member-detail help.
 */
export const STATIC_ROUTES_BESIDE_PARAMS = [
  "/admin/members/list",
  "/admin/members/notifications",
];

const matches = (pattern: string, path: string) => {
  if (STATIC_ROUTES_BESIDE_PARAMS.includes(path)) return false;
  const want = pattern.split("/");
  const have = path.split("/");
  return want.length === have.length && want.every((seg, i) => seg.startsWith(":") ? have[i].length > 0 : seg === have[i]);
};

/** A second URL for the same page (Member Detail's Back button opens `/admin/members/list`). */
export const ROUTE_ALIASES: Record<string, string> = {
  "/admin/members/list": "/admin/members",
};

/** The help for `pathname`; an exact route beats a `:param` one (`/admin/members/notifications` over `/admin/members/:id`). */
export function helpForPath(pathname: string): PageHelp | null {
  const trimmed = pathname.replace(/\/+$/, "") || "/";
  const path = ROUTE_ALIASES[trimmed] ?? trimmed;
  return (
    ADMIN_HELP_PAGES.find((page) => page.path === path) ??
    ADMIN_HELP_PAGES.find((page) => page.path.includes(":") && matches(page.path, path)) ??
    null
  );
}

export function findTopic(page: PageHelp, id: string): HelpTopic | undefined {
  return page.topics.find((topic) => topic.id === id);
}
