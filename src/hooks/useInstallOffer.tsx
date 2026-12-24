import { Suspense, useState, useSyncExternalStore, type ReactNode } from "react";
import { lazyWithRetry } from "@/lib/lazyWithRetry";
import {
  currentInstallState, promptInstall, hasInstallPrompt, installedThisSession, shouldOfferInstall, subscribeInstallState,
  type PhonePlatform,
} from "@/lib/installApp";

/**
 * Whether to offer "Install Credence on your phone" here, and how: `canPrompt` means
 * Android has its own install prompt ready for the How button. The device facts are read once -
 * a phone does not turn into a computer mid-visit.
 */
export function useInstallOffer(): { show: boolean; platform: PhonePlatform; canPrompt: boolean } {
  const [device] = useState(currentInstallState);
  const canPrompt = useSyncExternalStore(subscribeInstallState, hasInstallPrompt, () => false);
  const installed = useSyncExternalStore(subscribeInstallState, installedThisSession, () => false);
  return { show: shouldOfferInstall({ ...device, installed }), platform: device.platform, canPrompt };
}

const InstallHowSheet = lazyWithRetry(() => import("@/components/shared/InstallHowSheet"));

/**
 * What How does: Android's own install prompt when the browser has one ready, otherwise the
 * two-step sheet. `sheet` must be rendered by the caller; it stays mounted after the first tap
 * so it can slide out when closed.
 */
export function useInstallHow(): { show: boolean; how: () => void; sheet: ReactNode } {
  const offer = useInstallOffer();
  const [requested, setRequested] = useState(false);
  const [open, setOpen] = useState(false);

  const how = async () => {
    if (offer.platform === "android" && offer.canPrompt) {
      const outcome = await promptInstall();
      if (outcome !== "unavailable") return;
    }
    setRequested(true);
    setOpen(true);
  };

  const sheet = requested ? (
    <Suspense fallback={null}>
      <InstallHowSheet platform={offer.platform} open={open} onClose={() => setOpen(false)} />
    </Suspense>
  ) : null;

  return { show: offer.show, how: () => void how(), sheet };
}
