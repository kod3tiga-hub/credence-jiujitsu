/**
 * Row layout for homepage card grids (Classes / Coaches).
 *
 * A layout is a list of per-row column counts - `[4, 3]` renders the first four
 * cards on one row and the next three on a second row. `null` means "auto": one
 * flowing grid at the section's default column count.
 *
 * **A layout always describes exactly the cards that exist.** What is stored is
 * only the *shape*; `resolveRowLayout()` rebalances it against the live card
 * count on every render, so 7 classes always lay out as 7 cards - never with an
 * empty slot and never dropping one. The same helpers run in the public
 * components and in the admin arranger, so the editor shows what the page does.
 */

export type CardRowLayout = number[];

export const MIN_ROW_COLS = 1;
export const MAX_ROW_COLS = 6;
export const MAX_ROWS = 6;

/**
 * Coerce stored JSON into a usable layout. Returns `null` for "auto" so callers
 * can fall back to their own default grid.
 */
export function normalizeRowLayout(value: unknown): CardRowLayout | null {
  if (!Array.isArray(value)) return null;
  const rows = value
    .map((entry) => Math.round(Number(entry)))
    .filter((n) => Number.isFinite(n) && n >= MIN_ROW_COLS)
    .map((n) => Math.min(n, MAX_ROW_COLS))
    .slice(0, MAX_ROWS);
  return rows.length > 0 ? rows : null;
}

/** Total card slots a layout describes. */
export function rowLayoutTotal(layout: CardRowLayout | null): number {
  if (!layout) return 0;
  return layout.reduce((sum, cols) => sum + cols, 0);
}

/** Widest row in the layout - drives container width / responsive caps. */
export function rowLayoutMaxCols(layout: CardRowLayout | null, fallbackCols: number): number {
  if (!layout || layout.length === 0) return fallbackCols;
  return layout.reduce((max, cols) => Math.max(max, cols), MIN_ROW_COLS);
}

/** Fewest / most rows `total` cards can be split into within the column caps. */
export function minRowsFor(total: number): number {
  if (total <= 0) return 1;
  return Math.max(1, Math.ceil(total / MAX_ROW_COLS));
}

export function maxRowsFor(total: number): number {
  if (total <= 0) return 1;
  return Math.max(minRowsFor(total), Math.min(total, MAX_ROWS));
}

/** Split `total` cards as evenly as possible across `rows` rows (fuller rows first). */
export function evenRowLayout(total: number, rows: number): CardRowLayout {
  if (total <= 0) return [];
  const rowCount = Math.max(1, Math.min(rows, total));
  const base = Math.floor(total / rowCount);
  const extra = total % rowCount;
  return Array.from({ length: rowCount }, (_, i) => base + (i < extra ? 1 : 0));
}

/**
 * Reshape `layout` so it sums to exactly `total`, keeping its proportions as far
 * as the 1…{@link MAX_ROW_COLS} per-row caps allow.
 */
export function balanceRowLayout(layout: CardRowLayout | null, total: number): CardRowLayout {
  if (total <= 0) return [];
  if (!layout || layout.length === 0) return evenRowLayout(total, minRowsFor(total));

  const rowCount = Math.max(minRowsFor(total), Math.min(layout.length, maxRowsFor(total)));

  // Pad (repeating the last row) or trim the stored shape to the row count.
  const base: number[] = [];
  for (let i = 0; i < rowCount; i += 1) {
    base.push(layout[Math.min(i, layout.length - 1)]);
  }

  const baseTotal = base.reduce((sum, cols) => sum + cols, 0);
  if (baseTotal <= 0) return evenRowLayout(total, rowCount);

  // Largest-remainder apportionment of `total` over the stored proportions.
  const raw = base.map((cols) => (cols / baseTotal) * total);
  const next = raw.map((value) => Math.max(MIN_ROW_COLS, Math.min(MAX_ROW_COLS, Math.floor(value))));
  const order = raw
    .map((value, index) => ({ index, frac: value - Math.floor(value) }))
    .sort((a, b) => b.frac - a.frac || a.index - b.index)
    .map((entry) => entry.index);

  const sum = () => next.reduce((acc, cols) => acc + cols, 0);

  let guard = 0;
  let cursor = 0;
  while (sum() < total && guard < 200) {
    const index = order[cursor % order.length];
    if (next[index] < MAX_ROW_COLS) next[index] += 1;
    cursor += 1;
    guard += 1;
  }
  guard = 0;
  while (sum() > total && guard < 200) {
    // Trim from the fullest row so rows stay as even as the shape allows.
    let target = -1;
    for (let i = next.length - 1; i >= 0; i -= 1) {
      if (next[i] > MIN_ROW_COLS && (target === -1 || next[i] > next[target])) target = i;
    }
    if (target === -1) break;
    next[target] -= 1;
    guard += 1;
  }

  return sum() === total ? next : evenRowLayout(total, rowCount);
}

