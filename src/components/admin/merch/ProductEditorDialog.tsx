import { useEffect, useMemo, useState } from "react";
import { Plus, Save, Trash2, Upload, X } from "lucide-react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import ThemedDatePicker from "@/components/ui/themed-date-picker";
import ThemedTimePicker from "@/components/ui/themed-time-picker";
import { useAuthContext } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";
import { ImageUploadField } from "@/components/shared/ImageUploadField";
import { FAILURE_NEXT_FORM_KEPT, showFailureToast } from "@/components/shared/failureToast";
import { FailureWithCause } from "@/lib/failureMessage";
import { refuseWhileOffline } from "@/lib/offline";
import { supabase } from "@/integrations/supabase/client";
import { NEW_PATH_UPLOAD } from "@/lib/storageUpload";
import { formatIDR, todayJakartaYmd } from "@/lib/format";
import { cn } from "@/lib/utils";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS, FORM_TEXTAREA_CLS } from "@/lib/formStyles";
import {
  GI_SIZES,
  MAX_BUNDLE_ITEMS,
  MAX_COLOUR_LENGTH,
  MAX_SIZE_LENGTH,
  SHOP_CATEGORIES,
  STANDARD_SIZES,
  addColour,
  addCombo,
  addSize,
  allSamePrice,
  bundleItemDraftsFrom,
  bundleItemOptions,
  bundleSaving,
  clearSizes,
  draftColours,
  draftSizes,
  draftsFromVariants,
  missingCombos,
  newBundleItemDraft,
  newVariantDraft,
  priceRange,
  removeColour,
  removeDraft,
  removeSize,
  shopCategoryLabel,
  shopPriceNow,
  shopProductErrorMessage,
  variantDraftProblem,
  variantLabel,
  type BundleItemDraft,
  type VariantDraft,
} from "@/lib/shopProducts";
import { removeBundleItems, saveShopProduct } from "@/services/shop/shopProductService";

export interface ShopVariantRow {
  id: string;
  product_id: string;
  size: string | null;
  colour: string | null;
  price: number;
  stock: number;
  is_active: boolean;
  display_order: number;
}

export interface ShopBundleItemRow {
  id: string;
  bundle_id: string;
  product_id: string;
  fixed_variant_id: string | null;
  quantity: number;
  display_order: number;
}

export interface ShopProductRow {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  images: string[];
  uses_gi_sizing: boolean;
  is_active: boolean;
  display_order: number;
  is_bundle: boolean;
  /** The bundle price (a product's prices are on its variants). */
  price: number;
  sale_percent: number | null;
  sale_ends_at: string | null;
  variants: ShopVariantRow[];
  items: ShopBundleItemRow[];
}

const MAX_IMAGES = 5;
const PICK = "__member_picks";

/** ISO timestamp ↔ the value of a datetime-local input (the admin's own clock). */
const toLocalInput = (iso: string | null | undefined) => {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** A date + time from the two pickers → ISO; no date = no end. A new date ends at 23:59. */
const saleEndsAt = (date: string, time: string) => (date ? new Date(`${date}T${time || "23:59"}`).toISOString() : null);

const numberOrNull = (value: string) => (value.trim() === "" ? null : Number(value));

const CHIP_ON = "rounded-xl bg-accent border border-accent px-3 py-1.5 text-sm font-semibold text-background transition-colors";
const CHIP_OFF = "rounded-xl bg-card border border-border px-3 py-1.5 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors";
const SECONDARY_BTN =
  "rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The product being edited, or null to add one. */
  product: ShopProductRow | null;
  /** Every product, for the bundle item picker. */
  products: ShopProductRow[];
  onSaved: () => void;
}

/**
 * Add / edit a shop product (size × colour variants with their own price and stock) or a bundle
 * (real products, each with an optional fixed option). Saved through `saveShopProduct()` in one
 * transaction; stock is sent as the change since the dialog opened.
 */
