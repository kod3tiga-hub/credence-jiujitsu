import { useEffect, useState } from "react";

/**
 * Re-renders the caller every `ms` and returns the current time, so a label that depends
 * on the clock (a session's *In progress* / *Ended* chip) changes while the page stays open.
 */
export function useNowTick(ms = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}
