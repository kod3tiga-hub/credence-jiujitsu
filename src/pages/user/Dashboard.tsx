import { useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { useAuthContext } from "@/contexts/AuthContext";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { useMemberTraining, usePortalMembership, daysUntil, type PortalMembership } from "@/hooks/useMemberPortal";
import { usePortalWeekSessions, spotsLine, type WeekSession } from "@/hooks/usePortalWeekSessions";
import { useMembershipPlans } from "@/hooks/useContent";
import { useMemberOrders, useShopCatalogue } from "@/hooks/usePortalShop";
import { WaiverBanner } from "@/components/portal/Waiver";
import { FinishProfileCard } from "@/components/portal/FinishProfileCard";
import { completePath } from "@/lib/profileChecklist";
import { useTrainingStatus } from "@/hooks/useProfileChecklist";
import { useMemberContext } from "@/contexts/MemberContext";
import { shopSaleBanner } from "@/lib/shopCatalogue";
import { isOpenShopOrder, memberOpenOrdersSummary, shopOrdersHint } from "@/lib/shopOrderStatus";
import { formatIDR } from "@/lib/format";
import { ADULT_MIN_AGE } from "@/lib/agePolicy";
import { CheckInDialog } from "@/components/portal/BookingDialogs";
import { isAttendedStatus, type PortalBooking } from "@/services/portal/memberTraining";
import { toast } from "@/hooks/use-toast";
import { isNewProduct } from "@/lib/merchNew";
import { classLevelLabel } from "@/lib/classLevel";
import {
  dayEyebrow, dayMonth, dayMonthYear, daysBetween, greetingFor, jakartaTime, longDate, mediumDate, monthLong,
  nowJakartaMinutes, relativeDay, shortDay, toMinutes,
} from "@/lib/portalFormat";
import { cn } from "@/lib/utils";
import { SPECIAL_CLASS_TAG_SOLID_CLS } from "@/lib/specialClasses";
import { haptic } from "@/lib/portalMotion";
import { Tag,
  SectionLabel, RowChevron, PageTitle, Chip, ClassPhotoImg, CountUp, Kicker, PButton, PHOTO_OVERLAY, PortalDialog, PortalSheetDialog, PRIMARY_BTN, SECONDARY_BTN,
} from "@/components/portal/PortalUI";
import { CARD_SHADOW, SPECIAL_CARD_SHADOW } from "@/components/portal/portalTheme";
import type { StatusTone } from "@/lib/statusTone";
import { PORTAL_PATHS, bookingDetailPath, shopOrderPath } from "@/components/portal/portalRoutes";
import { NewsRibbon, PortalComingUp } from "@/components/portal/NewsParts";
import { InstallAppStrip } from "@/components/portal/InstallAppStrip";
import { isFreeTrial, isVisitPass } from "@/lib/membershipStatus";
import { heldOf, heldPassChip, heldPassLine, heldPassState, visitsText } from "@/lib/visitPassMember";
import { HeldPackages } from "@/components/portal/HeldPackages";

/** News & Events pages opened from Home come back here. */
const HOME_BACK = { backLabel: "Home", backTo: PORTAL_PATHS.home };

/**
 * Home: the next booked class with Check In, the membership, this month's training and the classes
 * coming up. Everything shown is real data for the member the switcher has selected; a guardian sees
 * the child's record while the child is selected.
 */

type MemKind = "none" | "active" | "expiring" | "pass" | "pending" | "expired";

interface MembershipView {
  kind: MemKind;
  isPass: boolean;
  title: string;
  chip: string;
  tone: StatusTone;
  /** Desktop line under the bar. */
  left: string;
  ends: string;
  pct: number;
  /** Phone row's second line. */
  line: string;
  daysLeft: number;
  endDate: string | null;
  hasAction: boolean;
}

function membershipView(m: PortalMembership | null | undefined, today: string): MembershipView {
  const blank = { left: "", ends: "", pct: 0, daysLeft: 0, endDate: null, isPass: false };
  if (!m) {
    return { ...blank, kind: "none", title: "No active membership", chip: "No Membership", tone: "neutral", left: "Choose a plan to start booking classes.", line: "Choose a plan to start booking classes.", hasAction: true };
  }
  const name = m.plan?.name || "Membership";
  const isPass = isVisitPass(m.plan);
  const isTrial = isFreeTrial(m.plan);
  const end = m.end_date ? m.end_date.slice(0, 10) : null;
  const daysLeft = end ? Math.max(0, daysUntil(end, today)) : 0;

  if (m.lifecycle === "pending") {
    const line = "Payment proof sent. You can book once it’s verified.";
    return { ...blank, kind: "pending", isPass, title: name, chip: "Waiting for Verification", tone: "warning", left: line, line, hasAction: false };
  }
  if (m.lifecycle !== "active") {
    // A spent or expired pass says so, in the pass wording. Visits used up while the date still
    // runs is "All visits used", not "Expired".
    const line = isPass
      ? heldPassLine(heldOf(m), today)
      : end ? `Expired on ${mediumDate(end)}` : "Expired";
    const chip = isPass && m.status === "active" ? heldPassChip(heldPassState(heldOf(m), today)) : { label: "Expired", tone: "error" as const };
    return { ...blank, kind: "expired", isPass, title: name, chip: chip.label, tone: chip.tone, left: line, line, endDate: end, hasAction: true };
  }
  if (isPass) {
    const left = m.bookings_remaining ?? 0;
    const limit = Math.max(left, m.plan?.booking_limit ?? left, 1);
    const line = heldPassLine(heldOf(m), today);
    const leftText = isTrial ? `${left} of ${limit} visits left` : `${visitsText(left)} left`;
    return { kind: "pass", isPass, title: name, chip: "Active", tone: "success", left: leftText, ends: end ? `Valid until ${dayMonth(end)}` : "No end date", pct: Math.round((left / limit) * 100), line, daysLeft, endDate: end, hasAction: false };
  }
  const total = m.start_date && end ? Math.max(1, daysBetween(m.start_date.slice(0, 10), end)) : Math.max(daysLeft, 1);
  const startYmd = m.start_date ? m.start_date.slice(0, 10) : null;
  // Paid in advance with nothing running yet: the shown row is the queued one.
  if (startYmd && startYmd > today) {
    const line = `Starts ${mediumDate(startYmd)}${end ? ` · valid until ${mediumDate(end)}` : ""}`;
    return { kind: "active", isPass, title: name, chip: `Starts ${dayMonthYear(startYmd)}`, tone: "success", left: line, ends: end ? `Ends ${dayMonthYear(end)}` : "", pct: 0, line, daysLeft, endDate: end, hasAction: false };
  }
  // A renewal paid early starts the day after this plan ends: no "ends soon, renew" warning.
  const nextStart = m.next?.start_date ? m.next.start_date.slice(0, 10) : null;
  const expiring = daysLeft <= 7 && !nextStart;
  return {
    kind: expiring ? "expiring" : "active",
    isPass,
    title: name,
    chip: "Active",
    tone: "success",
    left: `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`,
    ends: end ? `Ends ${dayMonthYear(end)}` : "",
    pct: Math.min(100, Math.round((daysLeft / total) * 100)),
    line: nextStart
      ? `Valid until ${mediumDate(end!)} · next: ${m.next?.plan?.name || "plan"} from ${mediumDate(nextStart)}`
      : expiring
        ? `Ends ${mediumDate(end!)} · ${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`
        : `Valid until ${mediumDate(end!)} · ${daysLeft} days left`,
    daysLeft,
    endDate: end,
    hasAction: false,
  };
}

const PROFILE_FIELDS: [string, string][] = [
  ["phone", "phone"],
  ["gender", "gender"],
  ["date_of_birth", "date of birth"],
  ["experience_level", "experience level"],
  // The studio's registration form.
  ["weight_kg", "weight"],
  ["height_cm", "height"],
  ["institution", "school or workplace"],
  ["residence_area", "area of residence"],
  ["emergency_contact_name", "emergency contact"],
];

/** "phone and gender" - the missing fields of the Dashboard completeness check, or null. */
function missingProfileList(profile: any): string | null {
  const missing = PROFILE_FIELDS.filter(([k]) => !profile?.[k] || String(profile[k]).trim() === "").map(([, l]) => l);
  if (!missing.length) return null;
  return missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(", ")} and ${missing[missing.length - 1]}`;
}

type CheckInState = "before" | "open" | "done";

function checkInState(b: PortalBooking | undefined, today: string, now: number): CheckInState {
  if (!b) return "before";
  if (isAttendedStatus(b.status) && b.checkedInAt) return "done";
  if (b.date === today && b.status === "confirmed" && now >= toMinutes(b.start) && now < toMinutes(b.end)) return "open";
  return "before";
}


function useHome() {
  const { user, profile } = useAuthContext();
  const training = useMemberTraining();
  const { member, today, upcoming, stats } = training;
  const membershipQ = usePortalMembership();
  const { data: membership, isPending: membershipPending } = membershipQ;
  // The account's own shop orders (a parent buys on their own account), so the row
  // stays while a child is selected. Shown only while one is open.
  const { data: shopOrderList = [] } = useMemberOrders();
  const shopOrders = memberOpenOrdersSummary(shopOrderList);
  const shopOrdersLine = shopOrders ? shopOrdersHint(shopOrderList.filter((o) => isOpenShopOrder(o.status))) : "";
  const now = nowJakartaMinutes();
  const next = upcoming[0];
  const ci = checkInState(next, today, now);
  const mem = membershipView(membership, today);

  const bookedKeys = useMemo(
    () => new Set(training.bookings.filter((b) => b.status === "confirmed" || isAttendedStatus(b.status)).map((b) => `${b.scheduleId}|${b.date}`)),
    [training.bookings],
  );
  // Only an active package narrows the list: a class it does not include is "Not your plan" on
  // Book, so Home does not suggest it (the same way it leaves out the other age group's classes).
  const classAccess = membership?.lifecycle === "active" ? membership.plan?.class_access ?? null : null;
  const { sessions, queries: weekQueries } = usePortalWeekSessions({ audience: member.audience, person: { dateOfBirth: member.dob, gender: member.gender, isChild: member.isChild, firstName: member.firstName }, bookedKeys, classAccess });
  const nextKey = next ? `${next.scheduleId}|${next.date}` : "";
  const coming = sessions.filter((s) => (s.status === "open" || s.status === "booked") && s.key !== nextKey);

  const [checkInOpen, setCheckInOpen] = useState(false);
  // A pass holder (drop-in or free trial) is a "visitor": the invitation to become a
  // member is for them.
  const visitor = !member.isChild && mem.isPass;
  // Ready to train: the database says whether the waiver for whoever is shown still needs signing.
  const { activeMember } = useMemberContext();
  const trainingStatus = useTrainingStatus(activeMember?.id);

  return {
    training, member, today, now, next, ci, mem, membership, stats, coming, shopOrders, shopOrdersLine,
    loading: training.isPending || membershipPending,
    /** Bookings, membership and the week's timetable - a failure here would read "no class, no membership". */
    queries: [training.queries, membershipQ, weekQueries],
    profileMissing: member.isChild ? null : missingProfileList(profile),
    checkInOpen, setCheckInOpen,
    visitor,
    showWaiver: !!trainingStatus.data?.gaps.some((g) => g.item === "waiver"),
    /** The person the card and the waiver banner are for (a child's form carries `?for=`). */
    personId: activeMember?.id ?? null,
    personName: activeMember?.full_name ?? null,
  };
}

type Home = ReturnType<typeof useHome>;

/** The only open order's page, else My Orders - with the way back to Home. */
function openOrders(navigate: ReturnType<typeof useNavigate>, h: Home) {
  navigate(h.shopOrders?.onlyId ? shopOrderPath(h.shopOrders.onlyId) : PORTAL_PATHS.orders, { state: { backLabel: "Home", backTo: PORTAL_PATHS.home } });
}

const bookUrl = (s: Pick<WeekSession, "date" | "scheduleId">) => `${PORTAL_PATHS.book}?date=${s.date}&session=${s.scheduleId}`;

/** "Enjoy today? Keep training with us." - real plans for the pass holder's age group. */
function BecomeMember({ audience, desktop }: { audience: string | null | undefined; desktop: boolean }) {
  const navigate = useNavigate();
  const { data: plans = [] } = useMembershipPlans();
  const kids = audience === "kids";
  const mine = (plans as any[])
    .filter((p) => (kids ? /kid/i.test(p.target_audience || "") : !/kid/i.test(p.target_audience || "")))
    .sort((a, b) => Number(isVisitPass(a)) - Number(isVisitPass(b)) || (a.duration_months ?? 0) - (b.duration_months ?? 0) || a.price - b.price)
    .slice(0, 3);
  const meta = (p: any) => (isVisitPass(p) ? (p.booking_limit === 1 ? "One class" : `${p.booking_limit ?? ""} classes`.trim()) : kids ? `Ages ${ADULT_MIN_AGE - 1} and under` : `Ages ${ADULT_MIN_AGE} and over`);
  return (
    <section className={cn("flex flex-col gap-3 rounded-xl border border-portal-edge bg-[linear-gradient(160deg,#1c211d_0%,#121212_60%)]", desktop ? "p-6" : "p-5")}>
      <span className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-sage">Become a member</span>
      <span className={cn("font-bold leading-[1.2] text-white", desktop ? "text-[24px]" : "text-[22px]")}>Enjoy today? Keep training with us.</span>
      <span className="text-[15px] leading-[1.5] text-portal-soft">Members book any class up to 4 weeks ahead, track their belt and progress, and train with friends.</span>
      <div className="mt-1 flex flex-col border-t border-portal-line">
        {mine.map((p) => (
          <button key={p.id} type="button" data-tier="ghost" onClick={() => navigate(`${PORTAL_PATHS.membership}/plans/${p.id}`)} className="flex min-h-[60px] items-center gap-3 border-0 border-b border-portal-line bg-transparent py-2.5 text-left">
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate text-[16px] font-bold text-white">{p.name}</span>
              <span className="text-[13px] text-portal-sub">{meta(p)}</span>
            </span>
            <span className="whitespace-nowrap text-[16px] font-bold text-white">{formatIDR(p.price)}</span>
            <RowChevron />
          </button>
        ))}
      </div>
      <PButton tier="secondary" onClick={() => navigate(`${PORTAL_PATHS.membership}/plans`)} className={cn(SECONDARY_BTN, "mt-2 min-h-[52px] text-[17px] font-bold", desktop ? "self-start px-7" : "w-full")}>See all plans</PButton>
    </section>
  );
}

const LockIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="4" y="11" width="16" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);
const CheckIcon = ({ color = "#4ade80", size = 16 }: { color?: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M20 6 9 17l-5-5" />
  </svg>
);
const Chevron = RowChevron;

/** The dark pill over a photo; `plain` drops the uppercase kicker styling. */
function PhotoChip({ children, dot, plain, color, className }: { children: ReactNode; dot?: string; plain?: boolean; color?: string; className?: string }) {
  return (
    <span
      className={cn(
        "flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-white", PHOTO_OVERLAY,
        plain ? "text-[13px] font-semibold" : "text-[12px] font-bold uppercase tracking-[.06em]",
        className,
      )}
      style={color ? { color } : undefined}
    >
      {dot && <span className="h-2 w-2 rounded-full" style={{ background: dot }} />}
      {children}
    </span>
  );
}

function Banner({ tone, icon, text, action, onAction, desktop }: { tone: "amber" | "red"; icon: "alert" | "pencil"; text: string; action: string; onAction: () => void; desktop: boolean }) {
  const ink = tone === "red" ? "#f87171" : desktop ? "#fbbf24" : icon === "pencil" ? "#fbbf24" : "#f59e0b";
  const bg = tone === "red" ? "rgba(239,68,68,.1)" : desktop || icon === "pencil" ? "rgba(251,191,36,.08)" : "rgba(245,158,11,.1)";
  const bd = tone === "red" ? "rgba(239,68,68,.3)" : desktop || icon === "pencil" ? "rgba(251,191,36,.35)" : "rgba(245,158,11,.3)";
  return (
    <div
      role="alert"
      className={cn("flex items-center rounded-xl border", desktop ? "-mt-3 min-h-14 gap-3 py-1.5 pl-4 pr-2" : "-mt-2 min-h-12 gap-2.5 py-1 pl-3 pr-1")}
      style={{ background: bg, borderColor: bd }}
    >
      <svg width={desktop ? 20 : 18} height={desktop ? 20 : 18} viewBox="0 0 24 24" fill="none" stroke={ink} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-none" aria-hidden>
        {icon === "alert" ? <><circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" /></> : <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></>}
      </svg>
      <span className={cn("min-w-0 flex-1 text-white", desktop ? "text-[16px]" : "text-[15px] leading-[1.5]")}>{text}</span>
      <PButton
        tier={desktop ? "secondary" : "ghost"}
        onClick={onAction}
        className={cn("flex-none whitespace-nowrap rounded-xl font-bold", desktop ? "min-h-11 border px-4 text-[15px]" : "min-h-11 bg-transparent px-3 text-[15px]")}
        style={{ color: ink, borderColor: desktop ? (tone === "red" ? "rgba(239,68,68,.5)" : "rgba(251,191,36,.5)") : undefined, background: "transparent" }}
      >
        {action}
      </PButton>
    </div>
  );
}

/**
 * The phone's notice: one tappable row - icon, a short title, one quiet line, a chevron.
 * The title carries the message and the whole row is the action, so there is no separate
 * "Edit Profile" / "Fill In" word competing for the width (the crowded look on a phone).
 */
function PhoneNotice({ tone, icon, title, sub, onClick }: { tone: "amber" | "red"; icon: "alert" | "pencil" | "waiver"; title: string; sub: string; onClick: () => void }) {
  const ink = tone === "red" ? "#f87171" : "#fbbf24";
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-14 w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left"
      style={{ background: tone === "red" ? "rgba(239,68,68,.08)" : "rgba(251,191,36,.06)", borderColor: tone === "red" ? "rgba(239,68,68,.28)" : "rgba(251,191,36,.25)" }}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={ink} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-none" aria-hidden>
        {icon === "alert" ? <><circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" /></>
          : icon === "pencil" ? <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></>
          : <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M9 15l2 2 4-4" /></>}
      </svg>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="line-clamp-2 text-[15px] font-bold leading-[1.35] text-white">{title}</span>
        <span className="line-clamp-2 text-[13px] leading-[1.5] text-portal-sub">{sub}</span>
      </span>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={ink} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="flex-none" aria-hidden><path d="m9 18 6-6-6-6" /></svg>
    </button>
  );
}

// Desktop

function HomeDesktop({ h }: { h: Home }) {
  const navigate = useNavigate();
  const { next, ci, mem, stats, member } = h;
  const month = monthLong(h.today.slice(0, 7)).split(" ")[0];
  const cards = h.coming.slice(0, 4);
  const opensAt = next ? (next.date === h.today ? `Check-in opens ${next.start}` : `Check-in opens ${shortDay(next.date)}, ${next.start}`) : "";
  const homeStats = [
    { value: String(stats?.monthCount ?? 0), label: `Classes in ${month}`, to: PORTAL_PATHS.progress },
    { value: String(stats?.total ?? 0), label: "Classes all time", to: PORTAL_PATHS.progress },
    { value: `${stats?.streakWeeks ?? 0} wk`, label: "Training streak", to: PORTAL_PATHS.progress },
    { value: String(h.training.upcoming.length), label: "Upcoming bookings", to: PORTAL_PATHS.bookings },
  ];

  return (
    <div className="flex flex-col gap-7">
      <NewsRibbon back={HOME_BACK} />
      <div className="flex flex-col gap-1.5">
        <span className="text-[15px] text-portal-sub">{longDate(h.today)}</span>
        <PageTitle desktop>{greetingFor()}, {member.firstName}</PageTitle>
      </div>
      {mem.kind === "expiring" && (
        <Banner desktop tone="amber" icon="alert" text={`${mem.title} ends in ${mem.daysLeft} ${mem.daysLeft === 1 ? "day" : "days"}. Renew so you can keep booking.`} action="Renew" onAction={() => navigate(`${PORTAL_PATHS.membership}/upload`)} />
      )}
      {h.profileMissing && (
        <Banner desktop tone="amber" icon="pencil" text={`Your profile is incomplete. Add your ${h.profileMissing}.`} action="Edit Profile" onAction={() => navigate(`${PORTAL_PATHS.profile}/personal`)} />
      )}
      {h.showWaiver && h.personId && <WaiverBanner desktop whose={h.member.isChild ? h.member.firstName : null} onOpen={() => navigate(completePath("waiver", h.personId!, h.member.isChild))} />}
      <FinishProfileCard memberId={h.personId} isChild={h.member.isChild} name={h.personName} hideWaiver />

      <div className="flex flex-wrap items-stretch gap-6">
        <div data-tour="hero" className="flex min-w-0 flex-[1.5_1_460px] flex-col overflow-hidden rounded-xl border border-portal-edge bg-portal-card" style={{ boxShadow: CARD_SHADOW }}>
          <div className="relative h-[250px] flex-none overflow-hidden bg-portal-raised">
            <ClassPhotoImg src={next?.image} />
            <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[72px] bg-[linear-gradient(180deg,rgba(10,10,10,.5)_0%,rgba(10,10,10,0)_100%)]" />
            <div className="absolute left-4 right-4 top-4 flex flex-wrap items-center gap-2">
              <PhotoChip dot="#8db097">{next ? `Next class · ${relativeDay(next.date, h.today)}` : "Next class"}</PhotoChip>
              {next?.movedFrom && <PhotoChip plain color="#fbbf24">Moved from {next.movedFrom}</PhotoChip>}
            </div>
          </div>
          {next ? (
            <div className="flex flex-1 flex-col gap-3.5 bg-portal-card p-4 text-white">
              <div className="flex min-w-0 flex-col gap-1">
                <span className="flex items-baseline gap-2">
                  <span className="text-[24px] font-semibold leading-[1.1] tracking-[-.01em] tabular-nums">{next.start}</span>
                  <span className="whitespace-nowrap text-[15px] font-semibold text-portal-soft">– {next.end} WIB</span>
                </span>
                <span className="text-[18px] font-semibold">{next.name}</span>
                {(next.coach || next.room) && <span className="text-[15px] text-portal-sub">{[next.coach, next.room].filter(Boolean).join(" · ")}</span>}
              </div>
              <div className="mt-auto flex gap-2.5">
                {ci === "open" && (
                  <PButton tier="primary" onClick={() => h.setCheckInOpen(true)} className={cn(PRIMARY_BTN, "min-h-[52px] w-full flex-1 text-[17px]")}>Check In</PButton>
                )}
                {ci === "before" && (
                  <div className="flex min-h-[52px] w-full flex-1 items-center justify-center gap-2 rounded-xl border border-portal-edge bg-portal-raised text-[15px] font-medium text-portal-soft">
                    <LockIcon />
                    {opensAt}
                  </div>
                )}
                {ci === "done" && (
                  <div className="flex min-h-[52px] w-full flex-1 items-center justify-center gap-2 rounded-xl border border-portal-edge bg-portal-raised text-[15px] font-medium text-white">
                    <CheckIcon />
                    Checked in at {next.checkedInAt ? jakartaTime(next.checkedInAt) : ""}
                  </div>
                )}
                <PButton tier="secondary" onClick={() => navigate(bookingDetailPath(next.id), { state: { backLabel: "Home", backTo: PORTAL_PATHS.home } })} className={cn(SECONDARY_BTN, "min-h-[52px] flex-none px-5 text-[17px] font-bold")}>Class details</PButton>
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col gap-3.5 bg-portal-card p-4 text-white">
              <div className="flex flex-col gap-1">
                <span className="text-[22px] font-bold">No class booked</span>
                <span className="text-[15px] text-portal-sub">Pick a class from this week’s timetable.</span>
              </div>
              <PButton tier="primary" onClick={() => navigate(PORTAL_PATHS.book)} className={cn(PRIMARY_BTN, "mt-auto min-h-[52px] w-full text-[17px]")}>Book a class</PButton>
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-4">
          <button
            type="button"
            data-tier="secondary"
            data-tour="membership"
            onClick={() => navigate(PORTAL_PATHS.membership)}
            className="flex flex-col gap-3.5 rounded-xl border border-portal-line bg-portal-card p-[22px] text-left text-white hover:border-portal-edge-hi"
          >
            <div className="flex items-center justify-between gap-2.5">
              <Kicker>{mem.isPass ? "Your pass" : "Membership"}</Kicker>
              <Chip tone={mem.tone} shape="md">{mem.chip}</Chip>
            </div>
            <span className="text-[24px] font-bold">{mem.title}</span>
            <div className="flex flex-col gap-2">
              {(mem.kind === "active" || mem.kind === "expiring" || mem.kind === "pass") && (
                <div className="h-1.5 overflow-hidden rounded-full bg-portal-line">
                  <div className="h-full rounded-full bg-portal-sage" style={{ width: `${mem.pct}%` }} />
                </div>
              )}
              <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-[14px]">
                <span className="whitespace-nowrap text-portal-soft">{mem.left}</span>
                {mem.ends && <span className="whitespace-nowrap text-portal-sub">{mem.ends}</span>}
              </div>
            </div>
          </button>
          <HeldPackages held={h.membership?.held} className="rounded-xl border border-portal-line bg-portal-card px-[22px] py-[18px]" />
          {h.shopOrders && (
            <button
              type="button"
              data-tier="secondary"
              onClick={() => openOrders(navigate, h)}
              className="flex flex-col gap-2 rounded-xl border border-portal-line bg-portal-card px-[22px] py-[18px] text-left text-white hover:border-portal-edge-hi"
            >
              <div className="flex items-center justify-between gap-2.5">
                <Kicker>Open orders</Kicker>
                <Chip tone={h.shopOrders.urgent.tone} shape="md">{h.shopOrders.urgent.label}</Chip>
              </div>
              <span className="text-[20px] font-bold">{h.shopOrders.count} {h.shopOrders.count === 1 ? "order" : "orders"} open</span>
              <span className="text-[14px] text-portal-soft">{h.shopOrdersLine}</span>
            </button>
          )}
          <div className="grid flex-1 grid-cols-2 gap-4">
            {homeStats.map((x) => (
              <button
                key={x.label}
                type="button"
                data-tier="secondary"
                onClick={() => navigate(x.to)}
                className="flex flex-col justify-between gap-2.5 rounded-xl border border-portal-line bg-portal-card p-[18px] text-left text-white hover:border-portal-edge-hi"
              >
                <span className="text-[13px] text-portal-sub">{x.label}</span>
                <CountUp value={x.value} className="text-[30px] font-bold leading-none" />
              </button>
            ))}
          </div>
        </div>
      </div>

      {cards.length > 0 && (
        <section className="flex flex-col gap-3.5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="m-0 text-[22px] font-bold">Coming up this week</h2>
            <button type="button" data-tier="ghost" onClick={() => navigate(PORTAL_PATHS.book)} className="min-h-9 bg-transparent p-0 text-[15px] font-bold text-portal-sage"><span>Full timetable</span></button>
          </div>
          <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(260px,1fr))" }}>
            {cards.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => navigate(bookUrl(c))}
                className="relative flex flex-col overflow-hidden rounded-xl bg-portal-card p-0 text-left text-white transition-transform duration-200 ease-out hover:-translate-y-[3px]"
                style={{ border: `1px solid ${c.special ? "rgba(141,176,151,.7)" : "#262626"}`, boxShadow: c.special ? SPECIAL_CARD_SHADOW : CARD_SHADOW }}
              >
                <span className="relative block h-[200px] flex-none overflow-hidden bg-portal-raised">
                  <ClassPhotoImg src={c.image} />
                  <span aria-hidden className="absolute inset-x-0 top-0 h-14 bg-[linear-gradient(180deg,rgba(10,10,10,.5)_0%,rgba(10,10,10,0)_100%)]" />
                  <span className="absolute left-3 right-3 top-3 flex flex-wrap gap-1.5">
                    <PhotoChip dot="#8db097">{dayEyebrow(c.date, h.today)}</PhotoChip>
                    {c.special && (
                      <span className={cn("whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-extrabold uppercase tracking-[.06em]", SPECIAL_CLASS_TAG_SOLID_CLS)}>{c.special.label}</span>
                    )}
                    {c.status === "booked" && <PhotoChip plain>Booked</PhotoChip>}
                  </span>
                </span>
                <span className="flex flex-1 flex-col gap-3.5 bg-portal-card p-4 text-white">
                  <span className="flex flex-col gap-1">
                    <span className="flex items-baseline gap-2">
                      <span className="text-[24px] font-semibold leading-[1.1] tracking-[-.01em] tabular-nums">{c.start}</span>
                      <span className="text-[15px] font-semibold text-portal-soft">WIB</span>
                    </span>
                    <span className="text-[18px] font-semibold">{c.name}</span>
                    <span className="text-[15px] text-portal-sub">{[c.coach, spotsLine(c)].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className={cn(PRIMARY_BTN, "mt-auto min-h-[52px] w-full text-[17px]")}>View class</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
      {h.visitor && <BecomeMember audience={h.member.audience} desktop />}
      <PortalComingUp desktop back={HOME_BACK} />
      <CheckInDialog booking={h.next ?? null} open={h.checkInOpen} onOpenChange={h.setCheckInOpen} desktop memberName={h.member.name} planName={h.membership?.plan?.name} />
    </div>
  );
}

// Phone

/** The home carousel: swipe the cards, and pull past the last one to open the timetable. */
function HeroCarousel({ slides, onSeeAll }: { slides: ReactNode[]; onSeeAll: () => void }) {
  const rowRef = useRef<HTMLDivElement>(null);
  const revealRef = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(0);
  const [hover, setHover] = useState(false);
  const drag = useRef({ x0: 0, y0: 0, base: null as number | null, disp: 0, past: false, lock: null as null | "x" | "y" });
  const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  const paint = () => {
    const row = rowRef.current, rv = revealRef.current;
    if (!row || !rv) return;
    const d = drag.current, TH = 70;
    const k = Math.min(1, d.disp / TH);
    if (!reduce) row.style.transform = d.disp ? `translateX(${-d.disp}px)` : "";
    rv.style.transition = reduce ? "opacity .1s" : "none";
    rv.style.opacity = reduce ? (d.disp > 8 ? "1" : "0") : String(k);
    rv.style.right = `${reduce ? -12 : d.disp / 2 - 48}px`;
    rv.style.transform = `translateY(-50%) scale(${reduce ? 1 : 0.8 + 0.2 * k})`;
    const was = d.past;
    d.past = d.disp >= TH;
    if (d.past !== was) {
      const a = rv.querySelector<SVGElement>("[data-rv-arrow]"), g = rv.querySelector<SVGElement>("[data-rv-grid]"), l = rv.querySelector<HTMLElement>("[data-rv-label]");
      const ring = a?.parentElement;
      if (a && g && l && ring) {
        a.style.opacity = d.past ? "0" : "1";
        a.style.transform = d.past && !reduce ? "rotate(180deg) scale(.6)" : "none";
        g.style.opacity = d.past ? "1" : "0";
        g.style.transform = d.past || reduce ? "none" : "rotate(-180deg) scale(.6)";
        ring.style.background = d.past ? "#8db097" : "#121212";
        ring.style.borderColor = d.past ? "#8db097" : "#5c5c5c";
        l.textContent = d.past ? "Release to see all" : "Swipe to see all";
        if (d.past) haptic(10);
      }
    }
  };
  const atEnd = () => { const r = rowRef.current!; return r.scrollLeft >= r.scrollWidth - r.clientWidth - 2; };

  const onScroll = () => {
    const r = rowRef.current;
    if (!r) return;
    const w = r.children[0] ? (r.children[0] as HTMLElement).offsetWidth + 12 : 1;
    setIdx(Math.min(slides.length - 1, Math.round(r.scrollLeft / w)));
  };
  const goTo = (i: number) => {
    const r = rowRef.current;
    const el = r?.children[i] as HTMLElement | undefined;
    if (r && el) r.scrollTo({ left: el.offsetLeft - 24, behavior: "smooth" });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <div
          ref={rowRef}
          onScroll={onScroll}
          onTouchStart={(e) => { const t = e.touches[0]; drag.current = { x0: t.clientX, y0: t.clientY, base: null, disp: 0, past: false, lock: null }; }}
          onTouchMove={(e) => {
            const d = drag.current, t = e.touches[0];
            const dx = t.clientX - d.x0, dy = t.clientY - d.y0;
            if (d.lock === null && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) d.lock = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
            if (d.lock !== "x") return;
            if (d.base === null) { if (atEnd() && dx < 0) d.base = t.clientX; else return; }
            const pull = d.base - t.clientX;
            if (pull <= 0) { if (d.disp) { d.disp = 0; paint(); } return; }
            d.disp = Math.min(120, reduce ? pull : pull * 0.4);
            paint();
          }}
          onTouchEnd={() => {
            const d = drag.current, row = rowRef.current, rv = revealRef.current;
            if (!d.disp || !row || !rv) return;
            if (d.disp >= 70) { row.style.transform = ""; rv.style.opacity = "0"; d.disp = 0; onSeeAll(); return; }
            d.disp = 0;
            rv.style.transition = "opacity .15s";
            rv.style.opacity = "0";
            row.style.transition = reduce ? "none" : "transform 300ms cubic-bezier(.34,1.3,.64,1)";
            row.style.transform = "";
            window.setTimeout(() => { row.style.transition = ""; }, 320);
          }}
          className="portal-noscroll -mx-6 flex snap-x snap-mandatory gap-3 overflow-x-auto px-6"
          style={{ scrollPadding: "0 24px", overscrollBehaviorX: "contain" }}
        >
          {slides}
          <button
            type="button"
            onClick={onSeeAll}
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
            aria-label="See all classes"
            className="flex min-h-[340px] w-[136px] flex-none snap-end flex-col items-center justify-center gap-3 self-stretch rounded-xl border border-portal-edge bg-portal-card p-3 text-white hover:-translate-y-0.5 hover:border-portal-sage"
          >
            <span className="flex h-[52px] w-[52px] items-center justify-center rounded-full border-2 border-portal-sage">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" style={{ transform: hover ? "translateX(4px)" : "none", transition: "transform .2s ease-out" }} aria-hidden>
                <path d="M5 12h14" /><path d="m12 5 7 7-7 7" />
              </svg>
            </span>
            <span className="text-center text-[15px] font-bold leading-[1.3]">See all classes</span>
          </button>
        </div>
        <div ref={revealRef} aria-hidden className="pointer-events-none absolute right-[-48px] top-1/2 flex w-[72px] flex-col items-center gap-2 opacity-0" style={{ transform: "translateY(-50%) scale(.8)" }}>
          <span className="relative flex h-11 w-11 items-center justify-center rounded-full border border-portal-ghost bg-portal-card">
            <svg data-rv-arrow="" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" className="absolute" style={{ transition: "transform .15s ease-out,opacity .15s ease-out" }}>
              <path d="M5 12h14" /><path d="m12 5 7 7-7 7" />
            </svg>
            <svg data-rv-grid="" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0a0a0a" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" className="absolute" style={{ opacity: 0, transform: "rotate(-180deg) scale(.6)", transition: "transform .15s ease-out,opacity .15s ease-out" }}>
              <rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /><rect x="14" y="14" width="7" height="7" />
            </svg>
          </span>
          <span data-rv-label="" className="text-center text-[12px] font-semibold leading-[1.3] text-portal-light">Swipe to see all</span>
        </div>
      </div>
      <div className="-my-[19px] flex justify-center">
        {slides.map((_, i) => (
          <button key={i} type="button" aria-label={`Slide ${i + 1}`} onClick={() => goTo(i)} className="flex h-11 items-center border-0 bg-transparent px-[3px]">
            <span className="h-1.5 rounded-full" style={{ width: i === idx ? 20 : 6, background: i === idx ? "#8db097" : "#333333", transition: "width .25s, background-color .25s" }} />
          </button>
        ))}
      </div>
    </div>
  );
}

const SLIDE = "relative flex w-[calc(100%-20px)] flex-none snap-start flex-col overflow-hidden rounded-xl border border-portal-edge bg-portal-card";

function HomeMobile({ h }: { h: Home }) {
  const navigate = useNavigate();
  const { next, ci, mem, member, stats } = h;
  const { data: catalogue } = useShopCatalogue();
  const products = catalogue?.list ?? [];
  const newProducts = products.filter((p) => isNewProduct(p.createdAt));
  const sale = shopSaleBanner(products);
  const running = ci === "open";
  const done = ci === "done";

  // A special class coming up for this member first, then the next open sessions.
  const nextKey = next ? `${next.scheduleId}|${next.date}` : "";
  const open = h.coming.filter((s) => s.status === "open" && s.key !== nextKey);
  const special = open.find((s) => s.special);
  const near = open.filter((s) => !s.special).slice(0, member.isChild ? 2 : 3);
  const heroCards = [...(special ? [special] : []), ...near];

  const opensLine = next
    ? `Check-in opens at ${next.start}${next.date === h.today ? "" : relativeDay(next.date, h.today) === "Tomorrow" ? " tomorrow" : ` on ${shortDay(next.date)}`}`
    : "";
  const banner =
    mem.kind === "expiring"
      ? { tone: "amber" as const, text: `${member.isChild ? `${member.firstName}’s membership` : "Membership"} ends in ${mem.daysLeft} ${mem.daysLeft === 1 ? "day" : "days"}` }
      : mem.kind === "expired" && !mem.isPass && mem.endDate
        ? { tone: "red" as const, text: `${member.isChild ? `${member.firstName}’s membership` : "Membership"} expired on ${dayMonthYear(mem.endDate)}` }
        : null;
  const planned = stats?.monthPlanned ?? 0;
  const count = stats?.monthCount ?? 0;

  const slides = [
    <div key="next" data-tour="hero" className={SLIDE} style={{ boxShadow: CARD_SHADOW }}>
      <div className="relative h-[200px] flex-none overflow-hidden bg-portal-raised">
        <ClassPhotoImg src={next?.image} />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-[linear-gradient(180deg,rgba(10,10,10,.5)_0%,rgba(10,10,10,0)_100%)]" />
        <div className="absolute left-3 right-3 top-3 flex items-center justify-between gap-2">
          <PhotoChip dot="#8db097">{next ? `Next class · ${relativeDay(next.date, h.today)}` : "Next class"}</PhotoChip>
          {next && (running || done) && <PhotoChip plain dot={done ? "#4ade80" : "#8db097"}>{done ? "Attended" : "Happening now"}</PhotoChip>}
        </div>
      </div>
      {next ? (
        <div className="flex flex-1 flex-col gap-3.5 bg-portal-card p-4 text-white">
          <button type="button" onClick={() => navigate(bookingDetailPath(next.id), { state: { backLabel: "Home", backTo: PORTAL_PATHS.home } })} className="flex w-full flex-col gap-1 bg-transparent p-0 text-left">
            <span className="flex items-baseline gap-2">
              <span className="text-[24px] font-semibold leading-[1.1] tracking-[-.01em] tabular-nums text-white">{next.start} – {next.end}</span>
              <span className="text-[15px] font-semibold text-portal-soft">WIB</span>
            </span>
            <span className="text-[18px] font-semibold text-white">{next.name}</span>
            {(next.coach || next.room) && <span className="text-[15px] text-portal-sub">{[next.coach, next.room].filter(Boolean).join(" · ")}</span>}
          </button>
          <div className="mt-auto">
            {running && <PButton tier="primary" onClick={() => h.setCheckInOpen(true)} className={cn(PRIMARY_BTN, "min-h-[52px] w-full text-[17px]")}>Check In</PButton>}
            {!running && !done && (
              <button type="button" disabled className="flex min-h-[52px] w-full cursor-default items-center justify-center gap-2 rounded-xl border border-portal-edge bg-portal-raised text-[15px] font-medium text-portal-soft">
                <LockIcon />
                <span>{opensLine}</span>
              </button>
            )}
            {done && (
              <div className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl border border-portal-edge bg-portal-raised text-[15px] font-medium text-white">
                <CheckIcon />Checked in at {next.checkedInAt ? jakartaTime(next.checkedInAt) : ""}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-3.5 bg-portal-card p-4 text-white">
          <div className="flex flex-col gap-1">
            <span className="text-[18px] font-semibold text-white">No class booked</span>
            <span className="text-[15px] text-portal-sub">Pick a class from this week’s timetable.</span>
          </div>
          <PButton
            tier={mem.hasAction ? "secondary" : "primary"}
            onClick={() => navigate(PORTAL_PATHS.book)}
            className={cn(mem.hasAction ? cn(SECONDARY_BTN, "font-bold") : PRIMARY_BTN, "mt-auto min-h-[52px] w-full text-[17px]")}
          >
            Book a class
          </PButton>
        </div>
      )}
    </div>,
    ...heroCards.map((c) => (
      <div key={c.key} className={SLIDE} style={{ boxShadow: CARD_SHADOW }}>
        <div className="relative h-[200px] flex-none overflow-hidden bg-portal-raised">
          <ClassPhotoImg src={c.image} />
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-[linear-gradient(180deg,rgba(10,10,10,.5)_0%,rgba(10,10,10,0)_100%)]" />
          <div className="absolute left-3 right-3 top-3 flex flex-wrap gap-1.5">
            <PhotoChip dot="#8db097">{shortDay(c.date)}{c.isKids && c.level ? ` · ${classLevelLabel(c.level)}` : ""}</PhotoChip>
            {c.special && <span className={cn("whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-extrabold uppercase tracking-[.06em]", SPECIAL_CLASS_TAG_SOLID_CLS)}>{c.special.label}</span>}
            {c.isKids && <PhotoChip>Kids only</PhotoChip>}
          </div>
        </div>
        <div className="flex flex-1 flex-col gap-3.5 bg-portal-card p-4 text-white">
          <div className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-2.5">
              <span className="flex items-baseline gap-2">
                <span className="text-[24px] font-semibold leading-[1.1] tracking-[-.01em] tabular-nums text-white">{c.start}</span>
                <span className="text-[15px] font-semibold text-portal-soft">WIB</span>
              </span>
              {!c.special && c.capacity > 0 && <span className="whitespace-nowrap text-[14px] text-portal-soft">{Math.max(0, c.capacity - c.booked)} spots left</span>}
            </div>
            <span className="text-[18px] font-semibold text-white">{c.name}</span>
            <span className="text-[15px] text-portal-sub">{[c.coach, c.special && c.level ? classLevelLabel(c.level) : ""].filter(Boolean).join(" · ")}</span>
          </div>
          <PButton tier="secondary" onClick={() => navigate(bookUrl(c))} className={cn(SECONDARY_BTN, "mt-auto min-h-[52px] w-full text-[17px] font-bold")}>View class</PButton>
        </div>
      </div>
    )),
  ];

  const row = "flex min-h-[52px] w-full items-center gap-3 border-0 border-b border-portal-line bg-transparent px-0.5 text-left";

  return (
    <div className="flex flex-col gap-6">
      <NewsRibbon back={HOME_BACK} />
      <div className="flex flex-col gap-1">
        <span className="text-[14px] text-portal-sub">{longDate(h.today, false)}</span>
        <PageTitle desktop={false}>{greetingFor()}, {member.firstName}</PageTitle>
      </div>
      {(banner || h.profileMissing || h.showWaiver) && (
        <div className="-mt-2 flex flex-col gap-2">
          {banner && <PhoneNotice tone={banner.tone} icon="alert" title={banner.text} sub="Tap to renew" onClick={() => navigate(`${PORTAL_PATHS.membership}/upload`)} />}
          {h.profileMissing && <PhoneNotice tone="amber" icon="pencil" title="Complete your profile" sub={`Add your ${h.profileMissing}`} onClick={() => navigate(`${PORTAL_PATHS.profile}/personal`)} />}
          {h.showWaiver && h.personId && <PhoneNotice tone="amber" icon="waiver" title={h.member.isChild ? `${h.member.firstName}’s waiver isn’t signed` : "Waiver not signed"} sub="Sign it to check in to class" onClick={() => navigate(completePath("waiver", h.personId!, h.member.isChild))} />}
        </div>
      )}
      <FinishProfileCard memberId={h.personId} isChild={h.member.isChild} name={h.personName} hideWaiver className="-mt-2" />
      <div className="-mt-2 empty:hidden">
        <InstallAppStrip />
      </div>

      <div className="-mt-2">
        <HeroCarousel slides={slides} onSeeAll={() => navigate(PORTAL_PATHS.book)} />
      </div>

      <div className="-mt-2 flex flex-col">
        <button type="button" data-tier="ghost" data-tour="membership" onClick={() => navigate(PORTAL_PATHS.membership, { state: { backLabel: "Home", backTo: PORTAL_PATHS.home } })} className="flex w-full items-center gap-3 border-0 border-b border-portal-line bg-transparent px-0.5 py-3.5 text-left">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <span className="text-[16px] font-semibold text-white">{mem.title}</span>
              <Chip tone={mem.tone} shape="md" className="flex-none">{mem.chip}</Chip>
            </div>
            <span className="text-[14px] text-portal-sub">{mem.line}</span>
          </div>
          <Chevron />
        </button>
        <HeldPackages held={h.membership?.held} className="border-b border-portal-line px-0.5 pb-3 pt-3" />
        {mem.hasAction && (
          <PButton tier="primary" onClick={() => navigate(`${PORTAL_PATHS.membership}/plans`)} className={cn(PRIMARY_BTN, "my-3 min-h-[52px] w-full text-[17px]")}>View Plans</PButton>
        )}
        {next && (
          <button type="button" data-tier="ghost" onClick={() => navigate(PORTAL_PATHS.book)} className={row}>
            <span className="flex-1 text-[16px] font-medium text-white">Book a class</span>
            <Chevron />
          </button>
        )}
        <button type="button" data-tier="ghost" data-tour="bookings" onClick={() => navigate(PORTAL_PATHS.bookings, { state: { backLabel: "Home", backTo: PORTAL_PATHS.home } })} className={row}>
          <span className="flex-1 text-[16px] font-medium text-white">My bookings</span>
          <span className="text-[15px] text-portal-sub">{h.training.upcoming.length} upcoming</span>
          <Chevron />
        </button>
        {h.shopOrders && (
          <button type="button" data-tier="ghost" onClick={() => openOrders(navigate, h)} className={row}>
            <span className="flex-1 whitespace-nowrap text-[16px] font-medium text-white">My orders</span>
            <Chip tone={h.shopOrders.urgent.tone} shape="md" className="min-w-0 shrink"><span className="truncate">{h.shopOrders.urgent.label}</span></Chip>
            <span className="-ml-1.5 whitespace-nowrap text-[15px] text-portal-sub">· {h.shopOrders.count} open</span>
            <Chevron />
          </button>
        )}
        {sale ? (
          <button type="button" data-tier="ghost" onClick={() => navigate(PORTAL_PATHS.shop, { state: { backLabel: "Home", backTo: PORTAL_PATHS.home } })} className={cn(row, "min-h-16 py-2.5")}>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[16px] font-medium text-white">{sale.title}</span>
              <span className="truncate text-[14px] text-portal-sub">{sale.line}</span>
            </div>
            <Chevron />
          </button>
        ) : newProducts.length > 0 ? (
          <button type="button" data-tier="ghost" onClick={() => navigate(PORTAL_PATHS.shop, { state: { backLabel: "Home", backTo: PORTAL_PATHS.home } })} className={cn(row, "min-h-16 py-2.5")}>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[16px] font-medium text-white">Check our new merch</span>
                <Tag shape="md" className="flex-none">{newProducts.length} new</Tag>
              </div>
              <span className="truncate text-[14px] text-portal-sub">{newProducts.map((p) => p.name).join(", ")}</span>
            </div>
            <Chevron />
          </button>
        ) : (
          <button type="button" data-tier="ghost" onClick={() => navigate(PORTAL_PATHS.shop, { state: { backLabel: "Home", backTo: PORTAL_PATHS.home } })} className={row}>
            <span className="flex-1 text-[16px] font-medium text-white">Academy shop</span>
            <span className="text-[15px] text-portal-sub">Gi, rash guards, belts</span>
            <Chevron />
          </button>
        )}
      </div>

      {h.visitor && <BecomeMember audience={h.member.audience} desktop={false} />}

      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-3">
          <SectionLabel>This month</SectionLabel>
          <button type="button" data-tier="ghost" onClick={() => navigate(PORTAL_PATHS.progress)} className="min-h-11 whitespace-nowrap bg-transparent p-0 text-[15px] font-semibold text-portal-sage"><span>View progress</span></button>
        </div>
        <p className="m-0 text-[16px] text-portal-sub"><span className="font-medium text-white">{count}</span> of {planned} planned classes</p>
        <div className="h-1.5 overflow-hidden rounded-full bg-portal-line">
          <div className="h-full rounded-full bg-portal-sage" style={{ width: `${planned ? Math.round((count / planned) * 100) : 0}%` }} />
        </div>
      </div>
      <PortalComingUp desktop={false} back={HOME_BACK} />
      <CheckInDialog booking={h.next ?? null} open={h.checkInOpen} onOpenChange={h.setCheckInOpen} desktop={false} memberName={h.member.name} planName={h.membership?.plan?.name} />
    </div>
  );
}

export default function Dashboard() {
  const desktop = useIsPortalDesktop();
  const h = useHome();
  if (loadFailed(h.queries))
    return <PortalLoadFailed title="Couldn't load your home page" safety={LOAD_SAFETY.home} page="Home" queries={h.queries} />;
  if (h.loading) return <PortalPageLoading />;
  return desktop ? <HomeDesktop h={h} /> : <HomeMobile h={h} />;
}
