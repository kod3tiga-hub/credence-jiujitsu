import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bell, CircleHelp, ContactRound, FileText, Globe, HeartHandshake, LayoutDashboard, Lock, Medal,
  MessageSquareHeart, Receipt, ShoppingCart, UserCog, Users, type LucideIcon,
} from "lucide-react";
import { useMemberContext } from "@/contexts/MemberContext";
import { useMemberFriendships } from "@/hooks/useMemberFriendships";
import { PORTAL_PATHS } from "@/components/portal/portalRoutes";
import { portalOverlays } from "@/components/portal/portalOverlays";

/**
 * The desktop Profile page's frame: a sticky section nav on the left, the section on the right.
 * Each section is its own route, so a link, the back button or a notification lands on the right
 * one. While a child is selected, Family, Share your story, Friends, BJJ info and Account are
 * hidden - a child has no login of their own and cannot have friends (child privacy).
 *
 * The nav is the only way into a section on desktop. My orders and Payments open their own
 * pages; App tour replays the tour from Home.
 */

export type ProfileSection = "overview" | "personal" | "bjj" | "family" | "friends" | "notifications" | "privacy" | "account" | "language" | "story" | "legal";

export const PROFILE_PATHS: Record<ProfileSection, string> = {
  overview: PORTAL_PATHS.profile,
  personal: `${PORTAL_PATHS.profile}/personal`,
  bjj: `${PORTAL_PATHS.profile}/edit/bjj`,
  family: PORTAL_PATHS.family,
  friends: PORTAL_PATHS.friends,
  notifications: `${PORTAL_PATHS.profile}/notifications`,
  privacy: `${PORTAL_PATHS.profile}/privacy`,
  account: `${PORTAL_PATHS.profile}/edit/account`,
  language: `${PORTAL_PATHS.profile}/language`,
  story: `${PORTAL_PATHS.profile}/story`,
  legal: `${PORTAL_PATHS.profile}/legal`,
};

type NavKey = ProfileSection | "orders" | "payments" | "tour";

const NAV: [NavKey, string, LucideIcon][] = [
  ["overview", "Overview", LayoutDashboard],
  ["personal", "Personal info", ContactRound],
  ["bjj", "BJJ info", Medal],
  ["family", "Family", HeartHandshake],
  ["friends", "Friends", Users],
  ["notifications", "Notifications", Bell],
  ["privacy", "Privacy", Lock],
  ["account", "Account", UserCog],
  ["language", "Language", Globe],
  ["orders", "My orders", ShoppingCart],
  ["payments", "Payments", Receipt],
  ["story", "Share your story", MessageSquareHeart],
  ["tour", "App tour", CircleHelp],
  ["legal", "Legal and about", FileText],
];

const CHILD_HIDDEN: NavKey[] = ["bjj", "family", "friends", "notifications", "privacy", "account", "story", "tour"];

const NAV_TARGET: Record<Exclude<NavKey, "tour">, string> = {
  ...PROFILE_PATHS,
  orders: PORTAL_PATHS.orders,
  payments: `${PORTAL_PATHS.membership}/payments`,
};

export function ProfileLayout({ section, children }: { section: ProfileSection; children: ReactNode }) {
  const navigate = useNavigate();
  const { activeMember } = useMemberContext();
  const isChild = activeMember?.relation === "child";
  const { data: fr } = useMemberFriendships();
  const requests = fr?.pendingReceived.length ?? 0;
  const items = NAV.filter(([k]) => !(isChild && CHILD_HIDDEN.includes(k)));
  return (
    <div className="flex flex-wrap items-start gap-6 animate-portal-in">
      <nav aria-label="Profile" className="sticky top-[92px] flex min-w-[200px] flex-[0_1_240px] flex-col gap-0.5 rounded-xl border border-portal-line bg-portal-card p-2">
        {items.map(([k, label, Icon]) => {
          const on = section === k;
          return (
            <button
              key={k}
              type="button"
              aria-current={on ? "page" : undefined}
              onClick={() => (k === "tour" ? portalOverlays.requestTour() : navigate(NAV_TARGET[k]))}
              className="flex min-h-[42px] w-full items-center gap-2.5 rounded-[10px] border-0 px-3 text-left text-[15px] font-semibold hover:bg-portal-raised"
              style={{ background: on ? "rgba(141,176,151,.12)" : undefined, color: on ? "#8db097" : "#d9d9d9" }}
            >
              <Icon size={18} strokeWidth={2} aria-hidden className="flex-none" style={{ color: on ? "#8db097" : "#a6a6a6" }} />
              <span className="flex-1">{label}</span>
              {k === "friends" && requests > 0 && (
                <span className="rounded-full bg-portal-amber px-[7px] py-px text-[12px] font-bold text-portal-bg">{requests}</span>
              )}
            </button>
          );
        })}
      </nav>
      <div className="flex min-w-0 flex-[1_1_520px] flex-col gap-6">{children}</div>
    </div>
  );
}

/** A section card on the right: #121212, 24px padding, 20px title. */
export function ProfileCard({ title, children, className, style }: { title?: ReactNode; children: ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <section className={`flex flex-col gap-4 rounded-xl border border-portal-line bg-portal-card p-6 ${className ?? ""}`} style={style}>
      {title && <span className="text-[20px] font-bold">{title}</span>}
      {children}
    </section>
  );
}
