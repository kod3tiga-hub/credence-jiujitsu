import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuthContext } from "@/contexts/AuthContext";

/**
 * A member's own notifications. The Notifications page, the header bell and
 * the Dashboard all read the same `["member-notifications", userId, …]` family, so marking a
 * notification read in one place refreshes the others. Never persisted - these keys are not
 * in PERSISTED_PUBLIC_KEYS and must not be (they are per-user).
 */
export interface MemberNotification {
  id: string;
  title: string;
  message: string;
  is_read: boolean;
  link_to: string | null;
  created_at: string;
  /** What the notification is about (`notifications.category`), when the producer set one. */
  category?: string | null;
  /** The admin-edited template that produced it (`automation_settings.key`), if any. */
  automation_key?: string | null;
}

const COLUMNS = "id, title, message, is_read, link_to, created_at, category, automation_key";

export const memberNotificationsKey = (userId: string | undefined) => ["member-notifications", userId] as const;

/** Bell preview: re-checked every minute and on window focus while signed in. */
export const BELL_REFRESH_INTERVAL_MS = 60_000;
const BELL_STALE_MS = 45_000;

async function fetchNotifications(userId: string, limit?: number): Promise<MemberNotification[]> {
  let query = supabase
    .from("notifications")
    .select(COLUMNS)
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (limit) query = query.limit(limit);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as MemberNotification[];
}

/**
 * Every notification still inside the retention window - the Notifications page and the
 * important-update pop-up. Refreshed at once by `useLiveMemberNotifications`; the poll is
 * the fallback for a dropped websocket.
 */
export function useMemberNotifications() {
  const { user } = useAuthContext();
  return useQuery({
    queryKey: [...memberNotificationsKey(user?.id), "all"],
    queryFn: () => fetchNotifications(user!.id),
    enabled: !!user?.id,
    staleTime: 0,
    refetchInterval: BELL_REFRESH_INTERVAL_MS,
  });
}

/**
 * Unread only - the Dashboard widget. `select` re-filters, so a notification marked read
 * elsewhere leaves this list at once (the optimistic update flips `is_read` in the cache).
 */
export function useUnreadMemberNotifications() {
  const { user } = useAuthContext();
  return useQuery({
    queryKey: [...memberNotificationsKey(user?.id), "unread"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notifications")
        .select(COLUMNS)
        .eq("user_id", user!.id)
        .eq("is_read", false)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data || []) as MemberNotification[];
    },
    enabled: !!user?.id,
    staleTime: 0,
    select: (rows) => rows.filter((n) => !n.is_read),
  });
}

/** The five newest - the header bell dropdown (the design lists five). */
export function useLatestMemberNotifications() {
  const { user } = useAuthContext();
  return useQuery({
    queryKey: [...memberNotificationsKey(user?.id), "latest"],
    queryFn: () => fetchNotifications(user!.id, 5),
    enabled: !!user?.id,
    staleTime: BELL_STALE_MS,
    refetchInterval: BELL_REFRESH_INTERVAL_MS,
    refetchOnWindowFocus: true,
  });
}

/**
 * Mark read / unread - never delete (the purge-old-notifications job owns deletion).
 * `id: "all"` marks every unread notification read.
 */
export function useSetNotificationRead() {
  const { user } = useAuthContext();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, isRead }: { id: string | "all"; isRead: boolean }) => {
      if (!user?.id) return;
      const base = supabase.from("notifications").update({ is_read: isRead });
      const { error } = id === "all"
        ? await base.eq("user_id", user.id).eq("is_read", false)
        : await base.eq("id", id);
      if (error) throw error;
    },
    // Flip it in every cached list straight away; the refetch below confirms it.
    onMutate: ({ id, isRead }) => {
      queryClient.setQueriesData<MemberNotification[]>(
        { queryKey: memberNotificationsKey(user?.id) },
        (old) => old?.map((n) => (id === "all" || n.id === id ? { ...n, is_read: isRead } : n)),
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: memberNotificationsKey(user?.id) }),
  });
}

/**
 * Opening the page an important update leads to reads it: the page already shows what the update
 * says, so its unread updates are marked read and never pop up later. Called only by a page that
 * names one item (an invoice) - a general page such as `/user/schedule` would read every update
 * that links there.
 */
export function useReadNotificationsLinkedTo(path: string | undefined) {
  const { user } = useAuthContext();
  const queryClient = useQueryClient();
  const { data: all = [] } = useMemberNotifications();
  const { mutate } = useMutation({
    mutationFn: async (ids: string[]) => {
      const { error } = await supabase.from("notifications").update({ is_read: true }).in("id", ids);
      if (error) throw error;
    },
    onMutate: (ids) => {
      queryClient.setQueriesData<MemberNotification[]>(
        { queryKey: memberNotificationsKey(user?.id) },
        (old) => old?.map((n) => (ids.includes(n.id) ? { ...n, is_read: true } : n)),
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: memberNotificationsKey(user?.id) }),
  });
  const unread = path ? all.filter((n) => !n.is_read && n.link_to === path).map((n) => n.id).join(",") : "";
  useEffect(() => {
    if (unread) mutate(unread.split(","));
  }, [unread, mutate]);
}
