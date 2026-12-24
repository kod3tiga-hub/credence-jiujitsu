import { supabase } from "@/integrations/supabase/client";
import { fetchAllPages } from "@/lib/supabasePaging";
import { countByVariant } from "@/lib/shopInventory";
import { SHOP_OPEN_ORDER_STATUSES } from "@/lib/shopOrderStatus";

/**
 * Reads behind the inventory view (Merch Products → Inventory). The options and their stock come
 * from the product list the page already holds; this adds the two counts.
 */

export const ADMIN_SHOP_INVENTORY_KEY = ["admin", "shop-inventory"] as const;

export interface InventoryCounts {
  /** Units each variant has set aside in open orders. Null when the viewer cannot read orders. */
  setAside: Map<string, number> | null;
  /** Open "Notify me" requests per variant. */
  requests: Map<string, number>;
}

/**
 * `withOrders`: false for a moderator whose grant does not cover Merch Orders - RLS would hide every
 * order, and a column of zeros would read as "nothing set aside".
 */
export async function fetchInventoryCounts(withOrders: boolean): Promise<InventoryCounts> {
  const [lines, requests] = await Promise.all([
    withOrders
      ? fetchAllPages((from, to) =>
          supabase
            .from("shop_order_lines")
            .select("id, variant_id, quantity, shop_orders!inner(status)")
            .not("variant_id", "is", null)
            .in("shop_orders.status", [...SHOP_OPEN_ORDER_STATUSES])
            .order("id")
            .range(from, to),
        )
      : Promise.resolve(null),
    // Cleared requests keep their row with notified_at set - only open ones count.
    fetchAllPages((from, to) =>
      supabase.from("shop_stock_requests").select("id, variant_id").is("notified_at", null).order("id").range(from, to),
    ),
  ]);
  return {
    setAside: lines ? countByVariant(lines as { variant_id: string | null; quantity: number }[]) : null,
    requests: countByVariant(requests as { variant_id: string }[]),
  };
}
