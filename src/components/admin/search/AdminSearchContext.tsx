import { createContext, Suspense, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { lazyWithRetry } from "@/lib/lazyWithRetry";

// cmdk lives in its own chunk; the dialog loads on first open, not with the admin shell.
const AdminSearchDialog = lazyWithRetry(() => import("@/components/admin/search/AdminSearchDialog"));

interface AdminSearchContextValue {
  openSearch: () => void;
}

const AdminSearchContext = createContext<AdminSearchContextValue | null>(null);

/**
 * The admin search dialog, mounted once in `AdminLayout`: Ctrl/⌘ K opens it on every admin page,
 * and the Dashboard search bar opens the same dialog.
 */
export function AdminSearchProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const openSearch = useCallback(() => {
    setLoaded(true);
    setOpen(true);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openSearch();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openSearch]);

  const value = useMemo(() => ({ openSearch }), [openSearch]);

  return (
    <AdminSearchContext.Provider value={value}>
      {children}
      {loaded && (
        <Suspense fallback={null}>
          <AdminSearchDialog open={open} onOpenChange={setOpen} />
        </Suspense>
      )}
    </AdminSearchContext.Provider>
  );
}

/** Opens the admin search. Outside `AdminSearchProvider` it does nothing. */
export function useAdminSearch(): AdminSearchContextValue {
  return useContext(AdminSearchContext) ?? { openSearch: () => {} };
}
