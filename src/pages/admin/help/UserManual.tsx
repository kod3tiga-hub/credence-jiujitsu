import { useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { ChevronDown, ExternalLink, ImageIcon, Play, Search } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { TutorialVideo } from "@/components/admin/TutorialVideo";
import { Input } from "@/components/ui/input";
import { useAuthContext } from "@/contexts/AuthContext";
import { useShowHelpTools } from "@/hooks/useShowHelpTools";
import { canAccessAdminPath } from "@/lib/adminAccess";
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from "@/lib/formStyles";
import { cn } from "@/lib/utils";
import { ADMIN_HELP_PAGES, HELP_SECTIONS } from "@/components/admin/help/adminHelpRegistry";
import type { HelpTopic, PageHelp } from "@/components/admin/help/adminHelpTypes";
import { helpWalkthroughUrl } from "@/components/admin/help/helpRequest";
import { HelpAnswer } from "@/components/admin/help/HelpAnswer";
import { HelpText } from "@/components/admin/help/HelpText";
import { findHelpShot } from "@/components/admin/help/helpShots";

/**
 * The User Manual: every admin page's help - the same scripted questions, answers and
 * walkthroughs as the Help panel - gathered on one page, with the walkthrough photos and a
 * "Try it on the page" button that opens the real page and starts the walkthrough there.
 * A moderator sees only the pages they may open.
 */

const concretePath = (page: PageHelp) => (page.path.includes(":") ? null : page.path);

const searchText = (page: PageHelp) =>
  [page.title, page.summary, ...page.topics.flatMap((t) => [t.question, ...t.answer, ...(t.steps ?? [])])].join(" ").toLowerCase();

/**
 * While Site Settings → Show help tools is off the User Manual does not exist: a direct visit goes
 * to the Dashboard (src/lib/helpTools.ts). Nothing renders until the switch has loaded.
 */
export default function UserManual() {
  const shown = useShowHelpTools();
  if (shown === undefined) return null;
  if (!shown) return <Navigate to="/admin" replace />;
  return <UserManualPage />;
}

function UserManualPage() {
  const { isModerator, managedAdminPermissions } = useAuthContext();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState("");

  const pages = useMemo(
    () =>
      ADMIN_HELP_PAGES.filter((page) =>
        // A detail page (/admin/members/:id) is open to whoever may open its list.
        canAccessAdminPath(page.path.replace(/:[^/]+/g, "x"), { isModerator, permissions: managedAdminPermissions }),
      ),
    [isModerator, managedAdminPermissions],
  );

  const q = query.trim().toLowerCase();
  const shown = q ? pages.filter((page) => searchText(page).includes(q)) : pages;
  const selected = pages.find((p) => p.slug === params.get("page")) ?? shown[0] ?? null;

  const select = (slug: string) => {
    const next = new URLSearchParams(params);
    next.set("page", slug);
    next.delete("topic");
    setParams(next, { replace: true });
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="USER MANUAL"
        subtitle="How every admin page works. Read the steps, or try them on the real page."
      />

      {pages.length === 0 ? (
        <p className="rounded-xl bg-muted/30 px-6 py-16 text-center text-sm text-muted-foreground">
          There is no manual yet for the pages you can open.
        </p>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[300px_1fr]">
          <div className="space-y-3 lg:sticky lg:top-6">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search the manual… e.g. check in"
                className={cn(FORM_INPUT_CLS, "pl-9")}
              />
            </div>
            <nav className="space-y-4 rounded-xl bg-muted/30 p-3" aria-label="Manual pages">
              {HELP_SECTIONS.map((section) => {
                const inSection = shown.filter((p) => p.section === section);
                if (!inSection.length) return null;
                return (
                  <div key={section} className="space-y-1">
                    <p className="px-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground/70">{section}</p>
                    {inSection.map((page) => (
                      <button
                        key={page.slug}
                        type="button"
                        onClick={() => select(page.slug)}
                        className={cn(
                          "w-full rounded-lg border px-3 py-2 text-left transition-colors",
                          selected?.slug === page.slug ? "border-accent bg-accent/10" : "border-transparent hover:bg-muted/40",
                        )}
                      >
                        <span className="block text-sm font-semibold text-foreground">{page.title}</span>
                        <span className="block text-xs text-muted-foreground line-clamp-2">{page.summary}</span>
                      </button>
                    ))}
                  </div>
                );
              })}
              {shown.length === 0 && <p className="px-2 py-6 text-center text-sm text-muted-foreground">Nothing matches “{query}”.</p>}
            </nav>
          </div>

          {selected && <ManualPage key={selected.slug} page={selected} query={q} openTopic={params.get("topic")} />}
        </div>
      )}
    </div>
  );
}

function ManualPage({ page, query, openTopic }: { page: PageHelp; query: string; openTopic: string | null }) {
  const path = concretePath(page);
  const topics = query
    ? page.topics.filter((t) => [t.question, ...t.answer, ...(t.steps ?? [])].join(" ").toLowerCase().includes(query))
    : page.topics;

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl bg-muted/30 p-5">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">{page.section}</p>
          <h2 className="mt-1 text-2xl font-black tracking-wide">{page.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{page.summary}</p>
          {!path && page.howToOpen && (
            <p className="mt-2 text-xs text-muted-foreground/80">
              <HelpText text={page.howToOpen} />
            </p>
          )}
        </div>
        {path && (
          <Link
            to={path}
            className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-accent/50"
          >
            <ExternalLink className="h-4 w-4" /> Open page
          </Link>
        )}
      </div>

      {page.video && !query && (
        <section className="space-y-2">
          <p className={FORM_LABEL_CLS}>Video · {page.video.title} · {Math.round(page.video.seconds / 60)} min</p>
          <TutorialVideo name={page.video.name} label={page.video.description} chapters={page.video.chapters} layout="side" />
        </section>
      )}

      {topics.map((topic, n) => (
        <TopicCard key={topic.id} page={page} topic={topic} defaultOpen={openTopic ? topic.id === openTopic : n === 0 || !!query} />
      ))}
      {topics.length === 0 && <p className="text-sm text-muted-foreground">No question on this page matches your search.</p>}
    </div>
  );
}

function TopicCard({ page, topic, defaultOpen }: { page: PageHelp; topic: HelpTopic; defaultOpen: boolean }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(defaultOpen);
  const path = concretePath(page);

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition-colors hover:bg-muted/20"
      >
        <span className="text-sm font-bold text-foreground">{topic.question}</span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="space-y-5 border-t border-border/60 px-5 py-4">
          <div className="max-w-3xl space-y-2 text-sm leading-relaxed text-muted-foreground">
            <HelpAnswer lines={topic.answer} steps={topic.steps} />
          </div>

          {topic.guide && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className={FORM_LABEL_CLS}>Step by step</p>
                {path && (
                  <button
                    type="button"
                    onClick={() => navigate(helpWalkthroughUrl(path, topic.id))}
                    className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90"
                  >
                    <Play className="h-4 w-4 fill-current" /> Try it on the page
                  </button>
                )}
              </div>
              <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {topic.guide.map((step, i) => {
                  const shot = findHelpShot(page.slug, topic.id, i + 1);
                  return (
                    <li key={i} className="flex flex-col overflow-hidden rounded-xl border border-border/60 bg-muted/20">
                      {shot ? (
                        <img
                          src={shot.src}
                          width={shot.width}
                          height={shot.height}
                          loading="lazy"
                          alt={`Step ${i + 1}: ${step.title}`}
                          className="aspect-[16/10] w-full bg-background object-contain"
                        />
                      ) : (
                        <div className="flex aspect-[16/10] w-full items-center justify-center bg-background/60 text-muted-foreground/40">
                          <ImageIcon className="h-6 w-6" />
                        </div>
                      )}
                      <div className="space-y-1 p-3">
                        <p className="text-sm font-semibold text-foreground">
                          <span className="mr-1.5 text-red-400">{i + 1}.</span>
                          {step.title}
                        </p>
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          <HelpText text={step.body} />
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
