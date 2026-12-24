import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import WhatsAppButton from "@/components/admin/reports/WhatsAppButton";
import { RecordLink } from "@/components/admin/RecordLink";
import { FROM_REPORT_STATE, type RecordTarget } from "@/lib/recordLinks";

export type FollowUpItem = {
  key: string;
  name: string;
  /** Second line: package, child/guardian, … */
  sub?: string | null;
  /** Why this person is on the list ("4 days left", "Last check-in 22 days ago"). */
  detail: string;
  phone: string | null;
  message: string;
  contactLabel: string;
  /** The record the name opens: the member, or the invoice / package request the row is about. Plain text without one. */
  to?: RecordTarget | null;
};

interface FollowUpListProps {
  title: string;
  description: string;
  items: FollowUpItem[];
  /** Shown when nobody is on the list. */
  emptyText: string;
  /** Extra control in the header (window picker, "Review" link). */
  action?: ReactNode;
  previewCount?: number;
  "data-help"?: string;
}

/** One "who to contact" list on Reports → Overview: name, why, and a WhatsApp button per row. */
export default function FollowUpList({
  title,
  description,
  items,
  emptyText,
  action,
  previewCount = 5,
  "data-help": dataHelp,
}: FollowUpListProps) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? items : items.slice(0, previewCount);

  return (
    <div data-help={dataHelp} className="bg-card rounded-xl overflow-hidden flex flex-col">
      <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-white/[0.06]">
        <div className="min-w-0">
          {/* No count here: the side list beside it already shows it. */}
          <h3 className="text-sm font-black tracking-wide uppercase text-foreground">{title}</h3>
          <p className="text-[11px] text-muted-foreground/70 mt-1 leading-snug">{description}</p>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>

      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground px-5 py-6">{emptyText}</p>
      ) : (
        <ul className="divide-y divide-white/[0.05]">
          {shown.map((item) => (
            <li key={item.key} className="flex items-center gap-3 px-5 py-2.5">
              <div className="min-w-0 flex-1">
                {/* A link only when the viewer can open the record; otherwise the same name as plain text. */}
                <p data-help-private className="truncate text-sm font-semibold">
                  <RecordLink to={item.to} state={FROM_REPORT_STATE} className="text-foreground">{item.name}</RecordLink>
                </p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {item.detail}
                  {item.sub ? <span className="text-muted-foreground/60"> · {item.sub}</span> : null}
                </p>
              </div>
              <WhatsAppButton phone={item.phone} message={item.message} contactLabel={item.contactLabel} />
            </li>
          ))}
        </ul>
      )}

      {items.length > previewCount && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-auto flex items-center justify-center gap-1 border-t border-white/[0.06] px-5 py-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
        >
          {expanded ? <>Show fewer <ChevronUp className="w-3.5 h-3.5" /></> : <>Show all {items.length} <ChevronDown className="w-3.5 h-3.5" /></>}
        </button>
      )}
    </div>
  );
}
