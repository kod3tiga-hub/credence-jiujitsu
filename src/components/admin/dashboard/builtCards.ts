import { canAccessAdminPath } from "@/lib/adminAccess";
import type { BuiltCardSpec } from "@/lib/dashboardLayout";
import {
  FILTER_LABELS,
  GROUP_LABELS,
  measureFor,
  type Measure,
  type MeasureContext,
  type MeasureFilter,
  type MeasureFilterKey,
  type MeasureGroupKey,
} from "@/components/admin/measures/measures";
import { MEASURE_PERIOD_LABELS, isMeasurePeriod, measurePeriodLine, measurePeriodRange } from "@/components/admin/measures/measurePeriods";
import { isDatedMeasure } from "@/components/admin/measures/measureSeries";
import { measureList } from "@/components/admin/measures/measureLists";
import { memberWithChildrenValue, peopleOfMemberFilter } from "@/lib/memberFilter";
import type { GuardianChildren } from "@/components/admin/dashboard/memberChildren";

/**
 * **Built cards**: what a saved card's choices
 * mean today. Pure - the card component (`BuiltCard.tsx`) and the Add card menu read it.
 */

/** The ways a built card can show a measure. */
export const BUILT_SHOWS = ["number", "number_change", "line", "bars", "stacked", "donut", "heatmap", "list"] as const;
export type BuiltShow = (typeof BUILT_SHOWS)[number];

export const BUILT_SHOW_LABELS: Record<BuiltShow, string> = {
  number: "Number",
  number_change: "Number with change",
  line: "Line over time",
  bars: "Bars by group",
  stacked: "Stacked bars",
  donut: "Donut",
  heatmap: "Busy times (day × start hour)",
  list: "List (first 5 rows)",
};

/** A donut holds at most this many groups; with more, bars are the show. */
export const MAX_DONUT_GROUPS = 5;

export const isBuiltShow = (value: string): value is BuiltShow => (BUILT_SHOWS as readonly string[]).includes(value);

/**
 * The shows a measure allows over a period. Drawn over time and
 * compared only when its records carry a date and it has a period; a change needs a period to compare
 * with - All Time has none - and a past one, so not for what is still to come.
 */
export function showsFor(measure: Measure, period: string | null = null): BuiltShow[] {
  const shows: BuiltShow[] = ["number"];
  if (isDatedMeasure(measure) && measure.periods.length > 0) {
    if (!measure.ahead && period !== "all") shows.push("number_change");
    shows.push("line");
  }
  if (groupingsOf(measure).length > 0) shows.push("bars");
  // Parts of a whole: only a count or a sum adds up across groups - never a rate or an average.
  if (isAdditive(measure) && groupingsOf(measure).length > 0) {
    if (isDatedMeasure(measure) && measure.periods.length > 0) shows.push("stacked");
    shows.push("donut");
    // Busy times: a measure split both by weekday and by start hour (Bookings).
    if (measure.kind === "records" && measure.groups?.day && measure.groups?.hour) shows.push("heatmap");
  }
  // The first rows of the page's own list.
  if (measureList(measure.key)) shows.push("list");
  return shows;
}

/** The measure's groups add up to its number: a count or a sum, counted from its records (not a rate, an average or a value at a date). */
export const isAdditive = (measure: Measure): boolean =>
  measure.kind === "records" && !measure.ratio && !measure.valueAt && !measure.valueIn;

/** The groupings a measure can be split by (coach, status, package…). */
export const groupingsOf = (measure: Measure): MeasureGroupKey[] =>
  measure.kind === "records" ? (Object.keys(measure.groups ?? {}) as MeasureGroupKey[]) : [];

/** One choice of the Show as step: a show, and for bars the grouping ("Bars by class"). */
export interface ShowOption {
  show: BuiltShow;
  groupBy: MeasureGroupKey | null;
  label: string;
}

/**
 * The Show as step's choices. A donut is offered for a grouping only when the chosen period and filter
 * give it at most five groups (`groupCounts`, from the data; none until it loads) - with more, bars.
 */
