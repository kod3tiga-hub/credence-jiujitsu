import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { showFailureToast } from "@/components/shared/failureToast";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import ThemedDatePicker from "@/components/ui/themed-date-picker";
import { birthDatePickerProps } from "@/lib/datePickerRanges";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { MemberSearchPicker } from "@/components/admin/MemberSearchPicker";
import { CONSENT_TYPES, REQUIRED_CONSENT_TYPES, CURRENT_CONSENT_POLICY_VERSION } from "@/lib/familyPolicy";
import { getAgeBand } from "@/lib/agePolicy";
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from "@/lib/formStyles";
import { useClasses } from "@/hooks/useContent";
import { ChildDetailsFields } from "@/components/admin/family/ChildDetailsFields";
import { childDetailsError, childDetailsPayload, EMPTY_CHILD_DETAILS, type ChildDetailsValue } from "@/components/admin/family/childDetails";
import { invalidateFamilyViews } from "@/services/members/familyViews";

export interface GuardianOption {
  accountId: string;
  name: string;
  /** Shown under the name in the guardian search, so two people with one name can be told apart. */
  email?: string | null;
  phone?: string | null;
}


const BAND_LABEL: Record<string, string> = { toddler: "Toddler", kids: "Kids", adults: "Adult", unknown: "—" };

/**
 * Add a child member and link their guardian. A link made here by staff
 * starts **Verified** (`admin_add_child`) and raises no staff alert. On a guardian's Member Detail
 * the guardian is fixed (`fixedGuardian`); elsewhere the admin picks one from `guardianOptions`.
 */
