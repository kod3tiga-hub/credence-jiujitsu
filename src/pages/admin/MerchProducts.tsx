import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Plus, Pencil, Trash2, Package, ImageIcon, Search, Ruler, Save, Boxes } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatBar } from "@/components/admin/StatBar";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatIDR } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AdminTabsBar } from "@/components/admin/AdminTabsBar";
import { FORM_INPUT_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { deletedNothing, toastNotDeleted } from "@/lib/adminDelete";
import { PRODUCT_IN_USE_MESSAGE, SHOP_CATEGORIES, isProductInUseError, priceRange, saleIsOn, shopCategoryLabel, shopPriceNow, stockTone, variantLabel } from "@/lib/shopProducts";
import { StatusChip } from "@/components/shared/StatusChip";
import { ProductEditorDialog, type ShopProductRow } from "@/components/admin/merch/ProductEditorDialog";
import { InventoryPanel } from "@/components/admin/merch/InventoryPanel";
import ShopSettingsDialog from "@/components/admin/merch/ShopSettingsDialog";
import { AdminPageTabs } from "@/components/admin/AdminPageTabs";
import { isInventoryFilter, type InventoryFilter } from "@/lib/shopInventory";
import { SHOP_SETTINGS_KEY, fetchShopSettings } from "@/services/shop/shopOrderAdminData";
import { ADMIN_SHOP_INVENTORY_KEY } from "@/services/shop/shopInventoryData";
import { SHOP_CATALOGUE_KEY } from "@/services/shop/shopMemberData";

/** Filter value for bundles (they keep their own category, or none). */
const NO_PRODUCTS: ShopProductRow[] = [];
const BUNDLES = "__bundles";

/** The page's two views; `?view=inventory` opens the second (the staff Low Stock alert links there). */
type ProductsView = "products" | "inventory";

type GuideCat = "tees" | "gi" | "shorts";

const GUIDE_CATEGORIES: { key: GuideCat; label: string }[] = [
  { key: "tees",   label: "Tees & Rashguards" },
  { key: "gi",     label: "BJJ Gi" },
  { key: "shorts", label: "Shorts & Spats" },
];

const GUIDE_COLS: Record<GuideCat, { key: string; label: string }[]> = {
  tees: [
    { key: "shoulder",      label: "Shoulder" },
    { key: "chest",         label: "Chest" },
    { key: "length",        label: "Length*" },
    { key: "sleeve_width",  label: "Slv W" },
    { key: "sleeve_length", label: "Slv L" },
    { key: "neck_opening",  label: "Neck" },
    { key: "rib_width",     label: "Rib" },
  ],
  gi: [
    { key: "height", label: "Height" },
    { key: "weight", label: "Weight" },
    { key: "chest",  label: "Chest" },
    { key: "notes",  label: "Notes" },
  ],
  shorts: [
    { key: "waist",       label: "Waist" },
    { key: "hip",         label: "Hip" },
    { key: "inseam",      label: "Inseam" },
    { key: "fits_weight", label: "Fits Wt" },
  ],
};

interface GuideRow {
  id: string | null;
  category: string;
  size_label: string;
  measurements: Record<string, string | number>;
  display_order: number;
}

export default function MerchProducts() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const view: ProductsView = searchParams.get("view") === "inventory" ? "inventory" : "products";
  const stockParam = searchParams.get("stock");
  const inventoryFilter: InventoryFilter = isInventoryFilter(stockParam) ? stockParam : "all";
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ShopProductRow | null>(null);
  const [guideTab, setGuideTab] = useState<string>(GUIDE_CATEGORIES[0].key);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleteGuideTarget, setDeleteGuideTarget] = useState<{ cat: GuideCat; idx: number } | null>(null);

  const [search, setSearch] = useState("");
  const [filterCategory, setFilterCategory] = useState("All");

  const [guideRows, setGuideRows] = useState<Record<GuideCat, GuideRow[]>>({ tees: [], gi: [], shorts: [] });
  const [guideSaving, setGuideSaving] = useState(false);
  const [guideDialogOpen, setGuideDialogOpen] = useState(false);

  const { toast } = useToast();

  // Each product with all its variants (switched-off ones too - the editor shows the active
  // ones) and, for a bundle, its items. Staff see every row.
  const fetchProducts = async (): Promise<ShopProductRow[]> => {
    const { data, error } = await supabase
      .from("products")
      .select("*, product_variants(*), bundle_items!bundle_items_bundle_id_fkey(*)")
      .order("display_order", { ascending: true });
    if (error) throw error;
    return (data || []).map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      category: p.category,
      images: Array.isArray(p.images) ? (p.images as string[]) : p.image_url ? [p.image_url] : [],
      uses_gi_sizing: !!p.uses_gi_sizing,
      is_active: !!p.is_active,
      display_order: p.display_order ?? 0,
      is_bundle: !!p.is_bundle,
      price: Number(p.price),
      sale_percent: p.sale_percent,
      sale_ends_at: p.sale_ends_at,
      variants: (p.product_variants ?? []).map((v) => ({ ...v, price: Number(v.price) })),
      items: p.bundle_items ?? [],
    }));
  };

  const productsQuery = useQuery({
    queryKey: ["admin", "merch-products"],
    queryFn: fetchProducts,
    staleTime: 60_000,
  });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data: products = NO_PRODUCTS, isPending: loading } = productsQuery;

  // The shared low-stock line (Shop settings, default 3) colours the stock chips.
  const { data: shopSettings } = useQuery({ queryKey: [...SHOP_SETTINGS_KEY], queryFn: fetchShopSettings, staleTime: 60_000 });
  const lowStock = shopSettings?.lowStockThreshold ?? 3;

  /** Switches view (and the inventory filter) in the URL, so a link or a refresh lands on it. */
  const setView = (next: ProductsView, filter: InventoryFilter = "all") => {
    const params = new URLSearchParams(searchParams);
    if (next === "inventory") params.set("view", "inventory");
    else params.delete("view");
    if (next === "inventory" && filter !== "all") params.set("stock", filter);
    else params.delete("stock");
    setSearchParams(params, { replace: true });
  };

  const openCreateDialog = () => { setEditing(null); setDialogOpen(true); };
  const openEditDialog = (product: ShopProductRow) => { setEditing(product); setDialogOpen(true); };

  // The storefront (public /merch, the member shop, Home's sale row) reads its own
  // `["shop-catalogue"]` cache: refresh it too, or a changed price, stock count or hidden
  // product keeps showing there.
  function invalidateProducts() {
    void queryClient.invalidateQueries({ queryKey: ["admin", "merch-products"] });
    void queryClient.invalidateQueries({ queryKey: [...ADMIN_SHOP_INVENTORY_KEY] });
    void queryClient.invalidateQueries({ queryKey: [...SHOP_CATALOGUE_KEY] });
  }

  const handleDelete = async () => {
    if (!deleteId) return;
    if (refusedOffline("Couldn't delete the product")) return;
    const { data: removed, error } = await supabase.from("products").delete().eq("id", deleteId).select("id");
    if (error) {
      if (isProductInUseError(error)) toast({ title: "Not deleted", description: PRODUCT_IN_USE_MESSAGE, variant: "destructive" });
      else showFailureToast({ title: "Couldn't delete the product", error, unchanged: "The product is still there." });
    } else if (deletedNothing(removed)) toastNotDeleted();
    else { toast({ title: "Product deleted" }); invalidateProducts(); }
    setDeleteId(null);
  };

  const toggleActive = async (product: ShopProductRow) => {
    const title = `Couldn't turn ${product.name} ${product.is_active ? "off" : "on"}`;
    if (refusedOffline(title)) return;
    // The answer is checked: a refused switch must not look saved.
    const { error } = await supabase.from("products").update({ is_active: !product.is_active }).eq("id", product.id);
    if (error) showFailureToast({ title, error, unchanged: "Nothing was changed." });
    invalidateProducts();
  };

  const fetchGuide = async (): Promise<Record<GuideCat, GuideRow[]>> => {
    const { data, error } = await supabase
      .from("size_guide_rows")
      .select("*")
      .order("display_order", { ascending: true });
    // Thrown: an unread guide shown as empty tables could be saved over the real one.
    if (error) throw error;
    const grouped: Record<GuideCat, GuideRow[]> = { tees: [], gi: [], shorts: [] };
    (data || []).forEach((r: any) => {
      if (r.category in grouped) {
        grouped[r.category as GuideCat].push({
          id: r.id,
          category: r.category,
          size_label: r.size_label,
          measurements: (r.measurements || {}) as Record<string, string | number>,
          display_order: r.display_order,
        });
      }
    });
    return grouped;
  };

  const guideQuery = useQuery({
    queryKey: ["admin", "size-guide"],
    queryFn: fetchGuide,
    staleTime: 60_000,
  });
  const fetchedGuideRows = guideQuery.data;

  useEffect(() => {
    if (fetchedGuideRows) setGuideRows(fetchedGuideRows);
  }, [fetchedGuideRows]);

  const updateGuideCell = (cat: GuideCat, idx: number, field: string, value: string) => {
    setGuideRows(prev => {
      const rows = [...prev[cat]];
      if (field === "size_label") {
        rows[idx] = { ...rows[idx], size_label: value };
      } else {
        rows[idx] = { ...rows[idx], measurements: { ...rows[idx].measurements, [field]: value } };
      }
      return { ...prev, [cat]: rows };
    });
  };

  const addGuideRow = (cat: GuideCat) => {
    const emptyMeasurements = Object.fromEntries(GUIDE_COLS[cat].map(c => [c.key, ""]));
    setGuideRows(prev => ({
      ...prev,
      [cat]: [
        ...prev[cat],
        { id: null, category: cat, size_label: "", measurements: emptyMeasurements, display_order: prev[cat].length },
      ],
    }));
  };

  const deleteGuideRow = async (cat: GuideCat, idx: number) => {
    const row = guideRows[cat][idx];
    if (row.id) {
      if (refusedOffline("Couldn't delete the size row")) return;
      const { data: removed, error } = await supabase.from("size_guide_rows").delete().eq("id", row.id).select("id");
      if (error) { showFailureToast({ title: "Couldn't delete the size row", error, unchanged: "The row is still in the size guide." }); return; }
      if (deletedNothing(removed)) { toastNotDeleted(); return; }
    }
    setGuideRows(prev => ({ ...prev, [cat]: prev[cat].filter((_, i) => i !== idx) }));
    void queryClient.invalidateQueries({ queryKey: ["size-guide"] });
  };

  const handleDeleteGuideRow = async () => {
    if (!deleteGuideTarget) return;
    const { cat, idx } = deleteGuideTarget;
    setDeleteGuideTarget(null);
    await deleteGuideRow(cat, idx);
  };

  const saveGuide = async (cat: GuideCat) => {
    if (refusedOffline("Couldn't save the size guide")) return;
    setGuideSaving(true);
    const rows = guideRows[cat];
    // One row at a time, each answer checked: a refused row is never reported as saved.
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const payload = {
        category: cat,
        size_label: row.size_label,
        measurements: row.measurements,
        display_order: i,
      };
      const { data, error } = row.id
        ? await supabase.from("size_guide_rows").update(payload).eq("id", row.id).select().single()
        : await supabase.from("size_guide_rows").insert(payload).select().single();
      if (error) {
        showFailureToast({
          title: "Couldn't save the size guide",
          error,
          // A new row whose answer was lost may exist already without its id here, so a second save is not promised safe.
          next: `${i > 0 ? "The rows above the failed one were saved. " : ""}Your changes are still on screen — reload the page to check the guide before saving again; if it keeps happening, tap Copy details and send them to the developer.`,
        });
        setGuideSaving(false);
        return;
      }
      if (!row.id && data) {
        setGuideRows(prev => {
          const updated = [...prev[cat]];
          updated[i] = { ...updated[i], id: data.id };
          return { ...prev, [cat]: updated };
        });
      }
    }
    toast({ title: "Size guide saved" });
    // The storefront's Size Guide dialog reads its own `["size-guide"]` cache.
    void queryClient.invalidateQueries({ queryKey: ["size-guide"] });
    setGuideSaving(false);
  };

  const displayedProducts = products.filter((p) => {
    const matchSearch = p.name.toLowerCase().includes(search.toLowerCase());
    const matchCat =
      filterCategory === "All" || (filterCategory === BUNDLES ? p.is_bundle : !p.is_bundle && p.category === filterCategory);
    return matchSearch && matchCat;
  });

  // Category filter: the shop's categories plus any older one still on a product.
  const filterCategories = [
    ...SHOP_CATEGORIES.map((c) => c.value as string),
    ...[...new Set(products.filter((p) => !p.is_bundle && p.category).map((p) => p.category as string))].filter(
      (c) => !SHOP_CATEGORIES.some((k) => k.value === c),
    ),
  ];

  const activeVariants = (p: ShopProductRow) => p.variants.filter((v) => v.is_active).sort((a, b) => a.display_order - b.display_order);
  /** The lowest regular price: a bundle's price, or a product's cheapest option. */
  const basePrice = (p: ShopProductRow) => (p.is_bundle ? p.price : priceRange(activeVariants(p).map((v) => v.price))?.min ?? 0);

  const avgPrice = products.length
    ? Math.round(products.reduce((sum, p) => sum + basePrice(p), 0) / products.length)
    : 0;
  const totalStock = products.filter((p) => !p.is_bundle).reduce((sum, p) => sum + activeVariants(p).reduce((n, v) => n + v.stock, 0), 0);
  const activeCount = products.filter((p) => p.is_active).length;

  return (
    <div className="space-y-6">

      <AdminPageHeader
        title="MERCH PRODUCTS"
        subtitle="Manage merchandise inventory"
        actions={
          <>
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  data-help="products-size-guide"
                  onClick={() => setGuideDialogOpen(true)}
                  className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
                  aria-label="Open size guide manager"
                >
                  <Ruler className="w-4 h-4 text-foreground" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Open size guide manager</TooltipContent>
            </Tooltip>
            <button
              type="button"
              data-help="products-add"
              onClick={openCreateDialog}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2"
            >
              <span className="text-xl leading-none">+</span>Add Product
            </button>
          </>
        }
      />

      <AdminPageTabs
        aria-label="Merch products view"
        data-help="products-tabs"
        value={view}
        onValueChange={(v) => setView(v)}
        items={[
          { value: "products", label: "Products", icon: Package, help: "products-tab-products" },
          { value: "inventory", label: "Inventory", icon: Boxes, help: "products-tab-inventory" },
        ]}
      />

      {/* A failed load is the recovery box, never zero products and "No products yet". */}
      {loadFailed(productsQuery) ? (
        <AdminLoadFailed title="Couldn't load the products" queries={[productsQuery]} />
      ) : view === "inventory" ? (
        <InventoryPanel
          products={products}
          loading={loading}
          lowStock={lowStock}
          filter={inventoryFilter}
          onFilterChange={(f) => setView("inventory", f)}
          onRestock={(id) => {
            const product = products.find((p) => p.id === id);
            if (product) openEditDialog(product);
          }}
          onChangeLowStock={() => setSettingsOpen(true)}
        />
      ) : (
      <>
      <div data-help="products-stats">
      <StatBar stats={[
        { label: "TOTAL PRODUCTS", value: products.length },
        { label: "ACTIVE", value: activeCount },
        { label: "AVG PRICE", value: products.length ? formatIDR(avgPrice) : "—", valueClass: "!text-xl" },
        { label: "TOTAL STOCK", value: totalStock },
      ]} />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products..."
            data-help="products-search"
            className={cn(FORM_INPUT_CLS, "pl-9")}
          />
        </div>
        <Select value={filterCategory} onValueChange={setFilterCategory}>
          <SelectTrigger data-help="products-category-filter" className={cn(FORM_SELECT_TRIGGER_CLS, "w-44", filterCategory !== "All" && "border-accent bg-accent/5")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All Categories</SelectItem>
            {filterCategories.map((c) => (
              <SelectItem key={c} value={c}>{shopCategoryLabel(c)}</SelectItem>
            ))}
            <SelectItem value={BUNDLES}>Bundles</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div data-help="products-table" className="bg-muted/30 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-muted-foreground">
            Loading...
            <AdminSlowLine className="mt-2" />
          </div>
        ) : displayedProducts.length === 0 ? (
          <div className="p-8 text-center">
            <Package className="w-12 h-12 mx-auto text-muted-foreground/50 mb-4" />
            <p className="text-muted-foreground">
              {products.length === 0 ? "No products yet" : "No products match your search"}
            </p>
          </div>
        ) : (
          <>
            {(search || filterCategory !== "All") && (
              <div className="px-4 py-2 border-b border-border text-xs text-muted-foreground">
                Showing {displayedProducts.length} of {products.length} products
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px]">
                <thead className="bg-muted/50 sticky top-0 z-10">
                  <tr className="border-b border-accent/20">
                    <th className="text-left p-3 font-black text-xs">Product</th>
                    <th className="text-left p-3 font-black text-xs">Category</th>
                    <th className="text-left p-3 font-black text-xs">Photos</th>
                    <th className="text-left p-3 font-black text-xs">Price</th>
                    <th className="text-left p-3 font-black text-xs">Stock</th>
                    <th className="text-left p-3 font-black text-xs">Active</th>
                    <th className="text-right p-3 font-black text-xs">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {displayedProducts.map((product) => {
                    const variants = activeVariants(product);
                    const prices = priceRange(variants.map((v) => v.price));
                    const onSale = saleIsOn(product.sale_percent, product.sale_ends_at);
                    const photoCount = product.images?.length || 0;
                    return (
                      <tr key={product.id} data-help="products-row" className="border-b border-accent/10 hover:bg-muted/20">
                        <td className="p-3 text-sm text-muted-foreground">
                          <div className="flex items-center gap-3">
                            <div className="w-12 h-12 bg-muted rounded overflow-hidden shrink-0">
                              {product.images?.[0] ? (
                                <img src={product.images[0]} alt={product.name} className="w-full h-full object-cover" />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center">
                                  <ImageIcon className="w-5 h-5 text-muted-foreground/50" />
                                </div>
                              )}
                            </div>
                            <p className="font-medium text-foreground">{product.name}</p>
                          </div>
                        </td>
                        <td className="p-3 text-sm text-muted-foreground">
                          <Badge variant="secondary">{product.is_bundle ? "Bundle" : shopCategoryLabel(product.category)}</Badge>
                        </td>
                        <td className="p-3 text-sm text-muted-foreground">
                          {photoCount > 0 ? (
                            <HoverCard>
                              <HoverCardTrigger asChild>
                                <span className="text-accent font-medium cursor-default">
                                  {photoCount} photo{photoCount === 1 ? "" : "s"}
                                </span>
                              </HoverCardTrigger>
                              <HoverCardContent className="w-48 p-2">
                                <img src={product.images[0]} alt="" className="w-full h-44 object-cover rounded" />
                              </HoverCardContent>
                            </HoverCard>
                          ) : (
                            <span className="text-muted-foreground text-xs">—</span>
                          )}
                        </td>
                        <td data-help="products-price-cell" className="p-3 text-sm text-muted-foreground">
                          {product.is_bundle ? (
                            <span>{formatIDR(onSale ? shopPriceNow(product.price, product.sale_percent, product.sale_ends_at) : product.price)}</span>
                          ) : prices ? (
                            <span>
                              {prices.min === prices.max ? "" : "from "}
                              {formatIDR(onSale ? shopPriceNow(prices.min, product.sale_percent, product.sale_ends_at) : prices.min)}
                            </span>
                          ) : (
                            <span className="text-xs">—</span>
                          )}
                          {onSale && <span className="block text-xs text-accent font-semibold">−{product.sale_percent}% sale</span>}
                        </td>
                        <td className="p-3 text-sm text-muted-foreground">
                          {product.is_bundle ? (
                            <span className="text-xs">
                              {product.items.length} item{product.items.length === 1 ? "" : "s"}
                            </span>
                          ) : (
                            <div data-help="products-stock-cell" className="flex flex-wrap gap-1 max-w-[240px]">
                              {variants.map((v) => (
                                <StatusChip key={v.id} tone={stockTone(v.stock, lowStock)}>
                                  {variantLabel(v.size, v.colour) ? `${variantLabel(v.size, v.colour)}: ` : ""}
                                  {v.stock}
                                </StatusChip>
                              ))}
                              {variants.length === 0 && <span className="text-xs text-muted-foreground">No options</span>}
                            </div>
                          )}
                        </td>
                        <td className="p-3 text-sm text-muted-foreground">
                          <Switch data-help="products-active-toggle" checked={product.is_active} onCheckedChange={() => toggleActive(product)} />
                        </td>
                        <td className="p-3 text-sm text-muted-foreground">
                          <div className="flex items-center justify-end gap-1">
                            <Tooltip delayDuration={0}>
                              <TooltipTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 hover:bg-accent/10 hover:text-foreground"
                                  data-help="products-edit"
                                  onClick={() => openEditDialog(product)}
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent side="top">Edit product</TooltipContent>
                            </Tooltip>
                            <Tooltip delayDuration={0}>
                              <TooltipTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                  data-help="products-delete"
                                  onClick={() => setDeleteId(product.id)}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent side="top">Delete product</TooltipContent>
                            </Tooltip>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      </>
      )}

      <Dialog open={guideDialogOpen} onOpenChange={setGuideDialogOpen}>
        <DialogContent className="max-w-5xl w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
          <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
            <DialogTitle className="text-2xl font-black tracking-wider">
              <span className="text-muted-foreground/50">MANAGE</span>{" "}
              <span className="text-foreground">SIZE GUIDE</span>
            </DialogTitle>
          </DialogHeader>

          <div
            className="flex-1 overflow-y-auto px-6 py-5
              [&::-webkit-scrollbar]:w-1.5
              [&::-webkit-scrollbar-track]:bg-transparent
              [&::-webkit-scrollbar-thumb]:bg-sage/40
              [&::-webkit-scrollbar-thumb]:rounded-full
              [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
            style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}
          >
            {loadFailed(guideQuery) ? (
              <AdminLoadFailed title="Couldn't load the size guide" queries={[guideQuery]} />
            ) : guideQuery.isPending ? (
              <div className="space-y-3">
                <div className="h-48 animate-pulse rounded-xl bg-muted/30" />
                <AdminSlowLine />
              </div>
            ) : (
            <Tabs value={guideTab} onValueChange={setGuideTab}>
              {/* "Tees & Rashguards" and friends do not fit a phone-width dialog */}
              <div data-help="products-guide-tabs">
                <AdminTabsBar
                  breakpoint="sm"
                  className="mb-4"
                  value={guideTab}
                  onValueChange={setGuideTab}
                  items={GUIDE_CATEGORIES.map((c) => ({ value: c.key, label: c.label }))}
                />
              </div>

              {GUIDE_CATEGORIES.map((c) => (
                <TabsContent key={c.key} value={c.key} className="space-y-3">
                  <div data-help="products-guide-table" className="bg-muted/30 rounded-xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[420px]">
                        <thead className="bg-muted/50 sticky top-0 z-10">
                          <tr className="border-b border-accent/20">
                            <th className="text-left p-3 font-black text-xs w-20">Size</th>
                            {GUIDE_COLS[c.key].map((col) => (
                              <th key={col.key} className="text-left p-3 font-black text-xs whitespace-nowrap">{col.label}</th>
                            ))}
                            <th className="w-10 p-3" />
                          </tr>
                        </thead>
                        <tbody>
                          {guideRows[c.key].map((row, idx) => (
                            <tr key={idx} className="border-b border-accent/10">
                              <td className="p-2">
                                <Input
                                  value={row.size_label}
                                  onChange={(e) => updateGuideCell(c.key, idx, "size_label", e.target.value)}
                                  className={cn(FORM_INPUT_CLS, "h-8 w-full text-sm font-medium")}
                                  placeholder="S"
                                />
                              </td>
                              {GUIDE_COLS[c.key].map((col) => (
                                <td key={col.key} className="p-2">
                                  <Input
                                    value={String(row.measurements?.[col.key] ?? "")}
                                    onChange={(e) => updateGuideCell(c.key, idx, col.key, e.target.value)}
                                    className={cn(FORM_INPUT_CLS, "h-8 w-full min-w-[60px] text-sm")}
                                    placeholder="—"
                                  />
                                </td>
                              ))}
                              <td className="p-2">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                  data-help="products-guide-delete-row"
                                  onClick={() => setDeleteGuideTarget({ cat: c.key, idx })}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              </td>
                            </tr>
                          ))}
                          {guideRows[c.key].length === 0 && (
                            <tr>
                              <td
                                colSpan={GUIDE_COLS[c.key].length + 2}
                                className="text-center text-muted-foreground py-6 text-sm"
                              >
                                No sizes yet — click "Add Size" below to start
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      data-help="products-guide-add"
                      onClick={() => addGuideRow(c.key)}
                      className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors flex items-center gap-2"
                    >
                      <Plus className="w-4 h-4" /> Add Size
                    </button>
                    <button
                      type="button"
                      data-help="products-guide-save"
                      onClick={() => saveGuide(c.key)}
                      disabled={guideSaving}
                      className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
                    >
                      <Save className="w-4 h-4" />{guideSaving ? "Saving..." : "Save Changes"}
                    </button>
                  </div>

                  {c.key === "tees" && (
                    <p className="text-xs text-muted-foreground italic">
                      *Length measured from center rib. All values in cm.
                    </p>
                  )}
                </TabsContent>
              ))}
            </Tabs>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <ShopSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />

      <ProductEditorDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        product={editing}
        products={products}
        onSaved={invalidateProducts}
      />

      <AlertDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent className="rounded-3xl sm:rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl font-black tracking-wider">
              <span className="text-muted-foreground/50">DELETE</span>{" "}
              <span className="text-foreground">PRODUCT</span>
            </AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. The product will be permanently removed from the store.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors h-auto">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              data-help="products-delete-confirm"
              onClick={handleDelete}
              className="rounded-xl bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90 transition-colors h-auto flex items-center gap-2"
            >
              <Trash2 className="w-4 h-4" /> Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deleteGuideTarget} onOpenChange={() => setDeleteGuideTarget(null)}>
        <AlertDialogContent className="rounded-3xl sm:rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl font-black tracking-wider">
              <span className="text-muted-foreground/50">DELETE</span>{" "}
              <span className="text-foreground">SIZE ROW</span>
            </AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. The size row will be permanently removed from the size guide.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors h-auto">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              data-help="products-guide-delete-confirm"
              onClick={handleDeleteGuideRow}
              className="rounded-xl bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90 transition-colors h-auto flex items-center gap-2"
            >
              <Trash2 className="w-4 h-4" /> Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </div>
  );
}
