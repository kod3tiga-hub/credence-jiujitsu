import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Plus, Search, X } from "lucide-react";
import { z } from "zod";
import { CoachChip } from "@/components/shared/CoachChip";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { formatIDR } from "@/lib/format";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS, SEGMENTED_GROUP_CLS, SEGMENTED_ITEM_CLS } from "@/lib/formStyles";
import { cartLineUnitPrice, cartStockShortfall, cartTotal, missingBundlePicks, type ShopCartLine } from "@/lib/shopCart";
import { SHOP_MAX_ORDER_LINES, SHOP_MAX_QUANTITY, SHOP_PAID_METHOD_LABELS, shopOrderErrorMessage, type ShopPaidMethod } from "@/lib/shopOrderStatus";
import { variantLabel } from "@/lib/shopProducts";
import { cn } from "@/lib/utils";
import {
  fetchDeskSaleBuyers,
  fetchDeskSaleCatalogue,
  type DeskSaleCatalogue,
  type DeskSaleVariant,
} from "@/services/shop/shopOrderAdminData";
import { recordShopDeskSale } from "@/services/shop/shopOrderService";
import { PRIMARY_BTN, SECONDARY_BTN } from "@/components/admin/merch/merchButtons";

/**
 * Desk sale: something sold at the academy and paid on the spot, to a
 * member (or coach) or to a walk-in known by name. `record_shop_desk_sale` creates the order
 * already picked up, takes the stock and locks today's price - nothing is notified.
 */

const PAID_METHODS: ShopPaidMethod[] = ["cash", "qris", "transfer"];

interface LineDraft {
  key: string;
  productId: string;
  variantId: string;
  quantity: string;
  /** Bundle item id → picked variant id. */
  picks: Record<string, string>;
}

let lineSeq = 0;
const newLine = (): LineDraft => ({ key: `line-${++lineSeq}`, productId: "", variantId: "", quantity: "1", picks: {} });

const saleSchema = z.object({
  buyer: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("member"), userId: z.string().min(1, "Choose the member or coach.") }),
    z.object({ kind: z.literal("walk_in"), walkInName: z.string().trim().min(1, "Enter the buyer's name.").max(120, "A name can be at most 120 characters.") }),
  ]),
  paidMethod: z.enum(["cash", "qris", "transfer"], { errorMap: () => ({ message: "Choose how the sale was paid." }) }),
  note: z.string().max(500, "The note can be at most 500 characters."),
});

/** One draft as a cart line, or null while something is still missing. */
function toCartLine(draft: LineDraft, catalogue: DeskSaleCatalogue): ShopCartLine | null {
  const product = catalogue.products.get(draft.productId);
  const quantity = Number(draft.quantity);
  if (!product || !Number.isInteger(quantity) || quantity < 1 || quantity > SHOP_MAX_QUANTITY) return null;
  if (!product.isBundle) return draft.variantId ? { variantId: draft.variantId, quantity } : null;
  const line: ShopCartLine = {
    bundleId: product.id,
    quantity,
    picks: Object.entries(draft.picks).map(([bundleItemId, variantId]) => ({ bundleItemId, variantId })),
  };
  return missingBundlePicks(line, catalogue).length === 0 ? line : null;
}

const optionText = (v: DeskSaleVariant) =>
  `${variantLabel(v.size, v.colour) || "One size"} · ${v.stock > 0 ? `${v.stock} left` : "sold out"}`;

interface DeskSaleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRecorded: () => void;
}

