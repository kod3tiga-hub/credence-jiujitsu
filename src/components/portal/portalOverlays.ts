import { useSyncExternalStore } from "react";

/**
 * Which portal overlay owns the screen - the app tour, or the important-update pop-up's
 * preview. Tiny external store so the shell's pop-up can step aside while the tour runs,
 * and a settings page can ask the shell to preview the pop-up.
 */

interface OverlayState {
  /** The tour is asking or running: no pop-up over it. */
  tour: boolean;
  /** Preview the pop-up in this mode (Notification Settings → Preview). */
  preview: "full" | "compact" | null;
  /** Ask the shell to start the tour (Profile → Take the tour). */
  tourRequest: number;
  /** A milestone celebration is on screen: the pop-up waits. */
  celebration: boolean;
}

let state: OverlayState = { tour: false, preview: null, tourRequest: 0, celebration: false };
const listeners = new Set<() => void>();

function set(patch: Partial<OverlayState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function usePortalOverlays(): OverlayState {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

export const portalOverlays = {
  setTour: (tour: boolean) => set({ tour }),
  preview: (mode: "full" | "compact") => set({ preview: mode }),
  endPreview: () => set({ preview: null }),
  requestTour: () => set({ tourRequest: state.tourRequest + 1 }),
  setCelebration: (celebration: boolean) => set({ celebration }),
};
