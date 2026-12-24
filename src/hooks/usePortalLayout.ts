import { useEffect, useState } from "react";

/**
 * The portal's two layouts: the phone app below `lg` and the sidebar desktop from 1024 px, whose
 * rail shows its labels from 1100 px. Read synchronously on first render so a phone never flashes
 * the desktop layout.
 */
function useMedia(query: string): boolean {
  const [match, setMatch] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setMatch(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [query]);
  return match;
}

export const useIsPortalDesktop = () => useMedia("(min-width: 1024px)");
export const useIsPortalWide = () => useMedia("(min-width: 1100px)");
