import { useState, type ReactNode } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import * as Popover from "@radix-ui/react-popover";
import { cn } from "@/lib/utils";
import { OfflineBanner } from "@/components/shared/OfflineBanner";
import { useIsPortalDesktop, useIsPortalWide } from "@/hooks/usePortalLayout";
import {
  useLatestMemberNotifications, useSetNotificationRead, useUnreadMemberNotifications, type MemberNotification,
} from "@/hooks/useMemberNotifications";
import { useClock, useCoachAttendance, useCoachDates, useCoachSelf, useCoachTimetable, teachingOf } from "@/hooks/useCoachPortal";
import { resolveNotificationLink } from "@/lib/notificationLinks";
import { shortDay } from "@/lib/portalFormat";
import { teachingState, hhmm } from "@/services/portal/coachTeaching";
import { beltRingColor } from "@/components/portal/portalTheme";
import { PortalAvatar } from "@/components/portal/PortalUI";
import { LogoutDialog, NotificationRows } from "@/components/portal/MemberShell";
import { useScrolledTitle } from "@/components/portal/useScrolledTitle";
import { BACK_NAV_STATE, PortalMotionProvider, RouteMotion } from "@/components/portal/PortalMotion";
import emblem96 from "@/assets/IMG_3134-96.webp";
import emblem160 from "@/assets/IMG_3134-160.webp";
import wordmark from "@/assets/credence-wordmark.webp";

/**
 * The coach portal shell: a sidebar Check-In · Schedule · History · Profile with the COACH badge
 * from `lg`, and on the phone a header (logo or back, COACH, bell) with three tabs Coach ·
 * Schedule · Profile. The coach portal uses the sage accent, not the blue `coach` token.
 */

export const COACH_PATHS = {
  home: "/user/coach",
  schedule: "/user/coach/schedule",
  history: "/user/coach/history",
  profile: "/user/coach/profile",
  personal: "/user/coach/profile/personal",
  cls: "/user/coach/class",
  notifications: "/user/notifications",
  news: "/user/news",
} as const;

type CoachSection = "home" | "schedule" | "history" | "profile";

function sectionOf(path: string): CoachSection | null {
  if (path === COACH_PATHS.home) return "home";
  if (path.startsWith(COACH_PATHS.schedule) || path.startsWith(COACH_PATHS.cls) || path === "/user/schedule" || path.startsWith("/user/bookings/")) return "schedule";
  if (path.startsWith(COACH_PATHS.history)) return "history";
  if (path.startsWith(COACH_PATHS.profile)) return "profile";
  return null;
}

const CRUMB: Record<CoachSection, string> = { home: "Coach · Today", schedule: "Schedule", history: "History", profile: "Profile" };

/** The desktop crumb of a page outside the four sections (shared with members). */
function sharedCrumb(path: string): string {
  if (path === COACH_PATHS.news) return "News & Events";
  if (path.startsWith(`${COACH_PATHS.news}/`)) return "News & Events · Post";
  return "Notifications";
}

const IC: Record<CoachSection, [string, string]> = {
  home: ["M9 12l2 2 4-4", "M12 22c5.5 0 10-4.5 10-10S17.5 2 12 2 2 6.5 2 12s4.5 10 10 10z"],
  schedule: ["M8 2v4M16 2v4M3 10h18", "M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"],
  history: ["M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8", "M3 3v5h5M12 7v5l4 2"],
  profile: ["M12 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8z", "M4 21a8 8 0 0 1 16 0"],
};

