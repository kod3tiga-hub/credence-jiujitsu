import { canAccessAdminPath } from "@/lib/adminAccess";
import { NAV_GROUPS, type NavChild } from "@/lib/adminNavConfig";
import { withoutHelpToolPages } from "@/lib/helpTools";

/**
 * The Dashboard search bar's page index: every admin page in the sidebar menu, as the
 * viewer may open it (a moderator only sees the pages their grant covers - the same rule
 * `AdminLayout` enforces). Pure, so the search dialog reads one source.
 */
export interface AdminSearchPage {
  title: string;
  path: string;
  /** "DAILY · Memberships" - where the page sits in the sidebar (STUDIO = the Studio group at the bottom of the menu). */
  trail: string;
}

export function adminSearchPages(
  viewer: { isModerator: boolean; permissions?: string[] | null },
  { helpTools = true }: { helpTools?: boolean } = {},
): AdminSearchPage[] {
  const pages: AdminSearchPage[] = [];
  const seen = new Set<string>();
  const add = (title: string, path: string, trail: string) => {
    if (!path || seen.has(path) || !canAccessAdminPath(path, viewer)) return;
    seen.add(path);
    pages.push({ title, path, trail });
  };
  const addChildren = (children: NavChild[] | undefined, trail: string) => {
    for (const child of children ?? []) {
      add(child.title, child.href, trail);
      addChildren(child.subPages, `${trail} · ${child.title}`);
    }
  };

  // While Show help tools is off, the User Manual is not offered (src/lib/helpTools.ts).
  for (const group of withoutHelpToolPages(NAV_GROUPS, helpTools)) {
    for (const item of group.items) {
      // A parent that only toggles its sub-menu is not a page of its own.
      if (!item.children || item.opensPage) add(item.title, item.href, group.label);
      addChildren(item.children, `${group.label} · ${item.title}`);
    }
  }
  return pages;
}

/** Pages whose title or sidebar trail contains every word typed, best match first. */
export function matchAdminPages(pages: AdminSearchPage[], term: string): AdminSearchPage[] {
  const words = term.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return pages;
  const scored = pages
    .map((page) => {
      const title = page.title.toLowerCase();
      const hay = `${title} ${page.trail.toLowerCase()}`;
      if (!words.every((w) => hay.includes(w))) return null;
      const score = title.startsWith(words[0]) ? 0 : title.includes(words[0]) ? 1 : 2;
      return { page, score };
    })
    .filter((x): x is { page: AdminSearchPage; score: number } => x !== null);
  return scored.sort((a, b) => a.score - b.score).map((x) => x.page);
}

/**
 * The typed text, made safe for a PostgREST `.or(...ilike...)` filter: commas, brackets
 * and wildcards are filter syntax there, so they are dropped rather than escaped.
 */
export function searchTermForFilter(term: string): string {
  return term.replace(/[,()%*\\"]/g, " ").replace(/\s+/g, " ").trim();
}
