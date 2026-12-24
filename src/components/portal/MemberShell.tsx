import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import * as Popover from "@radix-ui/react-popover";
import { cn } from "@/lib/utils";
import { OfflineBanner } from "@/components/shared/OfflineBanner";
import { useAuthContext } from "@/contexts/AuthContext";
import { useMemberContext } from "@/contexts/MemberContext";
import { useIsPortalDesktop, useIsPortalWide } from "@/hooks/usePortalLayout";
import { useUpcomingBookingCount } from "@/hooks/useMemberPortal";
import {
  useLatestMemberNotifications, useSetNotificationRead, useUnreadMemberNotifications,
  type MemberNotification,
} from "@/hooks/useMemberNotifications";
import { resolveNotificationLink } from "@/lib/notificationLinks";
import { notificationTag } from "@/services/portal/notificationKind";
import { NotificationIcon } from "@/components/portal/NotificationIcon";
import { notificationTime } from "@/lib/portalFormat";
import { getMemberAudience } from "@/lib/agePolicy";
import { haptic } from "@/lib/portalMotion";
import { PButton, PortalAvatar, PortalDialog, PortalSheetDialog, PRIMARY_BTN, SECONDARY_BTN } from "@/components/portal/PortalUI";
import { beltName, beltRingColor, firstNameOf } from "@/components/portal/portalTheme";
import { PORTAL_PATHS, portalRouteMeta, resolveBack, type PortalSection } from "@/components/portal/portalRoutes";
import { PortalTour } from "@/components/portal/PortalTour";
import { useScrolledTitle } from "@/components/portal/useScrolledTitle";
import { ImportantUpdates } from "@/components/portal/ImportantUpdates";
import { BACK_NAV_STATE, BottomSheet, PortalMotionProvider, RouteMotion } from "@/components/portal/PortalMotion";
import { MilestoneLayer } from "@/components/portal/Milestones";
import { INSTALL_LINE, PHONE_ICON_PATHS } from "@/lib/installApp";
import { useInstallHow } from "@/hooks/useInstallOffer";
import emblem96 from "@/assets/IMG_3134-96.webp";
import emblem160 from "@/assets/IMG_3134-160.webp";
import wordmark from "@/assets/credence-wordmark.webp";

/**
 *  Only the chrome lives here - every page renders into <Outlet />.
 */

// Sidebar icons: two stroke paths each.
const NAV_ICON: Record<Exclude<PortalSection, null>, [string, string]> = {
  home: ["M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z", ""],
  book: ["M8 2v4M16 2v4M3 10h18", "M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"],
  bookings: ["M9 11l3 3L22 4", "M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"],
  progress: ["M3 3v18h18", "M7 15l4-4 3 3 5-6"],
  membership: ["M2 7h20v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z", "M2 11h20M6 16h4"],
  shop: ["M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z", "M3 6h18M16 10a4 4 0 0 1-8 0"],
  profile: ["M12 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8z", "M4 21a8 8 0 0 1 16 0"],
};

const NAV: { key: Exclude<PortalSection, null>; label: string; to: string }[] = [
  { key: "home", label: "Home", to: PORTAL_PATHS.home },
  { key: "book", label: "Book", to: PORTAL_PATHS.book },
  { key: "bookings", label: "My Bookings", to: PORTAL_PATHS.bookings },
  { key: "progress", label: "Progress", to: PORTAL_PATHS.progress },
  { key: "membership", label: "Membership", to: PORTAL_PATHS.membership },
  { key: "shop", label: "Shop", to: PORTAL_PATHS.shop },
  { key: "profile", label: "Profile", to: PORTAL_PATHS.profile },
];

