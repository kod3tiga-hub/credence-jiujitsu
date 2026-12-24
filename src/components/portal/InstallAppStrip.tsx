import { useState } from "react";
import { closeInstallStrip, INSTALL_LINE, installStripClosed, PHONE_ICON_PATHS } from "@/lib/installApp";
import { useInstallHow } from "@/hooks/useInstallOffer";
import { PortalIcon } from "@/components/portal/PortalUI";

/**
 * One line on the member and coach Home: shown on a phone browser until the
 * × is tapped once, then never again on that device.
 */
export function InstallAppStrip() {
  const { show, how, sheet } = useInstallHow();
  const [closed, setClosed] = useState(installStripClosed);
  if (!show || closed) return <>{sheet}</>;
  return (
    <>
      <div className="flex min-h-12 items-center gap-2.5 rounded-xl border border-portal-edge bg-portal-card py-0.5 pl-3.5 pr-0.5">
        <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="flex-none" aria-hidden>
          {PHONE_ICON_PATHS.map((d) => <path key={d} d={d} />)}
        </svg>
        <span className="min-w-0 flex-1 text-[15px] leading-[1.35] text-white">{INSTALL_LINE}</span>
        <button type="button" onClick={how} className="min-h-11 flex-none whitespace-nowrap bg-transparent px-2 text-[15px] font-bold text-portal-sage">How</button>
        <button
          type="button"
          aria-label="Close install tip"
          onClick={() => { closeInstallStrip(); setClosed(true); }}
          className="flex h-11 w-11 flex-none items-center justify-center bg-transparent p-0"
        >
          <PortalIcon name="close" size={18} color="#a6a6a6" />
        </button>
      </div>
      {sheet}
    </>
  );
}
