import { lazy, useEffect, useState } from "react";
import { useNavigate, Outlet, useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useAuthContext } from "@/contexts/AuthContext";
import { Menu } from "lucide-react";
import AdminSidebar from "@/components/admin/AdminSidebar";
import AdminNotificationsBell from "@/components/admin/AdminNotificationsBell";
import { canAccessAdminPath } from "@/lib/adminAccess";
import { supabase } from "@/integrations/supabase/client";
import { useConfirm } from "@/components/shared/ConfirmDialogProvider";
import { OfflineBanner } from "@/components/shared/OfflineBanner";
import { AdminHelpProvider } from "@/components/admin/help/AdminHelpContext";
import { AdminHelpTools } from "@/components/admin/help/AdminHelpTools";
import { AdminSearchProvider } from "@/components/admin/search/AdminSearchContext";
import { AdminAskProvider } from "@/components/admin/ask/AdminAskContext";
import { setReportPreparedBy } from "@/lib/reportExport";

const AccessDenied = lazy(() => import("@/pages/admin/access/AccessDenied"));

export default function AdminLayout() {
  const { signOut, user, profile, isModerator, managedAdminPermissions } = useAuthContext();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  // The help panel; while it is open the sidebar collapses to its icon rail.
  const [helpOpen, setHelpOpen] = useState(false);
  const queryClient = useQueryClient();
  const confirm = useConfirm();

  // Every report downloaded in the admin says who prepared it.
  const authorName = profile?.full_name || user?.email || null;
  useEffect(() => {
    setReportPreparedBy(authorName);
    return () => setReportPreparedBy(null);
  }, [authorName]);

  // Hooks must be called before any conditional returns
  useEffect(() => {
    queryClient.prefetchQuery({
      queryKey: ["admin", "coaches-manager"],
      queryFn: async () => {
        const { data, error } = await supabase
          .from("coaches")
          .select("*")
          .order("order", { ascending: true })
          .order("full_name", { ascending: true });
        if (error) throw error;
        return data || [];
      },
      staleTime: 60_000,
    });
    queryClient.prefetchQuery({
      queryKey: ["admin", "membership-plans-manager"],
      queryFn: async () => {
        const { data } = await supabase
          .from("membership_plans")
          .select("*")
          .order("price");
        return data || [];
      },
      staleTime: 60_000,
    });
  }, [queryClient]);

  // Permission gate for sub-admins (moderators) - the rule lives in src/lib/adminAccess.ts
  if (!canAccessAdminPath(pathname, { isModerator, permissions: managedAdminPermissions })) {
    return <AccessDenied />;
  }

  // One confirmation for signing out; it also warns about unsaved schedule moves.
  const handleSignOut = async () => {
    const hasUnsavedSchedule = !!document.querySelector("[data-unsaved-schedule='true']");
    const confirmed = await confirm({
      title: "SIGN OUT",
      description: hasUnsavedSchedule
        ? "You have unsaved schedule changes. Sign out without saving them?"
        : "Are you sure you want to sign out? You will need to sign in again to use your account.",
      confirmLabel: "Sign Out",
      destructive: true,
    });
    if (!confirmed) return;
    await signOut();
    navigate("/login", { replace: true });
  };

  return (
    <AdminHelpProvider open={helpOpen} setOpen={setHelpOpen}>
    <AdminSearchProvider>
    <AdminAskProvider>
    <div className="flex min-h-screen bg-background">
      <AdminSidebar
        mobileOpen={mobileOpen}
        setMobileOpen={setMobileOpen}
        collapsedForHelp={helpOpen}
        onSignOut={handleSignOut}
      />

      <div className="flex min-h-screen min-w-0 flex-1 flex-col overflow-x-clip">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-background/80 px-4 py-3 backdrop-blur-sm md:hidden">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="-ml-2 flex h-10 w-10 items-center justify-center text-foreground"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-sm font-black tracking-wider text-foreground">ADMIN</h1>
          </div>
          {user?.id && <AdminNotificationsBell isExpanded={false} userId={user.id} asLink />}
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <OfflineBanner surface="admin" className="sticky top-[72px] z-20 md:top-4" boxClassName="mb-4 shadow-lg" />
          <Outlet />
        </main>
      </div>

      {/* Scripted per-page help (Help button → panel → "Show me"); renders nothing on pages without
          help, and nothing at all while Site Settings → Show help tools is off. */}
      <AdminHelpTools />
    </div>
    </AdminAskProvider>
    </AdminSearchProvider>
    </AdminHelpProvider>
  );
}
