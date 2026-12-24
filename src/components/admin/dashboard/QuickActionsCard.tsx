import { StatusChip } from "@/components/shared/StatusChip";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight, Award, BarChart3, Bell, Calendar, CalendarClock, Clock, CreditCard, FileText, HelpCircle, Home,
  Image as ImageIcon, KeyRound, LayoutDashboard, Loader2, Megaphone, MessageSquare, Network, Save,
  Settings, Settings2, Shield, ShieldCheck, ShoppingBag, SlidersHorizontal, Users, Wallet,
  type LucideIcon,
} from "lucide-react";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAuthContext } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import { useShowHelpTools } from "@/hooks/useShowHelpTools";
import {
  MAX_QUICK_ACTIONS,
  getQuickActionOptions,
  resolveQuickActions,
  type QuickActionOption,
} from "@/lib/adminQuickActions";
import { cn } from "@/lib/utils";
import { FORM_LABEL_CLS } from "@/lib/formStyles";

const ICONS: Record<string, LucideIcon> = {
  Award, BarChart3, Bell, Calendar, CalendarClock, Clock, CreditCard, FileText, HelpCircle, Home, Image: ImageIcon,
  KeyRound, LayoutDashboard, Megaphone, MessageSquare, Network, Settings, Shield, ShieldCheck, ShoppingBag,
  SlidersHorizontal, Users, Wallet,
};

const iconFor = (option: QuickActionOption): LucideIcon =>
  (option.icon && ICONS[option.icon]) || ArrowUpRight;

const PAYMENTS_PATH = "/admin/memberships/payments";

interface QuickActionsCardProps {
  /** The dashboard's shared card surface class. */
  cardClassName: string;
  pendingPaymentsCount: number;
}

