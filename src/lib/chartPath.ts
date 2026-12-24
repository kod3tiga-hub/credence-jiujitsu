/**
 * SVG path builders for the line/area charts (member growth, booking trend).
 *
 * Shared by MemberGrowthChart.tsx and AdminDashboard.tsx; the optional Y clamp is the
 * dashboard's.
 */

export interface ChartPoint {
  x: number;
  y: number;
}

/**
 * Catmull-Rom → cubic bezier: a smooth curve passing through every data point.
 *
 * @param maxY When provided, control-point Y values are clamped to this value so
 *   the bezier cannot overshoot below the plot floor. Omit for unclamped output
 *   (the member-growth chart relies on a `clipPath` to hide overshoot instead).
 */
export function buildSmoothPath(pts: ChartPoint[], maxY?: number): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;

  const clampY = (y: number) => (maxY !== undefined ? Math.min(y, maxY) : y);

  let path = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const p0 = pts[Math.max(0, i - 2)];
    const p1 = pts[i - 1];
    const p2 = pts[i];
    const p3 = pts[Math.min(pts.length - 1, i + 1)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = clampY(p1.y + (p2.y - p0.y) / 6);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = clampY(p2.y - (p3.y - p1.y) / 6);
    path += ` C ${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }
  return path;
}

/**
 * Closed fill area: the smooth line, a vertical drop to `bottomY`, then a
 * horizontal close back to the first point.
 *
 * @param clampToBottom Clamp the curve's control points to `bottomY` (the
 *   dashboard's booking-trend behaviour). Defaults to false.
 */
export function buildFillPath(
  pts: ChartPoint[],
  bottomY: number,
  clampToBottom = false,
): string {
  if (pts.length === 0) return "";
  const last = pts[pts.length - 1];
  const line = buildSmoothPath(pts, clampToBottom ? bottomY : undefined);
  return `${line} L ${last.x.toFixed(1)},${bottomY.toFixed(1)} L ${pts[0].x.toFixed(1)},${bottomY.toFixed(1)} Z`;
}