export default function AddChildDialog({
  open,
  onOpenChange,
  guardianOptions = [],
  fixedGuardian,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  guardianOptions?: GuardianOption[];
  fixedGuardian?: GuardianOption | null;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();

  const [fullName, setFullName] = useState("");
  const [dob, setDob] = useState("");
  const [gender, setGender] = useState<string>("");
  // A child must have a guardian: a child without one is listed nowhere and cannot be linked later.
  const [guardianId, setGuardianId] = useState<string>("");
  const [relationship, setRelationship] = useState("parent");
  const [consents, setConsents] = useState<string[]>([...REQUIRED_CONSENT_TYPES]);
  // The rest of the studio's registration form, and the guardian's T&C + waiver signature.
  const [details, setDetails] = useState<ChildDetailsValue>(EMPTY_CHILD_DETAILS);
  const [termsSigned, setTermsSigned] = useState(false);
  const { data: classes = [] } = useClasses();

  // A fixed guardian is set every time the dialog opens (and after a reset).
  useEffect(() => {
    if (open && fixedGuardian) setGuardianId(fixedGuardian.accountId);
  }, [open, fixedGuardian]);

  const hasGuardian = guardianId !== "";
  const guardianPeople = useMemo(
    () => guardianOptions.map((g) => ({ id: g.accountId, name: g.name, email: g.email, phone: g.phone })),
    [guardianOptions],
  );
  const selectedGuardian = guardianPeople.find((g) => g.id === guardianId) ?? null;
  const detailsError = childDetailsError(details, { isNew: true });

  const reset = () => {
    setFullName(""); setDob(""); setGender(""); setGuardianId(fixedGuardian?.accountId ?? "");
    setRelationship("parent"); setConsents([...REQUIRED_CONSENT_TYPES]);
    setDetails(EMPTY_CHILD_DETAILS); setTermsSigned(false);
  };

  const mutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("admin_add_child", {
        p_full_name: fullName.trim(),
        p_date_of_birth: dob || undefined,
        p_gender: gender || undefined,
        p_guardian_account_id: hasGuardian ? guardianId : undefined,
        p_relationship_type: hasGuardian ? relationship : undefined,
        p_consent_types: hasGuardian ? consents : undefined,
        p_policy_version: CURRENT_CONSENT_POLICY_VERSION,
      });
      if (error) throw error;
      const { error: detailsErr } = await supabase.rpc("complete_child_registration", {
        p_member_id: data as string,
        p_details: childDetailsPayload(details, { withBelt: true }) as never,
        p_accept_terms: termsSigned,
      });
      if (detailsErr) throw detailsErr;
      return data;
    },
    onSuccess: () => {
      toast({ title: "Child added", description: `${fullName.trim()} was created and linked to their guardian.` });
      invalidateFamilyViews(qc);
      reset();
      onOpenChange(false);
    },
    onError: (e: unknown) => {
      // Two writes: the child, then their studio details - check the family before adding again.
      showFailureToast({ title: "Couldn't add the child", error: e, also: "Check the guardian's family before trying again — the child may already be added." });
    },
  });

  const toggleConsent = (type: string) => {
    setConsents((prev) => (prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]));
  };

  // A date of birth and a gender are required for every child: the belts, the classes and the packages follow them.
  const canSave = fullName.trim().length >= 2 && !!dob && !!gender && hasGuardian && !detailsError && termsSigned && !mutation.isPending;
  const band = dob ? BAND_LABEL[getAgeBand(dob)] : null;

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) reset(); onOpenChange(v); }}>
      <DialogContent data-help="family-add-form" className="max-w-2xl w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">ADD</span>{" "}
            <span className="text-foreground">CHILD</span>
          </DialogTitle>
          {fixedGuardian && (
            <p className="text-xs text-muted-foreground">
              Guardian: <span data-help-private className="font-semibold text-foreground">{fixedGuardian.name}</span>
            </p>
          )}
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          <div className="space-y-1.5">
            <Label className={FORM_LABEL_CLS}>Full name</Label>
            <Input data-help="family-add-name" data-help-private className={FORM_INPUT_CLS} value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="e.g. Alex Santos" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div data-help="family-add-dob" className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>Date of birth <span className="text-muted-foreground/60">(required)</span></Label>
              <ThemedDatePicker {...birthDatePickerProps("child")} value={dob} onChange={setDob} className="h-10" />
              {band && <p className="text-xs text-muted-foreground">Band: <span className="font-semibold">{band}</span></p>}
            </div>
            <div className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>Gender <span className="text-muted-foreground/60">(required)</span></Label>
              <Select value={gender || "unset"} onValueChange={(v) => setGender(v === "unset" ? "" : v)}>
                <SelectTrigger className={FORM_INPUT_CLS}><SelectValue placeholder="Choose" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="unset">Choose</SelectItem>
                  <SelectItem value="male">Male</SelectItem>
                  <SelectItem value="female">Female</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {!fixedGuardian && (
            <div data-help="family-add-guardian" className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>Guardian (account)</Label>
              <MemberSearchPicker
                people={guardianPeople}
                selected={selectedGuardian}
                onSelect={(g) => setGuardianId(g?.id ?? "")}
                noMatchText="No match. A guardian must be 18 or older and have finished signing up."
              />
              <p className="text-xs text-muted-foreground">Required. A guardian added by staff is <span className="font-semibold">Verified</span> straight away.</p>
            </div>
          )}

          <div className="rounded-xl bg-card border border-border p-4 space-y-3">
            <p className={FORM_LABEL_CLS}>Registration details</p>
            <ChildDetailsFields value={details} onChange={setDetails} dateOfBirth={dob} classes={classes} showBeltLevel />
            {detailsError && <p className="text-xs text-muted-foreground">{detailsError}</p>}
          </div>

          <label className="flex items-start gap-3 rounded-xl bg-card border border-border px-4 py-3 text-sm cursor-pointer">
            <Checkbox checked={termsSigned} onCheckedChange={(v) => setTermsSigned(v === true)} className="mt-0.5" />
            <span>The guardian has agreed to the Membership Terms and Conditions and signed the Waiver &amp; Release of Liability for this child.</span>
          </label>

          {hasGuardian && (
            <>
              <div data-help="family-add-relationship" className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Relationship</Label>
                <Select value={relationship} onValueChange={setRelationship}>
                  <SelectTrigger className={FORM_INPUT_CLS}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="parent">Parent</SelectItem>
                    <SelectItem value="grandparent">Grandparent</SelectItem>
                    <SelectItem value="legal_guardian">Legal guardian</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div data-help="family-add-consents" className="rounded-xl bg-card border border-border p-4 space-y-3">
                <p className={FORM_LABEL_CLS}>Consents granted by guardian</p>
                {CONSENT_TYPES.map((type) => {
                  const required = REQUIRED_CONSENT_TYPES.includes(type);
                  return (
                    <label key={type} className="flex items-center gap-3 text-sm capitalize cursor-pointer">
                      <Checkbox
                        checked={consents.includes(type)}
                        disabled={required}
                        onCheckedChange={() => toggleConsent(type)}
                      />
                      <span>{type.replace(/_/g, " ")}{required && <span className="text-muted-foreground"> (required)</span>}</span>
                    </label>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => { reset(); onOpenChange(false); }}
            className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => mutation.mutate()}
            data-help="family-add-save"
            disabled={!canSave}
            className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
          >
            <Save className="w-4 h-4" /> {mutation.isPending ? "Saving…" : "Save Child"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
