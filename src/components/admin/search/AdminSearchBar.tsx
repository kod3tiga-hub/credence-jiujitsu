import { Search } from "lucide-react";
import { useAdminSearch } from "@/components/admin/search/AdminSearchContext";

/**
 * The search bar at the top of the Dashboard. It looks like a field but opens the search
 * dialog (pages, members, coaches, classes, plans). The dialog and its Ctrl/⌘ K shortcut live
 * in `AdminSearchProvider` (AdminLayout), so the shortcut works on every admin page.
 */
export function AdminSearchBar() {
  const { openSearch } = useAdminSearch();
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

  return (
    <button
      type="button"
      data-help="dashboard-search"
      onClick={openSearch}
      className="flex h-11 w-full items-center gap-3 rounded-xl border border-border bg-card px-4 text-left text-sm text-muted-foreground transition-colors hover:border-accent/50 focus-visible:border-accent focus-visible:outline-none"
    >
      <Search className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate">Search pages, members, coaches, classes, plans…</span>
      <kbd className="hidden rounded-md border border-border bg-muted/40 px-1.5 py-0.5 text-[11px] font-semibold sm:inline">
        {isMac ? "⌘" : "Ctrl"} K
      </kbd>
    </button>
  );
}
