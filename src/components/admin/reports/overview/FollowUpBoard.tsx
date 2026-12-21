import { useEffect, useState, type ReactNode } from "react";
import FollowUpList, { type FollowUpItem } from "./FollowUpList";
import { cn } from "@/lib/utils";

export type FollowUpTone = "amber" | "red" | "accent";

export type FollowUpListDef = {
  id: string;
  /** Lists sharing a group sit together in the side list, split from the next group by a hairline. */
  group: string;
  title: string;
  description: string;
  items: FollowUpItem[];
  emptyText: string;
  tone: FollowUpTone;
  action?: ReactNode;
  /** The time window the list covers, short - shown beside its name in the side list. */
  range?: string;
  /** `data-help` anchor - on the list's button, so a walkthrough can always find it. */
  help?: string;
};

const COUNT_TONE: Record<FollowUpTone, string> = {
  amber: "text-amber-400",
  red: "text-red-400",
  accent: "text-accent",
};

/**
 * The FOLLOW UP block of Reports → Overview: the lists are a side menu with their counts and one list is open at a time
 * (an accordion below lg). It opens on the first list that has someone on it, or on `openId`
 * (`?followUp=`, how Ask opens one list), open below lg too.
 */
export default function FollowUpBoard({ lists, openId = null }: { lists: FollowUpListDef[]; openId?: string | null }) {
  const firstWithPeople = lists.find((l) => l.items.length > 0)?.id ?? lists[0]?.id;
  const [selectedId, setSelectedId] = useState<string | null>(openId);
  // Below lg the open list sits under its button; tapping it again closes it.
  const [mobileOpen, setMobileOpen] = useState(!!openId);
  useEffect(() => {
    if (!openId) return;
    setSelectedId(openId);
    setMobileOpen(true);
  }, [openId]);

  const selected = lists.find((l) => l.id === (selectedId ?? firstWithPeople)) ?? lists[0];
  if (!selected) return null;

  const detail = (
    <FollowUpList
      key={selected.id}
      title={selected.title}
      description={selected.description}
      items={selected.items}
      emptyText={selected.emptyText}
      action={selected.action}
    />
  );

  const groups = [...new Set(lists.map((l) => l.group))];

  return (
    <div className="grid gap-4 lg:grid-cols-[250px_minmax(0,1fr)] lg:items-start">
      <nav aria-label="Follow-up lists" className="bg-card rounded-xl p-1.5">
        {groups.map((group, gi) => (
          // Groups are told apart by a hairline, not a heading - the side list stays one quiet column.
          <ul key={group} className={cn("space-y-px", gi > 0 && "mt-1.5 pt-1.5 border-t border-white/[0.06]")}>
            {lists.filter((l) => l.group === group).map((list) => {
              const isSelected = list.id === selected.id;
              const count = list.items.length;
              return (
                <li key={list.id}>
                  <button
                    type="button"
                    data-help={list.help}
                    aria-current={isSelected ? "true" : undefined}
                    onClick={() => {
                      setMobileOpen(isSelected ? !mobileOpen : true);
                      setSelectedId(list.id);
                    }}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[13px] transition-colors",
                      isSelected ? "bg-white/[0.06] text-foreground font-semibold" : "hover:bg-white/[0.03]",
                      !isSelected && (count > 0 ? "text-foreground/85" : "text-muted-foreground/60"),
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate">{list.title}</span>
                    {list.range && <span className="shrink-0 text-[11px] text-muted-foreground/60 tabular-nums">{list.range}</span>}
                    <span className={cn(
                      "w-6 shrink-0 text-right text-[13px] font-semibold tabular-nums",
                      count > 0 ? COUNT_TONE[list.tone] : "text-muted-foreground/40",
                    )}>
                      {count.toLocaleString("id-ID")}
                    </span>
                  </button>
                  {isSelected && mobileOpen && <div className="lg:hidden mt-1.5 mb-2">{detail}</div>}
                </li>
              );
            })}
          </ul>
        ))}
      </nav>

      <div className="hidden lg:block min-w-0">{detail}</div>
    </div>
  );
}
