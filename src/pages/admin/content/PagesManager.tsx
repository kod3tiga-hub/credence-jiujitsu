import { useState, useEffect, useRef, useContext, createContext, lazy, Suspense, Component, type ReactNode } from "react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { useNavigate, MemoryRouter, Routes, Route } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Plus, Trash2, Save, ChevronDown, ChevronUp, ChevronRight,
  Home, FileText, BookOpen, UserCheck, HelpCircle, Image as ImageIcon, MapPin,
  ShoppingBag, Shield, ScrollText, FileCheck, Heart, Loader2, Check, RotateCcw,
  Users, Search, ExternalLink, RefreshCw, Smartphone, Handshake, Newspaper, ArrowUp, ArrowDown,
} from "lucide-react";
import PageImageUpload from "@/components/admin/content/PageImageUpload";
import PageFileUpload from "@/components/admin/content/PageFileUpload";
import { CmsIconOption } from "@/components/admin/content/cmsIconOptions";
import type { PhotoKind } from "@/lib/imageSpecs";
import { useToast } from "@/hooks/use-toast";
import { FAILURE_NEXT_EDITOR_KEPT, FAILURE_NEXT_STALE, showFailureToast } from "@/components/shared/failureToast";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { FailureWithCause } from "@/lib/failureMessage";
import { refuseWhileOffline } from "@/lib/offline";
import { cn } from "@/lib/utils";
import { CmsPreviewProvider } from "@/contexts/CmsPreviewContext";
import UnsavedChangesDialog from "@/components/admin/UnsavedChangesDialog";
import { useUnsavedGuardHost, ContentGuardRegistration } from "@/components/admin/useUnsavedGuard";
import { ResizableTextarea, ResizeTip } from "@/components/admin/ResizableTextarea";
import type { LucideIcon } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PAGE_SECTIONS, getSectionDefaults, withRegisteredFields } from "@/lib/pageSectionDefaults";
import { PAGE_FIELD_META, orderedFields, type PageFieldMeta, type PageRowFieldMeta } from "@/lib/pageFieldMeta";
import ThemedDatePicker from "@/components/ui/themed-date-picker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { applyInlineEdit } from "@/lib/cmsInlineEdit";
import { useClasses, useCoaches } from "@/hooks/useContent";
import { getClassPath } from "@/lib/classPath";
import { getCoachPathSegment } from "@/lib/coachPath";
import { FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { pagePhotoKind } from "@/lib/pagePhotoKind";
import { withRichBodies } from "@/lib/richText";

interface PageContentRow {
  id: string;
  page_slug: string;
  section_key: string;
  page_name: string | null;
  section_name: string | null;
  content_type: string | null;
  content: any;
  is_published: boolean | null;
  order: number | null;
  updated_at: string | null;
  __virtual?: boolean;
}

const PAGE_ICONS: Record<string, LucideIcon> = {
  about: FileText,
  classes: BookOpen,
  coaches: UserCheck,
  gallery: ImageIcon,
  faq: HelpCircle,
  locations: MapPin,
  merch: ShoppingBag,
  privacy: Shield,
  terms: FileCheck,
  "core-values": Heart,
  "member-policy": ScrollText,
  pricing: ShoppingBag,
  testimonials: FileText,
  "refund-policy": RotateCcw,
  "cookie-policy": Shield,
  "community-guidelines": Users,
  "booking-success": Check,
  maintenance: FileCheck,
  "work-with-us": Handshake,
  news: Newspaper,
};

const PAGE_LABELS: Record<string, string> = {
  about: "About",
  classes: "Classes",
  coaches: "Coaches",
  gallery: "Gallery",
  faq: "FAQ",
  locations: "Location",
  merch: "Merch",
  privacy: "Privacy Policy",
  terms: "Terms of Service",
  "core-values": "Core Values",
  "member-policy": "Member Policy",
  pricing: "Pricing",
  testimonials: "Testimonials",
  "refund-policy": "Refund Policy",
  "cookie-policy": "Cookie Policy",
  "community-guidelines": "Community Guidelines",
  "booking-success": "Booking Success",
  maintenance: "Maintenance",
  "work-with-us": "Work With Us",
  news: "News & Events",
};

const KNOWN_PAGE_SLUGS = [
  "about",
  "classes",
  "coaches",
  "core-values",
  "member-policy",
  "gallery",
  "locations",
  "merch",
  "pricing",
  "schedule",
  "privacy",
  "terms",
  "testimonials",
  "refund-policy",
  "cookie-policy",
  "community-guidelines",
  "booking-success",
  "maintenance",
  "work-with-us",
  "news",
];

// Public route per slug (defaults to `/<slug>`; a few differ).
const PAGE_ROUTES: Record<string, string> = {
  "booking-success": "/booking/success",
};
const routeForSlug = (slug: string) => PAGE_ROUTES[slug] || `/${slug}`;

// Real public page components for the live preview (lazy-loaded).
const PAGE_PREVIEW_COMPONENTS: Record<string, React.LazyExoticComponent<React.ComponentType<any>>> = {
  about: lazy(() => import("@/pages/About")),
  pricing: lazy(() => import("@/pages/PricingPage")),
  locations: lazy(() => import("@/pages/LocationsPage")),
  gallery: lazy(() => import("@/pages/GalleryPage")),
  "core-values": lazy(() => import("@/pages/CoreValues")),
  "member-policy": lazy(() => import("@/pages/MemberPolicy")),
  testimonials: lazy(() => import("@/pages/TestimonialsPage")),
  coaches: lazy(() => import("@/pages/CoachesPage")),
  merch: lazy(() => import("@/pages/Merch")),
  schedule: lazy(() =>
    import("@/pages/SchedulePage").then((m) => ({
      default: () => <m.default readOnly />,
    }))
  ),
  terms: lazy(() => import("@/pages/TermsOfService")),
  privacy: lazy(() => import("@/pages/PrivacyPolicy")),
  "refund-policy": lazy(() => import("@/pages/RefundPolicy")),
  "cookie-policy": lazy(() => import("@/pages/CookiePolicy")),
  "community-guidelines": lazy(() => import("@/pages/CommunityGuidelines")),
  "booking-success": lazy(() => import("@/pages/BookingSuccess")),
  maintenance: lazy(() => import("@/pages/Maintenance")),
  "work-with-us": lazy(() => import("@/pages/WorkWithUsPage")),
  news: lazy(() => import("@/pages/NewsPage")),
};

// Detail pages (`/classes/:slug`, `/coaches/:id`) are their own layout, reached
// through a route param - the page-level preview above can't render them. These
// wrappers mount the real detail page for a sample record inside a MemoryRouter,
// so the `detail` sections are previewable and inline-editable like any other.
const ClassDetailLazy = lazy(() => import("@/pages/ClassDetail"));
const CoachDetailLazy = lazy(() => import("@/pages/CoachDetail"));
// The rich-text editor (TipTap) loads only when a policy clause is opened.
const RichTextEditor = lazy(() => import("@/components/admin/content/RichTextEditor"));

function PreviewNotice({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center justify-center px-6 py-16 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

function ClassDetailPreview() {
  const { data: classes } = useClasses();
  const sample = classes?.[0] as any;
  if (!sample) return <PreviewNotice>Add a class first — the detail layout previews a real class.</PreviewNotice>;
  return (
    <MemoryRouter initialEntries={[getClassPath(sample.slug || sample.id)]}>
      <Routes>
        <Route path="/classes/*" element={<ClassDetailLazy />} />
      </Routes>
    </MemoryRouter>
  );
}

function CoachDetailPreview() {
  const { data: coaches } = useCoaches();
  const sample = coaches?.[0] as any;
  if (!sample) return <PreviewNotice>Add a coach first — the detail layout previews a real coach.</PreviewNotice>;
  return (
    <MemoryRouter initialEntries={[`/coaches/${getCoachPathSegment(sample)}`]}>
      <Routes>
        <Route path="/coaches/:id" element={<CoachDetailLazy />} />
      </Routes>
    </MemoryRouter>
  );
}

// Keyed `<slug>.<section_key>` - overrides the page-level preview for sections
// that live on a different page layout than the page itself.
const SECTION_PREVIEW_COMPONENTS: Record<string, React.ComponentType<any>> = {
  "classes.detail": ClassDetailPreview,
  "coaches.detail": CoachDetailPreview,
};

const PAGE_DESIGN_WIDTH = 1280;

// Shared design-system class tokens

const LBL = FORM_LABEL_CLS;
const SUB_LBL = "text-[11px] font-medium text-muted-foreground";
const ADD_BTN = "inline-flex items-center justify-center gap-1.5 rounded-xl bg-card border border-border px-3 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors";
const REMOVE_BTN = "rounded-lg p-2 text-destructive hover:bg-destructive/10 transition-colors shrink-0";

// Links a form input to its matching node in the live preview: focusing one
// highlights the other. Commits flow back to the selected section's editContent.
const InlineEditContext = createContext<{
  activeField: string | null;
  setActiveField: (field: string | null) => void;
}>({ activeField: null, setActiveField: () => {} });

function useInlineEdit() {
  return useContext(InlineEditContext);
}

// Scoped styling for inline-editable preview nodes (only the active section's
// nodes are made editable; see PagePreview).
const PAGE_PREVIEW_INLINE_STYLE = `
/* Whole section wrappers — double-click anywhere inside to edit that section */
.cms-page-preview [data-cms-section]:not([data-cms-field]) {
  pointer-events: auto;
  cursor: pointer;
}
.cms-page-preview [data-cms-section]:not([data-cms-field]):hover {
  outline: 1px dashed hsl(var(--accent) / 0.4);
  outline-offset: -2px;
  border-radius: 6px;
}
.cms-page-preview [data-cms-section].cms-active-section {
  outline: 1px solid hsl(var(--accent) / 0.55);
  outline-offset: -2px;
  border-radius: 6px;
}
/* Anchored text fields */
.cms-page-preview [data-cms-field] {
  pointer-events: auto;
  cursor: pointer;
}
.cms-page-preview [data-cms-field]:not([data-cms-editable="true"]):hover {
  box-shadow: 0 0 0 1px hsl(var(--accent) / 0.45);
  border-radius: 4px;
}
.cms-page-preview [data-cms-editable="true"] {
  pointer-events: auto;
  cursor: text;
  border-radius: 4px;
  outline: none;
  caret-color: hsl(var(--accent));
  word-break: normal;
  overflow-wrap: normal;
  transition: box-shadow .15s ease, background-color .15s ease;
}
.cms-page-preview [data-cms-editable="true"]::selection {
  background-color: hsl(var(--accent) / 0.3);
}
.cms-page-preview [data-cms-editable="true"]:hover {
  box-shadow: 0 0 0 2px hsl(var(--accent) / 0.4);
}
.cms-page-preview [data-cms-editable="true"]:focus,
.cms-page-preview [data-cms-editable="true"].cms-active {
  box-shadow: 0 0 0 2px hsl(var(--accent));
  background-color: hsl(var(--accent) / 0.12);
}
`;

// The preview renders the real page inside a scaled, absolutely-positioned layer,
// so offsetTop is meaningless here - compare viewport rects and scroll the frame
// itself (never scrollIntoView, which would also scroll the admin page).
const PREVIEW_SCROLL_LEAD = 24;

function scrollPreviewFrameTo(
  outer: HTMLElement,
  node: HTMLElement,
  align: "start" | "center" = "start"
) {
  const nodeRect = node.getBoundingClientRect();
  const outerRect = outer.getBoundingClientRect();
  const lead =
    align === "center"
      ? Math.max(PREVIEW_SCROLL_LEAD, outer.clientHeight / 2 - nodeRect.height / 2)
      : PREVIEW_SCROLL_LEAD;
  const max = Math.max(0, outer.scrollHeight - outer.clientHeight);
  const top = Math.max(0, Math.min(max, outer.scrollTop + (nodeRect.top - outerRect.top) - lead));
  if (Math.abs(top - outer.scrollTop) < 2) return;
  outer.scrollTo({ top, behavior: "smooth" });
}

function sectionSelector(key: string): string {
  const esc = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(key) : key.replace(/"/g, '\\"');
  return `[data-cms-section="${esc}"]`;
}

function getReadablePreview(content: any): string {
  if (typeof content === "string") return content.slice(0, 80) || "No content";
  if (!content || typeof content !== "object") return "No content yet";

  for (const key of ["title", "heading", "subtitle", "heading_1", "story", "content", "question", "name", "badge_text"]) {
    if (typeof content[key] === "string" && content[key].trim()) {
      return content[key].slice(0, 80);
    }
  }

  if (Array.isArray(content.sections) && content.sections.length > 0) {
    const first = content.sections[0];
    if (first?.heading) return first.heading.slice(0, 80);
    if (first?.content) return first.content.slice(0, 80);
  }

  if (Array.isArray(content.items) && content.items.length > 0) {
    const first = content.items[0];
    if (first?.title) return first.title.slice(0, 80);
  }

  for (const val of Object.values(content)) {
    if (typeof val === "string" && val.trim() && val.length < 200) {
      return val.slice(0, 80);
    }
  }

  return "Click to add content";
}

function humanLabel(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatRelativeTime(date: Date): string {
  const diff = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diff < 5) return "just now";
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return date.toLocaleDateString();
}

function SaveStatePill({ state, lastSavedAt }: { state: "idle" | "saving" | "saved" | "error"; lastSavedAt: Date | null }) {
  const config = {
    saving: { dot: "bg-amber-500 animate-pulse", label: "Saving…", text: "text-foreground" },
    saved: { dot: "bg-accent", label: "Saved", text: "text-foreground" },
    error: { dot: "bg-destructive", label: "Save failed", text: "text-destructive" },
    idle: {
      dot: lastSavedAt ? "bg-accent/60" : "bg-muted-foreground/40",
      label: lastSavedAt ? `Saved · ${formatRelativeTime(lastSavedAt)}` : "No changes yet",
      text: "text-muted-foreground",
    },
  }[state];

  return (
    <div data-help="pages-save-state" className={cn("inline-flex items-center gap-2 rounded-full bg-card border border-border px-3 py-1.5 text-xs font-medium", config.text)}>
      <span className={cn("h-2 w-2 rounded-full shrink-0", config.dot)} />
      {config.label}
    </div>
  );
}

function StatusPill({ published }: { published: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider",
        published ? "bg-accent/15 text-accent" : "bg-muted text-muted-foreground"
      )}
    >
      {published ? "Published" : "Draft"}
    </span>
  );
}

class PreviewErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {
    /* swallow - fallback handles the UI */
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex items-center justify-center py-16 text-sm text-muted-foreground">
          Preview unavailable for this page.
        </div>
      );
    }
    return this.props.children;
  }
}

