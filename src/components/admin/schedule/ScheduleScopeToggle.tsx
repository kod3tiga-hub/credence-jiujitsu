import { cn } from "@/lib/utils";
import { FORM_LABEL_CLS, SEGMENTED_GROUP_CLS, SEGMENTED_ITEM_CLS } from "@/lib/formStyles";
import { Label } from "@/components/ui/label";
import type { ScheduleMode } from "./scheduleTypes";

/**
 * Where a schedule change applies - the Schedule page's Template / This Week choice,
 * asked inside the form when the change starts from one session (the Bookings page).
 * `week` = that date only (an override, or a class of its own on that date);
 * `template` = the recurring weekly schedule.
 */
interface Props {
  value: ScheduleMode;
  onChange: (next: ScheduleMode) => void;
  /** The date "This date only" refers to, e.g. "Mon, Oct 12". */
  dateLabel: string;
  /** A session that only exists on that date has no weekly schedule to change. */
  weeklyDisabled?: boolean;
  label?: string;
}

export default function ScheduleScopeToggle({
  value, onChange, dateLabel, weeklyDisabled, label = "Apply to",
}: Props) {
  const options: { key: ScheduleMode; text: string; disabled?: boolean }[] = [
    { key: "week", text: "This date only" },
    { key: "template", text: "Every week", disabled: weeklyDisabled },
  ];

  return (
    <div className="space-y-1.5">
      <Label className={FORM_LABEL_CLS}>{label}</Label>
      <div className={cn(SEGMENTED_GROUP_CLS, "w-full")} role="radiogroup" aria-label={label}>
        {options.map((option) => (
          <button
            key={option.key}
            type="button"
            role="radio"
            aria-checked={value === option.key}
            disabled={option.disabled}
            onClick={() => onChange(option.key)}
            className={cn(
              SEGMENTED_ITEM_CLS,
              "flex-1 disabled:opacity-40 disabled:pointer-events-none",
              value === option.key
                ? "bg-accent text-background"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.text}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {value === "week"
          ? `Only ${dateLabel} changes. Other weeks keep the regular schedule.`
          : "Changes the regular weekly schedule — every week from now on."}
      </p>
    </div>
  );
}
