import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminLoadFailed } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { Save } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { FAILURE_NEXT_FORM_KEPT, showFailureToast } from "@/components/shared/failureToast";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import ThemedDatePicker from "@/components/ui/themed-date-picker";
import { birthDatePickerProps } from "@/lib/datePickerRanges";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import BeltAvatar from "@/components/shared/BeltAvatar";
import { beltColorsForPerson, beltDivisionForMemberType, beltOptions as toBeltOptions, BELT_STRIPE_OPTIONS, normalizeBelt } from "@/lib/beltUtils";
import { cn } from "@/lib/utils";
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from "@/lib/formStyles";
import { useClasses } from "@/hooks/useContent";
import { ChildDetailsFields } from "@/components/admin/family/ChildDetailsFields";
import { childDetailsError, childDetailsFromRow, childDetailsPayload, EMPTY_CHILD_DETAILS, type ChildDetailsValue } from "@/components/admin/family/childDetails";
import { invalidateFamilyViews } from "@/services/members/familyViews";


export default function EditMemberDialog({
  open,
  onOpenChange,
  memberId,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  memberId: string | null;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [fullName, setFullName] = useState("");
  const [dob, setDob] = useState("");
  const [gender, setGender] = useState("");
  const [details, setDetails] = useState<ChildDetailsValue>(EMPTY_CHILD_DETAILS);
  const { data: classes = [] } = useClasses();
  const [beltRank, setBeltRank] = useState("white");
  const [beltStripes, setBeltStripes] = useState(0);

  const memberQuery = useQuery({
    queryKey: ["member-edit", memberId],
    enabled: open && !!memberId,
    queryFn: async () => {
      // Thrown: on a failed read the form would open blank, and Save would write the blanks over the member.
      const { data, error } = await supabase
        .from("members")
        .select("full_name, date_of_birth, gender, member_type, belt_rank, belt_stripes, profile_photo_url, emergency_contact_name, emergency_contact_phone, medical_notes, support_notes, weight_kg, height_cm, institution, residence_area, previous_academy, referral_source, program_interest")
        .eq("id", memberId!)
        .single();
      if (error) throw error;
      return data;
    },
  });
  const member = memberQuery.data;

  const division = beltDivisionForMemberType(member?.member_type, dob || member?.date_of_birth);
  // Only the belts that fit their age; the belt they hold stays in the list.
  const person = { dateOfBirth: dob || null, memberType: member?.member_type };
  const beltOptions = toBeltOptions(beltColorsForPerson(person, member?.belt_rank));
  const isChildMember = member?.member_type === "child";

  // The date of birth changed: a belt picked here that it no longer allows goes back to the saved one.
  useEffect(() => {
    if (!member) return;
    const saved = member.belt_rank || "white";
    if (beltRank !== saved && !beltColorsForPerson({ dateOfBirth: dob || null, memberType: member.member_type }).includes(normalizeBelt(beltRank))) {
      setBeltRank(saved);
    }
  }, [dob, beltRank, member]);

  useEffect(() => {
    if (member) {
      setFullName(member.full_name || "");
      setDob(member.date_of_birth || "");
      setGender(member.gender || "");
      setDetails(childDetailsFromRow(member));
      setBeltRank(member.belt_rank || "white");
      setBeltStripes(member.belt_stripes ?? 0);
    }
  }, [member]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!memberId) throw new Error("No member.");
      const { error } = await supabase.rpc("update_member_profile", {
        p_member_id: memberId,
        p_full_name: fullName.trim(),
        p_date_of_birth: dob || undefined,
        p_gender: gender || undefined,
        p_emergency_contact_name: details.emergency_contact_name.trim() || undefined,
        p_emergency_contact_phone: details.emergency_contact_phone.trim() || undefined,
        p_medical_notes: details.medical_notes.trim() || undefined,
      });
      if (error) throw error;
      const { error: detailsErr } = await supabase.rpc("update_member_details", {
        p_member_id: memberId,
        p_details: childDetailsPayload(details, { withBelt: false }) as never,
      });
      if (detailsErr) throw detailsErr;
      // Belt is admin-managed via a separate RPC; only call when it changed.
      if (beltRank !== (member?.belt_rank || "white") || beltStripes !== (member?.belt_stripes ?? 0)) {
        const { error: be } = await supabase.rpc("admin_set_member_belt", {
          p_member_id: memberId,
          p_belt_rank: beltRank,
          p_belt_stripes: beltStripes,
        });
        if (be) throw be;
      }
    },
    onSuccess: () => {
      toast({ title: "Member updated" });
      invalidateFamilyViews(qc);
      qc.invalidateQueries({ queryKey: ["member-edit", memberId] });
      qc.invalidateQueries({ queryKey: ["admin", "member-studio-details", memberId] });
      onOpenChange(false);
    },
    onError: (e: unknown) => {
      showFailureToast({ title: "Couldn't save the member", error: e, next: FAILURE_NEXT_FORM_KEPT });
    },
  });

  const detailsError = childDetailsError(details, { isNew: false });
  // Only over what was read: a form still loading (or failed) has nothing true to save.
  // A child needs a date of birth and a gender.
  const canSave = !!member && fullName.trim().length >= 2 && !detailsError && (!isChildMember || (!!dob && !!gender)) && !mutation.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-help="family-edit-form" className="max-w-2xl w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">EDIT</span> <span className="text-foreground">MEMBER</span>
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {loadFailed(memberQuery) ? (
            <AdminLoadFailed title="Couldn't load this member" queries={[memberQuery]} />
          ) : (<>
          <div className="space-y-1.5">
            <Label className={FORM_LABEL_CLS}>Full name</Label>
            <Input data-help="family-edit-name" data-help-private className={FORM_INPUT_CLS} value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>Date of birth{isChildMember && <span className="text-muted-foreground/60"> (required)</span>}</Label>
              <ThemedDatePicker {...birthDatePickerProps()} value={dob} onChange={setDob} className="h-10" />
            </div>
            <div className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>Gender{isChildMember && <span className="text-muted-foreground/60"> (required)</span>}</Label>
              <Select value={gender || "unset"} onValueChange={(v) => setGender(v === "unset" ? "" : v)}>
                <SelectTrigger className={FORM_INPUT_CLS}><SelectValue placeholder="—" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="unset">—</SelectItem>
                  <SelectItem value="male">Male</SelectItem>
                  <SelectItem value="female">Female</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          {/* Belt (division-aware: kids vs adults) */}
          <div data-help="family-edit-belt" className="rounded-xl bg-card border border-border p-3">
            <p className={cn(FORM_LABEL_CLS, "mb-2 flex items-center gap-2")}>
              Belt
              <span className="rounded border border-border bg-muted/40 px-1.5 py-0.5 text-[10px] capitalize">{division === "kids" ? "Kids" : "Adults"} belts</span>
            </p>
            <div className="flex items-center gap-3">
              <BeltAvatar imageUrl={member?.profile_photo_url || ""} beltRank={beltRank} stripes={beltStripes} division={division} size="md" />
              <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Select value={beltRank} onValueChange={setBeltRank}>
                  <SelectTrigger className={FORM_INPUT_CLS}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {beltOptions.map((b) => (<SelectItem key={b.value} value={b.value}>{b.label}</SelectItem>))}
                  </SelectContent>
                </Select>
                <Select value={String(beltStripes)} onValueChange={(v) => setBeltStripes(Number(v))}>
                  <SelectTrigger className={FORM_INPUT_CLS}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {BELT_STRIPE_OPTIONS.map((s) => (<SelectItem key={s.value} value={String(s.value)}>{s.label}</SelectItem>))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <div data-help="family-edit-emergency" className="rounded-xl bg-card border border-border p-3">
            <ChildDetailsFields value={details} onChange={setDetails} dateOfBirth={dob} classes={classes} showBeltLevel={false} />
            {detailsError && <p className="mt-2 text-xs text-destructive">{detailsError}</p>}
          </div>
          </>)}
        </div>

        <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
          <button type="button" onClick={() => onOpenChange(false)} className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors">Cancel</button>
          <button type="button" onClick={() => mutation.mutate()} disabled={!canSave} data-help="family-edit-save" className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none">
            <Save className="w-4 h-4" /> {mutation.isPending ? "Saving…" : "Save"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
