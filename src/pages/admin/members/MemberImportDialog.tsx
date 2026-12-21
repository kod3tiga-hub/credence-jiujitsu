import { useEffect, useMemo, useState } from "react";
import { audienceForDob } from "@/lib/packageAudience";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import ThemedDatePicker from "@/components/ui/themed-date-picker";
import { birthDatePickerProps } from "@/lib/datePickerRanges";
import PhoneNumberInput from "@/components/ui/phone-number-input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Upload, Plus, X, Download, Loader2, CheckCircle2, AlertTriangle, Info, KeyRound, Copy, MessageCircle, Users } from "lucide-react";
import { invokeEdgeFunction } from "@/lib/edgeFunctions";
import { isLegacyMember } from "@/lib/memberTenure";
import { isPlaceholderEmail } from "@/lib/placeholderEmail";
import { canRegisterIndependently, UNDER_18_ADMIN_MESSAGE } from "@/lib/familyPolicy";
import { todayJakartaYmd } from "@/lib/format";
import { toast } from "@/hooks/use-toast";
import { failureOf } from "@/lib/failureMessage";
import { showFailureToast } from "@/components/shared/failureToast";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, SEGMENTED_TAB_CLS } from "@/lib/formStyles";
import { cn } from "@/lib/utils";
import { LEGACY_TAG_CLS } from "@/lib/tagStyles";
import { downloadReport } from "@/lib/reportExport";
import { whatsappLink } from "@/lib/whatsapp";
import StudioSheetImport from "./StudioSheetImport";
import { TutorialVideo, TutorialVideoToggle } from "@/components/admin/TutorialVideo";
import { useClasses } from "@/hooks/useContent";
import {
  EMPTY_STUDIO_PROFILE, MEDICAL_NONE, medicalNotesError, programOptions, studioProfileErrors, studioProfilePayload,
  type StudioProfileForm,
} from "@/lib/memberProfileFields";
import { StudioAnswerFields } from "@/components/admin/members/StudioAnswerFields";
import type { ImportResult } from "./importResult";

type Props = {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
  goLiveDate: string | null;
  /**
   * "import" = bulk import of legacy members (Studio Sheet or Manual Entry).
   * "single" = an admin registering one new member.
   */
  mode?: "import" | "single";
};

type DraftRow = {
  _id: string;
  full_name: string;
  email: string;
  phone: string;
  gender: string;
  date_of_birth: string;
  belt_rank: string;
  belt_stripes: string;
  joined_at: string;
};

const BELTS = ["white", "blue", "purple", "brown", "black", "coral", "red"];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const newId = () => Math.random().toString(36).slice(2);

