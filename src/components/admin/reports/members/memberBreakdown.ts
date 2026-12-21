/**
 * Members grouped by one answer from the registration form (how they found us, where they
 * live) with the same four figures per group: how many members, how many have paid at least
 * once, how many hold a usable membership today, and what they have paid to date.
 * Pure; used by the Members report panels.
 */

/** Accepted payments of one member (adults by user id, children by member id). */
export interface MemberPaid {
  payments: number;
  total: number;
}

/** The "no answer" group - always listed last. */
export const UNKNOWN_KEY = "unknown";

export interface BreakdownRow {
  key: string;
  label: string;
  members: number;
  /** Share of all members in scope, 0–100. */
  share: number;
  /** The same group in the comparison period; null when there is none. */
  previous: number | null;
  /** Members with at least one accepted payment. */
  paid: number;
  paidRate: number | null;
  /** Members holding a usable membership today. */
  activeNow: number;
  activeRate: number | null;
  /** All accepted payments by these members, to date. */
  revenue: number;
}

export interface BreakdownSummary {
  rows: BreakdownRow[];
  total: BreakdownRow;
}

export interface BreakdownSpec<M> {
  /** The group of a member; UNKNOWN_KEY when they did not answer. */
  keyOf: (member: M) => string;
  labelOf: (key: string) => string;
  /** Tie-break between groups of the same size (lower first). */
  orderOf?: (key: string) => number;
}

const rate = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : null);

/**
 * One row per group that has a member in scope (or in the comparison period), biggest first,
 * UNKNOWN_KEY last; plus the total over all of them (label "All").
 */
export function memberBreakdown<M extends { id: string }>(
  members: ReadonlyArray<M>,
  spec: BreakdownSpec<M>,
  opts: {
    paidByMember: ReadonlyMap<string, MemberPaid>;
    activeNow: ReadonlySet<string>;
    previousMembers?: ReadonlyArray<M> | null;
    totalLabel?: string;
  },
): BreakdownSummary {
  type Acc = { members: number; previous: number; paid: number; activeNow: number; revenue: number };
  const empty = (): Acc => ({ members: 0, previous: 0, paid: 0, activeNow: 0, revenue: 0 });
  const byKey = new Map<string, Acc>();
  const total = empty();
  const bucket = (k: string) => {
    let acc = byKey.get(k);
    if (!acc) byKey.set(k, (acc = empty()));
    return acc;
  };

  for (const m of members) {
    const acc = bucket(spec.keyOf(m));
    const pay = opts.paidByMember.get(m.id);
    const paid = (pay?.payments ?? 0) > 0 ? 1 : 0;
    const active = opts.activeNow.has(m.id) ? 1 : 0;
    const money = pay?.total ?? 0;
    for (const a of [acc, total]) {
      a.members += 1;
      a.paid += paid;
      a.activeNow += active;
      a.revenue += money;
    }
  }
  const hasPrevious = !!opts.previousMembers;
  for (const m of opts.previousMembers ?? []) {
    bucket(spec.keyOf(m)).previous += 1;
    total.previous += 1;
  }

  const toRow = (key: string, a: Acc, label: string): BreakdownRow => ({
    key,
    label,
    members: a.members,
    share: rate(a.members, total.members) ?? 0,
    previous: hasPrevious ? a.previous : null,
    paid: a.paid,
    paidRate: rate(a.paid, a.members),
    activeNow: a.activeNow,
    activeRate: rate(a.activeNow, a.members),
    revenue: a.revenue,
  });

  const order = spec.orderOf ?? (() => 0);
  const rows = [...byKey.entries()]
    .map(([k, a]) => toRow(k, a, spec.labelOf(k)))
    .sort((a, b) =>
      Number(a.key === UNKNOWN_KEY) - Number(b.key === UNKNOWN_KEY)
      || b.members - a.members
      || order(a.key) - order(b.key)
      || a.label.localeCompare(b.label));

  return {
    rows,
    total: { ...toRow("all", total, opts.totalLabel ?? "All"), share: total.members > 0 ? 100 : 0 },
  };
}
