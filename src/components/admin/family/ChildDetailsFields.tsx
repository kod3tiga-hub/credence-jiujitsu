import { useEffect } from "react";
import { Input } from "@/components/ui/input";
import { audienceForDob } from "@/lib/packageAudience";
import PhoneNumberInput from "@/components/ui/phone-number-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS, FORM_TEXTAREA_CLS } from "@/lib/formStyles";
import { BELT_LEVEL_NONE, beltLevelOptions, fittingBeltLevel, MEDICAL_NONE, programOptions } from "@/lib/memberProfileFields";
import { StudioAnswerFields } from "@/components/admin/members/StudioAnswerFields";
import { BeltAgeGuide } from "@/components/shared/BeltAgeGuide";
import { BeltSwatch } from "@/components/shared/BeltPictures";
import type { ChildDetailsValue } from "@/components/admin/family/childDetails";

/** The child's studio-form fields for the admin Add Child / Edit Member dialogs (childDetails.ts). */
export function ChildDetailsFields({
  value,
  onChange,
  dateOfBirth,
  classes,
  showBeltLevel,
}: {
  value: ChildDetailsValue;
  onChange: (v: ChildDetailsValue) => void;
  dateOfBirth: string;
  classes: ReadonlyArray<{ id: string; name: string; category?: string | null }>;
  showBeltLevel: boolean;
}) {
  const set = (k: keyof ChildDetailsValue) => (v: string) => onChange({ ...value, [k]: v });
  // The date of birth changed: a belt level it no longer allows goes back to "No Experience".
  useEffect(() => {
    if (!showBeltLevel) return;
    const fit = fittingBeltLevel(value.belt_level, dateOfBirth, BELT_LEVEL_NONE);
    if (fit !== value.belt_level) onChange({ ...value, belt_level: fit });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateOfBirth, showBeltLevel, value.belt_level]);
  const text = (k: keyof ChildDetailsValue, label: string, placeholder = "", inputMode?: "decimal") => (
    <div className="space-y-1.5">
      <Label className={FORM_LABEL_CLS}>{label}</Label>
      <Input className={FORM_INPUT_CLS} inputMode={inputMode} value={value[k]} onChange={(e) => set(k)(e.target.value)} placeholder={placeholder} />
    </div>
  );
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {text("weight_kg", "Weight (kg)", "e.g. 25", "decimal")}
        {text("height_cm", "Height (cm)", "e.g. 120", "decimal")}
        {text("institution", "School", "The school they attend")}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {showBeltLevel && (
          <div className="space-y-1.5">
            <Label className={FORM_LABEL_CLS}>Belt level</Label>
            <Select value={value.belt_level} onValueChange={set("belt_level")}>
              <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}><SelectValue /></SelectTrigger>
              <SelectContent>
                {beltLevelOptions(dateOfBirth || null).map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.value === BELT_LEVEL_NONE ? o.label : <span className="inline-flex items-center gap-2"><BeltSwatch belt={o.value} />{o.label}</span>}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {/* Why the list follows the child's age, with the belts drawn. */}
            <BeltAgeGuide dateOfBirth={dateOfBirth || null} tone="admin" />
          </div>
        )}
        {text("previous_academy", "Previous academy / gym", "If any")}
        <StudioAnswerFields value={value} onChange={(patch) => onChange({ ...value, ...patch })} referralLabel="How did they hear about us?" />
        <div className="space-y-1.5">
          <Label className={FORM_LABEL_CLS}>Registering for</Label>
          <Select value={value.program_interest || "unset"} onValueChange={(v) => set("program_interest")(v === "unset" ? "" : v)}>
            <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}><SelectValue placeholder="Choose a class" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="unset">—</SelectItem>
              {programOptions(classes, audienceForDob(dateOfBirth).audience, value.program_interest).map((o) => (<SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div data-help-private className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {text("emergency_contact_name", "Emergency contact", "Name")}
        <div className="space-y-1.5">
          <Label className={FORM_LABEL_CLS}>Contact phone</Label>
          <PhoneNumberInput value={value.emergency_contact_phone} onChange={set("emergency_contact_phone")} />
        </div>
      </div>
      <div data-help-private className="space-y-1.5">
        <Label className={FORM_LABEL_CLS}>Medical conditions / allergies</Label>
        <Textarea className={cn(FORM_TEXTAREA_CLS)} rows={2} value={value.medical_notes} onChange={(e) => set("medical_notes")(e.target.value)} placeholder={`If none, write "${MEDICAL_NONE}"`} />
      </div>
      <div data-help-private className="space-y-1.5">
        <Label className={FORM_LABEL_CLS}>Comfort note (coaches only)</Label>
        <Textarea className={cn(FORM_TEXTAREA_CLS)} rows={2} value={value.support_notes} onChange={(e) => set("support_notes")(e.target.value)} placeholder="Sensory, developmental, learning or medical considerations — optional" />
      </div>
    </div>
  );
}
