import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { ChevronDown, HelpCircle, Play, PlayCircle, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from "@/lib/formStyles";
import { Input } from "@/components/ui/input";
import { TutorialVideo } from "@/components/admin/TutorialVideo";
import { HELP_PARAM, HELP_REQUEST_KEY, PAGE_TOUR_ID, type HelpTopic, type PageHelp } from "./adminHelpTypes";
import { findTopic, helpForPath } from "./adminHelpRegistry";
import { AdminGuide } from "./AdminGuide";
import { HelpAnswer } from "./HelpAnswer";
import { findHelpShot } from "./helpShots";
import { useAdminHelp } from "./AdminHelpContext";

/**
 * The admin help panel: a column at the right of every admin page that has help written for
 * it (see `adminHelpRegistry.ts`). It lists the page's guides - searchable, each one opening in
 * place with its steps - and **Start page tour** at the bottom. Everything is scripted; there is
 * no AI model. **Show me** hands over to `AdminGuide`, which boxes the real buttons.
 *
 * From `lg` up the panel sits beside the page (the sidebar collapses to make room, see
 * `AdminLayout`); below that it slides over the page and steps aside while a walkthrough runs.
 */
export default function AdminHelpPanel() {
  const { pathname } = useLocation();
  const page = helpForPath(pathname);
  const help = useAdminHelp();
  const setAvailable = help?.setAvailable;
  const setOpen = help?.setOpen;

  useEffect(() => {
    setAvailable?.(Boolean(page));
    if (!page) setOpen?.(false);
  }, [page, setAvailable, setOpen]);
  useEffect(() => () => setAvailable?.(false), [setAvailable]);

  return page ? <HelpPanel key={page.path} page={page} /> : null;
}

/** Lower-case text of a topic, for the search field. */
const topicText = (topic: HelpTopic) => [topic.question, ...topic.answer, ...(topic.steps ?? [])].join(" ").replace(/\*/g, "").toLowerCase();

function HelpPanel({ page }: { page: PageHelp }) {
  // Outside AdminLayout the panel keeps its own open state.
  const help = useAdminHelp();
  const [ownOpen, setOwnOpen] = useState(false);
  const open = help ? help.open : ownOpen;
  const setOpen = help ? help.setOpen : setOwnOpen;
  const showFloatingButton = !help || help.headerButtons === 0;

  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [guideTopic, setGuideTopic] = useState<HelpTopic | null>(null);
  const [videoOpen, setVideoOpen] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  const tour = findTopic(page, PAGE_TOUR_ID);
  const { main, more } = useMemo(() => {
    const menu = page.menu.filter((id) => id !== PAGE_TOUR_ID).map((id) => findTopic(page, id)).filter(Boolean) as HelpTopic[];
    const rest = page.topics.filter((t) => t.id !== PAGE_TOUR_ID && !page.menu.includes(t.id));
    return { main: menu, more: rest };
  }, [page]);
  // The shortest guide title, so the example fits the field.
  const placeholder = useMemo(() => {
    const shortest = [...main, ...more].sort((a, b) => a.question.length - b.question.length)[0];
    return shortest ? `Example: ${shortest.question.toLowerCase()}` : "Search this page's guides";
  }, [main, more]);
  const results = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return null;
    return [...main, ...more].filter((t) => {
      const text = topicText(t);
      return words.every((w) => text.includes(w));
    });
  }, [query, main, more]);

  // "Try it on the page" in the User Manual opens `<page>?help=<topic>` (and leaves the same
  // request in sessionStorage): start that walkthrough once the page has had a moment to render.
  // Clear the request only when the walkthrough starts: clearing it first changes the URL,
  // re-runs this effect and cancels the pending start.
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get(HELP_PARAM);
  useEffect(() => {
    let id = requested;
    if (!id) {
      try {
        const saved = JSON.parse(sessionStorage.getItem(HELP_REQUEST_KEY) ?? "null") as { path: string; topic: string; at: number } | null;
        if (saved && saved.path === page.path && Date.now() - saved.at < 30_000) id = saved.topic;
      } catch {
        // storage unavailable: the URL parameter alone still works
      }
    }
    if (!id) return;
    const topic = findTopic(page, id);
    const t = window.setTimeout(() => {
      try {
        sessionStorage.removeItem(HELP_REQUEST_KEY);
      } catch {
        // ignore
      }
      if (requested) {
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            next.delete(HELP_PARAM);
            return next;
          },
          { replace: true },
        );
      }
      if (!topic?.guide) return;
      if (topic.id !== PAGE_TOUR_ID) setExpanded(topic.id);
      setGuideTopic(topic);
    }, 700);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per request
  }, [requested]);

  // Escape closes the panel (a running walkthrough handles Escape itself).
  useEffect(() => {
    if (!open || guideTopic) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("[role='dialog'][data-state='open']")) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, guideTopic, setOpen]);

  const startGuide = (topic: HelpTopic) => {
    setNotice(null);
    setGuideTopic(topic);
  };

  const finishGuide = useCallback(
    (completed: boolean) => {
      setGuideTopic(null);
      setOpen(true);
      setNotice(completed ? "Done! That's all there is to it." : "Walkthrough stopped. You can start it again any time.");
    },
    [setOpen],
  );

  /** Opens a related guide in the list and brings it into view. */
  const openTopic = (id: string) => {
    setQuery("");
    setExpanded(id);
    window.setTimeout(() => {
      listRef.current?.querySelector(`[data-topic="${id}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }, 0);
  };

  const guide = guideTopic?.guide ? (
    <AdminGuide steps={guideTopic.guide} shotFor={(n) => findHelpShot(page.slug, guideTopic.id, n + 1)} onFinish={finishGuide} />
  ) : null;

  if (!open) {
    return (
      <>
        {guide}
        {showFloatingButton && !guide && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="fixed bottom-4 right-4 z-40 flex h-11 items-center gap-2 rounded-full bg-accent pl-3 pr-4 text-sm font-semibold text-background shadow-lg shadow-black/30 hover:bg-accent/90 transition-colors sm:bottom-6 sm:right-6"
            aria-label={`Help for the ${page.title} page`}
          >
            <HelpCircle className="h-5 w-5" />
            Help
          </button>
        )}
      </>
    );
  }

  const renderTopic = (topic: HelpTopic) => {
    const isOpen = expanded === topic.id;
    const related = (topic.followUps ?? []).filter((id) => id !== PAGE_TOUR_ID).map((id) => findTopic(page, id)).filter(Boolean) as HelpTopic[];
    return (
      <div key={topic.id} data-topic={topic.id} className="border-b border-border/60">
        <button
          type="button"
          onClick={() => setExpanded(isOpen ? null : topic.id)}
          aria-expanded={isOpen}
          className="flex w-full items-center gap-3 py-3 text-left text-sm font-semibold text-foreground hover:text-accent transition-colors"
        >
          <span className="min-w-0 flex-1">{topic.question}</span>
          <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200", isOpen && "rotate-180")} />
        </button>
        {isOpen && (
          <div className="space-y-2.5 pb-4 text-[13px] leading-relaxed text-muted-foreground animate-in fade-in-0 slide-in-from-top-1">
            <HelpAnswer lines={topic.answer} steps={topic.steps} />
            {topic.guide && (
              <button
                type="button"
                onClick={() => startGuide(topic)}
                className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Show me
              </button>
            )}
            {related.length > 0 && (
              <div className="pt-1">
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground/70">Related</p>
                <ul className="space-y-1">
                  {related.map((r) => (
                    <li key={r.id}>
                      <button type="button" onClick={() => openTopic(r.id)} className="text-left text-[13px] text-accent hover:underline">
                        {r.question}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const groupLabel = cn(FORM_LABEL_CLS, "mb-1 block border-b border-border/60 pb-2");

  return (
    <>
      {guide}
      <aside
        role="complementary"
        aria-label={`Help · ${page.title}`}
        className={cn(
          // Phone: full screen. Tablet: a sheet over the page. From lg: a column beside the page.
          "fixed inset-0 z-50 flex flex-col bg-card animate-in fade-in-0 slide-in-from-right-4",
          "sm:left-auto sm:w-[380px] sm:border-l sm:border-border sm:shadow-2xl sm:shadow-black/40",
          "lg:sticky lg:inset-auto lg:top-0 lg:z-auto lg:h-screen lg:w-[360px] lg:shrink-0 lg:shadow-none",
          // A walkthrough boxes things on the page, which the sheet would cover below lg.
          guide && "max-lg:hidden",
        )}
      >
        {/* Header */}
        <div className="flex shrink-0 items-start gap-3 px-5 pb-4 pt-5">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-accent">Help</p>
            <h2 className="text-lg font-black tracking-wide text-foreground">{page.title}</h2>
            <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{page.summary}</p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close help"
            className="rounded-xl border border-border bg-card p-2 text-foreground hover:border-accent/50 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search */}
        <div className="shrink-0 space-y-1.5 px-5 pb-4">
          <label htmlFor="admin-help-search" className={FORM_LABEL_CLS}>
            Search guides
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="admin-help-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={placeholder}
              className={cn(FORM_INPUT_CLS, "pl-9")}
            />
          </div>
        </div>

        {/* Guides */}
        <div ref={listRef} className="flex-1 overflow-y-auto px-5 pb-4">
          {notice && (
            <div className="mb-3 flex items-start gap-2 rounded-xl border border-accent/40 bg-accent/10 px-3 py-2 text-xs text-foreground">
              <span className="flex-1">{notice}</span>
              <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss" className="text-muted-foreground hover:text-foreground">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {results ? (
            <>
              <p className={groupLabel}>
                {results.length === 0 ? "No guides found" : `${results.length} guide${results.length === 1 ? "" : "s"} found`}
              </p>
              {results.length === 0 ? (
                <p className="py-3 text-[13px] text-muted-foreground">Try a different word, or start the page tour below.</p>
              ) : (
                results.map(renderTopic)
              )}
            </>
          ) : (
            <>
              {page.video && (
                <div className="mb-5 rounded-xl border border-border bg-muted/30">
                  <button
                    type="button"
                    onClick={() => setVideoOpen((v) => !v)}
                    aria-expanded={videoOpen}
                    className="flex w-full items-center gap-3 p-3 text-left"
                  >
                    <PlayCircle className="h-8 w-8 shrink-0 text-accent" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-foreground">Watch the video</span>
                      <span className="block text-xs text-muted-foreground">
                        {page.video.title} · {Math.round(page.video.seconds / 60)} min · {page.video.chapters.length} parts
                      </span>
                    </span>
                    <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200", videoOpen && "rotate-180")} />
                  </button>
                  {videoOpen && (
                    <div className="px-3 pb-3">
                      <TutorialVideo name={page.video.name} label={page.video.description} chapters={page.video.chapters} />
                    </div>
                  )}
                </div>
              )}
              <p className={groupLabel}>Guides for this page</p>
              {main.map(renderTopic)}
              {more.length > 0 && (
                <>
                  <p className={cn(groupLabel, "mt-6")}>More questions</p>
                  {more.map(renderTopic)}
                </>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 space-y-3 border-t border-border/60 px-5 py-4">
          {tour?.guide && (
            <button
              type="button"
              onClick={() => startGuide(tour)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-accent/60 bg-card px-4 py-2.5 text-sm font-semibold text-accent hover:bg-accent/10 transition-colors"
            >
              <Play className="h-4 w-4" />
              Start page tour
            </button>
          )}
          <p className="text-xs text-muted-foreground">
            Still stuck? Read the{" "}
            <Link to="/admin/help" className="font-semibold text-accent underline-offset-2 hover:underline">
              User Manual
            </Link>
            .
          </p>
        </div>
      </aside>
    </>
  );
}