export function showOptionsFor(
  measure: Measure,
  period: string | null = null,
  groupCounts?: Partial<Record<MeasureGroupKey, number>>,
): ShowOption[] {
  const by = (groupBy: MeasureGroupKey) => GROUP_LABELS[groupBy].toLowerCase();
  return showsFor(measure, period).flatMap((show): ShowOption[] => {
    if (show === "bars") return groupingsOf(measure).map((groupBy) => ({ show, groupBy, label: `Bars ${by(groupBy)}` }));
    if (show === "stacked") return groupingsOf(measure).map((groupBy) => ({ show, groupBy, label: `Stacked bars ${by(groupBy)}` }));
    if (show === "donut") {
      return groupingsOf(measure)
        .filter((groupBy) => (groupCounts?.[groupBy] ?? Infinity) <= MAX_DONUT_GROUPS)
        .map((groupBy) => ({ show, groupBy, label: `Donut ${by(groupBy)}` }));
    }
    return [{ show, groupBy: null, label: BUILT_SHOW_LABELS[show] }];
  });
}

/** The measure's written suggestion among the choices offered; the first choice when it is not offered for this period. */
export function suggestedOption(measure: Measure, options: ShowOption[]): ShowOption | null {
  const { show, groupBy } = measure.suggested;
  return options.find((o) => o.show === show && (o.groupBy ?? undefined) === groupBy) ?? options[0] ?? null;
}

/** The sentence: a card whose information no longer exists, never blank and never a wrong number. */
export const REMOVED_MEASURE_LINE = "This card's information is no longer available — remove it or choose other data.";

/** One filter's choices, as the measure's page names them. */
export interface FilterChoice {
  key: MeasureFilterKey;
  label: string;
  /** The first is what the page shows with no filter ("All Sources", "Not cancelled"); choosing it saves nothing. */
  options: { value: string; label: string }[];
  /** The choices come from the records (classes, coaches, packages): the menu loads them first. */
  fromData: boolean;
  /** One person, picked with the member search rather than from a list. */
  person?: boolean;
}

/** The no-filter choice of a list taken from the records. */
const ALL_LABELS: Partial<Record<MeasureFilterKey, string>> = { class: "All classes", coach: "All coaches", package: "All packages" };

/** A filter taken from the records also saves its choice's name, for the card's title (`class.label`). */
const labelKey = (key: string) => `${key}.label`;

/**
 * The filters a measure's page has. A fixed list is the page's own; one taken from the records
 * lists the groups found in `data` (the measure's source), "All …" first.
 */
export function filtersFor(measure: Measure, data?: unknown, ctx?: MeasureContext): FilterChoice[] {
  return measure.filters.map((key) => {
    if (key === "member") return { key, label: FILTER_LABELS[key], options: [{ value: "", label: "Everyone" }], fromData: false, person: true };
    const fixed = measure.filterOptions?.[key];
    if (fixed) return { key, label: FILTER_LABELS[key], options: fixed.map((o) => ({ ...o })), fromData: false };
    // Every group that opens the page with this filter names one of its choices.
    const options = new Map<string, string>();
    if (measure.kind === "records" && data != null && ctx) {
      const groups = Object.values(measure.groups ?? {}).filter((g): g is NonNullable<typeof g> => !!g);
      for (const row of measure.records(data, { ...ctx, filter: {} })) {
        for (const group of groups) {
          const item = group.of(row);
          const value = item.filter[key];
          if (value && !options.has(value)) options.set(value, item.label);
        }
      }
    }
    const sorted = [...options].sort((x, y) => x[1].localeCompare(y[1])).map(([value, label]) => ({ value, label }));
    return { key, label: FILTER_LABELS[key], options: [{ value: "", label: ALL_LABELS[key] ?? "All" }, ...sorted], fromData: true };
  });
}

/**
 * The saved filter, kept to what the measure's page has: a fixed list's value only when the list offers
 * it (its first, the page's default, is no filter); a value taken from the records as saved.
 */
export function measureFilterOf(measure: Measure, saved: Record<string, string>): MeasureFilter {
  const filter: MeasureFilter = {};
  for (const key of measure.filters) {
    const value = saved[key];
    if (!value) continue;
    const fixed = measure.filterOptions?.[key];
    if (fixed && (!fixed.some((o) => o.value === value) || fixed[0].value === value)) continue;
    filter[key] = value;
    // The person's name travels with them, for the opened page's chip.
    if (key === "member" && saved[labelKey(key)]) filter.memberName = saved[labelKey(key)];
  }
  return filter;
}