export default function DeskSaleDialog({ open, onOpenChange, onRecorded }: DeskSaleDialogProps) {
  const [buyerKind, setBuyerKind] = useState<"member" | "walk_in">("member");
  const [search, setSearch] = useState("");
  const [userId, setUserId] = useState("");
  const [walkInName, setWalkInName] = useState("");
  const [lines, setLines] = useState<LineDraft[]>([newLine()]);
  const [paidMethod, setPaidMethod] = useState<ShopPaidMethod | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // Fresh every time the dialog opens: the stock may have moved since.
  const catalogueQ = useQuery({ queryKey: ["admin", "desk-sale-catalogue"], queryFn: fetchDeskSaleCatalogue, enabled: open, staleTime: 0 });
  const buyersQ = useQuery({ queryKey: ["admin", "desk-sale-buyers"], queryFn: fetchDeskSaleBuyers, enabled: open, staleTime: 60_000 });
  const catalogue = catalogueQ.data;
  const buyers = useMemo(() => buyersQ.data ?? [], [buyersQ.data]);
  const buyer = buyers.find((b) => b.id === userId) ?? null;

  useEffect(() => {
    if (!open) return;
    setBuyerKind("member");
    setSearch("");
    setUserId("");
    setWalkInName("");
    setLines([newLine()]);
    setPaidMethod(null);
    setNote("");
    setError("");
  }, [open]);

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return buyers.filter((b) => b.name.toLowerCase().includes(q) || b.email.toLowerCase().includes(q)).slice(0, 8);
  }, [buyers, search]);

  const cartLines = useMemo(
    () => (catalogue ? lines.map((l) => toCartLine(l, catalogue)) : []),
    [lines, catalogue],
  );
  const complete = cartLines.filter((l): l is ShopCartLine => !!l);
  const total = catalogue ? cartTotal(complete, catalogue) : 0;
  const shortVariantId = catalogue ? cartStockShortfall(complete, catalogue) : null;
  const shortVariant = shortVariantId ? catalogue?.variants.get(shortVariantId) : null;
  const shortText = shortVariant
    ? `Not enough ${catalogue?.products.get(shortVariant.productId)?.name ?? "stock"}${variantLabel(shortVariant.size, shortVariant.colour) ? ` (${variantLabel(shortVariant.size, shortVariant.colour)})` : ""}: ${shortVariant.stock} left.`
    : "";

  const updateLine = (key: string, patch: Partial<LineDraft>) =>
    setLines((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const chooseProduct = (key: string, productId: string) => {
    const product = catalogue?.products.get(productId);
    // A product with one option needs no second choice.
    const only = product && !product.isBundle && product.variants.length === 1 ? product.variants[0].id : "";
    updateLine(key, { productId, variantId: only, picks: {} });
  };

  const submit = async () => {
    const parsed = saleSchema.safeParse({
      buyer: buyerKind === "member" ? { kind: "member", userId } : { kind: "walk_in", walkInName },
      paidMethod: paidMethod ?? undefined,
      note,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || "Please check the form.");
      return;
    }
    if (!catalogue || lines.some((l, i) => !cartLines[i])) {
      setError("Finish every item: choose the product, its option and a quantity from 1 to 99.");
      return;
    }
    if (shortText) {
      setError(shortText);
      return;
    }
    setError("");
    setSaving(true);
    try {
      await recordShopDeskSale({
        buyer: buyerKind === "member" ? { userId } : { walkInName },
        lines: complete,
        paidMethod: parsed.data.paidMethod,
        note,
      });
      toast({ title: "Desk sale recorded", description: `${formatIDR(total)} · ${SHOP_PAID_METHOD_LABELS[parsed.data.paidMethod]}. The stock is lowered.` });
      onRecorded();
      onOpenChange(false);
    } catch (e) {
      const message = shopOrderErrorMessage(e, "The sale could not be recorded. Please try again.");
      // The stock sentence is written for a member's cart; at the desk it is about these items.
      setError(message.startsWith("Not enough stock left") ? "Not enough stock left for one of these items. Check the stock and try again." : message);
      void catalogueQ.refetch();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !saving && onOpenChange(o)}>
      <DialogContent className="flex max-h-[90vh] w-full max-w-2xl flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:rounded-3xl">
        <DialogHeader className="shrink-0 px-6 pb-4 pt-6">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">DESK</span> <span className="text-foreground">SALE</span>
          </DialogTitle>
        </DialogHeader>

        <div data-help="desk-form" className="flex-1 space-y-5 overflow-y-auto px-6 pb-5">
          <div data-help="desk-buyer" className="space-y-2">
            <Label className={FORM_LABEL_CLS}>Buyer</Label>
            <div className={cn(SEGMENTED_GROUP_CLS, "w-full sm:w-auto")}>
              {([["member", "Member or coach"], ["walk_in", "Walk-in"]] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setBuyerKind(value)}
                  className={cn(SEGMENTED_ITEM_CLS, "flex-1 sm:flex-none", buyerKind === value ? "bg-accent text-background" : "text-muted-foreground hover:text-foreground")}
                >
                  {label}
                </button>
              ))}
            </div>
            {buyerKind === "walk_in" ? (
              <Input
                value={walkInName}
                maxLength={120}
                onChange={(e) => setWalkInName(e.target.value)}
                placeholder="The buyer's name"
                className={FORM_INPUT_CLS}
              />
            ) : buyer ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3 py-2">
                <div data-help-private className="min-w-0">
                  <p className="flex items-center gap-2 truncate text-sm font-semibold">{buyer.name}{buyer.isCoach && <CoachChip />}</p>
                  <p className="truncate text-xs text-muted-foreground">{buyer.email}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setUserId("")}
                  className="shrink-0 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold hover:border-accent/50"
                >
                  Change
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search by name or email"
                    className={cn(FORM_INPUT_CLS, "pl-9")}
                  />
                </div>
                {matches.length > 0 && (
                  <div className="max-h-56 space-y-1 overflow-y-auto rounded-xl border border-border bg-card p-1">
                    {matches.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => { setUserId(m.id); setSearch(""); }}
                        className="flex w-full flex-col rounded-lg px-3 py-2 text-left hover:bg-accent/10"
                      >
                        <span data-help-private className="flex items-center gap-2 text-sm font-semibold">{m.name}{m.isCoach && <CoachChip />}</span>
                        <span data-help-private className="text-xs text-muted-foreground">{m.email}</span>
                      </button>
                    ))}
                  </div>
                )}
                {search.trim() && matches.length === 0 && !buyersQ.isLoading && (
                  <p className="text-xs text-muted-foreground">No member or coach matches “{search.trim()}”.</p>
                )}
              </div>
            )}
          </div>

          <div data-help="desk-items" className="space-y-2">
            <Label className={FORM_LABEL_CLS}>Items</Label>
            {catalogueQ.isLoading && <p className="text-sm text-muted-foreground">Loading products…</p>}
            {catalogue && catalogue.list.length === 0 && (
              <p className="rounded-xl border border-border bg-card p-3 text-sm text-muted-foreground">
                No product is on sale. Switch one on in Merch Products first.
              </p>
            )}
            {catalogue && catalogue.list.length > 0 && lines.map((draft, index) => {
              const product = catalogue.products.get(draft.productId);
              const line = cartLines[index];
              const unit = line ? cartLineUnitPrice(line, catalogue) : null;
              return (
                <div key={draft.key} className="space-y-3 rounded-xl border border-border bg-card p-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_96px_auto]">
                    <Select value={draft.productId} onValueChange={(v) => chooseProduct(draft.key, v)}>
                      <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}><SelectValue placeholder="Choose a product" /></SelectTrigger>
                      <SelectContent>
                        {catalogue.list.map((p) => (
                          <SelectItem key={p.id} value={p.id}>{p.isBundle ? `${p.name} (bundle)` : p.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={SHOP_MAX_QUANTITY}
                      aria-label="Quantity"
                      value={draft.quantity}
                      onChange={(e) => updateLine(draft.key, { quantity: e.target.value })}
                      className={FORM_INPUT_CLS}
                    />
                    <button
                      type="button"
                      aria-label="Remove item"
                      disabled={lines.length === 1}
                      onClick={() => setLines((rows) => rows.filter((r) => r.key !== draft.key))}
                      className="flex h-10 w-10 items-center justify-center justify-self-end rounded-xl border border-border bg-card text-muted-foreground transition-colors hover:border-destructive/50 hover:text-destructive disabled:pointer-events-none disabled:opacity-40"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {product && !product.isBundle && product.variants.length > 1 && (
                    <Select value={draft.variantId} onValueChange={(v) => updateLine(draft.key, { variantId: v })}>
                      <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}><SelectValue placeholder="Choose the option" /></SelectTrigger>
                      <SelectContent>
                        {product.variants.map((v) => (
                          <SelectItem key={v.id} value={v.id} disabled={v.stock <= 0}>{optionText(v)}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  {product && !product.isBundle && product.variants.length === 1 && (
                    <p className="text-xs text-muted-foreground">{optionText(product.variants[0])}</p>
                  )}

                  {product?.isBundle && (
                    <div className="space-y-2 border-l border-border pl-3">
                      {product.items.map((item) => {
                        const itemProduct = catalogue.products.get(item.productId);
                        const fixed = item.fixedVariantId ? catalogue.variants.get(item.fixedVariantId) : null;
                        return (
                          <div key={item.id} className="space-y-1">
                            <p className="text-xs font-semibold">{item.quantity}× {itemProduct?.name ?? "Product"}</p>
                            {item.fixedVariantId ? (
                              <p className="text-xs text-muted-foreground">{fixed ? optionText(fixed) : "Option no longer on sale"}</p>
                            ) : (
                              <Select
                                value={draft.picks[item.id] ?? ""}
                                onValueChange={(v) => updateLine(draft.key, { picks: { ...draft.picks, [item.id]: v } })}
                              >
                                <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}><SelectValue placeholder="Choose the option" /></SelectTrigger>
                                <SelectContent>
                                  {(itemProduct?.variants ?? []).map((v) => (
                                    <SelectItem key={v.id} value={v.id} disabled={v.stock <= 0}>{optionText(v)}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {line && unit != null && (
                    <p className="text-right text-xs text-muted-foreground">
                      {formatIDR(unit)} each · <span className="font-semibold text-foreground">{formatIDR(unit * line.quantity)}</span>
                    </p>
                  )}
                </div>
              );
            })}
            {catalogue && catalogue.list.length > 0 && (
              <button
                type="button"
                data-help="desk-add-item"
                disabled={lines.length >= SHOP_MAX_ORDER_LINES}
                onClick={() => setLines((rows) => [...rows, newLine()])}
                className={SECONDARY_BTN}
              >
                <Plus className="h-4 w-4" /> Add Item
              </button>
            )}
          </div>

          <div data-help="desk-method" className="space-y-2">
            <Label className={FORM_LABEL_CLS}>Paid with</Label>
            <div className={cn(SEGMENTED_GROUP_CLS, "w-full sm:w-auto")}>
              {PAID_METHODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPaidMethod(m)}
                  className={cn(SEGMENTED_ITEM_CLS, "flex-1 sm:flex-none", paidMethod === m ? "bg-accent text-background" : "text-muted-foreground hover:text-foreground")}
                >
                  {SHOP_PAID_METHOD_LABELS[m]}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className={FORM_LABEL_CLS}>Note (optional)</Label>
            <Textarea
              rows={2}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Only staff see this note"
              className={cn(FORM_INPUT_CLS, "resize-none")}
            />
          </div>

          <div data-help="desk-total" className="flex items-baseline justify-between rounded-xl border border-border bg-muted/30 px-4 py-3">
            <span className={FORM_LABEL_CLS}>Total to take</span>
            <span className="font-display text-2xl font-black tabular-nums text-accent">{formatIDR(total)}</span>
          </div>
          {shortText && !error && <p className="text-sm text-destructive">{shortText}</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter className="flex shrink-0 flex-row items-center justify-end gap-2 border-t border-border/60 px-6 py-4">
          <button type="button" disabled={saving} onClick={() => onOpenChange(false)} className={SECONDARY_BTN}>Cancel</button>
          <button type="button" data-help="desk-submit" disabled={saving || !catalogue} onClick={() => void submit()} className={PRIMARY_BTN}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Record Sale
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