const Icon = ({ d, size = 20, className, stroke = "currentColor", width = 2 }: { d: [string, string?]; size?: number; className?: string; stroke?: string; width?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" className={cn("flex-none", className)} aria-hidden>
    {d.filter(Boolean).map((p) => <path key={p} d={p} />)}
  </svg>
);

const BELL: [string, string] = ["M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9", "M13.7 21a2 2 0 0 1-3.4 0"];
const SHIELD: [string] = ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"];
const CHEVRON_LEFT: [string] = ["m15 18-6-6 6-6"];
const CHECK: [string] = ["M20 6 9 17l-5-5"];

/** A round avatar with the belt ring (`PortalAvatar`). */
const Avatar = ({ photo, name, size, ring, className }: { photo?: string | null; name: string; size: number; ring?: string; className?: string }) => (
  <PortalAvatar photo={photo} name={name} size={size} ring={ring} className={className} />
);

function useMemberRows() {
  const { members, activeMemberId, setActiveMemberId } = useMemberContext();
  return members.map((m) => {
    const audience = m.relation === "child" ? "kids" : getMemberAudience(m.date_of_birth);
    return {
      id: m.id,
      name: m.full_name || "Member",
      photo: m.profile_photo_url,
      ring: beltRingColor(m.belt_rank),
      belt: beltName(m.belt_rank),
      role: m.relation === "self" ? `You · ${audience === "kids" ? "Kids program" : "Adults"}` : "Child · Kids program",
      relation: `${audience === "kids" ? "Kids" : "Adults"} · ${beltName(m.belt_rank)}`,
      on: m.id === activeMemberId,
      pick: () => setActiveMemberId(m.id),
    };
  });
}

// Notifications dropdown (desktop)

export function NotificationRows({ rows, onOpen }: { rows: MemberNotification[]; onOpen: (n: MemberNotification) => void }) {
  if (!rows.length)
    return <p className="m-0 border-t border-portal-line px-[18px] py-3.5 text-[15px] text-portal-sub">You’re all caught up.</p>;
  return (
    <>
      {rows.map((n) => {
        const tag = notificationTag(n);
        return (
        <button
          key={n.id}
          type="button"
          data-tier="ghost"
          onClick={() => onOpen(n)}
          className="flex w-full items-start gap-2.5 border-0 border-t border-portal-line bg-transparent px-[18px] py-3.5 text-left hover:bg-portal-hover"
        >
          <span className="mt-[7px] h-2 w-2 flex-none rounded-full" style={{ background: n.is_read ? "transparent" : "#8db097" }} />
          <NotificationIcon tag={tag} size={32} />
          <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
            {tag && <span className="text-[12px] font-bold uppercase tracking-[.06em]" style={{ color: tag.color }}>{tag.tag}</span>}
            <span className="text-[15px] font-semibold text-white">{n.title}</span>
            <span className="text-[14px] leading-[1.5] text-portal-sub">{n.message}</span>
            <span className="text-[13px] text-portal-dim">{notificationTime(n.created_at)}</span>
          </span>
        </button>
        );
      })}
    </>
  );
}

// Logout

function useLogout() {
  const { signOut } = useAuthContext();
  const navigate = useNavigate();
  return async () => {
    await signOut();
    navigate("/login", { replace: true });
  };
}

export function LogoutDialog({ open, onOpenChange, desktop }: { open: boolean; onOpenChange: (o: boolean) => void; desktop: boolean }) {
  const logout = useLogout();
  if (desktop)
    return (
      <PortalDialog open={open} onOpenChange={onOpenChange} width={420} label="Sign Out">
        <span className="text-[24px] font-bold">Sign Out?</span>
        <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">Are you sure you want to sign out? You will need to sign in again to use your account.</p>
        <div className="mt-1 flex justify-end gap-2.5">
          <PButton tier="secondary" onClick={() => onOpenChange(false)} className={cn(SECONDARY_BTN, "min-h-12 px-5 text-[15px]")}>Cancel</PButton>
          <PButton
            tier="secondary"
            onClick={logout}
            className="min-h-12 whitespace-nowrap rounded-xl border border-[rgba(239,68,68,.4)] bg-[rgba(239,68,68,.12)] px-6 text-[15px] font-bold text-portal-red"
          >
            Sign Out
          </PButton>
        </div>
      </PortalDialog>
    );
  return (
    <PortalSheetDialog
      open={open}
      onOpenChange={onOpenChange}
      label="Sign Out"
      actions={
        <>
          <PButton tier="secondary" onClick={() => onOpenChange(false)} className="min-h-[52px] whitespace-nowrap rounded-xl border border-portal-edge bg-portal-card text-[16px] font-bold text-white">Cancel</PButton>
          <PButton tier="primary" onClick={logout} className="min-h-[52px] whitespace-nowrap rounded-xl bg-portal-danger text-[16px] font-bold text-portal-bg">Sign Out</PButton>
        </>
      }
    >
      <div className="mb-2.5 text-[24px] font-semibold leading-[1.2]">Sign Out?</div>
      <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">Are you sure you want to sign out? You will need to sign in again to use your account.</p>
    </PortalSheetDialog>
  );
}

// Desktop

function DesktopShell({ children }: { children: ReactNode }) {
  const wide = useIsPortalWide();
  const location = useLocation();
  const navigate = useNavigate();
  const meta = portalRouteMeta(location.pathname);
  const back = resolveBack(meta.desktopBack, location.state);
  const { activeMember } = useMemberContext();
  const { profile } = useAuthContext();
  const rows = useMemberRows();
  const me = rows.find((r) => r.on);
  const p = profile as any;
  const meName = me?.name || p?.full_name || "Member";
  const { data: navCount = 0 } = useUpcomingBookingCount();
  const { data: latest = [] } = useLatestMemberNotifications();
  const { data: unread = [] } = useUnreadMemberNotifications();
  const setRead = useSetNotificationRead();
  const [switchOpen, setSwitchOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const isChild = activeMember?.relation === "child";

  const openNotification = (n: MemberNotification) => {
    if (!n.is_read) setRead.mutate({ id: n.id, isRead: true });
    setBellOpen(false);
    navigate(resolveNotificationLink(n, "member"));
  };

  return (
    <div
      className="portal grid min-h-screen bg-portal-bg font-sans text-white"
      style={{ gridTemplateColumns: `${wide ? "248px" : "76px"} minmax(0,1fr)` }}
    >
      <aside className="sticky top-0 flex h-screen flex-col gap-[14px] border-r border-portal-line bg-portal-bg p-4">
        <Link to={PORTAL_PATHS.home} className="flex items-center gap-2.5 px-2 text-white no-underline hover:text-white">
          {wide ? (
            <img src={wordmark} alt="Credence Jiu Jitsu" className="h-10 w-auto max-w-full flex-none object-contain" />
          ) : (
            <img src={emblem96} srcSet={`${emblem96} 96w, ${emblem160} 160w`} sizes="40px" alt="Credence Jiu Jitsu" className="h-10 w-10 flex-none object-contain" />
          )}
        </Link>
        <nav className="flex flex-col gap-0.5" aria-label="Portal">
          {NAV.map((n) => {
            const on = meta.section === n.key;
            return (
              <Link
                key={n.key}
                to={n.to}
                data-tour={`nav-${n.key}`}
                aria-current={on ? "page" : undefined}
                title={wide ? undefined : n.label}
                className={cn(
                  "flex min-h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] font-semibold no-underline transition-colors hover:bg-portal-hover",
                  on ? "bg-[rgba(141,176,151,.12)] text-portal-sage hover:text-portal-sage" : "text-portal-soft hover:text-portal-soft",
                )}
              >
                <Icon d={NAV_ICON[n.key]} />
                {wide && <span className="flex-1">{n.label}</span>}
                {wide && n.key === "bookings" && navCount > 0 && (
                  <span className="rounded-full bg-portal-line px-[7px] py-px text-[12px] font-bold text-portal-soft">{navCount}</span>
                )}
              </Link>
            );
          })}
        </nav>
        <div className="flex-1" />
        <Popover.Root open={switchOpen} onOpenChange={setSwitchOpen}>
          <Popover.Trigger asChild>
            <button
              type="button"
              aria-haspopup="dialog"
              data-tour={rows.length > 1 ? "switch" : undefined}
              className="flex w-full items-center gap-2.5 rounded-xl border border-portal-line bg-portal-card p-2.5 text-left"
            >
              <Avatar photo={me?.photo || p?.profile_photo_url} name={meName} size={36} ring={me?.ring || beltRingColor(p?.belt_rank)} />
              {wide && (
                <span className="flex min-w-0 flex-1 flex-col gap-px">
                  <span className="truncate text-[15px] font-semibold text-white">{meName}</span>
                  <span className="text-[13px] text-portal-sub">{me?.belt || beltName(p?.belt_rank)}</span>
                </span>
              )}
              {wide && <Icon d={["m6 15 6-6 6 6"]} size={16} stroke="#a6a6a6" width={2.5} />}
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              side="top"
              align="start"
              sideOffset={8}
              className="portal z-50 min-w-[220px] rounded-xl border border-portal-edge bg-portal-card p-1.5 font-sans text-white shadow-[0_16px_40px_rgba(0,0,0,.5)] outline-none animate-portal-up"
              style={{ width: "var(--radix-popover-trigger-width)" }}
            >
              <span className="block px-2.5 pb-1.5 pt-2 text-[12px] font-bold uppercase tracking-[.08em] text-portal-dim">Switch member</span>
              {(rows.length ? rows : [{ id: "me", name: meName, photo: p?.profile_photo_url, role: "You", on: true, pick: () => {} } as any]).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => { m.pick(); setSwitchOpen(false); }}
                  className={cn("flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-portal-row", m.on ? "bg-portal-row" : "bg-transparent")}
                >
                  <Avatar photo={m.photo} name={m.name} size={32} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-[15px] font-semibold text-white">{m.name}</span>
                    <span className="text-[13px] text-portal-sub">{m.role}</span>
                  </span>
                  {m.on && <Icon d={CHECK} size={16} stroke="#8db097" width={2.5} />}
                </button>
              ))}
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
        <button
          type="button"
          aria-label="Sign Out"
          onClick={() => setLogoutOpen(true)}
          className="-mt-1.5 flex min-h-10 w-full items-center gap-3 rounded-xl bg-transparent px-3 text-left text-[15px] font-semibold text-portal-red hover:bg-[rgba(248,113,113,.08)]"
        >
          <Icon d={["M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4", "m16 17 5-5-5-5M21 12H9"]} />
          {wide && <span>Sign Out</span>}
        </button>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-[68px] items-center gap-4 border-b border-portal-line bg-[rgba(10,10,10,.92)] px-[clamp(20px,3vw,40px)] backdrop-blur-[8px]">
          <span className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-sub">{meta.crumb}</span>
          {isChild && (
            <span className="flex items-center gap-1.5 rounded-full border border-portal-edge bg-portal-chip px-2.5 py-[3px] text-[13px] text-portal-soft">
              <Icon d={SHIELD} size={14} stroke="#8db097" />
              Viewing {firstNameOf(activeMember?.full_name)} · Managed by {p?.full_name}
            </span>
          )}
          <div className="flex-1" />
          <PButton tier="primary" data-tour="book-btn" onClick={() => navigate(PORTAL_PATHS.book)} className={cn(PRIMARY_BTN, "min-h-10 px-[18px] text-[15px]")}>
            Book a class
          </PButton>
          <Popover.Root open={bellOpen} onOpenChange={setBellOpen}>
            <Popover.Trigger asChild>
              <button
                type="button"
                aria-label="Notifications"
                data-tour="bell"
                className={cn("relative flex h-11 w-11 items-center justify-center rounded-xl border border-portal-line", bellOpen ? "bg-portal-chip" : "bg-transparent")}
              >
                <Icon d={BELL} stroke="#ffffff" />
                {unread.length > 0 && <span className="absolute right-[10px] top-[9px] h-[9px] w-[9px] rounded-full border-2 border-portal-bg bg-portal-danger" />}
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                align="end"
                sideOffset={8}
                className="portal z-50 max-h-[70vh] w-[420px] overflow-y-auto rounded-xl border border-portal-edge bg-portal-card py-2 font-sans text-white shadow-[0_20px_48px_rgba(0,0,0,.5)] outline-none animate-portal-up"
              >
                <div className="flex items-center justify-between gap-3 px-[18px] pb-2 pt-2.5">
                  <span className="mr-auto text-[17px] font-bold">Notifications</span>
                  <button type="button" onClick={() => { setBellOpen(false); navigate(PORTAL_PATHS.notifications); }} className="min-h-9 bg-transparent px-1 text-[14px] font-semibold text-white">See all</button>
                  <button type="button" onClick={() => setRead.mutate({ id: "all", isRead: true })} className="min-h-9 bg-transparent px-1 text-[14px] font-bold text-portal-sage">Mark all read</button>
                </div>
                <NotificationRows rows={latest} onOpen={openNotification} />
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        </header>
        <OfflineBanner surface="portal" className="sticky top-[68px] z-20 px-[clamp(20px,3vw,40px)]" boxClassName="mt-4" />

        <main className="flex w-full max-w-[1320px] flex-1 flex-col gap-7 px-[clamp(20px,3vw,40px)] pb-16 pt-8">
          {back && (
            <button
              type="button"
              onClick={() => navigate(back.to)}
              className="-mb-3 flex min-h-9 items-center gap-1 self-start bg-transparent pr-2 text-[15px] font-bold text-portal-sage"
            >
              <Icon d={CHEVRON_LEFT} size={18} stroke="#8db097" />
              {back.label}
            </button>
          )}
          {children}
        </main>
      </div>
      <LogoutDialog open={logoutOpen} onOpenChange={setLogoutOpen} desktop />
      <PortalTour desktop />
      <ImportantUpdates desktop />
      <MilestoneLayer />
    </div>
  );
}

