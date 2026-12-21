/**
 * A gi size from a member's height and weight, read against the academy's own size guide
 * (`size_guide_rows`, category `gi` - edited in Admin → Merch → Size Guide). Each row carries
 * `height` and `weight` ranges such as "170–180" / "68–80".
 *
 * Rule (the usual gi advice): find the size that fits the height and the size that fits the
 * weight, and take the larger of the two - a gi that fits the length but not the body, or the
 * reverse, is the wrong gi. Above the biggest range → the biggest size; below the smallest →
 * the smallest. With only one measurement, that one decides.
 */

export interface GiSizeRow {
  size_label: string;
  measurements: Record<string, string | number>;
  display_order: number;
}

/** "170–180", "170-180", "170 - 180 cm" → [170, 180]; anything else → null. */
export function parseRange(value: string | number | undefined | null): [number, number] | null {
  if (value == null) return null;
  const m = /(\d+(?:[.,]\d+)?)\s*[–—-]\s*(\d+(?:[.,]\d+)?)/.exec(String(value));
  if (!m) return null;
  const lo = Number(m[1].replace(",", "."));
  const hi = Number(m[2].replace(",", "."));
  return Number.isFinite(lo) && Number.isFinite(hi) && lo <= hi ? [lo, hi] : null;
}

/** Index of the size whose range holds `value` (first match), clamped to the ends of the guide. */
function fitIndex(ranges: ([number, number] | null)[], value: number): number | null {
  const known = ranges.map((r, i) => ({ r, i })).filter((x): x is { r: [number, number]; i: number } => !!x.r);
  if (known.length === 0) return null;
  const hit = known.find(({ r }) => value >= r[0] && value <= r[1]);
  if (hit) return hit.i;
  if (value < known[0].r[0]) return known[0].i;
  if (value > known[known.length - 1].r[1]) return known[known.length - 1].i;
  // Between two ranges (a gap in the guide): the next size up.
  return known.find(({ r }) => r[0] > value)?.i ?? known[known.length - 1].i;
}

/** The recommended gi size label, or null without a usable measurement or guide. */
export function giSizeFor(
  heightCm: number | string | null | undefined,
  weightKg: number | string | null | undefined,
  guide: ReadonlyArray<GiSizeRow>,
): string | null {
  const rows = [...guide].sort((a, b) => a.display_order - b.display_order);
  if (rows.length === 0) return null;
  const h = heightCm == null || heightCm === "" ? NaN : Number(heightCm);
  const w = weightKg == null || weightKg === "" ? NaN : Number(weightKg);
  const byHeight = Number.isFinite(h) ? fitIndex(rows.map((r) => parseRange(r.measurements.height)), h) : null;
  const byWeight = Number.isFinite(w) ? fitIndex(rows.map((r) => parseRange(r.measurements.weight)), w) : null;
  if (byHeight == null && byWeight == null) return null;
  return rows[Math.max(byHeight ?? -1, byWeight ?? -1)].size_label;
}

export interface GiSizeCount {
  size: string;
  members: number;
  activeNow: number;
}

export interface GiSizeSummary {
  sizes: GiSizeCount[];
  /** Adults with neither height nor weight on file. */
  unmeasured: number;
  /** Members under the adult age line - the guide has no kids' gi sizes. */
  kids: number;
}

/**
 * How many members (and how many active today) wear each size of the guide, every size listed
 * in guide order even when empty - so a stock plan sees the whole run.
 */
export function giSizeSummary(
  members: ReadonlyArray<{ id: string; height_cm?: number | string | null; weight_kg?: number | string | null; isKid: boolean }>,
  guide: ReadonlyArray<GiSizeRow>,
  activeNow: ReadonlySet<string>,
): GiSizeSummary {
  const ordered = [...guide].sort((a, b) => a.display_order - b.display_order);
  const counts = new Map(ordered.map((r) => [r.size_label, { size: r.size_label, members: 0, activeNow: 0 }]));
  let unmeasured = 0;
  let kids = 0;
  for (const m of members) {
    if (m.isKid) { kids += 1; continue; }
    const size = giSizeFor(m.height_cm, m.weight_kg, ordered);
    const c = size ? counts.get(size) : undefined;
    if (!c) { unmeasured += 1; continue; }
    c.members += 1;
    if (activeNow.has(m.id)) c.activeNow += 1;
  }
  return { sizes: [...counts.values()], unmeasured, kids };
}
