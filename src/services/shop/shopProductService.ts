import { supabase } from "@/integrations/supabase/client";
import { toItemsPayload, toVariantsPayload, type BundleItemDraft, type VariantDraft } from "@/lib/shopProducts";

/**
 * Shop products - the write path of the admin product & bundle editor. A product with its
 * variants, or a bundle with its items, is saved by one database function
 * (`save_shop_product`) in one transaction; stock
 * goes in as the change since the editor opened. Errors are thrown as they come - show them with
 * `shopProductErrorMessage()`.
 */

export interface ShopProductFields {
  name: string;
  description: string | null;
  category: string | null;
  images: string[];
  usesGiSizing: boolean;
  isActive: boolean;
  isBundle: boolean;
  /** The bundle price; a product's prices live on its variants. */
  bundlePrice: number | null;
  salePercent: number | null;
  saleEndsAt: string | null;
}

export type ShopProductContents =
  | { kind: "variants"; rows: VariantDraft[]; sharedPrice: number | null }
  | { kind: "bundle"; items: BundleItemDraft[] };

/** Saves (creates when `productId` is null) and returns the product id. */
export async function saveShopProduct(productId: string | null, fields: ShopProductFields, contents: ShopProductContents): Promise<string> {
  const { data, error } = await supabase.rpc("save_shop_product", {
    p_product_id: productId,
    p_product: {
      name: fields.name.trim(),
      description: fields.description?.trim() || null,
      category: fields.category,
      images: fields.images,
      uses_gi_sizing: fields.usesGiSizing,
      is_active: fields.isActive,
      is_bundle: fields.isBundle,
      price: fields.isBundle ? fields.bundlePrice : null,
      sale_percent: fields.salePercent,
      sale_ends_at: fields.salePercent != null ? fields.saleEndsAt : null,
    },
    p_variants: contents.kind === "variants" ? toVariantsPayload(contents.rows, contents.sharedPrice) : [],
    p_items: contents.kind === "bundle" ? toItemsPayload(contents.items) : [],
  });
  if (error) throw error;
  return data as string;
}

/**
 * Takes items out of a bundle. The save function never removes a row, so the editor does it
 * after a save; RLS lets only a full admin
 * remove rows. Returns how many went.
 */
export async function removeBundleItems(bundleId: string, itemIds: string[]): Promise<number> {
  if (itemIds.length === 0) return 0;
  const { data, error } = await supabase.from("bundle_items").delete().eq("bundle_id", bundleId).in("id", itemIds).select("id");
  if (error) throw error;
  return data?.length ?? 0;
}
