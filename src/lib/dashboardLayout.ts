/**
 * **Dashboard layout**: the order of the admin dashboard's cards and which are hidden, one per staff
 * account. Pure helpers only - saving and loading live in `src/services/dashboard/dashboardLayoutService.ts`.
 *
 * The search bar and the payments-waiting banner are not cards: they stay fixed at the top and
 * never appear here. A card keeps a fixed width and a phone stacks the same order.
 *
 * A layout holds today's **fixed** cards and the person's **built cards**:
 * a built card is only its choices - measure, period, show, filter - read back against the
 * measures (src/components/admin/measures/measures.ts) when it renders, so a choice that no longer
 * exists is shown as such rather than dropped here.
 *
 * Today's four number cards, Booking trend and Memberships & revenue are built cards too, under today's ids, saved with today's nearest choices and marked `asToday`: drawn exactly
 * as before until someone changes them with the Add card menu. Like today's other cards they are only
 * hidden, never removed, and they never count toward the twelve built cards.
 */

/** Today's cards, in today's order (the default layout). */
export const DASHBOARD_CARD_IDS = [
  "quick-actions",
  "kpi-members",
  "kpi-today-bookings",
  "kpi-monthly-bookings",
  "kpi-active-memberships",
  "booking-trend",
  "todays-bookings",
  "recent-sessions",
  "recent-payments",
  "memberships-revenue",
  "new-members",
  "activity",
  // Last, so a saved layout that predates it still reads as today's order.
  "app-problems",
] as const;

export type DashboardCardId = (typeof DASHBOARD_CARD_IDS)[number];

/** Today's cards that are built cards, in today's order. */
export const REBUILT_CARD_IDS = [
  "kpi-members",
  "kpi-today-bookings",
  "kpi-monthly-bookings",
  "kpi-active-memberships",
  "booking-trend",
  "memberships-revenue",
] as const satisfies readonly DashboardCardId[];

export type RebuiltCardId = (typeof REBUILT_CARD_IDS)[number];

/** Today's cards that keep their own code: hideable and movable only. */
export type FixedCardId = Exclude<DashboardCardId, RebuiltCardId>;

const REBUILT_ID_SET = new Set<string>(REBUILT_CARD_IDS);

export const isRebuiltCardId = (id: string): id is RebuiltCardId => REBUILT_ID_SET.has(id);

/** A built card's id: `built-` and a random part, made when the card is added. */
export type BuiltCardId = `built-${string}`;

/** Any card in a layout: one of today's, or a built card. */
export type LayoutCardId = DashboardCardId | BuiltCardId;

/** One of today's cards in a layout. */
export interface FixedLayoutEntry {
  kind: "fixed";
  id: FixedCardId;
  hidden: boolean;
}

/**
 * What a built card was saved with: every value picked from a list in the Add card menu.
 * Kept as plain strings, so a saved card whose measure or show was later removed still reads back
 * and can say so instead of disappearing.
 */
export interface BuiltCardSpec {
  /** The measure keys, 1 to 3 (more than one only on a line chart of one unit). */
  measures: string[];
  /** A `MeasurePeriod`; null for a measure with no period. */
  period: string | null;
  /** A Custom period's dates. */
  from?: string;
  to?: string;
  /** How it is shown: `number`, … */
  show: string;
  /** The grouping of a chart by group (class, package, …); null when it has none. */
  groupBy?: string | null;
  /** The page filters chosen (`{ source: "merch" }`); empty = none. */
  filter: Record<string, string>;
}

export interface BuiltLayoutEntry extends BuiltCardSpec {
  kind: "built";
  /** `built-…`, or the id of the card of today's it was rebuilt from. */
  id: BuiltCardId | RebuiltCardId;
  hidden: boolean;
  /** One of today's six, still drawn exactly as today's card (until changed in the Add card menu). */
  asToday?: true;
}

/**
 * Today's settings of the six rebuilt cards: the measure, period and show nearest to what each card
 * counts today, which the Add card menu opens on. The card itself is drawn as today's until changed.
 */