export default function QuickActionsCard({ cardClassName, pendingPaymentsCount }: QuickActionsCardProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, isModerator, managedAdminPermissions } = useAuthContext();
  const userId = user?.id ?? "";

  const [dialogOpen, setDialogOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  // The User Manual is not offered while Site Settings → Show help tools is off.
  const helpTools = useShowHelpTools() === true;
  const options = useMemo(
    () => getQuickActionOptions({ isModerator, permissions: managedAdminPermissions }, { helpTools }),
    [isModerator, managedAdminPermissions, helpTools],
  );

  const { data: savedPaths = null } = useQuery({
    queryKey: ["admin", "quick-actions", userId],
    enabled: !!userId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("admin_quick_actions")
        .select("paths")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw error;
      return data?.paths ?? null;
    },
  });

  const actions = resolveQuickActions(savedPaths, options);

  const groups = useMemo(() => {
    const byGroup = new Map<string, QuickActionOption[]>();
    for (const option of options) byGroup.set(option.group, [...(byGroup.get(option.group) ?? []), option]);
    return [...byGroup.entries()];
  }, [options]);

  const openCustomize = () => {
    setDraft(actions.map((action) => action.path));
    setDialogOpen(true);
  };

  const toggle = (path: string) =>
    setDraft((prev) => {
      if (prev.includes(path)) return prev.filter((p) => p !== path);
      return prev.length >= MAX_QUICK_ACTIONS ? prev : [...prev, path];
    });

  const save = async () => {
    if (!userId || draft.length === 0) return;
    if (refusedOffline("Couldn't save your quick actions")) return;
    setSaving(true);
    const { error } = await supabase
      .from("admin_quick_actions")
      .upsert({ user_id: userId, paths: draft, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    setSaving(false);

    if (error) {
      showFailureToast({ title: "Couldn't save your quick actions", error, unchanged: "Nothing was saved." });
      return;
    }
    queryClient.setQueryData(["admin", "quick-actions", userId], draft);
    setDialogOpen(false);
    toast({ title: "Quick actions updated" });
  };

  return (
    <div data-help="dashboard-quick-actions" className={cn(cardClassName, "p-4")}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm sm:text-base font-black tracking-wide text-accent">QUICK ACTIONS</h2>
        <Tooltip delayDuration={0}>
          <TooltipTrigger asChild>
            <button
              type="button"
              data-help="dashboard-customize"
              onClick={openCustomize}
              className="rounded-xl border border-border bg-card p-2 transition-colors hover:border-accent/50"
              aria-label="Customize quick actions"
            >
              <Settings2 className="h-4 w-4 text-foreground" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Choose up to {MAX_QUICK_ACTIONS} pages</TooltipContent>
        </Tooltip>
      </div>

      {actions.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No pages available for quick actions.</p>
      ) : (
        <div data-help="dashboard-quick-action-list" className="grid grid-cols-2 gap-3 min-[1100px]:grid-cols-4">
          {actions.map((action) => {
            const Icon = iconFor(action);
            const pending = action.path === PAYMENTS_PATH ? pendingPaymentsCount : 0;
            return (
              <button
                key={action.path}
                type="button"
                data-help="dashboard-quick-action"
                onClick={() => navigate(action.path)}
                className="group flex flex-col gap-3 rounded-xl border border-border bg-background/40 p-4 text-left transition-colors hover:border-accent/50 hover:bg-accent/5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="rounded-lg bg-accent/10 p-2">
                    <Icon className="h-4 w-4 text-accent" />
                  </div>
                  {pending > 0 ? (
                    <StatusChip tone="warning" className="py-1">
                      {pending} pending
                    </StatusChip>
                  ) : (
                    <ArrowUpRight className="h-4 w-4 text-muted-foreground transition-colors group-hover:text-accent" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">{action.title}</p>
                  <p className="truncate text-[11px] uppercase tracking-wide text-muted-foreground">
                    {action.parentTitle ?? action.group}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="flex max-h-[90vh] w-full max-w-2xl flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:rounded-3xl">
          <DialogHeader className="shrink-0 px-6 pb-4 pt-6">
            <DialogTitle className="text-2xl font-black tracking-wider">
              <span className="text-muted-foreground/50">CUSTOMIZE</span>{" "}
              <span className="text-foreground">QUICK ACTIONS</span>
            </DialogTitle>
            <DialogDescription data-help="dashboard-qa-count" className="text-xs text-muted-foreground">
              Pick up to {MAX_QUICK_ACTIONS} pages, in the order they should appear. Saved to your account ·{" "}
              <span className="font-semibold text-foreground">
                {draft.length} of {MAX_QUICK_ACTIONS} selected
              </span>
            </DialogDescription>
          </DialogHeader>

          <div
            data-help="dashboard-qa-options"
            className="flex-1 space-y-5 overflow-y-auto px-6 py-5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-sage/40 [&::-webkit-scrollbar-thumb]:hover:bg-sage/70 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:w-1.5"
            style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}
          >
            {groups.map(([group, items]) => (
              <div key={group} className="space-y-2">
                <p className={FORM_LABEL_CLS}>{group}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {items.map((option) => {
                    const Icon = iconFor(option);
                    const index = draft.indexOf(option.path);
                    const selected = index >= 0;
                    const disabled = !selected && draft.length >= MAX_QUICK_ACTIONS;
                    return (
                      <button
                        key={option.path}
                        type="button"
                        data-help="dashboard-qa-option"
                        data-help-current={selected ? "" : undefined}
                        onClick={() => toggle(option.path)}
                        disabled={disabled}
                        aria-pressed={selected}
                        className={cn(
                          "flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors",
                          selected ? "border-accent bg-accent/5" : "border-border bg-card hover:border-accent/50",
                          disabled && "pointer-events-none opacity-40",
                        )}
                      >
                        <Icon className="h-4 w-4 shrink-0 text-accent" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">{option.title}</span>
                          {option.parentTitle && (
                            <span className="block truncate text-[11px] text-muted-foreground">{option.parentTitle}</span>
                          )}
                        </span>
                        <span
                          className={cn(
                            "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                            selected ? "bg-accent text-background" : "border border-border",
                          )}
                        >
                          {selected ? index + 1 : ""}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <DialogFooter className="flex shrink-0 flex-row items-center justify-between gap-2 border-t border-border/60 px-6 py-4 sm:justify-between">
            <button
              type="button"
              data-help="dashboard-qa-reset"
              onClick={() => setDraft(resolveQuickActions(null, options).map((option) => option.path))}
              className="rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-white hover:bg-white hover:text-black"
            >
              Reset to default
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDialogOpen(false)}
                className="rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-accent/50"
              >
                Cancel
              </button>
              <button
                type="button"
                data-help="dashboard-qa-save"
                onClick={() => void save()}
                disabled={saving || draft.length === 0}
                className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90 disabled:pointer-events-none disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save
              </button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
