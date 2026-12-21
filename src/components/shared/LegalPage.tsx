import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { KICKER_CLS, PUBLIC_TYPE } from "@/lib/typeStyles";

/**
 * Dark-editorial shell for the legal pages (Terms, Privacy, Cookie Policy): the centred hero of
 * the interior-page system, then a sticky table of contents beside the clauses from `lg` up (a
 * collapsible "Contents" list below it). The page keeps every CMS anchor in its own file - the
 * hero title and meta line arrive as nodes, each clause as a `LegalClause` child.
 */


export type LegalTocItem = { id: string; label: string };

function scrollToClause(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

/** Tracks which clause is at the top of the viewport. */
function useActiveClause(ids: string[]) {
  const [active, setActive] = useState<string | null>(ids[0] ?? null);
  const key = ids.join("|");

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined" || ids.length === 0) return;
    const visible = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.set(entry.target.id, entry.boundingClientRect.top);
          else visible.delete(entry.target.id);
        }
        const first = ids.find((id) => visible.has(id));
        if (first) setActive(first);
      },
      // Counts a clause as current once it passes under the fixed header.
      { rootMargin: "-120px 0px -60% 0px" },
    );
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return active;
}

function TocLinks({ items, active, onPick }: { items: LegalTocItem[]; active: string | null; onPick?: () => void }) {
  return (
    <ol className="space-y-1">
      {items.map((item) => (
        <li key={item.id}>
          <a
            href={`#${item.id}`}
            onClick={(e) => {
              e.preventDefault();
              scrollToClause(item.id);
              onPick?.();
            }}
            className={cn(
              "block rounded-lg border-l-2 py-1.5 pl-3 pr-2 text-[13px] leading-snug transition-colors",
              active === item.id
                ? "border-accent bg-accent/10 text-white"
                : "border-transparent text-foreground/60 hover:text-white",
            )}
          >
            {item.label}
          </a>
        </li>
      ))}
    </ol>
  );
}

export function LegalPage({
  title,
  meta,
  toc,
  children,
}: {
  /** h1 content: the two-tone heading spans, anchored by the page. */
  title: ReactNode;
  /** Line under the heading ("Last updated: …"). */
  meta?: ReactNode;
  toc: LegalTocItem[];
  /** The clauses, each a `LegalClause`. */
  children: ReactNode;
}) {
  const active = useActiveClause(toc.map((t) => t.id));
  const [mobileTocOpen, setMobileTocOpen] = useState(false);

  return (
    <>
      {/* Hero: editorial full-bleed, centred */}
      <section className="relative flex min-h-[30vh] flex-col overflow-hidden bg-background lg:min-h-[34vh]">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,hsl(var(--accent)/0.12),transparent_60%)]" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-background/80 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-background to-transparent" />

        <div className="container-custom relative z-10 flex flex-1 flex-col items-center justify-end pb-6 pt-28 text-center md:pt-32">
          <h1 className={`text-5xl md:text-6xl ${PUBLIC_TYPE.pageTitle} font-black tracking-wider text-white`}>{title}</h1>
          {meta && <p className="mt-5 text-base text-white/70 md:text-lg">{meta}</p>}
        </div>
      </section>

      {/* Body: contents rail + clauses */}
      <div className="container-custom pt-10 pb-20 md:pt-12 md:pb-28">
        <div className="mx-auto max-w-[1080px] lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-12">
          {toc.length > 1 && (
            <>
              <nav aria-label="Contents" className="hidden lg:block">
                <div className="sticky top-36 max-h-[calc(100vh-10rem)] overflow-y-auto pr-2">
                  <div className="mb-4 flex items-center gap-2.5">
                    <span className="h-0.5 w-6 bg-accent" />
                    <span className={`${KICKER_CLS} text-foreground/60`}>Contents</span>
                  </div>
                  <TocLinks items={toc} active={active} />
                </div>
              </nav>

              <div className="mb-8 rounded-xl border border-border bg-card lg:hidden">
                <button
                  type="button"
                  onClick={() => setMobileTocOpen((o) => !o)}
                  aria-expanded={mobileTocOpen}
                  className="flex w-full items-center justify-between px-5 py-4 text-left"
                >
                  <span className={`${KICKER_CLS} text-foreground/70`}>Contents</span>
                  <span className="text-xs text-foreground/60">{mobileTocOpen ? "Hide" : `${toc.length} sections`}</span>
                </button>
                {mobileTocOpen && (
                  <div className="border-t border-border px-3 py-3">
                    <TocLinks items={toc} active={active} onPick={() => setMobileTocOpen(false)} />
                  </div>
                )}
              </div>
            </>
          )}

          <div className="space-y-10">{children}</div>
        </div>
      </div>
    </>
  );
}

/** One clause, with a hairline divider above every clause but the first. */
export function LegalClause({ id, children }: { id: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-36 border-t border-border/60 pt-10 first:border-t-0 first:pt-0">
      <div className="space-y-4">{children}</div>
    </section>
  );
}
