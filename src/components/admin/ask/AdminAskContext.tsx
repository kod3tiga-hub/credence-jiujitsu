import { createContext, Suspense, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { MessageCircleQuestion } from "lucide-react";
import { lazyWithRetry } from "@/lib/lazyWithRetry";
import { useShowAsk } from "@/hooks/useShowAsk";

// The dialog carries every page's Guides, so it loads on first open, not with the admin shell.
const AdminAskDialog = lazyWithRetry(() => import("@/components/admin/ask/AdminAskDialog"));

interface AdminAskState {
  /** Show Ask is on (src/lib/helpTools.ts) - Ask exists only then. */
  enabled: boolean;
  openAsk: () => void;
}

const AdminAskContext = createContext<AdminAskState | null>(null);

/**
 * **Ask**, mounted once in `AdminLayout`: the **Ask** button in every `AdminPageHeader` opens the
 * question box. It has its own switch, Show Ask, apart from Show help tools - off (or still
 * loading), the button renders nothing and an open box closes. Ctrl+K stays the data search; Ask
 * has no shortcut.
 *
 * Kept free of the Guides, so importing it never pulls the help scripts into a page chunk.
 */
export function AdminAskProvider({ children }: { children: ReactNode }) {
  const enabled = useShowAsk() === true;
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const openAsk = useCallback(() => {
    setLoaded(true);
    setOpen(true);
  }, []);

  useEffect(() => {
    if (!enabled) setOpen(false);
  }, [enabled]);

  const value = useMemo(() => ({ enabled, openAsk }), [enabled, openAsk]);

  return (
    <AdminAskContext.Provider value={value}>
      {children}
      {enabled && loaded && (
        <Suspense fallback={null}>
          <AdminAskDialog open={open} onOpenChange={setOpen} />
        </Suspense>
      )}
    </AdminAskContext.Provider>
  );
}

/** The **Ask** button beside **Help** in the page header. Nothing outside the admin layout or while Show Ask is off. */
export function AdminAskButton() {
  const ask = useContext(AdminAskContext);
  if (!ask?.enabled) return null;
  return (
    <button
      type="button"
      onClick={ask.openAsk}
      aria-label="Ask a question about the academy"
      className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-accent/50"
    >
      <MessageCircleQuestion className="h-4 w-4" />
      Ask
    </button>
  );
}