export function ProductEditorDialog({ open, onOpenChange, product, products, onSaved }: Props) {
  const { isModerator } = useAuthContext();
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<string>("");
  const [isBundle, setIsBundle] = useState(false);
  const [usesGi, setUsesGi] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [salePercent, setSalePercent] = useState<number | null>(null);
  const [saleEnds, setSaleEnds] = useState<string | null>(null);
  const [bundlePrice, setBundlePrice] = useState<number | null>(null);

  const [rows, setRows] = useState<VariantDraft[]>([]);
  const [samePrice, setSamePrice] = useState(true);
  const [sharedPrice, setSharedPrice] = useState<number | null>(null);
  const [newSize, setNewSize] = useState("");
  const [newColour, setNewColour] = useState("");

  const [items, setItems] = useState<BundleItemDraft[]>([]);
  const [removedItemIds, setRemovedItemIds] = useState<string[]>([]);

  // Picked photos are cropped to the `product` kind (1:1) one by one before entering
  // imageEntries, so every merch photo lands square and the catalog stays uniform.
  const [imageEntries, setImageEntries] = useState<(string | File)[]>([]);
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  // Seed the form once per opening, so a background refetch never overwrites unsaved edits.
  useEffect(() => {
    if (!open) return;
    setName(product?.name ?? "");
    setDescription(product?.description ?? "");
    setCategory(product?.category ?? "");
    setIsBundle(product?.is_bundle ?? false);
    setUsesGi(product?.uses_gi_sizing ?? false);
    setIsActive(product?.is_active ?? true);
    setSalePercent(product?.sale_percent ?? null);
    setSaleEnds(product?.sale_ends_at ?? null);
    setBundlePrice(product?.is_bundle ? Number(product.price) : null);
    const drafts = draftsFromVariants(product?.variants ?? []);
    const same = allSamePrice(drafts);
    setRows(drafts);
    setSamePrice(same);
    setSharedPrice(same ? drafts[0]?.price ?? null : null);
    setNewSize("");
    setNewColour("");
    setItems(bundleItemDraftsFrom(product?.items ?? []));
    setRemovedItemIds([]);
    setImageEntries(product?.images ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seed once per opening
  }, [open, product?.id]);

  const variantsByProduct = useMemo(
    () => Object.fromEntries(products.map((p) => [p.id, p.variants])) as Record<string, ShopVariantRow[]>,
    [products],
  );
  const bundleCandidates = products.filter((p) => !p.is_bundle && p.id !== product?.id);

  const sizePool: readonly string[] = usesGi ? GI_SIZES : STANDARD_SIZES;
  const sizes = draftSizes(rows);
  const colours = draftColours(rows);
  const customSizes = sizes.filter((s) => !sizePool.some((p) => p.toLowerCase() === s.toLowerCase()));
  const newRowPrice = samePrice ? sharedPrice : rows[0]?.price ?? null;
  const gaps = missingCombos(rows);

  const toggleSize = (size: string) =>
    setRows((r) => (sizes.some((s) => s.toLowerCase() === size.toLowerCase()) ? removeSize(r, size) : addSize(r, size, newRowPrice)));

  const addCustomSize = () => {
    if (!newSize.trim()) return;
    setRows((r) => addSize(r, newSize.slice(0, MAX_SIZE_LENGTH), newRowPrice));
    setNewSize("");
  };

  const addNewColour = () => {
    if (!newColour.trim()) return;
    setRows((r) => addColour(r, newColour.slice(0, MAX_COLOUR_LENGTH), newRowPrice));
    setNewColour("");
  };

  const updateRow = (key: string, patch: Partial<VariantDraft>) => setRows((r) => r.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  const switchSamePrice = (on: boolean) => {
    if (on) setSharedPrice(rows[0]?.price ?? null);
    else setRows((r) => r.map((row) => ({ ...row, price: sharedPrice ?? row.price })));
    setSamePrice(on);
  };

  const updateItem = (key: string, patch: Partial<BundleItemDraft>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  const removeItem = (item: BundleItemDraft) => {
    setItems((list) => list.filter((i) => i.key !== item.key));
    if (item.id) setRemovedItemIds((ids) => [...ids, item.id as string]);
  };

  // Photos
  const photosLeft = MAX_IMAGES - imageEntries.length;
  const handlePhotosCropped = (files: File[]) => setImageEntries((prev) => [...prev, ...files].slice(0, MAX_IMAGES));
  const moveImage = (from: number, to: number) => {
    if (from === to) return;
    const copy = [...imageEntries];
    const [item] = copy.splice(from, 1);
    copy.splice(to, 0, item);
    setImageEntries(copy);
  };

  // Derived prices
  const productPrices = rows.map((r) => (samePrice ? sharedPrice : r.price)).filter((p): p is number => p != null && p > 0);
  const range = priceRange(productPrices);
  const bundleNow = bundlePrice ? shopPriceNow(bundlePrice, salePercent, saleEnds) : 0;
  const bundleSavingInfo = isBundle && bundlePrice ? bundleSaving(items.filter((i) => i.productId), variantsByProduct, bundleNow) : null;

  const problem = (): string | null => {
    if (!name.trim()) return "Give the product a name.";
    if (salePercent != null && !(Number.isInteger(salePercent) && salePercent >= 1 && salePercent <= 99))
      return "A sale must be a whole percentage from 1 to 99.";
    if (isBundle) {
      if (!(bundlePrice && bundlePrice > 0)) return "Set a bundle price above 0.";
      if (items.length === 0) return "A bundle needs at least one item.";
      if (items.some((i) => !i.productId)) return "Choose a product for every item in the bundle.";
      if (items.some((i) => !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 20)) return "An item quantity must be from 1 to 20.";
      return null;
    }
    if (!category) return "Choose a category.";
    return variantDraftProblem(rows, samePrice ? sharedPrice : null);
  };

  const handleSave = async () => {
    const issue = problem();
    if (issue) {
      toast({ title: "Cannot save yet", description: issue, variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      refuseWhileOffline("change");
      const finalUrls: string[] = [];
      for (const entry of imageEntries) {
        if (typeof entry === "string") {
          finalUrls.push(entry);
          continue;
        }
        // Already a WebP from the cropper, shrunk to the `product` kind's size.
        const ext = entry.name.split(".").pop();
        const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error: upErr } = await supabase.storage.from("merch-images").upload(path, entry, NEW_PATH_UPLOAD);
        if (upErr) {
          // Photos go up before the product is written, so the product itself is unchanged.
          showFailureToast({
            title: "Couldn't upload a photo",
            error: upErr,
            next: "The product wasn't saved. Your changes are still in the form — try again with the same photos in a moment; if it keeps happening, tap Copy details and send them to the developer.",
          });
          return;
        }
        finalUrls.push(supabase.storage.from("merch-images").getPublicUrl(path).data.publicUrl);
      }

      const id = await saveShopProduct(
        product?.id ?? null,
        {
          name,
          description,
          category: category || null,
          images: finalUrls,
          usesGiSizing: usesGi,
          isActive,
          isBundle,
          bundlePrice,
          salePercent,
          saleEndsAt: saleEnds,
        },
        isBundle ? { kind: "bundle", items } : { kind: "variants", rows, sharedPrice: samePrice ? sharedPrice : null },
      );

      if (isBundle && removedItemIds.length > 0) {
        const removed = await removeBundleItems(id, removedItemIds).catch(() => 0);
        if (removed < removedItemIds.length) {
          toast({
            title: "Saved, but an item is still in the bundle",
            description: "Only a full admin can take an item out of a bundle.",
            variant: "destructive",
          });
          onSaved();
          onOpenChange(false);
          return;
        }
      }

      toast({ title: product ? "Product updated" : "Product created" });
      onSaved();
      onOpenChange(false);
    } catch (error) {
      const known = shopProductErrorMessage(error, "");
      showFailureToast({ title: "Couldn't save the product", error: known ? new FailureWithCause(known, error) : error, unchanged: "Nothing was saved.", next: FAILURE_NEXT_FORM_KEPT });
    } finally {
      setSaving(false);
    }
  };

  const categoryOptions: { value: string; label: string }[] = [
    ...SHOP_CATEGORIES,
    ...(category && !SHOP_CATEGORIES.some((c) => c.value === category) ? [{ value: category, label: `${shopCategoryLabel(category)} (old category)` }] : []),
  ];

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-3xl w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
          <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
            <DialogTitle className="text-2xl font-black tracking-wider">
              <span className="text-muted-foreground/50">{product ? "EDIT" : "ADD"}</span>{" "}
              <span className="text-foreground">{isBundle ? "BUNDLE" : "PRODUCT"}</span>
            </DialogTitle>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto px-6 py-5">
            <div className="space-y-5">
              <div data-help="products-form-name" className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Name *</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="Product name" className={FORM_INPUT_CLS} />
              </div>

              <div className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Description</Label>
                <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className={FORM_TEXTAREA_CLS} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div data-help="products-form-category" className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Category{isBundle ? "" : " *"}</Label>
                  <Select value={category} onValueChange={setCategory}>
                    <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}>
                      <SelectValue placeholder="Choose a category" />
                    </SelectTrigger>
                    <SelectContent>
                      {categoryOptions.map((c) => (
                        <SelectItem key={c.value} value={c.value}>
                          {c.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {/* A label, so a click anywhere on the box flips the switch (the help walkthrough clicks its centre). */}
                <label data-help="products-form-bundle-switch" className={cn("flex items-center gap-3 rounded-xl bg-card border border-border px-4 py-3 self-end", !product && "cursor-pointer")}>
                  <Switch checked={isBundle} disabled={!!product} onCheckedChange={setIsBundle} aria-label="Sold as a bundle" />
                  <div>
                    <p className="text-sm font-semibold">Sold as a bundle</p>
                    <p className="text-xs text-muted-foreground">
                      {product ? "Set when the product was added; it cannot change." : "Several products together for one price."}
                    </p>
                  </div>
                </label>
              </div>

              {isBundle ? (
                <BundleSection
                  items={items}
                  candidates={bundleCandidates}
                  variantsByProduct={variantsByProduct}
                  bundlePrice={bundlePrice}
                  onBundlePrice={setBundlePrice}
                  onAdd={() => setItems((list) => [...list, newBundleItemDraft("")])}
                  onUpdate={updateItem}
                  onRemove={removeItem}
                  canRemoveSaved={!isModerator}
                  savingInfo={bundleSavingInfo}
                  bundleNow={bundleNow}
                />
              ) : (
                <div className="space-y-4">
                  <div data-help="products-form-gi" className="flex items-center gap-2">
                    <Checkbox
                      id="gi-sizing"
                      checked={usesGi}
                      onCheckedChange={(c) => {
                        setUsesGi(!!c);
                        setRows((r) => clearSizes(r));
                      }}
                    />
                    <Label htmlFor="gi-sizing" className="cursor-pointer text-sm font-medium">
                      This product uses Gi sizing (A0–A5)
                    </Label>
                  </div>

                  <div data-help="products-form-sizes" className="space-y-1.5">
                    <Label className={FORM_LABEL_CLS}>Sizes</Label>
                    <div className="flex flex-wrap items-center gap-2">
                      {[...sizePool, ...customSizes].map((size) => {
                        const on = sizes.some((s) => s.toLowerCase() === size.toLowerCase());
                        return (
                          <button key={size} type="button" onClick={() => toggleSize(size)} className={on ? CHIP_ON : CHIP_OFF}>
                            {size}
                          </button>
                        );
                      })}
                      <div className="flex items-center gap-1.5">
                        <Input
                          value={newSize}
                          onChange={(e) => setNewSize(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              addCustomSize();
                            }
                          }}
                          maxLength={MAX_SIZE_LENGTH}
                          placeholder="Other size"
                          aria-label="Other size"
                          className={cn(FORM_INPUT_CLS, "h-9 w-28")}
                        />
                        <button type="button" onClick={addCustomSize} className={cn(SECONDARY_BTN, "px-3 py-1.5")} aria-label="Add size">
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">No size picked = one size only (e.g. a water bottle).</p>
                  </div>

                  <div data-help="products-form-colours" className="space-y-1.5">
                    <Label className={FORM_LABEL_CLS}>Colours</Label>
                    <div className="flex flex-wrap items-center gap-2">
                      {colours.map((colour) => (
                        <span key={colour} className={cn(CHIP_ON, "flex items-center gap-1.5 pr-2")}>
                          {colour}
                          <button type="button" onClick={() => setRows((r) => removeColour(r, colour))} aria-label={`Remove ${colour}`}>
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      ))}
                      <div className="flex items-center gap-1.5">
                        <Input
                          value={newColour}
                          onChange={(e) => setNewColour(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              addNewColour();
                            }
                          }}
                          maxLength={MAX_COLOUR_LENGTH}
                          placeholder="Add a colour"
                          aria-label="Add a colour"
                          className={cn(FORM_INPUT_CLS, "h-9 w-36")}
                        />
                        <button type="button" onClick={addNewColour} className={cn(SECONDARY_BTN, "px-3 py-1.5")} aria-label="Add colour">
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">No colour = the product comes in one colour.</p>
                  </div>

                  <div data-help="products-form-same-price" className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl bg-card border border-border px-4 py-3">
                    <div className="flex items-center gap-3 flex-1">
                      <Switch checked={samePrice} onCheckedChange={switchSamePrice} aria-label="Same price for all" />
                      <div>
                        <p className="text-sm font-semibold">Same price for all</p>
                        <p className="text-xs text-muted-foreground">Off = type a price for each option.</p>
                      </div>
                    </div>
                    {samePrice && (
                      <div className="space-y-1 sm:w-48">
                        <Label className={FORM_LABEL_CLS}>Price (IDR) *</Label>
                        <Input
                          type="number"
                          min={1}
                          value={sharedPrice ?? ""}
                          onChange={(e) => setSharedPrice(numberOrNull(e.target.value))}
                          className={FORM_INPUT_CLS}
                        />
                      </div>
                    )}
                  </div>

                  <div data-help="products-form-variants" className="bg-muted/30 rounded-xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[420px]">
                        <thead className="bg-muted/50">
                          <tr className="border-b border-accent/20">
                            <th className="text-left p-3 font-black text-xs">Option</th>
                            {!samePrice && <th className="text-left p-3 font-black text-xs">Price (IDR)</th>}
                            <th className="text-left p-3 font-black text-xs">In stock</th>
                            <th className="w-10 p-3" />
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((row) => (
                            <tr key={row.key} className="border-b border-accent/10">
                              <td className="p-2 pl-3 text-sm font-medium">{variantLabel(row.size, row.colour) || "One option"}</td>
                              {!samePrice && (
                                <td className="p-2">
                                  <Input
                                    type="number"
                                    min={1}
                                    value={row.price ?? ""}
                                    onChange={(e) => updateRow(row.key, { price: numberOrNull(e.target.value) })}
                                    aria-label={`Price of ${variantLabel(row.size, row.colour) || "the product"}`}
                                    className={cn(FORM_INPUT_CLS, "h-8 min-w-[110px]")}
                                  />
                                </td>
                              )}
                              <td className="p-2">
                                <Input
                                  type="number"
                                  min={0}
                                  max={9999}
                                  value={row.stock}
                                  onChange={(e) => updateRow(row.key, { stock: Math.max(0, Math.trunc(Number(e.target.value) || 0)) })}
                                  aria-label={`Stock of ${variantLabel(row.size, row.colour) || "the product"}`}
                                  className={cn(FORM_INPUT_CLS, "h-8 min-w-[80px]")}
                                />
                              </td>
                              <td className="p-2">
                                {rows.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => setRows((r) => removeDraft(r, row.key))}
                                    className="h-8 w-8 flex items-center justify-center rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                                    aria-label={`Not offered: ${variantLabel(row.size, row.colour)}`}
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                  {gaps.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-muted-foreground">Not offered:</span>
                      {gaps.map((g) => (
                        <button
                          key={`${g.size}|${g.colour}`}
                          type="button"
                          onClick={() => setRows((r) => addCombo(r, g.size, g.colour, newRowPrice))}
                          className="rounded-lg border border-dashed border-border px-2 py-0.5 text-xs text-muted-foreground hover:border-accent/50 hover:text-foreground transition-colors flex items-center gap-1"
                        >
                          <Plus className="w-3 h-3" />
                          {variantLabel(g.size, g.colour)}
                        </button>
                      ))}
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground">
                    <strong>In stock</strong> is what can still be sold: units held by open orders are already taken off. When you save, the
                    difference you typed is added or taken off, so an order placed while this window is open keeps its units.
                  </p>
                </div>
              )}

              <div data-help="products-form-sale" className="rounded-xl bg-card border border-border p-4 space-y-4">
                <p className={FORM_LABEL_CLS}>Sale</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label className={FORM_LABEL_CLS}>Percent off</Label>
                    <Input
                      type="number"
                      min={1}
                      max={99}
                      value={salePercent ?? ""}
                      onChange={(e) => setSalePercent(numberOrNull(e.target.value))}
                      placeholder="Empty = no sale"
                      className={FORM_INPUT_CLS}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className={FORM_LABEL_CLS}>Sale ends</Label>
                    <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
                      <ThemedDatePicker
                        value={toLocalInput(saleEnds).slice(0, 10)}
                        minDate={todayJakartaYmd()}
                        disabled={salePercent == null}
                        onChange={(date) => setSaleEnds(saleEndsAt(date, toLocalInput(saleEnds).slice(11, 16)))}
                        className="h-10"
                      />
                      <ThemedTimePicker
                        value={toLocalInput(saleEnds).slice(11, 16)}
                        aria-label="Sale end time"
                        disabled={salePercent == null || !saleEnds}
                        onChange={(time) => setSaleEnds(saleEndsAt(toLocalInput(saleEnds).slice(0, 10), time))}
                      />
                    </div>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  {salePercent != null && salePercent >= 1 && salePercent <= 99
                    ? isBundle
                      ? bundlePrice
                        ? `Members pay ${formatIDR(shopPriceNow(bundlePrice, salePercent, null))} instead of ${formatIDR(bundlePrice)}.`
                        : "Members pay the bundle price minus this percentage."
                      : range
                        ? `Every option is ${salePercent}% off — from ${formatIDR(shopPriceNow(range.min, salePercent, null))} instead of ${formatIDR(range.min)}.`
                        : `Every option is ${salePercent}% off.`
                    : "The whole product goes on sale. Members see the old price crossed out and pay the sale price."}{" "}
                  Without an end date the sale runs until you empty the box. Saving a sale on a product in the shop tells every member.
                </p>
              </div>

              <div data-help="products-form-photos" className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Photos (up to {MAX_IMAGES})</Label>
                <ImageUploadField
                  spec="product"
                  multiple
                  maxFiles={photosLeft}
                  onChangeMany={handlePhotosCropped}
                  disabled={photosLeft <= 0}
                >
                  {({ open, dragProps, dragging }) => (
                    <button
                      type="button"
                      onClick={open}
                      {...dragProps}
                      data-help="products-form-upload"
                      disabled={photosLeft <= 0}
                      className={cn(
                        "w-full flex items-center justify-center gap-2 border-2 border-dashed border-border rounded-xl p-4 cursor-pointer hover:border-accent transition-colors disabled:cursor-default",
                        dragging && "border-accent"
                      )}
                    >
                      <Upload className="w-4 h-4" />
                      <span className="text-sm">Click to upload — cropped to 1:1 (max {photosLeft} more)</span>
                    </button>
                  )}
                </ImageUploadField>
                {imageEntries.length > 0 && (
                  <div data-help="products-form-thumbnails" className="flex flex-wrap gap-2 mt-3">
                    {imageEntries.map((entry, idx) => {
                      const url = typeof entry === "string" ? entry : URL.createObjectURL(entry);
                      return (
                        <div
                          key={idx}
                          draggable
                          onDragStart={() => setDragIdx(idx)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => {
                            if (dragIdx !== null) moveImage(dragIdx, idx);
                            setDragIdx(null);
                          }}
                          className="relative w-20 h-20 group rounded-xl border border-border overflow-hidden cursor-move"
                        >
                          <img src={url} alt="" className="w-full h-full object-cover" />
                          {idx === 0 && <span className="absolute top-0 left-0 text-[10px] bg-accent text-accent-foreground px-1 rounded-br">Main</span>}
                          <button
                            type="button"
                            onClick={() => setImageEntries(imageEntries.filter((_, i) => i !== idx))}
                            className="absolute top-0 right-0 bg-destructive text-destructive-foreground opacity-0 group-hover:opacity-100 transition-opacity rounded-bl p-0.5"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
                {imageEntries.length > 1 && <p className="text-xs text-muted-foreground mt-1">Drag thumbnails to reorder. First photo is the main image.</p>}
              </div>

              <div data-help="products-form-active" className="flex items-center gap-3 rounded-xl bg-card border border-border px-4 py-3">
                <Switch checked={isActive} onCheckedChange={setIsActive} />
                <div>
                  <p className="text-sm font-semibold">Active</p>
                  <p className="text-xs text-muted-foreground">Visible to customers. The first time a product is shown, every member is told about it.</p>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
            <button type="button" onClick={() => onOpenChange(false)} className={SECONDARY_BTN}>
              Cancel
            </button>
            <button
              type="button"
              data-help="products-form-save"
              onClick={handleSave}
              disabled={saving}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
            >
              <Save className="w-4 h-4" />
              {saving ? "Saving..." : "Save"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// Bundle items

interface BundleSectionProps {
  items: BundleItemDraft[];
  candidates: ShopProductRow[];
  variantsByProduct: Record<string, ShopVariantRow[]>;
  bundlePrice: number | null;
  onBundlePrice: (price: number | null) => void;
  onAdd: () => void;
  onUpdate: (key: string, patch: Partial<BundleItemDraft>) => void;
  onRemove: (item: BundleItemDraft) => void;
  /** Moderators never remove rows, so a saved item stays for them (RLS refuses it). */
  canRemoveSaved: boolean;
  savingInfo: { itemsMin: number; itemsMax: number; saveUpTo: number } | null;
  bundleNow: number;
}

function BundleSection({ items, candidates, variantsByProduct, bundlePrice, onBundlePrice, onAdd, onUpdate, onRemove, canRemoveSaved, savingInfo, bundleNow }: BundleSectionProps) {
  return (
    <div className="space-y-4">
      <div data-help="products-form-bundle-price" className="space-y-1.5 sm:w-1/2">
        <Label className={FORM_LABEL_CLS}>Bundle price (IDR) *</Label>
        <Input type="number" min={1} value={bundlePrice ?? ""} onChange={(e) => onBundlePrice(numberOrNull(e.target.value))} className={FORM_INPUT_CLS} />
      </div>

      <div data-help="products-form-bundle-items" className="space-y-2">
        <Label className={FORM_LABEL_CLS}>What is in the bundle</Label>
        {items.length === 0 && <p className="text-sm text-muted-foreground">No items yet — click Add item.</p>}
        {items.map((item) => {
          const product = candidates.find((p) => p.id === item.productId);
          const options = (variantsByProduct[item.productId] ?? []).filter((v) => v.is_active);
          const sellable = bundleItemOptions(item, options).some((v) => v.stock > 0);
          const lockedForModerator = !!item.id && !canRemoveSaved;
          return (
            <div key={item.key} className="rounded-xl bg-card border border-border p-3 space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_5rem_2.5rem] gap-2 items-end">
                <div className="space-y-1">
                  <Label className={FORM_LABEL_CLS}>Product</Label>
                  <Select value={item.productId} onValueChange={(v) => onUpdate(item.key, { productId: v, fixedVariantId: null })}>
                    <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}>
                      <SelectValue placeholder="Choose a product" />
                    </SelectTrigger>
                    <SelectContent>
                      {candidates.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                          {p.is_active ? "" : " (hidden)"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className={FORM_LABEL_CLS}>Option</Label>
                  <Select
                    value={item.fixedVariantId ?? PICK}
                    disabled={!item.productId}
                    onValueChange={(v) => onUpdate(item.key, { fixedVariantId: v === PICK ? null : v })}
                  >
                    <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={PICK}>Member picks</SelectItem>
                      {options.map((v) => (
                        <SelectItem key={v.id} value={v.id}>
                          {variantLabel(v.size, v.colour) || "One option"} · {formatIDR(Number(v.price))}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className={FORM_LABEL_CLS}>Qty</Label>
                  <Input
                    type="number"
                    min={1}
                    max={20}
                    value={item.quantity}
                    onChange={(e) => onUpdate(item.key, { quantity: Math.trunc(Number(e.target.value) || 0) })}
                    aria-label="Quantity"
                    className={FORM_INPUT_CLS}
                  />
                </div>
                <Tooltip delayDuration={0}>
                  <TooltipTrigger asChild>
                    <span className="inline-flex">
                      <button
                        type="button"
                        disabled={lockedForModerator}
                        onClick={() => onRemove(item)}
                        className="h-10 w-10 flex items-center justify-center rounded-lg text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-40 disabled:pointer-events-none"
                        aria-label="Take out of the bundle"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="top">{lockedForModerator ? "Only a full admin can take an item out" : "Take out of the bundle"}</TooltipContent>
                </Tooltip>
              </div>
              {product && !product.is_active && <p className="text-xs text-muted-foreground">This product is hidden, so the bundle cannot be ordered until it is shown again.</p>}
              {product && product.is_active && !sellable && <p className="text-xs text-muted-foreground">Sold out — the bundle shows as sold out until this item is back in stock.</p>}
            </div>
          );
        })}
        <button
          type="button"
          data-help="products-form-bundle-add"
          onClick={onAdd}
          disabled={items.length >= MAX_BUNDLE_ITEMS}
          className={SECONDARY_BTN}
        >
          <Plus className="w-4 h-4" /> Add item
        </button>
      </div>

      {savingInfo && (
        <p className="text-xs text-muted-foreground">
          Bought one by one the items cost {savingInfo.itemsMin === savingInfo.itemsMax ? formatIDR(savingInfo.itemsMin) : `${formatIDR(savingInfo.itemsMin)} – ${formatIDR(savingInfo.itemsMax)}`}.{" "}
          {savingInfo.saveUpTo > 0
            ? `Members save up to ${formatIDR(savingInfo.saveUpTo)} at ${formatIDR(bundleNow)}.`
            : `At ${formatIDR(bundleNow)} the bundle saves nothing — check the price.`}
        </p>
      )}
    </div>
  );
}
