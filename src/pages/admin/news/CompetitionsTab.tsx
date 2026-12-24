import { useMemo, useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { AdminLoadFailed, AdminLoading } from "@/components/admin/AdminLoadState";
import { StatusChip } from "@/components/shared/StatusChip";
import { Input } from "@/components/ui/input";
import { approvalMeta, originLabel } from "@/lib/competitions";
import { formatDate } from "@/lib/format";
import { FORM_INPUT_CLS, SEGMENTED_GROUP_CLS, SEGMENTED_ITEM_CLS } from "@/lib/formStyles";
import { COMPETITION_LEVEL_LABEL, newsStatusMeta, type CompetitionLevel } from "@/lib/newsItems";
import { loadFailed } from "@/lib/recoveryHelp";
import { cn } from "@/lib/utils";
import type { CompetitionListRow } from "@/services/news/competitionAdminService";

type Show = "all" | "pending";

const dates = (c: Pick<CompetitionListRow, "starts_on" | "ends_on">) =>
  c.ends_on && c.ends_on !== c.starts_on ? `${formatDate(c.starts_on)} – ${formatDate(c.ends_on)}` : formatDate(c.starts_on);

/**
 * Every competition record: the ones with a News & Events item and the ones
 * members added, which have none - this is where those are found, approved or merged. Merged ones are
 * history and stay out of the list.
 */
export default function CompetitionsTab({
  query,
  onOpen,
}: {
  query: UseQueryResult<CompetitionListRow[]>;
  onOpen: (c: CompetitionListRow) => void;
}) {
  const [show, setShow] = useState<Show>("all");
  const [search, setSearch] = useState("");
  const live = useMemo(() => (query.data ?? []).filter((c) => c.approval !== "merged"), [query.data]);
  const pendingCount = live.filter((c) => c.approval === "pending").length;
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return live.filter(
      (c) =>
        (show === "all" || c.approval === "pending") &&
        (!q || [c.name, c.organiser, c.city, c.venue].some((v) => v?.toLowerCase().includes(q))),
    );
  }, [live, show, search]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl bg-muted/30 px-3 py-2.5">
        <div className={cn(SEGMENTED_GROUP_CLS, "w-full sm:w-auto")} role="group" aria-label="Show" data-help="competitions-filter">
          {(["all", "pending"] as Show[]).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setShow(s)}
              className={cn(SEGMENTED_ITEM_CLS, "flex-1 sm:flex-none", show === s ? "bg-accent text-background" : "text-muted-foreground hover:text-foreground")}
            >
              {s === "all" ? `All (${live.length})` : `Waiting for approval (${pendingCount})`}
            </button>
          ))}
        </div>
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by name, organiser or city..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={cn(FORM_INPUT_CLS, "h-8 pl-9 text-xs")}
          />
        </div>
      </div>

      {loadFailed(query) ? (
        <AdminLoadFailed title="Couldn't load the competitions" queries={[query]} />
      ) : query.isPending ? (
        <AdminLoading preset="rows" slow />
      ) : (
        <div data-help="competitions-table" className="overflow-hidden rounded-xl bg-muted/30">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px]">
              <thead className="bg-muted/50">
                <tr className="border-b border-accent/20">
                  <th className="p-3 text-left text-xs font-black">Competition</th>
                  <th className="p-3 text-left text-xs font-black">Date</th>
                  <th className="p-3 text-left text-xs font-black">City</th>
                  <th className="p-3 text-left text-xs font-black">Status</th>
                  <th className="p-3 text-right text-xs font-black">Entries</th>
                  <th className="p-3 text-left text-xs font-black">Page</th>
                </tr>
              </thead>
              <tbody>
                {shown.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-sm text-muted-foreground">
                      {live.length === 0
                        ? "No competitions yet. Add one with + New Item → Competition; members can add the ones they entered."
                        : "Nothing matches the filters."}
                    </td>
                  </tr>
                ) : (
                  shown.map((c) => {
                    const approval = approvalMeta(c.approval);
                    const item = c.items[0];
                    return (
                      <tr
                        key={c.id}
                        data-help="competitions-row"
                        onClick={() => onOpen(c)}
                        className="cursor-pointer border-b border-border/40 transition-colors last:border-0 hover:bg-accent/5"
                      >
                        <td className="max-w-[320px] p-3">
                          <p className="line-clamp-2 text-sm font-semibold">{c.name}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {[c.organiser, c.level ? COMPETITION_LEVEL_LABEL[c.level as CompetitionLevel] : null, originLabel(c.origin)]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        </td>
                        <td className="whitespace-nowrap p-3 text-sm text-muted-foreground">{dates(c)}</td>
                        <td className="p-3 text-sm text-muted-foreground">{c.city ?? "—"}</td>
                        <td className="p-3">
                          <StatusChip tone={approval.tone}>{approval.label}</StatusChip>
                        </td>
                        <td className="p-3 text-right text-sm">{c.entries[0]?.count ?? 0}</td>
                        <td className="p-3 text-sm text-muted-foreground">
                          {item ? newsStatusMeta(item.status).label : "No page"}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
