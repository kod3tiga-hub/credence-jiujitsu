import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import ThemedDatePicker from "@/components/ui/themed-date-picker";
import { MemberSearchPicker } from "@/components/admin/MemberSearchPicker";
import { canAccessAdminPath } from "@/lib/adminAccess";
import { memberDirectoryQuery } from "@/components/admin/dashboard/memberDirectory";
import { memberFilterValue, memberWithChildrenValue, peopleOfMemberFilter } from "@/lib/memberFilter";
import { guardianChildrenQuery } from "@/components/admin/dashboard/memberChildren";
import { cn } from "@/lib/utils";
import { FORM_LABEL_CLS } from "@/lib/formStyles";
import { todayJakartaYmd } from "@/lib/format";
import { BUILT_CARD_LIMIT_LINE, type BuiltCardSpec } from "@/lib/dashboardLayout";
import { measureCountQuery, measureFor, measuresFor, type Measure, type MeasureContext, type MeasureGroupKey } from "@/components/admin/measures/measures";
import ShowPicture from "@/components/admin/dashboard/charts/ShowPicture";
import BuiltCard from "@/components/admin/dashboard/BuiltCard";
import { measureGroups } from "@/components/admin/measures/measureSeries";
import { measurePeriodRange } from "@/components/admin/measures/measurePeriods";
import {
  MAX_LINES,
  MEMBER_CHILDREN_KEY,
  filtersFor,
  groupingsOf,
  fitsLine,
  measureFilterOf,
  periodChoiceLabel,
  readyMadeFor,
  readyMadeLine,
  showOptionsFor,
  suggestedOption,
  withFilterChoice,
  type ShowOption,
} from "@/components/admin/dashboard/builtCards";

/** The four steps' choices so far. */
interface Choice {
  measure: string;
  period: string | null;
  from: string;
  to: string;
  show: ShowOption | null;
  /** More lines on a line chart: other measures of the same unit and period. */
  extras: string[];
  filter: Record<string, string>;
}

const EMPTY: Choice = { measure: "", period: null, from: "", to: "", show: null, extras: [], filter: {} };

const sameShow = (a: ShowOption | null, b: ShowOption | null) => !!a && !!b && a.show === b.show && a.groupBy === b.groupBy;

/** The show kept when it still fits the period, else the first one offered (a number). */
function fittingShow(measure: Measure, period: string | null, wanted: ShowOption | null): ShowOption | null {
  const options = showOptionsFor(measure, period);
  return options.find((o) => sameShow(o, wanted)) ?? options[0] ?? null;
}

/** A measure picked: its first period, its first show, no filter - each step narrowed to what fits. */
function pickMeasure(measure: Measure, keep?: Choice): Choice {
  const period = keep?.period && measure.periods.includes(keep.period as never) ? keep.period : (measure.periods[0] ?? null);
  return {
    measure: measure.key,
    period,
    from: keep?.from ?? "",
    to: keep?.to ?? "",
    // A measure just picked opens on its suggested show; a saved card keeps its own.
    show: keep ? fittingShow(measure, period, keep.show) : suggestedOption(measure, showOptionsFor(measure, period)),
    extras: keep?.extras ?? [],
    filter: keep ? { ...keep.filter } : {},
  };
}

/** The extra lines that still fit after the period or show changed (same period, a line chart). */
function fittingExtras(measure: Measure, choice: Pick<Choice, "period" | "show" | "extras">): string[] {
  if (choice.show?.show !== "line") return [];
  return choice.extras.filter((key) => {
    const extra = measureFor(key);
    return !!extra && fitsLine(measure, extra, choice.period);
  });
}

/** The saved card's choices back into the menu (Change this card). */
function choiceOf(spec: BuiltCardSpec | null): Choice {
  if (!spec) return EMPTY;
  const measure = measureFor(spec.measures[0] ?? "");
  if (!measure) return EMPTY;
  const show = showOptionsFor(measure, spec.period).find((o) => o.show === spec.show && o.groupBy === (spec.groupBy ?? null)) ?? null;
  return pickMeasure(measure, { measure: measure.key, period: spec.period, from: spec.from ?? "", to: spec.to ?? "", show, extras: spec.measures.slice(1), filter: spec.filter });
}

const OPTION_CLS =
  "rounded-xl border px-3 py-2 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";
const optionCls = (selected: boolean) =>
  cn(OPTION_CLS, selected ? "border-accent bg-accent/10 text-accent" : "border-border bg-card text-foreground hover:border-accent/50");

