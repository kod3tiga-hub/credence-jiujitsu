import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuthContext } from "@/contexts/AuthContext";
import { useMemberNotifications, useSetNotificationRead, type MemberNotification } from "@/hooks/useMemberNotifications";
import { usePortalSettings } from "@/hooks/usePortalSettings";
import { popupMode } from "@/services/portal/portalPrefs";
import {
  isImportantNotification,
  isPastSpecialEvent,
  notificationCta,
  notificationTag,
} from "@/services/portal/notificationKind";
import { todayJakartaYmd } from "@/lib/format";
import { resolveNotificationLink } from "@/lib/notificationLinks";
import { notificationTime } from "@/lib/portalFormat";
import { getImageFallbackUrl, getOptimizedImageUrl } from "@/lib/imageDelivery";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { PButton, PRIMARY_BTN, SECONDARY_BTN } from "@/components/portal/PortalUI";
import { PORTAL_PATHS } from "@/components/portal/portalRoutes";
import { NotificationIcon } from "@/components/portal/NotificationIcon";
import { portalOverlays, usePortalOverlays } from "@/components/portal/portalOverlays";
import { ExitFade } from "@/components/portal/PortalMotion";

/**
 * The important-update pop-up. Unread booking changes, payment results and special events pop up -
 * in full, as a small reminder, or not at all (Profile → Notifications → Important updates). They
 * always stay in Notifications; "Later" only stops this device popping that one up again. Desktop
 * shows it on Home; the phone on every page but Notifications. Never over the app tour.
 */

/**
 * The session a "Special event" notification announces. The notification links to
 * `/user/book-class?date=<date>&session=<schedule id>`, which names it.
 */
function specialSessionOf(n: MemberNotification): { scheduleId: string; date: string } | null {
  const query = (n.link_to || "").split("?")[1];
  if (!query) return null;
  const params = new URLSearchParams(query);
  const date = params.get("date");
  const scheduleId = params.get("session");
  return date && scheduleId ? { scheduleId, date } : null;
}

/** That special class's poster (`special_classes` is publicly readable), or null. */
async function fetchSpecialPoster(scheduleId: string, date: string): Promise<string | null> {
  const { data } = await supabase
    .from("special_classes")
    .select("poster_url")
    .eq("schedule_id", scheduleId)
    .eq("session_date", date)
    .maybeSingle();
  return (data as { poster_url: string | null } | null)?.poster_url || null;
}

function Poster({ src, className }: { src: string; className?: string }) {
  return (
    <div className={cn("flex shrink-0 justify-center overflow-hidden bg-black", className)}>
      <img
        src={getOptimizedImageUrl(src, { width: 960, quality: 80, format: "webp" })}
        alt=""
        decoding="async"
        onError={(e) => {
          const img = e.currentTarget;
          const original = getImageFallbackUrl(src);
          if (img.src !== original) img.src = original;
        }}
        className="h-full w-auto max-w-full object-contain"
      />
    </div>
  );
}

const dismissKey = (userId: string) => `portal-pop-later:${userId}`;

function readDismissed(userId: string | undefined): Set<string> {
  if (!userId) return new Set();
  try {
    return new Set(JSON.parse(localStorage.getItem(dismissKey(userId)) || "[]"));
  } catch {
    return new Set();
  }
}

const SAMPLE: MemberNotification = {
  id: "__preview",
  title: "Schedule Changed",
  message: "This is how a booking change, a payment result or a special event appears. It also stays in Notifications.",
  is_read: false,
  link_to: PORTAL_PATHS.notifications,
  created_at: new Date().toISOString(),
};

/** The pop-up; it fades out instead of vanishing when it closes (`ExitFade`). */
export function ImportantUpdates({ desktop }: { desktop: boolean }) {
  return <ExitFade>{useImportantUpdatesView(desktop)}</ExitFade>;
}

