import { useEffect, useRef, useState } from "react";
import { NavLink as RouterNavLink, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  LogOut, ChevronDown, X, Building2,
  LayoutDashboard, Calendar, CalendarClock, Award, Users, Shield,
  ShoppingBag, FileText, Bell, BarChart3, Settings as SettingsIcon,
  CreditCard, Home, MessageSquare, Image as ImageIcon, HelpCircle,
  KeyRound, ShieldCheck, Network, Wallet, Clock, Megaphone, BookOpen, Receipt, SlidersHorizontal, Handshake,
} from "lucide-react";
import credenceLogo from "@/assets/credence-logo-white.png";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useAuthContext } from "@/contexts/AuthContext";
import AdminNotificationsBell from "@/components/admin/AdminNotificationsBell";
import { NAV_GROUPS, NavChild, NavItem, footerGroup, parentLandingHref, sidebarGroups, studioNavItem } from "@/lib/adminNavConfig";
import { canAccessAdminPath } from "@/lib/adminAccess";
import { withoutHelpToolPages } from "@/lib/helpTools";
import { useShowHelpTools } from "@/hooks/useShowHelpTools";
import { parseReportTab } from "@/lib/reportTabs";
import { todayJakartaYmd } from "@/lib/format";

interface AdminSidebarProps {
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
  /** The help panel is open: the desktop rail collapses, and comes back as it was when it closes. */
  collapsedForHelp?: boolean;
  onSignOut: () => void;
}

const sw = 1.7;
const navCls = "w-[18px] h-[18px] shrink-0";
const subCls = "w-3.5 h-3.5 shrink-0";

const iconMap: Record<string, React.ReactNode> = {
  LayoutDashboard: <LayoutDashboard strokeWidth={sw} className={navCls} />,
  Calendar: <Calendar strokeWidth={sw} className={navCls} />,
  CalendarClock: <CalendarClock strokeWidth={sw} className={navCls} />,
  Award: <Award strokeWidth={sw} className={navCls} />,
  Users: <Users strokeWidth={sw} className={navCls} />,
  Network: <Network strokeWidth={sw} className={navCls} />,
  Shield: <Shield strokeWidth={sw} className={navCls} />,
  ShoppingBag: <ShoppingBag strokeWidth={sw} className={navCls} />,
  FileText: <FileText strokeWidth={sw} className={navCls} />,
  Bell: <Bell strokeWidth={sw} className={navCls} />,
  Megaphone: <Megaphone strokeWidth={sw} className={navCls} />,
  BarChart3: <BarChart3 strokeWidth={sw} className={navCls} />,
  Settings: <SettingsIcon strokeWidth={sw} className={navCls} />,
  CreditCard: <CreditCard strokeWidth={sw} className={navCls} />,
  Home: <Home strokeWidth={sw} className={navCls} />,
  MessageSquare: <MessageSquare strokeWidth={sw} className={navCls} />,
  Image: <ImageIcon strokeWidth={sw} className={navCls} />,
  HelpCircle: <HelpCircle strokeWidth={sw} className={navCls} />,
  KeyRound: <KeyRound strokeWidth={sw} className={navCls} />,
  ShieldCheck: <ShieldCheck strokeWidth={sw} className={navCls} />,
  Wallet: <Wallet strokeWidth={sw} className={navCls} />,
  BookOpen: <BookOpen strokeWidth={sw} className={navCls} />,
  Building2: <Building2 strokeWidth={sw} className={navCls} />,
};

const subIconMap: Record<string, React.ReactNode> = {
  Award: <Award strokeWidth={sw} className={subCls} />,
  Calendar: <Calendar strokeWidth={sw} className={subCls} />,
  ShoppingBag: <ShoppingBag strokeWidth={sw} className={subCls} />,
  CreditCard: <CreditCard strokeWidth={sw} className={subCls} />,
  Home: <Home strokeWidth={sw} className={subCls} />,
  FileText: <FileText strokeWidth={sw} className={subCls} />,
  MessageSquare: <MessageSquare strokeWidth={sw} className={subCls} />,
  Image: <ImageIcon strokeWidth={sw} className={subCls} />,
  HelpCircle: <HelpCircle strokeWidth={sw} className={subCls} />,
  Users: <Users strokeWidth={sw} className={subCls} />,
  KeyRound: <KeyRound strokeWidth={sw} className={subCls} />,
  Wallet: <Wallet strokeWidth={sw} className={subCls} />,
  Receipt: <Receipt strokeWidth={sw} className={subCls} />,
  Handshake: <Handshake strokeWidth={sw} className={subCls} />,
  Clock: <Clock strokeWidth={sw} className={subCls} />,
  SlidersHorizontal: <SlidersHorizontal strokeWidth={sw} className={subCls} />,
  // The Studio sub-menu.
  Settings: <SettingsIcon strokeWidth={sw} className={subCls} />,
  ShieldCheck: <ShieldCheck strokeWidth={sw} className={subCls} />,
  BookOpen: <BookOpen strokeWidth={sw} className={subCls} />,
};

