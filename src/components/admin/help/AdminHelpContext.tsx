import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { HelpCircle } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Shared state of the admin help panel. `AdminLayout` owns it (the sidebar collapses while the
 * panel is open); the panel itself (`AdminHelpPanel`, code-split with the help content) reports
 * whether the current page has help; and every `AdminPageHeader` shows a **Help** button that
 * opens it. The panel falls back to a floating button on a page whose header has none.
 *
 * Kept free of the help content, so importing it never pulls the help scripts into a page chunk.
 */
interface AdminHelpState {
  open: boolean;
  setOpen: (open: boolean) => void;
  /** The current page has a help script. */
  available: boolean;
  setAvailable: (available: boolean) => void;
  /** How many header Help buttons are on screen (0 → the panel shows its own button). */
  headerButtons: number;
  registerHeaderButton: () => () => void;
}

const AdminHelpContext = createContext<AdminHelpState | null>(null);

export function AdminHelpProvider({ open, setOpen, children }: { open: boolean; setOpen: (open: boolean) => void; children: ReactNode }) {
  const [available, setAvailable] = useState(false);
  const [headerButtons, setHeaderButtons] = useState(0);
  const registerHeaderButton = useCallback(() => {
    setHeaderButtons((n) => n + 1);
    return () => setHeaderButtons((n) => n - 1);
  }, []);
  const value = useMemo(
    () => ({ open, setOpen, available, setAvailable, headerButtons, registerHeaderButton }),
    [open, setOpen, available, headerButtons, registerHeaderButton],
  );
  return <AdminHelpContext.Provider value={value}>{children}</AdminHelpContext.Provider>;
}

/** null outside the admin layout. */
export function useAdminHelp() {
  return useContext(AdminHelpContext);
}

/** The **Help** button in the page header. Renders nothing on a page without help. */
export function AdminHelpButton() {
  const help = useAdminHelp();
  const register = help?.registerHeaderButton;
  useEffect(() => register?.(), [register]);
  if (!help?.available) return null;
  return (
    <button
      type="button"
      onClick={() => help.setOpen(!help.open)}
      aria-expanded={help.open}
      aria-label={help.open ? "Close help" : "Help for this page"}
      className={cn(
        "flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors",
        help.open
          ? "border-accent bg-accent/10 text-accent"
          : "border-border bg-card text-foreground hover:border-accent/50",
      )}
    >
      <HelpCircle className="h-4 w-4" />
      Help
    </button>
  );
}
