import { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueries, useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { todayJakartaYmd } from "@/lib/format";
import { STATUS_TONE_TEXT } from "@/lib/statusTone";
import { loadFailed } from "@/lib/recoveryHelp";
import { KICKER_CLS } from "@/lib/typeStyles";
import type { BuiltCardSpec } from "@/lib/dashboardLayout";
import ReportDelta from "@/components/admin/reports/ReportDelta";
import { AdminLoadFailed } from "@/components/admin/AdminLoadState";
import { memberDirectoryQuery } from "@/components/admin/dashboard/memberDirectory";
import { memberFilterValue, peopleOfMemberFilter } from "@/lib/memberFilter";
import { guardianChildrenQuery } from "@/components/admin/dashboard/memberChildren";
import { GROUP_LABELS, measureCountQuery, measureValue, type CountQuery, type Measure, type MeasureContext } from "@/components/admin/measures/measures";
import { comparisonCountQuery, isDatedMeasure, measureComparison, measureGroups, measureHeatmap, measureSeries, measureStacks, seriesStart } from "@/components/admin/measures/measureSeries";
import { formatReportPeriod } from "@/lib/reportExport";
import { DASHBOARD_CARD_CLS, NumberCard } from "@/components/admin/dashboard/NumberCard";
import { RECORD_ROW_CLS, RecordRowLink, useRecordPathResolver } from "@/components/admin/RecordLink";
import MeasureLineChart from "@/components/admin/dashboard/charts/MeasureLineChart";
import MeasureBars from "@/components/admin/dashboard/charts/MeasureBars";
import MeasureStackedBars from "@/components/admin/dashboard/charts/MeasureStackedBars";
import MeasureDonut from "@/components/admin/dashboard/charts/MeasureDonut";
import MeasureHeatmap from "@/components/admin/dashboard/charts/MeasureHeatmap";
import { LIST_CARD_ROWS, measureList } from "@/components/admin/measures/measureLists";
import { formatMeasureValue } from "@/components/admin/dashboard/charts/chartKit";
import { MAX_DONUT_GROUPS, MEMBER_CHILDREN_KEY, REMOVED_MEASURE_LINE, resolveBuiltCard, withCurrentChildren, type ResolvedBuiltCard } from "@/components/admin/dashboard/builtCards";

type Resolved = Extract<ResolvedBuiltCard, { ok: true }>;

/** A count query as `useQuery` options (its key copied, so the readonly key type fits). */
const countOptions = (query: CountQuery) => ({ ...query, queryKey: [...query.queryKey] });

/**
 * A **built card** on the dashboard: its saved choices read against
 * today's measures, counted by the measure's page rule and opening that page on the same records.
 * A card always shows the period it was saved with. A load that failed is the recovery box,
 * never a 0; a measure that no longer exists says so.
 */
export default function BuiltCard({
  spec,
  today: pinnedToday,
  mayReadMembers = false,
}: {
  spec: BuiltCardSpec;
  today?: string;
  /** The viewer may open Members, whose directory says whether a card's one person still exists. */
  mayReadMembers?: boolean;
}) {
  const today = pinnedToday ?? todayJakartaYmd();
  // A person with their children: the children linked to them today. Without Members the card
  // keeps the children saved with it.
  const wantsChildren = mayReadMembers && spec.filter[MEMBER_CHILDREN_KEY] === "yes";
  const children = useQuery({ ...guardianChildrenQuery, enabled: wantsChildren });
  const liveSpec = useMemo(() => (wantsChildren && children.data ? withCurrentChildren(spec, children.data) : spec), [spec, wantsChildren, children.data]);
  const resolved = useMemo(() => resolveBuiltCard(liveSpec, today), [liveSpec, today]);
  // A card on one person: once the directory says they are gone, it says so, never an
  // empty chart. Without Members (a card that reached a moderator in the default layout) it is not checked:
  // a directory they cannot read in full would call everyone gone.
  const member = resolved.ok && mayReadMembers ? peopleOfMemberFilter(resolved.ctx.filter.member ?? "")[0] : undefined;
  const directory = useQuery({ ...memberDirectoryQuery, enabled: !!member });
  if (!resolved.ok) return <RemovedMeasureCard title={resolved.title} />;
  if (member) {
    const lookups = wantsChildren ? [directory, children] : [directory];
    if (loadFailed(...lookups)) {
      return (
        <div className={cn(DASHBOARD_CARD_CLS, "p-3")}>
          <AdminLoadFailed title={`Couldn't load ${resolved.title}`} queries={lookups} />
        </div>
      );
    }
    if (lookups.some((q) => q.isPending)) return <BuiltCardLoading title={resolved.title} />;
    if (!directory.data.some((m) => memberFilterValue(m) === member)) return <RemovedMeasureCard title={resolved.title} />;
  }
  if (resolved.show === "list") return <BuiltListCard resolved={resolved} />;
  if (resolved.show !== "number" && resolved.show !== "number_change") return <BuiltChartCard resolved={resolved} />;
  return <BuiltNumberCard resolved={resolved} withChange={resolved.show === "number_change"} />;
}

function BuiltNumberCard({ resolved, withChange }: { resolved: Resolved; withChange: boolean }) {
  const { measure, ctx, title, periodLine, url, period } = resolved;
  const query = useQuery<unknown, Error, number>(countOptions(measureCountQuery(measure, ctx)));
  // Number with change: the same count over the Reports' comparison period.
  const comparison = withChange ? measureComparison(period, ctx.period) : null;
  const previous = useQuery<unknown, Error, number>({
    ...countOptions(comparison ? comparisonCountQuery(measure, ctx, comparison) : measureCountQuery(measure, ctx)),
    enabled: !!comparison,
  });

  const sources = comparison ? [query, previous] : [query];
  if (loadFailed(...sources)) {
    return (
      <div className={cn(DASHBOARD_CARD_CLS, "p-3")}>
        <AdminLoadFailed title={`Couldn't load ${title}`} queries={sources} />
      </div>
    );
  }
  if (sources.some((q) => q.isPending)) return <BuiltCardLoading title={title} />;
  return (
    <NumberCard
      label={title}
      value={query.data ?? 0}
      unit={measure.unit}
      sub={periodLine || measure.asOf || "Right now"}
      hint={`Open ${measure.pageTitle}`}
      to={url}
      valueClassName={measure.tone === "neutral" ? undefined : STATUS_TONE_TEXT[measure.tone]}
      footer={
        comparison ? (
          <div className="text-[11px] sm:text-xs [&_p]:text-[11px] sm:[&_p]:text-xs">
            <ReportDelta current={query.data} previous={previous.data} suffix={`vs ${comparison.label}`} />
          </div>
        ) : undefined
      }
    />
  );
}

/**
 * A built card drawn as a chart: the measure's records from its page's own query, drawn as a line
 * over time or as bars by group. Its title opens the page on every counted record; a point or a bar
 * opens it on just that point's dates or that group.
 */
function BuiltChartCard({ resolved }: { resolved: Resolved }) {
  const navigate = useNavigate();
  const { measure, ctx, title, periodLine, url, show, groupBy } = resolved;
  // A line chart draws every line (up to three of one unit); bars draw the card's measure.
  const drawn = show === "line" ? resolved.lines : [measure];
  // Each line keeps only the filters its own page has.
  const ctxOf = (m: Measure): MeasureContext =>
    m === measure ? ctx : { ...ctx, filter: Object.fromEntries(Object.entries(ctx.filter).filter(([key]) => m.filters.includes(key as never))) };
  // Beside other lines, the card's own line names its one person; the other lines count everyone.
  const lineLabel = (m: Measure) => (m === measure && ctx.filter.member && ctx.filter.memberName ? `${m.label} · ${ctx.filter.memberName}` : m.label);
  const queries = useQueries({
    queries: drawn.map((m) => {
      const source = m.kind === "records" ? m.source(ctxOf(m)) : null;
      return {
        queryKey: [...(source?.queryKey ?? ["built-card", "none"])],
        queryFn: source?.queryFn ?? (async () => null),
        staleTime: source?.staleTime,
        refetchInterval: source?.refetchInterval,
        refetchOnWindowFocus: source?.refetchOnWindowFocus,
        enabled: !!source,
      };
    }),
  });
  const loaded = queries.every((q) => q.data != null);
  const datas = queries.map((q) => q.data);
  // Cheap to work out each render; a card's line count can change while editing, so no memo keyed on it.
  const dated = drawn.filter(isDatedMeasure);
  const start = show === "line" && loaded ? dated.map((m, i) => seriesStart(m, datas[i], ctxOf(m))).sort()[0] : undefined;
  const lines =
    show === "line" && loaded && dated.length === drawn.length
      ? dated.map((m, i) => ({ measure: m, buckets: measureSeries(m, datas[i], ctxOf(m), start) }))
      : [];
  const bars = (show === "bars" || show === "donut") && loaded && groupBy ? measureGroups(measure, datas[0], ctx, groupBy) : [];
  const heat = show === "heatmap" && loaded ? measureHeatmap(measure, datas[0], ctx) : null;
  const stacks = show === "stacked" && loaded && groupBy && isDatedMeasure(measure) ? measureStacks(measure, datas[0], ctx, groupBy) : null;
  // A donut over more than five groups is drawn as bars: a sixth slice would be unreadable.
  const asDonut = show === "donut" && bars.length <= MAX_DONUT_GROUPS;
  /** The page opened on one group, with the card's own filter kept. */
  const openGroup = (filter: MeasureContext["filter"], period = ctx.period) =>
    navigate(measure.url({ ...ctx, period, filter: { ...ctx.filter, ...filter } }));

  const recordsMeasure = measure.kind === "records" ? measure : null;
  if (!recordsMeasure || (show === "line" && !drawn.every(isDatedMeasure))) return <RemovedMeasureCard title={title} />;
  if (loadFailed(...queries)) {
    return (
      <div className={cn(DASHBOARD_CARD_CLS, "p-3")}>
        <AdminLoadFailed title={`Couldn't load ${title}`} queries={queries} />
      </div>
    );
  }
  const totalOf = (m: Measure, i: number) => (m.kind === "records" ? measureValue(m, datas[i], ctxOf(m)) : 0);
  const points = lines[0]?.buckets ?? [];
  return (
    <div className={cn(DASHBOARD_CARD_CLS, "flex flex-col p-4")}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 className="text-sm font-black uppercase tracking-wide text-accent sm:text-base">{title}</h2>
        <Link
          to={url}
          className="flex shrink-0 items-center text-xs text-muted-foreground transition-colors hover:text-accent"
        >
          {measure.pageTitle} <ArrowRight className="ml-1 h-3.5 w-3.5" />
        </Link>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">
        {periodLine || measure.asOf || "Right now"}
        {groupBy ? ` · ${GROUP_LABELS[groupBy].toLowerCase()}` : ""}
      </p>
      {!loaded ? (
        <div className="h-[150px] animate-pulse rounded-lg bg-muted" aria-busy="true" />
      ) : (
        <>
          <p className="mb-3 flex flex-wrap gap-x-3 text-xs">
            {drawn.map((m, i) => (
              <span key={m.key}>
                {drawn.length > 1 && <span className="text-muted-foreground">{lineLabel(m)}: </span>}
                <strong>{formatMeasureValue(m.unit, totalOf(m, i))}</strong>{" "}
                <span className="text-muted-foreground">{m.kind === "records" && m.valueAt ? "on the last day" : "in total"}</span>
              </span>
            ))}
          </p>
          {heat ? (
            <MeasureHeatmap
              unit={measure.unit}
              days={heat.days}
              hours={heat.hours}
              cells={heat.cells}
              max={heat.max}
              // That weekday and start hour over the card's period.
              onPick={(cell) => openGroup(cell.filter)}
            />
          ) : show === "stacked" && stacks ? (
            <MeasureStackedBars
              unit={measure.unit}
              buckets={stacks.buckets}
              groups={stacks.groups}
              // That group on those dates; Other (several groups) on the dates alone.
              onPick={(bucket, group) => openGroup(group?.filter ?? {}, { from: bucket.from, to: bucket.to })}
            />
          ) : asDonut ? (
            <MeasureDonut
              unit={measure.unit}
              slices={bars.map((b) => ({ key: b.key, label: b.label, value: b.value ?? 0 }))}
              onPick={(slice) => {
                const group = bars.find((b) => b.key === slice.key);
                if (group) openGroup(group.filter);
              }}
            />
          ) : show === "line" ? (
            <MeasureLineChart
              unit={measure.unit}
              points={points.map((b) => ({ key: b.key, label: b.label, dates: formatReportPeriod({ from: b.from, to: b.to }) }))}
              series={lines.map((l) => ({ key: l.measure.key, label: drawn.length > 1 ? lineLabel(l.measure) : title, values: l.buckets.map((b) => b.value) }))}
              // The page of the line clicked, opened on that point's own dates.
              onPick={(index, seriesKey) => {
                const m = drawn.find((d) => d.key === seriesKey) ?? measure;
                navigate(m.url({ ...ctxOf(m), period: { from: points[index].from, to: points[index].to } }));
              }}
            />
          ) : (
            <>
              {show === "donut" && (
                <p className="mb-2 text-[11px] text-muted-foreground">More than {MAX_DONUT_GROUPS} groups in this period, so they are shown as bars.</p>
              )}
              <MeasureBars
                unit={measure.unit}
                bars={bars}
                // The page opened on that group, with the card's own filter kept.
                onPick={(bar) => {
                  const group = bars.find((b) => b.key === bar.key);
                  if (group) openGroup(group.filter);
                }}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}

/**
 * A built card shown as a **list**: the first five rows of the measure's page list, in
 * the page's order, from the page's own query, with the columns written for that measure. The title
 * opens the full list; fewer rows show what exists, none the page's own words, a failed load the
 * recovery box. A native table with a minimum width, scrolling inside the card on a phone.
 */
function BuiltListCard({ resolved }: { resolved: Resolved }) {
  const pathOf = useRecordPathResolver();
  const { measure, ctx, title, periodLine, url } = resolved;
  const list = measureList(measure.key);
  const source = list?.source(ctx);
  const query = useQuery({
    queryKey: [...(source?.queryKey ?? ["built-card", "none"])],
    queryFn: source?.queryFn ?? (async () => null),
    staleTime: source?.staleTime,
    refetchInterval: source?.refetchInterval,
    refetchOnWindowFocus: source?.refetchOnWindowFocus,
    enabled: !!source,
  });
  if (!list) return <RemovedMeasureCard title={title} />;
  if (loadFailed(query)) {
    return (
      <div className={cn(DASHBOARD_CARD_CLS, "p-3")}>
        <AdminLoadFailed title={`Couldn't load ${title}`} queries={[query]} />
      </div>
    );
  }
  const rows = query.data != null ? list.rows(query.data, ctx) : [];
  const shown = rows.slice(0, LIST_CARD_ROWS);
  return (
    <div className={cn(DASHBOARD_CARD_CLS, "flex flex-col overflow-hidden")}>
      <div className="flex items-center justify-between gap-2 border-b border-accent/20 px-4 py-3">
        <h2 className="text-sm font-black uppercase tracking-wide text-accent sm:text-base">
          <Link
            to={url}
            aria-label={`Open the full list: ${title}`}
            className="group rounded-sm text-left transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {title}
            <ArrowRight aria-hidden="true" className="ml-1.5 inline-block h-4 w-4 -translate-y-px align-middle text-muted-foreground transition-colors group-hover:text-inherit" />
          </Link>
        </h2>
        {query.data != null && rows.length > LIST_CARD_ROWS && (
          <span className="shrink-0 text-xs text-muted-foreground">
            {LIST_CARD_ROWS} of {rows.length}
          </span>
        )}
      </div>
      {periodLine && <p className="px-4 pt-2 text-xs text-muted-foreground">{periodLine}</p>}
      {query.isPending ? (
        <div className="m-4 h-[150px] animate-pulse rounded-lg bg-muted" aria-busy="true" />
      ) : shown.length === 0 ? (
        <p className="px-4 py-8 text-sm text-muted-foreground">{list.empty(ctx)}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className={cn("w-full text-sm", list.minWidthClass)}>
            <thead>
              <tr className="border-b border-accent/20">
                {list.columns.map((c) => (
                  <th key={c.label} className={cn("px-4 py-2 text-xs font-black", c.align === "right" ? "text-right" : "text-left")}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                // The row opens its record, as on the page it comes from; the first cell carries the link.
                const target = list.target?.(row) ?? null;
                return (
                  <tr key={list.rowKey(row)} data-help-private className={cn("border-b border-accent/10 last:border-b-0", pathOf(target) && RECORD_ROW_CLS)}>
                    {list.columns.map((c, i) => (
                      <td key={c.label} className={cn("px-4 py-2.5 text-xs", c.align === "right" ? "text-right tabular-nums" : "text-left")}>
                        {i === 0 ? <RecordRowLink to={target}>{c.cell(row)}</RecordRowLink> : c.cell(row)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** While a built card's number loads: the card's frame and its title, the number pulsing. */
export function BuiltCardLoading({ title }: { title: string }) {
  return (
    <div className={cn(DASHBOARD_CARD_CLS, "flex flex-col p-4 sm:p-5")} aria-busy="true">
      <p className="mb-3 sm:mb-4 text-[11px] sm:text-base font-display font-black tracking-[0.08em] sm:tracking-[0.12em] uppercase text-accent leading-tight">
        {title}
      </p>
      <div className="h-[28px] sm:h-[42px] w-2/3 rounded-lg bg-muted animate-pulse" />
    </div>
  );
}

/** The card's information is gone: said plainly, never blank and never a wrong number. */
export function RemovedMeasureCard({ title }: { title: string }) {
  return (
    <div className={cn(DASHBOARD_CARD_CLS, "flex flex-col gap-2 border border-status-warning/30 p-4 sm:p-5")}>
      <p className={cn(KICKER_CLS, "text-accent")}>{title}</p>
      <div className="flex items-start gap-2 text-sm text-foreground">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-status-warning" />
        <p>{REMOVED_MEASURE_LINE}</p>
      </div>
    </div>
  );
}
