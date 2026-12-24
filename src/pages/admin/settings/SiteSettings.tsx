import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import ThemedDatePicker from "@/components/ui/themed-date-picker";
import PhoneNumberInput from "@/components/ui/phone-number-input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { FAILURE_NEXT_FORM_KEPT, showFailureToast } from "@/components/shared/failureToast";
import { refuseWhileOffline } from "@/lib/offline";
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from "@/lib/formStyles";
import { BANK_ACCOUNTS_KEY, parseBankAccounts, type BankAccount } from "@/lib/bankAccounts";
import { DEFAULT_SIGNER_TITLE, INVOICE_SIGNER_KEY, parseInvoiceSigner, type InvoiceSigner } from "@/lib/invoiceDocument";
import { SITE_OPTIONS_QUERY_KEY } from "@/hooks/useSiteOptions";
import { SIGNUP_WELCOME_QUERY_KEY } from "@/hooks/useSignupWelcome";
import { SHOW_HELP_TOOLS_QUERY_KEY } from "@/hooks/useShowHelpTools";
import { SHOW_ASK_QUERY_KEY } from "@/hooks/useShowAsk";
import { EMPTY_SIGNUP_WELCOME, parseSignupWelcome, serializeSignupWelcome, SIGNUP_WELCOME_KEY, SIGNUP_WELCOME_NOTE_MAX, SIGNUP_WELCOME_SIGN_OFF, type SignupWelcome } from "@/lib/signupWelcome";
import PageImageUpload from "@/components/admin/content/PageImageUpload";
import { Textarea } from "@/components/ui/textarea";
import { FORM_TEXTAREA_CLS } from "@/lib/formStyles";
import {
  FileSignature,
  HandHeart,
  Landmark,
  Loader2,
  Phone,
  Plus,
  X,
  Save,
  SlidersHorizontal,
} from "lucide-react";

// Only settings the site actually reads: the address comes from Settings → Locations, the social
// links from Homepage → Footer, and the brand colours from the CSS theme. Old rows for those keys
// may remain in the table, unread.
interface SiteSettings {
  contact_phone: string;
  maintenance_mode: boolean;
  allow_registrations: boolean;
  system_go_live_date: string;
  show_help_tools: boolean;
  show_ask: boolean;
}

// site_settings is a key/value (EAV) table: one row per setting, keyed by
// setting_key with the raw value in setting_value (text). Each field below maps
// to its own row. Booleans are stored as "true"/"false" strings to match the
// existing rows (e.g. allow_same_day_booking).
const SETTING_KEYS: (keyof SiteSettings)[] = [
  "contact_phone", "maintenance_mode", "allow_registrations", "system_go_live_date", "show_help_tools", "show_ask",
];
const BOOLEAN_KEYS = new Set<keyof SiteSettings>(["maintenance_mode", "allow_registrations", "show_help_tools", "show_ask"]);
const inputClassName =
  FORM_INPUT_CLS;
const labelClassName =
  FORM_LABEL_CLS;

