import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { orderProofProblem, useInvalidateMemberShop, useShopCart, SIZE_GUIDE_COLUMNS, useSizeGuideRows } from "@/hooks/usePortalShop";
import { submitShopOrderProof } from "@/services/shop/shopOrderService";
import { shopOrderErrorMessage } from "@/lib/shopOrderStatus";
import { toast } from "@/hooks/use-toast";
import { cartItemCount } from "@/lib/shopCart";
import { colourState, optionAxes, sizeState, type OptionChoice, type ShopVariant } from "@/lib/shopCatalogue";
import { sizeGuideCategory } from "@/services/portal/shop";
import { getOptimizedImageUrl } from "@/lib/imageDelivery";
import { formatIDR } from "@/lib/format";
import { statusToneColor } from "@/lib/statusTone";
import { cn } from "@/lib/utils";
import { PORTAL_PATHS } from "@/components/portal/portalRoutes";

/**
 * Pieces shared by the member Shop, product page and cart: the product photo, the cart button with
 * its count, the size × colour picker, the quantity stepper, the price line and the size guide
 * table; and the payment-proof upload of My Orders and the order page.
 */

const SAGE = "#8db097";

/** A product photo, or its name on the design's #1a1a1a placeholder. */
export function ProductImage({ product, index = 0, width = 600, className }: {
  product: { name: string; images: string[] };
  index?: number;
  width?: number;
  className?: string;
}) {
  const src = product.images?.[index];
  if (!src)
    return (
      <div className={cn("flex h-full w-full items-center justify-center bg-portal-raised p-3 text-center text-[13px] font-semibold text-portal-dim", className)}>
        {product.name}
      </div>
    );
  return (
    <img
      src={getOptimizedImageUrl(src, { width, quality: 80, format: "webp" })}
      alt={product.name}
      loading="lazy"
      className={cn("h-full w-full object-cover", className)}
    />
  );
}

