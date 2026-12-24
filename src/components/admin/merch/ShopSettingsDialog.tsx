import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { Loader2, Save } from "lucide-react";
import { z } from "zod";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuthContext } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from "@/lib/formStyles";
import {
  SHOP_DESK_EXPIRY_MAX,
  SHOP_TRANSFER_EXPIRY_MAX,
  SHOP_UNPAID_ORDER_LIMIT_MAX,
  SHOP_UNPAID_ORDER_LIMIT_MIN,
  shopOrderErrorMessage,
} from "@/lib/shopOrderStatus";
import { SHOP_LOW_STOCK_MAX, SHOP_LOW_STOCK_MIN } from "@/lib/shopInventory";
import { cn } from "@/lib/utils";
import { SHOP_SETTINGS_KEY, fetchShopSettings, updateShopSettings } from "@/services/shop/shopOrderAdminData";
import { ADMIN_SHOP_INVENTORY_KEY } from "@/services/shop/shopInventoryData";
import { PRIMARY_BTN, SECONDARY_BTN } from "@/components/admin/merch/merchButtons";

/**
 * Shop settings (`shop_settings`): how long a transfer order waits for its proof, how long a
 * pay-at-desk order waits to be collected, the unpaid-order limit, and the
 * low-stock line of the inventory view and the staff Low Stock alert. Opened from
 * Merch Orders and from Merch Products → Inventory.
 */

const whole = (label: string, min: number, max: number) =>
  z.number({ invalid_type_error: `Enter ${label}.` }).int(`${label[0].toUpperCase()}${label.slice(1)} must be a whole number.`)
    .min(min, `Choose ${label} from ${min} to ${max}.`).max(max, `Choose ${label} from ${min} to ${max}.`);

const settingsSchema = z.object({
  transferExpiryDays: whole("the days to pay", 1, SHOP_TRANSFER_EXPIRY_MAX),
  deskExpiryDays: whole("the days to collect", 1, SHOP_DESK_EXPIRY_MAX),
  maxUnpaidOrders: whole("the unpaid-order limit", SHOP_UNPAID_ORDER_LIMIT_MIN, SHOP_UNPAID_ORDER_LIMIT_MAX),
  lowStockThreshold: whole("the low-stock line", SHOP_LOW_STOCK_MIN, SHOP_LOW_STOCK_MAX),
});

const FIELDS = [
  {
    key: "transferExpiryDays",
    help: "settings-transfer-days",
    label: "Days to pay by bank transfer",
    hint: `A transfer order with no payment proof after this many days expires, and its items go back on sale. 1 to ${SHOP_TRANSFER_EXPIRY_MAX}.`,
    max: SHOP_TRANSFER_EXPIRY_MAX,
    min: 1,
  },
  {
    key: "deskExpiryDays",
    help: "settings-desk-days",
    label: "Days to collect a pay-at-desk order",
    hint: `A pay-at-desk order not collected after this many days expires, and its items go back on sale. 1 to ${SHOP_DESK_EXPIRY_MAX}.`,
    max: SHOP_DESK_EXPIRY_MAX,
    min: 1,
  },
  {
    key: "maxUnpaidOrders",
    help: "settings-unpaid-limit",
    label: "How many unpaid orders one member can have at a time.",
    hint: `A member who reaches it must pay for or cancel an order before placing another. ${SHOP_UNPAID_ORDER_LIMIT_MIN} to ${SHOP_UNPAID_ORDER_LIMIT_MAX}.`,
    max: SHOP_UNPAID_ORDER_LIMIT_MAX,
    min: SHOP_UNPAID_ORDER_LIMIT_MIN,
  },
  {
    key: "lowStockThreshold",
    help: "settings-low-stock",
    label: "Low stock at",
    hint: `An option with this many or fewer left is flagged in the inventory, and staff get a Low Stock alert when an order takes it there. 0 flags only sold-out options. ${SHOP_LOW_STOCK_MIN} to ${SHOP_LOW_STOCK_MAX}.`,
    max: SHOP_LOW_STOCK_MAX,
    min: SHOP_LOW_STOCK_MIN,
  },
] as const;