export default function SiteSettings() {
  const { toast } = useToast();
  // Defaults match an absent row (src/lib/siteOptions.ts, src/lib/helpTools.ts): site open,
  // sign-up open, help tools and Ask shown.
  const [settings, setSettings] = useState<SiteSettings>({
    contact_phone: "",
    maintenance_mode: false,
    allow_registrations: true,
    system_go_live_date: "",
    show_help_tools: true,
    show_ask: true,
  });

  // The accounts members transfer to (member portal: Upload payment proof, How to purchase).
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  // Who signs the downloadable invoice PDF (name + title, no signature image).
  const [signer, setSigner] = useState<InvoiceSigner>({ name: "", title: DEFAULT_SIGNER_TITLE });
  // The head coach's welcome on the last screen of the member sign-up.
  const [welcome, setWelcome] = useState<SignupWelcome>(EMPTY_SIGNUP_WELCOME);
  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();

  // Its own admin key with `staleTime: 0`: this is an edit form, so it
  // must start from the database, never from the public `["site-settings"]` cache,
  // which is kept indefinitely and persisted to localStorage.
  const settingsQuery = useQuery({
    queryKey: ["admin", "site-settings"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("site_settings")
        .select("setting_key, setting_value");
      if (error) throw error;
      return data || [];
    },
    staleTime: 0,
  });
  const { data: savedRows, isPending: loading } = settingsQuery;

  // Seed the form once per visit - a later refetch must not overwrite unsaved edits.
  const seeded = useRef(false);
  useEffect(() => {
    if (!savedRows || seeded.current) return;
    seeded.current = true;
    const map = new Map<string, unknown>(savedRows.map((row) => [row.setting_key, row.setting_value]));
    setBankAccounts(parseBankAccounts(map.get(BANK_ACCOUNTS_KEY)));
    setSigner(parseInvoiceSigner(map.get(INVOICE_SIGNER_KEY)));
    setWelcome(parseSignupWelcome(map.get(SIGNUP_WELCOME_KEY)));
    setSettings((prev) => {
      const next = { ...prev };
      for (const key of SETTING_KEYS) {
        if (!map.has(key)) continue;
        const raw = map.get(key);
        if (BOOLEAN_KEYS.has(key)) {
          Reflect.set(next, key, raw === true || raw === "true");
        } else {
          Reflect.set(next, key, raw == null ? "" : String(raw));
        }
      }
      return next;
    });
  }, [savedRows]);


  const updateSetting = <K extends keyof SiteSettings>(
    key: K,
    value: SiteSettings[K],
  ) => {
    setSettings((current) => ({ ...current, [key]: value }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      refuseWhileOffline("change");
      const rows: { setting_key: string; setting_value: string }[] = SETTING_KEYS.map((key) => ({
        setting_key: key,
        setting_value: BOOLEAN_KEYS.has(key)
          ? (settings[key] ? "true" : "false")
          : String(settings[key] ?? ""),
      }));
      const incomplete = bankAccounts.some((a) => (a.bank.trim() || a.number.trim()) && !(a.bank.trim() && a.number.trim()));
      if (incomplete) {
        toast({ title: "Bank account incomplete", description: "Each bank account needs a bank name and an account number.", variant: "destructive" });
        return;
      }
      rows.push({
        setting_key: BANK_ACCOUNTS_KEY,
        setting_value: JSON.stringify(
          bankAccounts
            .map((a) => ({ bank: a.bank.trim(), number: a.number.trim(), holder: a.holder.trim() }))
            .filter((a) => a.bank && a.number),
        ),
      });
      rows.push({
        setting_key: INVOICE_SIGNER_KEY,
        setting_value: JSON.stringify({ name: signer.name.trim(), title: signer.title.trim() || DEFAULT_SIGNER_TITLE }),
      });
      if ((welcome.name.trim() && !welcome.note.trim()) || (!welcome.name.trim() && welcome.note.trim())) {
        toast({ title: "Sign-up welcome incomplete", description: "Fill in both the name and the note, or leave both empty to hide the card.", variant: "destructive" });
        return;
      }
      rows.push({ setting_key: SIGNUP_WELCOME_KEY, setting_value: serializeSignupWelcome(welcome) });

      const { error } = await supabase
        .from("site_settings")
        .upsert(rows, { onConflict: "setting_key" });

      if (error) throw error;
      // The rest of the app reads `["site-settings"]` - the go-live date behind the
      // Legacy badge, the contact details, maintenance mode. It never goes stale on
      // its own and is persisted for 24 h, so it is refreshed here or the old values stay.
      void queryClient.invalidateQueries({ queryKey: ["site-settings"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "site-settings"] });
      void queryClient.invalidateQueries({ queryKey: SITE_OPTIONS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: SIGNUP_WELCOME_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: SHOW_HELP_TOOLS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: SHOW_ASK_QUERY_KEY });
      toast({
        title: "Settings saved",
        description: "Your website configuration has been updated.",
      });
    } catch (error) {
      console.error("Error saving settings:", error);
      // One upsert for every setting, so a refusal saved none of them.
      showFailureToast({ title: "Couldn't save the settings", error, unchanged: "Nothing was saved.", next: FAILURE_NEXT_FORM_KEPT });
    } finally {
      setSaving(false);
    }
  };

  // A failed read is the recovery box - never the form on its defaults, which a save would
  // write over the real settings.
  if (loadFailed(settingsQuery)) {
    return (
      <div className="space-y-6">
        <AdminPageHeader
          title="SITE SETTINGS"
          subtitle="Configure your academy website settings."
        />
        <AdminLoadFailed title="Couldn't load the site settings" queries={[settingsQuery]} />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <AdminPageHeader
          title="SITE SETTINGS"
          subtitle="Configure your academy website settings."
        />
        <AdminSlowLine />
        <div className="grid gap-6 lg:grid-cols-2">
          {[1, 2].map((item) => (
            <div
              key={item}
              className="h-64 animate-pulse rounded-2xl border border-border bg-muted/30"
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="SITE SETTINGS"
        subtitle="Configure your academy website settings."
        actions={
          <button
            type="button"
            data-help="site-settings-save"
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90 disabled:pointer-events-none disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            {saving ? "Saving..." : "Save Changes"}
          </button>
        }
      />

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section data-help="site-settings-contact" className="rounded-2xl border border-border bg-muted/30 p-6">
          <div className="mb-5 flex items-center gap-3">
            <div className="rounded-xl bg-accent/10 p-2">
              <Phone className="h-4 w-4 text-accent" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black tracking-wide text-accent">
                CONTACT
              </h2>
              <p className="text-xs text-muted-foreground">
                Shown on the Locations page.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="contact-phone" className={labelClassName}>
              Contact Phone
            </Label>
            <PhoneNumberInput
              id="contact-phone"
              value={settings.contact_phone}
              onChange={(value) => updateSetting("contact_phone", value)}
            />
          </div>
        </section>

        <section data-help="site-settings-options" className="rounded-2xl border border-border bg-muted/30 p-6">
          <div className="mb-5 flex items-center gap-3">
            <div className="rounded-xl bg-accent/10 p-2">
              <SlidersHorizontal className="h-4 w-4 text-accent" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black tracking-wide text-accent">
                SITE OPTIONS
              </h2>
              <p className="text-xs text-muted-foreground">
                Control public access, account creation and the admin help tools.
              </p>
            </div>
          </div>

          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            <div data-help="site-settings-maintenance" className="flex items-center justify-between gap-4 p-4">
              <div>
                <Label htmlFor="maintenance-mode" className="font-semibold">
                  Maintenance Mode
                </Label>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Visitors and members see only the maintenance page. Admins and moderators still see the whole site.
                </p>
              </div>
              <Switch
                id="maintenance-mode"
                checked={settings.maintenance_mode}
                onCheckedChange={(checked) => updateSetting("maintenance_mode", checked)}
                className="data-[state=checked]:bg-accent"
              />
            </div>
            <div data-help="site-settings-registrations" className="flex items-center justify-between gap-4 p-4">
              <div>
                <Label htmlFor="allow-registrations" className="font-semibold">
                  Allow New Registrations
                </Label>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Off: the Create Account form is closed. Members you add in Admin still get an account.
                </p>
              </div>
              <Switch
                id="allow-registrations"
                checked={settings.allow_registrations}
                onCheckedChange={(checked) => updateSetting("allow_registrations", checked)}
                className="data-[state=checked]:bg-accent"
              />
            </div>
            <div data-help="site-settings-go-live" className="flex items-center justify-between gap-4 p-4">
              <div>
                <Label htmlFor="go-live-date" className="font-semibold">
                  System Go-Live Date
                </Label>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Members who joined before this date are marked "Legacy" (they trained before the system).
                </p>
              </div>
              <ThemedDatePicker
                value={settings.system_go_live_date}
                onChange={(value) => updateSetting("system_go_live_date", value)}
                allowClear={false}
                fromYear={2000}
                className="h-10 w-44 shrink-0"
              />
            </div>
            {/* Admin only, both switches: this page is not grantable, and the database refuses anyone else's write. */}
            <div data-help="site-settings-help-tools" className="flex items-center justify-between gap-4 p-4">
              <div>
                <Label htmlFor="show-help-tools" className="font-semibold">
                  Show Help Tools
                </Label>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Off: the Help buttons, the User Manual and walkthrough links disappear from the admin panel, for every staff account.
                </p>
              </div>
              <Switch
                id="show-help-tools"
                checked={settings.show_help_tools}
                onCheckedChange={(checked) => updateSetting("show_help_tools", checked)}
                className="data-[state=checked]:bg-accent"
              />
            </div>
            <div data-help="site-settings-ask" className="flex items-center justify-between gap-4 p-4">
              <div>
                <Label htmlFor="show-ask" className="font-semibold">
                  Show Ask
                </Label>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Off: the Ask button and its question box disappear from the admin panel, for every staff account.
                </p>
              </div>
              <Switch
                id="show-ask"
                checked={settings.show_ask}
                onCheckedChange={(checked) => updateSetting("show_ask", checked)}
                className="data-[state=checked]:bg-accent"
              />
            </div>
          </div>
        </section>

        <section data-help="site-settings-banks" className="rounded-2xl border border-border bg-muted/30 p-6 lg:col-span-2">
          <div className="mb-5 flex items-center gap-3">
            <div className="rounded-xl bg-accent/10 p-2">
              <Landmark className="h-4 w-4 text-accent" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black tracking-wide text-accent">
                BANK ACCOUNTS
              </h2>
              <p className="text-xs text-muted-foreground">
                Where members transfer for plans and shop orders. Shown in the member app with a Copy button.
              </p>
            </div>
          </div>
          <div className="space-y-2">
            {bankAccounts.map((a, i) => (
              <div key={i} data-help="site-settings-bank-row" data-help-private className="grid grid-cols-1 sm:grid-cols-[1fr_1.4fr_1.4fr_auto] gap-2 items-center bg-card border border-border/60 rounded-xl p-2">
                <Input
                  aria-label="Bank"
                  value={a.bank}
                  placeholder="BCA"
                  onChange={(e) => setBankAccounts((list) => list.map((x, j) => (j === i ? { ...x, bank: e.target.value } : x)))}
                  className={inputClassName}
                />
                <Input
                  aria-label="Account number"
                  value={a.number}
                  placeholder="123 456 7890"
                  inputMode="numeric"
                  onChange={(e) => setBankAccounts((list) => list.map((x, j) => (j === i ? { ...x, number: e.target.value } : x)))}
                  className={inputClassName}
                />
                <Input
                  aria-label="Account holder"
                  value={a.holder}
                  placeholder="Credence Jiu Jitsu"
                  onChange={(e) => setBankAccounts((list) => list.map((x, j) => (j === i ? { ...x, holder: e.target.value } : x)))}
                  className={inputClassName}
                />
                <button
                  type="button"
                  data-help="site-settings-remove-bank"
                  onClick={() => setBankAccounts((list) => list.filter((_, j) => j !== i))}
                  className="rounded-lg p-1 text-destructive hover:bg-destructive/10 transition-colors shrink-0 justify-self-end"
                  aria-label="Remove bank account"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            {bankAccounts.length === 0 && (
              <p className="text-sm text-muted-foreground">No bank account yet. Members are told to ask the front desk for the account number.</p>
            )}
            <button
              type="button"
              data-help="site-settings-add-bank"
              onClick={() => setBankAccounts((list) => [...list, { bank: "", number: "", holder: "" }])}
              className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors flex items-center gap-2"
            >
              <Plus className="w-4 h-4" /> Add bank account
            </button>
          </div>
        </section>
        <section data-help="site-settings-invoice-signer" className="rounded-2xl border border-border bg-muted/30 p-6 lg:col-span-2">
          <div className="mb-5 flex items-center gap-3">
            <div className="rounded-xl bg-accent/10 p-2">
              <FileSignature className="h-4 w-4 text-accent" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black tracking-wide text-accent">
                INVOICE SIGNER
              </h2>
              <p className="text-xs text-muted-foreground">
                Printed at the bottom of every invoice PDF that admins and members download.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="invoice-signer-name" className={labelClassName}>
                Signer Name
              </Label>
              <Input
                id="invoice-signer-name"
                value={signer.name}
                maxLength={60}
                placeholder="e.g. Juliana"
                onChange={(event) => setSigner((s) => ({ ...s, name: event.target.value }))}
                className={inputClassName}
              />
              <p className="text-xs text-muted-foreground">Empty: the invoice shows only the signature line and the title.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invoice-signer-title" className={labelClassName}>
                Title
              </Label>
              <Input
                id="invoice-signer-title"
                value={signer.title}
                maxLength={60}
                placeholder={DEFAULT_SIGNER_TITLE}
                onChange={(event) => setSigner((s) => ({ ...s, title: event.target.value }))}
                className={inputClassName}
              />
            </div>
          </div>
        </section>
        <section data-help="site-settings-signup-welcome" className="rounded-2xl border border-border bg-muted/30 p-6 lg:col-span-2">
          <div className="mb-5 flex items-center gap-3">
            <div className="rounded-xl bg-accent/10 p-2">
              <HandHeart className="h-4 w-4 text-accent" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black tracking-wide text-accent">
                SIGN-UP WELCOME
              </h2>
              <p className="text-xs text-muted-foreground">
                The head coach's welcome on the last screen of the member sign-up. Hidden while the name or the note is empty.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="signup-welcome-name" className={labelClassName}>Name</Label>
              <Input id="signup-welcome-name" value={welcome.name} maxLength={60} placeholder="e.g. Coach Dimas"
                onChange={(event) => setWelcome((w) => ({ ...w, name: event.target.value }))} className={inputClassName} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="signup-welcome-title" className={labelClassName}>Title</Label>
              <Input id="signup-welcome-title" value={welcome.title} maxLength={60} placeholder="Head Coach"
                onChange={(event) => setWelcome((w) => ({ ...w, title: event.target.value }))} className={inputClassName} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="signup-welcome-note" className={labelClassName}>Welcome Note</Label>
              <Textarea id="signup-welcome-note" value={welcome.note} maxLength={SIGNUP_WELCOME_NOTE_MAX} rows={3}
                placeholder="2–3 sentences in the coach's own words."
                onChange={(event) => setWelcome((w) => ({ ...w, note: event.target.value }))} className={FORM_TEXTAREA_CLS} />
              <p className="text-xs text-muted-foreground">
                "{SIGNUP_WELCOME_SIGN_OFF}" is added at the end if the note does not already say it. {welcome.note.length}/{SIGNUP_WELCOME_NOTE_MAX}
              </p>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <PageImageUpload label="Photo" folder="signup-welcome" spec="avatar"
                value={welcome.photoUrl} onChange={(url) => setWelcome((w) => ({ ...w, photoUrl: url }))} />
              <p className="text-xs text-muted-foreground">Optional. Without a photo the card shows the coach's initials.</p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
