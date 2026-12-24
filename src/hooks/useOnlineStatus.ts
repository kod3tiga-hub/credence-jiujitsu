import { useSyncExternalStore } from "react";

/**
 * Whether the device says it is online (`navigator.onLine` + the window's `online`/`offline`
 * events). The one source for `OfflineBanner` and anything that changes while offline; actions
 * refuse through `refuseWhileOffline()` (`src/lib/offline.ts`), which reads the same flag.
 */
export function useOnlineStatus(): boolean {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
}

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}
