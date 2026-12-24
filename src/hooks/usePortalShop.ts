import { useCallback, useSyncExternalStore } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuthContext } from "@/contexts/AuthContext";
import { parseStoredCart, type ShopCartLine } from "@/lib/shopCart";
import { buildShopCatalogue } from "@/lib/shopCatalogue";
import {
  SHOP_CATALOGUE_KEY,
  fetchMemberShopOrders,
  fetchMyOpenStockRequests,
  fetchShopCatalogueProducts,
  memberShopOrdersKey,
  memberStockRequestsKey,
} from "@/services/shop/shopMemberData";
import { fetchShopSettings } from "@/services/shop/shopOrderAdminData";

/**
 * Data for the member Shop, product page, cart and My Orders. The catalogue is `product_variants` /
 * `bundle_items` (always refetched - the shop sells against live stock); orders are the member's
 * own `shop_orders`; the cart lives in this browser until checkout.
 */

export function useShopCatalogue() {
  return useQuery({ queryKey: SHOP_CATALOGUE_KEY, queryFn: fetchShopCatalogueProducts, select: buildShopCatalogue, staleTime: 0 });
}

export function useMemberOrders() {
  const { user } = useAuthContext();
  return useQuery({
    queryKey: memberShopOrdersKey(user?.id),
    queryFn: () => fetchMemberShopOrders(user!.id),
    enabled: !!user?.id,
    staleTime: 0,
  });
}

/** The options this member asked "Notify me" on, still waiting for the notice. */
export function useMyStockRequests() {
  const { user } = useAuthContext();
  return useQuery({
    queryKey: memberStockRequestsKey(user?.id),
    queryFn: () => fetchMyOpenStockRequests(user!.id),
    enabled: !!user?.id,
    staleTime: 0,
  });
}

/** Expiry days and the unpaid-order limit, for the checkout's wording and pre-warning. */
export function useShopRules() {
  return useQuery({ queryKey: ["member-shop-settings"], queryFn: fetchShopSettings, staleTime: 60_000 });
}

/** After an order is placed or changed: its stock, the member's orders. */
export function invalidateMemberShop(queryClient: QueryClient, userId: string | undefined) {
  void queryClient.invalidateQueries({ queryKey: SHOP_CATALOGUE_KEY, refetchType: "all" });
  // Refetch now, even when My Orders is not mounted, so it opens on the new order.
  void queryClient.invalidateQueries({ queryKey: memberShopOrdersKey(userId), refetchType: "all" });
}

export function useInvalidateMemberShop() {
  const { user } = useAuthContext();
  const queryClient = useQueryClient();
  return useCallback(() => invalidateMemberShop(queryClient, user?.id), [queryClient, user?.id]);
}

// The cart

/**
 * One cart per account, kept in localStorage so it survives a refresh. Storage can be missing or throw (private window) - the cart then
 * lasts for the visit only.
 */
const cartStorageKey = (userId: string) => `credence.shop-cart.v1.${userId}`;
const carts = new Map<string, ShopCartLine[]>();
const listeners = new Set<() => void>();
const EMPTY_CART: ShopCartLine[] = [];

function readCart(userId: string): ShopCartLine[] {
  const cached = carts.get(userId);
  if (cached) return cached;
  let lines: ShopCartLine[] = [];
  try {
    const raw = window.localStorage.getItem(cartStorageKey(userId));
    lines = raw ? parseStoredCart(JSON.parse(raw)) : [];
  } catch {
    lines = [];
  }
  carts.set(userId, lines);
  return lines;
}

function writeCart(userId: string, lines: ShopCartLine[]) {
  carts.set(userId, lines);
  try {
    if (lines.length) window.localStorage.setItem(cartStorageKey(userId), JSON.stringify(lines));
    else window.localStorage.removeItem(cartStorageKey(userId));
  } catch {
    // Kept in memory for this visit.
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab changed the cart.
  const onStorage = (e: StorageEvent) => {
    if (!e.key?.startsWith("credence.shop-cart.v1.")) return;
    carts.delete(e.key.slice("credence.shop-cart.v1.".length));
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useShopCart() {
  const { user } = useAuthContext();
  const userId = user?.id;
  const lines = useSyncExternalStore(subscribe, () => (userId ? readCart(userId) : EMPTY_CART), () => EMPTY_CART);
  const update = useCallback(
    (change: (lines: ShopCartLine[]) => ShopCartLine[]) => {
      if (userId) writeCart(userId, change(readCart(userId)));
    },
    [userId],
  );
  return { lines, update };
}

// Payment proof & size guide

export const ORDER_PROOF_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
export const ORDER_PROOF_MAX_BYTES = 10 * 1024 * 1024;

/** The bucket's own limits, checked first so the member gets a plain sentence. */
export function orderProofProblem(file: File): string | null {
  if (!ORDER_PROOF_TYPES.includes(file.type)) return "Please upload a JPG, PNG or WEBP photo, or a PDF.";
  if (file.size > ORDER_PROOF_MAX_BYTES) return "The file is larger than 10 MB.";
  return null;
}

export interface SizeGuideRow {
  category: string;
  size_label: string;
  measurements: Record<string, string | number>;
}

/** The admin-edited size guide (`size_guide_rows`), the same `["size-guide"]` key the dialog uses. */
export function useSizeGuideRows(enabled: boolean) {
  return useQuery({
    queryKey: ["size-guide", "rows"],
    enabled,
    staleTime: 0,
    queryFn: async (): Promise<SizeGuideRow[]> => {
      const { data, error } = await supabase
        .from("size_guide_rows")
        .select("category, size_label, measurements, display_order")
        .order("display_order", { ascending: true });
      if (error) throw error;
      return ((data as any[]) || []).map((r) => ({ category: r.category, size_label: r.size_label, measurements: r.measurements || {} }));
    },
  });
}

/** The columns each size-guide table shows (mirrors SizeGuideDialog's CATEGORIES). */
export const SIZE_GUIDE_COLUMNS: Record<"gi" | "tees" | "shorts", { key: string; label: string }[]> = {
  gi: [{ key: "height", label: "Height (cm)" }, { key: "weight", label: "Weight (kg)" }],
  tees: [{ key: "chest", label: "Chest (cm)" }, { key: "length", label: "Length (cm)" }],
  shorts: [{ key: "waist", label: "Waist (cm)" }, { key: "hip", label: "Hip (cm)" }],
};