/** One step of the menu; `data-help` is written at the call site, so each step keeps its own help anchor. */
function Step({ n, title, children, ...rest }: { n: number; title: string; children: ReactNode; "data-help": string }) {
  return (
    <section {...rest} className="space-y-2">
      <p className={FORM_LABEL_CLS}>
        {n}. {title}
      </p>
      {children}
    </section>
  );
}

/** A list of choices, one of them picked. */
function Choices<T>({
  label,
  items,
  selected,
  onPick,
  render,
  grid,
  nameOf,
}: {
  label: string;
  items: T[];
  selected: (item: T) => boolean;
  onPick: (item: T) => void;
  render: (item: T) => ReactNode;
  grid?: boolean;
  /** The choice's accessible name, when its look holds more than its words (a picture, a mark). */
  nameOf?: (item: T) => string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={grid ? "grid grid-cols-1 gap-2 sm:grid-cols-2" : "flex flex-wrap gap-2"}>
      {items.map((item, i) => (
        <button
          key={i}
          type="button"
          role="radio"
          aria-checked={selected(item)}
          aria-label={nameOf?.(item)}
          onClick={() => onPick(item)}
          className={optionCls(selected(item))}
        >
          {render(item)}
        </button>
      ))}
    </div>
  );
}

/**
 * **Add card**: a built card made from four
 * lists - **Data → Period → Show as → Filter** - nothing typed (a Custom period uses
 * `ThemedDatePicker`). Data lists only the measures whose page this person may open; every later
 * step offers only what fits the measure chosen, so no choice leads to a refusal. Show as lists one
 * choice per grouping for bars ("Bars by class"). A filter whose choices come from the records
 * (classes, coaches, packages) loads them from the measure's own query for the chosen period.
 * Opened with a saved card it changes that card instead. At twelve built cards it says so.
 * Adding opens on the **ready-made cards**, each saved in one click.
 */
