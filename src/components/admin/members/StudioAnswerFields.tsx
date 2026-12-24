import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import {
  REFERRAL_CHANNELS,
  REFERRAL_DETAIL_MAX,
  referralChannelOption,
  RESIDENCE_AREAS,
  RESIDENCE_OTHER,
  type StudioProfileForm,
} from "@/lib/memberProfileFields";

type Answers = Pick<StudioProfileForm, "residence_area" | "residence_other" | "referral_source" | "referral_detail">;

const UNSET = "unset";

/**
 * "Area of Residence" and "How They Heard About Us" as list pickers for the admin forms
 * (Member Detail, Add Member, the child dialogs). Renders grid cells, so it drops into the
 * caller's `grid-cols-1 sm:grid-cols-2`; the follow-up box appears only when it is needed.
 */
export function StudioAnswerFields({
  value,
  onChange,
  referralLabel = "How They Heard About Us",
}: {
  value: Answers;
  onChange: (patch: Partial<Answers>) => void;
  referralLabel?: string;
}) {
  const channel = referralChannelOption(value.referral_source);
  return (
    <>
      <div className="space-y-1.5">
        <Label className={FORM_LABEL_CLS}>Area of Residence</Label>
        <Select value={value.residence_area || UNSET} onValueChange={(v) => onChange({ residence_area: v === UNSET ? "" : v })}>
          <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={UNSET}>—</SelectItem>
            {RESIDENCE_AREAS.map((a) => <SelectItem key={a.value} value={a.value}>{a.value}</SelectItem>)}
            <SelectItem value={RESIDENCE_OTHER}>Other</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {value.residence_area === RESIDENCE_OTHER && (
        <div className="space-y-1.5">
          <Label className={FORM_LABEL_CLS}>Area (other)</Label>
          <Input className={FORM_INPUT_CLS} value={value.residence_other} placeholder="Type the area"
            onChange={(e) => onChange({ residence_other: e.target.value })} />
        </div>
      )}
      <div className="space-y-1.5">
        <Label className={FORM_LABEL_CLS}>{referralLabel}</Label>
        <Select value={value.referral_source || UNSET} onValueChange={(v) => onChange({ referral_source: v === UNSET ? "" : v })}>
          <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={UNSET}>—</SelectItem>
            {REFERRAL_CHANNELS.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {channel && (
        <div className="space-y-1.5">
          <Label className={FORM_LABEL_CLS}>{channel.detailLabel}{channel.detailRequired ? " *" : ""}</Label>
          <Input className={FORM_INPUT_CLS} value={value.referral_detail} placeholder={channel.detailPlaceholder} maxLength={REFERRAL_DETAIL_MAX}
            onChange={(e) => onChange({ referral_detail: e.target.value })} />
        </div>
      )}
    </>
  );
}
