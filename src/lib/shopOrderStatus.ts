/**
 * Shop order vocabulary and rules - the single source for every order chip, filter and button in
 * the admin order inbox and the member's orders.
 *
 * The database decides every transition (`place_shop_order`, `submit_shop_order_proof`,
 * `verify_shop_order_payment`, `deny_shop_order_payment`, `mark_shop_order_ready`,
 * `mark_shop_order_picked_up`, `cancel_shop_order`, `extend_shop_order`, `record_shop_desk_sale`,
 * and the `expire_shop_orders` cron; the unpaid-order limit is in `place_shop_order`). These
 * helpers only mirror those rules so the screen offers the buttons the server will accept.
 *
 *   Transfer:  awaiting_payment proof► waiting_verification verify► ready_for_pickup ► picked_up
 *                    ▲                              │
 *                    └ deny (reason) ┘
 *   Desk:      reserved ► ready_for_pickup ► picked_up (paid: cash / QRIS / transfer)
 *   Exits:     cancelled · expired
 */

import type { StatusTone } from "@/lib/statusTone";

export const SHOP_ORDER_STATUSES = [
  "awaiting_payment",
  "waiting_verification",
  "reserved",
  "ready_for_pickup",
  "picked_up",
  "cancelled",
  "expired",
] as const;
export type ShopOrderStatus = (typeof SHOP_ORDER_STATUSES)[number];

export type ShopCheckoutMethod = "transfer" | "desk";
export type ShopPaidMethod = "cash" | "qris" | "transfer";

export interface ShopOrderStatusMeta {
  status: ShopOrderStatus;
  label: string;
  /** Colour = who acts next (`src/lib/statusTone.ts`), rendered by `StatusChip`. */
  tone: StatusTone;
}

const META: Record<ShopOrderStatus, ShopOrderStatusMeta> = {
  awaiting_payment: { status: "awaiting_payment", label: "Awaiting payment", tone: "info" },
  waiting_verification: { status: "waiting_verification", label: "Waiting for verification", tone: "warning" },
  reserved: { status: "reserved", label: "Reserved", tone: "warning" },
  ready_for_pickup: { status: "ready_for_pickup", label: "Ready for pickup", tone: "info" },
  picked_up: { status: "picked_up", label: "Picked up", tone: "success" },
  cancelled: { status: "cancelled", label: "Cancelled", tone: "error" },
  expired: { status: "expired", label: "Expired", tone: "error" },
};

export function toShopOrderStatus(status: string | null | undefined): ShopOrderStatus {
  return (SHOP_ORDER_STATUSES as readonly string[]).includes(status ?? "") ? (status as ShopOrderStatus) : "awaiting_payment";
}

export function shopOrderStatusMeta(status: string | null | undefined): ShopOrderStatusMeta {
  return META[toShopOrderStatus(status)];
}

export const SHOP_ORDER_STATUS_FILTER_OPTIONS: { value: "all" | ShopOrderStatus; label: string }[] = [
  { value: "all", label: "All Statuses" },
  ...SHOP_ORDER_STATUSES.map((s) => ({ value: s, label: META[s].label })),
];

export const SHOP_CHECKOUT_METHOD_LABELS: Record<ShopCheckoutMethod, string> = {
  transfer: "Bank transfer",
  desk: "Pay at the desk",
};

export const SHOP_PAID_METHOD_LABELS: Record<ShopPaidMethod, string> = {
  cash: "Cash",
  qris: "QRIS",
  transfer: "Bank transfer",
};

/** The fields of an order the rules below read. */
export interface ShopOrderRuleInput {
  status: string | null | undefined;
  checkoutMethod: ShopCheckoutMethod | string | null | undefined;
  expiresOn?: string | null;
}

/** The statuses of an order that is still open - and so still holds its stock. */
export const SHOP_OPEN_ORDER_STATUSES: readonly string[] = ["awaiting_payment", "waiting_verification", "reserved", "ready_for_pickup"];