const blank = (joinedAt = ""): DraftRow => ({
  _id: newId(),
  full_name: "",
  email: "",
  phone: "",
  gender: "",
  date_of_birth: "",
  belt_rank: "white",
  belt_stripes: "0",
  joined_at: joinedAt,
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const isRealYmd = (value: string) => {
  if (!ISO.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

// The same rules and wording as the server's validateRow()
// (supabase/functions/bulk-import-members/validateRow.ts), which is the real gate -
// this copy only lets the admin fix a row before sending it.
// `requireEmail` is on for "Add Member": a member registered one by one is expected to
// sign in, and without a real address they could never receive a password-reset link.
const rowError = (r: DraftRow, requireEmail = false): string | null => {
  const name = r.full_name.trim().replace(/\s+/g, " ");
  if (!name) return "Name is required";
  if (name.length < 2 || name.length > 100) return "Name must be 2–100 characters";
  const email = r.email.trim();
  if (requireEmail && !email) return "Email is required so the member can sign in";
  if (email && !EMAIL_RE.test(email)) return "That email is not valid";
  if (email && isPlaceholderEmail(email)) {
    return requireEmail
      ? "Use the member's real email address — a placeholder can never receive a reset link"
      : "Leave the email empty instead of typing a placeholder address";
  }
  const phone = r.phone.trim();
  if (phone) {
    const digits = phone.replace(/\D/g, "").length;
    if (phone.length > 30 || digits < 8 || digits > 15) return "Phone number is not valid";
  }
  const dob = r.date_of_birth.trim();
  if (dob && (!isRealYmd(dob) || dob < "1900-01-01" || dob > todayJakartaYmd())) {
    return "Date of birth must be a real date (YYYY-MM-DD), not in the future";
  }
  if (dob && !canRegisterIndependently(dob)) return UNDER_18_ADMIN_MESSAGE;
  if (!isRealYmd(r.joined_at.trim())) return "Joined date must use the YYYY-MM-DD format";
  return null;
};

export default function MemberImportDialog({ open, onClose, onImported, goLiveDate, mode = "import" }: Props) {
  const isSingle = mode === "single";
  // A new member joins today by default; a legacy member gets the real date from the admin.
  const seedRows = () => [blank(isSingle ? todayJakartaYmd() : "")];
  const [rows, setRows] = useState<DraftRow[]>(seedRows);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [tab, setTab] = useState(isSingle ? "manual" : "sheet");
  // The how-to video for the open tab (Import Legacy Members only).
  const [showTutorial, setShowTutorial] = useState(false);
  // A loaded studio sheet is previewed as a wide table - only then does the dialog widen.
  const [sheetLoaded, setSheetLoaded] = useState(false);
  const wide = !result && tab === "sheet" && sheetLoaded;
  // Add Member: the rest of the studio's registration form, for the one member being added.
  const [details, setDetails] = useState<StudioProfileForm & { emergency_contact_name: string; emergency_contact_phone: string; medical_notes: string }>(
    { ...EMPTY_STUDIO_PROFILE, emergency_contact_name: "", emergency_contact_phone: "", medical_notes: "" });
  const { data: classes = [] } = useClasses();
  const showDetails = isSingle && rows.length === 1;
  const detailsError = showDetails
    ? Object.values(studioProfileErrors(details))[0] ?? medicalNotesError(details.medical_notes, false)
    : null;

  const validRows = useMemo(() => rows.filter((r) => rowError(r, isSingle) === null), [rows, isSingle]);
  const invalidCount = rows.length - validRows.length;
  const legacyCount = useMemo(
    () => validRows.filter((r) => isLegacyMember(r.joined_at, goLiveDate)).length,
    [validRows, goLiveDate],
  );

  const reset = () => {
    setRows(seedRows());
    setResult(null);
    setImporting(false);
    setTab(isSingle ? "manual" : "sheet");
    setShowTutorial(false);
    setDetails({ ...EMPTY_STUDIO_PROFILE, emergency_contact_name: "", emergency_contact_phone: "", medical_notes: "" });
  };

  const close = () => { reset(); onClose(); };

  // The dialog is never unmounted, so its state is refreshed on every open -
  // otherwise switching between "single" and "import" carries leftover rows over.
  useEffect(() => {
    if (open) reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode]);

  const updateRow = (id: string, patch: Partial<DraftRow>) =>
    setRows((prev) => prev.map((r) => (r._id === id ? { ...r, ...patch } : r)));
  const removeRow = (id: string) => setRows((prev) => (prev.length > 1 ? prev.filter((r) => r._id !== id) : prev));
  const addRow = () => setRows((prev) => [...prev, blank(todayJakartaYmd())]);

  const runImport = async () => {
    if (validRows.length === 0) {
      toast({ title: "Error", description: "There are no valid rows to import.", variant: "destructive" });
      return;
    }
    setImporting(true);
    setResult(null);
    try {
      const members = validRows.map((r) => ({
        full_name: r.full_name.trim(),
        email: r.email.trim() || undefined,
        phone: r.phone.trim() || undefined,
        gender: r.gender || undefined,
        date_of_birth: r.date_of_birth.trim() || undefined,
        belt_rank: r.belt_rank || "white",
        belt_stripes: Number(r.belt_stripes) || 0,
        joined_at: r.joined_at.trim(),
        ...(showDetails
          ? {
            ...studioProfilePayload(details),
            emergency_contact_name: details.emergency_contact_name.trim() || undefined,
            emergency_contact_phone: details.emergency_contact_phone.trim() || undefined,
            medical_notes: details.medical_notes.trim() || undefined,
          }
          : {}),
      }));
      const result = await invokeEdgeFunction<ImportResult>(
        "bulk-import-members",
        // The server needs the mode: Add Member requires a real email and is logged per member.
        { body: { mode, members } },
      );
      if (!result.success) throw failureOf(result);
      const res = result.data;
      setResult(res);
      if (res.created > 0) {
        toast({
          title: isSingle
            ? `${res.created > 1 ? `${res.created} members` : "Member"} registered — copy the temporary password.`
            : `${res.created} legacy members imported.`,
        });
        onImported();
      } else {
        toast({ title: "No new members were imported — see the details below.", tone: "info" });
      }
    } catch (e) {
      showFailureToast({ title: isSingle ? "Couldn't add the member" : "Couldn't import the members", error: e, also: "Check the Members list before trying again — some may have been added." });
    } finally {
      setImporting(false);
    }
  };

  const inputCls = `${FORM_INPUT_CLS} h-8 text-xs`;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) close(); }}>
      <DialogContent className={cn(
        "w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 overflow-hidden",
        // Sized to its content: the usual width, and most of the window once a sheet's
        // preview table is on screen. Height always follows the content.
        wide ? "max-w-[min(96vw,1600px)] max-h-[94vh]" : "max-w-5xl max-h-[90vh]",
      )}>
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">{isSingle ? "ADD" : "IMPORT"}</span>{" "}
            <span className="text-foreground">{isSingle ? "NEW MEMBER" : "LEGACY MEMBERS"}</span>
          </DialogTitle>
          <p className="text-xs text-muted-foreground">
            {isSingle ? (
              <>
                Register a new member. An account is created automatically and its temporary
                password is shown once when you save — hand it to the member. The email is
                required so they can reset it themselves later.
              </>
            ) : (
              <>
                Register members who already trained before this system went live. Put their real first training
                date in <span className="font-semibold">Joined</span> so they are not counted as new members.
              </>
            )}
          </p>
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
          {result ? (
            <ImportResultView result={result} isSingle={isSingle} onDone={close} onReset={() => setResult(null)} />
          ) : (
            <Tabs value={tab} onValueChange={setTab} className="w-full">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <TabsList className="inline-flex max-w-full rounded-xl bg-muted/30 border border-border p-1 h-10 gap-0.5">
                  {!isSingle && (
                    <TabsTrigger value="sheet" data-help="members-import-sheet-tab" className={cn(SEGMENTED_TAB_CLS, "shrink-0")}>
                      Studio Sheet
                    </TabsTrigger>
                  )}
                  <TabsTrigger value="manual" className={cn(SEGMENTED_TAB_CLS, "shrink-0")}>
                    Manual Entry
                  </TabsTrigger>
                </TabsList>
                {!isSingle && <TutorialVideoToggle open={showTutorial} onToggle={() => setShowTutorial((v) => !v)} />}
              </div>

              {!isSingle && showTutorial && (
                <div className="mb-4 max-w-3xl">
                  {tab === "sheet" ? (
                    <TutorialVideo name="import-legacy-member-sheet"
                      label="Studio Sheet: upload the form export, fix the red cells in the downloaded marked file, upload it again, then import. With sound, about 20 seconds." />
                  ) : (
                    <TutorialVideo name="import-legacy-member-manual"
                      label="Manual Entry: fill in one row per member — Joined is their first training date, so they count as Legacy. With sound, about 20 seconds." />
                  )}
                </div>
              )}

              {!isSingle && (
                <TabsContent value="sheet" className="mt-0">
                  <StudioSheetImport onLoadedChange={setSheetLoaded} onResult={(r) => { setResult(r); if (r.created || r.children_created) onImported(); }} />
                </TabsContent>
              )}

              <TabsContent value="manual" className="space-y-3 mt-0">
                <p className="text-xs text-muted-foreground">
                  {isSingle
                    ? "Fill in the new member below. Joined is already set to today and can be changed."
                    : "Add members one by one. The email is optional here — a row without one gets a placeholder account that cannot sign in, which is fine for a legacy member who only needs a record."}
                </p>
              </TabsContent>

              {/* Shared editable preview (Manual Entry) */}
              {tab !== "sheet" && (
              <div className="mt-4 space-y-2">
                <div className="flex items-center justify-between">
                  <Label className={FORM_LABEL_CLS}>Preview ({rows.length} rows)</Label>
                  <button type="button" data-help="members-import-add-row" onClick={addRow}
                    className="rounded-xl bg-card border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:border-accent/50 transition-colors flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5" /> Add Row
                  </button>
                </div>

                <div data-help="members-import-preview" className="rounded-xl bg-muted/30 overflow-hidden border border-border">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[900px]">
                      <thead className="bg-muted/50">
                        <tr className="border-b border-accent/20 text-left">
                          <th className="p-2 font-black text-[10px] uppercase tracking-wide min-w-[140px]">Name *</th>
                          <th className="p-2 font-black text-[10px] uppercase tracking-wide min-w-[150px]">
                            Email{isSingle ? " *" : ""}
                          </th>
                          <th className="p-2 font-black text-[10px] uppercase tracking-wide min-w-[150px]">Phone</th>
                          <th className="p-2 font-black text-[10px] uppercase tracking-wide min-w-[90px]">Gender</th>
                          <th className="p-2 font-black text-[10px] uppercase tracking-wide min-w-[130px]">Date of Birth</th>
                          <th className="p-2 font-black text-[10px] uppercase tracking-wide min-w-[100px]">Belt</th>
                          <th className="p-2 font-black text-[10px] uppercase tracking-wide min-w-[70px]">Stripes</th>
                          <th className="p-2 font-black text-[10px] uppercase tracking-wide min-w-[140px]">Joined *</th>
                          <th className="p-2 w-8" />
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r) => {
                          const err = rowError(r, isSingle);
                          return (
                            <tr key={r._id} className="border-b border-accent/10 align-top">
                              <td className="p-1.5">
                                <Input data-help-private value={r.full_name} onChange={(e) => updateRow(r._id, { full_name: e.target.value })} className={inputCls} />
                                {err && <p className="text-[10px] text-destructive mt-0.5">{err}</p>}
                              </td>
                              <td className="p-1.5"><Input data-help-private value={r.email} onChange={(e) => updateRow(r._id, { email: e.target.value })} className={inputCls} /></td>
                              <td data-help-private className="p-1.5"><PhoneNumberInput value={r.phone} onChange={(v) => updateRow(r._id, { phone: v })} placeholder="812…" className="h-8" inputClassName="h-8 px-2 text-xs" /></td>
                              <td className="p-1.5">
                                <Select value={r.gender || "unset"} onValueChange={(v) => updateRow(r._id, { gender: v === "unset" ? "" : v })}>
                                  <SelectTrigger className="rounded-xl bg-card border-border h-8 text-xs"><SelectValue /></SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="unset">—</SelectItem>
                                    <SelectItem value="male">Male</SelectItem>
                                    <SelectItem value="female">Female</SelectItem>
                                  </SelectContent>
                                </Select>
                              </td>
                              <td className="p-1.5"><ThemedDatePicker {...birthDatePickerProps()} value={r.date_of_birth} onChange={(v) => updateRow(r._id, { date_of_birth: v })} className="h-8 min-w-[8.5rem]" /></td>
                              <td className="p-1.5">
                                <Select value={r.belt_rank} onValueChange={(v) => updateRow(r._id, { belt_rank: v })}>
                                  <SelectTrigger className="rounded-xl bg-card border-border h-8 text-xs capitalize"><SelectValue /></SelectTrigger>
                                  <SelectContent>
                                    {BELTS.map((b) => <SelectItem key={b} value={b} className="capitalize">{b}</SelectItem>)}
                                  </SelectContent>
                                </Select>
                              </td>
                              <td className="p-1.5">
                                <Select value={r.belt_stripes} onValueChange={(v) => updateRow(r._id, { belt_stripes: v })}>
                                  <SelectTrigger className="rounded-xl bg-card border-border h-8 text-xs"><SelectValue /></SelectTrigger>
                                  <SelectContent>
                                    {[0, 1, 2, 3, 4].map((s) => <SelectItem key={s} value={String(s)}>{s}</SelectItem>)}
                                  </SelectContent>
                                </Select>
                              </td>
                              <td className="p-1.5">
                                <ThemedDatePicker value={r.joined_at} onChange={(v) => updateRow(r._id, { joined_at: v })} fromYear={2000} maxDate={todayJakartaYmd()} className="h-8 min-w-[8.5rem]" />
                                {!err && isLegacyMember(r.joined_at, goLiveDate) && (
                                  <span className={cn("inline-block mt-0.5 text-[10px]", LEGACY_TAG_CLS)}>Legacy</span>
                                )}
                              </td>
                              <td className="p-1.5">
                                <button type="button" onClick={() => removeRow(r._id)}
                                  className="rounded-lg p-1 text-destructive hover:bg-destructive/10 transition-colors">
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {showDetails && (
                  <div data-help="members-add-details" className="rounded-xl bg-card border border-border p-4 space-y-3">
                    <p className={FORM_LABEL_CLS}>Registration details (optional)</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {([
                        ["weight_kg", "Weight (kg)", "e.g. 68"],
                        ["height_cm", "Height (cm)", "e.g. 167"],
                        ["institution", "School / Workplace", ""],
                        ["previous_academy", "Previous Academy / Gym", "If any"],
                        ["emergency_contact_name", "Emergency Contact Name", ""],
                      ] as [keyof typeof details, string, string][]).map(([key, label, placeholder]) => (
                        <div key={key} className="space-y-1.5">
                          <Label className={FORM_LABEL_CLS}>{label}</Label>
                          <Input data-help-private={key.startsWith("emergency") || undefined} className={FORM_INPUT_CLS} value={details[key]} placeholder={placeholder}
                            inputMode={key === "weight_kg" || key === "height_cm" ? "decimal" : undefined}
                            onChange={(e) => setDetails((d) => ({ ...d, [key]: e.target.value }))} />
                        </div>
                      ))}
                      <div data-help-private className="space-y-1.5">
                        <Label className={FORM_LABEL_CLS}>Emergency Contact Number</Label>
                        <PhoneNumberInput value={details.emergency_contact_phone} onChange={(v) => setDetails((d) => ({ ...d, emergency_contact_phone: v }))} />
                      </div>
                      <StudioAnswerFields value={details} onChange={(patch) => setDetails((d) => ({ ...d, ...patch }))} />
                      <div className="space-y-1.5">
                        <Label className={FORM_LABEL_CLS}>Registering For</Label>
                        <Select value={details.program_interest || "unset"} onValueChange={(v) => setDetails((d) => ({ ...d, program_interest: v === "unset" ? "" : v }))}>
                          <SelectTrigger className="rounded-xl bg-card border-border h-10 text-sm"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="unset">—</SelectItem>
                            {programOptions(classes, audienceForDob(rows[0]?.date_of_birth).audience, details.program_interest).map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div data-help-private className="space-y-1.5">
                      <Label className={FORM_LABEL_CLS}>Medical Conditions / Allergies</Label>
                      <Textarea className={cn(FORM_INPUT_CLS, "resize-none")} rows={2} value={details.medical_notes} placeholder={`If none, write "${MEDICAL_NONE}"`}
                        onChange={(e) => setDetails((d) => ({ ...d, medical_notes: e.target.value }))} />
                    </div>
                    {detailsError && <p className="text-xs text-destructive">{detailsError}</p>}
                  </div>
                )}

                <div data-help="members-import-summary" className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-green-600" />{validRows.length} valid</span>
                  {invalidCount > 0 && <span className="inline-flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5 text-amber-600" />{invalidCount} need fixing</span>}
                  <span className="inline-flex items-center gap-1"><Info className="w-3.5 h-3.5 text-accent" />{legacyCount} detected as Legacy</span>
                </div>
              </div>
              )}
            </Tabs>
          )}
        </div>

        {!result && (
          <div className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
            <button type="button" onClick={close}
              className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors">
              Cancel
            </button>
            {tab !== "sheet" && (
            <button type="button" data-help="members-import-submit" onClick={runImport} disabled={importing || validRows.length === 0 || !!detailsError}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none">
              {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : isSingle ? <Plus className="w-4 h-4" /> : <Upload className="w-4 h-4" />}
              {isSingle
                ? `Register${validRows.length > 1 ? ` ${validRows.length} Members` : " Member"}`
                : `Import ${validRows.length > 0 ? `${validRows.length} Members` : ""}`}
            </button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ImportResultView({
  result,
  isSingle,
  onDone,
  onReset,
}: { result: ImportResult; isSingle: boolean; onDone: () => void; onReset: () => void }) {
  const { created, duplicates, errors } = result;
  const accounts = (result.accounts ?? []).filter((a) => a.temp_password);
  const children = result.children ?? [];
  const existing = result.existing ?? [];

  // The hand-over message: who they are, how to sign in, and to change the password.
  const signInMessage = (a: { name: string; email?: string; temp_password?: string }) =>
    `Hi ${a.name.split(/\s+/)[0]}! Your Credence Jiu Jitsu account is ready.\n` +
    `Sign in at ${window.location.origin}/login\nEmail: ${a.email ?? ""}\nTemporary password: ${a.temp_password ?? ""}\n` +
    "Please change your password after you sign in (Profile › Account).";

  // A file with the passwords in it: the admin is warned to delete it after sending.
  const downloadSignInList = async () => {
    const today = todayJakartaYmd();
    await downloadReport({
      title: "Member sign-in details",
      period: { from: today, to: today },
      periodLabel: `Created ${today} — contains passwords: delete this file after sending them`,
      tables: [{
        title: "Accounts",
        columns: [
          { key: "name", label: "Name", type: "text", width: 28 },
          { key: "email", label: "Email", type: "text", width: 34 },
          { key: "phone", label: "WhatsApp", type: "phone", width: 18 },
          { key: "password", label: "Temporary password", type: "text", width: 20 },
          { key: "kids", label: "Kids on this account", type: "text", width: 34 },
        ],
        rows: accounts.map((a) => ({
          name: a.name,
          email: a.email ?? "",
          phone: a.phone ?? "",
          password: a.temp_password ?? "",
          kids: children.filter((c) => c.family === a.name).map((c) => c.name).join(", "),
        })),
      }],
    }, "xlsx", `credence-sign-in-list-${today}.xlsx`);
  };

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: `${what} copied` });
    } catch {
      toast({ title: "Couldn't copy", description: "Select the text and copy it by hand.", variant: "destructive" });
    }
  };

  const copyAll = () =>
    copy(
      accounts.map((a) => `${a.name}\t${a.email ?? ""}\t${a.temp_password ?? ""}`).join("\n"),
      "All credentials",
    );

  return (
    <div className="space-y-4">
      <div className={cn("grid grid-cols-2 gap-3", result.children_created ? "sm:grid-cols-4" : "sm:grid-cols-3")}>
        <div className="rounded-xl bg-card border border-border p-4 text-center">
          <p className="text-3xl font-black text-green-600">{created}</p>
          <p className="text-xs text-muted-foreground mt-1">{isSingle ? "Registered" : result.children_created ? "Accounts" : "Imported"}</p>
        </div>
        {!!result.children_created && (
          <div className="rounded-xl bg-card border border-border p-4 text-center">
            <p className="text-3xl font-black text-green-600">{result.children_created}</p>
            <p className="text-xs text-muted-foreground mt-1">Kids</p>
          </div>
        )}
        <div className="rounded-xl bg-card border border-border p-4 text-center">
          <p className="text-3xl font-black text-amber-600">{duplicates.length}</p>
          <p className="text-xs text-muted-foreground mt-1">Duplicates (skipped)</p>
        </div>
        <div className="rounded-xl bg-card border border-border p-4 text-center">
          <p className="text-3xl font-black text-destructive">{errors.length}</p>
          <p className="text-xs text-muted-foreground mt-1">Failed</p>
        </div>
      </div>

      {accounts.length > 0 && (
        <div data-help="members-import-credentials" className="rounded-xl border border-accent/30 bg-accent/5 p-3 space-y-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="text-xs font-semibold text-accent flex items-center gap-1.5">
              <KeyRound className="w-4 h-4" /> Sign-in details — shown once
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                data-help="members-import-download-signins"
                onClick={() => void downloadSignInList()}
                className="rounded-xl bg-card border border-border px-3 py-1 text-[11px] font-semibold text-foreground hover:border-accent/50 transition-colors shrink-0 flex items-center gap-1"
              >
                <Download className="w-3 h-3" /> Download sign-in list (.xlsx)
              </button>
              <button
                type="button"
                onClick={() => void copyAll()}
                className="rounded-xl bg-card border border-border px-3 py-1 text-[11px] font-semibold text-foreground hover:border-accent/50 transition-colors shrink-0"
              >
                Copy all
              </button>
            </div>
          </div>
          <p className="text-[11px] text-muted-foreground">
            The temporary password is not stored anywhere — copy it, download the list or send it on
            WhatsApp before closing. They can change it in Profile, or use “Forgot password?” later.
            A downloaded list holds passwords: delete it once they are sent.
          </p>
          <div className="rounded-xl bg-muted/30 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px]">
                <thead className="bg-muted/50">
                  <tr className="border-b border-accent/20 text-left">
                    <th className="p-2 font-black text-[10px] uppercase tracking-wide">Name</th>
                    <th className="p-2 font-black text-[10px] uppercase tracking-wide">Email</th>
                    <th className="p-2 font-black text-[10px] uppercase tracking-wide">Temporary Password</th>
                    <th className="p-2 w-8" />
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((a) => (
                    <tr key={a.row} className="border-b border-accent/10 last:border-0">
                      <td data-help-private className="p-2 text-xs font-medium text-foreground">{a.name}</td>
                      <td data-help-private className="p-2 text-xs text-muted-foreground break-all">{a.email || "—"}</td>
                      <td data-help-private className="p-2 text-xs font-mono text-foreground break-all">{a.temp_password}</td>
                      <td className="p-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void copy(a.temp_password as string, "Password")}
                            className="rounded-lg p-1 text-muted-foreground hover:bg-accent/10 hover:text-accent transition-colors"
                            aria-label={`Copy password for ${a.name}`}
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          {whatsappLink(a.phone, signInMessage(a)) && (
                            <a
                              href={whatsappLink(a.phone, signInMessage(a)) as string}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded-lg p-1 text-muted-foreground hover:bg-accent/10 hover:text-accent transition-colors"
                              aria-label={`Send the sign-in details to ${a.name} on WhatsApp`}
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {(children.length > 0 || existing.length > 0) && (
        <div className="rounded-xl border border-border bg-card p-3">
          <p className="text-xs font-semibold text-foreground flex items-center gap-1.5 mb-2">
            <Users className="w-4 h-4 text-accent" /> Kids added (no login — the parent books and pays for them)
          </p>
          <ul className="space-y-1 text-xs text-muted-foreground max-h-40 overflow-y-auto">
            {children.map((c, i) => (
              <li key={i}><span data-help-private className="font-medium text-foreground">{c.name}</span>{c.family ? ` — under ${c.family}` : ""}</li>
            ))}
            {existing.map((e, i) => (
              <li key={`e${i}`}><span data-help-private className="font-medium text-foreground">{e.name}</span> already had an account — their kids were added to it</li>
            ))}
          </ul>
        </div>
      )}

      {duplicates.length > 0 && (
        <div data-help="members-import-duplicates" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
          <p className="text-xs font-semibold text-amber-600 flex items-center gap-1.5 mb-2">
            <AlertTriangle className="w-4 h-4" /> Already registered (not imported again)
          </p>
          <ul className="space-y-1 text-xs text-muted-foreground max-h-40 overflow-y-auto">
            {duplicates.map((d, i) => (
              <li key={i}><span data-help-private className="font-medium text-foreground">{d.name}</span> — {d.reason || "duplicate"}</li>
            ))}
          </ul>
        </div>
      )}

      {errors.length > 0 && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3">
          <p className="text-xs font-semibold text-destructive flex items-center gap-1.5 mb-2">
            <X className="w-4 h-4" /> Failed rows
          </p>
          <ul className="space-y-1 text-xs text-muted-foreground max-h-40 overflow-y-auto">
            {errors.map((d, i) => (
              <li key={i}><span data-help-private className="font-medium text-foreground">{d.name}</span> — {d.reason || "error"}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex items-center justify-end gap-2 pt-2">
        <button type="button" onClick={onReset}
          className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors">
          {isSingle ? "Add Another" : "Import Again"}
        </button>
        <button type="button" data-help="members-import-done" onClick={onDone}
          className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors">
          Done
        </button>
      </div>
    </div>
  );
}
