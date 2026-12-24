import { INSTALL_LINE } from "@/lib/installApp";
import { useInstallHow } from "@/hooks/useInstallOffer";

/**
 * "Install Credence on your phone · How" - deliberately small. It sits in three places, phones
 * only and never inside the installed app: the public hamburger (`PublicInstallRow`), the member's
 * Switch profile sheet and the coach's Profile (`useInstallHow` in `src/hooks/useInstallOffer.tsx`),
 * and a closable strip on the portal Home (`src/components/portal/InstallAppStrip.tsx`). This file
 * stays free of portal imports because the public header is on the homepage's first paint; the
 * How sheet loads on the first tap.
 */

/** The last line of the public hamburger, quiet like "Already a member? Log in" above it. */
export function PublicInstallRow() {
  const { show, how, sheet } = useInstallHow();
  if (!show) return null;
  return (
    <>
      <button
        type="button"
        onClick={how}
        className="flex h-11 items-center justify-center gap-1.5 text-[14px] text-white/60 transition-opacity active:opacity-60"
      >
        <span>{INSTALL_LINE}</span>
        <span aria-hidden>·</span>
        <span className="font-bold text-accent underline decoration-accent/50 underline-offset-4">How</span>
      </button>
      {sheet}
    </>
  );
}
