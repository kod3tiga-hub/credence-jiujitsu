import type { ReactNode } from "react";
import { useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useIsCmsPreview } from "@/contexts/CmsPreviewContext";
import { BLANK_PIXEL, getOptimizedImageUrl } from "@/lib/imageDelivery";
import authHero768Webp from "@/assets/auth/auth-training-768.webp";

/**
 * Building blocks of the mobile guest design (below `lg`). Every mobile section is rendered
 * inside `lg:hidden`, so none of this can reach the desktop layout.
 */

/** The angled statement button - the same clipped-corner shape as the desktop Hero/CTA. */
export const ANGLE_CLIP = "[clip-path:polygon(0_0,calc(100%-14px)_0,100%_14px,100%_100%,14px_100%,0_calc(100%-14px))]";

export function MobileAngleButton({
  to,
  children,
  className,
  onClick,
}: {
  to: string;
  children: ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  return (
    <Link
      to={to}
      onClick={onClick}
      className={cn(
        "flex h-[52px] items-center justify-center gap-2 bg-accent text-[13px] font-bold uppercase tracking-[0.12em] text-background transition-transform duration-100 ease-out active:scale-[0.97]",
        ANGLE_CLIP,
        className,
      )}
    >
      {children}
      <ArrowRight className="h-4 w-4" strokeWidth={2} />
    </Link>
  );
}

/** Two-tone section heading, 32px. `stacked` puts the accent on its own line. */
export function MobileHeading({
  text,
  accent,
  stacked = false,
  className,
  accentClassName = "text-accent",
}: {
  text?: string;
  accent?: string;
  stacked?: boolean;
  className?: string;
  /** `text-accent-ink` on a white section, where the sage accent fails contrast. */
  accentClassName?: string;
}) {
  if (!text && !accent) return null;
  return (
    <h2 className={cn("font-display text-[32px] font-black uppercase leading-[0.9] tracking-[-0.01em]", className)}>
      {stacked ? (
        <>
          {text ? <span className="block">{text}</span> : null}
          {accent ? <span className={cn("block", accentClassName)}>{accent}</span> : null}
        </>
      ) : (
        <>
          {text}
          {text && accent ? " " : null}
          {accent ? <span className={accentClassName}>{accent}</span> : null}
        </>
      )}
    </h2>
  );
}

/** `─ LABEL` kicker in accent. */
export function MobileKicker({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("inline-flex items-center gap-2.5", className)}>
      <span className="h-px w-6 bg-accent" aria-hidden="true" />
      <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">{children}</span>
    </div>
  );
}

/** The plain page hero of the dark interior pages (Classes, Schedule, Membership …). */
export function MobilePlainHero({ heading, accent, subtitle }: { heading?: string; accent?: string; subtitle?: string }) {
  return (
    <section className="bg-background px-5 pb-5 pt-[104px] text-white">
      <h1 className="font-display text-[32px] font-black uppercase leading-[0.9] tracking-[-0.01em]">
        {heading}
        {heading && accent ? " " : null}
        {accent ? <span className="text-accent">{accent}</span> : null}
      </h1>
      {subtitle ? <p className="mt-2 text-[13px] leading-normal text-white/65">{subtitle}</p> : null}
    </section>
  );
}

/**
 * The photo hero of the About-family pages (About, Core Values, Member Policy, Locations):
 * a 400px photo, a dark gradient, and the two-line heading at the bottom.
 */
