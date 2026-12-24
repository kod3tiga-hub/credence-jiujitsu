import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Bell, CheckCheck, Mail, RefreshCw } from "lucide-react";
import { formatDistanceToNow, format } from "date-fns";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminPushButton } from "@/components/admin/AdminPushButton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useAuthContext } from "@/contexts/AuthContext";
import { NOTIFICATION_RETENTION_DAYS, resolveNotificationLink } from "@/lib/notificationLinks";
import { FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import {
  ADMIN_NOTIFICATION_TYPES, ADMIN_NOTIFICATION_TYPE_ORDER, adminNotificationType,
  type AdminNotificationType,
} from "@/lib/adminNotificationTypes";

interface Notification {
  id: string;
  title: string;
  message: string;
  is_read: boolean;
  link_to: string | null;
  created_at: string;
  /** Set server-side at insert time (`fn_apply_notification_prefs`) - the source of truth for
   *  which bucket a notification belongs to. NULL on older rows and on admin-only alerts with no
   *  `automation_settings` row (like "Schedule Deleted"); then the title-keyword fallback is used. */
  category: string | null;
  /** The template the notice was written from - decides the type of a staff alert. */
  automation_key: string | null;
}

const NO_NOTIFICATIONS: Notification[] = [];

type NotifType = "all" | AdminNotificationType;
type ReadFilter = "all" | "unread" | "read";

// The type system (keys, categories, title keywords, colours) lives in
// `src/lib/adminNotificationTypes.ts`.

export default function AdminNotificationsPage() {
  const { user } = useAuthContext();
  const [typeFilter, setTypeFilter] = useState<NotifType>("all");
  const [readFilter, setReadFilter] = useState<ReadFilter>("all");
  const queryClient = useQueryClient();
  const userId = user?.id ?? "";

  const notificationsQuery = useQuery<Notification[]>({
    queryKey: ["admin-notifications", userId],
    enabled: !!userId,
    staleTime: 45_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notifications")
        .select("id, title, message, is_read, link_to, created_at, category, automation_key")
        .eq("user_id", userId)
        .order("created_at", { ascending: false });
      // Thrown, so a failed read is a load failure, not "No notifications found".
      if (error) throw error;
      return (data ?? []) as Notification[];
    },
  });
  const { data: notifications = NO_NOTIFICATIONS, isFetching, isPending } = notificationsQuery;

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["admin-notifications", userId] });

  // Notifications are never deleted from here - only marked read or unread.
  // The purge-old-notifications cron job removes them after the retention window.
  const setRead = async (id: string, isRead: boolean) => {
    await supabase.from("notifications").update({ is_read: isRead }).eq("id", id);
    invalidate();
  };

  const markAllRead = async () => {
    if (!notifications.some((n) => !n.is_read)) return;
    await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("user_id", userId)
      .eq("is_read", false);
    invalidate();
  };

  // The card is a real link: following it marks the notification read.
  const markOpened = (notif: Notification) => {
    if (!notif.is_read) void setRead(notif.id, true);
  };

  const totalUnread = notifications.filter((n) => !n.is_read).length;

  const visible = notifications.filter((n) => {
    const typeMatch = typeFilter === "all" || adminNotificationType(n) === typeFilter;
    const readMatch =
      readFilter === "all" ||
      (readFilter === "unread" && !n.is_read) ||
      (readFilter === "read" && n.is_read);
    return typeMatch && readMatch;
  });

  // Trigger class for active Select (matches bookings page)
  const triggerCls = cn(FORM_SELECT_TRIGGER_CLS, "h-8 text-xs");

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="NOTIFICATIONS"
        subtitle={`${
          totalUnread > 0 ? `${totalUnread} unread alert${totalUnread > 1 ? "s" : ""} · ` : ""
        }Kept for ${NOTIFICATION_RETENTION_DAYS} days · click one to open its page`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-help="admin-notifications-refresh"
              onClick={() => queryClient.invalidateQueries({ queryKey: ["admin-notifications", userId] })}
              disabled={isFetching}
              className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none"
              aria-label="Refresh"
            >
              <RefreshCw className={cn("w-4 h-4 text-foreground", isFetching && "animate-spin")} />
            </button>
            <AdminPushButton />
            {totalUnread > 0 && (
              <button
                type="button"
                data-help="admin-notifications-mark-all"
                onClick={markAllRead}
                className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2"
              >
                <CheckCheck className="w-4 h-4" />
                Mark all read
              </button>
            )}
          </div>
        }
      />

      {/* Sticky: the page scrolls (no inner box), so the filters stay in reach on a long list.
          Phone: flush under the 65 px top bar (AdminLayout). z-10 keeps it below the offline banner (z-20). */}
      <div
        data-help="admin-notifications-filters"
        className="sticky top-[65px] z-10 -mx-4 flex items-center gap-2 border-b border-border bg-background px-4 py-2 sm:-mx-6 sm:px-6 md:top-0 lg:-mx-8 lg:px-8"
      >
        <Select value={readFilter} onValueChange={(v) => setReadFilter(v as ReadFilter)}>
          <SelectTrigger data-help="admin-notifications-status-filter" className={cn(triggerCls, "w-[140px]", readFilter !== "all" && "border-accent bg-accent/5")}>
            <SelectValue placeholder="All Statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="unread">Unread</SelectItem>
            <SelectItem value="read">Read</SelectItem>
          </SelectContent>
        </Select>

        <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v as NotifType)}>
          <SelectTrigger data-help="admin-notifications-type-filter" className={cn(triggerCls, "w-[140px]", typeFilter !== "all" && "border-accent bg-accent/5")}>
            <SelectValue placeholder="All Types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            {ADMIN_NOTIFICATION_TYPE_ORDER.map((type) => (
              <SelectItem key={type} value={type}>{ADMIN_NOTIFICATION_TYPES[type].label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {loadFailed(notificationsQuery) ? (
        <AdminLoadFailed title="Couldn't load your notifications" queries={[notificationsQuery]} />
      ) : isPending ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-muted/30" />)}
          <AdminSlowLine />
        </div>
      ) : visible.length === 0 ? (
        <div data-help="admin-notifications-empty" className="flex flex-col items-center gap-3 py-20 text-center text-muted-foreground">
          <Bell className="w-10 h-10 opacity-20" />
          <p className="text-sm font-medium">No notifications found</p>
          <p className="text-xs opacity-60">Try adjusting the filters above.</p>
        </div>
      ) : (
        <div data-help="admin-notifications-list" className="space-y-2">
          {visible.map((notif) => {
            const cfg = ADMIN_NOTIFICATION_TYPES[adminNotificationType(notif)];
            const Icon = cfg.icon;

            return (
              <div
                key={notif.id}
                data-help="admin-notifications-card"
                data-help-private
                className={cn(
                  "group relative flex cursor-pointer items-start gap-4 rounded-xl border p-4 transition-colors hover:border-accent/50 has-[a:focus-visible]:border-accent",
                  !notif.is_read ? "bg-accent/5 border-accent/20" : "bg-card border-border"
                )}
              >
                <div
                  className={cn(
                    "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                    cfg.cardColor,
                    notif.is_read && "opacity-60"
                  )}
                >
                  <Icon className={cn("w-4 h-4", cfg.iconColor)} />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={cn(
                          "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                          cfg.chipColor
                        )}
                      >
                        {cfg.label}
                      </span>
                      {notif.is_read ? (
                        <span className="text-[10px] text-muted-foreground/60">Read</span>
                      ) : (
                        <span className="flex items-center gap-1 text-[10px] font-semibold text-accent">
                          <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" /> Unread
                        </span>
                      )}
                    </div>
                    <span className="shrink-0 text-[10px] text-muted-foreground/50 whitespace-nowrap">
                      {formatDistanceToNow(new Date(notif.created_at), { addSuffix: true })}
                    </span>
                  </div>

                  <p
                    className={cn(
                      "text-sm font-semibold leading-snug mt-1.5",
                      !notif.is_read ? "text-foreground" : "text-muted-foreground"
                    )}
                  >
                    {/* Stretched over the card, so a click anywhere opens the page it is about (and new tab works). */}
                    <Link
                      to={resolveNotificationLink(notif, "admin")}
                      onClick={() => markOpened(notif)}
                      className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
                    >
                      {notif.title}
                    </Link>
                  </p>
                  <p className="text-sm text-muted-foreground mt-0.5 leading-relaxed">
                    {notif.message}
                  </p>
                  <p className="text-[10px] text-muted-foreground/40 mt-1.5">
                    {format(new Date(notif.created_at), "PPp")}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                  <button
                    type="button"
                    data-help="admin-notifications-toggle-read"
                    onClick={() => void setRead(notif.id, !notif.is_read)}
                    className="relative z-[1] rounded-lg p-1.5 hover:bg-muted transition-colors"
                    aria-label={notif.is_read ? "Mark as unread" : "Mark as read"}
                    title={notif.is_read ? "Mark as unread" : "Mark as read"}
                  >
                    {notif.is_read ? (
                      <Mail className="w-3.5 h-3.5 text-muted-foreground" />
                    ) : (
                      <CheckCheck className="w-3.5 h-3.5 text-muted-foreground" />
                    )}
                  </button>
                  <span className="rounded-lg p-1.5" aria-hidden="true">
                    <ArrowRight className="w-3.5 h-3.5 text-muted-foreground group-hover:text-accent transition-colors" />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
