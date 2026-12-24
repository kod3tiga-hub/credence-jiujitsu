import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useProfileChecklist } from "@/hooks/useProfileChecklist";
import { completePath, firstNameOf, needLabel, whoseOf, type ChecklistItem } from "@/lib/profileChecklist";
import { cn } from "@/lib/utils";
import { PButton, RowChevron } from "@/components/portal/PortalUI";

/**
 * Finish Your Profile: what a member still has to add after
 * sign-up - the required items first, each with when it is needed (*Needed before your first class* /
 * *Needed after 3 classes*), then the optional ones. Each row opens its one-field form at
 * `/user/complete/<item>`. On Home for whoever the switcher shows, and per child on Family. It is not on
 * the page at all when nothing is left.
 */

const OPTIONAL_SHOWN = 3;

function Row({ item, graceClasses, onOpen }: { item: ChecklistItem; graceClasses: number; onOpen: () => void }) {
  const need = needLabel(item.need, graceClasses);
  return (
    <button type="button" onClick={onOpen} className="flex min-h-14 w-full items-center gap-3 border-0 border-t border-portal-line bg-transparent px-0.5 py-2.5 text-left">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[16px] font-semibold text-white">{item.title}</span>
        <span className={cn("text-[14px] leading-[1.4]", item.blocking ? "text-[#fbbf24]" : "text-portal-sub")}>{need ?? item.hint}</span>
      </span>
      <RowChevron className="flex-none" />
    </button>
  );
}

export function FinishProfileCard({ memberId, isChild, name, hideWaiver = false, className }: {
  memberId: string | null | undefined;
  isChild: boolean;
  /** The person's full name (a child's first name is used in the title). */
  name: string | null | undefined;
  /** Home shows the waiver as its own banner, so the card leaves it out there. */
  hideWaiver?: boolean;
  className?: string;
}) {
  const navigate = useNavigate();
  const [all, setAll] = useState(false);
  const first = firstNameOf(name);
  const checklist = useProfileChecklist(memberId, isChild, whoseOf(isChild ? first : null));
  if (!memberId || checklist.isPending) return null;

  if (checklist.failed || !checklist.items) {
    return (
      <div className={cn("flex items-center gap-3 rounded-xl border border-portal-edge bg-portal-card px-4 py-3", className)}>
        <span className="flex-1 text-[14px] leading-[1.45] text-portal-sub">We couldn't load {isChild ? `${first}'s` : "your"} checklist.</span>
        <PButton tier="secondary" onClick={() => checklist.queries.forEach((q) => void q.refetch())} className="min-h-11 px-4 text-[14px]">Try again</PButton>
      </div>
    );
  }

  const items = checklist.items.filter((i) => !(hideWaiver && i.key === "waiver"));
  if (items.length === 0) return null;
  const required = items.filter((i) => i.need !== null);
  const optional = items.filter((i) => i.need === null);
  const shown = all ? optional : optional.slice(0, OPTIONAL_SHOWN);
  const grace = checklist.status?.graceClasses ?? 3;

  return (
    <section aria-label={isChild ? `Finish ${first}'s Profile` : "Finish Your Profile"} className={cn("flex flex-col gap-1 rounded-xl border border-portal-edge bg-portal-card p-4", className)}>
      <div className="flex items-baseline justify-between gap-3 pb-2">
        <h2 className="m-0 text-[18px] font-extrabold text-white">{isChild ? `Finish ${first}'s Profile` : "Finish Your Profile"}</h2>
        <span className="whitespace-nowrap text-[13px] text-portal-sub">{items.length} left</span>
      </div>
      {[...required, ...shown].map((item) => (
        <Row key={item.key} item={item} graceClasses={grace} onOpen={() => navigate(completePath(item.key, memberId, isChild))} />
      ))}
      {!all && optional.length > shown.length && (
        <button type="button" onClick={() => setAll(true)} className="min-h-11 self-start border-0 bg-transparent px-0.5 text-[14px] font-semibold text-portal-sage">
          Show {optional.length - shown.length} more
        </button>
      )}
    </section>
  );
}