/** Still asks something of someone (pay, verify, prepare, collect) and holds its stock. */
export const isOpenShopOrder = (status: string | null | undefined) => SHOP_OPEN_ORDER_STATUSES.includes(status ?? "");

/** The member may send a transfer proof (first time, or again after a denial). */
export const canSubmitShopProof = (status: string | null | undefined) => status === "awaiting_payment";

/** Staff may verify or deny the proof under review. */
export const canReviewShopProof = (status: string | null | undefined) => status === "waiting_verification";

/** Staff may mark a desk order ready for pickup. */
export const canMarkShopOrderReady = (status: string | null | undefined) => status === "reserved";

/** Staff may hand it over: a ready order, or a reserved desk order collected straight away. */
export const canMarkShopOrderPickedUp = (order: ShopOrderRuleInput) =>
  order.status === "ready_for_pickup" || (order.status === "reserved" && order.checkoutMethod === "desk");

/** A desk order is paid when handed over, so staff choose the method then. */
export const needsPaidMethodOnPickup = (order: ShopOrderRuleInput) => order.checkoutMethod === "desk";

/** The member may cancel a transfer order until it is verified, a desk order until collected. */
export const canMemberCancelShopOrder = (order: ShopOrderRuleInput) =>
  order.checkoutMethod === "transfer"
    ? ["awaiting_payment", "waiting_verification"].includes(order.status ?? "")
    : ["reserved", "ready_for_pickup"].includes(order.status ?? "");

/** Staff may cancel any open order (with a reason). */
export const canStaffCancelShopOrder = (status: string | null | undefined) => isOpenShopOrder(status);

/** Staff may move the deadline of an order that has one (no proof under review, not paid by transfer). */
export const canExtendShopOrder = (order: ShopOrderRuleInput) =>
  !!order.expiresOn && ["awaiting_payment", "reserved", "ready_for_pickup"].includes(order.status ?? "");

/**
 * The member still owes the money: a transfer order awaiting payment, or a desk order not yet
 * collected. `place_shop_order` refuses a new order while `shop_settings.max_unpaid_orders` of
 * these are open. A proof under review, a paid
 * transfer waiting for pickup and a desk sale (recorded paid) are not counted.
 */
export const isUnpaidShopOrder = (order: ShopOrderRuleInput) =>
  order.checkoutMethod === "transfer"
    ? order.status === "awaiting_payment"
    : order.checkoutMethod === "desk" && ["reserved", "ready_for_pickup"].includes(order.status ?? "");

/** Range and default of the Shop setting "How many unpaid orders one member can have at a time." */
export const SHOP_UNPAID_ORDER_LIMIT_MIN = 1;
export const SHOP_UNPAID_ORDER_LIMIT_MAX = 10;
export const SHOP_UNPAID_ORDER_LIMIT_DEFAULT = 2;

/** Ranges of the two expiry settings (the `shop_settings` CHECKs). */
export const SHOP_TRANSFER_EXPIRY_MAX = 30;
export const SHOP_DESK_EXPIRY_MAX = 60;

// Admin order inbox

/** The academy owns the next step: check a proof, or pack a desk order. */
export const isShopOrderStaffTurn = (status: string | null | undefined) =>
  status === "waiting_verification" || status === "reserved";

/**
 * Status filter of the inbox: one status, every open order, the orders where the academy acts
 * next (`staff_turn`, Ask's Merch orders waiting), or everything.
 */
export type ShopOrderFilter = "all" | "open" | "staff_turn" | ShopOrderStatus;

export const SHOP_ORDER_INBOX_FILTER_OPTIONS: { value: ShopOrderFilter; label: string }[] = [
  { value: "all", label: "All Statuses" },
  { value: "open", label: "Open orders" },
  { value: "staff_turn", label: "Waiting on the academy" },
  ...SHOP_ORDER_STATUSES.map((s) => ({ value: s, label: META[s].label })),
];

