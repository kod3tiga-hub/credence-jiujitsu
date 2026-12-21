import type { ReactNode } from "react";
import { ArrowLeft, Check, Mail, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { statusToneColor, type StatusTone } from "@/lib/statusTone";
import authHero768Avif from "@/assets/auth/auth-training-768.avif";
import authHero1280Avif from "@/assets/auth/auth-training-1280.avif";
import authHero1920Avif from "@/assets/auth/auth-training-1920.avif";
import authHero768Webp from "@/assets/auth/auth-training-768.webp";
import authHero1280Webp from "@/assets/auth/auth-training-1280.webp";
import authHero1920Webp from "@/assets/auth/auth-training-1920.webp";
import logo160Avif from "@/assets/IMG_3134-160.avif";
import logo256Avif from "@/assets/IMG_3134-256.avif";
import logo160Webp from "@/assets/IMG_3134-160.webp";
import logo256Webp from "@/assets/IMG_3134-256.webp";

// Below `lg` the sign-in pages follow the mobile guest design: 52px fields and buttons, 16px input
// text (smaller makes iOS zoom in on focus), the #121212 field surface, and dark text on the accent
// button like every other accent button in the app. The fields and labels match the sign-up
// (`/register`) at every width.
const AUTH_MOBILE_FIELD = "max-lg:h-[52px] max-lg:text-base max-lg:bg-portal-card max-lg:border-portal-edge max-lg:focus:bg-[rgba(141,176,151,.05)]";
const AUTH_MOBILE_BUTTON = "max-lg:h-[52px] max-lg:py-0 max-lg:text-[15px]";

/**
 * The text field of the sign-in pages (Sign In, Reset Password). it is the sign-up's field
 * (`/register`, the portal's DESKTOP_FIELD / PHONE_FIELD): the portal greys, a 48px box, 16px text
 * and a sage border on focus, so moving between Sign In and the sign-up does not change how a field
 * looks.
 */
export const AUTH_INPUT_CLS =
  "w-full min-h-12 px-3.5 py-3 bg-portal-bg border border-portal-edge text-white placeholder:text-portal-dim focus:outline-none focus:border-portal-sage rounded-xl text-[16px] transition-colors duration-200 " +
  AUTH_MOBILE_FIELD;

/** A field label on the sign-in pages - the sign-up's label (sentence case, above the field). */
export const AUTH_LABEL_CLS = "block text-[15px] font-semibold text-white";

/** The accent submit button of the sign-in pages. Add `flex-1 w-auto` beside a Back button. */
export const AUTH_PRIMARY_BUTTON_CLS =
  "w-full py-3 bg-accent text-white font-semibold rounded-xl hover:bg-accent/85 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed text-sm flex items-center justify-center gap-2 max-lg:text-background " +
  AUTH_MOBILE_BUTTON;

/** The quiet button of the sign-in pages. Continue with Google has its own black style (`GOOGLE_BUTTON_CLS`). */
export const AUTH_SECONDARY_BUTTON_CLS =
  "py-3 flex items-center justify-center gap-2.5 bg-secondary/60 border border-border/60 rounded-xl font-medium text-foreground hover:bg-secondary/80 hover:border-border transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed text-sm max-lg:bg-[#121212] max-lg:border-[#333] " +
  AUTH_MOBILE_BUTTON;

/**
 * The back link of the sign-in pages and the sign-up: an arrow and where it goes ("Back to Home",
 * "Back to Sign In", "Back"), in the top-left corner of the form column, the same on every one of
 * those screens. `className` places it.
 */
export function AuthBackLink({ label, onClick, className }: { label: string; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("flex min-h-[44px] items-center gap-2 text-muted-foreground transition-colors duration-200 hover:text-accent", className)}
    >
      <ArrowLeft size={18} aria-hidden />
      <span className="text-sm font-medium">{label}</span>
    </button>
  );
}

/** Where the back link sits on a sign-in page (the sign-up's desktop column uses the same spot). */
export const AUTH_BACK_POSITION = "absolute left-4 top-5 lg:left-8 lg:top-8 lg:min-h-0";

/** Sign In's caption on the photo: the sage kicker, a headline and one line. */
export interface AuthPhotoCaptionText {
  headline: string;
  line: string;
}

export const SIGN_IN_CAPTION: AuthPhotoCaptionText = {
  headline: "Train with Purpose",
  line: "Join our community of dedicated martial artists",
};

/** The bottom-left caption on the auth photo; the kicker never changes. */
export function AuthPhotoCaption({ headline, line }: AuthPhotoCaptionText) {
  return (
    <div className="absolute bottom-10 left-10 right-10">
      <span className="text-accent text-xs font-semibold tracking-[0.3em] uppercase">Credence Jiu Jitsu</span>
      <h2 className="text-2xl font-bold text-white mt-2">{headline}</h2>
      <p className="text-white/70 text-sm mt-1">{line}</p>
    </div>
  );
}

