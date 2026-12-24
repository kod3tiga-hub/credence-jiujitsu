import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Award, Megaphone, Newspaper, RefreshCw, Search, Trophy } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminPageTabs } from "@/components/admin/AdminPageTabs";
import { AdminLoadFailed, AdminLoading } from "@/components/admin/AdminLoadState";
import { StatusChip } from "@/components/shared/StatusChip";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatDateTimeJakarta } from "@/lib/format";
import { FORM_INPUT_CLS, FORM_SELECT_TRIGGER_CLS, SEGMENTED_GROUP_CLS, SEGMENTED_ITEM_CLS } from "@/lib/formStyles";
import {
  BAR_STATE_LABEL,
  NEWS_ATTENTION_LABEL,
  NEWS_AUDIENCE_LABEL,
  NEWS_KINDS,
  NEWS_KIND_LABEL,
  NEWS_STATUSES,
  barState,
  newsStatusMeta,
  type NewsAttention,
  type NewsAudience,
  type NewsItem,
  type NewsKind,
  type NewsStatus,
} from "@/lib/newsItems";
import { loadFailed } from "@/lib/recoveryHelp";
import { cn } from "@/lib/utils";
import {
  NEWS_ATTENTION_KEY,
  NEWS_ITEMS_KEY,
  fetchNewsAttention,
  fetchNewsItems,
} from "@/services/news/newsAdminService";
import { COMPETITIONS_KEY, fetchCompetitions, type CompetitionListRow } from "@/services/news/competitionAdminService";
import NewsItemDialog, { type CompetitionTab } from "@/pages/admin/news/NewsItemDialog";
import CompetitionDialog from "@/pages/admin/news/CompetitionDialog";
import CompetitionsTab from "@/pages/admin/news/CompetitionsTab";
import CompetitionRecordTab from "@/pages/admin/news/CompetitionRecordTab";
import SuggestedDraftsStrip from "@/pages/admin/news/SuggestedDraftsStrip";

type KindFilter = "all" | NewsKind;
type AudienceFilter = "all" | NewsAudience;
type StatusFilter = "all" | NewsStatus;
type View = "items" | "competitions" | "record";
const VIEWS: View[] = ["items", "competitions", "record"];

/** The moment an item went (or goes) live, else when it was made. */
const shownDate = (item: NewsItem) => item.publish_at ?? item.created_at;

/**
 * Admin → News & Events: one list
 * for news, events, competitions and announcements, which also feeds the announcement bar. A
 * moderator granted the page writes; only a full admin deletes. `?item=<id>` opens an item;
 * `?competition=<id>` (the staff alert's link) opens that competition's item.
 */