// Mobile

const TAB_ICON: Record<"home" | "book" | "progress", ReactNode> = {
  home: <><path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><path d="M9 22V12h6v10" /></>,
  book: <><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18M12 14v4M10 16h4" /></>,
  progress: <><path d="M3 3v18h18" /><path d="M7 16v-4M12 16V8M17 16v-7" /></>,
};

/** `onInstall` is set on a phone browser only: the How sheet lives in the shell, so it outlives this one. */
function SwitchSheet({ open, onClose, onLogout, onInstall }: { open: boolean; onClose: () => void; onLogout: () => void; onInstall?: () => void }) {
  const { user, profile } = useAuthContext();
  const rows = useMemberRows();
  const navigate = useNavigate();
  const p = profile as any;
  const close = onClose;

  return (
    <BottomSheet open={open} onClose={onClose} label="Switch profile" className="gap-4 px-4 pt-2.5 pb-[calc(34px+env(safe-area-inset-bottom))]">
      <div className="h-1 w-10 cursor-grab self-center rounded-full bg-portal-faint" />
      <div className="flex flex-col gap-2">
        <div className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-sage">Signed in as</div>
        <div className="flex items-center gap-3 rounded-xl border border-portal-edge bg-portal-bg px-4 py-3">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[16px] font-bold text-white">{p?.full_name}</span>
            <span className="truncate text-[14px] text-portal-sub">{user?.email}</span>
          </div>
          <span className="flex-none whitespace-nowrap rounded-md border border-portal-edge bg-portal-chip px-2 py-0.5 text-[12px] font-medium text-portal-sub">Account owner</span>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <div className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-sage">View profile</div>
        {rows.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => { m.pick(); close(); }}
            className="flex min-h-16 w-full items-center gap-3 rounded-xl px-4 py-3 text-left"
            style={{ background: m.on ? "rgba(141,176,151,.08)" : "#0a0a0a", border: `${m.on ? 2 : 1}px solid ${m.on ? "#8db097" : "#333333"}` }}
          >
            <Avatar photo={m.photo} name={m.name} size={48} ring={m.ring} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="line-clamp-2 text-[16px] font-bold text-white">{m.name}</span>
              <span className="truncate text-[14px] text-portal-sub">{m.relation}</span>
            </div>
            {m.on && <Icon d={CHECK} stroke="#8db097" width={2.5} />}
          </button>
        ))}
        <button
          type="button"
          onClick={() => { close(); navigate(PORTAL_PATHS.family); }}
          className="flex min-h-16 w-full items-center gap-3 rounded-xl border-2 border-dashed border-portal-faint bg-transparent px-3.5 py-2 text-left"
        >
          <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-portal-chip">
            <Icon d={["M12 5v14M5 12h14"]} stroke="#8db097" />
          </span>
          <span className="text-[16px] font-bold text-portal-sage">Add family member</span>
        </button>
      </div>
      <div className="h-px bg-portal-line" />
      <div className="flex flex-col gap-1">
        {onInstall && (
          <button type="button" onClick={() => { close(); onInstall(); }} className="flex min-h-[52px] w-full items-center gap-3 bg-transparent px-1 text-left">
            <Icon d={PHONE_ICON_PATHS} stroke="#a6a6a6" />
            <span className="min-w-0 flex-1 text-[16px] font-bold text-white">{INSTALL_LINE}</span>
            <span className="flex-none text-[15px] font-bold text-portal-sage">How</span>
          </button>
        )}
        <button type="button" onClick={() => { close(); navigate(PORTAL_PATHS.profile); }} className="flex min-h-[52px] w-full items-center justify-between bg-transparent px-1 text-[16px] font-bold text-white">
          Account &amp; billing settings
          <Icon d={["m9 18 6-6-6-6"]} stroke="#a6a6a6" />
        </button>
        <button type="button" onClick={() => { close(); onLogout(); }} className="flex min-h-[52px] w-full items-center whitespace-nowrap bg-transparent px-1 text-[16px] font-bold text-portal-red">
          Sign Out
        </button>
      </div>
    </BottomSheet>
  );
}