function getIconElement(iconName?: string, isChild: boolean = false): React.ReactNode {
  if (!iconName) return null;
  const map = isChild ? subIconMap : iconMap;
  return map[iconName] || null;
}

const C = {
  ink: "#1F2419",
  inkDeep: "#14180F",
  cream: "#DCE5CC",
  muted: "#5C6753",
  oxblood: "#6B2118",
  /** Sign Out on hover - one step lighter than `oxblood`. */
  oxbloodLight: "#8E2D20",
  sageBar: "hsl(var(--sage))",
} as const;

const SIDEBAR_BG: React.CSSProperties = {
  background: "hsl(var(--accent))",
};

const TEXTURE_STYLE: React.CSSProperties = {
  backgroundImage:
    "radial-gradient(circle, #1F2419 1px, transparent 1px), radial-gradient(circle, #1F2419 0.7px, transparent 0.7px)",
  backgroundSize: "5px 5px, 3px 3px",
  backgroundPosition: "0 0, 1.5px 1.5px",
  mixBlendMode: "multiply",
  opacity: 0.01,
};

/**
 * The footer's only button, full width: filled oxblood with cream text, one lighter
 * oxblood on hover. Icon-only on the collapsed rail.
 */
function SignOutButton({ showLabel, onClick }: { showLabel: boolean; onClick: () => void }) {
  const [hovered, setHovered] = useState(false);
  const fill = hovered ? C.oxbloodLight : C.oxblood;
  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      aria-label={showLabel ? undefined : "Sign out"}
      className="flex w-full items-center justify-center gap-1.5 rounded-[8px] font-semibold transition-colors"
      style={{
        height: 38,
        fontSize: 10,
        letterSpacing: "1px",
        border: `1px solid ${fill}`,
        background: fill,
        color: C.cream,
      }}
    >
      <LogOut strokeWidth={sw} className="w-3.5 h-3.5 shrink-0" />
      {showLabel && <span className="uppercase">SIGN OUT</span>}
    </button>
  );
}

/** The amber count of a menu where something waits for the academy (status tone "warning"). */
function AlertCount({ count }: { count: number }) {
  return (
    <span
      className="shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[9px] font-semibold tabular-nums"
      style={{ background: "hsl(var(--status-warning))", color: C.inkDeep }}
      aria-label={`${count} waiting`}
    >
      {count}
    </span>
  );
}

interface NavContentProps {
  isExpanded: boolean;
  setIsExpanded: (v: boolean) => void;
  openGroup: string | null;
  setOpenGroup: (g: string | null) => void;
  badges: { bookings: number; members: number; payments: number; partnership: number } | undefined;
  userId: string;
  onNavigate: () => void;
  onSignOut: () => void;
}

