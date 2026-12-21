import { useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import { StatusChip } from "@/components/shared/StatusChip";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import PhoneNumberInput from "@/components/ui/phone-number-input";
import { WaiverSigner } from "@/components/register/SignaturePad";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS, FORM_TEXTAREA_CLS } from "@/lib/formStyles";
import { sanitizeText } from "@/lib/sanitize";
import { localPhoneDigits } from "@/lib/phoneNumber";
import { ADULT_BELT_COLORS, beltName } from "@/lib/beltUtils";
import { BELT_LEVEL_NONE, MEDICAL_NONE, beltLevelOptions, beltLevelPayload, medicalNotesError } from "@/lib/memberProfileFields";
import { signatureMark, signatureReady, type SignatureDraft } from "@/lib/signatureDraft";
import { TRAINING_GAP_LABEL, beltGraceLeft, type TrainingGapItem } from "@/lib/trainingGate";
import { ymdInJakarta } from "@/lib/format";
import { useWaiverDocument } from "@/hooks/useWaiverDocument";
import { useTrainingStatus } from "@/hooks/useProfileChecklist";
import { useSignedWaivers, useWaiverPdfDownload } from "@/hooks/useSignedWaivers";
import { staffSignWaiver } from "@/services/registration/waiverService";
import { TRAINING_OVERVIEW_KEY } from "@/services/registration/trainingOverview";
import { cn } from "@/lib/utils";
import { RecordLink } from "@/components/admin/RecordLink";

/**
 * Ready to train on Member Detail: whether the person can check in
 * (`StatusChip`), what is still missing, how many classes are left before the belt is needed, the signed
 * waivers with their PDF, **Sign waiver** (the front desk hands the device over; the signature is the
 * member's, recorded as assisted by the staff member - only staff ever see that) and **Fill in** for the
 * emergency contact, medical info and belt. Nothing here is shown to the member.
 */

export interface GuardianOption {
  accountId: string;
  name: string;
  verified: boolean;
}

const BTN =
  "rounded-xl bg-card border border-border px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-white hover:bg-white hover:text-black disabled:opacity-50";

const ADULT_BELT_OPTIONS = [
  { value: BELT_LEVEL_NONE, label: "No Experience" },
  ...ADULT_BELT_COLORS.map((c) => ({ value: c, label: beltName(c) })),
];

const classesLeftLine = (left: number, grace: number): string =>
  left === 0 ? `All ${grace} classes used — belt needed to book` : `${left} of ${grace} ${grace === 1 ? "class" : "classes"} left`;

