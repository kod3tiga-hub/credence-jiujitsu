import { supabase } from "@/integrations/supabase/client";
import { fetchAllPages } from "@/lib/supabasePaging";
import { fetchCoachAccountIds, fetchStaffAccountIds } from "@/lib/staffAccounts";
import type { CartCatalogue, CartProduct, CartVariant } from "@/lib/shopCart";
import type { ShopCheckoutMethod, ShopPaidMethod } from "@/lib/shopOrderStatus";

/**
 * Reads behind the admin order inbox (Admin → Merch → Orders). Every write goes through
 * `shopOrderService.ts`; the only direct write here is the Shop settings row, which RLS opens to
 * admins and to moderators whose grant covers the page (`admin_path_tables`).
 */

export const ADMIN_SHOP_ORDERS_KEY = ["admin", "shop-orders"] as const;

/** The order inbox opened on one order (its dialog) - the Revenue report's merch rows link here. */
export const adminShopOrderPath = (orderId: string) => `/admin/merch/orders?order=${encodeURIComponent(orderId)}`;
export const SHOP_SETTINGS_KEY = ["admin", "shop-settings"] as const;

export interface AdminShopOrderLine {
  id: string;
  parentLineId: string | null;
  productId: string;
  variantId: string | null;
  productName: string;
  size: string | null;
  colour: string | null;
  quantity: number;
  unitPrice: number;
  regularPrice: number;
  lineTotal: number;
}

export interface AdminShopOrderEvent {
  id: string;
  event: string;
  note: string | null;
  actorName: string | null;
  createdAt: string;
}

export interface AdminShopOrder {
  id: string;
  orderNumber: string;
  userId: string | null;
  /** The account's name, or the walk-in buyer's. */
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  isWalkIn: boolean;
  /** The buyer is a coach - marked with `CoachChip`. */
  isCoach: boolean;
  source: "member" | "desk_sale" | "legacy";
  checkoutMethod: ShopCheckoutMethod;
  status: string;
  paidMethod: ShopPaidMethod | null;
  totalAmount: number;
  /** `<bucket>/<path>` of the proof under review or last accepted (an old order may hold a URL). */
  proofPath: string | null;
  proofSubmittedAt: string | null;
  /** Why the last proof was denied (a copy of the listed reason, or Other) and the optional note. */
  deniedReason: string | null;
  deniedNote: string | null;
  paidAt: string | null;
  pickedUpAt: string | null;
  /** Why staff cancelled it (a copy of the listed reason, or Other) and the optional note; empty for a member's own cancel. */
  cancelReason: string | null;
  cancelNote: string | null;
  expiresOn: string | null;
  adminNotes: string | null;
  createdAt: string;
  lines: AdminShopOrderLine[];
  /** Oldest first. */
  events: AdminShopOrderEvent[];
}

const ORDER_COLUMNS = `
  id, order_number, user_id, walk_in_name, source, checkout_method, status, paid_method,
  total_amount, payment_proof_path, proof_submitted_at, denied_reason, denied_note, paid_at, picked_up_at,
  cancel_reason, cancel_note, expires_on, created_at,
  buyer:users!shop_orders_user_id_fkey(full_name, email, phone),
  shop_order_lines(id, parent_line_id, product_id, variant_id, product_name_snapshot, size_snapshot,
                   colour_snapshot, quantity, unit_price, regular_price, line_total, created_at),
  shop_order_events(id, event, note, created_at, actor:users!shop_order_events_actor_id_fkey(full_name))
`;

/**
 * Staff notes by order id. `admin_notes` is not granted to the browser role (a member could read
 * their own order's note otherwise), so staff read it through this function.
 */
async function fetchShopOrderNotes(): Promise<Map<string, string>> {
  const { data, error } = await supabase.rpc("admin_shop_order_notes");
  if (error) throw error;
  return new Map((data ?? []).map((r) => [r.order_id, r.admin_notes]));
}

