import { supabase } from "@/integrations/supabase/client";
import { formatIDR } from "@/lib/format";
import { fetchAllPages } from "@/lib/supabasePaging";
import { SHOP_PAID_METHOD_LABELS, shopOrderEventLabel, type ShopPaidMethod } from "@/lib/shopOrderStatus";

/**
 * Every merch order step (`shop_order_events`) for the Activity Log's Payments tab.
 *The table is already an append-only list written by every order
 * function and the expiry cron, so the log reads it as its own source instead of copying it.
 *
 * Reads go through the tables' RLS: an admin, a moderator holding the Merch Orders grant - and
 * anyone for their own orders, which the page leaves out unless the viewer holds that grant.
 */

export interface MerchOrderLogRow {
  id: string;
  order_id: string;
  event: string;
  note: string | null;
  actor_id: string | null;
  created_at: string;
  order_number: string;
  /** The buyer's account; null for a walk-in desk sale. */
  buyer_user_id: string | null;
  buyer_name: string;
  total_amount: number;
}

/** The log action of a merch step: its own name, so it never reads as an invoice step. */
export const merchOrderAction = (event: string) => `merch_${event}`;

/**
 * The message of a merch step: what happened, the order, the buyer and the total, then what the
 * step tells (a denial or cancel reason, the new deadline, how a desk order was paid). A proof's
 * `note` is its file reference, shown as the proof, never as text.
 */
export function merchOrderEventMessage(row: Pick<MerchOrderLogRow, "event" | "note" | "order_number" | "buyer_name" | "total_amount">): string {
  const step = row.event === "placed" && row.note === "Desk sale" ? "Sold at the desk" : shopOrderEventLabel(row.event);
  const base = `${step} · Order ${row.order_number} · ${row.buyer_name} · ${formatIDR(row.total_amount)}`;
  const note = row.note?.trim();
  if (!note || row.event === "proof_submitted" || row.event === "placed") return base;
  if (row.event === "picked_up") {
    const paid = /^Paid: (\w+)$/.exec(note)?.[1];
    return paid ? `${base} (paid by ${SHOP_PAID_METHOD_LABELS[paid as ShopPaidMethod] ?? paid})` : base;
  }
  const word = row.event === "denied" || row.event === "cancelled" ? "reason" : row.event === "extended" ? "new deadline" : "note";
  return `${base} (${word}: ${note})`;
}

/** The proof a step carries: the file the buyer sent with a `proof_submitted` step. */
export const merchOrderProof = (row: Pick<MerchOrderLogRow, "event" | "note">): string | null =>
  row.event === "proof_submitted" && row.note ? row.note : null;

interface EventRow {
  id: string;
  order_id: string;
  event: string;
  note: string | null;
  actor_id: string | null;
  created_at: string;
  order: {
    order_number: string;
    user_id: string | null;
    walk_in_name: string | null;
    total_amount: number | string;
    buyer: { full_name: string | null } | null;
  } | null;
}

/** Every merch order step, newest first (paged past the 1 000-row cap). */
export async function fetchMerchOrderLog(): Promise<MerchOrderLogRow[]> {
  const rows = await fetchAllPages<EventRow>((from, to) =>
    supabase
      .from("shop_order_events")
      .select(`
        id, order_id, event, note, actor_id, created_at,
        order:shop_orders!shop_order_events_order_id_fkey (
          order_number, user_id, walk_in_name, total_amount,
          buyer:users!shop_orders_user_id_fkey (full_name)
        )
      `)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to) as unknown as PromiseLike<{ data: EventRow[] | null; error: unknown }>,
  );
  return rows.map((row) => ({
    id: row.id,
    order_id: row.order_id,
    event: row.event,
    note: row.note,
    actor_id: row.actor_id,
    created_at: row.created_at,
    order_number: row.order?.order_number ?? "—",
    buyer_user_id: row.order?.user_id ?? null,
    buyer_name: row.order?.user_id
      ? row.order.buyer?.full_name || "Member"
      : row.order?.walk_in_name || "Walk-in",
    total_amount: Number(row.order?.total_amount ?? 0),
  }));
}
