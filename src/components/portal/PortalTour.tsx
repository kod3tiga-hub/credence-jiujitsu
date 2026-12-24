import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useMemberContext } from "@/contexts/MemberContext";
import { usePortalSettings, useSavePortalSettings } from "@/hooks/usePortalSettings";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { PButton, PRIMARY_BTN, SECONDARY_BTN } from "@/components/portal/PortalUI";
import { PORTAL_PATHS } from "@/components/portal/portalRoutes";
import { portalOverlays, usePortalOverlays } from "@/components/portal/portalOverlays";
import emblem160 from "@/assets/IMG_3134-160.webp";
import { ExitFade } from "@/components/portal/PortalMotion";

/**
 * The app tour. A first visit to Home asks "Want a quick tour of the app?"; the tour then
 * spotlights each part of the page with a short note. The answer is kept on the account
 * (`users.tour_state`), so it asks once, on any device. Profile → Take the tour replays it.
 * Steps whose element is not on screen are skipped (the switcher only appears for a guardian).
 */

type Step = [key: string, title: string, body: string];

/** The design's copy, verbatim. */
const PHONE_STEPS: Step[] = [
  ["hero", "Your classes", "Your next booked class comes first. Swipe for special events and classes starting soon, then tap a card for details. Check In appears here when your class opens."],
  ["bell", "Notifications", "Class reminders, booking changes and news from the academy. A red dot means something is unread."],
  ["switch", "Switch member", "Book and check in for your children from your own account. Tap to change who you’re acting for."],
  ["membership", "Membership", "Your current plan and when it ends. Tap to see the details or renew."],
  ["bookings", "My bookings", "Every class you’ve booked, plus your past classes."],
  ["tab-home", "Home", "Come back here any time to see your next class."],
  ["tab-book", "Booking", "The full weekly timetable. Pick a day, open a class and book your spot."],
  ["tab-progress", "Progress", "Your belt progress, classes trained and a month-by-month graph of your training."],
  ["tab-profile", "Profile", "Your personal details, family members, payments and settings."],
];

const DESKTOP_STEPS: Step[] = [
  ["hero", "Your next class", "Your next booked class comes first, with Check In when it opens. Click it for the full booking."],
  ["membership", "Membership", "Your current plan and when it ends. Click to see the details or renew."],
  ["book-btn", "Book a class", "Opens the weekly timetable from any page."],
  ["bell", "Notifications", "Class reminders, booking changes and news from the academy. A red dot means something is unread."],
  ["switch", "Switch member", "Book and check in for your children from your own account. Click to change who you’re acting for."],
  ["nav-home", "Home", "Come back here any time to see your next class."],
  ["nav-book", "Book", "The full weekly timetable. Pick a day, open a class and book your spot."],
  ["nav-bookings", "My Bookings", "Every class you’ve booked, plus your past classes."],
  ["nav-progress", "Progress", "Your belt progress, classes trained and a month-by-month graph of your training."],
  ["nav-membership", "Membership", "Plans, payments and uploading your transfer proof."],
  ["nav-shop", "Shop", "Gis, rash guards and belts from the academy. Order here and collect at the front desk."],
  ["nav-profile", "Profile", "Your personal details, family, friends and settings."],
];

interface Spot {
  x: number;
  y: number;
  w: number;
  h: number;
}

const PAD = 6;
const find = (key: string) => {
  const all = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${key}"]`));
  return all.find((el) => el.getBoundingClientRect().width > 0) ?? null;
};

/** The tour; its card and spotlight fade out instead of vanishing when it ends (`ExitFade`). */
export function PortalTour({ desktop }: { desktop: boolean }) {
  return <ExitFade>{usePortalTourView(desktop)}</ExitFade>;
}