const fmtDate = (iso: string) =>
  new Date(`${ymdInJakarta(iso)}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

function useStaffNames(ids: string[]) {
  return useQuery({
    queryKey: ["admin", "staff-names", [...ids].sort().join(",")],
    enabled: ids.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("users").select("id, full_name").in("id", ids);
      if (error) throw error;
      return new Map((data ?? []).map((u) => [u.id as string, (u.full_name as string | null) ?? "Staff"]));
    },
  });
}

/**
 * Which of these staff accounts have a page of their own (`/admin/access-management/:id`): only a
 * managed (sub-)admin does, a full admin has none - their name stays plain text.
 * Only an admin can read the table; anyone else gets none, which the link would refuse anyway.
 */
function useManagedStaffIds(ids: string[]) {
  return useQuery({
    queryKey: ["admin", "managed-staff-ids", [...ids].sort().join(",")],
    enabled: ids.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("admin_managed_accounts").select("user_id").in("user_id", ids);
      if (error) throw error;
      return new Set((data ?? []).map((a) => a.user_id as string));
    },
  });
}

// Sign waiver (assisted)

function StaffSignDialog({ open, onOpenChange, memberId, memberName, isChild, accountId, guardians, onSigned }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  memberId: string;
  memberName: string;
  isChild: boolean;
  accountId: string | null;
  guardians: GuardianOption[];
  onSigned: () => void;
}) {
  const doc = useWaiverDocument();
  const options = guardians.filter((g) => g.accountId);
  const [guardianId, setGuardianId] = useState(() => (options.find((g) => g.verified) ?? options[0])?.accountId ?? "");
  const [agreed, setAgreed] = useState(false);
  const [signature, setSignature] = useState<SignatureDraft | null>(null);
  const [errors, setErrors] = useState<{ agree?: string | null; signature?: string | null }>({});
  const [busy, setBusy] = useState(false);

  const signerAccountId = isChild ? guardianId : accountId;
  const signerName = isChild ? options.find((g) => g.accountId === guardianId)?.name ?? "" : memberName;

  const submit = async () => {
    const next = {
      agree: agreed ? null : "Tick the box once the member has read and agreed.",
      signature: signatureReady(signature) ? null : "Ask the member to draw their signature or type their full name.",
    };
    setErrors(next);
    if (next.agree || next.signature || !signatureReady(signature)) return;
    if (!signerAccountId) return showFailureToast({ title: "Couldn't sign the waiver", error: new Error("No account to sign for"), next: "Add a guardian for this child first." });
    if (!doc.textHash) return showFailureToast({ title: "Couldn't sign the waiver", error: new Error("Waiver text not ready"), next: "The waiver is still loading. Wait a moment and try again." });
    if (refusedOffline("Couldn't sign the waiver")) return;
    setBusy(true);
    const result = await staffSignWaiver({
      signerAccountId,
      memberIds: [memberId],
      mark: await signatureMark(signature),
      signerName: signerName || (signature.kind === "typed" ? signature.name : memberName),
      textHash: doc.textHash,
    });
    setBusy(false);
    if (!result.success) return showFailureToast({ title: "Couldn't sign the waiver", error: new Error(result.error), next: result.error });
    toast({ title: "Waiver signed", description: `Saved for ${memberName}.` });
    onSigned();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent data-help="member-detail-sign-dialog" className="max-w-lg w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">SIGN</span> <span className="text-foreground">WAIVER</span>
          </DialogTitle>
          <p className="text-xs text-muted-foreground">Hand the device to {isChild ? "the parent or guardian" : "the member"}. The signature is theirs.</p>
        </DialogHeader>
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {isChild && (
            <div className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>Signed by</Label>
              {options.length === 0 ? (
                <p className="text-sm text-muted-foreground">This child has no guardian yet. Add one on the Family tab first.</p>
              ) : (
                <Select value={guardianId} onValueChange={setGuardianId}>
                  <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {options.map((g) => <SelectItem key={g.accountId} value={g.accountId}>{g.name}{g.verified ? "" : " (not verified yet)"}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
            </div>
          )}
          <WaiverSigner
            idPrefix="desk"
            agreed={agreed}
            onAgreedChange={(v) => { setAgreed(v); setErrors((e) => ({ ...e, agree: null })); }}
            signature={signature}
            onSignatureChange={(d) => { setSignature(d); setErrors((e) => ({ ...e, signature: null })); }}
            signerName={signerName}
            forNames={isChild ? [memberName] : []}
            errors={errors}
          />
        </div>
        <DialogFooter className="px-6 py-4 border-t border-border shrink-0">
          <button type="button" className={BTN} disabled={busy} onClick={() => onOpenChange(false)}>Cancel</button>
          <button type="button" className={cn(BTN, "bg-accent text-background border-accent hover:bg-accent/90 hover:text-background hover:border-accent")} disabled={busy || options.length === 0 && isChild} onClick={submit}>
            {busy ? "Saving…" : "Save signature"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Fill in the stage-2 fields

function StaffFillDialog({ open, onOpenChange, memberId, memberName, isChild, missing, onSaved }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  memberId: string;
  memberName: string;
  isChild: boolean;
  missing: Set<TrainingGapItem>;
  onSaved: () => void;
}) {
  const needsEmergency = missing.has("emergency");
  const needsMedical = missing.has("medical");
  const needsBelt = missing.has("belt");
  const { data: dob } = useQuery({
    queryKey: ["admin", "member-dob", memberId],
    enabled: open && isChild && needsBelt,
    queryFn: async () => (await supabase.from("members").select("date_of_birth").eq("id", memberId).maybeSingle()).data?.date_of_birth as string | null,
  });
  const beltOptions = isChild ? beltLevelOptions(dob) : ADULT_BELT_OPTIONS;
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [medical, setMedical] = useState("");
  const [belt, setBelt] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const next: Record<string, string> = {};
    if (needsEmergency) {
      if (name.trim().length < 2) next.name = "Enter the contact's name.";
      const digits = localPhoneDigits(phone);
      if (digits.length < 8 || digits.length > 13) next.phone = "Enter a phone number.";
    }
    if (needsMedical && medicalNotesError(medical)) next.medical = `Fill this in, or write "${MEDICAL_NONE}".`;
    if (needsBelt && !belt) next.belt = "Choose a belt level, or No Experience.";
    setErrors(next);
    if (Object.keys(next).length) return;
    if (refusedOffline("Couldn't save the details")) return;
    const details: Record<string, string | boolean> = {};
    if (needsEmergency) Object.assign(details, { emergency_contact_name: sanitizeText(name.trim()), emergency_contact_phone: phone });
    if (needsMedical) details.medical_notes = sanitizeText(medical.trim());
    if (needsBelt) Object.assign(details, beltLevelPayload(belt));
    setBusy(true);
    const { error } = await supabase.rpc("staff_fill_training_details", { p_member_id: memberId, p_details: details });
    setBusy(false);
    if (error) return showFailureToast({ title: "Couldn't save the details", error, unchanged: "Nothing was saved." });
    toast({ title: "Details saved", description: `Updated for ${memberName}.` });
    onSaved();
    onOpenChange(false);
  };

  const field = (label: string, error: string | undefined, child: ReactNode) => (
    <div className="space-y-1.5">
      <Label className={FORM_LABEL_CLS}>{label}</Label>
      {child}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent data-help="member-detail-fill-dialog" className="max-w-md w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">FILL IN</span> <span className="text-foreground">DETAILS</span>
          </DialogTitle>
          <p className="text-xs text-muted-foreground">For <span data-help-private className="font-semibold text-foreground">{memberName}</span>. Only what is still missing is asked.</p>
        </DialogHeader>
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {needsEmergency && field("Emergency contact name", errors.name, <Input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} className={FORM_INPUT_CLS} />)}
          {needsEmergency && field("Emergency contact phone", errors.phone, <PhoneNumberInput value={phone} onChange={setPhone} />)}
          {needsMedical && field("Medical conditions or allergies", errors.medical, (
            <>
              <Textarea rows={3} value={medical} onChange={(e) => setMedical(e.target.value)} className={FORM_TEXTAREA_CLS} />
              <button type="button" className="text-xs font-semibold text-accent hover:underline" onClick={() => setMedical(MEDICAL_NONE)}>None</button>
            </>
          ))}
          {needsBelt && field("Belt level", errors.belt, (
            <Select value={belt} onValueChange={setBelt}>
              <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}><SelectValue placeholder="Choose one" /></SelectTrigger>
              <SelectContent>{beltOptions.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
            </Select>
          ))}
        </div>
        <DialogFooter className="px-6 py-4 border-t border-border shrink-0">
          <button type="button" className={BTN} disabled={busy} onClick={() => onOpenChange(false)}>Cancel</button>
          <button type="button" className={cn(BTN, "bg-accent text-background border-accent hover:bg-accent/90 hover:text-background hover:border-accent")} disabled={busy} onClick={submit}>
            {busy ? "Saving…" : "Save"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function TrainingReadinessCard({ memberId, memberName, isChild, accountId, guardians, onChanged }: {
  /** The person's members row (a child's, or the adult's own). */
  memberId: string;
  memberName: string;
  isChild: boolean;
  /** The adult's account (the signer); null for a child. */
  accountId: string | null;
  guardians: GuardianOption[];
  /** Called after staff signed or filled something in, so the page re-reads what it shows. */
  onChanged?: () => void;
}) {
  const queryClient = useQueryClient();
  const statusQ = useTrainingStatus(memberId);
  const signedQ = useSignedWaivers([memberId]);
  const pdf = useWaiverPdfDownload();
  const assistedIds = useMemo(() => (signedQ.data ?? []).map((s) => s.assisted_by).filter((v): v is string => !!v), [signedQ.data]);
  const staffNames = useStaffNames(assistedIds);
  const managedStaff = useManagedStaffIds(assistedIds);
  const [signOpen, setSignOpen] = useState(false);
  const [fillOpen, setFillOpen] = useState(false);

  const status = statusQ.data;
  const missing = useMemo(() => new Set((status?.gaps ?? []).map((g) => g.item)), [status]);
  const left = status ? beltGraceLeft(status) : null;
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["member-dashboard", "training-status", memberId] });
    void queryClient.invalidateQueries({ queryKey: TRAINING_OVERVIEW_KEY });
    void queryClient.invalidateQueries({ queryKey: ["waiver-signatures"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "member-studio-details"] });
    onChanged?.();
  };

  return (
    <div data-help="member-detail-training" className="flex flex-col gap-2.5 rounded-xl border border-border bg-card/50 p-3 text-sm sm:col-span-2">
      <div className="flex flex-wrap items-center gap-2">
        <FileCheck className="w-4 h-4 shrink-0 text-muted-foreground" />
        <span className="font-semibold text-foreground">Ready to train</span>
        {statusQ.isPending ? (
          <span className="text-xs text-muted-foreground">Checking…</span>
        ) : statusQ.isError ? (
          <>
            <span className="text-xs text-destructive">Couldn't load.</span>
            <button type="button" className="text-xs font-semibold text-accent hover:underline" onClick={() => void statusQ.refetch()}>Try again</button>
          </>
        ) : status ? (
          <StatusChip tone={status.ready ? "success" : "info"}>{status.ready ? "Ready to train" : "Not ready to train"}</StatusChip>
        ) : null}
        {left !== null && status && <span data-help="member-detail-grace" className="text-xs text-muted-foreground">{classesLeftLine(left, status.graceClasses)}</span>}
      </div>

      {status && status.gaps.length > 0 && (
        <p data-help="member-detail-missing" className="m-0 text-xs text-muted-foreground">
          Still missing:{" "}
          {status.gaps.map((g, i) => (
            <span key={g.item}>
              {i > 0 && ", "}
              <span className="font-semibold text-foreground">{TRAINING_GAP_LABEL[g.item]}</span>
              {!g.blocking && g.blocksFrom ? ` (needed from ${fmtDate(g.blocksFrom)})` : ""}
            </span>
          ))}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {missing.has("waiver") && <button type="button" data-help="member-detail-sign-waiver" className={BTN} onClick={() => setSignOpen(true)}>Sign waiver</button>}
        {(missing.has("emergency") || missing.has("medical") || missing.has("belt")) && (
          <button type="button" data-help="member-detail-fill-in" className={BTN} onClick={() => setFillOpen(true)}>Fill in details</button>
        )}
      </div>

      <div data-help="member-detail-signed" className="flex flex-col gap-1">
        <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60">Signed waivers</span>
        {signedQ.isPending && <span className="text-xs text-muted-foreground">Loading…</span>}
        {signedQ.isError && (
          <span className="text-xs text-destructive">Couldn't load. <button type="button" className="font-semibold text-accent hover:underline" onClick={() => void signedQ.refetch()}>Try again</button></span>
        )}
        {signedQ.isSuccess && signedQ.data.length === 0 && <span className="text-xs text-muted-foreground">No signed waiver yet.</span>}
        {signedQ.isSuccess && signedQ.data.map((s) => {
          const by = s.assisted_by ? staffNames.data?.get(s.assisted_by) ?? "staff" : null;
          return (
            <div key={s.id} className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>
                {fmtDate(s.signed_at)} · version {s.waiver_version} · signed by{" "}
                <span data-help-private className="text-foreground">
                  <RecordLink to={{ type: "member", id: s.signer_account_id }}>{s.signer_name}</RecordLink>
                </span>
                {by && (
                  <>
                    {" · assisted by "}
                    <RecordLink to={{ type: "staff", id: managedStaff.data?.has(s.assisted_by!) ? s.assisted_by : null }}>{by}</RecordLink>
                  </>
                )}
              </span>
              <button type="button" className="font-semibold text-accent hover:underline disabled:opacity-50" disabled={!pdf.ready || pdf.busyId === s.id}
                onClick={() => void pdf.download(s, { name: memberName, isChild }, by)}>
                {pdf.busyId === s.id ? "Preparing…" : "Download PDF"}
              </button>
            </div>
          );
        })}
      </div>

      {signOpen && (
        <StaffSignDialog open={signOpen} onOpenChange={setSignOpen} memberId={memberId} memberName={memberName} isChild={isChild} accountId={accountId} guardians={guardians} onSigned={refresh} />
      )}
      {fillOpen && (
        <StaffFillDialog open={fillOpen} onOpenChange={setFillOpen} memberId={memberId} memberName={memberName} isChild={isChild} missing={missing} onSaved={refresh} />
      )}
    </div>
  );
}
