import * as React from "react";

const MOBILE_BREAKPOINT = 768;

/**
 * True below `breakpoint` (default 768px, Tailwind's `md`).
 *
 * Pass a wider one where the desktop layout needs more room than the viewport has
 * once the admin rail is subtracted - the 7-column schedule grid is unusable until
 * about `lg`, so ScheduleManager asks for 1024.
 */
export function useIsMobile(breakpoint: number = MOBILE_BREAKPOINT) {
  const [isMobile, setIsMobile] = React.useState<boolean | undefined>(undefined);

  React.useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${breakpoint - 1}px)`);
    const onChange = () => {
      setIsMobile(window.innerWidth < breakpoint);
    };
    mql.addEventListener("change", onChange);
    setIsMobile(window.innerWidth < breakpoint);
    return () => mql.removeEventListener("change", onChange);
  }, [breakpoint]);

  return !!isMobile;
}