/** The saved filter for a choice in the menu: its value, and for a choice from the records its name. */
export function withFilterChoice(saved: Record<string, string>, choice: FilterChoice, value: string): Record<string, string> {
  const next = { ...saved };
  delete next[choice.key];
  delete next[labelKey(choice.key)];
  if (value && value !== choice.options[0]?.value) {
    next[choice.key] = value;
    if (choice.fromData) next[labelKey(choice.key)] = choice.options.find((o) => o.value === value)?.label ?? value;
  }
  return next;
}

/** The card's title: the measure, and any filter chosen (`Revenue · Merch`, `Bookings · Adults Gi`). */
export function builtCardTitle(measure: Measure, saved: Record<string, string>): string {
  const filter = measureFilterOf(measure, saved);
  const parts = [measure.label];
  for (const key of measure.filters) {
    const value = filter[key];
    if (!value) continue;
    const fixed = measure.filterOptions?.[key]?.find((o) => o.value === value);
    parts.push(fixed?.label ?? saved[labelKey(key)] ?? value);
  }
  return parts.join(" · ");
}

/**
 * The saved answer to "include their children?" on a Member filter:
 * `yes` or `no`; absent when the person chosen looks after no child.
 */
export const MEMBER_CHILDREN_KEY = "member.children";

/** A card that includes the person's children counts the children linked to them today, not those of the day it was saved. */
export function withCurrentChildren(spec: BuiltCardSpec, children: GuardianChildren): BuiltCardSpec {
  if (spec.filter[MEMBER_CHILDREN_KEY] !== "yes" || !spec.filter.member) return spec;
  const adult = peopleOfMemberFilter(spec.filter.member)[0];
  return { ...spec, filter: { ...spec.filter, member: memberWithChildrenValue(adult, children[adult] ?? []) } };
}

/** What a built card shows today, or why it cannot. */
export type ResolvedBuiltCard =
  | { ok: false; title: string }
  | {
      ok: true;
      measure: Measure;
      /** Every line of a line chart, the card's measure first (up to three of one unit); just the measure otherwise. */
      lines: Measure[];
      show: BuiltShow;
      /** The grouping of a chart by group; null for the other shows. */
      groupBy: MeasureGroupKey | null;
      /** The saved period choice (`last_7_days`…), null for a measure with none. */
      period: string | null;
      ctx: MeasureContext;
      title: string;
      /** `Last 7 Days · 14 Oct - 20 Oct 2026`; empty for a measure with no period. */
      periodLine: string;
      /** The measure's page on exactly the counted records. */
      url: string;
    };

/**
 * Reads a saved card's choices against today's measures. A measure, period or show that no longer
 * exists - or a Custom period without dates - is not guessed at: the card says its information is
 * no longer available.
 */
export function resolveBuiltCard(spec: BuiltCardSpec, today: string, now: number | null = null): ResolvedBuiltCard {
  const measure = measureFor(spec.measures[0] ?? "");
  if (!measure) return { ok: false, title: "Card" };
  if (!isBuiltShow(spec.show) || !showsFor(measure, spec.period).includes(spec.show)) return { ok: false, title: measure.label };
  const grouped = spec.show === "bars" || spec.show === "stacked" || spec.show === "donut";
  const groupBy = grouped ? (groupingsOf(measure).find((g) => g === spec.groupBy) ?? null) : null;
  if (grouped && !groupBy) return { ok: false, title: measure.label };
  const filter = measureFilterOf(measure, spec.filter);
  const title = builtCardTitle(measure, spec.filter);
  let period: { from: string; to: string } | null = null;
  if (measure.periods.length > 0) {
    if (!isMeasurePeriod(spec.period) || !measure.periods.includes(spec.period)) return { ok: false, title };
    period = measurePeriodRange(measure, spec.period, today, { from: spec.from, to: spec.to });
    if (!period) return { ok: false, title };
  }
  // More lines: only on a line chart, each a measure of the same unit drawn over the same period.
  const lines = [measure];
  for (const key of spec.measures.slice(1)) {
    const extra = measureFor(key);
    if (!extra || spec.show !== "line" || !fitsLine(measure, extra, spec.period)) return { ok: false, title };
    lines.push(extra);
  }
  if (lines.length > MAX_LINES) return { ok: false, title };
  const ctx: MeasureContext = { period, filter, today, now };
  return { ok: true, measure, lines, show: spec.show, groupBy, period: period ? spec.period : null, ctx, title: lines.length > 1 ? linesTitle(lines, spec.filter) : title, periodLine: measurePeriodLine(spec.period, period), url: measure.url(ctx) };
}

