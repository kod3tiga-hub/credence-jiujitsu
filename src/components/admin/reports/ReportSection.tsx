import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

/**
 * Every report tab is built from the same sections, in the same order:
 * Summary (findings + totals) → Highlights → Trends → Breakdown → Lists.
 * Not every tab has all of them; none has them in another order.
 */
export type ReportSectionId = "summary" | "highlights" | "trends" | "breakdown" | "more" | "lists";

const REPORT_SECTION_LABEL: Record<ReportSectionId, string> = {
  summary: "Summary",
  highlights: "Highlights",
  trends: "Trends",
  breakdown: "Breakdown",
  more: "More detail",
  lists: "Lists",
};

/** Fired by ReportSectionNav before it scrolls, so a collapsed section opens first. */
const OPEN_EVENT = "report-section-open";

const reportSectionDomId = (tab: string, id: ReportSectionId) => `report-${tab}-${id}`;

interface ReportSectionProps {
  /** The report tab this section belongs to (each tab stays mounted, so ids must differ). */
  tab: string;
  id: ReportSectionId;
  /** What the section counts or covers, beside its title. */
  hint?: string;
  /** Start closed behind a single "show" row - for panels that are rarely needed. */
  collapsed?: { summary: string; help?: string };
  children: ReactNode;
}

export function ReportSection({ tab, id, hint, collapsed, children }: ReportSectionProps) {
  const domId = reportSectionDomId(tab, id);
  const [open, setOpen] = useState(!collapsed);

  useEffect(() => {
    if (!collapsed) return;
    const onOpen = (e: Event) => { if ((e as CustomEvent<string>).detail === domId) setOpen(true); };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, [collapsed, domId]);

  return (
    // scroll-mt clears the sticky tab + period rows when a chip jumps here.
    <section id={domId} className="scroll-mt-32 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-1">
        <h2 className="text-[11px] font-semibold uppercase tracking-[2.2px] text-muted-foreground/70">
          {REPORT_SECTION_LABEL[id]}
        </h2>
        {open && collapsed ? (
          <button type="button" onClick={() => setOpen(false)} className="text-[11px] text-muted-foreground hover:text-foreground">
            Hide
          </button>
        ) : hint ? (
          <span className="text-[11px] text-muted-foreground/60">{hint}</span>
        ) : null}
      </div>
      {open ? (
        <div className="space-y-4">{children}</div>
      ) : (
        // Only shown while closed, so a help walkthrough that clicks it can never close it.
        <button
          type="button"
          data-help={collapsed?.help}
          onClick={() => setOpen(true)}
          className="flex w-full items-center justify-between gap-3 rounded-xl bg-card px-5 py-3.5 text-left text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <span>{collapsed?.summary}</span>
          <ChevronDown className="h-4 w-4 shrink-0" />
        </button>
      )}
    </section>
  );
}

/** Chips at the top of a long tab that jump to its sections. */
export function ReportSectionNav({ tab, sections }: { tab: string; sections: ReportSectionId[] }) {
  const jump = (id: ReportSectionId) => {
    const domId = reportSectionDomId(tab, id);
    window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: domId }));
    // After the open has rendered.
    requestAnimationFrame(() => document.getElementById(domId)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  return (
    <nav aria-label="Sections" className="flex flex-wrap gap-1.5">
      {sections.map((id) => (
        <button
          key={id}
          type="button"
          onClick={() => jump(id)}
          className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground hover:border-accent/50 hover:text-foreground transition-colors"
        >
          {REPORT_SECTION_LABEL[id]}
        </button>
      ))}
    </nav>
  );
}
