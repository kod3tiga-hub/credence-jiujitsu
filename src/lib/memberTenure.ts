import { useSiteSettings } from "@/hooks/useContent";

/**
 * Member tenure / "legacy vs new" helpers.
 *
 * `joined_at` (members & users) is the member's REAL start date (member-since),
 * stored separately from `created_at` (when the record was created in this system).
 * A studio that adopts the system mid-life backfills `joined_at` with each member's
 * true historical start date, so reports don't treat every legacy member as "new".
 *
 * The cutoff between legacy (pre-system) and new members is a single config value
 * in `site_settings`: `system_go_live_date`. By default legacy = joined before
 * go-live, but each member can carry a manual `is_legacy_override`:
 *   null  → auto (use the date rule)
 *   true  → force "Legacy"
 *   false → force "New"
 */

export const SYSTEM_GO_LIVE_SETTING_KEY = "system_go_live_date";

/** Strip any time component → bare `YYYY-MM-DD`, or null. */
const toDateOnly = (value?: string | null): string | null =>
  (value || "").split("T")[0] || null;

/**
 * Whether a member is "legacy" (pre-system). A manual override (true/false) always
 * wins; otherwise it derives from joined date < go-live date. Unknown join date or
 * unset go-live date → not legacy (never mislabel without evidence).
 */
export const isLegacyMember = (
  joinedAt?: string | null,
  goLiveDate?: string | null,
  override?: boolean | null,
): boolean => {
  if (override === true) return true;
  if (override === false) return false;
  const joined = toDateOnly(joinedAt);
  const goLive = toDateOnly(goLiveDate);
  if (!joined || !goLive) return false;
  return joined < goLive; // lexical compare is correct for zero-padded YYYY-MM-DD
};

/** Reads the configured system go-live date (YYYY-MM-DD) from site settings. */
export function useGoLiveDate(): string | null {
  const { data } = useSiteSettings();
  return toDateOnly(data?.[SYSTEM_GO_LIVE_SETTING_KEY] ?? null);
}
