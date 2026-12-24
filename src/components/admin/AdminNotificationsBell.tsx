import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Bell, CheckCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { formatDistanceToNow } from "date-fns";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { resolveNotificationLink } from "@/lib/notificationLinks";

// Brand tokens (match AdminSidebar)

const C = {
  ink: "#1F2419",
  inkDeep: "#14180F",
  cream: "#DCE5CC",
  muted: "#5C6753",
} as const;

interface Notification {
  id: string;
  title: string;
  message: string;
  is_read: boolean;
  link_to: string | null;
  created_at: string;
}

interface AdminNotificationsBellProps {
  isExpanded: boolean;
  userId: string;
  /** Mobile top bar: a plain white bell that opens the Notifications page - no popover. */
  asLink?: boolean;
}

export default function AdminNotificationsBell({ isExpanded, userId, asLink = false }: AdminNotificationsBellProps) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();

  const { data: notifications = [] } = useQuery<Notification[]>({
    queryKey: ["admin-notifications", userId],
    staleTime: 45_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data } = await supabase
        .from("notifications")
        .select("id, title, message, is_read, link_to, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(50);
      return (data ?? []) as Notification[];
    },
  });

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const recent = notifications.slice(0, 5);

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["admin-notifications", userId] });

  const markRead = async (id: string) => {
    await supabase.from("notifications").update({ is_read: true }).eq("id", id);
    invalidate();
  };

  const markAllRead = async () => {
    if (unreadCount === 0) return;
    await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("user_id", userId)
      .eq("is_read", false);
    invalidate();
  };

  // Clicking a notification opens the page it is about (a real link); it is never deleted.
  const markOpened = (notif: Notification) => {
    if (!notif.is_read) void markRead(notif.id);
    setOpen(false);
  };

  if (asLink) {
    return (
      <Link
        to="/admin/notifications"
        className="relative flex h-10 w-10 items-center justify-center rounded-xl text-white transition-colors active:bg-white/10"
        aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"}
      >
        <Bell strokeWidth={1.8} className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute right-1 top-1 flex h-[15px] min-w-[15px] items-center justify-center rounded-full bg-[#DC2626] px-[3px] text-[9px] font-bold leading-none text-white">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </Link>
    );
  }

  // Bell trigger button (matches leaf nav item style)

  const bellButton = (
    <button
      type="button"
      className={cn(
        "relative flex w-full items-center gap-2.5 rounded-[10px] px-3 transition-all",
        !isExpanded && "justify-center",
        "hover:bg-white/[0.22]"
      )}
      style={{ height: 42, color: C.ink }}
      aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"}
    >
      {/* Bell icon */}
      <span className="relative shrink-0 flex" style={{ color: C.ink, opacity: 0.85 }}>
        <Bell strokeWidth={1.7} className="w-[18px] h-[18px]" />
        {unreadCount > 0 && (
          <span
            className="absolute -top-1 -right-1 flex items-center justify-center rounded-full font-bold"
            style={{
              width: 14,
              height: 14,
              fontSize: 8,
              background: "#DC2626",
              color: "#fff",
              lineHeight: 1,
            }}
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </span>

      {/* Label + count (expanded only) */}
      {isExpanded && (
        <>
          <span className="flex-1 text-left text-[13.5px] font-medium" style={{ color: C.ink }}>
            Notifications
          </span>
          {unreadCount > 0 && (
            <span
              className="shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[9px] tabular-nums"
              style={{ background: "rgba(20,24,15,0.12)", color: C.ink }}
            >
              {unreadCount}
            </span>
          )}
        </>
      )}
    </button>
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {isExpanded ? (
        <PopoverTrigger asChild>{bellButton}</PopoverTrigger>
      ) : (
        <Tooltip delayDuration={0}>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>{bellButton}</PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={8}>
            {unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"}
          </TooltipContent>
        </Tooltip>
      )}

      <PopoverContent
        side="right"
        sideOffset={12}
        align="start"
        className="w-80 p-0 shadow-xl"
        style={{ borderRadius: 14 }}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <span className="text-sm font-semibold">Notifications</span>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Mark all read
            </button>
          )}
        </div>

        {/* List */}
        {recent.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            <Bell className="w-7 h-7 text-muted-foreground/30" />
            <p className="text-sm text-muted-foreground">All clear — no notifications</p>
          </div>
        ) : (
          <div
            className="divide-y divide-border max-h-72 overflow-y-auto
              [&::-webkit-scrollbar]:w-1.5
              [&::-webkit-scrollbar-track]:bg-transparent
              [&::-webkit-scrollbar-thumb]:bg-sage/40
              [&::-webkit-scrollbar-thumb]:rounded-full
              [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
            style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}
          >
            {recent.map((notif) => (
              <Link
                key={notif.id}
                to={resolveNotificationLink(notif, "admin")}
                onClick={() => markOpened(notif)}
                className={cn(
                  "block w-full text-left px-4 py-3 transition-colors hover:bg-muted/60",
                  !notif.is_read && "bg-accent/5"
                )}
              >
                <p
                  className={cn(
                    "text-sm font-medium truncate",
                    !notif.is_read ? "text-foreground" : "text-muted-foreground"
                  )}
                >
                  {notif.title}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                  {notif.message}
                </p>
                <p className="text-[10px] text-muted-foreground/50 mt-1">
                  {formatDistanceToNow(new Date(notif.created_at), { addSuffix: true })}
                </p>
              </Link>
            ))}
          </div>
        )}

        {/* Footer - below the list, the natural next step after reading it */}
        <Link
          to="/admin/notifications"
          onClick={() => setOpen(false)}
          className="flex w-full items-center justify-center gap-1 border-t border-border px-4 py-2.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted/60 hover:text-accent"
          style={{ borderBottomLeftRadius: 14, borderBottomRightRadius: 14 }}
        >
          View all <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </PopoverContent>
    </Popover>
  );
}
