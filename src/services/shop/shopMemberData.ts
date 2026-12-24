import { supabase } from "@/integrations/supabase/client";
import { fetchAllPages } from "@/lib/supabasePaging";
import type { ShopCatalogueProduct } from "@/lib/shopCatalogue";
import type { ShopCheckoutMethod, ShopPaidMethod } from "@/lib/shopOrderStatus";

/**
 * Reads behind the member shop: the catalogue on `product_variants` / `bundle_items`, the member's
 * own orders and their open "Notify me" requests. RLS decides what is visible - active products,
 * their active options, the member's own rows. Every write is in `shopOrderService.ts`.
 */

/** Not under a persisted root: the shop sells against live stock, so it is never cached across visits. */
export const SHOP_CATALOGUE_KEY = ["shop-catalogue"] as const;
export const memberShopOrdersKey = (userId: string | undefined) => ["member-orders", userId] as const;
export const memberStockRequestsKey = (userId: string | undefined) => ["member-shop-requests", userId] as const;

/**
 * The catalogue as plain rows. `useShopCatalogue` builds the lookups (`buildShopCatalogue`, Maps)
 * in `select`, so what sits in the cache survives JSON: a prerendered /merch carries it in its boot
 * data (src/lib/prerenderBoot.ts), and a Map would arrive there as {}.
 */
export async function fetchShopCatalogueProducts(): Promise<ShopCatalogueProduct[]> {
  const { data, error } = await supabase
    .from("products")
    .select(
      "id, name, description, category, price, sale_percent, sale_ends_at, is_bundle, images, image_url, uses_gi_sizing, created_at, display_order, product_variants(id, product_id, size, colour, price, stock, is_active, display_order), bundle_items!bundle_items_bundle_id_fkey(id, product_id, fixed_variant_id, quantity, display_order)",
    )
    .eq("is_active", true)
    .order("display_order", { ascending: true });
  if (error) throw error;

  const products = (data ?? []).map((p): ShopCatalogueProduct => ({
    id: p.id,
    name: p.name,
    description: p.description,
    category: p.category,
    price: Number(p.price),
    salePercent: p.sale_percent,
    saleEndsAt: p.sale_ends_at,
    isBundle: !!p.is_bundle,
    images: Array.isArray(p.images) && p.images.length ? p.images.map(String) : p.image_url ? [p.image_url] : [],
    usesGiSizing: !!p.uses_gi_sizing,
    createdAt: p.created_at,
    variants: (p.product_variants ?? [])
      .filter((v) => v.is_active)
      .map((v) => ({
        id: v.id,
        productId: v.product_id,
        size: v.size,
        colour: v.colour,
        price: Number(v.price),
        stock: v.stock,
        displayOrder: v.display_order,
      }))
      .sort((a, b) => a.displayOrder - b.displayOrder),
    items: [...(p.bundle_items ?? [])]
      .sort((a, b) => a.display_order - b.display_order)
      .map((i) => ({ id: i.id, productId: i.product_id, fixedVariantId: i.fixed_variant_id, quantity: i.quantity })),
  }));
  return products;
}

export interface MemberShopOrderLine {
  id: string;
  parentLineId: string | null;
  productId: string;
  productName: string;
  size: string | null;
  colour: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

/** A step of the order's timeline (`shop_order_events`); `byMe` = the member made it. */
export interface MemberShopOrderEvent {
  id: string;
  event: string;
  note: string | null;
  createdAt: string;
  byMe: boolean;
}

export interface MemberShopOrder {
  id: string;
  orderNumber: string;
  checkoutMethod: ShopCheckoutMethod;
  status: string;
  /** How it was actually paid (set on verify, or on pickup at the desk). */
  paidMethod: ShopPaidMethod | null;
  totalAmount: number;
  /** Why the last proof was denied and the optional note - read them with `reasonWithNote`. */
  deniedReason: string | null;
  deniedNote: string | null;
  expiresOn: string | null;
  createdAt: string;
  lines: MemberShopOrderLine[];
  /** Oldest first. */
  events: MemberShopOrderEvent[];
}

/** The member's own orders, newest first, with their lines (bundle picks are child lines) and timeline. */
export async function fetchMemberShopOrders(userId: string): Promise<MemberShopOrder[]> {
  const data = await fetchAllPages((from, to) =>
    supabase
      .from("shop_orders")
      .select(
        "id, order_number, checkout_method, status, paid_method, total_amount, denied_reason, denied_note, expires_on, created_at, shop_order_lines(id, parent_line_id, product_id, product_name_snapshot, size_snapshot, colour_snapshot, quantity, unit_price, line_total, created_at), shop_order_events(id, event, note, actor_id, created_at)",
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to),
  );
  return (data as any[]).map((o) => ({
    id: o.id,
    orderNumber: o.order_number,
    checkoutMethod: o.checkout_method,
    status: o.status,
    paidMethod: o.paid_method,
    totalAmount: Number(o.total_amount),
    deniedReason: o.denied_reason,
    deniedNote: o.denied_note ?? null,
    expiresOn: o.expires_on,
    createdAt: o.created_at,
    lines: [...(o.shop_order_lines ?? [])]
      .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
      .map((l) => ({
        id: l.id,
        parentLineId: l.parent_line_id,
        productId: l.product_id,
        productName: l.product_name_snapshot,
        size: l.size_snapshot,
        colour: l.colour_snapshot,
        quantity: l.quantity,
        unitPrice: Number(l.unit_price),
        lineTotal: Number(l.line_total),
      })),
    events: [...(o.shop_order_events ?? [])]
      .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
      .map((e) => ({ id: e.id, event: e.event, note: e.note, createdAt: e.created_at, byMe: e.actor_id === userId })),
  }));
}

/** The options this member asked to hear about and has not been told yet (`notified_at IS NULL`). */
export async function fetchMyOpenStockRequests(userId: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from("shop_stock_requests")
    .select("variant_id")
    .eq("user_id", userId)
    .is("notified_at", null);
  if (error) throw error;
  return new Set((data ?? []).map((r) => r.variant_id));
}
