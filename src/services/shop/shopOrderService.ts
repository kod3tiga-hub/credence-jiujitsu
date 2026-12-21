import { supabase } from "@/integrations/supabase/client";
import { reasonArgs, type CancelChoice } from "@/lib/cancelReasons";
import { proofReference } from "@/lib/paymentProof";
import { sanitizeText } from "@/lib/sanitize";
import type { ShopCartLine } from "@/lib/shopCart";
import type { ShopCheckoutMethod, ShopPaidMethod } from "@/lib/shopOrderStatus";

/**
 * Shop orders - the one write path the member shop and the admin order inbox use. Every step is a
 * database function that locks the order, checks
 * the transition, holds or releases stock and writes the timeline; the order tables have no write
 * grant at all. Errors are thrown as they come - show them with `shopOrderErrorMessage()`.
 */

export type { ShopCartLine };

/** The `p_lines` JSON the functions read. Prices are never sent - the database reads them. */
export function toShopLinesPayload(lines: ShopCartLine[]) {
  return lines.map((line) =>
    "bundleId" in line
      ? {
          bundle_id: line.bundleId,
          quantity: line.quantity,
          picks: line.picks.map((p) => ({ bundle_item_id: p.bundleItemId, variant_id: p.variantId })),
        }
      : { variant_id: line.variantId, quantity: line.quantity },
  );
}

const cleanNote = (value: string | null | undefined) => {
  const text = value ? sanitizeText(value).trim() : "";
  return text || null;
};

// Member

/** Places the order on the signed-in account; returns its id. Stock is held from now on. */
export async function placeShopOrder(lines: ShopCartLine[], checkoutMethod: ShopCheckoutMethod): Promise<string> {
  const { data, error } = await supabase.rpc("place_shop_order", {
    p_lines: toShopLinesPayload(lines),
    p_checkout_method: checkoutMethod,
  });
  if (error) throw error;
  return data as string;
}

/**
 * Uploads a transfer proof into the caller's own folder of the private `merch-payment-proofs`
 * bucket (the bucket enforces JPG/PNG/WEBP/PDF and 10 MB). A new name every time - a proof is
 * evidence and is never overwritten. Returns the path inside the bucket.
 */
export async function uploadShopOrderProof(orderId: string, file: File): Promise<string> {
  const { data: authData } = await supabase.auth.getUser();
  const currentUser = authData.user;
  if (!currentUser) throw new Error("Your session has expired. Please sign in again.");

  const extension = file.name.split(".").pop();
  const path = `${currentUser.id}/${orderId}-${Date.now()}.${extension}`;
  const { error } = await supabase.storage.from("merch-payment-proofs").upload(path, file);
  if (error) throw error;
  return path;
}

/** Sends the transfer proof: the order becomes Waiting for verification. Returns the stored reference. */
export async function submitShopOrderProof(orderId: string, file: File): Promise<string> {
  const path = await uploadShopOrderProof(orderId, file);
  const { error } = await supabase.rpc("submit_shop_order_proof", { p_order_id: orderId, p_proof_path: path });
  if (error) throw error;
  return proofReference("merch-payment-proofs", path);
}

/** The reason arguments, with Other's text and the note sanitized (the member reads both). */
function reasonPayload(choice: CancelChoice, note: string) {
  const clean = "other" in choice ? { ...choice, other: sanitizeText(choice.other) } : choice;
  return reasonArgs(clean, sanitizeText(note));
}

/**
 * Cancels an order - the member's own (no reason: call it with the order alone) or, for staff, any open
 * order with a reason from the `shop_order` list, or Other (at least 5 characters), and an optional note.
 *The database keeps a copy of the reason's text, so a later rename never changes it.
 */
export async function cancelShopOrder(orderId: string, choice?: CancelChoice | null, note = ""): Promise<void> {
  const { error } = await supabase.rpc("cancel_shop_order", {
    p_order_id: orderId,
    ...(choice ? reasonPayload(choice, note) : {}),
  });
  if (error) throw error;
}

/**
 * "Notify me" on a sold-out variant (`request_shop_stock_notice`): one back-in-stock
 * notification, then the request clears (`notified_at` is set - read open requests with
 * `notified_at IS NULL`). Asking again after it cleared re-arms the same row. Remove one with a
 * plain delete of the member's own `shop_stock_requests` row.
 */
export async function requestShopStockNotice(variantId: string): Promise<void> {
  const { error } = await supabase.rpc("request_shop_stock_notice", { p_variant_id: variantId });
  if (error) throw error;
}

/** Takes back a "Notify me" before it is sent (RLS: the member's own row only). */
export async function removeShopStockNotice(userId: string, variantId: string): Promise<void> {
  const { error } = await supabase
    .from("shop_stock_requests")
    .delete()
    .eq("user_id", userId)
    .eq("variant_id", variantId);
  if (error) throw error;
}

// Staff (admin, or a moderator with the Merch Orders grant)

/** Accepts the transfer proof: the order is paid and Ready for pickup. */
export async function verifyShopOrderPayment(orderId: string): Promise<void> {
  const { error } = await supabase.rpc("verify_shop_order_payment", { p_order_id: orderId });
  if (error) throw error;
}

/**
 * Refuses the proof with a reason from the `payment_proof` list (shared with invoices), or Other (at least
 * 5 characters), and an optional note - the member sees both. The order is Awaiting payment again.
 */
export async function denyShopOrderPayment(orderId: string, choice: CancelChoice, note = ""): Promise<void> {
  const { error } = await supabase.rpc("deny_shop_order_payment", { p_order_id: orderId, ...reasonPayload(choice, note) });
  if (error) throw error;
}

/** A desk order is packed and waiting at the academy. */
export async function markShopOrderReady(orderId: string): Promise<void> {
  const { error } = await supabase.rpc("mark_shop_order_ready", { p_order_id: orderId });
  if (error) throw error;
}

/** Handed over. A desk order is paid now, so `paidMethod` is required for it; a transfer order ignores it. */
export async function markShopOrderPickedUp(orderId: string, paidMethod?: ShopPaidMethod | null): Promise<void> {
  const { error } = await supabase.rpc("mark_shop_order_picked_up", {
    p_order_id: orderId,
    p_paid_method: paidMethod ?? null,
  });
  if (error) throw error;
}

/** Moves the deadline `days` past the later of today and the current one; returns the new date (YYYY-MM-DD). */
export async function extendShopOrder(orderId: string, days: number): Promise<string> {
  const { data, error } = await supabase.rpc("extend_shop_order", { p_order_id: orderId, p_days: days });
  if (error) throw error;
  return String(data).slice(0, 10);
}

/** A sale paid on the spot, to a member (or coach) or a walk-in known by name; recorded as picked up. */
export async function recordShopDeskSale(input: {
  buyer: { userId: string } | { walkInName: string };
  lines: ShopCartLine[];
  paidMethod: ShopPaidMethod;
  note?: string | null;
}): Promise<string> {
  const { data, error } = await supabase.rpc("record_shop_desk_sale", {
    p_user_id: "userId" in input.buyer ? input.buyer.userId : null,
    p_walk_in_name: "walkInName" in input.buyer ? sanitizeText(input.buyer.walkInName).trim() : null,
    p_lines: toShopLinesPayload(input.lines),
    p_paid_method: input.paidMethod,
    p_note: cleanNote(input.note),
  });
  if (error) throw error;
  return data as string;
}