/** The most lines one chart holds. */
export const MAX_LINES = 3;

/** `extra` may share `primary`'s line chart over `period`: another measure, of the same unit, drawn over time, with that period. */
export function fitsLine(primary: Measure, extra: Measure, period: string | null): boolean {
  return (
    extra.key !== primary.key &&
    extra.unit === primary.unit &&
    isDatedMeasure(extra) &&
    !!period &&
    extra.periods.includes(period as never)
  );
}

/** The card's title with every line named (`New members & Total members`). */
export function linesTitle(lines: Measure[], saved: Record<string, string>): string {
  const [first, ...rest] = lines;
  return [builtCardTitle(first, saved), ...rest.map((m) => m.label)].join(" & ");
}

/**
 * The person may see the card: every measure on it comes from a page they may open. A
 * card whose measure no longer exists is shown, so it can say so and be removed.
 */
export function builtCardOffered(spec: BuiltCardSpec, viewer: { isModerator: boolean; permissions?: string[] | null }): boolean {
  return spec.measures.every((key) => {
    const measure = measureFor(key);
    return !measure || canAccessAdminPath(measure.pagePath, viewer);
  });
}

/** The label of a period choice in the Add card menu. */
export const periodChoiceLabel = (period: string) => (isMeasurePeriod(period) ? MEASURE_PERIOD_LABELS[period] : period);

/** A **ready-made card**: a built card's choices, written in advance. */
export interface ReadyMadeCard {
  id: string;
  /** What the menu calls it. */
  name: string;
  spec: BuiltCardSpec;
}

/**
 * The ready-made cards Add card opens on, in this order. Each is added in one click as an ordinary
 * built card, so it counts toward the twelve and is changed with its pencil.
 */
export const READY_MADE_CARDS: readonly ReadyMadeCard[] = [
  { id: "bookings-by-class", name: "Bookings per class", spec: { measures: ["bookings"], period: "last_7_days", show: "bars", groupBy: "class", filter: {} } },
  { id: "busy-times", name: "Busy times", spec: { measures: ["bookings"], period: "month", show: "heatmap", groupBy: null, filter: {} } },
  { id: "packages-ending", name: "Packages ending", spec: { measures: ["packages_ending"], period: "next_7_days", show: "list", groupBy: null, filter: {} } },
  { id: "attendance-by-class", name: "Attendance rate per class", spec: { measures: ["attendance_rate"], period: "month", show: "bars", groupBy: "class", filter: {} } },
  { id: "revenue-month", name: "Revenue this month", spec: { measures: ["revenue"], period: "month", show: "number_change", groupBy: null, filter: {} } },
  { id: "new-members-year", name: "New members this year", spec: { measures: ["new_members"], period: "year", show: "line", groupBy: null, filter: {} } },
  { id: "unpaid-invoices", name: "Unpaid invoices", spec: { measures: ["unpaid_invoices"], period: null, show: "list", groupBy: null, filter: {} } },
  { id: "new-members-by-referral", name: "How new members found us", spec: { measures: ["new_members"], period: "year", show: "bars", groupBy: "referral", filter: {} } },
];

/** The ready-made cards this person may add: every measure on it exists and comes from a page they may open. */
export const readyMadeFor = (viewer: { isModerator: boolean; permissions?: string[] | null }): ReadyMadeCard[] =>
  READY_MADE_CARDS.filter((card) => card.spec.measures.every((key) => !!measureFor(key)) && builtCardOffered(card.spec, viewer));

/** The line under a ready-made card's name: its period and its show (`This Month · Bars by class`). */
export function readyMadeLine(card: ReadyMadeCard): string {
  const measure = measureFor(card.spec.measures[0] ?? "");
  if (!measure) return "";
  const show = showOptionsFor(measure, card.spec.period).find((o) => o.show === card.spec.show && o.groupBy === (card.spec.groupBy ?? null));
  return [card.spec.period ? periodChoiceLabel(card.spec.period) : "", show?.label ?? ""].filter(Boolean).join(" · ");
}
