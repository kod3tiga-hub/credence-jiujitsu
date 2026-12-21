import { cn } from "@/lib/utils";
import { SEGMENTED_GROUP_CLS, SEGMENTED_ITEM_CLS } from "@/lib/formStyles";

type SegmentOption<T extends string> = {
  value: T;
  label: string;
};

type ReportSegmentToggleProps<T extends string> = {
  value: T;
  options: SegmentOption<T>[];
  onChange: (value: T) => void;
  className?: string;
  /** Anchor for the admin help walkthroughs. */
  "data-help"?: string;
};

/** Segmented control in the admin Tabs style, used for the report chart toggles. */
export default function ReportSegmentToggle<T extends string>({
  value,
  options,
  onChange,
  className,
  "data-help": dataHelp,
}: ReportSegmentToggleProps<T>) {
  return (
    <div data-help={dataHelp} className={cn(SEGMENTED_GROUP_CLS, "max-w-full", className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={cn(
            SEGMENTED_ITEM_CLS,
            "shrink-0",
            value === option.value
              ? "bg-accent text-background"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