export const REBUILT_CARD_SPECS: Record<RebuiltCardId, BuiltCardSpec> = {
  "kpi-members": { measures: ["members_total"], period: "all", show: "number", groupBy: null, filter: {} },
  "kpi-today-bookings": { measures: ["bookings_today"], period: null, show: "number", groupBy: null, filter: {} },
  "kpi-monthly-bookings": { measures: ["bookings"], period: "month", show: "number", groupBy: null, filter: {} },
  "kpi-active-memberships": { measures: ["members_active"], period: "day", show: "number", groupBy: null, filter: {} },
  "booking-trend": { measures: ["bookings"], period: "last_7_days", show: "line", groupBy: null, filter: {} },
  "memberships-revenue": { measures: ["revenue"], period: "month", show: "bars", groupBy: "package", filter: {} },
};

/** The rebuilt card of today's, as the default layout holds it. */
export const rebuiltCardEntry = (id: RebuiltCardId, hidden = false): BuiltLayoutEntry => ({
  kind: "built",
  id,
  hidden,
  asToday: true,
  ...copySpec(REBUILT_CARD_SPECS[id]),
});

/** The card is one of today's six, still drawn as today's. */
export const isDrawnAsToday = (entry: DashboardLayoutEntry): entry is BuiltLayoutEntry & { id: RebuiltCardId } =>
  entry.kind === "built" && entry.asToday === true && isRebuiltCardId(entry.id);

/** One of today's cards as it was: a fixed card, or one of the six still drawn as today's. */
export const isTodayCard = (entry: DashboardLayoutEntry): entry is FixedLayoutEntry | (BuiltLayoutEntry & { id: RebuiltCardId }) =>
  entry.kind === "fixed" || isDrawnAsToday(entry);

/** One of today's six that was changed with the Add card menu (it can go back to the standard card). */
export const isChangedTodayCard = (entry: DashboardLayoutEntry): entry is BuiltLayoutEntry & { id: RebuiltCardId } =>
  entry.kind === "built" && isRebuiltCardId(entry.id) && !isDrawnAsToday(entry);

/** A card someone added (the bin): today's cards, the six rebuilt ones included, are only hidden. */
export const isRemovableCard = (entry: DashboardLayoutEntry): entry is BuiltLayoutEntry & { id: BuiltCardId } =>
  entry.kind === "built" && !isRebuiltCardId(entry.id);

/** One card in a layout. */
export type DashboardLayoutEntry = FixedLayoutEntry | BuiltLayoutEntry;

/** The most built cards one person keeps - each loads its own data. Ready-made cards count too. */
export const MAX_BUILT_CARDS = 12;

/** The sentence that refuses one more. */
export const BUILT_CARD_LIMIT_LINE = `You already have ${MAX_BUILT_CARDS} built cards, the most a dashboard holds. Remove one to add another.`;

/** A card's fixed width in the card grid: a quarter (the number cards), half, or the full row. */
export type DashboardCardWidth = "quarter" | "half" | "full";

const CARD_WIDTH: Record<DashboardCardId, DashboardCardWidth> = {
  "quick-actions": "full",
  "kpi-members": "quarter",
  "kpi-today-bookings": "quarter",
  "kpi-monthly-bookings": "quarter",
  "kpi-active-memberships": "quarter",
  "booking-trend": "full",
  "todays-bookings": "half",
  "recent-sessions": "half",
  "recent-payments": "half",
  "memberships-revenue": "half",
  "new-members": "half",
  activity: "half",
  "app-problems": "half",
};

export function dashboardCardWidth(id: DashboardCardId): DashboardCardWidth {
  return CARD_WIDTH[id];
}

/** A built card's width follows its show: a number sits like today's number cards, anything drawn takes half. */
const BUILT_SHOW_WIDTH: Record<string, DashboardCardWidth> = {
  number: "quarter",
  number_change: "quarter",
};

/** Any card's fixed width in the grid; a rebuilt card keeps today's while it is drawn as today's. */
export function layoutEntryWidth(entry: DashboardLayoutEntry): DashboardCardWidth {
  if (isTodayCard(entry)) return CARD_WIDTH[entry.id];
  return BUILT_SHOW_WIDTH[entry.show] ?? "half";
}

/** A card's name in the edit controls ("Hide Activity log", "Move Total members up"). */
const CARD_LABELS: Record<DashboardCardId, string> = {
  "quick-actions": "Quick actions",
  "kpi-members": "Total members",
  "kpi-today-bookings": "Today's bookings number",
  "kpi-monthly-bookings": "Monthly bookings",
  "kpi-active-memberships": "Active memberships",
  "booking-trend": "Booking trend",
  "todays-bookings": "Today's bookings list",
  "recent-sessions": "Recent sessions",
  "recent-payments": "Recent payments",
  "memberships-revenue": "Memberships & revenue",
  "new-members": "New members",
  activity: "Activity log",
  "app-problems": "App problems",
};