// Renders the real public page in a scaled, scrollable frame. Reflects live edits
// via the mirrored React Query cache.
function PagePreview({ slug, activeSectionKey }: { slug: string; activeSectionKey: string }) {
  const Comp = SECTION_PREVIEW_COMPONENTS[`${slug}.${activeSectionKey}`] || PAGE_PREVIEW_COMPONENTS[slug];
  const PREVIEW_WINDOW_HEIGHT = 620;
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  const [frameH, setFrameH] = useState(280);
  const [sizerH, setSizerH] = useState(280);
  const [designWidth, setDesignWidth] = useState(
    () => (typeof window !== "undefined" ? window.innerWidth : PAGE_DESIGN_WIDTH)
  );
  const [reloadKey, setReloadKey] = useState(0);
  const { activeField, setActiveField } = useInlineEdit();
  const activeFieldRef = useRef<string | null>(null);
  const activeSectionRef = useRef<string>(activeSectionKey);
  const pendingFocusRef = useRef<string | null>(null);
  // Set when the section change came from clicking a field in the preview - that
  // field is already on screen, so the section auto-scroll must not yank it away.
  const suppressAutoScrollRef = useRef(false);
  activeFieldRef.current = activeField;
  activeSectionRef.current = activeSectionKey;

  // Make only the SELECTED section's anchored text nodes inline-editable, and keep
  // the active highlight in sync as the preview DOM re-renders.
  useEffect(() => {
    const root = innerRef.current;
    if (!root) return;

    const decorate = () => {
      root.querySelectorAll<HTMLElement>("[data-cms-field]").forEach((node) => {
        const editable = node.dataset.cmsSection === activeSectionRef.current;
        if (editable) {
          if (node.getAttribute("data-cms-editable") !== "true") {
            node.setAttribute("data-cms-editable", "true");
            node.setAttribute("contenteditable", "true");
            node.setAttribute("spellcheck", "false");
          }
          node.classList.toggle("cms-active", node.dataset.cmsField === activeFieldRef.current);
        } else if (node.getAttribute("data-cms-editable") === "true") {
          node.removeAttribute("data-cms-editable");
          node.removeAttribute("contenteditable");
          node.classList.remove("cms-active");
        }
      });
      // Highlight the active section's wrapper (data-cms-section without a field).
      root.querySelectorAll<HTMLElement>('[data-cms-section]:not([data-cms-field])').forEach((node) => {
        node.classList.toggle("cms-active-section", node.dataset.cmsSection === activeSectionRef.current);
      });
    };

    decorate();
    const mo = new MutationObserver(decorate);
    mo.observe(root, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [slug, activeSectionKey]);

  useEffect(() => {
    const root = innerRef.current;
    if (!root) return;
    root.querySelectorAll<HTMLElement>('[data-cms-editable="true"]').forEach((node) => {
      node.classList.toggle("cms-active", node.dataset.cmsField === activeField);
    });
  }, [activeField, activeSectionKey, slug]);

  // Delegated inline-edit handlers: focus → highlight; blur/Enter → commit.
  useEffect(() => {
    const root = innerRef.current;
    if (!root) return;

    const fieldOf = (target: EventTarget | null): HTMLElement | null => {
      const el = (target as HTMLElement | null)?.closest?.('[data-cms-editable="true"]') as HTMLElement | null;
      return el || null;
    };
    const onFocusIn = (e: FocusEvent) => {
      const node = fieldOf(e.target);
      if (node?.dataset.cmsField) setActiveField(node.dataset.cmsField);
    };
    const onFocusOut = (e: FocusEvent) => {
      const node = fieldOf(e.target);
      if (!node?.dataset.cmsField) return;
      window.dispatchEvent(
        new CustomEvent("page-inline-edit", {
          detail: { sectionKey: node.dataset.cmsSection, field: node.dataset.cmsField, value: node.textContent ?? "" },
        })
      );
      setActiveField(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const node = fieldOf(e.target);
      if (!node) return;
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); node.blur(); }
      if (e.key === "Escape") node.blur();
    };
    // Keep the preview from navigating when its links/buttons are clicked.
    const onClick = (e: MouseEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("a, button")) e.preventDefault();
    };
    // Double-click any anchored section to make it the active editing section
    // (and focus the clicked field, if any). Works for every section - including
    // list-only ones, which then open in the form editor.
    const onDblClick = (e: MouseEvent) => {
      const node = (e.target as HTMLElement | null)?.closest?.("[data-cms-section]") as HTMLElement | null;
      const sectionKey = node?.dataset.cmsSection;
      if (!node || !sectionKey) return;
      e.preventDefault();
      const field = node.dataset.cmsField || null;
      if (sectionKey === activeSectionRef.current) {
        if (field) node.focus?.();
        return;
      }
      pendingFocusRef.current = field;
      suppressAutoScrollRef.current = !!field;
      window.dispatchEvent(
        new CustomEvent("page-section-activate", { detail: { slug, sectionKey } })
      );
    };

    root.addEventListener("focusin", onFocusIn);
    root.addEventListener("focusout", onFocusOut);
    root.addEventListener("keydown", onKeyDown);
    root.addEventListener("click", onClick);
    root.addEventListener("dblclick", onDblClick);
    return () => {
      root.removeEventListener("focusin", onFocusIn);
      root.removeEventListener("focusout", onFocusOut);
      root.removeEventListener("keydown", onKeyDown);
      root.removeEventListener("click", onClick);
      root.removeEventListener("dblclick", onDblClick);
    };
  }, [slug, setActiveField]);

  // After a click-to-activate switches sections, focus the field that was clicked.
  useEffect(() => {
    const field = pendingFocusRef.current;
    if (!field) return;
    pendingFocusRef.current = null;
    const root = innerRef.current;
    if (!root) return;
    const t = setTimeout(() => {
      const node = root.querySelector<HTMLElement>(
        `[data-cms-section="${activeSectionRef.current}"][data-cms-field="${field}"]`
      );
      if (node) {
        node.focus();
        const sel = window.getSelection();
        if (sel) { sel.selectAllChildren(node); sel.collapseToEnd(); }
        if (outerRef.current) scrollPreviewFrameTo(outerRef.current, node, "center");
      }
    }, 80);
    return () => clearTimeout(t);
  }, [activeSectionKey]);

  // Picking a section (sidebar or preview) scrolls the frame to it, so the preview
  // never stays parked on a different part of the page. Retried a few times because
  // the page is lazy-loaded and its height keeps settling (images, fonts, Suspense).
  useEffect(() => {
    if (!activeSectionKey) return;
    if (suppressAutoScrollRef.current) {
      suppressAutoScrollRef.current = false;
      return;
    }
    let cancelled = false;
    const attempt = () => {
      if (cancelled) return;
      const outer = outerRef.current;
      const root = innerRef.current;
      if (!outer || !root) return;
      const sel = sectionSelector(activeSectionKey);
      const node =
        root.querySelector<HTMLElement>(`${sel}:not([data-cms-field])`) ||
        root.querySelector<HTMLElement>(sel);
      if (!node) return;
      scrollPreviewFrameTo(outer, node, "start");
    };
    const timers = [0, 250, 700, 1400].map((d) => window.setTimeout(attempt, d));
    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [activeSectionKey, slug, reloadKey]);

  useEffect(() => {
    const recompute = () => {
      const dw = (typeof window !== "undefined" ? window.innerWidth : PAGE_DESIGN_WIDTH) || PAGE_DESIGN_WIDTH;
      setDesignWidth((prev) => (prev !== dw ? dw : prev));
      const cw = outerRef.current?.clientWidth ?? dw;
      const s = Math.min(1, cw / dw);
      const ih = innerRef.current?.scrollHeight ?? 0;
      const fullH = Math.max(120, Math.round(ih * s));
      setScale(s);
      setSizerH(fullH);
      setFrameH(Math.min(PREVIEW_WINDOW_HEIGHT, fullH));
    };

    recompute();
    const ro = new ResizeObserver(recompute);
    if (outerRef.current) ro.observe(outerRef.current);
    if (innerRef.current) ro.observe(innerRef.current);
    const t1 = setTimeout(recompute, 400);
    const t2 = setTimeout(recompute, 1500);
    window.addEventListener("resize", recompute);
    return () => {
      ro.disconnect();
      clearTimeout(t1);
      clearTimeout(t2);
      window.removeEventListener("resize", recompute);
    };
  }, [slug]);

  return (
    <div className="space-y-2 mb-5">
      <style>{PAGE_PREVIEW_INLINE_STYLE}</style>
      <div className="flex items-center justify-between">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground/60">
          Preview · scroll · double-click any section to edit it
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            data-help="pages-preview-refresh"
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground transition-colors"
            title="Reload the preview"
          >
            <RefreshCw className="w-3.5 h-3.5" />Refresh
          </button>
          <button
            type="button"
            onClick={() => window.open(routeForSlug(slug), "_blank")}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />Open live page
          </button>
        </div>
      </div>
      {Comp ? (
        <div
          ref={outerRef}
          data-help="pages-preview"
          className="relative overflow-y-auto overflow-x-hidden rounded-xl border border-border bg-background
            [&::-webkit-scrollbar]:w-1.5
            [&::-webkit-scrollbar-track]:bg-transparent
            [&::-webkit-scrollbar-thumb]:bg-sage/40
            [&::-webkit-scrollbar-thumb]:rounded-full
            [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
          style={{ height: frameH, scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}
        >
          <div style={{ height: sizerH, position: "relative" }}>
            <div
              ref={innerRef}
              className="cms-page-preview"
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: designWidth,
                transform: `scale(${scale})`,
                transformOrigin: "top left",
                pointerEvents: "none",
              }}
            >
              <PreviewErrorBoundary key={reloadKey}>
                <Suspense fallback={<div className="h-[320px] w-full animate-pulse bg-muted/20" />}>
                  <CmsPreviewProvider>
                    <Comp />
                  </CmsPreviewProvider>
                </Suspense>
              </PreviewErrorBoundary>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-center rounded-xl border border-dashed border-border bg-card/40 py-12 text-sm text-muted-foreground">
          No live preview available for this page.
        </div>
      )}
    </div>
  );
}

/**
 * A page's photo is cropped to its kind. The file stays in storage
 * on Remove: the change is saved later, and the published page still shows it until then.
 */
function ImageField({ label, value, onChange, spec }: { label: string; value: string; onChange: (url: string) => void; spec: PhotoKind }) {
  return (
    <div data-help="pages-image">
      <PageImageUpload label={label} value={value} onChange={onChange} spec={spec} folder="page-content" keepFileOnRemove />
    </div>
  );
}

function StructuredEditor({
  content,
  onChange,
  sectionKey,
  slug,
}: {
  content: any;
  onChange: (c: any) => void;
  sectionKey?: string;
  slug?: string;
}) {
  const { activeField, setActiveField } = useInlineEdit();
  if (typeof content === "string") {
    const isLong = content.length > 100;
    return (
      <div className="space-y-1.5">
        <Label className={LBL}>Content</Label>
        {isLong ? (
          <ResizableTextarea value={content} onChange={(e) => onChange(e.target.value)} rows={6} />
        ) : (
          <Input value={content} onChange={(e) => onChange(e.target.value)} />
        )}
      </div>
    );
  }

  if (!content || typeof content !== "object") {
    return <p className="text-sm text-muted-foreground/60 italic">No editable fields in this section yet.</p>;
  }

  const update = (key: string, val: any) => onChange({ ...content, [key]: val });
  // Labels, input kinds and order come from PAGE_FIELD_META (page order, written by hand);
  // a saved key it does not know falls back to a guess.
  const sectionMeta = slug && sectionKey ? PAGE_FIELD_META[`${slug}.${sectionKey}`] : undefined;
  const defaults = slug && sectionKey ? getSectionDefaults(slug, sectionKey) : {};
  const fields = orderedFields(slug || "", sectionKey || "", Object.keys(content).filter((key) => key !== "is_enabled"));
  const hint = (text?: string) => (text ? <p className="text-[11px] text-muted-foreground">{text}</p> : null);

  return (
    <div className="space-y-5">
      {sectionMeta && (
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Smartphone className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {sectionMeta.phone}
        </p>
      )}
      {fields.map(({ key, meta }) => {
        const val = content[key];
        const label = meta?.label ?? humanLabel(key);
        if (Array.isArray(val) && (val.length === 0 ? (Array.isArray(defaults[key]) && typeof defaults[key][0] === "object") || Boolean(meta?.rows) : typeof val[0] === "object")) {
          // A list of rows. A new row copies the shape of the registry's first row (blank), or of
          // the row description when the registry's list starts empty (Work With Us numbers, photos).
          const sample = (Array.isArray(defaults[key]) && defaults[key][0]) || val[0] || (meta?.rows && Object.fromEntries(Object.entries(meta.rows).map(([k, row]) => [k, row.kind === "list" ? [] : ""]))) || { title: "", description: "" };
          const template = Object.fromEntries(Object.entries(sample).map(([k, v]) => [k, Array.isArray(v) ? [] : ""]));
          return (
            <div key={key} className="rounded-xl bg-card border border-border p-4 space-y-3">
              <p className={LBL}>{label}</p>
              {hint(meta?.hint)}
              <ArrayEditor items={val} onChange={(items) => update(key, items)} defaultTemplate={template} rows={meta?.rows} list={meta} slug={slug} />
            </div>
          );
        }
        if (Array.isArray(val) && val.every((v) => typeof v === "string")) {
          return (
            <div key={key} className="space-y-1.5">
              <Label className={LBL}>{label}</Label>
              {hint(meta?.hint)}
              <div className="space-y-2">
                {(val as string[]).map((item, i) => (
                  <div key={i} className="flex gap-2">
                    <Input value={item} onChange={(e) => { const n = [...val as string[]]; n[i] = e.target.value; update(key, n); }} />
                    <button type="button" className={REMOVE_BTN} aria-label="Remove item" onClick={() => update(key, (val as string[]).filter((_, idx) => idx !== i))}>
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <button type="button" className={cn(ADD_BTN, "w-full")} onClick={() => update(key, [...val as string[], ""])}>
                  <Plus className="w-4 h-4" /> Add Item
                </button>
              </div>
            </div>
          );
        }
        const spec = typeof val === "string" ? pagePhotoKind(slug || "", sectionKey || "", key) : null;
        if (spec) {
          return (
            <div key={key} className="space-y-1.5">
              <ImageField label={label} value={val} onChange={(url) => update(key, url)} spec={spec} />
              {hint(meta?.hint)}
            </div>
          );
        }
        if (typeof val === "string" && meta?.kind === "file") {
          return (
            <div key={key} className="space-y-1.5">
              <PageFileUpload label={label} value={val} onChange={(url) => update(key, url)} folder={slug || "pages"} />
              {hint(meta.hint)}
            </div>
          );
        }
        if (typeof val === "string" && meta?.kind === "date") {
          return (
            <div key={key} className="space-y-1.5">
              <Label className={LBL}>{label}</Label>
              <ThemedDatePicker value={val} onChange={(next) => update(key, next)} />
              {hint(meta.hint)}
            </div>
          );
        }
        if (typeof val === "string") {
          const isLong = meta
            ? meta.kind === "long"
            : val.length > 100 || key.includes("story") || key.includes("description") || key.includes("content") || key.includes("bio");
          const linkProps = {
            "data-field": key,
            onFocus: () => setActiveField(key),
            onBlur: () => setActiveField(null),
            className: cn(activeField === key && "!border-accent ring-2 ring-accent/40"),
          };
          const placeholder = meta?.kind === "link" ? "/page or https://…" : undefined;
          return (
            <div key={key} className="space-y-1.5">
              <Label className={LBL}>{label}</Label>
              {isLong ? (
                <ResizableTextarea {...linkProps} value={val} onChange={(e) => update(key, e.target.value)} rows={3} />
              ) : (
                <Input {...linkProps} value={val} onChange={(e) => update(key, e.target.value)} placeholder={placeholder} />
              )}
              {hint(meta?.hint)}
            </div>
          );
        }
        if (typeof val === "number") {
          return (
            <div key={key} className="space-y-1.5">
              <Label className={LBL}>{label}</Label>
              <Input type="number" value={val} onChange={(e) => update(key, Number(e.target.value))} />
              {hint(meta?.hint)}
            </div>
          );
        }
        if (typeof val === "boolean") {
          return (
            <div key={key} className="flex items-center gap-3 rounded-xl bg-card border border-border px-4 py-3">
              <Switch checked={val} onCheckedChange={(checked) => update(key, checked)} />
              <Label className="text-sm font-semibold">{label}</Label>
            </div>
          );
        }
        return null;
      })}
    </div>
  );
}

/** Row field labels for lists that have no entry in PAGE_FIELD_META. */
const ROW_FIELD_LABELS: Record<string, string> = {
  desc: "Text", description: "Text", content: "Text", intro: "Intro Text", bullets: "Bullet Points",
  heading: "Heading", title: "Title", label: "Label", number: "Number", step: "Step Number", icon: "Icon",
};

function ArrayEditor({
  items,
  onChange,
  defaultTemplate,
  rows,
  list,
  slug,
}: {
  items: any[];
  onChange: (items: any[]) => void;
  defaultTemplate?: Record<string, any>;
  rows?: Record<string, PageRowFieldMeta>;
  /** The list's own description: `max` rows, `reorderable`. */
  list?: PageFieldMeta;
  /** Storage folder for a row's photo. */
  slug?: string;
}) {
  const [expanded, setExpanded] = useState<number | null>(null);

  if (!Array.isArray(items)) return null;

  const updateItem = (index: number, updated: any) => {
    const newItems = [...items];
    newItems[index] = updated;
    onChange(newItems);
  };

  const removeItem = (index: number) => onChange(items.filter((_, i) => i !== index));

  const moveItem = (index: number, by: -1 | 1) => {
    const to = index + by;
    if (to < 0 || to >= items.length) return;
    const next = [...items];
    [next[index], next[to]] = [next[to], next[index]];
    onChange(next);
    setExpanded((open) => (open === index ? to : open === to ? index : open));
  };
  const canAdd = !list?.max || items.length < list.max;

  const addItem = () => {
    if (items.length === 0) {
      onChange([defaultTemplate || { title: "", description: "" }]);
      setExpanded(0);
      return;
    }
    const template: any = {};
    Object.keys(items[0]).forEach((k) => {
      const v = items[0][k];
      if (Array.isArray(v)) template[k] = [];
      else template[k] = "";
    });
    onChange([...items, template]);
    setExpanded(items.length);
  };

  // Row fields in the order PAGE_FIELD_META gives, then any other key the row carries.
  const rowKeys = (item: Record<string, unknown>) => {
    const ordered = rows ? Object.keys(rows).filter((k) => k in item) : [];
    return [...ordered, ...Object.keys(item).filter((k) => !ordered.includes(k))];
  };

  return (
    <div data-help="pages-list-editor" className="space-y-2">
      {items.map((item, index) => {
        const title = item.title || item.heading || item.category || item.level || item.label || item.number || item.value || item.name || item.caption || `Item ${index + 1}`;
        const isOpen = expanded === index;
        return (
          <div key={index} className="rounded-xl bg-background border border-border/60 overflow-hidden">
            <div
              data-help="pages-list-item"
              className="flex items-center justify-between p-3 cursor-pointer hover:bg-muted/30 transition-colors"
              onClick={() => setExpanded(isOpen ? null : index)}
            >
              <span className="font-medium text-sm">{typeof title === "string" ? title : `Item ${index + 1}`}</span>
              <div className="flex items-center gap-1.5">
                {list?.reorderable && (
                  <>
                    <button type="button" className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted/40 hover:text-foreground transition-colors disabled:opacity-30 disabled:pointer-events-none" aria-label="Move up" disabled={index === 0} onClick={(e) => { e.stopPropagation(); moveItem(index, -1); }}>
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted/40 hover:text-foreground transition-colors disabled:opacity-30 disabled:pointer-events-none" aria-label="Move down" disabled={index === items.length - 1} onClick={(e) => { e.stopPropagation(); moveItem(index, 1); }}>
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
                <button type="button" className="rounded-lg p-1.5 text-destructive hover:bg-destructive/10 transition-colors" aria-label="Remove item" onClick={(e) => { e.stopPropagation(); removeItem(index); }}>
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                {isOpen ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
              </div>
            </div>
            {isOpen && (
              <div className="p-3 pt-0 space-y-3">
                {typeof item === "object" && !Array.isArray(item) ? (
                  rowKeys(item).map((key) => {
                    const val = item[key];
                    const rowMeta = rows?.[key];
                    const rowLabel = rowMeta?.label ?? ROW_FIELD_LABELS[key] ?? humanLabel(key);
                    if (Array.isArray(val) && val.every((v) => typeof v === "string")) {
                      return (
                        <div key={key} className="space-y-1.5">
                          <Label className={SUB_LBL}>{rowLabel}</Label>
                          <div className="space-y-2">
                            {(val as string[]).map((v, i) => (
                              <div key={i} className="flex gap-2">
                                <Input value={v} onChange={(e) => { const n = [...val as string[]]; n[i] = e.target.value; updateItem(index, { ...item, [key]: n }); }} />
                                <button type="button" className={REMOVE_BTN} aria-label="Remove" onClick={() => updateItem(index, { ...item, [key]: (val as string[]).filter((_, idx) => idx !== i) })}>
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            ))}
                            <button type="button" className={cn(ADD_BTN, "w-full")} onClick={() => updateItem(index, { ...item, [key]: [...val as string[], ""] })}>
                              <Plus className="w-4 h-4" /> Add
                            </button>
                          </div>
                        </div>
                      );
                    }
                    if (rowMeta?.kind === "rich") {
                      return (
                        <div key={key} className="space-y-1.5">
                          <Label className={SUB_LBL}>{rowLabel}</Label>
                          <Suspense fallback={<div className="h-56 animate-pulse rounded-xl bg-muted/40" />}>
                            <RichTextEditor
                              value={typeof val === "string" ? val : ""}
                              onChange={(html) => updateItem(index, { ...item, [key]: html })}
                              label={`${typeof title === "string" ? title : `Item ${index + 1}`} — ${rowLabel}`}
                              imageFolder="page-content"
                            />
                          </Suspense>
                        </div>
                      );
                    }
                    if (rowMeta?.kind === "image" && rowMeta.spec) {
                      return (
                        <div key={key} data-help="pages-image">
                          <PageImageUpload label={rowLabel} value={String(val ?? "")} onChange={(url) => updateItem(index, { ...item, [key]: url })} spec={rowMeta.spec} folder="page-content" keepFileOnRemove />
                        </div>
                      );
                    }
                    if (rowMeta?.kind === "icon" && rowMeta.options) {
                      return (
                        <div key={key} className="space-y-1.5">
                          <Label className={SUB_LBL}>{rowLabel}</Label>
                          <Select value={rowMeta.options.includes(String(val)) ? String(val) : rowMeta.options[0]} onValueChange={(next) => updateItem(index, { ...item, [key]: next })}>
                            <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {rowMeta.options.map((option) => (
                                <SelectItem key={option} value={option}><CmsIconOption name={option} /></SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      );
                    }
                    if (rowMeta?.kind === "select" && rowMeta.options) {
                      return (
                        <div key={key} className="space-y-1.5">
                          <Label className={SUB_LBL}>{rowLabel}</Label>
                          <Select value={rowMeta.options.includes(String(val)) ? String(val) : rowMeta.options[0]} onValueChange={(next) => updateItem(index, { ...item, [key]: next })}>
                            <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {rowMeta.options.map((option) => (
                                <SelectItem key={option} value={option}>{option}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      );
                    }
                    if (typeof val === "string") {
                      const isLong = rowMeta
                        ? rowMeta.kind === "long"
                        : (val as string).length > 80 || ["content", "description", "desc", "intro", "bio"].includes(key);
                      return (
                        <div key={key} className="space-y-1.5">
                          <Label className={SUB_LBL}>{rowLabel}</Label>
                          {isLong ? (
                            <ResizableTextarea value={val as string} onChange={(e) => updateItem(index, { ...item, [key]: e.target.value })} rows={rowMeta?.startRows ?? 3} />
                          ) : (
                            <Input value={val as string} onChange={(e) => updateItem(index, { ...item, [key]: e.target.value })} />
                          )}
                        </div>
                      );
                    }
                    if (typeof val === "number") {
                      return (
                        <div key={key} className="space-y-1.5">
                          <Label className={SUB_LBL}>{rowLabel}</Label>
                          <Input type="number" value={val} onChange={(e) => updateItem(index, { ...item, [key]: Number(e.target.value) })} />
                        </div>
                      );
                    }
                    return null;
                  })
                ) : (
                  <Input value={String(item)} onChange={(e) => updateItem(index, e.target.value)} />
                )}
              </div>
            )}
          </div>
        );
      })}
      {canAdd ? (
        <button type="button" data-help="pages-list-add" className={cn(ADD_BTN, "w-full")} onClick={addItem}>
          <Plus className="w-4 h-4" /> Add Item
        </button>
      ) : (
        <p className="text-[11px] text-muted-foreground">This list is full ({list?.max}). Remove one to add another.</p>
      )}
    </div>
  );
}

interface PageGroup {
  slug: string;
  label: string;
  icon: LucideIcon;
  sections: PageContentRow[];
  lastUpdated: string | null;
}

export default function PagesManager() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [allPages, setAllPages] = useState<PageContentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSlug, setSelectedSlug] = useState<string>("");
  const [selectedSectionId, setSelectedSectionId] = useState<string>("");
  const [editingPage, setEditingPage] = useState<PageContentRow | null>(null);
  const [editContent, setEditContent] = useState<any>(null);
  // Warns (with a visual diff) before switching section/page or leaving the editor
  // while the current section still has unsaved edits.
  const { guard, Provider: UnsavedGuardProvider, dialogProps } = useUnsavedGuardHost();
  const [isCreatingSection, setIsCreatingSection] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [activeField, setActiveField] = useState<string | null>(null);

  // The first read is a query, so a failure is a load failure - the recovery box in place of the
  // page list - and offline it waits for the connection. Never show unsaved defaults after a failed
  // read: a save from there would write over the real section.
  const pagesLoad = useQuery({
    queryKey: ["admin", "pages-manager-load"],
    queryFn: async () => {
      setAllPages(await readPages());
      setLoading(false);
      return true;
    },
    staleTime: Infinity,
    gcTime: 0,
  });

  // Apply inline edits committed from the preview into the selected section.
  useEffect(() => {
    const onInlineEdit = (event: Event) => {
      const detail = (event as CustomEvent<{ sectionKey: string; field: string; value: string }>).detail;
      if (!detail || !editingPage || detail.sectionKey !== editingPage.section_key) return;
      setEditContent((prev: any) => (prev && typeof prev === "object" ? applyInlineEdit(prev, detail.field, detail.value) : prev));
    };
    window.addEventListener("page-inline-edit", onInlineEdit as EventListener);
    return () => window.removeEventListener("page-inline-edit", onInlineEdit as EventListener);
  }, [editingPage]);

  const readPages = async (): Promise<PageContentRow[]> => {
    const { data, error } = await supabase
      .from("page_content")
      .select("*")
      .order("page_slug", { ascending: true })
      .order("order", { ascending: true });
    if (error) throw error;
    return (data as any) || [];
  };

  /** Re-reads after a save. The list is already on screen, so a failure keeps it and says so. */
  const fetchPages = async () => {
    try {
      setAllPages(await readPages());
    } catch (error) {
      console.error("Error fetching pages:", error);
      showFailureToast({ title: "Couldn't refresh the pages", error, next: FAILURE_NEXT_STALE });
    }
  };

  const pageGroups: PageGroup[] = (() => {
    const slugs = Array.from(
      new Set([
        ...KNOWN_PAGE_SLUGS,
        ...allPages.map((p) => p.page_slug),
      ])
    ).filter((s) => s !== "homepage" && s !== "home");
    return slugs.map((slug) => {
      const existing = allPages.filter((p) => p.page_slug === slug);
      const registry = PAGE_SECTIONS[slug];

      // For sections already saved in the DB, backfill any default keys that the
      // registry has but the saved content lacks (e.g. a newly-added
      // background_image_url). Existing values always win; only missing keys are
      // added, so the form surfaces new fields like the hero image upload.
      const sections = existing.map((s) => {
        const def = registry?.find((d) => d.key === s.section_key);
        if (!def || !s.content || typeof s.content !== "object") return s;
        const merged: Record<string, any> = { ...JSON.parse(JSON.stringify(def.content)), ...s.content };
        return { ...s, content: merged };
      });

      // Surface every section this page supports (seeded with the page's real
      // defaults) so all of its text is editable, even before a DB row exists.
      // Saving a virtual section creates its page_content row.
      if (registry) {
        registry.forEach((def, idx) => {
          if (existing.some((s) => s.section_key === def.key)) return;
          sections.push({
            id: `virtual:${slug}:${def.key}`,
            page_slug: slug,
            section_key: def.key,
            page_name: PAGE_LABELS[slug] || humanLabel(slug),
            section_name: def.name,
            content_type: "json",
            content: JSON.parse(JSON.stringify(def.content)),
            is_published: true,
            order: existing.length + idx,
            updated_at: null,
            __virtual: true,
          });
        });
      }

      const latestUpdate = sections.reduce((latest, s) => {
        if (!s.updated_at) return latest;
        if (!latest) return s.updated_at;
        return s.updated_at > latest ? s.updated_at : latest;
      }, null as string | null);
      return {
        slug,
        label: PAGE_LABELS[slug] || slug.charAt(0).toUpperCase() + slug.slice(1),
        icon: PAGE_ICONS[slug] || FileText,
        sections,
        lastUpdated: latestUpdate,
      };
    });
  })();

  const filteredPageGroups = pageGroups.filter((group) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return group.slug.toLowerCase().includes(q) || group.label.toLowerCase().includes(q);
  });

  const selectedGroup = pageGroups.find((g) => g.slug === selectedSlug);

  // Mirror live edits into the React Query cache the public page reads, so the
  // preview updates as you type.
  useEffect(() => {
    if (!editingPage || editContent == null) return;
    if (!editingPage.section_key) return;
    if (typeof editContent !== "object") return;
    queryClient.setQueryData(
      ["page-section", editingPage.page_slug, editingPage.section_key],
      { ...editContent, is_enabled: editingPage.is_published !== false }
    );
  }, [editContent, editingPage, queryClient]);

  const selectSection = (section: PageContentRow) => {
    setIsCreatingSection(!!section.__virtual);
    // Fields added to the registry after this row was saved get their form input too
    // (with the default the page already shows). Both copies get them, so opening a
    // section never reads as an unsaved change.
    // A policy clause still saved as plain text opens as rich text; saving stores the HTML.
    const registered = withRegisteredFields(section.page_slug, section.section_key, section.content ?? {});
    const content = typeof registered === "string" ? registered : withRichBodies(section.page_slug, section.section_key, registered as Record<string, unknown>);
    setEditingPage({ ...section, content });
    setEditContent(typeof content === "string" ? content : JSON.parse(JSON.stringify(content)));
    setSelectedSectionId(section.id);
    setSaveState("idle");
    setActiveField(null);
  };

  // Clicking text in the preview that belongs to another section jumps the editor
  // to that section automatically. Refs keep the listener fresh without rebinding.
  // The jump asks the unsaved-changes guard first, like a click in the section list.
  const activateRef = useRef({ selectedSlug, selectedSectionId, pageGroups, selectSection, guard });
  activateRef.current = { selectedSlug, selectedSectionId, pageGroups, selectSection, guard };
  useEffect(() => {
    const onActivate = (event: Event) => {
      const detail = (event as CustomEvent<{ slug: string; sectionKey: string }>).detail;
      if (!detail) return;
      const { selectedSlug, selectedSectionId, pageGroups, selectSection, guard } = activateRef.current;
      if (detail.slug !== selectedSlug) return;
      const group = pageGroups.find((g) => g.slug === detail.slug);
      const section = group?.sections.find((s) => s.section_key === detail.sectionKey);
      if (section && section.id !== selectedSectionId) guard(() => selectSection(section));
    };
    window.addEventListener("page-section-activate", onActivate as EventListener);
    return () => window.removeEventListener("page-section-activate", onActivate as EventListener);
  }, []);

  const selectPage = (slug: string) => {
    if (selectedSlug === slug) {
      setSelectedSlug("");
      return;
    }
    setSelectedSlug(slug);
    const group = pageGroups.find((g) => g.slug === slug);
    if (group && group.sections.length > 0) {
      selectSection(group.sections[0]);
    } else {
      setEditingPage(null);
      setEditContent(null);
      setSelectedSectionId("");
    }
  };

  const openCreateSection = (pageSlug: string) => {
    setIsCreatingSection(true);
    setSelectedSectionId("");
    setEditingPage({
      id: "",
      page_slug: pageSlug,
      section_key: "",
      page_name: PAGE_LABELS[pageSlug] || humanLabel(pageSlug),
      section_name: "",
      content_type: "json",
      content: {},
      is_published: true,
      order: pageGroups.find((g) => g.slug === pageSlug)?.sections.length || 0,
      updated_at: null,
    });
    setEditContent({});
    setSaveState("idle");
  };

  const handleSave = async () => {
    if (!editingPage) return;
    if (isCreatingSection && !editingPage.section_key.trim()) {
      toast({ title: "Section key required", description: "Please provide a section key before saving.", variant: "destructive" });
      return;
    }
    const savedContent = editContent;
    try {
      refuseWhileOffline("change");
      setSaveState("saving");
      let savedId = editingPage.id;

      if (isCreatingSection) {
        const { data, error } = await supabase
          .from("page_content")
          .insert({
            page_slug: editingPage.page_slug,
            section_key: editingPage.section_key.trim(),
            page_name: editingPage.page_name,
            section_name: editingPage.section_name,
            content_type: "json",
            content: savedContent,
            is_published: editingPage.is_published,
            order: editingPage.order,
            updated_at: new Date().toISOString(),
          })
          .select()
          .single();
        if (error) throw error;
        savedId = (data as any)?.id ?? savedId;
      } else {
        const { error } = await supabase
          .from("page_content")
          .update({
            content: savedContent,
            section_name: editingPage.section_name,
            is_published: editingPage.is_published,
            updated_at: new Date().toISOString(),
          })
          .eq("id", editingPage.id);
        if (error) throw error;
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["page-section", editingPage.page_slug, editingPage.section_key] }),
        queryClient.invalidateQueries({ queryKey: ["page-content", editingPage.page_slug] }),
      ]);

      await fetchPages();
      setIsCreatingSection(false);
      setSelectedSectionId(savedId);
      // The saved content becomes the guard's baseline, or the editor keeps reporting
      // changes that are already written.
      setEditingPage((prev) => (prev ? { ...prev, id: savedId, content: savedContent } : prev));
      setSaveState("saved");
      setLastSavedAt(new Date());
      setTimeout(() => setSaveState("idle"), 800);
      toast({ title: "Saved", description: "Content updated successfully." });
    } catch (error) {
      console.error("Error saving page:", error);
      setSaveState("error");
      setTimeout(() => setSaveState("idle"), 1200);
      // One insert or update, so a refusal saved nothing.
      const keyTaken = isCreatingSection && (error as { code?: string })?.code === "23505";
      showFailureToast({
        title: isCreatingSection ? "Couldn't create the section" : "Couldn't save the section",
        error: keyTaken ? new FailureWithCause("This page already has a section with that key. Pick another key, then save.", error) : error,
        unchanged: "Nothing was saved.",
        next: FAILURE_NEXT_EDITOR_KEPT,
      });
    }
  };

  const hasSelection = !!editingPage && editContent !== null && editContent !== undefined;

  const utilityBtn = "rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none";

  return (
    <UnsavedGuardProvider>
    {/* Baseline is the row as loaded; `editContent` is the live draft. */}
    <ContentGuardRegistration
      sectionName={editingPage?.section_name || editingPage?.section_key || "this section"}
      pageName={editingPage?.page_name || editingPage?.page_slug}
      baseline={editingPage?.content ?? null}
      current={editContent}
      save={handleSave}
      enabled={hasSelection}
    />
    <div className="space-y-4">
      <UnsavedChangesDialog {...dialogProps} />
      <AdminPageHeader
        title="PAGE CONTENT"
        subtitle="Select a page, pick a section, and edit its content with a live preview."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <SaveStatePill state={saveState} lastSavedAt={lastSavedAt} />
            <button
              type="button"
              className={utilityBtn}
              onClick={() => navigate("/admin/content/homepage")}
              data-help="pages-home-editor"
              aria-label="Go to Homepage Editor"
              title="Homepage has its own editor"
            >
              <Home className="w-4 h-4 text-foreground" />
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={!hasSelection || saveState === "saving"}
              data-help="pages-save"
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
            >
              {saveState === "saving" ? <Loader2 className="w-4 h-4 animate-spin" /> : saveState === "saved" ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
              {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved!" : "Save Changes"}
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-4 items-start">
        {/*  Left rail: pages → sections  */}
        <aside
          data-help="pages-rail"
          className="rounded-2xl border border-border bg-card/40 p-3 lg:sticky lg:top-4 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto
            [&::-webkit-scrollbar]:w-1.5
            [&::-webkit-scrollbar-track]:bg-transparent
            [&::-webkit-scrollbar-thumb]:bg-sage/40
            [&::-webkit-scrollbar-thumb]:rounded-full
            [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
          style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}
        >
          <div className="px-1.5 pt-1 pb-3">
            <div className="flex items-center gap-2">
              <span className="h-3 w-1 rounded-full bg-accent" />
              <h2 className="text-xs font-black uppercase tracking-[0.14em] text-foreground">Pages</h2>
            </div>
            <p className="text-[11px] leading-relaxed text-muted-foreground mt-1.5">
              Pick a page, then a section to edit. The homepage has its own editor.
            </p>
            <div className="relative mt-2.5">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
              <Input
                data-help="pages-search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search pages…"
                className="pl-9 h-9 rounded-xl bg-card border-border focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:border-accent"
              />
            </div>
          </div>

          {loadFailed(pagesLoad) ? (
            <AdminLoadFailed title="Couldn't load the pages" queries={[pagesLoad]} />
          ) : loading ? (
            <div className="space-y-1.5">
              {[1, 2, 3, 4, 5].map((i) => <div key={i} className="h-12 rounded-xl bg-muted/30 animate-pulse" />)}
              <AdminSlowLine />
            </div>
          ) : (
            <div data-help="pages-page-list" className="space-y-1.5">
              {filteredPageGroups.map((group) => {
                const Icon = group.icon;
                const isOpen = selectedSlug === group.slug;
                return (
                  <div key={group.slug}>
                    <button
                      type="button"
                      onClick={() => guard(() => selectPage(group.slug))}
                      data-help="pages-page"
                      data-help-current={isOpen ? "" : undefined}
                      className={cn(
                        "w-full flex items-center gap-2.5 rounded-xl border px-2.5 py-2.5 text-left transition-colors",
                        isOpen ? "border-accent/60 bg-accent/5" : "border-border bg-card hover:border-accent/40"
                      )}
                    >
                      <div className={cn("rounded-lg p-2 shrink-0", isOpen ? "bg-accent/15" : "bg-muted/50")}>
                        <Icon className={cn("w-4 h-4", isOpen ? "text-accent" : "text-foreground/70")} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold truncate">{group.label}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {group.sections.length} section{group.sections.length === 1 ? "" : "s"}
                        </p>
                      </div>
                      <ChevronRight className={cn("w-4 h-4 text-muted-foreground/60 transition-transform", isOpen && "rotate-90")} />
                    </button>

                    {isOpen && (
                      <div data-help="pages-section-list" className="ml-4 pl-2 border-l border-border/60 space-y-1 mt-1 mb-1.5">
                        {group.sections.map((section) => {
                          const isActive = selectedSectionId === section.id;
                          return (
                            <button
                              key={section.id}
                              type="button"
                              onClick={() => guard(() => selectSection(section))}
                              data-help="pages-section"
                              data-help-current={isActive ? "" : undefined}
                              className={cn(
                                "w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-left transition-colors",
                                isActive ? "bg-accent/10 text-foreground" : "hover:bg-muted/40"
                              )}
                            >
                              <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", section.__virtual ? "bg-muted-foreground/40" : section.is_published ? "bg-accent" : "bg-muted-foreground/40")} />
                              <span className="flex-1 min-w-0 truncate text-sm">
                                {section.section_name || humanLabel(section.section_key)}
                              </span>
                              {section.__virtual && (
                                <span className="rounded bg-muted px-1 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-muted-foreground shrink-0">
                                  New
                                </span>
                              )}
                            </button>
                          );
                        })}
                        {group.sections.length === 0 && (
                          <p className="px-2.5 py-1.5 text-[11px] text-muted-foreground/60 italic">No sections yet.</p>
                        )}
                        <button
                          type="button"
                          onClick={() => openCreateSection(group.slug)}
                          data-help="pages-add-section"
                          className="w-full inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-accent hover:bg-accent/10 transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add Section
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
              {filteredPageGroups.length === 0 && (
                <p className="px-2.5 py-6 text-center text-sm text-muted-foreground">No pages matched your search.</p>
              )}
            </div>
          )}
        </aside>

        {/*  Right editor pane  */}
        <section className="rounded-2xl border border-border bg-card/40 overflow-hidden">
          {hasSelection ? (
            <>
              <div data-help="pages-section-head" className="px-5 pt-5 pb-4 border-b border-border/60">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground/60">
                      {isCreatingSection ? "New Section" : "Page Section"}
                    </p>
                    <div className="flex items-center gap-2.5 mt-1.5">
                      <h1 className="text-2xl font-black tracking-tight text-foreground">
                        {editingPage?.section_name || humanLabel(editingPage?.section_key || "") || "Untitled Section"}
                      </h1>
                      <StatusPill published={editingPage?.is_published ?? true} />
                    </div>
                    <p className="text-sm text-muted-foreground mt-1.5">
                      {PAGE_LABELS[editingPage!.page_slug] || humanLabel(editingPage!.page_slug)} page
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-2 shrink-0">
                    <span className="font-mono text-[11px] text-muted-foreground/50">
                      page_content · {editingPage!.page_slug}{editingPage!.section_key ? ` · ${editingPage!.section_key}` : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() => window.open(routeForSlug(editingPage!.page_slug), "_blank")}
                      data-help="pages-open-live"
                      className="rounded-xl bg-card border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:border-accent/50 transition-colors inline-flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />Open live page
                    </button>
                  </div>
                </div>
              </div>

              <InlineEditContext.Provider value={{ activeField, setActiveField }}>
              {/* Preview is keyed by slug only - switching sections within a page
                  reuses it (no animation replay); only changing pages or hitting
                  Refresh remounts it. */}
              <div className="px-5 pt-5">
                <PagePreview key={editingPage!.page_slug} slug={editingPage!.page_slug} activeSectionKey={editingPage!.section_key} />
              </div>
              <div
                key={editingPage!.id || `new-${editingPage!.page_slug}`}
                className="px-5 pb-5
                  [&_input]:rounded-xl [&_input]:bg-card [&_input]:border-border [&_input]:transition-colors
                  [&_input:focus-visible]:ring-0 [&_input:focus-visible]:ring-offset-0 [&_input:focus-visible]:border-accent [&_input:focus-visible]:bg-accent/5
                  [&_textarea]:rounded-xl [&_textarea]:bg-card [&_textarea]:border-border [&_textarea]:transition-colors
                  [&_textarea:focus-visible]:ring-0 [&_textarea:focus-visible]:ring-offset-0 [&_textarea:focus-visible]:border-accent [&_textarea:focus-visible]:bg-accent/5"
              >
                <div data-help="pages-settings" className="rounded-xl bg-card border border-border p-4 space-y-4 mb-5">
                  <p className={LBL}>Section settings</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label className={LBL}>Section Name</Label>
                      <Input
                        value={editingPage?.section_name || ""}
                        onChange={(e) => setEditingPage((prev) => prev ? { ...prev, section_name: e.target.value } : null)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className={LBL}>Section Key</Label>
                      <Input
                        value={editingPage?.section_key || ""}
                        disabled={!isCreatingSection}
                        onChange={(e) => setEditingPage((prev) => prev ? { ...prev, section_key: e.target.value } : null)}
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-3 rounded-xl bg-background border border-border/60 px-4 py-3">
                    <Switch
                      data-help="pages-published"
                      checked={editingPage?.is_published ?? true}
                      onCheckedChange={(checked) => setEditingPage((prev) => prev ? { ...prev, is_published: checked } : null)}
                    />
                    <div>
                      <p className="text-sm font-semibold">Published</p>
                      <p className="text-xs text-muted-foreground">Show this section on the live page.</p>
                    </div>
                  </div>
                </div>

                <div data-help="pages-content" className="group/form rounded-xl bg-card border border-border p-4 space-y-4">
                  <p className={LBL}>Content</p>
                  <ResizeTip />
                  <StructuredEditor content={editContent} onChange={setEditContent} sectionKey={editingPage?.section_key} slug={editingPage?.page_slug} />
                </div>

                <div className="flex items-center justify-between gap-3 mt-6 pt-4 border-t border-border/60">
                  <p className="text-xs text-muted-foreground">Changes apply to the live page on save.</p>
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saveState === "saving"}
                    data-help="pages-bottom-save"
                    className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
                  >
                    {saveState === "saving" ? <Loader2 className="w-4 h-4 animate-spin" /> : saveState === "saved" ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
                    {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved!" : "Save Changes"}
                  </button>
                </div>
              </div>
              </InlineEditContext.Provider>
            </>
          ) : (
            <div data-help="pages-empty" className="flex flex-col items-center justify-center text-center px-6 py-24 gap-3">
              <div className="rounded-2xl bg-muted/40 p-4">
                <FileText className="w-7 h-7 text-muted-foreground" />
              </div>
              <p className="text-base font-semibold text-foreground">Select a section to edit</p>
              <p className="text-sm text-muted-foreground max-w-sm">
                Choose a page from the left, then pick one of its sections. A live preview of the page appears here while you edit.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
    </UnsavedGuardProvider>
  );
}
