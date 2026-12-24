import { useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { MobileAngleButton } from "./mobileUi";
import { TrialWhatsAppLine } from "@/components/shared/TrialWhatsAppLine";
import { INERT } from "@/lib/inert";

// Roughly one phone screen: the bar joins once the visitor has scrolled past the hero.
const SHOW_AFTER_PX = 600;

/**
 * Sticky "Join" bar on guest pages below `lg`, with the WhatsApp free-trial line under it (a
 * trial is arranged by the academy). Mounted by `AppLayoutRoutes`
 * for signed-out visitors only - a member has nothing to start. It slides away while the
 * menu picker is open (Header flags `<html data-mobile-nav="open">`).
 */
export default function MobileTrialBar({ whatsappLink }: { whatsappLink: string }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > SHOW_AFTER_PX);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div
      className={cn(
        "fixed inset-x-0 bottom-0 z-50 flex flex-col gap-2 border-t border-white/[0.08] bg-[rgba(10,10,10,0.92)] px-4 pt-3 backdrop-blur-[20px] transition-transform duration-300 ease-sheet lg:hidden",
        "pb-[max(22px,env(safe-area-inset-bottom))]",
        "[html[data-mobile-nav=open]_&]:translate-y-[110%]",
        visible ? "translate-y-0" : "translate-y-[110%]",
      )}
      aria-hidden={!visible}
      // Hidden, the Join link must not take focus either (axe `aria-hidden-focus`).
      {...(visible ? {} : INERT)}
    >
      <div className="flex gap-2">
        <MobileAngleButton to="/register" className="flex-1">
          Join
        </MobileAngleButton>
        {whatsappLink ? (
          <a
            href={whatsappLink}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Chat via WhatsApp"
            tabIndex={visible ? undefined : -1}
            className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-xl border border-[#333] bg-card text-accent transition-transform active:scale-[0.92]"
          >
            <MessageCircle className="h-[22px] w-[22px]" />
          </a>
        ) : null}
      </div>
      {visible ? <TrialWhatsAppLine /> : null}
    </div>
  );
}