export function dashboardCardLabel(id: DashboardCardId): string {
  return CARD_LABELS[id];
}

/**
 * Every Help anchor (`data-help`) each card can draw - the rows of a list that is empty today
 * included - so a walkthrough step over a card the viewer hid says the card is hidden rather than "not on the screen".
 */
export const DASHBOARD_CARD_HELP_PARTS: Record<DashboardCardId, readonly string[]> = {
  "quick-actions": [
    "dashboard-quick-actions", "dashboard-customize", "dashboard-quick-action-list", "dashboard-quick-action",
    "dashboard-qa-count", "dashboard-qa-options", "dashboard-qa-option", "dashboard-qa-reset", "dashboard-qa-save",
  ],
  "kpi-members": [],
  "kpi-today-bookings": [],
  "kpi-monthly-bookings": [],
  "kpi-active-memberships": [],
  "booking-trend": ["dashboard-trend", "dashboard-trend-report"],
  "todays-bookings": ["dashboard-today", "dashboard-all-bookings", "dashboard-today-list", "dashboard-today-row"],
  "recent-sessions": [
    "dashboard-sessions", "dashboard-sessions-recap", "dashboard-sessions-report", "dashboard-sessions-list", "dashboard-sessions-row",
  ],
  "recent-payments": ["dashboard-payments", "dashboard-all-payments", "dashboard-payment-row"],
  "memberships-revenue": ["dashboard-memberships", "dashboard-revenue", "dashboard-plan-legend", "dashboard-plan-item"],
  "new-members": ["dashboard-new-members", "dashboard-all-members", "dashboard-new-member-list", "dashboard-new-member-row"],
  activity: ["dashboard-activity", "dashboard-all-activity", "dashboard-activity-row"],
  "app-problems": [
    "dashboard-app-problems", "dashboard-app-problems-all", "dashboard-app-problems-headline", "dashboard-app-problems-top",
    "dashboard-app-problems-row",
  ],
};

/** The number cards' shared Help anchor (the four numbers as one part of the tour). */
export const DASHBOARD_KPIS_HELP_PART = "dashboard-kpis";

/** Today's card `id` as a layout entry: one of the six rebuilt cards drawn as today's, or a fixed card. */
const todayEntry = (id: DashboardCardId, hidden = false): DashboardLayoutEntry =>
  isRebuiltCardId(id) ? rebuiltCardEntry(id, hidden) : { kind: "fixed", id, hidden };

export const DEFAULT_DASHBOARD_LAYOUT: readonly DashboardLayoutEntry[] = DASHBOARD_CARD_IDS.map((id) => todayEntry(id));

const CARD_ID_SET = new Set<string>(DASHBOARD_CARD_IDS);

export const isBuiltCardId = (id: string): id is BuiltCardId => /^built-[A-Za-z0-9_-]{1,40}$/.test(id);