/**
 * The layout to actually render: `null` (auto grid) stays `null`, anything else
 * is rebalanced to the live card count.
 */
export function resolveRowLayout(stored: CardRowLayout | null, total: number): CardRowLayout | null {
  if (!stored) return null;
  if (total <= 0) return null;
  return balanceRowLayout(stored, total);
}

/**
 * Move one card between a row and its neighbour, keeping the total unchanged.
 * Returns `null` when the move isn't possible (so the caller can disable it).
 */
export function shiftRowCard(
  layout: CardRowLayout,
  rowIndex: number,
  delta: 1 | -1,
): CardRowLayout | null {
  if (rowIndex < 0 || rowIndex >= layout.length) return null;
  const neighbour = rowIndex + 1 < layout.length ? rowIndex + 1 : rowIndex - 1;
  if (neighbour < 0) return null;

  const next = [...layout];
  const from = delta === 1 ? neighbour : rowIndex;
  const to = delta === 1 ? rowIndex : neighbour;
  if (next[from] <= MIN_ROW_COLS) return null;
  if (next[to] >= MAX_ROW_COLS) return null;

  next[from] -= 1;
  next[to] += 1;
  return next;
}

/** Move one entry of a list to another index (returns the same ref if it's a no-op). */
export function moveInArray<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = [...list];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export type CardRow<T> = { cols: number; items: T[] };

/**
 * Split items into rows following the layout. Items beyond the layout keep
 * flowing at the last row's column count, so adding a card never drops it.
 */
export function chunkByRowLayout<T>(
  items: T[],
  layout: CardRowLayout | null,
  fallbackCols: number,
): CardRow<T>[] {
  const safeFallback = Math.max(MIN_ROW_COLS, Math.round(fallbackCols) || MIN_ROW_COLS);
  const plan = layout && layout.length > 0 ? layout : null;
  const rows: CardRow<T>[] = [];

  let index = 0;
  let rowIndex = 0;
  while (index < items.length) {
    const cols = plan ? plan[Math.min(rowIndex, plan.length - 1)] : safeFallback;
    rows.push({ cols, items: items.slice(index, index + cols) });
    index += cols;
    rowIndex += 1;
  }

  return rows;
}

/**
 *  Half-card track grid 
 *
 * Rows can hold different card counts, but every card must stay the **same
 * size**, and a shorter row must sit **centred** under a longer one:
 *
 * ```
 * ▢ ▢ ▢ ▢
 *  ▢ ▢ ▢
 * ```
 *
 * A plain `repeat(cols, 1fr)` per row can't do that - a 3-card row would simply
 * stretch to fill the width. So every row uses the *same* track count, laid out
 * at **half a card per track** (`2 × maxCards`): each card spans 2 tracks, and a
 * short row is preceded by a spacer of `maxCards − rowCards` tracks - exactly
 * half a card on each side. Because the tracks are uniform, so are the cards.
 */
export const CARD_TRACK_SPAN = 2;

/** Track count for a grid whose fullest row holds `maxCards` cards. */
export function rowGridTracks(maxCards: number): number {
  return Math.max(1, Math.round(maxCards) || 1) * CARD_TRACK_SPAN;
}

/** Leading spacer (in tracks) that centres a row of `rowCards` under `maxCards`. */
export function rowLeadTracks(rowCards: number, maxCards: number): number {
  return Math.max(0, Math.round(maxCards) - Math.round(rowCards));
}

/** Cards in the fullest row - the width every card is sized against. */
export function maxRowCards<T>(rows: CardRow<T>[]): number {
  return rows.reduce((max, row) => Math.max(max, row.items.length), 1);
}

/** "4 + 3" - human-readable summary of a layout. */
export function formatRowLayout(layout: CardRowLayout | null): string {
  if (!layout || layout.length === 0) return "Auto";
  return layout.join(" + ");
}

export function rowLayoutEquals(a: CardRowLayout | null, b: CardRowLayout | null): boolean {
  if (!a || !b) return a === b || (!a && !b);
  return a.length === b.length && a.every((cols, i) => cols === b[i]);
}