/** The bag icon with the number of units in the cart; opens the cart. */
export function CartButton({ className }: { className?: string }) {
  const navigate = useNavigate();
  const { lines } = useShopCart();
  const count = cartItemCount(lines);
  return (
    <button
      type="button"
      onClick={() => navigate(PORTAL_PATHS.cart)}
      aria-label={count ? `Cart, ${count} ${count === 1 ? "item" : "items"}` : "Cart, empty"}
      className={cn("relative flex h-12 min-w-12 items-center justify-center gap-2 rounded-xl border border-portal-edge bg-transparent px-3 text-white", className)}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
        <path d="M3 6h18M16 10a4 4 0 0 1-8 0" />
      </svg>
      {count > 0 && (
        <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-portal-sage px-1 text-[12px] font-extrabold tabular-nums text-portal-bg">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </button>
  );
}

/** The price in effect, the normal price crossed out and the sale while one runs. */
export function PriceLine({ price, was, from, salePercent, size = "md" }: {
  price: number;
  was?: number | null;
  from?: boolean;
  salePercent?: number | null;
  size?: "sm" | "md" | "lg";
}) {
  return (
    <span className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
      <span className={cn("font-bold text-white", size === "lg" ? "text-[28px] font-extrabold" : size === "md" ? "text-[20px]" : "text-[17px]")}>
        {from && <span className="mr-1 text-[0.7em] font-semibold text-portal-sub">from</span>}
        {formatIDR(price)}
      </span>
      {was != null && <span className={cn("text-portal-dim line-through", size === "sm" ? "text-[13px]" : "text-[15px]")}>{formatIDR(was)}</span>}
      {salePercent != null && (
        <span className="whitespace-nowrap rounded-md border border-[rgba(141,176,151,.4)] px-1.5 py-px text-[12px] font-bold text-portal-sage">{salePercent}% off</span>
      )}
    </span>
  );
}

function OptionButton({ label, state, on, onClick }: { label: string; state: "in_stock" | "sold_out" | "missing"; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      disabled={state === "missing"}
      onClick={onClick}
      className="flex min-h-11 min-w-14 flex-col items-center justify-center rounded-xl border px-3 py-1.5 text-[15px] font-semibold"
      style={{
        borderColor: on ? SAGE : "#333333",
        background: on ? "rgba(141,176,151,.12)" : "transparent",
        color: state === "in_stock" ? "#ffffff" : "#8a8a8a",
        opacity: state === "missing" ? 0.35 : 1,
        cursor: state === "missing" ? "not-allowed" : "pointer",
      }}
    >
      <span style={{ textDecoration: state === "sold_out" ? "line-through" : "none" }}>{label}</span>
    </button>
  );
}

/**
 * Size and colour buttons for one product's options. A sold-out option can still be chosen
 * (crossed out) so the member can ask "Notify me"; an option that does not exist is disabled.
 */
export function OptionPicker({ variants, choice, onSize, onColour, guide }: {
  variants: ShopVariant[];
  choice: OptionChoice;
  onSize: (size: string) => void;
  onColour: (colour: string) => void;
  /** The "Size guide" link beside the Size label. */
  guide?: React.ReactNode;
}) {
  const { sizes, colours } = optionAxes(variants);
  return (
    <div className="flex flex-col gap-3.5">
      {sizes.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[14px] font-bold text-white">Size{choice.size ? ` · ${choice.size}` : ""}</span>
            {guide}
          </div>
          <div role="radiogroup" aria-label="Size" className="flex flex-wrap gap-2">
            {sizes.map((s) => (
              <OptionButton key={s} label={s} state={sizeState(variants, s, choice.colour)} on={choice.size === s} onClick={() => onSize(s)} />
            ))}
          </div>
        </div>
      )}
      {colours.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-[14px] font-bold text-white">Colour{choice.colour ? ` · ${choice.colour}` : ""}</span>
          <div role="radiogroup" aria-label="Colour" className="flex flex-wrap gap-2">
            {colours.map((c) => (
              <OptionButton key={c} label={c} state={colourState(variants, c, choice.size)} on={choice.colour === c} onClick={() => onColour(c)} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** − n + with the bounds greyed out. */
export function QuantityStepper({ value, max, onChange, compact = false }: { value: number; max: number; onChange: (n: number) => void; compact?: boolean }) {
  const h = compact ? "h-10 w-10" : "h-12 w-12";
  const lessOff = value <= 1;
  const moreOff = value >= max;
  return (
    <div className="flex items-center rounded-xl border border-portal-edge bg-portal-card">
      <button type="button" aria-label="Decrease quantity" disabled={lessOff} onClick={() => onChange(value - 1)} className={cn(h, "border-0 bg-transparent text-[22px]")} style={{ color: lessOff ? "#4d4d4d" : "#ffffff" }}>−</button>
      <span className="min-w-8 text-center text-[17px] font-semibold tabular-nums text-white">{value}</span>
      <button type="button" aria-label="Increase quantity" disabled={moreOff} onClick={() => onChange(value + 1)} className={cn(h, "border-0 bg-transparent text-[22px]")} style={{ color: moreOff ? "#4d4d4d" : "#ffffff" }}>+</button>
    </div>
  );
}

/** The stock note under a picker: amber while few are left. */
export function StockNote({ text, few }: { text: string; few?: boolean }) {
  return <span className="text-[14px]" style={{ color: few ? statusToneColor("warning") : "#a6a6a6" }}>{text}</span>;
}

/** The admin's size guide for the product's kind (tees, gi or shorts). */
export function SizeGuideTable({ product, enabled }: { product: { usesGiSizing: boolean; category: string | null; name: string }; enabled: boolean }) {
  const kind = sizeGuideCategory({ uses_gi_sizing: product.usesGiSizing, category: product.category, name: product.name });
  const { data = [] } = useSizeGuideRows(enabled);
  const cols = SIZE_GUIDE_COLUMNS[kind];
  const head = ["Size", ...cols.map((c) => c.label)];
  const rows = data.filter((r) => r.category === kind).map((r) => [r.size_label, ...cols.map((c) => String(r.measurements?.[c.key] ?? "—"))]);
  const grid = { gridTemplateColumns: `repeat(${head.length}, minmax(0,1fr))` };
  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-portal-edge">
      <div className="grid gap-2 bg-portal-raised px-4 py-3" style={grid}>
        {head.map((c) => <span key={c} className="text-[13px] font-bold text-portal-sub">{c}</span>)}
      </div>
      {rows.map((r, i) => (
        <div key={i} className="grid gap-2 border-t border-portal-line px-4 py-3" style={grid}>
          {r.map((c, j) => <span key={j} className={cn("text-[15px]", j ? "text-portal-soft" : "font-semibold text-white")}>{c}</span>)}
        </div>
      ))}
      {rows.length === 0 && <div className="border-t border-portal-line px-4 py-3 text-[15px] text-portal-sub">The academy hasn’t added this size guide yet.</div>}
    </div>
  );
}

/**
 * "Upload payment proof" for a transfer order: `pick(orderId)` opens the file chooser, the file is
 * checked against the bucket's limits and sent with `submitShopOrderProof()`. Render `field` once.
 */
export function useOrderProofUpload() {
  const invalidate = useInvalidateMemberShop();
  const input = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const pick = (id: string) => { setTarget(id); input.current?.click(); };
  const onFile = async (f: File | null) => {
    if (!f || !target) return;
    const problem = orderProofProblem(f);
    if (problem) {
      toast({ title: "Error", description: problem, variant: "destructive" });
      return;
    }
    setBusyId(target);
    try {
      await submitShopOrderProof(target, f);
      invalidate();
      toast({ title: "Payment proof sent. The academy will check it." });
    } catch (e) {
      toast({ title: "Error", description: shopOrderErrorMessage(e, "Could not send the payment proof. Please try again."), variant: "destructive" });
    } finally {
      setBusyId(null);
      setTarget(null);
      if (input.current) input.current.value = "";
    }
  };
  const field = <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" onChange={(e) => onFile(e.target.files?.[0] || null)} />;
  return { pick, busyId, field };
}
