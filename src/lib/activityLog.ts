/**
 * The Activity Log's tabs and who may open them.
 *
 * Every `activity_logs` row carries a `category` (= its tab), written by the database. Booking events (`booking_events`) are their own
 * kind; App Problems (`app_failures`) is its own tab, admins only.
 *
 * Who reads what is decided in the database (RLS: `moderator_can_read_activity`); the page
 * only offers a moderator the tabs their grants open, from the same mapping.
 */

/** An `activity_logs.category` value. */
export type ActivityCategory = "members" | "payments" | "coaches" | "schedule" | "website" | "staff";

/** A kind of entry: a category, or a booking event. */
export type ActivityKind = ActivityCategory | "bookings";

export type ActivityTab = "all" | ActivityKind | "problems";

export const ACTIVITY_KINDS: ActivityKind[] = ["members", "payments", "bookings", "coaches", "schedule", "website", "staff"];

export const ACTIVITY_KIND_LABELS: Record<ActivityKind, string> = {
  members: "Members",
  payments: "Payments",
  bookings: "Bookings",
  coaches: "Coaches",
  schedule: "Schedule & Classes",
  website: "Website",
  staff: "Staff",
};

export const ACTIVITY_LOGS_PATH = "/admin/settings/logs";

/**
 * The admin pages whose grant opens a category to a moderator - the mirror of
 * `activity_category_admin_paths` in the database.
 * Merch rows of Payments follow the Merch Orders grant; `staff` opens to nobody.
 */
export const ACTIVITY_CATEGORY_PATHS: Record<ActivityCategory, readonly string[]> = {
  members: ["/admin/members"],
  payments: ["/admin/memberships/payments", "/admin/merch/orders"],
  coaches: ["/admin/coaches"],
  schedule: ["/admin/classes/schedule", "/admin/classes/list"],
  website: [
    "/admin/content/homepage",
    "/admin/content/pages",
    "/admin/content/testimonials",
    "/admin/content/gallery",
    "/admin/content/faqs",
    "/admin/content/partnership",
    "/admin/news",
  ],
  staff: [],
};

/** Booking events follow the Bookings grant (the `booking_events` read policy). */
export const BOOKING_EVENTS_PATH = "/admin/bookings";

/** Merch order steps (`shop_order_events`) follow the Merch Orders grant. */
export const MERCH_ORDERS_PATH = "/admin/merch/orders";

export interface ActivityViewer {
  isAdmin: boolean;
  isModerator: boolean;
  permissions: readonly string[];
}

/** The kinds a viewer may see. An admin: all. A moderator: the ones their page grants open. */
export function visibleActivityKinds(viewer: ActivityViewer): ActivityKind[] {
  if (viewer.isAdmin && !viewer.isModerator) return [...ACTIVITY_KINDS];
  if (!viewer.permissions.includes(ACTIVITY_LOGS_PATH)) return [];
  const holds = (path: string) => viewer.permissions.includes(path);
  return ACTIVITY_KINDS.filter((kind) =>
    kind === "bookings" ? holds(BOOKING_EVENTS_PATH) : ACTIVITY_CATEGORY_PATHS[kind].some(holds),
  );
}

/**
 * Whether the Payments tab shows merch order steps. The order tables' RLS also lets anyone read
 * their own orders, so a moderator without the Merch Orders grant would see only the steps of
 * what they bought: the page leaves merch out for them.
 */
export function seesMerchActivity(viewer: ActivityViewer): boolean {
  if (viewer.isAdmin && !viewer.isModerator) return true;
  return viewer.permissions.includes(ACTIVITY_LOGS_PATH) && viewer.permissions.includes(MERCH_ORDERS_PATH);
}

/** The tabs in order: All first, the kinds the viewer may see, App Problems for admins. */
export function visibleActivityTabs(viewer: ActivityViewer): ActivityTab[] {
  const kinds = visibleActivityKinds(viewer);
  const problems = viewer.isAdmin && !viewer.isModerator;
  return [...(kinds.length > 0 ? (["all"] as const) : []), ...kinds, ...(problems ? (["problems"] as const) : [])];
}

/** The tab a `?tab=` value opens, when the viewer may see it; otherwise the first one. */
export function initialActivityTab(requested: string | null, tabs: ActivityTab[]): ActivityTab {
  const match = tabs.find((tab) => tab === requested);
  return match ?? tabs[0] ?? "all";
}

/** Who did it, as the **By** column shows it. */
export type ActivityActor =
  | { kind: "person"; id: string; name: string; role: ActorRole }
  | { kind: "system" }
  | { kind: "not_recorded" };

export type ActorRole = "admin" | "moderator" | "coach" | "member";

export interface ActorInfo {
  name: string;
  role: ActorRole;
}