function MobileShell({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const meta = portalRouteMeta(location.pathname);
  const back = resolveBack(meta.mobileBack, location.state);
  // Long detail pages: their title moves into the header once it scrolls under it.
  const topTitle = useScrolledTitle(location.pathname);
  const { profile } = useAuthContext();
  const { activeMember, canSwitch } = useMemberContext();
  const rows = useMemberRows();
  const { data: unread = [] } = useUnreadMemberNotifications();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const install = useInstallHow();
  const [popTab, setPopTab] = useState<string | null>(null);
  const press = useRef<number | null>(null);
  // Long-press on Profile opens the switch-member sheet: a ring draws around the avatar while
  // it is held (after 150 ms, so a tap never flashes it) and completes as the sheet opens.
  const [holding, setHolding] = useState(false);
  const endHold = () => {
    setHolding(false);
    if (press.current && press.current > 0) { window.clearTimeout(press.current); press.current = null; }
  };
  const p = profile as any;
  const isChild = activeMember?.relation === "child";
  const me = rows.find((r) => r.on);
  const onProfile = meta.section === "profile" && !meta.mobileBack;

  useEffect(() => { if (meta.tab) setPopTab(meta.tab); }, [meta.tab]);

  const tabColor = (t: string) => (meta.tab === t ? "#8db097" : "#a6a6a6");
  const tab = (key: "home" | "book" | "progress", label: string, to: string) => (
    <button
      key={key}
      type="button"
      data-tour={`tab-${key}`}
      onClick={() => navigate(to)}
      aria-current={meta.tab === key ? "page" : undefined}
      className="flex min-h-14 flex-col items-center justify-center gap-1 bg-transparent p-0"
    >
      <svg
        width={22} height={22} viewBox="0 0 24 24" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden
        stroke={tabColor(key)} fill={meta.tab === key ? "rgba(141,176,151,.28)" : "none"}
        className={cn(popTab === key && meta.tab === key && "portal-pop")}
        key={`${key}-${meta.tab === key}`}
      >
        {TAB_ICON[key]}
      </svg>
      <span className="text-[12px] font-bold transition-colors duration-220 ease-portal-out" style={{ color: tabColor(key) }}>{label}</span>
    </button>
  );

  const avatarName = me?.name || p?.full_name || "";
  const avatarPhoto = me?.photo || p?.profile_photo_url;

  return (
    <div className="portal flex min-h-screen flex-col bg-portal-bg font-sans text-white">
      <div data-portal-header="" className="sticky top-0 z-40 bg-portal-bg">
        <div className="flex items-center justify-between gap-3 border-b border-portal-edge px-6 pb-3 pt-[calc(12px+env(safe-area-inset-top))]">
          {back ? (
            <button type="button" onClick={() => navigate(back.to, { state: BACK_NAV_STATE })} aria-label={topTitle ? `Back to ${back.label}` : undefined} className="flex h-12 min-w-0 flex-1 items-center gap-1 bg-transparent pr-2.5">
              <Icon d={CHEVRON_LEFT} size={22} stroke="#8db097" />
              {topTitle
                ? <span key="title" className="min-w-0 truncate text-[16px] font-semibold text-white animate-portal-up">{topTitle}</span>
                : <span className="min-w-0 truncate text-[16px] font-bold text-portal-sage">{back.label}</span>}
            </button>
          ) : (
            <>
              <button type="button" aria-haspopup="dialog" aria-label="Switch profile or sign out" onClick={() => setSheetOpen(true)} className="flex-none bg-transparent p-0">
                <img src={emblem160} alt="Credence Jiu Jitsu" className="h-[45px] w-[45px] object-contain opacity-95" />
              </button>
              {topTitle && <span className="min-w-0 flex-1 truncate text-[16px] font-semibold text-white animate-portal-up">{topTitle}</span>}
            </>
          )}
          <div className="flex flex-none items-center gap-[18px]">
            <button type="button" aria-label="Notifications" data-tour="bell" onClick={() => navigate(PORTAL_PATHS.notifications)} className="relative flex h-12 w-12 items-center justify-center bg-transparent p-0">
              <Icon d={BELL} size={24} stroke="#ffffff" />
              {unread.length > 0 && (
                <span aria-label={`${unread.length} unread notifications`} className="portal-dot-in absolute right-[11px] top-2.5 h-2.5 w-2.5 rounded-full border-2 border-portal-bg bg-portal-danger" />
              )}
            </button>
            {onProfile && canSwitch && (
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label={`Switch profile · ${firstNameOf(avatarName)}`}
                onClick={() => setSheetOpen(true)}
                className="flex min-h-11 max-w-[220px] flex-none items-center gap-1.5 rounded-full border border-portal-edge bg-transparent pl-3 pr-2.5"
              >
                <span className="max-w-[96px] flex-none truncate text-[15px] font-semibold text-white">{firstNameOf(avatarName)}</span>
                <span aria-hidden className="flex flex-none items-center">
                  {rows.filter((r) => !r.on).map((r, i) => (
                    <span key={r.id} style={{ marginLeft: i === 0 ? 0 : -6 }}>
                      <Avatar photo={r.photo} name={r.name} size={22} className="border-2 border-portal-bg text-[9px]" />
                    </span>
                  ))}
                </span>
                <Icon d={["m6 9 6 6 6-6"]} size={16} stroke="#a6a6a6" width={2.5} />
              </button>
            )}
          </div>
        </div>
        {isChild && (
          <div className="flex items-center gap-3 border-b border-portal-edge bg-portal-chip px-6 py-2">
            <Icon d={SHIELD} size={18} stroke="#8db097" />
            <span className="flex-1 text-[14px] text-white">Viewing {firstNameOf(activeMember?.full_name)} · Managed by {p?.full_name}</span>
            <button type="button" onClick={() => setSheetOpen(true)} className="min-h-11 whitespace-nowrap bg-transparent px-1 text-[15px] font-bold text-portal-sage">Switch</button>
          </div>
        )}
      </div>

      <main className="flex flex-1 flex-col overflow-x-hidden px-6 pt-6 pb-[calc(96px+env(safe-area-inset-bottom))]">
        <RouteMotion isTabRoot={isMemberTabRoot} className="gap-6">{children}</RouteMotion>
      </main>

      <OfflineBanner
        surface="portal"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(80px+env(safe-area-inset-bottom))] z-30 px-4"
        boxClassName="pointer-events-auto shadow-[0_16px_40px_rgba(0,0,0,.5)]"
      />
      <nav
        data-tabbar=""
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-portal-edge bg-portal-bg px-1 pt-2 pb-[calc(8px+env(safe-area-inset-bottom))]"
      >
        {tab("home", "Home", PORTAL_PATHS.home)}
        {tab("book", "Booking", PORTAL_PATHS.book)}
        {tab("progress", "Progress", PORTAL_PATHS.progress)}
        <button
          type="button"
          onClick={() => { if (press.current !== -1) navigate(PORTAL_PATHS.profile); press.current = null; }}
          onPointerDown={() => {
            if (!canSwitch) return;
            setHolding(true);
            const id = window.setTimeout(() => { press.current = -1; setHolding(false); haptic(10); setSheetOpen(true); }, 500);
            press.current = id;
          }}
          onPointerUp={() => { setHolding(false); if (press.current && press.current > 0) window.clearTimeout(press.current); }}
          onPointerLeave={endHold}
          onPointerCancel={endHold}
          onContextMenu={(e) => e.preventDefault()}
          data-tour="tab-profile"
          aria-current={meta.tab === "profile" ? "page" : undefined}
          className="flex min-h-14 flex-col items-center justify-center gap-1 bg-transparent p-0"
        >
          <span className="relative flex">
            <PortalAvatar
              key={`profile-${meta.tab === "profile"}`}
              photo={avatarPhoto}
              name={avatarName}
              size={24}
              fontSize={10}
              selected={tabColor("profile")}
              className={cn(popTab === "profile" && meta.tab === "profile" && "portal-pop")}
            />
            {holding && (
              <svg aria-hidden width={34} height={34} viewBox="0 0 34 34" className="pointer-events-none absolute -left-[5px] -top-[5px] -rotate-90">
                <circle cx={17} cy={17} r={15.5} fill="none" stroke="#8db097" strokeWidth={2} pathLength={100} className="portal-hold-ring" />
              </svg>
            )}
          </span>
          <span className="text-[12px] font-bold transition-colors duration-220 ease-portal-out" style={{ color: tabColor("profile") }}>Profile</span>
        </button>
      </nav>

      <SwitchSheet open={sheetOpen} onClose={() => setSheetOpen(false)} onLogout={() => setLogoutOpen(true)} onInstall={install.show ? install.how : undefined} />
      {install.sheet}
      <LogoutDialog open={logoutOpen} onOpenChange={setLogoutOpen} desktop={false} />
      <PortalTour desktop={false} />
      <ImportantUpdates desktop={false} />
      <MilestoneLayer />
    </div>
  );
}

/** A phone tab's own page (no back link): moving between two of them crossfades. */
const isMemberTabRoot = (path: string) => {
  const meta = portalRouteMeta(path);
  return !!meta.tab && !meta.mobileBack;
};

export default function MemberShell() {
  const desktop = useIsPortalDesktop();
  return (
    <PortalMotionProvider>
      {desktop ? <DesktopShell><Outlet /></DesktopShell> : <MobileShell><Outlet /></MobileShell>}
    </PortalMotionProvider>
  );
}