interface AuthShellProps {
  children: ReactNode;
  /** The link pinned to the top-left corner; omitted while a step must not be left half-done. */
  backLink?: { label: string; onClick: () => void } | null;
  /** Below lg, a status badge on the logo's corner (Reset Password's steps). */
  badge?: "mail" | "check" | "x" | null;
  /** A smaller logo (Sign In), the size the sign-up uses, so the two pages feel like one. */
  compactLogo?: boolean;
  /** The logo above the column (the sign-up's step screens show their progress there instead). */
  logo?: boolean;
  /** The photo caption (default: Sign In's). The sign-up changes it per screen. */
  caption?: AuthPhotoCaptionText;
  /** A very slow zoom on the photo (the sign-up's last screen; never with reduced motion). */
  photoZoom?: boolean;
  /** A new key mounts the column afresh (the sign-up's loader → success swap), so the centred
   *  column re-centring is a new screen, not a layout shift. */
  columnKey?: string;
}

/**
 * The split layout of the sign-in pages: the form column with the logo on the left, the
 * training photo on the right (from `lg`). Sign In (`Auth.tsx`) and Reset Password share it so
 * the two can never drift apart; the sign-up (`/register`) is built on it too, with its own
 * caption per screen and, on its step screens, no logo.
 */
/** The badge is a status: check your email (you act), done, or the link has expired. */
const BADGE_TONE: Record<NonNullable<AuthShellProps["badge"]>, StatusTone> = { mail: "info", check: "success", x: "error" };

export function AuthShell({ children, backLink, badge = null, compactLogo = false, logo = true, caption = SIGN_IN_CAPTION, photoZoom = false, columnKey }: AuthShellProps) {
  return (
    // Below lg the page grows with its form and scrolls (the sign-up form is taller than a
    // phone); from lg it is a fixed split screen.
    <div className="flex min-h-[100svh] bg-background lg:h-screen lg:min-h-0 lg:overflow-hidden">
      {/* Left: Form */}
      {/* From lg the column scrolls on its own and centres with `my-auto`, not
          `justify-center`: the sign-up Personal step is taller than a laptop screen, and a
          centred overflow cut off both the logo and the Next button with no way to reach them. */}
      <div className="relative flex w-full flex-col items-center px-5 pb-12 pt-[88px] lg:h-screen lg:w-1/2 lg:overflow-y-auto lg:px-16 lg:py-12">
        {backLink && <AuthBackLink label={backLink.label} onClick={backLink.onClick} className={AUTH_BACK_POSITION} />}

        <div key={columnKey} className="w-full max-w-sm space-y-6 lg:my-auto">
          {/* Logo */}
          {logo && <div className="relative mx-auto flex w-fit justify-center">
            <picture>
              <source type="image/avif" srcSet={`${logo160Avif} 160w, ${logo256Avif} 256w`} sizes="224px" />
              <source type="image/webp" srcSet={`${logo160Webp} 160w, ${logo256Webp} 256w`} sizes="224px" />
              <img
                src={logo256Webp}
                alt="Credence"
                width={256}
                height={256}
                className={cn("w-auto object-contain", compactLogo ? "h-16" : "h-28")}
                loading="eager"
                decoding="async"
              />
            </picture>
            {badge ? (
              <span
                className="absolute -bottom-1 -right-1 flex h-11 w-11 items-center justify-center rounded-full text-background shadow-[0_0_0_5px_hsl(var(--background))] lg:hidden"
                style={{ backgroundColor: statusToneColor(BADGE_TONE[badge]) }}
                aria-hidden="true"
              >
                {badge === "mail" ? <Mail className="h-5 w-5" strokeWidth={2.2} /> : badge === "check" ? <Check className="h-5 w-5" strokeWidth={3} /> : <X className="h-5 w-5" strokeWidth={3} />}
              </span>
            ) : null}
          </div>}

          {children}
        </div>
      </div>

      {/* Right: Full-bleed image */}
      <div className="hidden lg:block lg:w-1/2 relative h-screen overflow-hidden">
        <picture>
          <source
            type="image/avif"
            srcSet={`${authHero768Avif} 768w, ${authHero1280Avif} 1280w, ${authHero1920Avif} 1920w`}
            sizes="50vw"
          />
          <source
            type="image/webp"
            srcSet={`${authHero768Webp} 768w, ${authHero1280Webp} 1280w, ${authHero1920Webp} 1920w`}
            sizes="50vw"
          />
          <img
            src={authHero1280Webp}
            alt="Credence Jiu Jitsu Training"
            className={cn("absolute inset-0 w-full h-full object-cover", photoZoom && "reg-photo-zoom")}
            loading="eager"
            decoding="async"
            // lowercase `fetchpriority` so the older React runtime renders it as a
            // plain DOM attr without warning; spread bypasses the camelCase-only JSX type
            {...({ fetchpriority: "high" } as Record<string, string>)}
          />
        </picture>
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
        <AuthPhotoCaption headline={caption.headline} line={caption.line} />
      </div>
    </div>
  );
}