/**
 * The By value of an entry. `actorId` null: **System** (a cron or trigger with no person) - unless
 * the entry is history written before actors were recorded (`recorded` false): *Not recorded*.
 */
export function resolveActor(
  actorId: string | null,
  recorded: boolean,
  actors: ReadonlyMap<string, ActorInfo>,
): ActivityActor {
  if (!actorId) return recorded ? { kind: "system" } : { kind: "not_recorded" };
  const info = actors.get(actorId);
  return { kind: "person", id: actorId, name: info?.name || "Unknown account", role: info?.role ?? "member" };
}

const ROLE_WORDS: Partial<Record<ActorRole, string>> = { admin: "Admin", moderator: "Moderator", coach: "Coach" };

/** The By column as plain text (download, search): "Rina", "Budi (Coach)", "System", "Not recorded". */
export function actorText(actor: ActivityActor): string {
  if (actor.kind === "system") return "System";
  if (actor.kind === "not_recorded") return "Not recorded";
  const role = ROLE_WORDS[actor.role];
  return role ? `${actor.name} (${role})` : actor.name;
}

/** The numbers row of a tab: the total, then a count per action, most frequent first. */
export function actionCounts<T extends { action: string }>(
  rows: readonly T[],
  label: (action: string) => string,
  limit = 4,
): Array<{ label: string; value: number }> {
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row.action, (counts.get(row.action) ?? 0) + 1);
  const byLabel = new Map<string, number>();
  for (const [action, n] of counts) {
    const key = label(action).toUpperCase();
    byLabel.set(key, (byLabel.get(key) ?? 0) + n);
  }
  const top = [...byLabel.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([key, value]) => ({ label: key, value }));
  return [{ label: "TOTAL ENTRIES", value: rows.length }, ...top];
}

/** The numbers an entry's `details` carries for the Coaches tab. */
interface CoachEntry {
  action: string;
  details: unknown;
}

const detailOf = (details: unknown, key: string): unknown =>
  details && typeof details === "object" && !Array.isArray(details) ? (details as Record<string, unknown>)[key] : undefined;

/**
 * The Coaches tab's numbers row: check-ins, how many of them were late, check-outs,
 * and photos added (the photos, not the uploads: one upload of three photos counts three).
 */
export function coachActivityStats(rows: readonly CoachEntry[]): Array<{ label: string; value: number }> {
  let checkIns = 0;
  let late = 0;
  let checkOuts = 0;
  let photos = 0;
  for (const row of rows) {
    if (row.action === "coach_checked_in") {
      checkIns += 1;
      if (detailOf(row.details, "check_in_status") === "late") late += 1;
    } else if (row.action === "coach_checked_out") {
      checkOuts += 1;
    } else if (row.action === "session_photos_added") {
      const count = Number(detailOf(row.details, "photo_count"));
      photos += Number.isFinite(count) && count > 0 ? count : 1;
    }
  }
  return [
    { label: "CHECK-INS", value: checkIns },
    { label: "LATE", value: late },
    { label: "CHECK-OUTS", value: checkOuts },
    { label: "PHOTOS ADDED", value: photos },
  ];
}

/** An entry of the Payments tab: an invoice step or a merch order step. */
interface PaymentEntry {
  action: string;
  details: unknown;
  created_at: string;
}

/**
 * The Payments tab's numbers row: invoices whose newest step is a proof upload (still
 * waiting for verification), payments verified (at the desk too: a desk payment is verified on the
 * spot), payments denied, and merch orders (each order once, however many steps it has).
 */
export function paymentActivityStats(rows: readonly PaymentEntry[]): Array<{ label: string; value: number }> {
  const newestStep = new Map<string, { action: string; at: number }>();
  const orders = new Set<string>();
  let verified = 0;
  let denied = 0;
  for (const row of rows) {
    if (row.action.startsWith("merch_")) {
      const order = detailOf(row.details, "order_id");
      if (typeof order === "string") orders.add(order);
      continue;
    }
    if (row.action === "payment_verified" || row.action === "payment_recorded") verified += 1;
    else if (row.action === "payment_denied") denied += 1;
    const invoice = detailOf(row.details, "invoice_id");
    const at = new Date(row.created_at).getTime();
    if (typeof invoice !== "string" || Number.isNaN(at)) continue;
    const seen = newestStep.get(invoice);
    if (!seen || at >= seen.at) newestStep.set(invoice, { action: row.action, at });
  }
  const waiting = [...newestStep.values()].filter((step) => step.action === "invoice_proof_uploaded").length;
  return [
    { label: "INVOICES WAITING", value: waiting },
    { label: "VERIFIED", value: verified },
    { label: "DECLINED", value: denied },
    { label: "MERCH ORDERS", value: orders.size },
  ];
}