/** Every shop order, newest first, with its lines and timeline (paged past the 1 000-row cap). */
export async function fetchAdminShopOrders(): Promise<AdminShopOrder[]> {
  const [data, coachIds, notes] = await Promise.all([
    fetchAllPages((from, to) =>
      supabase.from("shop_orders").select(ORDER_COLUMNS).order("created_at", { ascending: false }).order("id").range(from, to),
    ),
    fetchCoachAccountIds(),
    fetchShopOrderNotes(),
  ]);

  return (data as any[]).map((o): AdminShopOrder => {
    const lines = [...(o.shop_order_lines ?? [])].sort(
      (a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
    );
    const events = [...(o.shop_order_events ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at));
    return {
      id: o.id,
      orderNumber: o.order_number,
      userId: o.user_id,
      buyerName: o.user_id ? o.buyer?.full_name || o.buyer?.email || "Unknown" : o.walk_in_name || "Walk-in",
      buyerEmail: o.buyer?.email ?? "",
      buyerPhone: o.buyer?.phone ?? "",
      isWalkIn: !o.user_id,
      isCoach: !!o.user_id && coachIds.has(o.user_id),
      source: o.source,
      checkoutMethod: o.checkout_method,
      status: o.status,
      paidMethod: o.paid_method,
      totalAmount: Number(o.total_amount),
      proofPath: o.payment_proof_path,
      proofSubmittedAt: o.proof_submitted_at,
      deniedReason: o.denied_reason,
      deniedNote: o.denied_note ?? null,
      paidAt: o.paid_at,
      pickedUpAt: o.picked_up_at,
      cancelReason: o.cancel_reason ?? null,
      cancelNote: o.cancel_note,
      expiresOn: o.expires_on,
      adminNotes: notes.get(o.id) ?? null,
      createdAt: o.created_at,
      lines: lines.map((l) => ({
        id: l.id,
        parentLineId: l.parent_line_id,
        productId: l.product_id,
        variantId: l.variant_id,
        productName: l.product_name_snapshot,
        size: l.size_snapshot,
        colour: l.colour_snapshot,
        quantity: l.quantity,
        unitPrice: Number(l.unit_price),
        regularPrice: Number(l.regular_price),
        lineTotal: Number(l.line_total),
      })),
      events: events.map((e) => ({
        id: e.id,
        event: e.event,
        note: e.note,
        actorName: e.actor?.full_name ?? null,
        createdAt: e.created_at,
      })),
    };
  });
}

/** Every proof the buyer sent for this order, newest first (each `proof_submitted` event keeps its reference). */
export function orderProofHistory(order: Pick<AdminShopOrder, "events" | "proofPath">): { path: string; sentAt: string }[] {
  const sent = order.events
    .filter((e) => e.event === "proof_submitted" && e.note)
    .map((e) => ({ path: e.note as string, sentAt: e.createdAt }))
    .reverse();
  // An older order has its proof on the order only.
  if (order.proofPath && !sent.some((p) => p.path === order.proofPath)) sent.unshift({ path: order.proofPath, sentAt: "" });
  return sent;
}

// Desk sale

export interface DeskSaleVariant extends CartVariant {
  size: string | null;
  colour: string | null;
  displayOrder: number;
}

export interface DeskSaleProduct extends CartProduct {
  name: string;
  category: string | null;
  variants: DeskSaleVariant[];
}

export interface DeskSaleCatalogue extends CartCatalogue {
  /** Products on sale now, in shop order (bundles included). */
  list: DeskSaleProduct[];
  /** Every product a bundle may point at, active or not, for its item names. */
  products: Map<string, DeskSaleProduct>;
  variants: Map<string, DeskSaleVariant>;
}

/** What can be sold at the desk: active products, their active variants, and bundles with their items. */
export async function fetchDeskSaleCatalogue(): Promise<DeskSaleCatalogue> {
  const { data, error } = await supabase
    .from("products")
    .select("id, name, category, price, sale_percent, sale_ends_at, is_bundle, is_active, display_order, product_variants(*), bundle_items!bundle_items_bundle_id_fkey(*)")
    .order("display_order", { ascending: true });
  if (error) throw error;

  const products = new Map<string, DeskSaleProduct>();
  const variants = new Map<string, DeskSaleVariant>();
  const active = new Set<string>();
  for (const p of data ?? []) {
    const productVariants = (p.product_variants ?? [])
      .filter((v) => v.is_active)
      .map((v): DeskSaleVariant => ({
        id: v.id,
        productId: v.product_id,
        price: Number(v.price),
        stock: v.stock,
        size: v.size,
        colour: v.colour,
        displayOrder: v.display_order,
      }))
      .sort((a, b) => a.displayOrder - b.displayOrder);
    for (const v of productVariants) variants.set(v.id, v);
    products.set(p.id, {
      id: p.id,
      name: p.name,
      category: p.category,
      price: Number(p.price),
      salePercent: p.sale_percent,
      saleEndsAt: p.sale_ends_at,
      isBundle: !!p.is_bundle,
      variants: productVariants,
      items: [...(p.bundle_items ?? [])]
        .sort((a, b) => a.display_order - b.display_order)
        .map((i) => ({ id: i.id, productId: i.product_id, fixedVariantId: i.fixed_variant_id, quantity: i.quantity })),
    });
    if (p.is_active) active.add(p.id);
  }

  // A bundle sells only while every item it holds is on sale.
  const list = [...products.values()].filter((p) =>
    active.has(p.id) &&
    (p.isBundle ? p.items.length > 0 && p.items.every((i) => active.has(i.productId)) : p.variants.length > 0),
  );
  return { list, products, variants };
}

export interface DeskSaleBuyer {
  id: string;
  name: string;
  email: string;
  isCoach: boolean;
}

/**
 * Accounts a desk sale can be recorded to: members and coaches, never staff (the function checks
 * `shop_can_buy`, which also refuses an unfinished registration).
 */
export async function fetchDeskSaleBuyers(): Promise<DeskSaleBuyer[]> {
  const [data, staff, coaches] = await Promise.all([
    fetchAllPages((from, to) =>
      supabase.from("users").select("id, full_name, email").order("full_name").order("id").range(from, to),
    ),
    fetchStaffAccountIds(),
    fetchCoachAccountIds(),
  ]);
  return (data as { id: string; full_name: string | null; email: string }[])
    .filter((u) => !staff.has(u.id))
    .map((u) => ({ id: u.id, name: u.full_name || u.email, email: u.email, isCoach: coaches.has(u.id) }));
}

// Shop settings

export interface ShopSettings {
  transferExpiryDays: number;
  deskExpiryDays: number;
  maxUnpaidOrders: number;
  lowStockThreshold: number;
}

export async function fetchShopSettings(): Promise<ShopSettings> {
  const { data, error } = await supabase
    .from("shop_settings")
    .select("transfer_expiry_days, desk_expiry_days, max_unpaid_orders, low_stock_threshold")
    .maybeSingle();
  if (error) throw error;
  return {
    transferExpiryDays: data?.transfer_expiry_days ?? 3,
    deskExpiryDays: data?.desk_expiry_days ?? 7,
    maxUnpaidOrders: data?.max_unpaid_orders ?? 2,
    lowStockThreshold: data?.low_stock_threshold ?? 3,
  };
}

/**
 * Saves the shop settings (order rules + the low-stock line). A refused update (no grant) changes
 * no row, so that is reported as an error.
 */
export async function updateShopSettings(settings: ShopSettings, updatedBy: string | null): Promise<void> {
  const { data, error } = await supabase
    .from("shop_settings")
    .update({
      transfer_expiry_days: settings.transferExpiryDays,
      desk_expiry_days: settings.deskExpiryDays,
      max_unpaid_orders: settings.maxUnpaidOrders,
      low_stock_threshold: settings.lowStockThreshold,
      updated_by: updatedBy,
    })
    .eq("id", true)
    .select("id");
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error("Not permitted: you need admin access, or a sub-admin grant covering merch products or merch orders.");
  }
}