/** A fresh built card id. */
export const newBuiltCardId = (): BuiltCardId => `built-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;

/** A copy of a built card's choices, with only the fields a built card has. */
function copySpec(spec: BuiltCardSpec): BuiltCardSpec {
  const copy: BuiltCardSpec = {
    measures: [...spec.measures],
    period: spec.period,
    show: spec.show,
    groupBy: spec.groupBy ?? null,
    filter: { ...spec.filter },
  };
  if (spec.from) copy.from = spec.from;
  if (spec.to) copy.to = spec.to;
  return copy;
}

/**
 * Every card once: unknown and repeated cards dropped, today's cards the layout never saw added at the
 * end. One of today's six saved as a fixed card reads as its rebuilt
 * card drawn as today's, in its place and with its hidden state.
 */
export function normalizeDashboardLayout(entries: readonly DashboardLayoutEntry[]): DashboardLayoutEntry[] {
  const seen = new Set<string>();
  const normalized: DashboardLayoutEntry[] = [];
  let built = 0;
  for (const entry of entries) {
    if (seen.has(entry.id)) continue;
    const hidden = entry.hidden === true;
    if (entry.kind === "built") {
      if (isRebuiltCardId(entry.id)) {
        seen.add(entry.id);
        normalized.push(entry.asToday ? rebuiltCardEntry(entry.id, hidden) : { kind: "built", id: entry.id, hidden, ...copySpec(entry) });
        continue;
      }
      if (!isBuiltCardId(entry.id) || built >= MAX_BUILT_CARDS) continue;
      built += 1;
      seen.add(entry.id);
      normalized.push({ kind: "built", id: entry.id, hidden, ...copySpec(entry) });
      continue;
    }
    if (!CARD_ID_SET.has(entry.id)) continue;
    seen.add(entry.id);
    normalized.push(todayEntry(entry.id, hidden));
  }
  for (const id of DASHBOARD_CARD_IDS) {
    if (!seen.has(id)) normalized.push(todayEntry(id));
  }
  return normalized;
}

const isPlainObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** A saved card's choices have the shape of a built card: 1 to 3 measure keys, a show, and a period or none. */
const readableSpec = (measures: unknown, period: unknown, show: unknown): boolean =>
  Array.isArray(measures) &&
  measures.length >= 1 &&
  measures.length <= 3 &&
  measures.every((m) => typeof m === "string") &&
  typeof show === "string" &&
  (period === null || typeof period === "string");

/** A saved built card, or null when the entry is not one (its values are checked against the measures when it renders). */
function parseBuiltEntry(raw: Record<string, unknown>): BuiltLayoutEntry | null {
  const { id, hidden, measures, period, from, to, show, groupBy, filter, asToday } = raw;
  if (typeof id !== "string" || !(isBuiltCardId(id) || isRebuiltCardId(id))) return null;
  // One of today's six that cannot be read keeps its place and hidden state, as the standard card.
  if (isRebuiltCardId(id) && (asToday === true || !readableSpec(measures, period, show))) return rebuiltCardEntry(id, hidden === true);
  if (!readableSpec(measures, period, show)) return null;
  const entry: BuiltLayoutEntry = {
    kind: "built",
    id,
    hidden: hidden === true,
    measures: measures as string[],
    period: period as string | null,
    show: show as string,
    groupBy: typeof groupBy === "string" ? groupBy : null,
    filter: isPlainObject(filter)
      ? Object.fromEntries(Object.entries(filter).filter((pair): pair is [string, string] => typeof pair[1] === "string"))
      : {},
  };
  if (typeof from === "string" && YMD.test(from)) entry.from = from;
  if (typeof to === "string" && YMD.test(to)) entry.to = to;
  return entry;
}

/** The `cards` column as saved. `null` (no row, or reset to the default) reads as `null`. */
export function parseStoredLayout(cards: unknown): DashboardLayoutEntry[] | null {
  if (cards == null) return null;
  const list = Array.isArray(cards) ? cards : [];
  const entries = list.flatMap((raw): DashboardLayoutEntry[] => {
    if (!isPlainObject(raw)) return [];
    if (raw.kind === "built") {
      const built = parseBuiltEntry(raw);
      return built ? [built] : [];
    }
    const { id, hidden } = raw as { id?: unknown; hidden?: unknown };
    return typeof id === "string" && CARD_ID_SET.has(id) ? [todayEntry(id as DashboardCardId, hidden === true)] : [];
  });
  return normalizeDashboardLayout(entries);
}

/**
 * The default layout as one person starts from it: the admin's saved default
 * (`dashboard_default_layout`), or today's page when there is none. It is what a person with no
 * layout of their own sees and what Reset to default brings back.
 *
 * The admin's built cards from pages this person may not open (`offered`) are left out: the
 * default is not their own layout, so it should not hand them cards they never see, saved unseen in
 * their twelve. One of today's six changed onto such a page is the standard card for them, in its place.
 */
export function defaultLayoutFor(
  defaultLayout: readonly DashboardLayoutEntry[] | null,
  offered: (entry: BuiltLayoutEntry) => boolean,
): readonly DashboardLayoutEntry[] {
  if (!defaultLayout) return DEFAULT_DASHBOARD_LAYOUT;
  return defaultLayout.flatMap((entry): DashboardLayoutEntry[] => {
    if (isTodayCard(entry) || offered(entry)) return [entry];
    return isChangedTodayCard(entry) ? [rebuiltCardEntry(entry.id, entry.hidden)] : [];
  });
}

/** The built cards counting toward the twelve: the ones someone added, never today's six. */
export const builtCardCount = (entries: readonly DashboardLayoutEntry[]) => entries.filter(isRemovableCard).length;

/** Adds a built card at the end; null when the person already has the most built cards. */
export function addBuiltCard(
  entries: readonly DashboardLayoutEntry[],
  spec: BuiltCardSpec,
  id: BuiltCardId = newBuiltCardId(),
): DashboardLayoutEntry[] | null {
  if (builtCardCount(entries) >= MAX_BUILT_CARDS) return null;
  return [...entries.map((entry) => ({ ...entry })), { kind: "built", id, hidden: false, ...copySpec(spec) }];
}

/**
 * A built card's choices changed in place: same id, same position, same hidden state. One of today's
 * six is then drawn from its new choices, no longer as today's.
 */
export function replaceBuiltCard(entries: readonly DashboardLayoutEntry[], id: BuiltLayoutEntry["id"], spec: BuiltCardSpec): DashboardLayoutEntry[] {
  return entries.map((entry) =>
    entry.kind === "built" && entry.id === id ? { kind: "built", id, hidden: entry.hidden, ...copySpec(spec) } : { ...entry },
  );
}

/** One of today's six changed earlier goes back to the standard card, in its place, keeping its hidden state. */
export function restoreTodayCard(entries: readonly DashboardLayoutEntry[], id: RebuiltCardId): DashboardLayoutEntry[] {
  return entries.map((entry) => (entry.id === id && entry.kind === "built" ? rebuiltCardEntry(id, entry.hidden) : { ...entry }));
}

/** Removes a built card someone added (today's cards, the six rebuilt ones included, are only hidden). */
export function removeBuiltCard(entries: readonly DashboardLayoutEntry[], id: BuiltLayoutEntry["id"]): DashboardLayoutEntry[] {
  return entries.filter((entry) => !(isRemovableCard(entry) && entry.id === id)).map((entry) => ({ ...entry }));
}

/**
 * The cards are today's, in today's order (hidden cards ignored), the six rebuilt ones still drawn as
 * today's. The page then keeps today's two-column arrangement, so a dashboard nobody reordered or
 * changed looks exactly as before.
 */
export function isDefaultOrder(entries: readonly DashboardLayoutEntry[]): boolean {
  return (
    entries.length === DASHBOARD_CARD_IDS.length &&
    entries.every((entry, i) => entry.id === DASHBOARD_CARD_IDS[i] && isTodayCard(entry))
  );
}

export function toggleDashboardCard(entries: readonly DashboardLayoutEntry[], id: LayoutCardId): DashboardLayoutEntry[] {
  return entries.map((entry) => (entry.id === id ? { ...entry, hidden: !entry.hidden } : { ...entry }));
}

/**
 * Up/down arrows (a phone): swaps the card with its neighbour among the cards this person is
 * `offered` (a moderator without Sessions never sees Recent sessions, so an arrow steps over it).
 */
export function moveDashboardCard(
  entries: readonly DashboardLayoutEntry[],
  id: LayoutCardId,
  direction: "up" | "down",
  offered: ReadonlySet<LayoutCardId> = new Set(entries.map((entry) => entry.id)),
): DashboardLayoutEntry[] {
  const next = entries.map((entry) => ({ ...entry }));
  const positions = next.flatMap((entry, i) => (offered.has(entry.id) ? [i] : []));
  const at = positions.findIndex((i) => next[i].id === id);
  const neighbour = positions[direction === "up" ? at - 1 : at + 1];
  if (at < 0 || neighbour === undefined) return next;
  const from = positions[at];
  [next[from], next[neighbour]] = [next[neighbour], next[from]];
  return next;
}

/** Drag and drop (a computer): the dragged card takes the place of the card it was dropped on. */
export function reorderDashboardCard(
  entries: readonly DashboardLayoutEntry[],
  draggedId: LayoutCardId,
  targetId: LayoutCardId,
): DashboardLayoutEntry[] {
  const next = entries.map((entry) => ({ ...entry }));
  const from = next.findIndex((entry) => entry.id === draggedId);
  const to = next.findIndex((entry) => entry.id === targetId);
  if (from < 0 || to < 0 || from === to) return next;
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}