export default function AddCardDialog({
  open,
  onOpenChange,
  viewer,
  editing,
  atLimit,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  viewer: { isModerator: boolean; permissions?: string[] | null };
  /** The card being changed (`asToday`: one of today's six, still drawn as today's); null when adding one. */
  editing: (BuiltCardSpec & { asToday?: true }) | null;
  /** This person already has the most built cards. */
  atLimit: boolean;
  onSave: (spec: BuiltCardSpec) => void;
}) {
  const offered = useMemo(() => measuresFor(viewer), [viewer]);
  const readyMade = useMemo(() => readyMadeFor(viewer), [viewer]);
  const [choice, setChoice] = useState<Choice>(EMPTY);

  useEffect(() => {
    if (open) setChoice(choiceOf(editing));
  }, [open, editing]);

  const measure = offered.find((m) => m.key === choice.measure) ?? null;
  const today = todayJakartaYmd();
  const range = measure && measure.periods.length > 0 ? measurePeriodRange(measure, choice.period, today, choice) : null;
  const periodReady = !!measure && (measure.periods.length === 0 || !!range);
  const ctx: MeasureContext | null = measure && periodReady ? { period: range, filter: {}, today, now: null } : null;

  // The measure's records for this period: they draw the Show as pictures, list a filter's choices
  // (classes, coaches, packages) and count a donut's groups.
  const needsData = !!measure && measure.kind === "records";
  const source = measure?.kind === "records" && ctx ? measure.source(ctx) : null;
  const sourceQuery = useQuery({
    queryKey: [...(source?.queryKey ?? ["add-card", "none"])],
    queryFn: source?.queryFn ?? (async () => null),
    staleTime: source?.staleTime,
    enabled: open && needsData && !!source,
  });
  // One person: only for a viewer who may open Members, whose directory the search reads.
  const mayPickMember = canAccessAdminPath("/admin/members", viewer);
  const filters = (measure ? filtersFor(measure, sourceQuery.data ?? undefined, ctx ?? undefined) : []).filter((f) => !f.person || mayPickMember);
  const wantsMember = filters.some((f) => f.person);
  const directory = useQuery({ ...memberDirectoryQuery, enabled: open && wantsMember });
  // Members and child members; staff and coaches are never in the directory.
  const people = useMemo(
    () =>
      (directory.data ?? []).map((m) => ({
        id: memberFilterValue(m),
        name: m.name,
        badge: m.child ? <span className="text-[10px] text-muted-foreground">Child{m.guardian ? ` of ${m.guardian}` : ""}</span> : undefined,
      })),
    [directory.data],
  );
  // The person chosen, and the children they look after: the menu asks whether to include them.
  const children = useQuery({ ...guardianChildrenQuery, enabled: open && wantsMember });
  const chosenId = peopleOfMemberFilter(choice.filter.member ?? "")[0];
  const chosen = (directory.data ?? []).find((m) => !!chosenId && memberFilterValue(m) === chosenId) ?? null;
  const theirChildren =
    chosen && !chosen.child ? (directory.data ?? []).filter((m) => m.child && (children.data?.[chosen.id] ?? []).includes(m.id)) : [];
  const childrenUnanswered = !!chosen && !chosen.child && (children.isPending || (theirChildren.length > 0 && !choice.filter[MEMBER_CHILDREN_KEY]));
  const pickChildren = (include: boolean) =>
    setChoice((c) => {
      if (!chosen) return c;
      const filter = {
        ...c.filter,
        member: include ? memberWithChildrenValue(chosen.id, theirChildren.map((m) => m.id)) : chosen.id,
        "member.label": include ? `${chosen.name} & children` : chosen.name,
        [MEMBER_CHILDREN_KEY]: include ? "yes" : "no",
      };
      return { ...c, filter };
    });
  // How many groups each grouping has for the chosen period and filter: a donut takes at most five.
  const groupCounts: Partial<Record<MeasureGroupKey, number>> | undefined =
    measure && ctx && sourceQuery.data != null
      ? Object.fromEntries(
          groupingsOf(measure).map((g) => [g, measureGroups(measure, sourceQuery.data, { ...ctx, filter: measureFilterOf(measure, choice.filter) }, g).length]),
        )
      : undefined;
  const showOptions = measure ? showOptionsFor(measure, choice.period, groupCounts) : [];
  // Lines that may join a line chart: measures this person may open, of the same unit and period.
  const companions = measure && choice.show?.show === "line" ? offered.filter((m) => fitsLine(measure, m, choice.period)) : [];
  // A show no longer offered (a donut whose period now has more than five groups) cannot be saved.
  const ready = !!measure && !!choice.show && periodReady && showOptions.some((o) => sameShow(o, choice.show)) && !childrenUnanswered;
  const refused = atLimit && !editing;

  // A count with no records (payments waiting) draws its number picture from its own count.
  const countQuery = measure?.kind === "count" && ctx ? measureCountQuery(measure, ctx) : null;
  const count = useQuery<unknown, Error, number | null>({
    ...(countQuery ?? { queryFn: async () => null }),
    queryKey: [...(countQuery?.queryKey ?? ["add-card", "no-count"])],
    enabled: open && !!countQuery,
  });
  const suggested = measure ? suggestedOption(measure, showOptions) : null;

  /** The card the current choices make - what Save adds and the preview shows. */
  const specOf = (): BuiltCardSpec | null => {
    if (!measure || !choice.show || !ready) return null;
    // Only the filters the page has, at a value its list offers (a choice from the records keeps its name).
    const kept = measureFilterOf(measure, choice.filter);
    const filter = Object.fromEntries(Object.entries(choice.filter).filter(([key]) => key.replace(/\.(label|children)$/, "") in kept));
    const spec: BuiltCardSpec = {
      measures: [measure.key, ...fittingExtras(measure, choice).filter((key) => companions.some((m) => m.key === key))],
      period: measure.periods.length > 0 ? choice.period : null,
      show: choice.show.show,
      groupBy: choice.show.groupBy,
      filter,
    };
    if (choice.period === "custom") {
      spec.from = choice.from;
      spec.to = choice.to;
    }
    return spec;
  };
  const spec = specOf();
  const save = () => {
    if (spec) onSave(spec);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-help="dashboard-add-card-menu"
        className="flex max-h-[90vh] w-full max-w-2xl flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:rounded-3xl"
      >
        <DialogHeader className="shrink-0 px-6 pb-4 pt-6">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">{editing ? "CHANGE" : "ADD"}</span> <span className="text-foreground">CARD</span>
          </DialogTitle>
          <DialogDescription>
            {editing?.asToday
              ? // One of today's six: the menu opens on its nearest choices; saving replaces today's look.
                "This is one of the standard cards. Saving shows it from the choices below instead; its Back to the standard card button in Edit dashboard brings the standard card back."
              : editing
                ? "Choose other data, period, look or filter for this card."
                : "Add a ready-made card in one click, or choose what the card counts, over which days, how it looks and, where the page has one, a filter."}
          </DialogDescription>
        </DialogHeader>

        {refused ? (
          <p role="status" className="px-6 pb-6 text-sm text-foreground">
            {BUILT_CARD_LIMIT_LINE}
          </p>
        ) : (
          <div className="flex-1 space-y-5 overflow-y-auto px-6 pb-5">
            {/* Ready-made cards: one click adds it as an ordinary built card, changed later with its pencil. */}
            {!editing && readyMade.length > 0 && (
              <section data-help="dashboard-add-card-ready" className="space-y-2">
                <p className={FORM_LABEL_CLS}>Ready-made</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {readyMade.map((card) => (
                    <button key={card.id} type="button" onClick={() => onSave(card.spec)} className={optionCls(false)}>
                      <span className="block">+ {card.name}</span>
                      <span className="block text-[11px] font-normal text-muted-foreground">{readyMadeLine(card)}</span>
                    </button>
                  ))}
                </div>
                <p className="pt-1 text-xs text-muted-foreground">Or build your own:</p>
              </section>
            )}

            <Step n={1} title="Data" data-help="dashboard-add-card-data">
              {offered.length === 0 ? (
                <p className="text-sm text-muted-foreground">None of the pages you may open has data for a card.</p>
              ) : (
                <Choices
                  label="Data"
                  grid
                  items={offered}
                  selected={(m) => choice.measure === m.key}
                  onPick={(m) => setChoice(pickMeasure(m))}
                  render={(m) => (
                    <>
                      <span className="block">{m.label}</span>
                      <span className="block text-[11px] font-normal text-muted-foreground">{m.pageTitle}</span>
                    </>
                  )}
                />
              )}
            </Step>

            {measure && (
              <Step n={2} title="Period" data-help="dashboard-add-card-period">
                {measure.periods.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {measure.asOf === "Today" ? "This counts today, so it has no period to choose." : "This counts what is waiting right now, so it has no period to choose."}
                  </p>
                ) : (
                  <>
                    <Choices
                      label="Period"
                      items={[...measure.periods]}
                      selected={(p) => choice.period === p}
                      // A show the new period does not allow (a change over All Time) falls back to a number.
                      onPick={(p) =>
                        setChoice((c) => {
                          const show = fittingShow(measure, p, c.show);
                          return { ...c, period: p, show, extras: fittingExtras(measure, { period: p, show, extras: c.extras }) };
                        })
                      }
                      render={periodChoiceLabel}
                    />
                    {choice.period === "custom" && (
                      <div className="flex flex-wrap items-center gap-2">
                        <ThemedDatePicker
                          ariaLabel="From"
                          className="w-[160px] text-xs"
                          value={choice.from}
                          onChange={(from: string) => setChoice((c) => ({ ...c, from }))}
                        />
                        <span className="text-xs text-muted-foreground">to</span>
                        <ThemedDatePicker
                          ariaLabel="To"
                          className="w-[160px] text-xs"
                          value={choice.to}
                          onChange={(to: string) => setChoice((c) => ({ ...c, to }))}
                        />
                        {!periodReady && choice.from && choice.to && (
                          <p className="w-full text-xs text-status-warning">The first date must be on or before the last.</p>
                        )}
                      </div>
                    )}
                  </>
                )}
              </Step>
            )}

            {measure && (
              <Step n={3} title="Show as" data-help="dashboard-add-card-show">
                <Choices
                  label="Show as"
                  grid
                  nameOf={(o) => (sameShow(o, suggested) ? `${o.label} (suggested)` : o.label)}
                  items={showOptions}
                  selected={(o) => sameShow(o, choice.show)}
                  onPick={(o) => setChoice((c) => ({ ...c, show: o, extras: fittingExtras(measure, { ...c, show: o }) }))}
                  render={(o) => (
                    <span className="flex items-center gap-3">
                      <ShowPicture
                        option={o}
                        measure={measure}
                        data={sourceQuery.data ?? undefined}
                        ctx={ctx ? { ...ctx, filter: measureFilterOf(measure, choice.filter) } : null}
                        count={count.data}
                      />
                      <span className="min-w-0">
                        <span className="block">{o.label}</span>
                        {sameShow(o, suggested) && (
                          <span className="mt-0.5 inline-block rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-semibold text-accent">Suggested</span>
                        )}
                      </span>
                    </span>
                  )}
                />
                {companions.length > 0 && (
                  <div className="space-y-1.5 pt-1" data-help="dashboard-add-card-lines">
                    <p className="text-xs text-muted-foreground">
                      Also draw (up to {MAX_LINES - 1} more lines in {measure.unit === "idr" ? "rupiah" : "the same kind of count"}, over the same days)
                    </p>
                    <div role="group" aria-label="More lines" className="flex flex-wrap gap-2">
                      {companions.map((m) => {
                        const on = choice.extras.includes(m.key);
                        const full = !on && choice.extras.length >= MAX_LINES - 1;
                        return (
                          <button
                            key={m.key}
                            type="button"
                            aria-pressed={on}
                            disabled={full}
                            title={full ? `A chart holds at most ${MAX_LINES} lines.` : undefined}
                            onClick={() =>
                              setChoice((c) => ({ ...c, extras: on ? c.extras.filter((k) => k !== m.key) : [...c.extras, m.key] }))
                            }
                            className={cn(optionCls(on), "disabled:opacity-40")}
                          >
                            {on ? "✓ " : "+ "}
                            {m.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </Step>
            )}

            {measure && (
              <Step n={4} title="Filter" data-help="dashboard-add-card-filter">
                {filters.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{measure.pageTitle} has no filter for this.</p>
                ) : (
                  filters.map((f) => {
                    const current = choice.filter[f.key] ?? f.options[0]?.value;
                    return (
                      <div key={f.key} className="space-y-1.5">
                        <p className="text-xs text-muted-foreground">{f.label}</p>
                        {f.person ? (
                          <MemberSearchPicker
                            data-help="dashboard-add-card-member"
                            people={people}
                            loading={directory.isPending}
                            selected={people.find((p) => p.id === chosenId) ?? null}
                            onSelect={(person) =>
                              setChoice((c) => {
                                const filter = { ...c.filter };
                                delete filter.member;
                                delete filter["member.label"];
                                delete filter[MEMBER_CHILDREN_KEY];
                                if (person) {
                                  filter.member = person.id;
                                  filter["member.label"] = person.name;
                                }
                                return { ...c, filter };
                              })
                            }
                            noMatchText="Nobody by that name. Staff and coaches are not members, so they are not listed."
                            emptyText={directory.isError ? "Couldn't load the members. Close and open Add card again." : "No members yet."}
                            placeholder="Everyone — or type a member's name"
                          />
                        ) : null}
                        {/* An adult who looks after children: asked, never assumed. */}
                        {f.person && chosen && !chosen.child && children.isError ? (
                          <p className="text-xs text-status-warning">Couldn't check whether {chosen.name} looks after any children. Close and open Add card again.</p>
                        ) : f.person && theirChildren.length > 0 ? (
                          <div className="space-y-1.5 pt-1" data-help="dashboard-add-card-member-children">
                            <p className="text-xs text-muted-foreground">
                              {chosen!.name} looks after {theirChildren.map((m) => m.name).join(", ")}. Count them too?
                            </p>
                            <Choices
                              label="Their children"
                              items={["no", "yes"]}
                              selected={(v) => choice.filter[MEMBER_CHILDREN_KEY] === v}
                              onPick={(v) => pickChildren(v === "yes")}
                              render={(v) => (v === "yes" ? `${chosen!.name} and their children` : `Only ${chosen!.name}`)}
                            />
                          </div>
                        ) : f.person ? null : f.fromData && !periodReady ? (
                          <p className="text-xs text-muted-foreground">Choose the period first.</p>
                        ) : f.fromData && sourceQuery.isPending ? (
                          <p className="text-xs text-muted-foreground" aria-busy="true">
                            Loading the choices…
                          </p>
                        ) : f.fromData && sourceQuery.isError ? (
                          <p className="text-xs text-status-warning">Couldn't load the choices. Close and open Add card again.</p>
                        ) : (
                          <Choices
                            label={f.label}
                            items={f.options}
                            selected={(o) => current === o.value}
                            onPick={(o) => setChoice((c) => ({ ...c, filter: withFilterChoice(c.filter, f, o.value) }))}
                            render={(o) => o.label}
                          />
                        )}
                      </div>
                    );
                  })
                )}
              </Step>
            )}

            {measure && (
              <section data-help="dashboard-add-card-preview" className="space-y-2">
                <p className={FORM_LABEL_CLS}>Preview</p>
                {spec ? (
                  // The real card with real numbers, refreshed by every choice; it cannot be clicked away from here.
                  <div className="pointer-events-none select-none" {...({ inert: "" } as Record<string, string>)}>
                    <BuiltCard spec={spec} mayReadMembers={mayPickMember} />
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">Finish the choices above to see the card.</p>
                )}
              </section>
            )}
          </div>
        )}

        <DialogFooter className="flex shrink-0 flex-row items-center justify-end gap-2 border-t border-border/60 px-6 py-4">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="rounded-xl bg-card border border-border px-3 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors"
          >
            {refused ? "Close" : "Cancel"}
          </button>
          {!refused && (
            <button
              type="button"
              data-help="dashboard-add-card-save"
              disabled={!ready}
              onClick={save}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors disabled:opacity-50 disabled:pointer-events-none"
            >
              {editing ? "Save card" : "Add card"}
            </button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