function NavContent({
  isExpanded,
  setIsExpanded,
  openGroup,
  setOpenGroup,
  badges,
  userId,
  onNavigate,
  onSignOut,
}: NavContentProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { isAdmin, isModerator, managedAdminPermissions } = useAuthContext();
  // Same rule AdminLayout enforces: a nested grantable page needs its own grant
  const canModeratorOpen = (href: string) =>
    canAccessAdminPath(href, { isModerator: true, permissions: managedAdminPermissions });

  // The User Manual leaves the Studio menu while Site Settings → Show help tools is off.
  const navGroups = withoutHelpToolPages(NAV_GROUPS, useShowHelpTools() === true);

  // Filter nav groups for moderators (sub-admins)
  const visibleGroups = isModerator
    ? navGroups
        .map(group => ({
          ...group,
          items: group.items
            // Remove Access Management item entirely for moderators
            .filter(item => item.href !== '/admin/access-management')
            .filter(item => {
              // Dashboard is always accessible to sub-admins (ALWAYS_ALLOWED)
              if (item.href === '/admin') return true;
              if (item.children) {
                // Always show a parent that contains Change Password (it's always accessible)
                if (item.children.some(c => c.href === '/admin/settings/password')) return true;
                // A parent that is itself a page (Bookings) shows when that page is permitted
                if (item.opensPage && canModeratorOpen(item.href)) return true;
                // Otherwise include only if at least one child is permitted
                return item.children.some(c => canModeratorOpen(c.href));
              }
              // Leaf item - include only if permitted
              return canModeratorOpen(item.href);
            })
            .map(item => {
              if (!item.children) return item;
              const children = item.children.filter(c =>
                // Change Password is always visible to sub-admins
                c.href === '/admin/settings/password' ||
                canModeratorOpen(c.href));
              // A page-parent with no permitted sub-menu renders as a plain link
              return item.opensPage && children.length === 0
                ? { ...item, children: undefined }
                : { ...item, children };
            })
        }))
        .filter(g => g.items.length > 0)
    : navGroups;
  // The sidebar body draws the frequency groups; the Studio group closes the menu as one
  // collapsible *Studio ▾* item under its own divider.
  const studio = studioNavItem(footerGroup(visibleGroups));
  const bodyGroups = [
    ...sidebarGroups(visibleGroups)
      .map((group) => ({ ...group, items: group.items.filter((item) => !item.hiddenFromSidebar) }))
      .filter((group) => group.items.length > 0),
    ...(studio ? [{ label: "STUDIO", items: [studio] }] : []),
  ];

  const getBadge = (badge?: "bookings" | "members" | "payments" | "partnership") => {
    if (!badge || !badges) return 0;
    return badges[badge] ?? 0;
  };
  /** A child's amber count (something waits for the academy), shown on its parent too. */
  const childAlerts = (item: NavItem) => (item.children ?? []).reduce((n, c) => n + getBadge(c.badge), 0);

  const isParentActive = (item: NavItem) => {
    if (!item.children) return false;
    return (
      item.children.some((c) =>
        location.pathname === c.href ||
        c.subPages?.some((s) => location.pathname === s.href),
      ) ||
      location.pathname === item.href
    );
  };

  // Active state that respects `?tab=` query params - RouterNavLink ignores the
  // search string, so all `/admin/reports?tab=*` links would otherwise highlight
  // at once. For query-less hrefs this is an exact-path match (same as NavLink end).
  // A child also stays highlighted while one of its subPages (a report's full list) is open.
  const isHrefActive = (href: string, subPages?: NavChild[]) => {
    if (subPages?.some((s) => location.pathname === s.href)) return true;
    const [path, query] = href.split("?");
    if (location.pathname !== path) return false;
    if (!query) return true;
    const target = new URLSearchParams(query).get("tab");
    const current = parseReportTab(new URLSearchParams(location.search).get("tab"));
    return target === current;
  };

  const textFade: React.CSSProperties = {
    opacity: isExpanded ? 1 : 0,
    transition: "opacity 150ms ease",
  };

  return (
    <TooltipProvider delayDuration={400} disableHoverableContent>
    <div className="flex h-full flex-col overflow-hidden">
      {/*  Header  */}
      <div
        className="flex shrink-0 items-center gap-3 px-3 pb-3 pt-4"
        style={{ borderBottom: "1px solid rgba(20,24,15,0.16)" }}
      >
        {/* Avatar - click to collapse/expand */}
        <Tooltip delayDuration={0}>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => setIsExpanded(!isExpanded)}
              className="relative shrink-0 transition-opacity hover:opacity-80 focus:outline-none"
              aria-label={isExpanded ? "Collapse sidebar" : "Expand sidebar"}
            >
              <div
                className="flex items-center justify-center rounded-[12px]"
                style={{
                  width: 44,
                  height: 44,
                  background: C.inkDeep,
                  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.08), 0 2px 6px rgba(0,0,0,0.4)",
                }}
              >
                <img src={credenceLogo} alt="Credence" className="w-8 h-8 object-contain opacity-80" />
              </div>
            </button>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={8}>
            {isExpanded ? "Collapse sidebar" : "Expand sidebar"}
          </TooltipContent>
        </Tooltip>

        <div className="flex min-w-0 flex-1 items-center overflow-hidden" style={textFade}>
          <p
            className="text-[12px] font-black uppercase truncate"
            style={{ letterSpacing: "1.5px", color: C.ink, whiteSpace: "nowrap" }}
          >
            ADMIN
          </p>
        </div>
      </div>

      {/*  Nav  */}
      <nav
        className="flex-1 overflow-x-hidden overflow-y-auto py-3"
        style={{ scrollbarWidth: "none" }}
      >
        {/* Notifications bell */}
        <div className="mb-1 px-2">
          <AdminNotificationsBell isExpanded={isExpanded} userId={userId} />
        </div>

        {bodyGroups.map((group, gi) => (
          <div key={group.label} className={gi > 0 ? "mt-2" : ""}>
            {/* Group divider */}
            {gi > 0 && (
              <div
                className="mx-3 mb-2"
                style={{ borderTop: "1px solid rgba(20,24,15,0.12)" }}
              />
            )}
            {/* Group label */}
            {isExpanded && (
              <p
                className="px-3 pb-1 text-[9px] font-semibold uppercase"
                style={{ letterSpacing: "2.2px", color: C.muted }}
              >
                {group.label}
              </p>
            )}

            <ul className="space-y-[1px] px-2">
              {group.items.map((item) => {
                const badgeCount = getBadge(item.badge);

                // Parent item (has submenu)
                if (item.children) {
                  const isActive = isParentActive(item);
                  const isOpen = openGroup === item.title;

                  return (
                    <li key={item.title}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            onClick={() => {
                              if (!isExpanded) setIsExpanded(true);
                              // An open parent closes its sub-menu and stays on its page.
                              if (isOpen) {
                                setOpenGroup(null);
                                return;
                              }
                              setOpenGroup(item.title);
                              // Already on one of its pages, or a menu-only parent (Studio): only reveal the sub-menu.
                              if (isActive || item.menuOnly) return;
                              // A page-parent opens its own page; any other parent opens its most-used
                              // child (`defaultHref`, else the first this viewer may open) in one click.
                              const target = item.opensPage ? item.href : parentLandingHref(item);
                              if (target) {
                                navigate(target);
                                onNavigate();
                              }
                            }}
                            className={cn(
                              "relative flex w-full items-center gap-2.5 rounded-[10px] px-3 transition-all",
                              !isExpanded && "justify-center",
                              !isActive && "hover:bg-white/[0.22]"
                            )}
                            style={{
                              height: 42,
                              background: isActive ? C.inkDeep : undefined,
                              color: isActive ? C.cream : C.ink,
                              boxShadow: isActive ? "0 6px 18px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.07)" : undefined,
                              transform: isActive && isExpanded ? "translateX(5px)" : undefined,
                            }}
                          >
                            {!isExpanded && isActive && (
                              <span className="absolute top-1/2 -translate-y-1/2" style={{ width: 4, height: 24, borderRadius: 10, background: C.sageBar, left: 3 }} />
                            )}
                            <span style={{ color: isActive ? C.cream : C.ink, opacity: isActive ? 1 : 0.85, display: "flex" }}>{getIconElement(item.icon, false)}</span>
                            {isExpanded && (
                              <>
                                <span className="flex-1 text-left text-[13.5px] font-medium">{item.title}</span>
                                {badgeCount > 0 && (
                                  <span className="shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[9px] tabular-nums" style={{ background: isActive ? C.cream : "rgba(20,24,15,0.12)", color: isActive ? C.inkDeep : C.ink }}>
                                    {badgeCount}
                                  </span>
                                )}
                                {!isOpen && childAlerts(item) > 0 && <AlertCount count={childAlerts(item)} />}
                                {isActive && <span className="text-[18px] leading-none" style={{ color: C.cream }}>·</span>}
                                <ChevronDown strokeWidth={sw} className="h-3.5 w-3.5 shrink-0 transition-transform duration-200" style={{ transform: isOpen ? "rotate(180deg)" : undefined, color: isActive ? C.cream : C.ink, opacity: isActive ? 1 : 0.85 }} />
                              </>
                            )}
                          </button>
                        </TooltipTrigger>
                        {!isExpanded && (
                          <TooltipContent side="right" sideOffset={8} className="flex flex-col gap-0.5">
                            <p className="font-semibold text-sm">{item.title}</p>
                            <p className="text-xs opacity-60">{item.children.map((c) => c.title).join(" · ")}</p>
                          </TooltipContent>
                        )}
                      </Tooltip>

                      {isOpen && isExpanded && (
                        <ul className="mb-1 ml-5 mt-0.5 space-y-0.5" style={{ borderLeft: "1px dashed rgba(20,24,15,0.28)", paddingLeft: 12 }}>
                          {item.children.map((child) => {
                            const childActive = isHrefActive(child.href, child.subPages);
                            return (
                              <li key={child.href} className="relative">
                                <RouterNavLink
                                  to={child.href}
                                  end
                                  onClick={onNavigate}
                                  className={cn("relative flex h-[34px] items-center gap-2 rounded-[8px] px-2 text-[12.5px] transition-colors", !childActive && "hover:bg-white/[0.20]")}
                                  style={{ color: C.ink, fontWeight: childActive ? 600 : 400, background: childActive ? "rgba(255,255,255,0.35)" : undefined }}
                                >
                                  <span className="absolute -left-3 top-1/2 -translate-y-1/2" style={{ width: 12, borderTop: childActive ? `2px solid ${C.ink}` : "1px solid rgba(20,24,15,0.28)" }} />
                                  {getIconElement(child.icon, true)}
                                  <span className="flex-1">{child.title}</span>
                                  {getBadge(child.badge) > 0 && <AlertCount count={getBadge(child.badge)} />}
                                </RouterNavLink>

                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </li>
                  );
                }

                // Leaf item
                return (
                  <li key={item.title}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className={cn("block", !isExpanded && "flex justify-center")}>
                          <RouterNavLink
                            to={item.href}
                            end
                            onClick={onNavigate}
                            className={({ isActive }) =>
                              cn(
                                "relative flex w-full items-center gap-2.5 rounded-[10px] px-3 text-[13.5px] font-medium transition-all",
                                !isExpanded && "justify-center",
                                !isActive && "hover:bg-white/[0.22]"
                              )
                            }
                            style={({ isActive }) => ({
                              height: 42,
                              background: isActive ? C.inkDeep : undefined,
                              color: isActive ? C.cream : C.ink,
                              boxShadow: isActive ? "0 6px 18px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.07)" : undefined,
                              transform: isActive && isExpanded ? "translateX(5px)" : undefined,
                            })}
                          >
                            {({ isActive }: { isActive: boolean }) => (
                              <>
                                {!isExpanded && isActive && (
                                  <span className="absolute top-1/2 -translate-y-1/2" style={{ width: 3, height: 18, borderRadius: 10, background: C.sageBar, left: 6 }} />
                                )}
                                <span style={{ color: isActive ? C.cream : C.ink, opacity: isActive ? 1 : 0.85, display: "flex" }}>{getIconElement(item.icon, false)}</span>
                                {isExpanded && (
                                  <>
                                    <span className="flex-1">{item.title}</span>
                                    {badgeCount > 0 && (
                                      <span className="shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[9px] tabular-nums" style={{ background: isActive ? C.cream : "rgba(20,24,15,0.12)", color: isActive ? C.inkDeep : C.ink }}>
                                        {badgeCount}
                                      </span>
                                    )}
                                    {isActive && <span className="text-[18px] leading-none" style={{ color: C.cream }}>·</span>}
                                  </>
                                )}
                              </>
                            )}
                          </RouterNavLink>
                        </span>
                      </TooltipTrigger>
                      {!isExpanded && (
                        <TooltipContent side="right" sideOffset={8}>
                          <p className="font-semibold text-sm">{item.title}</p>
                        </TooltipContent>
                      )}
                    </Tooltip>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/*  Footer  */}
      <div
        className="mt-auto shrink-0 px-3 pb-4 pt-3"
        style={{ borderTop: "1px solid rgba(20,24,15,0.16)" }}
      >
        {isExpanded ? (
          <SignOutButton showLabel onClick={onSignOut} />
        ) : (
          <Tooltip delayDuration={0}>
            <TooltipTrigger asChild>
              <span className="block"><SignOutButton showLabel={false} onClick={onSignOut} /></span>
            </TooltipTrigger>
            <TooltipContent side="right" sideOffset={8}>Sign out</TooltipContent>
          </Tooltip>
        )}
      </div>
    </div>
    </TooltipProvider>
  );
}

interface DesktopSidebarProps extends NavContentProps {
  isExpanded: boolean;
  setIsExpanded: (v: boolean) => void;
}

function DesktopSidebar({ isExpanded, setIsExpanded, ...navProps }: DesktopSidebarProps) {
  return (
    <div
      className="relative hidden shrink-0 overflow-hidden md:flex md:h-screen md:flex-col md:sticky md:top-0"
      style={{
        width: isExpanded ? 230 : 68,
        transition: "width 240ms ease",
        borderRight: "1px solid rgba(20,24,15,0.12)",
        ...SIDEBAR_BG,
      }}
    >
      {/* Texture overlay */}
      <div className="pointer-events-none absolute inset-0 z-0" style={TEXTURE_STYLE} />

      {/* Content above texture */}
      <div className="relative z-10 flex h-full flex-col">
        <NavContent {...navProps} isExpanded={isExpanded} setIsExpanded={setIsExpanded} />
      </div>
    </div>
  );
}

export default function AdminSidebar({
  mobileOpen,
  setMobileOpen,
  collapsedForHelp = false,
  onSignOut,
}: AdminSidebarProps) {
  const location = useLocation();
  const { user } = useAuthContext();
  const userId = user?.id ?? "";

  // The rail appears at `md` and takes 230px expanded, which leaves a 768px tablet
  // with ~490px of page - tighter than a phone. Start collapsed below `lg`; the
  // toggle still works, and this only decides the initial state.
  const [isExpanded, setIsExpanded] = useState(
    () => typeof window === "undefined" || window.innerWidth >= 1024,
  );

  // The help panel takes the room on the right, so the rail gives up its own while it is open.
  const expandedBeforeHelp = useRef<boolean | null>(null);
  useEffect(() => {
    if (collapsedForHelp) {
      setIsExpanded((was) => {
        expandedBeforeHelp.current = was;
        return false;
      });
    } else if (expandedBeforeHelp.current !== null) {
      setIsExpanded(expandedBeforeHelp.current);
      expandedBeforeHelp.current = null;
    }
  }, [collapsedForHelp]);

  const [openGroup, setOpenGroup] = useState<string | null>(() => {
    // A Studio page (or one of the Settings pages) opens the Studio sub-menu.
    const studio = studioNavItem(footerGroup(NAV_GROUPS));
    if (studio?.children?.some((c) =>
      location.pathname === c.href || c.subPages?.some((s) => location.pathname === s.href),
    )) {
      return studio.title;
    }
    for (const group of sidebarGroups(NAV_GROUPS)) {
      for (const item of group.items) {
        if ((item.opensPage && location.pathname === item.href) || item.children?.some((c) =>
          location.pathname === c.href ||
          c.subPages?.some((s) => location.pathname === s.href),
        )) {
          return item.title;
        }
      }
    }
    return null;
  });

  const { data: badges } = useQuery({
    queryKey: ["sidebar-badges"],
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const today = todayJakartaYmd();
      const [b, m, p, inquiries] = await Promise.all([
        supabase
          .from("bookings")
          .select("id", { count: "exact", head: true })
          .gte("booking_date", today),
        supabase
          .from("user_memberships")
          .select("id", { count: "exact", head: true })
          .eq("status", "active"),
        // Payment proofs waiting for verification
        supabase
          .from("payment_history")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending"),
        // Partnership inquiries not answered yet (RLS: 0 for a moderator without the page).
        supabase
          .from("partnership_inquiries")
          .select("id", { count: "exact", head: true })
          .eq("status", "new"),
      ]);
      return { bookings: b.count ?? 0, members: m.count ?? 0, payments: p.count ?? 0, partnership: inquiries.count ?? 0 };
    },
  });

  const sharedNavProps = {
    openGroup,
    setOpenGroup,
    setIsExpanded,
    badges,
    userId,
    onSignOut,
  };

  return (
    <>
      {/* Desktop */}
      <DesktopSidebar
        {...sharedNavProps}
        isExpanded={isExpanded}
        setIsExpanded={setIsExpanded}
        onNavigate={() => {}}
      />

      {/* Mobile overlay */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ x: "-100%", opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: "-100%", opacity: 0 }}
            transition={{ duration: 0.3, ease: "easeInOut" }}
            className="fixed inset-0 z-[100] flex flex-col overflow-hidden md:hidden"
            style={SIDEBAR_BG}
          >
            {/* Texture */}
            <div className="pointer-events-none absolute inset-0" style={TEXTURE_STYLE} />
            {/* Close button */}
            <button
              type="button"
              className="absolute right-6 top-6 z-50"
              onClick={() => setMobileOpen(false)}
              aria-label="Close menu"
            >
              <X strokeWidth={sw} className="h-5 w-5" style={{ color: C.ink }} />
            </button>
            {/* Content */}
            <div className="relative z-10 flex h-full flex-col">
              <NavContent
                {...sharedNavProps}
                isExpanded={true}
                onNavigate={() => setMobileOpen(false)}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
