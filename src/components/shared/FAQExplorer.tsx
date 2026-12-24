import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import DOMPurify from "dompurify";

export type FAQItem = {
  id: string;
  question: string;
  answer: string;
  category?: string | null;
  display_order?: number | null;
  order?: number | null;
};

// Exported so every renderer of this list (desktop FAQExplorer, FAQMobile) sorts by
// the same field the FAQs Manager drag-reorder actually writes (`display_order`),
// falling back to the legacy `order` column for rows that predate it.
export const orderOf = (f: FAQItem) =>
  typeof f.display_order === "number"
    ? f.display_order
    : typeof f.order === "number"
      ? f.order
      : 0;

const titleCase = (value: string) =>
  value.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

const stripHtml = (html: string) => html.replace(/<[^>]*>/g, " ");

/**
 * Shared FAQ explorer: live search + category-filter pills + dark rounded accordion cards + a
 * "No match" empty state. Card text uses the `faq-white-text` / `faq-soft-white` escape classes
 * so it stays white on the dark card inside the light homepage section (see src/index.css).
 */
export default function FAQExplorer({
  faqs,
  className,
}: {
  faqs?: FAQItem[];
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  const [category, setCategory] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const touched = useRef(false);

  const sorted = useMemo(
    () => [...(faqs || [])].sort((a, b) => orderOf(a) - orderOf(b)),
    [faqs],
  );

  // Distinct categories present, in first-seen (display) order. Empty ones
  // simply never appear since the list is derived from the published rows.
  const categories = useMemo(() => {
    const seen: string[] = [];
    for (const f of sorted) {
      const c = (f.category || "").trim();
      if (c && !seen.includes(c)) seen.push(c);
    }
    return seen;
  }, [sorted]);

  const q = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    return sorted.filter((f) => {
      if (category !== "all" && (f.category || "") !== category) return false;
      if (!q) return true;
      return (f.question + " " + stripHtml(f.answer || "")).toLowerCase().includes(q);
    });
  }, [sorted, category, q]);

  const countFor = (id: string) =>
    id === "all"
      ? sorted.length
      : sorted.filter((f) => (f.category || "") === id).length;

  // Open the first item by default once data is available (until the user interacts). On
  // filter/search changes openId is kept, so if it falls out of the results nothing is open.
  useEffect(() => {
    if (!touched.current && sorted.length && openId === null) {
      setOpenId(sorted[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sorted]);

  const toggle = (id: string) => {
    touched.current = true;
    setOpenId((cur) => (cur === id ? null : id));
  };

  const resetAll = () => {
    setCategory("all");
    setQuery("");
  };

  const pills = [{ id: "all", label: "All" }, ...categories.map((c) => ({ id: c, label: titleCase(c) }))];

  return (
    <div className={cn("mx-auto w-full max-w-[820px]", className)}>
      {/* Search */}
      <div className="mx-auto mb-5 flex h-[50px] max-w-[440px] items-center gap-3 rounded-full border border-border bg-white px-[18px]">
        <Search className="h-[17px] w-[17px] shrink-0 text-muted-foreground" aria-hidden="true" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search questions…"
          aria-label="Search FAQs"
          className="h-full min-w-0 flex-1 border-0 bg-transparent text-[15px] text-foreground outline-none placeholder:text-[rgba(11,11,11,0.4)]"
        />
        {q && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Clear search"
            className="shrink-0 p-1 text-muted-foreground transition-colors hover:text-foreground"
          >
            <X className="h-[15px] w-[15px]" />
          </button>
        )}
      </div>

      {/* Category pills */}
      {categories.length > 0 && (
        <div className="mb-8 flex flex-wrap justify-center gap-2.5">
          {pills.map((p) => {
            const active = category === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setCategory(p.id)}
                aria-pressed={active}
                className={cn(
                  "inline-flex items-center gap-2 rounded-full border px-[18px] py-3 md:py-[9px] text-[13px] font-semibold tracking-[0.02em] transition-colors",
                  active
                    ? "border-accent bg-accent text-accent-foreground"
                    : "border-border bg-white text-muted-foreground hover:border-accent hover:text-accent",
                )}
              >
                {p.label}
                <span
                  className={cn(
                    "rounded-full px-[7px] py-[2px] text-[10px] font-bold",
                    active
                      ? "bg-accent-foreground/15 text-accent-foreground"
                      : "bg-[rgba(11,11,11,0.06)] text-muted-foreground",
                  )}
                >
                  {countFor(p.id)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Accordion */}
      <div className="flex flex-col gap-3.5">
        {filtered.map((f, i) => {
          const open = openId === f.id;
          const num = String(i + 1).padStart(2, "0");
          return (
            <div
              key={f.id}
              className={cn(
                "relative overflow-hidden rounded-[18px] border bg-card transition-[transform,border-color,box-shadow] duration-300 will-change-transform",
                "motion-reduce:transition-none",
                open
                  ? "border-accent/55 shadow-[0_20px_44px_rgba(143,176,154,0.2)]"
                  : "border-border hover:-translate-y-[3px] hover:border-accent/40 hover:shadow-[0_16px_36px_rgba(11,11,11,0.16)] motion-reduce:hover:translate-y-0",
              )}
            >
              {/* Top accent bar - draws in on open */}
              <span
                aria-hidden="true"
                className={cn(
                  "pointer-events-none absolute left-0 top-0 z-[2] h-[3px] bg-gradient-to-r from-accent to-transparent transition-[width] duration-500 ease-out motion-reduce:transition-none",
                  open ? "w-full" : "w-0",
                )}
              />

              {/* Giant ghost number - fades/slides in behind the open card */}
              <span
                aria-hidden="true"
                style={{ fontSize: "130px" }}
                className={cn(
                  "pointer-events-none absolute -top-[26px] right-3 z-0 select-none font-display font-black leading-none tracking-[-0.04em] text-accent/10 transition-all duration-500 ease-out motion-reduce:transition-none",
                  open ? "translate-x-0 opacity-100" : "translate-x-[26px] opacity-0",
                )}
              >
                {num}
              </span>

              <button
                type="button"
                onClick={() => toggle(f.id)}
                aria-expanded={open}
                className="relative z-[1] flex w-full items-center gap-4 px-5 py-4 text-left sm:px-6 sm:py-5"
              >
                <span
                  // Every number in the colour of the open one: the dimmed /55 failed contrast.
                  className="min-w-[32px] font-display text-[15px] font-black tracking-[0.02em] text-accent"
                >
                  {num}
                </span>
                <span className="faq-white-text flex-1 pr-1.5 text-[15px] font-semibold leading-snug sm:text-[17px]">
                  {f.question}
                </span>
                <span
                  className={cn(
                    "flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full border transition-all duration-300",
                    open
                      ? "border-accent bg-accent text-accent-foreground"
                      : "border-accent/40 text-accent",
                  )}
                >
                  <Plus
                    className={cn(
                      "h-[15px] w-[15px] transition-transform duration-300 motion-reduce:transition-none",
                      open && "rotate-45",
                    )}
                  />
                </span>
              </button>

              <AnimatePresence initial={false}>
                {open && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: reduceMotion ? 0 : 0.34, ease: [0.4, 0, 0.2, 1] }}
                    className="relative z-[1] overflow-hidden"
                  >
                    <motion.div
                      initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: reduceMotion ? 0 : 0.35, delay: 0.06 }}
                      // The 56px indent aligns the answer under the question text on desktop; on a phone card
                      // it would leave ~240px of measure, so it only applies from sm up.
                      className="faq-soft-white border-l-2 border-accent/50 text-[14.5px] leading-[1.8] [&_a]:text-accent [&_a]:underline ml-5 pl-4 pr-5 pb-5 sm:ml-14 sm:pr-6 sm:pb-6"
                      dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(f.answer || "") }}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}

        {filtered.length === 0 && (
          <div className="px-5 py-12 text-center sm:py-14">
            <p className="mb-1.5 font-display text-2xl font-black uppercase text-muted-foreground sm:text-3xl">
              No match found
            </p>
            <p className="mb-4 text-sm text-muted-foreground">
              Try another keyword — or just ask us straight.
            </p>
            <button
              type="button"
              onClick={resetAll}
              className="inline-flex items-center rounded-full border border-border px-[22px] py-[11px] text-xs font-bold uppercase tracking-[0.08em] text-muted-foreground transition-colors hover:border-accent hover:text-accent"
            >
              Reset Filters
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
