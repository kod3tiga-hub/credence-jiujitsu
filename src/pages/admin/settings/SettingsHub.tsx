import { useNavigate } from "react-router-dom";
import { ChevronRight, FileText, Home, KeyRound, MessageSquare, SlidersHorizontal } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { useAuthContext } from "@/contexts/AuthContext";
import { canAccessAdminPath, SETTINGS_HUB_PATH } from "@/lib/adminAccess";
import { NAV_GROUPS } from "@/lib/adminNavConfig";

const ICONS: Record<string, React.FC<{ className?: string }>> = {
  SlidersHorizontal,
  Home,
  MessageSquare,
  FileText,
  KeyRound,
};

/**
 * Settings, opened from the sidebar's Studio menu. It lists
 * the settings pages the viewer may open, so the Studio menu needs no third level. The list is
 * the Settings item's children in `NAV_GROUPS`, the same entries the grant checklist and the
 * admin search read.
 */
export default function SettingsHub() {
  const navigate = useNavigate();
  const { isModerator, managedAdminPermissions } = useAuthContext();
  const viewer = { isModerator, permissions: managedAdminPermissions };
  const pages = (
    NAV_GROUPS.flatMap((g) => g.items).find((item) => item.href === SETTINGS_HUB_PATH)?.children ?? []
  ).filter((page) => canAccessAdminPath(page.href, viewer));

  return (
    <div className="space-y-6">
      <AdminPageHeader title="SETTINGS" subtitle="Website, locations, email, backup and your password." />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {pages.map((page) => {
          const Icon = (page.icon && ICONS[page.icon]) || FileText;
          return (
            <button
              key={page.href}
              type="button"
              onClick={() => navigate(page.href)}
              className="group flex items-start gap-3 rounded-xl bg-card border border-border p-4 text-left hover:border-accent/50 transition-colors"
            >
              <span className="rounded-lg bg-accent/10 p-2 shrink-0">
                <Icon className="w-4 h-4 text-accent" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-foreground">{page.title}</span>
                {page.description && <span className="mt-0.5 block text-xs text-muted-foreground">{page.description}</span>}
              </span>
              <ChevronRight className="w-4 h-4 mt-1 shrink-0 text-muted-foreground group-hover:text-foreground transition-colors" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
