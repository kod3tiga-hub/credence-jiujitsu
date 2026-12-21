import { useState } from "react";
import { dehydrate, hydrate, type DehydratedState, type Query, type QueryClient } from "@tanstack/react-query";
import { isPersistedPublicQuery } from "@/lib/persistedQueries";
import { loadedLazyIds } from "@/lib/lazyWithRetry";

/**
 * What a prerendered page needs to start without loading blocks.
 *
 * scripts/prerender.mjs saves each public page as finished HTML, and main.tsx renders the app over
 * it with createRoot. On its own that first render has neither the page's content nor its code: the
 * hero, the header logo and every CMS text would draw their grey loading blocks, and a code-split
 * page the opening loader, replacing the finished page until Supabase and the chunk answer.
 *
 * So the capture writes two things into the page, as one JSON script:
 *   - `queries`: the public content the page read. App.tsx seeds the cache with it before the first
 *     render. Only public roots are carried: the ones the browser may already keep in localStorage
 *     (`PERSISTED_PUBLIC_KEYS`) and `BOOT_ONLY_PUBLIC_KEYS` below. The capture runs signed out, and
 *     none of them depends on who is looking. The entries keep the build's `dataUpdatedAt`, so they
 *     are stale at once and refetch as they mount, as before; a newer copy in localStorage wins.
 *   - `lazies`: the code-split pieces the page rendered (`lazyWithRetry`). main.tsx loads them
 *     before the first render, so it draws the page itself, not a loading block.
 * Until both are in, the prerendered HTML simply stays on screen.
 */
export type PrerenderBoot = { queries?: DehydratedState; lazies?: string[] };

/** The JSON script's id. scripts/prerender.mjs writes it under the same name. */
export const PRERENDER_BOOT_ELEMENT_ID = "prerender-boot";

/** The window function scripts/prerender.mjs calls during a capture (`#prerender`). Same name there. */
export const PRERENDER_CAPTURE_GLOBAL = "__credencePrerenderBoot";

/**
 * Public data the guest pages read that is not kept in localStorage, so it travels only inside the
 * page. Same rule as `PERSISTED_PUBLIC_KEYS`: no key here may hold anything that differs by viewer.
 * The dated ones (`special-classes` upcoming, `public-schedule` week) carry the build's date in their
 * key, so they help only on the day of a deploy; another day the page loads them as before.
 */
const BOOT_ONLY_PUBLIC_KEYS = new Set([
  "site-options",
  "class-capacity-limits",
  "main-location-whatsapp",
  "special-classes",
  "public-schedule",
  "shop-catalogue",
  "class-coaches",
  "coach-classes",
]);

/**
 * True when the value comes back the same from JSON: only plain objects, arrays and primitives.
 * A `Map`, `Set` or `Date` would arrive as `{}` or a string and break the component reading it -
 * `/schedule`'s special-class lookup is a Map, and seeding it crashed the page.
 */
export function survivesJson(value: unknown): boolean {
  // undefined is dropped by JSON, and reading the missing key gives undefined again.
  if (value === null || value === undefined || ["string", "number", "boolean"].includes(typeof value)) return true;
  if (Array.isArray(value)) return value.every(survivesJson);
  if (typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  return Object.values(value as Record<string, unknown>).every(survivesJson);
}

/** Public content that a mounted component is actually reading; the rest stays out of the page. */
const isCapturedQuery = (query: Query) =>
  query.state.status === "success" &&
  (isPersistedPublicQuery(query.queryKey) || BOOT_ONLY_PUBLIC_KEYS.has(String(query.queryKey[0]))) &&
  query.getObserversCount() > 0 &&
  survivesJson(query.state.data);

/** During a prerender capture only: let the script read what the page used. */
export function exposePrerenderCapture(queryClient: QueryClient): void {
  (window as unknown as Record<string, () => PrerenderBoot>)[PRERENDER_CAPTURE_GLOBAL] = () => ({
    queries: dehydrate(queryClient, { shouldDehydrateQuery: isCapturedQuery }),
    lazies: loadedLazyIds(),
  });
}

let boot: PrerenderBoot | null | undefined;

/** The page's own boot data, or null on a page that carries none (the SPA shell, a guarded route). */
export function readPrerenderBoot(): PrerenderBoot | null {
  if (boot !== undefined) return boot;
  boot = null;
  const text = document.getElementById(PRERENDER_BOOT_ELEMENT_ID)?.textContent;
  if (text) {
    try {
      boot = JSON.parse(text) as PrerenderBoot;
    } catch {
      // A damaged copy only costs the head start: the page loads the usual way.
    }
  }
  return boot;
}

let handover = false;

/**
 * The app's first render over a prerendered page replaces HTML whose entrance animations have
 * already played, so a CSS entrance on the new copy would play a second time: the homepage faded
 * out and back in when the app took over. main.tsx opens the handover before that render and App.tsx
 * closes it once it is committed; a component that mounts inside it starts in its end state.
 */
export function beginStaticHandover(): void {
  handover = true;
}

export function endStaticHandover(): void {
  handover = false;
}

/** True when this component mounted in the handover render. Fixed for the life of the mount. */
export function useStaticHandover(): boolean {
  const [mountedInHandover] = useState(() => handover);
  return mountedInHandover;
}

/** Fill the cache from the page's copy of its content. */
export function seedPrerenderedQueries(queryClient: QueryClient): void {
  const queries = readPrerenderBoot()?.queries;
  if (!queries) return;
  try {
    hydrate(queryClient, queries);
  } catch {
    // Same as above: the queries load the usual way.
  }
}