type FieldKey = (typeof FIELDS)[number]["key"];

interface ShopSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function ShopSettingsDialog({ open, onOpenChange }: ShopSettingsDialogProps) {
  const queryClient = useQueryClient();
  const { user } = useAuthContext();
  const [values, setValues] = useState<Record<FieldKey, string>>({ transferExpiryDays: "", deskExpiryDays: "", maxUnpaidOrders: "", lowStockThreshold: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const settingsQ = useQuery({ queryKey: [...SHOP_SETTINGS_KEY], queryFn: fetchShopSettings, enabled: open, staleTime: 0 });

  // Seed the form once per opening, from the row as it is now.
  useEffect(() => {
    if (!open) return;
    setError("");
    if (!settingsQ.data) return;
    setValues({
      transferExpiryDays: String(settingsQ.data.transferExpiryDays),
      deskExpiryDays: String(settingsQ.data.deskExpiryDays),
      maxUnpaidOrders: String(settingsQ.data.maxUnpaidOrders),
      lowStockThreshold: String(settingsQ.data.lowStockThreshold),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seed once per opening, never over unsaved edits
  }, [open, !!settingsQ.data]);

  const save = async () => {
    const num = (v: string) => (v === "" ? NaN : Number(v));
    const parsed = settingsSchema.safeParse({
      transferExpiryDays: num(values.transferExpiryDays),
      deskExpiryDays: num(values.deskExpiryDays),
      maxUnpaidOrders: num(values.maxUnpaidOrders),
      lowStockThreshold: num(values.lowStockThreshold),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || "Please check the form.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      const { transferExpiryDays, deskExpiryDays, maxUnpaidOrders, lowStockThreshold } = parsed.data;
      await updateShopSettings({ transferExpiryDays, deskExpiryDays, maxUnpaidOrders, lowStockThreshold }, user?.id ?? null);
      toast({ title: "Shop settings saved", description: "Order rules apply to orders placed from now on; the low-stock line applies straight away." });
      void queryClient.invalidateQueries({ queryKey: [...SHOP_SETTINGS_KEY] });
      void queryClient.invalidateQueries({ queryKey: [...ADMIN_SHOP_INVENTORY_KEY] });
      onOpenChange(false);
    } catch (e) {
      setError(shopOrderErrorMessage(e, "The settings could not be saved. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !saving && onOpenChange(o)}>
      <DialogContent className="flex max-h-[90vh] w-full max-w-lg flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:rounded-3xl">
        <DialogHeader className="shrink-0 px-6 pb-4 pt-6">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">SHOP</span> <span className="text-foreground">SETTINGS</span>
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 pb-5">
          {/* A failed read is the recovery box - never the fields on their defaults, which Save would write. */}
          {loadFailed(settingsQ) ? (
            <AdminLoadFailed title="Couldn't load the shop settings" queries={[settingsQ]} />
          ) : !settingsQ.data ? (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">Loading…</p>
              <AdminSlowLine />
            </div>
          ) : (
            FIELDS.map((f) => (
              <div key={f.key} data-help={f.help} className="space-y-1.5">
                <Label htmlFor={`shop-setting-${f.key}`} className={FORM_LABEL_CLS}>{f.label}</Label>
                <Input
                  id={`shop-setting-${f.key}`}
                  type="number"
                  inputMode="numeric"
                  min={f.min}
                  max={f.max}
                  value={values[f.key]}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                  className={cn(FORM_INPUT_CLS, "w-32")}
                />
                <p className="text-[11px] text-muted-foreground">{f.hint}</p>
              </div>
            ))
          )}
          <p className="text-xs text-muted-foreground">
            A change to the order rules applies to orders placed from now on. An open order keeps its deadline — use <strong>Extend</strong> on the order to give it more time.
          </p>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter className="flex shrink-0 flex-row items-center justify-end gap-2 border-t border-border/60 px-6 py-4">
          <button type="button" disabled={saving} onClick={() => onOpenChange(false)} className={SECONDARY_BTN}>Cancel</button>
          <button type="button" data-help="settings-save" disabled={saving || !settingsQ.data} onClick={() => void save()} className={PRIMARY_BTN}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save Settings
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