/** `?status=` on Merch Orders: any inbox filter value; anything else = all. */
export const shopOrderFilterFromUrl = (value: string | null): ShopOrderFilter =>
  SHOP_ORDER_INBOX_FILTER_OPTIONS.some((o) => o.value === value) ? (value as ShopOrderFilter) : "all";

export function matchesShopOrderFilter(status: string | null | undefined, filter: ShopOrderFilter): boolean {
  if (filter === "all") return true;
  if (filter === "open") return isOpenShopOrder(status);
  if (filter === "staff_turn") return isShopOrderStaffTurn(status);
  return status === filter;
}

const DAY_MS = 86_400_000;
const ymdDays = (ymd: string) => Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, Number(ymd.slice(8, 10))) / DAY_MS;

/**
 * The deadline of an open order, as the inbox writes it: a transfer order must be paid, a desk
 * order collected, by `expiresOn` (its last day - the expiry job closes it the day after).
 * `daysLeft` 0 = today is the last day. Null when the order has no deadline.
 */
export function shopOrderDeadline(
  order: ShopOrderRuleInput,
  todayYmd: string,
): { kind: "pay" | "collect"; date: string; daysLeft: number } | null {
  if (!order.expiresOn || !canExtendShopOrder(order)) return null;
  const date = order.expiresOn.slice(0, 10);
  return {
    kind: order.status === "awaiting_payment" ? "pay" : "collect",
    date,
    daysLeft: Math.round(ymdDays(date) - ymdDays(todayYmd)),
  };
}

/** "Last day today", "1 day left", "4 days left" - or "Past its deadline" before the job closes it. */
export function shopDeadlineLeftLabel(daysLeft: number): string {
  if (daysLeft < 0) return "Past its deadline";
  if (daysLeft === 0) return "Last day today";
  return `${daysLeft} day${daysLeft === 1 ? "" : "s"} left`;
}

/** The step names of the order timeline (`shop_order_events.event`). */
export const SHOP_ORDER_EVENT_LABELS: Record<string, string> = {
  placed: "Order placed",
  proof_submitted: "Payment proof sent",
  verified: "Payment verified",
  denied: "Payment denied",
  ready: "Ready for pickup",
  picked_up: "Picked up",
  cancelled: "Cancelled",
  expired: "Expired",
  extended: "Deadline extended",
  note: "Note",
};

export const shopOrderEventLabel = (event: string) => SHOP_ORDER_EVENT_LABELS[event] ?? event;

/** An order line as stored; a bundle's picked items are child lines (`parentLineId`). */
export interface ShopOrderLineInput {
  id: string;
  parentLineId: string | null;
}

/** Top-level lines in order, each with its bundle items underneath. */
export function groupShopOrderLines<L extends ShopOrderLineInput>(lines: L[]): { line: L; items: L[] }[] {
  const children = new Map<string, L[]>();
  for (const line of lines) {
    if (!line.parentLineId) continue;
    children.set(line.parentLineId, [...(children.get(line.parentLineId) ?? []), line]);
  }
  return lines.filter((l) => !l.parentLineId).map((line) => ({ line, items: children.get(line.id) ?? [] }));
}

/** Limits the functions enforce. */
export const SHOP_MAX_QUANTITY = 99;
export const SHOP_MAX_ORDER_LINES = 30;
export const SHOP_MAX_EXTEND_DAYS = 30;

/**
 * The wording the order functions raise. Each one is written for the person who sees it, so the
 * screen shows it as it is; anything else becomes a generic line.
 */