function useImportantUpdatesView(desktop: boolean) {
  const { user } = useAuthContext();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const overlays = usePortalOverlays();
  const { data: settings } = usePortalSettings();
  const { data: all = [] } = useMemberNotifications();
  const setRead = useSetNotificationRead();
  const [dismissed, setDismissed] = useState<Set<string>>(() => readDismissed(user?.id));

  useEffect(() => setDismissed(readDismissed(user?.id)), [user?.id]);

  const dismiss = (ids: string[]) => {
    const next = new Set(dismissed);
    ids.forEach((id) => next.add(id));
    setDismissed(next);
    if (!user?.id) return;
    try {
      localStorage.setItem(dismissKey(user.id), JSON.stringify(Array.from(next).slice(-200)));
    } catch {
      // Per-device convenience only.
    }
  };

  // A special class whose date has passed is no longer news; it stays in Notifications.
  const today = todayJakartaYmd();
  const queue = useMemo(
    () =>
      all.filter(
        (n) => !n.is_read && isImportantNotification(n) && !dismissed.has(n.id) && !isPastSpecialEvent(n, today),
      ),
    [all, dismissed, today],
  );

  // The poster of the special class the update on screen announces, read straight from that
  // row - the pop-up waits for it so the photo is there when the pop-up opens.
  const head = queue[0];
  const session = head && notificationTag(head)?.kind === "special" ? specialSessionOf(head) : null;
  const { data: poster = null, isPending: posterPending } = useQuery({
    queryKey: ["special-poster", session?.scheduleId, session?.date],
    enabled: !!session,
    staleTime: 5 * 60_000,
    queryFn: () => fetchSpecialPoster(session!.scheduleId, session!.date),
  });
  const posterReady = !session || !posterPending;

  const preview = overlays.preview;
  const mode = preview ?? popupMode(settings?.notification_prefs);
  const onPage = desktop ? pathname === PORTAL_PATHS.home : !pathname.startsWith(PORTAL_PATHS.notifications);
  const list = preview ? (queue.length ? queue : [SAMPLE]) : queue;
  const show =
    !overlays.tour && !overlays.celebration && list.length > 0 && mode !== "off" && (!!preview || onPage) &&
    (list[0] !== head || posterReady);
  if (!show) return null;

  const n = list[0];
  const tag = notificationTag(n) ?? { kind: "booked" as const, tag: "Your booking changed", color: "#fbbf24", bg: "rgba(251,191,36,.10)", important: true };
  const count = list.length > 1 ? `1 of ${list.length}` : preview ? "Preview" : "";
  const endPreview = () => portalOverlays.endPreview();

  const open = (x: MemberNotification) => {
    if (preview) return endPreview();
    if (!x.is_read) setRead.mutate({ id: x.id, isRead: true });
    navigate(resolveNotificationLink(x, "member"));
  };
  const later = () => (preview ? endPreview() : dismiss([n.id]));
  const openAll = () => {
    if (preview) endPreview();
    else dismiss(list.map((x) => x.id));
    navigate(PORTAL_PATHS.notifications);
  };
  const icon = <NotificationIcon tag={tag} size={40} />;

  if (mode === "compact") {
    if (desktop)
      return (
        <div role="status" className="portal fixed bottom-6 right-6 z-[60] flex w-[360px] flex-col gap-2 rounded-xl border border-portal-edge bg-portal-card p-4 font-sans text-white shadow-[0_12px_40px_rgba(0,0,0,.5)] animate-portal-in">
          <div className="flex items-center justify-between gap-3">
            <span className="truncate text-[12px] font-bold uppercase tracking-[.08em]" style={{ color: tag.color }}>{tag.tag}</span>
            <button type="button" aria-label="Close" onClick={later} className="flex h-8 w-8 flex-none items-center justify-center rounded-lg border-0 bg-transparent text-portal-sub hover:text-white">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M18 6 6 18M6 6l12 12" /></svg>
            </button>
          </div>
          {poster && <Poster src={poster} className="h-36 rounded-lg" />}
          <span className="text-[16px] font-semibold leading-[1.3]">{n.title}</span>
          <span className="line-clamp-2 text-[14px] leading-[1.5] text-portal-sub">{n.message}</span>
          <button type="button" onClick={() => open(n)} className="self-start border-0 bg-transparent p-0 text-[14px] font-bold text-portal-sage">{notificationCta(tag.kind)}</button>
        </div>
      );
    return (
      <div role="status" className="portal portal-drop-in fixed inset-x-4 top-[80px] z-[60] flex items-center gap-3 rounded-xl border border-portal-edge bg-portal-card px-3.5 py-3 font-sans text-white shadow-[0_8px_24px_rgba(0,0,0,.4)]">
        <span className="relative flex h-9 w-9 flex-none items-center justify-center rounded-full bg-portal-raised">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></svg>
          <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-portal-red" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[15px] font-bold leading-[1.3]">{list.length} new important {list.length === 1 ? "update" : "updates"}</span>
          <span className="truncate text-[13px] text-portal-sub">Tap the bell to read</span>
        </span>
        <button type="button" onClick={openAll} className="min-h-11 flex-none border-0 bg-transparent px-1 text-[15px] font-bold text-portal-sage">View</button>
        <button type="button" aria-label="Close" onClick={() => (preview ? endPreview() : dismiss(list.map((x) => x.id)))} className="-m-1 flex h-11 w-11 flex-none items-center justify-center rounded-lg border-0 bg-transparent text-portal-sub">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M18 6 6 18M6 6l12 12" /></svg>
        </button>
      </div>
    );
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Important update" className="portal fixed inset-0 z-[60] flex items-center justify-center px-4 font-sans text-white">
      <div className="absolute inset-0 bg-black/[.72]" onClick={later} />
      <div className={cn("relative flex max-h-[calc(100dvh-32px)] w-full flex-col overflow-y-auto overflow-x-hidden rounded-2xl border border-portal-edge bg-portal-card shadow-[0_24px_60px_rgba(0,0,0,.55)]", desktop ? "animate-portal-in" : "portal-dialog-in", desktop ? "max-w-[480px]" : "max-w-[400px]")}>
        <span className="h-1 w-full" style={{ background: tag.color }} />
        {poster && <Poster src={poster} className={desktop ? "h-[300px]" : "h-[220px]"} />}
        {desktop ? (
          <div className="flex flex-col gap-3 p-6">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[13px] font-bold uppercase tracking-[.06em]" style={{ color: tag.color }}>{tag.tag}</span>
              {count && <span className="text-[13px] text-portal-sub">{count}</span>}
            </div>
            <span className="text-[26px] font-bold leading-[1.2]">{n.title}</span>
            <span className="text-[16px] leading-[1.55] text-portal-soft">{n.message}</span>
            <span className="text-[13px] text-portal-sub">{notificationTime(n.created_at)}</span>
            <div className="mt-2 flex justify-end gap-2.5">
              <PButton tier="secondary" onClick={later} className={cn(SECONDARY_BTN, "min-h-12 px-5 text-[15px]")}>Later</PButton>
              <PButton tier="primary" onClick={() => open(n)} className={cn(PRIMARY_BTN, "min-h-12 px-6 text-[16px]")}>{notificationCta(tag.kind)}</PButton>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3.5 p-5">
            <div className="flex items-center gap-3">
              {icon}
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-[13px] font-bold uppercase tracking-[.08em]" style={{ color: tag.color }}>{tag.tag}</span>
                <span className="text-[13px] text-portal-sub">{notificationTime(n.created_at)}</span>
              </span>
              {count && <span className="flex-none text-[14px] font-bold text-portal-sub">{count}</span>}
              <button type="button" aria-label="Close" onClick={later} className="-m-1 flex h-11 w-11 flex-none items-center justify-center rounded-lg border-0 bg-transparent text-white">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M18 6 6 18M6 6l12 12" /></svg>
              </button>
            </div>
            <span className="text-[22px] font-bold leading-[1.25]">{n.title}</span>
            <span className="text-[16px] leading-[1.5] text-portal-soft">{n.message}</span>
            <PButton tier="primary" onClick={() => open(n)} className={cn(PRIMARY_BTN, "min-h-[52px] w-full text-[16px]")}>{notificationCta(tag.kind)}</PButton>
            <PButton tier="secondary" onClick={later} className={cn(SECONDARY_BTN, "min-h-[52px] w-full text-[16px]")}>{list.length > 1 ? "Close · Next" : "Close"}</PButton>
            <button type="button" onClick={openAll} className="flex min-h-10 items-center justify-center gap-1.5 border-0 bg-transparent text-[14px] font-semibold text-portal-soft">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></svg>
              Saved in Notifications · Open all
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