function usePortalTourView(desktop: boolean) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { activeMember } = useMemberContext();
  const { data: settings, isSuccess } = usePortalSettings();
  const save = useSavePortalSettings();
  const { tourRequest, celebration } = usePortalOverlays();
  const [phase, setPhase] = useState<"idle" | "ask" | "run">("idle");
  const [steps, setSteps] = useState<Step[]>([]);
  const [i, setI] = useState(0);
  const [spot, setSpot] = useState<Spot | null>(null);
  const asked = useRef(false);
  const lastRequest = useRef(tourRequest);
  const onHome = pathname === PORTAL_PATHS.home;
  const isChild = activeMember?.relation === "child";

  // Ask once, on Home, for an adult who has never answered - after a milestone celebration on
  // screen has been closed (the two never stack). Counted as asked only once it actually asks.
  useEffect(() => {
    if (asked.current || phase !== "idle" || !isSuccess || !onHome || isChild || celebration) return;
    if (settings?.tour_state) return;
    const t = window.setTimeout(() => { asked.current = true; setPhase("ask"); }, 900);
    return () => window.clearTimeout(t);
  }, [isSuccess, settings?.tour_state, onHome, isChild, phase, celebration]);

  useEffect(() => {
    portalOverlays.setTour(phase !== "idle");
    return () => portalOverlays.setTour(false);
  }, [phase]);

  const measure = useCallback(
    (list: Step[], n: number, scroll: boolean) => {
      const step = list[n];
      const el = step ? find(step[0]) : null;
      if (!el) return;
      if (scroll) {
        const r = el.getBoundingClientRect();
        const fixed = !!el.closest("aside, header, nav[data-tabbar], [data-tabbar]") || getComputedStyle(el).position === "fixed";
        if (!fixed && (r.top < 90 || r.bottom > window.innerHeight - 110)) {
          window.scrollTo({ top: Math.max(0, window.scrollY + r.top - Math.max(100, (window.innerHeight - r.height) / 2)), behavior: "auto" });
        }
      }
      const r = el.getBoundingClientRect();
      setSpot({ x: r.left - PAD, y: r.top - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2 });
    },
    [],
  );

  const start = useCallback(() => {
    const list = (desktop ? DESKTOP_STEPS : PHONE_STEPS).filter(([k]) => find(k));
    if (!list.length) {
      setPhase("idle");
      return;
    }
    setSteps(list);
    setI(0);
    setPhase("run");
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() => requestAnimationFrame(() => measure(list, 0, true)));
  }, [desktop, measure]);

  // Profile → App tour: go Home, then run it once Home has rendered. Keep the request and the
  // start as two effects: arriving on Home flips `onHome`, and a single effect keyed on it would
  // clear its own pending start timer on that re-run.
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (tourRequest === lastRequest.current) return;
    lastRequest.current = tourRequest;
    asked.current = true;
    setPending(true);
    if (!onHome) navigate(PORTAL_PATHS.home);
  }, [tourRequest, onHome, navigate]);

  useEffect(() => {
    if (!pending || !onHome) return;
    // Home's first step (the next-class card) appears once its data has loaded; wait for it
    // (up to ~3 s), then start with whatever anchors are on screen.
    let tries = 0;
    let t = 0;
    const attempt = () => {
      if (find(desktop ? DESKTOP_STEPS[0][0] : PHONE_STEPS[0][0]) || ++tries >= 20) {
        setPending(false);
        start();
      } else t = window.setTimeout(attempt, 150);
    };
    t = window.setTimeout(attempt, 50);
    return () => window.clearTimeout(t);
  }, [pending, onHome, desktop, start]);

  useLayoutEffect(() => {
    if (phase !== "run") return;
    const re = () => measure(steps, i, false);
    window.addEventListener("resize", re);
    window.addEventListener("scroll", re, { passive: true });
    return () => {
      window.removeEventListener("resize", re);
      window.removeEventListener("scroll", re);
    };
  }, [phase, steps, i, measure]);

  const end = useCallback(
    (done: boolean) => {
      setPhase("idle");
      setSpot(null);
      window.scrollTo({ top: 0 });
      save({ tour_state: done ? "done" : "skipped" }).catch(() => undefined);
      if (done) toast({ title: desktop ? "That’s the tour. Replay it any time from Profile." : "You’re all set. Enjoy training!" });
    },
    [desktop, save],
  );

  const go = useCallback(
    (n: number) => {
      if (n >= steps.length) return end(true);
      if (n < 0) return;
      setI(n);
      requestAnimationFrame(() => measure(steps, n, true));
    },
    [steps, end, measure],
  );

  useEffect(() => {
    if (phase !== "run") return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") end(false);
      if (e.key === "ArrowRight") go(i + 1);
      if (e.key === "ArrowLeft") go(i - 1);
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [phase, i, go, end]);

  // Leaving Home mid-tour ends it quietly (the steps belong to Home and the shell).
  useEffect(() => {
    if (phase === "run" && !onHome) {
      setPhase("idle");
      setSpot(null);
    }
  }, [onHome, phase]);

  if (phase === "ask") {
    const notNow = () => {
      setPhase("idle");
      save({ tour_state: "skipped" }).catch(() => undefined);
    };
    if (desktop)
      return (
        <div role="dialog" aria-modal="true" aria-label="App tour" className="portal fixed inset-0 z-[70] flex items-center justify-center px-4 font-sans text-white">
          <div className="absolute inset-0 bg-black/[.72]" />
          <div className="relative flex w-full max-w-[480px] flex-col gap-3 rounded-2xl border border-portal-edge bg-portal-card p-7 shadow-[0_24px_60px_rgba(0,0,0,.55)] animate-portal-in">
            <img src={emblem160} alt="" className="mb-2 h-12 w-12 object-contain" />
            <span className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-sage">Welcome to Credence</span>
            <span className="text-[26px] font-bold leading-[1.2]">Want a quick tour of the app?</span>
            <span className="text-[16px] leading-[1.55] text-portal-soft">We’ll point out each button and what it does. It takes about a minute, and you can stop at any time.</span>
            <div className="mt-3 flex justify-end gap-2.5">
              <PButton tier="secondary" onClick={notNow} className={cn(SECONDARY_BTN, "min-h-12 px-5 text-[15px]")}>Not now</PButton>
              <PButton tier="primary" onClick={start} className={cn(PRIMARY_BTN, "min-h-12 px-6 text-[16px]")}>Start the tour</PButton>
            </div>
          </div>
        </div>
      );
    return (
      <div role="dialog" aria-modal="true" aria-label="App tour" className="portal fixed inset-0 z-[70] flex flex-col justify-end font-sans text-white">
        <div className="absolute inset-0 bg-black/[.72]" />
        <div className="relative flex flex-col gap-3 rounded-t-[24px] border-t border-portal-edge bg-portal-card px-6 pb-[calc(28px+env(safe-area-inset-bottom))] pt-3 animate-portal-up">
          <span className="mx-auto mb-3 h-1 w-9 rounded-full bg-portal-edge" />
          <span className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-sage">Welcome to Credence</span>
          <span className="text-[24px] font-bold leading-[1.2]">Want a quick tour of the app?</span>
          <span className="text-[16px] leading-[1.55] text-portal-soft">We’ll point out each button and what it does. It takes about a minute, and you can stop at any time.</span>
          <PButton tier="primary" onClick={start} className={cn(PRIMARY_BTN, "mt-3 min-h-[52px] w-full text-[17px]")}>Show me around</PButton>
          <button type="button" onClick={notNow} className="min-h-12 w-full border-0 bg-transparent text-[16px] font-semibold text-portal-soft">Not now</button>
        </div>
      </div>
    );
  }

  if (phase !== "run" || !spot || !steps[i]) return null;
  const [, title, body] = steps[i];
  const last = i === steps.length - 1;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const below = spot.y + spot.h / 2 < H / 2;

  const tipStyle: React.CSSProperties = desktop
    ? (() => {
        const TW = 340;
        const TH = 230;
        const left = Math.min(Math.max(16, spot.x), W - TW - 16);
        if (spot.y + spot.h + 16 + TH < H) return { left, top: spot.y + spot.h + 12, width: TW };
        if (spot.y - 16 - TH > 0) return { left, top: spot.y - 12 - TH, width: TW };
        return { left: Math.min(Math.max(16, spot.x + spot.w + 16), W - TW - 16), top: Math.max(16, Math.min(spot.y, H - TH - 16)), width: TW };
      })()
    : below
      ? { left: 16, right: 16, bottom: "calc(16px + env(safe-area-inset-bottom))" }
      : { left: 16, right: 16, top: "calc(16px + env(safe-area-inset-top))" };

  return (
    <div className="portal fixed inset-0 z-[70] font-sans text-white" role="dialog" aria-modal="true" aria-label={`Tour step ${i + 1} of ${steps.length}`}>
      {/* Blocks the page underneath while the tour runs. */}
      <div className="absolute inset-0" />
      <div
        aria-hidden
        className="pointer-events-none fixed rounded-[14px] border-2 border-portal-sage transition-[left,top,width,height] duration-300 [transition-timing-function:cubic-bezier(.2,0,0,1)]"
        style={{ left: spot.x, top: spot.y, width: spot.w, height: spot.h, boxShadow: "0 0 0 9999px rgba(0,0,0,.62)" }}
      />
      <div className="fixed flex flex-col gap-2.5 rounded-2xl border border-portal-edge bg-portal-card p-5 shadow-[0_16px_40px_rgba(0,0,0,.5)] animate-portal-in" style={tipStyle} key={i}>
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-sage">Step {i + 1} of {steps.length}</span>
          {!desktop && <button type="button" onClick={() => end(false)} className="-my-1 min-h-11 border-0 bg-transparent p-0 text-[15px] font-semibold text-portal-soft">Skip tour</button>}
        </div>
        <span className={cn("font-bold leading-[1.25]", desktop ? "text-[20px]" : "text-[19px]")}>{title}</span>
        <span className="text-[15px] leading-[1.5] text-portal-soft">{body}</span>
        {desktop ? (
          <div className="mt-1 flex gap-1" aria-hidden>
            {steps.map((_, n) => <span key={n} className="h-[3px] flex-1 rounded-full" style={{ background: n <= i ? "#8db097" : "#333333" }} />)}
          </div>
        ) : null}
        <div className="mt-1 flex items-center justify-between gap-3">
          {desktop ? (
            <button type="button" onClick={() => end(false)} className="min-h-10 border-0 bg-transparent p-0 text-[15px] font-semibold text-portal-soft">Skip tour</button>
          ) : (
            <span className="flex items-center gap-1.5" aria-hidden>
              {steps.map((_, n) => <span key={n} className="h-1.5 rounded-full transition-[width] duration-200" style={{ width: n === i ? 18 : 6, background: n <= i ? "#8db097" : "#4d4d4d" }} />)}
            </span>
          )}
          <span className="flex gap-2">
            {i > 0 && <PButton tier="secondary" onClick={() => go(i - 1)} className={cn(SECONDARY_BTN, "min-h-11 px-4 text-[15px]")}>Back</PButton>}
            <PButton tier="primary" onClick={() => go(i + 1)} className={cn(PRIMARY_BTN, "min-h-11 px-5 text-[15px]")}>{last ? "Done" : "Next"}</PButton>
          </span>
        </div>
      </div>
    </div>
  );
}