export const SERVER_SHOP_ORDER_MESSAGES = [
  "Not enough stock left for one of the items in your cart.",
  "Your cart is empty.",
  "An order can hold at most 30 items.",
  "This item is no longer for sale.",
  "Choose a quantity between 1 and 99.",
  "This bundle has changed. Pick its items again.",
  "Pick an option for every item in the bundle.",
  "Your session has expired. Please sign in again.",
  "Only members and coaches can order from the shop.",
  "Choose how you will pay.",
  "Order not found.",
  "This order is not waiting for a payment proof.",
  "Attach the payment proof file.",
  "Not permitted: you need admin access, or a sub-admin grant covering merch orders.",
  "This payment has already been processed.",
  "A reason of at least 5 characters is required.",
  "Only a reserved order can be marked ready for pickup.",
  "This order is not ready to be picked up.",
  "Choose how the order was paid.",
  "Only an open order can be cancelled.",
  "This order can no longer be cancelled. Contact the academy.",
  "Choose between 1 and 30 extra days.",
  "This order has no deadline to extend.",
  "Choose the member, or enter the walk-in buyer's name.",
  "You already have the most unpaid orders allowed. Pay for or cancel one before placing another.",
  // request_shop_stock_notice() ("Notify me").
  "This option is in stock. You can order it now.",
  // The reason picked for a staff cancel or denial (pick_cancel_reason).
  "That reason is no longer on the list. Pick another reason.",
  "Keep the reason to 80 characters.",
  "Keep the note to 500 characters.",
] as const;

const OUT_OF_STOCK = SERVER_SHOP_ORDER_MESSAGES[0];

const errorText = (error: unknown, key: "message" | "details") =>
  error && typeof error === "object" && key in error ? String((error as Record<string, unknown>)[key] ?? "") : "";

export function shopOrderErrorMessage(error: unknown, fallback: string): string {
  const message = errorText(error, "message");
  // The longest match wins, in case one message ever begins with a shorter one.
  const matches = (SERVER_SHOP_ORDER_MESSAGES as readonly string[]).filter((m) => message.includes(m));
  return matches.sort((a, b) => b.length - a.length)[0] ?? fallback;
}

/** The variant that ran out, when placing an order failed on stock (the RAISE's DETAIL), so the cart can mark its line. */
export function outOfStockVariantId(error: unknown): string | null {
  if (!errorText(error, "message").includes(OUT_OF_STOCK)) return null;
  return errorText(error, "details").trim() || null;
}

// Member shop

/** Open statuses in the order the member should act on them. */
const MEMBER_URGENCY: readonly ShopOrderStatus[] = ["ready_for_pickup", "awaiting_payment", "reserved", "waiting_verification"];

/** The shop's "My orders" line: "1 ready for pickup · 1 awaiting payment", or a quiet line when nothing is open. */
export function shopOrdersHint(orders: { status: string | null | undefined }[]): string {
  if (!orders.length) return "No orders yet";
  const parts = MEMBER_URGENCY.map((status) => {
    const n = orders.filter((o) => o.status === status).length;
    return n ? `${n} ${META[status].label.toLowerCase()}` : "";
  }).filter(Boolean);
  if (parts.length) return parts.join(" · ");
  return `${orders.length} ${orders.length === 1 ? "order" : "orders"} · none open`;
}

/** How many unpaid orders the member has open - checked against `max_unpaid_orders` before checkout. */
export const countUnpaidShopOrders = (orders: ShopOrderRuleInput[]) => orders.filter(isUnpaidShopOrder).length;

// Home

/** Home's "My orders" row (phone) and "Open orders" tile (desktop). */
export interface MemberOpenOrdersSummary {
  /** How many orders are open. */
  count: number;
  /** The status of the order the member should look at first - the chip. */
  urgent: ShopOrderStatusMeta;
  /** The only open order, so the row opens it straight away; null when several are open. */
  onlyId: string | null;
}

/**
 * What Home says about the member's orders: the most urgent open status - ready for
 * pickup, then awaiting payment (their turn), before the academy's - and how many are open.
 * Null when none is open: Home then shows no orders row at all.
 */
