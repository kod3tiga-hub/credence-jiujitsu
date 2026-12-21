/**
 * Which React Query entries may be written to localStorage (`credence-rq-cache`) - public,
 * non-personal content only. The filter reads the key's FIRST element, so a private query must
 * never start with one of these roots, or it stays on the device for 24 hours, logout included
 * (e.g. the coach portal's roster, with medical and support notes).
 *
 * Never add an auth / profile / role / user / admin / coach-portal key here.
 */
export const PERSISTED_PUBLIC_KEYS = new Set([
  "page-content",
  "page-section",
  "classes",
  "class",
  "coaches",
  "coach",
  "coach-class-assignments",
  "testimonials",
  "faqs",
  "gallery",
  "membership-plans",
  "site-settings",
  "location",
  "admin-whatsapp",
  "public-announcements",
]);

/** Where the persister keeps the cache. */
export const PERSISTED_CACHE_STORAGE_KEY = "credence-rq-cache";

export const isPersistedPublicQuery = (queryKey: readonly unknown[]): boolean =>
  PERSISTED_PUBLIC_KEYS.has(String(queryKey[0]));