export function MobilePhotoHero({
  image,
  heading,
  accent,
  subtitle,
}: {
  image: string;
  heading?: string;
  accent?: string;
  subtitle?: string;
}) {
  return (
    <section className="relative flex h-[400px] items-end overflow-hidden bg-background text-white">
      {image ? (
        <picture>
          {/* Hidden from lg up: a blank pixel keeps a desktop from fetching the phone photo. */}
          <source media="(min-width: 1024px)" srcSet={BLANK_PIXEL} />
          <img
            src={image}
            alt=""
            aria-hidden="true"
            {...({ fetchpriority: "high" } as Record<string, string>)}
            className="absolute inset-0 h-full w-full object-cover [filter:grayscale(.35)_contrast(1.05)]"
          />
        </picture>
      ) : null}
      <div
        className="absolute inset-0"
        style={{ background: "linear-gradient(180deg,rgba(10,10,10,.75) 0%,rgba(10,10,10,.35) 35%,rgba(10,10,10,.8) 75%,hsl(var(--background)) 100%)" }}
        aria-hidden="true"
      />
      <div className="relative flex flex-col gap-3 px-5 pb-7">
        <h1 className="font-display text-[46px] font-black uppercase leading-[0.9] tracking-[-0.01em]">
          {heading ? <span className="block">{heading}</span> : null}
          {accent ? <span className="block text-accent">{accent}</span> : null}
        </h1>
        {subtitle ? <p className="text-base leading-[1.55] text-white/80 [text-wrap:pretty]">{subtitle}</p> : null}
      </div>
    </section>
  );
}

/** A page hero photo sized for a phone - the CMS image, else the sign-in page photo. */
export function mobileHeroImage(url?: string | null) {
  const clean = String(url || "").trim();
  return clean ? getOptimizedImageUrl(clean, { width: 768, quality: 80, format: "webp" }) : authHero768Webp;
}

/** A ticked line in a list (policy bullets, parking notes …). */
export function MobileTick({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-2.5 text-[13px] leading-[1.55] text-white/75">
      <Check className="mt-[3px] h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={2.4} />
      <span>{children}</span>
    </div>
  );
}

/** Filter chip on a dark page. `swatch` draws a small colour bar before the label. */
export function MobileChip({
  on,
  onClick,
  children,
  swatch,
  className,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
  swatch?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        "inline-flex h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-[13px] font-medium transition-[background-color,border-color,color,transform] duration-200 active:scale-95",
        on ? "border-accent bg-accent/15 text-accent" : "border-[#333] bg-transparent text-neutral-200",
        className,
      )}
    >
      {swatch ? <span className="h-3.5 w-[3px] rounded-sm" style={{ backgroundColor: swatch }} aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

/** The chevron-in-a-circle used by every expander. */
export function MobileChevron({ open, color }: { open: boolean; color?: string }) {
  return (
    <span
      className={cn(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-[transform,background-color,border-color,color] duration-300 ease-sheet",
        open ? "rotate-180 text-background" : "border-white/[0.14] bg-transparent",
        !color && (open ? "border-accent bg-accent" : "text-accent"),
      )}
      style={color ? (open ? { backgroundColor: color, borderColor: color } : { color }) : undefined}
      aria-hidden="true"
    >
      <ChevronDown className="h-4 w-4" strokeWidth={2.2} />
    </span>
  );
}

/** Text link with a trailing arrow ("Our Story", "All reviews"). */
export function MobileArrowLink({ to, children, className }: { to: string; children: ReactNode; className?: string }) {
  return (
    <Link
      to={to}
      className={cn(
        "inline-flex min-h-[44px] items-center gap-2 text-[13px] font-bold uppercase tracking-[0.1em] transition-[gap] active:gap-3",
        className,
      )}
    >
      {children}
      <ArrowRight className="h-4 w-4" strokeWidth={2} />
    </Link>
  );
}

/**
 * The quiet sign-in line under a "Start Free Trial" button: "Already a member? Log in".
 * A text link, never a second outlined button, so the trial stays the one call to action.
 * `prompt={false}` drops the question (someone already signed in); `action` names the goal
 * ("Log in to book").
 */
export function MobileLoginPrompt({
  onClick,
  action = "Log in",
  prompt = true,
}: {
  onClick?: () => void;
  action?: string;
  prompt?: boolean;
}) {
  return (
    <Link
      to="/login"
      onClick={onClick}
      className="flex h-[52px] items-center justify-center gap-1.5 text-[14px] text-white/60 transition-opacity active:opacity-60"
    >
      {prompt ? <span>Already a member?</span> : null}
      <span className="font-bold text-accent underline decoration-accent/50 underline-offset-4">{action}</span>
    </Link>
  );
}

/**
 * Which copy of a guest page to build. Every guest section exists twice: the phone copy
 * (`lg:hidden`) and the desktop copy (`hidden lg:contents`). CSS hides the one that does not
 * fit, but React would still build it (~60 % of the page on a phone).
 *
 * - The prerender capture (`#prerender`) and anything without `matchMedia` build both, so the
 *   saved HTML keeps both copies and the first paint is right on every screen.
 * - Otherwise only the copy for the current screen is built (the 1024 px `lg` line).
 * - A copy is never taken away: crossing 1024 px builds the other copy too, so nothing the
 *   visitor opened or scrolled in the first copy is lost.
 */
const DESKTOP_QUERY = "(min-width: 1024px)";
type ScreenCopies = { phone: boolean; desktop: boolean };
const BOTH_COPIES: ScreenCopies = { phone: true, desktop: true };

let screenCopies: ScreenCopies | null = null;
let desktopQuery: MediaQueryList | null = null;
const screenListeners = new Set<() => void>();

function canWatchScreen() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function";
}

