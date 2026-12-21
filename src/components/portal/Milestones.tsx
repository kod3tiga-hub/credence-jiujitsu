import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, m } from "framer-motion";
import { useMemberTraining } from "@/hooks/useMemberPortal";
import { dayMonthYear } from "@/lib/portalFormat";
import { haptic, prefersReducedMotion, SPRING } from "@/lib/portalMotion";
import {
  nextCelebration, readMilestoneMemory, writeMilestoneMemory, type Celebration,
} from "@/services/portal/milestones";
import { beltLook, beltName, beltWithStripes } from "@/components/portal/portalTheme";
import { portalOverlays, usePortalOverlays } from "@/components/portal/portalOverlays";
import { BeltStrip, PButton, PRIMARY_BTN } from "@/components/portal/PortalUI";
import { cn } from "@/lib/utils";

/**
 * Milestone celebrations on the phone (portal motion). Mounted once by the member shell. Compares
 * the member's records with what this device already celebrated (`services/portal/milestones.ts`)
 * and shows at most one thing:
 *  - a new stripe or belt - the only celebration with particles;
 *  - a newly earned achievement (class counts, weeks in a row) - a small medal pop. Waits while the
 *    app tour runs; the important-update pop-up waits for it. Storage that can't be read or written
 *    means no celebration (never a repeat on every visit).
 */
