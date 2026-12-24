import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FORM_SELECT_TRIGGER_CLS, SEGMENTED_GROUP_CLS, SEGMENTED_TAB_CLS } from "@/lib/formStyles";
import { cn } from "@/lib/utils";
import { StatusChip } from "@/components/shared/StatusChip";

export type AdminTabItem = {
  value: string;
  label: string;
  /** Leave the tab out without breaking the array (e.g. a child member has no Registrations). */
  hidden?: boolean;
  /** `data-help` anchor on the tab (help walkthroughs click it). */
  help?: string;
  /** Items waiting on the academy inside this tab (Needs attention): an amber chip, hidden at 0. */
  attention?: number;
};

/** The amber count after a tab label - the academy acts next. */
function AttentionCount({ count }: { count?: number }) {
  if (!count) return null;
  return (
    <StatusChip tone="warning" aria-label={`${count} need${count === 1 ? "s" : ""} attention`} className="ml-1.5 px-1.5 py-0 text-[10px] leading-4">
      {count}
    </StatusChip>
  );
}

/** Which breakpoint the segmented strip takes over at. Static strings so JIT keeps them. */
const VARIANTS = {
  sm: { list: "hidden sm:inline-flex", select: "sm:hidden" },
  md: { list: "hidden md:inline-flex", select: "md:hidden" },
  lg: { list: "hidden lg:inline-flex", select: "lg:hidden" },
} as const;

interface AdminTabsBarProps {
  items: AdminTabItem[];
  value: string;
  onValueChange: (value: string) => void;
  /** Where the dropdown gives way to the strip. `lg` when a page action sits beside it. */
  breakpoint?: keyof typeof VARIANTS;
  className?: string;
}

/**
 * The admin tab switcher: a dropdown while the strip would not fit, the segmented
 * control once it does.
 *
 * Five tabs beside a page action do not fit a phone. Letting the strip scroll
 * sideways technically fits them, but it hides tabs behind a gesture nobody looks
 * for - so below `breakpoint` the same tabs render as a full-width Select instead.
 *
 * It drives a **controlled** `<Tabs value onValueChange>`; both controls write the
 * same state, so switching width mid-session keeps the open tab.
 */
export function AdminTabsBar({
  items,
  value,
  onValueChange,
  breakpoint = "lg",
  className,
}: AdminTabsBarProps) {
  const visible = items.filter((item) => !item.hidden);
  const variant = VARIANTS[breakpoint];

  return (
    <>
      <Select value={value} onValueChange={onValueChange}>
        <SelectTrigger
          className={cn(FORM_SELECT_TRIGGER_CLS, "h-10 w-full font-semibold", variant.select, className)}
          aria-label="Select tab"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {visible.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
              <AttentionCount count={item.attention} />
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <TabsList className={cn(SEGMENTED_GROUP_CLS, variant.list, className)}>
        {visible.map((item) => (
          <TabsTrigger key={item.value} value={item.value} data-help={item.help} className={cn(SEGMENTED_TAB_CLS, "shrink-0")}>
            {item.label}
            <AttentionCount count={item.attention} />
          </TabsTrigger>
        ))}
      </TabsList>
    </>
  );
}
