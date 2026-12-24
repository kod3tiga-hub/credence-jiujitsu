import { useMemo, useState } from "react";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { useQuery } from "@tanstack/react-query";
import { Boxes, Filter, ImageIcon, Pencil, Search, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { StatBar } from "@/components/admin/StatBar";
import { StatusChip } from "@/components/shared/StatusChip";
import { useAuthContext } from "@/contexts/AuthContext";
import { canAccessAdminPath } from "@/lib/adminAccess";
import { FORM_INPUT_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import {
  INVENTORY_FILTERS,
  buildInventoryRows,
  filterInventoryRows,
  inventorySummary,
  lowStockLineText,
  type InventoryFilter,
  type InventoryProductInput,
} from "@/lib/shopInventory";
import { shopCategoryLabel } from "@/lib/shopProducts";
import { cn } from "@/lib/utils";
import { ADMIN_SHOP_INVENTORY_KEY, fetchInventoryCounts } from "@/services/shop/shopInventoryData";

const ORDERS_PATH = "/admin/merch/orders";

interface InventoryPanelProps {
  products: InventoryProductInput[];
  loading: boolean;
  lowStock: number;
  filter: InventoryFilter;
  onFilterChange: (filter: InventoryFilter) => void;
  /** Opens the product editor to restock this product. */
  onRestock: (productId: string) => void;
  /** Opens Shop settings (the low-stock line). */
  onChangeLowStock: () => void;
}

/**
 * Merch Products → Inventory: stock per option, the low-stock flag at the
 * shared line, what open orders set aside, and open "Notify me" requests. Rows and filters live in
 * `src/lib/shopInventory.ts`; restocking goes through the product editor.
 */
export function InventoryPanel({ products, loading, lowStock, filter, onFilterChange, onRestock, onChangeLowStock }: InventoryPanelProps) {
  const { isModerator, managedAdminPermissions } = useAuthContext();
  // A moderator without the Merch Orders grant sees no orders (RLS) - hide the columns instead of zeros.
  const withOrders = canAccessAdminPath(ORDERS_PATH, { isModerator, permissions: managedAdminPermissions });
  const [search, setSearch] = useState("");

  const countsQ = useQuery({
    queryKey: [...ADMIN_SHOP_INVENTORY_KEY, withOrders],
    queryFn: () => fetchInventoryCounts(withOrders),
    staleTime: 0,
    refetchInterval: 60_000,
  });

  const rows = useMemo(
    () => buildInventoryRows(products, countsQ.data?.setAside ?? new Map(), countsQ.data?.requests ?? new Map(), lowStock),
    [products, countsQ.data, lowStock],
  );
  const shown = filterInventoryRows(rows, filter, search);
  const summary = inventorySummary(rows);
  const showOrders = withOrders && !!countsQ.data?.setAside;

  const toggle = (next: InventoryFilter) => onFilterChange(filter === next ? "all" : next);

  return (
    <div className="space-y-6">
      <div data-help="inventory-stats">
        <StatBar
          stats={[
            { label: "OPTIONS ON SALE", value: summary.options, onClick: () => onFilterChange("all"), isActive: filter === "all" },
            { label: "LOW STOCK", value: summary.low, tone: "warning", onClick: () => toggle("restock"), isActive: filter === "restock" },
            { label: "SOLD OUT", value: summary.soldOut, tone: "error", onClick: () => toggle("sold_out"), isActive: filter === "sold_out" },
            { label: "NOTIFY ME REQUESTS", value: countsQ.data ? summary.requests : "—", onClick: () => toggle("requested"), isActive: filter === "requested" },
          ]}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            data-help="inventory-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Product, size or colour"
            className={cn(FORM_INPUT_CLS, "pl-9")}
          />
        </div>
        <Select value={filter} onValueChange={(v) => onFilterChange(v as InventoryFilter)}>
          <SelectTrigger
            data-help="inventory-filter"
            className={cn(FORM_SELECT_TRIGGER_CLS, "w-full sm:w-[230px]", filter !== "all" && "border-accent bg-accent/5")}
          >
            <Filter className="mr-2 h-4 w-4" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {INVENTORY_FILTERS.map((f) => (
              <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div data-help="inventory-low-line" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span>{lowStockLineText(lowStock)}</span>
        <button
          type="button"
          data-help="inventory-change-line"
          onClick={onChangeLowStock}
          className="flex items-center gap-1 font-semibold text-accent hover:underline"
        >
          <Settings2 className="h-3.5 w-3.5" /> Change
        </button>
      </div>

      <div data-help="inventory-table" className="overflow-hidden rounded-xl bg-muted/30">
        {loadFailed(countsQ) ? (
          <AdminLoadFailed title="Couldn't load the stock counts" queries={[countsQ]} className="m-4" />
        ) : loading || countsQ.isPending ? (
          <div className="p-8 text-center text-muted-foreground">
            Loading...
            <AdminSlowLine className="mt-2" />
          </div>
        ) : shown.length === 0 ? (
          <div className="p-8 text-center">
            <Boxes className="mx-auto mb-4 h-12 w-12 text-muted-foreground/50" />
            <p className="text-muted-foreground">
              {rows.length === 0 ? "No options on sale yet" : "No options match this filter"}
            </p>
          </div>
        ) : (
          <>
            {(search || filter !== "all") && (
              <div className="border-b border-border px-4 py-2 text-xs text-muted-foreground">
                Showing {shown.length} of {rows.length} options
              </div>
            )}
            <div className="overflow-x-auto">
              <table className={cn("w-full", showOrders ? "min-w-[860px]" : "min-w-[680px]")}>
                <thead className="sticky top-0 z-10 bg-muted/50">
                  <tr className="border-b border-accent/20">
                    <th className="p-3 text-left text-xs font-black">Product</th>
                    <th className="p-3 text-left text-xs font-black">Option</th>
                    <th className="p-3 text-left text-xs font-black">Available</th>
                    {showOrders && <th className="p-3 text-left text-xs font-black">Set aside</th>}
                    {showOrders && <th className="p-3 text-left text-xs font-black">On shelf</th>}
                    <th className="p-3 text-left text-xs font-black">Notify me</th>
                    <th className="p-3 text-right text-xs font-black">Restock</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.variantId} data-help="inventory-row" className="border-b border-accent/10 hover:bg-muted/20">
                      <td className="p-3 text-sm">
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-10 shrink-0 overflow-hidden rounded bg-muted">
                            {r.image ? (
                              <img src={r.image} alt="" className="h-full w-full object-cover" />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center">
                                <ImageIcon className="h-4 w-4 text-muted-foreground/50" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-foreground">{r.productName}</p>
                            <p className="text-xs text-muted-foreground">{shopCategoryLabel(r.category)}</p>
                          </div>
                          {r.productHidden && <StatusChip tone="neutral">Hidden</StatusChip>}
                        </div>
                      </td>
                      <td className="p-3 text-sm text-muted-foreground">{r.option || "One option"}</td>
                      <td className="p-3 text-sm">
                        <StatusChip tone={r.tone}>{r.available <= 0 ? "Sold out" : r.available}</StatusChip>
                      </td>
                      {showOrders && <td className="p-3 text-sm tabular-nums text-muted-foreground">{r.setAside || "—"}</td>}
                      {showOrders && <td className="p-3 text-sm tabular-nums text-foreground">{r.onShelf}</td>}
                      <td className="p-3 text-sm tabular-nums text-muted-foreground">
                        {r.requests > 0 ? (
                          <span className="font-semibold text-foreground">{r.requests} waiting</span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="p-3 text-right">
                        <Tooltip delayDuration={0}>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              data-help="inventory-restock"
                              aria-label={`Restock ${r.productName}`}
                              onClick={() => onRestock(r.productId)}
                              className="h-8 w-8 hover:bg-accent/10 hover:text-foreground"
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent side="top">Open the product to change its stock</TooltipContent>
                        </Tooltip>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
