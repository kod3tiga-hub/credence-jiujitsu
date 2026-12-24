import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { PhonePlatform } from "@/lib/installApp";
import { BottomSheet, PortalMotionProvider } from "@/components/portal/PortalMotion";
import { PButton, PRIMARY_BTN, TYPE } from "@/components/portal/PortalUI";

/**
 * The How sheet behind "Install Credence on your phone". iPhone has no install
 * prompt, so it shows Safari's two steps; Android lands here only when the browser has no
 * prompt of its own. Loaded on the first tap (`InstallApp.tsx`), so the public site does not
 * carry the portal's motion code until someone asks. Brings its own motion provider for the
 * same reason: the public header is outside the portal shell.
 */

const glyph = (paths: string[]) => (
  <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {paths.map((d) => <path key={d} d={d} />)}
  </svg>
);

/** Safari's Share icon: a box with an arrow up out of it. */
const SHARE = glyph(["M8 10H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-2", "M16 6l-4-4-4 4", "M12 2v13"]);
const ADD = glyph(["M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z", "M12 8v8M8 12h8"]);
const MENU = (
  <svg width={20} height={20} viewBox="0 0 24 24" fill="#8db097" aria-hidden>
    <circle cx="12" cy="5" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="12" cy="19" r="1.8" />
  </svg>
);

type Step = { text: string; sub: string; icon: ReactNode };

const INSTALL_STEPS: Record<"ios" | "android", Step[]> = {
  ios: [
    { text: "Tap Share", sub: "In Safari it sits in the bar at the bottom.", icon: SHARE },
    { text: "Tap Add to Home Screen", sub: "Scroll down the list if you don't see it.", icon: ADD },
  ],
  android: [
    { text: "Tap the menu", sub: "The three dots at the top right of your browser.", icon: MENU },
    { text: "Tap Install app or Add to Home screen", sub: "The name depends on your browser.", icon: ADD },
  ],
};

export default function InstallHowSheet({ platform, open, onClose }: { platform: PhonePlatform; open: boolean; onClose: () => void }) {
  const steps = INSTALL_STEPS[platform === "android" ? "android" : "ios"];
  return (
    <PortalMotionProvider>
      <BottomSheet open={open} onClose={onClose} label="Install Credence on your phone" className="gap-5 px-6 pt-2.5 pb-[calc(34px+env(safe-area-inset-bottom))]">
        <div className="h-1 w-10 cursor-grab self-center rounded-full bg-portal-faint" />
        <div className="flex flex-col gap-1">
          <h2 className={cn(TYPE.section, "m-0 text-white")}>Install Credence on your phone</h2>
          <p className="m-0 text-[15px] leading-[1.5] text-portal-sub">It opens like an app, straight from your Home Screen.</p>
        </div>
        <ol className="m-0 flex list-none flex-col gap-2.5 p-0">
          {steps.map((s, i) => (
            <li key={s.text} className="flex items-center gap-3 rounded-xl border border-portal-edge bg-portal-bg px-4 py-3">
              <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-portal-chip text-[14px] font-bold text-portal-sage">{i + 1}</span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[16px] font-semibold text-white">{s.text}</span>
                <span className="text-[14px] leading-[1.45] text-portal-sub">{s.sub}</span>
              </span>
              <span className="flex h-9 w-9 flex-none items-center justify-center rounded-lg bg-portal-chip">{s.icon}</span>
            </li>
          ))}
        </ol>
        <p className="m-0 text-[14px] text-portal-sub">Then open Credence from the new icon.</p>
        <PButton tier="primary" onClick={onClose} className={cn(PRIMARY_BTN, "min-h-[52px] w-full text-[17px]")}>Got it</PButton>
      </BottomSheet>
    </PortalMotionProvider>
  );
}