export function MilestoneLayer() {
  const t = useMemberTraining();
  const overlays = usePortalOverlays();
  const [shown, setShown] = useState<Celebration | null>(null);
  // The promotion owner (account for yourself, the child for a child): stable from the first render,
  // unlike the active member id, which resolves a moment later.
  const scope = t.member.ownerVal;
  const promoSig = t.promotions.map((p) => `${p.promotion_date}${p.to_belt}${p.to_stripes}`).join();
  const achSig = t.achievements.filter((a) => a.earned).map((a) => a.name).join();

  useEffect(() => {
    if (!scope || !t.recordsReady || overlays.tour || shown) return;
    const memory = readMilestoneMemory(scope);
    if (memory === undefined) return;
    const next = nextCelebration({ promotions: t.promotions, achievements: t.achievements, memory, today: t.today });
    // Celebrate only once the device has remembered it, so it can never repeat.
    if (!writeMilestoneMemory(scope, next.memory)) return;
    if (next.celebrate) setShown(next.celebrate);
    // promoSig / achSig stand for the records; the arrays change identity on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, t.recordsReady, promoSig, achSig, overlays.tour, shown, t.today]);

  useEffect(() => {
    portalOverlays.setCelebration(shown?.kind === "promotion");
    return () => portalOverlays.setCelebration(false);
  }, [shown]);

  const close = useCallback(() => setShown(null), []);
  return (
    <>
      {shown?.kind === "promotion" && <PromotionCelebration c={shown} onClose={close} />}
      <AnimatePresence>{shown?.kind === "achievement" && <AchievementPop key={shown.name} name={shown.name} onClose={close} />}</AnimatePresence>
    </>
  );
}

// Stripe / belt

const CONFETTI = 28;

/** A short confetti burst from the card's centre (transform + opacity only, removed after). */
function burst(host: HTMLElement, colors: string[]) {
  const made: HTMLElement[] = [];
  for (let i = 0; i < CONFETTI; i += 1) {
    const s = document.createElement("span");
    const w = 5 + Math.random() * 4;
    s.style.cssText = `position:absolute;left:50%;top:42%;width:${w}px;height:${w * 1.7}px;border-radius:2px;background:${colors[i % colors.length]};pointer-events:none;will-change:transform,opacity`;
    host.appendChild(s);
    made.push(s);
    const angle = (i / CONFETTI) * Math.PI * 2 + Math.random() * 0.4;
    const dist = 120 + Math.random() * 110;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist * 0.85 + 40; // a little gravity
    const spin = (Math.random() - 0.5) * 540;
    s.animate(
      [
        { transform: "translate(-50%,-50%) scale(.4) rotate(0deg)", opacity: 1 },
        { transform: `translate(calc(-50% + ${dx * 0.75}px), calc(-50% + ${dy * 0.6}px)) scale(1) rotate(${spin * 0.6}deg)`, opacity: 1, offset: 0.55 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.8) rotate(${spin}deg)`, opacity: 0 },
      ],
      { duration: 760 + Math.random() * 140, delay: 40 + Math.random() * 40, easing: "cubic-bezier(.2,.8,.3,1)", fill: "both" },
    ).finished.then(() => s.remove(), () => s.remove());
  }
  return () => made.forEach((s) => s.remove());
}

function PromotionCelebration({ c, onClose }: { c: Extract<Celebration, { kind: "promotion" }>; onClose: () => void }) {
  const layer = useRef<HTMLDivElement>(null);
  const p = c.promotion;
  const look = beltLook(p.to_belt);
  const reduce = prefersReducedMotion();
  useLayoutEffect(() => {
    haptic(20);
    if (reduce || !layer.current) return;
    return burst(layer.current, [look.fill === "transparent" ? "#f2f2f2" : look.fill, "#f2f2f2", "#8db097"]);
  }, [reduce, look.fill]);
  const title = c.beltChanged ? `${beltName(p.to_belt)}` : beltWithStripes(p.to_belt, p.to_stripes);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={c.beltChanged ? "Belt promotion" : "New stripe"} className="portal fixed inset-0 z-[75] flex items-center justify-center px-6 font-sans text-white" onClick={onClose}>
      <m.div aria-hidden className="absolute inset-0 bg-black/[.72]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.22 }} />
      <div ref={layer} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden" />
      <m.div
        className="relative flex w-full max-w-[360px] flex-col gap-4 rounded-[24px] border border-portal-edge bg-portal-card p-6 text-center"
        initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.88, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={reduce ? { duration: 0.1 } : SPRING.bouncy}
        onClick={(e) => e.stopPropagation()}
      >
        <span className="text-[13px] font-bold uppercase tracking-[.08em] text-portal-sage">{c.beltChanged ? "Promoted" : "New stripe"}</span>
        <span className="text-[26px] font-semibold leading-[1.2] [text-wrap:balance]">{title}</span>
        <div className="relative overflow-hidden rounded-md">
          <BeltStrip belt={p.to_belt} stripes={p.to_stripes} label={beltWithStripes(p.to_belt, p.to_stripes)} />
          {!reduce && <span aria-hidden className="portal-belt-sheen pointer-events-none absolute inset-y-0 w-1/3 bg-[linear-gradient(100deg,transparent,rgba(255,255,255,.35),transparent)]" />}
        </div>
        {!c.beltChanged && p.to_stripes > 0 && (
          <div className="grid grid-cols-4 gap-1.5" aria-hidden>
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={cn("h-3 rounded border border-portal-edge", i === p.to_stripes - 1 && !reduce && "portal-stripe-new")} style={{ background: i < p.to_stripes ? "#ffffff" : "#262626" }} />
            ))}
          </div>
        )}
        <p className="m-0 text-[15px] leading-[1.5] text-portal-sub">Awarded by the coaches · {dayMonthYear(p.promotion_date)}</p>
        <PButton tier="primary" onClick={onClose} className={cn(PRIMARY_BTN, "min-h-[52px] w-full text-[17px]")}>Continue</PButton>
      </m.div>
    </div>,
    document.body,
  );
}

// Achievement

function AchievementPop({ name, onClose }: { name: string; onClose: () => void }) {
  useEffect(() => {
    const id = window.setTimeout(onClose, 3200);
    return () => window.clearTimeout(id);
  }, [onClose]);
  return createPortal(
    <m.button
      type="button"
      onClick={onClose}
      aria-live="polite"
      className="portal fixed left-1/2 top-[calc(80px+env(safe-area-inset-top))] z-[65] flex items-center gap-3 whitespace-nowrap rounded-full border border-[rgba(141,176,151,.4)] bg-portal-card py-2 pl-2 pr-4 font-sans text-white shadow-[0_12px_32px_rgba(0,0,0,.45)]"
      style={{ x: "-50%" }}
      initial={{ opacity: 0, y: -12, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -8, transition: { duration: 0.15, ease: [0.4, 0, 1, 1] } }}
      transition={SPRING.snappy}
    >
      <m.span
        className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-[rgba(141,176,151,.16)]"
        initial={{ scale: 0.4, rotate: -20 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ ...SPRING.snappy, delay: 0.08 }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="12" cy="8" r="6" /><path d="M15.5 13 17 22l-5-3-5 3 1.5-9" />
        </svg>
      </m.span>
      <span className="flex flex-col items-start leading-tight">
        <span className="text-[12px] font-bold uppercase tracking-[.06em] text-portal-sage">Achievement unlocked</span>
        <span className="text-[15px] font-semibold">{name}</span>
      </span>
    </m.button>,
    document.body,
  );
}

/** The first-booking pop inside the class sheet's success state: a medal chip, no particles. */
export function FirstBookingPop({ forName }: { forName: string | null }) {
  return (
    <span className="portal-chip-pop flex items-center justify-center gap-2 self-center rounded-full border border-[rgba(141,176,151,.4)] bg-[rgba(141,176,151,.10)] px-3 py-1 text-[14px] font-semibold text-portal-sage">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <circle cx="12" cy="8" r="6" /><path d="M15.5 13 17 22l-5-3-5 3 1.5-9" />
      </svg>
      {forName ? `${forName}’s first class booked` : "Your first class booked"}
    </span>
  );
}