const Icon = ({ d, size = 20, stroke = "currentColor", width = 2 }: { d: string[]; size?: number; stroke?: string; width?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" className="flex-none" aria-hidden>
    {d.filter(Boolean).map((p) => <path key={p} d={p} />)}
  </svg>
);

const BELL = ["M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9", "M13.7 21a2 2 0 0 1-3.4 0"];

export function CoachBadge({ className }: { className?: string }) {
  return (
    <span className={cn("self-start whitespace-nowrap rounded-full border border-[rgba(141,176,151,.35)] bg-[rgba(141,176,151,.12)] font-bold tracking-[.08em] text-portal-sage", className)}>
      COACH
    </span>
  );
}

/** A check-out that is due now (a session ended while checked in) - the sidebar dot. */
function useCheckOutDue() {
  const { today } = useCoachDates();
  const now = useClock();
  const { mine } = useCoachTimetable(today, 1);
  const { data: attendance = [] } = useCoachAttendance(today);
  return (mine.get(today) ?? []).some((s) => {
    const t = teachingOf(s);
    const att = attendance.find((a) => a.schedule_id === s.scheduleId && a.session_date === today);
    const st = teachingState(t, att, today, now);
    return st.kind === "in" && now > Number(s.end.slice(0, 2)) * 60 + Number(s.end.slice(3));
  });
}

function useOpenNotification(close: () => void) {
  const navigate = useNavigate();
  const setRead = useSetNotificationRead();
  return (n: MemberNotification) => {
    if (!n.is_read) setRead.mutate({ id: n.id, isRead: true });
    close();
    navigate(resolveNotificationLink(n, "member"));
  };
}

function DesktopCoachShell({ children }: { children: ReactNode }) {
  const wide = useIsPortalWide();
  const { pathname } = useLocation();
  const section = sectionOf(pathname);
  const { data: coach } = useCoachSelf();
  const { data: latest = [] } = useLatestMemberNotifications();
  const { data: unread = [] } = useUnreadMemberNotifications();
  const setRead = useSetNotificationRead();
  const [bellOpen, setBellOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const due = useCheckOutDue();
  const now = useClock();
  const { today } = useCoachDates();
  const open = useOpenNotification(() => setBellOpen(false));
  const name = coach?.full_name || "Coach";
  const photo = coach?.profile_image || coach?.photo_url || "";
  const nav: [CoachSection, string, string][] = [["home", "Check-In", COACH_PATHS.home], ["schedule", "Schedule", COACH_PATHS.schedule], ["history", "History", COACH_PATHS.history], ["profile", "Profile", COACH_PATHS.profile]];

  return (
    <div className="portal grid min-h-screen bg-portal-bg font-sans text-white" style={{ gridTemplateColumns: `${wide ? "248px" : "76px"} minmax(0,1fr)` }}>
      <aside className="sticky top-0 flex h-screen flex-col gap-[14px] border-r border-portal-line bg-portal-bg p-4">
        <Link to={COACH_PATHS.home} className="flex items-center gap-2.5 px-2 text-white no-underline hover:text-white">
          {wide ? (
            <span className="flex min-w-0 flex-col items-start gap-1.5">
              <img src={wordmark} alt="Credence Jiu Jitsu" className="h-9 w-auto max-w-full object-contain" />
              <CoachBadge className="px-2 py-0.5 text-[11px]" />
            </span>
          ) : (
            <img src={emblem96} srcSet={`${emblem96} 96w, ${emblem160} 160w`} sizes="36px" alt="Credence Jiu Jitsu" className="h-9 w-9 flex-none object-contain" />
          )}
        </Link>
        <nav className="flex flex-col gap-0.5" aria-label="Coach portal">
          {nav.map(([k, label, to]) => {
            const on = section === k;
            return (
              <Link
                key={k}
                to={to}
                aria-current={on ? "page" : undefined}
                title={wide ? undefined : label}
                className={cn(
                  "flex min-h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] font-semibold no-underline transition-colors hover:bg-portal-hover",
                  on ? "bg-[rgba(141,176,151,.12)] text-portal-sage hover:text-portal-sage" : "text-portal-soft hover:text-portal-soft",
                )}
              >
                <Icon d={IC[k]} />
                {wide && <span className="flex-1">{label}</span>}
                {k === "home" && due && <span className="h-2 w-2 rounded-full bg-portal-amber" />}
              </Link>
            );
          })}
        </nav>
        <div className="flex-1" />
        <Link to={COACH_PATHS.profile} className="flex w-full items-center gap-2.5 rounded-xl border border-portal-line bg-portal-card p-2.5 text-left no-underline">
          <PortalAvatar photo={photo} name={name} size={36} fontSize={12} ring={beltRingColor(coach?.belt_rank)} />
          {wide && (
            <span className="flex min-w-0 flex-1 flex-col gap-px">
              <span className="truncate text-[15px] font-semibold text-white">{name}</span>
              <span className="text-[13px] text-portal-sub">{coach?.title || "Coach"}</span>
            </span>
          )}
        </Link>
        <button type="button" aria-label="Sign Out" onClick={() => setLogoutOpen(true)} className="-mt-1.5 flex min-h-10 w-full items-center gap-3 rounded-xl bg-transparent px-3 text-left text-[15px] font-semibold text-portal-red hover:bg-[rgba(248,113,113,.08)]">
          <Icon d={["M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4", "m16 17 5-5-5-5M21 12H9"]} />
          {wide && <span>Sign Out</span>}
        </button>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-[68px] items-center gap-4 border-b border-portal-line bg-[rgba(10,10,10,.92)] px-[clamp(20px,3vw,40px)] backdrop-blur-[8px]">
          <span className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-sub">{section ? CRUMB[section] : sharedCrumb(pathname)}</span>
          <div className="flex-1" />
          <span className="flex items-center gap-2 whitespace-nowrap text-[15px] text-portal-soft">
            <Icon d={["M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0", "M12 6v6l4 2"]} size={16} stroke="#8db097" />
            {shortDay(today)} · {hhmm(now)} WIB
          </span>
          <Popover.Root open={bellOpen} onOpenChange={setBellOpen}>
            <Popover.Trigger asChild>
              <button type="button" aria-label="Notifications" className={cn("relative flex h-11 w-11 items-center justify-center rounded-xl border border-portal-line", bellOpen ? "bg-portal-chip" : "bg-transparent")}>
                <Icon d={BELL} stroke="#ffffff" />
                {unread.length > 0 && <span className="absolute right-[10px] top-[9px] h-[9px] w-[9px] rounded-full border-2 border-portal-bg bg-portal-danger" />}
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content align="end" sideOffset={8} className="portal z-50 max-h-[70vh] w-[400px] overflow-y-auto rounded-xl border border-portal-edge bg-portal-card py-2 font-sans text-white shadow-[0_20px_48px_rgba(0,0,0,.5)] outline-none animate-portal-up">
                <div className="flex items-center justify-between px-[18px] pb-2 pt-2.5">
                  <span className="text-[17px] font-bold">Notifications</span>
                  <button type="button" onClick={() => setRead.mutate({ id: "all", isRead: true })} className="min-h-9 bg-transparent px-1 text-[14px] font-bold text-portal-sage">Mark all read</button>
                </div>
                <NotificationRows rows={latest} onOpen={open} />
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        </header>
        <OfflineBanner surface="portal" className="sticky top-[68px] z-20 px-[clamp(20px,3vw,40px)]" boxClassName="mt-4" />
        <main className="flex w-full max-w-[1320px] flex-1 flex-col gap-7 px-[clamp(20px,3vw,40px)] pb-16 pt-8">{children}</main>
      </div>
      <LogoutDialog open={logoutOpen} onOpenChange={setLogoutOpen} desktop />
    </div>
  );
}

/** The phone header's back target for a coach sub-page. */
function backOf(path: string, state: unknown): { label: string; to: string } | null {
  const s = (state || {}) as { backLabel?: string; backTo?: string };
  if (s.backLabel && s.backTo) return { label: s.backLabel, to: s.backTo };
  if (path.startsWith(COACH_PATHS.personal)) return { label: "Profile", to: COACH_PATHS.profile };
  if (path.startsWith(COACH_PATHS.history)) return { label: "Coach", to: COACH_PATHS.home };
  if (path.startsWith(COACH_PATHS.cls)) return { label: "Schedule", to: COACH_PATHS.schedule };
  if (path === COACH_PATHS.notifications) return { label: "Coach", to: COACH_PATHS.home };
  if (path === COACH_PATHS.news) return { label: "Coach", to: COACH_PATHS.home };
  if (path.startsWith(`${COACH_PATHS.news}/`)) return { label: "News & Events", to: COACH_PATHS.news };
  if (path.startsWith("/user/bookings/") || path === "/user/schedule") return { label: "Schedule", to: COACH_PATHS.schedule };
  return null;
}

function MobileCoachShell({ children }: { children: ReactNode }) {
  const { pathname, state } = useLocation();
  const navigate = useNavigate();
  const section = sectionOf(pathname);
  const back = backOf(pathname, state);
  const topTitle = useScrolledTitle(pathname);
  const { data: unread = [] } = useUnreadMemberNotifications();
  const { data: coach } = useCoachSelf();
  const name = coach?.full_name || "Coach";
  const photo = coach?.profile_image || coach?.photo_url || "";
  const tab = section === "history" ? "home" : section;
  const color = (k: string) => (tab === k ? "#8db097" : "#a6a6a6");
  const tabs: [CoachSection, string][] = [["home", "Coach"], ["schedule", "Schedule"], ["profile", "Profile"]];

  return (
    <div className="portal flex min-h-screen flex-col bg-portal-bg font-sans text-white">
      <div data-portal-header="" className="sticky top-0 z-40 flex items-center gap-2.5 border-b border-portal-edge bg-portal-bg px-6 pb-3 pt-[calc(12px+env(safe-area-inset-top))]">
        {back ? (
          <button type="button" onClick={() => navigate(back.to, { state: BACK_NAV_STATE })} aria-label={topTitle ? `Back to ${back.label}` : undefined} className="flex h-12 flex-none items-center gap-1 bg-transparent pr-1.5">
            <Icon d={["m15 18-6-6 6-6"]} size={22} stroke="#8db097" />
            {!topTitle && <span className="text-[16px] font-bold text-portal-sage">{back.label}</span>}
          </button>
        ) : (
          <Link to={COACH_PATHS.home} aria-label="Coach home" className="flex-none">
            <img src={emblem160} alt="Credence Jiu Jitsu" className="h-[45px] w-[45px] flex-none object-contain opacity-95" />
          </Link>
        )}
        {/* Scrolled past a long page's title: the title takes the badge's place in the bar. */}
        {topTitle ? (
          <span key="title" className="min-w-0 flex-1 truncate text-[16px] font-semibold text-white animate-portal-up">{topTitle}</span>
        ) : (
          <>
            <CoachBadge className="flex-none self-center px-2.5 py-[3px] text-[12px]" />
            <div className="flex-1" />
          </>
        )}
        <button type="button" aria-label="Notifications" onClick={() => navigate(COACH_PATHS.notifications)} className="relative flex h-12 w-12 flex-none items-center justify-center bg-transparent p-0">
          <Icon d={BELL} size={24} stroke="#ffffff" />
          {unread.length > 0 && <span className="portal-dot-in absolute right-[11px] top-2.5 h-2.5 w-2.5 rounded-full border-2 border-portal-bg bg-portal-danger" />}
        </button>
      </div>
      <main className="flex flex-1 flex-col overflow-x-hidden px-6 pt-6 pb-[calc(96px+env(safe-area-inset-bottom))]">
        <RouteMotion isTabRoot={isCoachTabRoot} className="gap-6">{children}</RouteMotion>
      </main>
      <OfflineBanner
        surface="portal"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(80px+env(safe-area-inset-bottom))] z-30 px-4"
        boxClassName="pointer-events-auto shadow-[0_16px_40px_rgba(0,0,0,.5)]"
      />
      <nav data-tabbar="" aria-label="Coach portal" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 border-t border-portal-edge bg-portal-bg px-1 pt-2 pb-[calc(8px+env(safe-area-inset-bottom))]">
        {tabs.map(([k, label]) => (
          <button key={k} type="button" onClick={() => navigate(COACH_PATHS[k])} aria-current={tab === k ? "page" : undefined} className="flex min-h-14 flex-col items-center justify-center gap-1 bg-transparent p-0">
            {k === "profile" ? (
              <PortalAvatar photo={photo} name={name} size={26} fontSize={10} selected={tab === k ? "#8db097" : "#4d4d4d"} />
            ) : (
              <Icon d={IC[k]} size={22} stroke={color(k)} />
            )}
            <span className="whitespace-nowrap text-[12px] font-bold transition-colors duration-220 ease-portal-out" style={{ color: color(k) }}>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

/** A phone tab's own page (Coach, Schedule, Profile): moving between two of them crossfades. */
const isCoachTabRoot = (path: string) => path === COACH_PATHS.home || path === COACH_PATHS.schedule || path === COACH_PATHS.profile;

export default function CoachShell() {
  const desktop = useIsPortalDesktop();
  return (
    <PortalMotionProvider>
      {desktop ? <DesktopCoachShell><Outlet /></DesktopCoachShell> : <MobileCoachShell><Outlet /></MobileCoachShell>}
    </PortalMotionProvider>
  );
}