export default function NewsEventsManager() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [kind, setKind] = useState<KindFilter>("all");
  const [audience, setAudience] = useState<AudienceFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);

  const itemsQuery = useQuery({ queryKey: NEWS_ITEMS_KEY, queryFn: fetchNewsItems, staleTime: 30_000 });
  const attentionQuery = useQuery({ queryKey: NEWS_ATTENTION_KEY, queryFn: fetchNewsAttention, staleTime: 30_000 });
  const items = useMemo(() => itemsQuery.data ?? [], [itemsQuery.data]);
  const attention = attentionQuery.data ?? [];

  const competitionsQuery = useQuery({ queryKey: COMPETITIONS_KEY, queryFn: fetchCompetitions, staleTime: 30_000 });
  const competitions = useMemo(() => competitionsQuery.data ?? [], [competitionsQuery.data]);

  const viewParam = searchParams.get("view") as View | null;
  const view: View = viewParam && VIEWS.includes(viewParam) ? viewParam : "items";
  const setView = (next: View) => {
    const params = new URLSearchParams(searchParams);
    if (next === "items") params.delete("view");
    else params.set("view", next);
    setSearchParams(params, { replace: true });
  };

  // `?item=<id>` opens an item; `?competition=<id>` (the staff alert's link, Needs attention, the
  // record) opens that competition - its item on Athletes & results, or, with no item (a member
  // added it), the competition on its own. A merged one opens the one it was merged into.
  const openId = searchParams.get("item");
  const tabParam = searchParams.get("tab");
  const requested = searchParams.get("competition");
  const requestedRow = requested ? competitions.find((c) => c.id === requested) : null;
  const competitionId = requestedRow?.approval === "merged" && requestedRow.merged_into ? requestedRow.merged_into : requested;
  const open =
    (openId && items.find((i) => i.id === openId)) ||
    (competitionId && items.find((i) => i.kind === "competition" && i.competition_id === competitionId)) ||
    null;
  const openCompetition: CompetitionListRow | null =
    !open && competitionId ? competitions.find((c) => c.id === competitionId) ?? null : null;
  const initialTab: CompetitionTab =
    tabParam === "details" || tabParam === "athletes" ? tabParam : competitionId ? "athletes" : "details";

  const setOpen = (id: string | null, tab?: CompetitionTab) => {
    const next = new URLSearchParams(searchParams);
    next.delete("competition");
    next.delete("tab");
    if (id) next.set("item", id);
    else next.delete("item");
    if (id && tab) next.set("tab", tab);
    setSearchParams(next, { replace: true });
  };
  const showCompetition = (id: string, tab: CompetitionTab = "athletes") => {
    const next = new URLSearchParams(searchParams);
    next.delete("item");
    next.set("competition", id);
    next.set("tab", tab);
    setSearchParams(next, { replace: true });
  };

  const counts = useMemo(() => {
    const byKind: Record<KindFilter, number> = { all: items.length, news: 0, event: 0, competition: 0, announcement: 0 };
    for (const i of items) byKind[i.kind] += 1;
    return byKind;
  }, [items]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => {
      const live = newsStatusMeta(i.status, i.publish_at).label;
      return (
        (kind === "all" || i.kind === kind) &&
        (audience === "all" || i.audience === audience) &&
        (status === "all" || (status === "published" ? live === "Published" : status === "scheduled" ? live === "Scheduled" : i.status === status)) &&
        (!q || [i.title, i.summary, i.venue, i.competition?.name, i.competition?.city].some((v) => v?.toLowerCase().includes(q)))
      );
    });
  }, [items, kind, audience, status, search]);

  /** The lists, Needs attention, the competitions' athletes and the announcement bar the website and portal read. */
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: NEWS_ITEMS_KEY }),
      queryClient.invalidateQueries({ queryKey: NEWS_ATTENTION_KEY }),
      queryClient.invalidateQueries({ queryKey: COMPETITIONS_KEY }),
      queryClient.invalidateQueries({ queryKey: ["admin", "competition-entries"] }),
      queryClient.invalidateQueries({ queryKey: ["public-announcements"] }),
    ]);

  const openAttention = (row: NewsAttention) => {
    if (row.item_id) return setOpen(row.item_id);
    // A competition to approve opens on its details (the review sits on top); a claim on its athletes.
    if (row.competition_id) showCompetition(row.competition_id, row.kind === "competition" ? "details" : "athletes");
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="NEWS & EVENTS"
        subtitle="News, events, competitions and announcements for the website, the portal and the announcement bar."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  data-help="news-refresh"
                  onClick={() => void refresh()}
                  className="rounded-xl border border-border bg-card p-2 transition-colors hover:border-accent/50"
                  aria-label="Refresh"
                >
                  <RefreshCw className="h-4 w-4 text-foreground" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Refresh</TooltipContent>
            </Tooltip>
            <button
              type="button"
              data-help="news-new"
              onClick={() => setCreating(true)}
              className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90"
            >
              <span className="text-xl leading-none">+</span>New Item
            </button>
          </div>
        }
      />

      {!loadFailed(attentionQuery) && attention.length > 0 && <AttentionStrip rows={attention} onOpen={openAttention} />}

      <SuggestedDraftsStrip
        onOpenItem={async (id) => {
          await refresh();
          setOpen(id);
        }}
      />

      <AdminPageTabs
        aria-label="News & Events view"
        data-help="news-tabs"
        value={view}
        onValueChange={setView}
        items={[
          { value: "items", label: "Items", icon: Newspaper, help: "news-tab-items" },
          { value: "competitions", label: "Competitions", icon: Trophy, help: "news-tab-competitions" },
          { value: "record", label: "Competition record", icon: Award, help: "news-tab-record" },
        ]}
      />

      {view === "competitions" && <CompetitionsTab query={competitionsQuery} onOpen={(c) => showCompetition(c.id, "details")} />}
      {view === "record" && <CompetitionRecordTab onOpenCompetition={(id) => showCompetition(id, "athletes")} />}

      {view === "items" && (
        <>
          <div className="space-y-3 rounded-xl bg-muted/30 px-3 py-2.5">
            <div data-help="news-kind-filter" className={cn(SEGMENTED_GROUP_CLS, "h-auto min-h-10 w-full flex-wrap py-1 sm:w-auto")} role="group" aria-label="Kind">
              {(["all", ...NEWS_KINDS] as KindFilter[]).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setKind(value)}
                  className={cn(
                    SEGMENTED_ITEM_CLS,
                    "flex-1 sm:flex-none",
                    kind === value ? "bg-accent text-background" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {value === "all" ? "All" : NEWS_KIND_LABEL[value]} ({counts[value]})
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div data-help="news-audience-filter" className="w-full sm:w-44">
                <Select value={audience} onValueChange={(v) => setAudience(v as AudienceFilter)}>
                  <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "h-8 text-xs")} aria-label="Who is it for">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Everyone it is for</SelectItem>
                    <SelectItem value="public">{NEWS_AUDIENCE_LABEL.public}</SelectItem>
                    <SelectItem value="members">{NEWS_AUDIENCE_LABEL.members}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div data-help="news-status-filter" className="w-full sm:w-40">
                <Select value={status} onValueChange={(v) => setStatus(v as StatusFilter)}>
                  <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "h-8 text-xs")} aria-label="Status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Every status</SelectItem>
                    {NEWS_STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {newsStatusMeta(s).label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  data-help="news-search"
                  placeholder="Search by title, venue or city..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className={cn(FORM_INPUT_CLS, "h-8 pl-9 text-xs")}
                />
              </div>
            </div>
          </div>

          {loadFailed(itemsQuery) ? (
            <AdminLoadFailed title="Couldn't load News & Events" queries={[itemsQuery]} />
          ) : itemsQuery.isPending ? (
            <AdminLoading preset="rows" slow />
          ) : (
            <div data-help="news-table" className="overflow-hidden rounded-xl bg-muted/30">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[860px]">
                  <thead className="bg-muted/50">
                    <tr className="border-b border-accent/20">
                      <th className="p-3 text-left text-xs font-black">Title</th>
                      <th className="p-3 text-left text-xs font-black">Kind</th>
                      <th className="p-3 text-left text-xs font-black">Who is it for</th>
                      <th className="p-3 text-left text-xs font-black">Status</th>
                      <th className="p-3 text-left text-xs font-black">Published</th>
                      <th className="p-3 text-left text-xs font-black">Bar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-sm text-muted-foreground">
                          {items.length === 0 ? "Nothing here yet. Write the first one with + New Item." : "Nothing matches the filters."}
                        </td>
                      </tr>
                    ) : (
                      shown.map((item) => {
                        const meta = newsStatusMeta(item.status, item.publish_at);
                        const bar = barState(item);
                        return (
                          <tr
                            key={item.id}
                            data-help="news-row"
                            onClick={() => setOpen(item.id)}
                            className="cursor-pointer border-b border-border/40 transition-colors last:border-0 hover:bg-accent/5"
                          >
                            <td className="max-w-[360px] p-3">
                              <button
                                type="button"
                                className="line-clamp-2 text-left text-sm font-semibold hover:text-accent"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpen(item.id);
                                }}
                              >
                                {item.title}
                              </button>
                              {item.special_class_id && (
                                <p className="mt-0.5 text-[11px] text-muted-foreground" data-help="news-auto">
                                  Automatic — follows its special class in Schedule.
                                </p>
                              )}
                            </td>
                            <td className="p-3 text-sm">{NEWS_KIND_LABEL[item.kind]}</td>
                            <td className="p-3 text-sm text-muted-foreground">{NEWS_AUDIENCE_LABEL[item.audience]}</td>
                            <td className="p-3">
                              <StatusChip tone={meta.tone} data-help="news-status">
                                {meta.label}
                              </StatusChip>
                            </td>
                            <td className="whitespace-nowrap p-3 text-sm text-muted-foreground">
                              {item.status === "draft" ? "—" : formatDateTimeJakarta(shownDate(item))}
                            </td>
                            <td className="whitespace-nowrap p-3 text-sm">
                              {bar === "on" ? (
                                <span className="inline-flex items-center gap-1.5 text-foreground">
                                  <Megaphone className="h-3.5 w-3.5 text-accent" />
                                  {BAR_STATE_LABEL.on}
                                </span>
                              ) : (
                                <span className="text-muted-foreground">{BAR_STATE_LABEL[bar]}</span>
                              )}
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
        </>
      )}

      <NewsItemDialog
        open={creating || !!open}
        item={creating ? null : open}
        initialTab={initialTab}
        onClose={() => {
          setCreating(false);
          setOpen(null);
        }}
        onSaved={async (id) => {
          setCreating(false);
          await refresh();
          setOpen(id);
        }}
        onDeleted={async () => {
          setOpen(null);
          await refresh();
        }}
      />

      <CompetitionDialog
        open={!!openCompetition}
        competition={openCompetition}
        mergeTargets={competitions}
        initialTab={initialTab}
        onClose={() => setOpen(null)}
        onChanged={refresh}
      />
    </div>
  );
}

/** Items and the waiting claims: what the academy has to act on. */
function AttentionStrip({ rows, onOpen }: { rows: NewsAttention[]; onOpen: (row: NewsAttention) => void }) {
  const opens = (row: NewsAttention) => !!row.item_id || !!row.competition_id;
  return (
    <div data-help="news-attention" className="rounded-xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 text-muted-foreground" />
        <p className="text-sm font-semibold">Needs attention</p>
        <StatusChip tone="warning">{rows.length}</StatusChip>
      </div>
      <ul className="space-y-1.5">
        {rows.map((row, i) => (
          <li key={`${row.kind}-${row.item_id ?? row.entry_id ?? row.division_id ?? row.competition_id}-${row.member_id ?? i}`}>
            <button
              type="button"
              disabled={!opens(row)}
              onClick={() => onOpen(row)}
              className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-muted/30 disabled:pointer-events-none"
            >
              <StatusChip tone="warning">{NEWS_ATTENTION_LABEL[row.kind] ?? row.kind}</StatusChip>
              <span className="text-sm font-semibold">{row.title}</span>
              <span className="text-xs text-muted-foreground" data-help-private>
                {row.detail}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