export function memberOpenOrdersSummary(orders: { id: string; status: string | null | undefined }[]): MemberOpenOrdersSummary | null {
  const open = orders.filter((o) => isOpenShopOrder(o.status));
  if (!open.length) return null;
  const urgent = MEMBER_URGENCY.find((status) => open.some((o) => o.status === status)) ?? toShopOrderStatus(open[0].status);
  return { count: open.length, urgent: META[urgent], onlyId: open.length === 1 ? open[0].id : null };
}

// Member order page

/** A timeline row as stored, with whether the member made the step themselves. */
export interface MemberShopOrderEventInput {
  event: string;
  note: string | null;
  byMe: boolean;
}

/**
 * A timeline step as the member reads it: the step and, when it tells them something, a line
 * under it (a denial reason, the academy's cancel reason, the new deadline, how it was paid).
 * The proof reference and a staff `note` are the academy's own - null hides the row.
 */
export function memberShopEventLine(
  e: MemberShopOrderEventInput,
  checkoutMethod: ShopCheckoutMethod | string,
): { label: string; detail: string | null } | null {
  switch (e.event) {
    case "placed":
      return e.note === "Desk sale" ? { label: "Bought at the desk", detail: null } : { label: "Order placed", detail: null };
    case "proof_submitted":
      return { label: e.byMe ? "You sent the payment proof" : "Payment proof sent", detail: null };
    case "verified":
      return { label: "Payment verified", detail: null };
    case "denied":
      return { label: "Payment proof not accepted", detail: e.note };
    case "ready":
      return { label: "Ready for pickup", detail: null };
    case "picked_up": {
      const paid = /^Paid: (\w+)$/.exec(e.note ?? "")?.[1];
      return {
        label: "Picked up",
        detail: paid ? `Paid by ${SHOP_PAID_METHOD_LABELS[paid as ShopPaidMethod] ?? paid}` : null,
      };
    }
    case "cancelled":
      return e.byMe ? { label: "You cancelled the order", detail: null } : { label: "Cancelled by the academy", detail: e.note };
    case "expired":
      return {
        label: "Expired",
        detail: checkoutMethod === "desk" ? "It was not collected before the deadline." : "No payment arrived before the deadline.",
      };
    case "extended":
      return { label: "Deadline extended", detail: e.note };
    default:
      return null;
  }
}

/** The fields of an order the next-step sentence reads. */
export interface MemberShopOrderNextInput extends ShopOrderRuleInput {
  totalAmount: number;
}

/**
 * What the member should do or expect now, in one sentence - or null once the order is closed.
 * `formatDay` writes a Jakarta date ("17 Oct 2026"); `formatMoney` an amount.
 */
export function memberShopOrderNextStep(
  order: MemberShopOrderNextInput,
  todayYmd: string,
  formatDay: (ymd: string) => string,
  formatMoney: (amount: number) => string,
): string | null {
  const deadline = shopOrderDeadline(order, todayYmd);
  const by = deadline ? ` by ${formatDay(deadline.date)} (${shopDeadlineLeftLabel(deadline.daysLeft).toLowerCase()})` : "";
  switch (order.status) {
    case "awaiting_payment":
      return `Transfer ${formatMoney(order.totalAmount)} to an academy account and upload the proof${by}. After that the order expires and the items go back to the shop.`;
    case "waiting_verification":
      return "The academy is checking your payment proof. You will get a notification once it is verified.";
    case "reserved":
      return `The academy is getting your order ready. Collect it and pay at the desk${by}.`;
    case "ready_for_pickup":
      return order.checkoutMethod === "desk"
        ? `Your order is ready. Collect it and pay at the desk${by}.`
        : `Your order is paid and ready. Collect it at the academy${by}.`;
    default:
      return null;
  }
}

/** The sentence under "Cancel this order?" - a transfer under review may already have been paid. */
export function memberShopCancelNote(status: string | null | undefined): string {
  return status === "waiting_verification"
    ? "You already sent a payment proof. If you transferred the money, contact the academy for a refund — refunds are handled outside the app."
    : "The items go back to the shop for other members. This cannot be undone.";
}