function readScreenCopies(): ScreenCopies {
  if (screenCopies) return screenCopies;
  if (!canWatchScreen() || window.location.hash === "#prerender") return (screenCopies = BOTH_COPIES);
  const desktop = window.matchMedia(DESKTOP_QUERY).matches;
  return (screenCopies = { phone: !desktop, desktop });
}

function onScreenChange() {
  const current = readScreenCopies();
  const desktop = window.matchMedia(DESKTOP_QUERY).matches;
  if (desktop ? current.desktop : current.phone) return;
  screenCopies = desktop ? { ...current, desktop: true } : { ...current, phone: true };
  screenListeners.forEach((listener) => listener());
}

function subscribeScreen(listener: () => void) {
  screenListeners.add(listener);
  if (!desktopQuery && canWatchScreen()) {
    desktopQuery = window.matchMedia(DESKTOP_QUERY);
    // Safari before 14 only knows addListener.
    if (typeof desktopQuery.addEventListener === "function") desktopQuery.addEventListener("change", onScreenChange);
    else desktopQuery.addListener(onScreenChange);
    onScreenChange(); // the screen may have changed between the first render and now
  }
  return () => {
    screenListeners.delete(listener);
  };
}

function useScreenCopies(): ScreenCopies {
  return useSyncExternalStore(subscribeScreen, readScreenCopies, () => BOTH_COPIES);
}

/**
 * The desktop copy of a guest section (shown from `lg`), left out on a phone. The CMS editor
 * preview always shows it: its inline-edit anchors live here.
 */
export function DesktopCopy({ children }: { children: ReactNode }) {
  const isCmsPreview = useIsCmsPreview();
  const { desktop } = useScreenCopies();
  if (isCmsPreview) return <div className="contents">{children}</div>;
  if (!desktop) return null;
  return <div className="hidden lg:contents">{children}</div>;
}

/** Whether the desktop copy is built (the CMS preview always builds it). For a copy that is not a `DesktopCopy` wrapper. */
export function useShowDesktopCopy(): boolean {
  const isCmsPreview = useIsCmsPreview();
  const { desktop } = useScreenCopies();
  return isCmsPreview || desktop;
}

/**
 * The phone copy of a guest section (its own root is `lg:hidden`). Left out from `lg`, and never
 * in the CMS editor preview, which shows the desktop copy only.
 */
export function PhoneCopy({ children }: { children: ReactNode }) {
  const isCmsPreview = useIsCmsPreview();
  const { phone } = useScreenCopies();
  if (isCmsPreview || !phone) return null;
  return <>{children}</>;
}

/**
 * Renders `mobile` below `lg` and `children` (the desktop page) from `lg`; `display:contents`
 * leaves the desktop layout untouched. A CMS editor preview renders only the desktop page (its
 * inline-edit anchors live there). Only the copy for the current screen is built.
 */
export function MobileSwitch({ mobile, children }: { mobile: ReactNode; children: ReactNode }) {
  const isCmsPreview = useIsCmsPreview();
  const { phone, desktop } = useScreenCopies();
  if (isCmsPreview) return <>{children}</>;
  return (
    <>
      {phone ? mobile : null}
      {desktop ? <div className="hidden lg:contents">{children}</div> : null}
    </>
  );
}
