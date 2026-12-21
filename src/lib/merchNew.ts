/** A product counts as new for this many days after it is added (the Shop's "New Drop" tag). */
export const NEW_PRODUCT_DAYS = 21;

/** True while a product is inside its "new" window. */
export function isNewProduct(createdAt: string | null | undefined, now: number = Date.now()): boolean {
  if (!createdAt) return false;
  return (now - new Date(createdAt).getTime()) / 86_400_000 <= NEW_PRODUCT_DAYS;
}
