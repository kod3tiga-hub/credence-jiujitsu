import { SPECIAL_CLASS_TAG_CLS } from "@/lib/specialClasses";
import { useState, useEffect, useCallback, useId, useRef, useContext, createContext, lazy, Suspense, Component, type ReactNode } from "react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { useNavigate } from "react-router-dom";
import { useClasses, useHomepageSection } from "@/hooks/useContent";
import { CmsPreviewProvider } from "@/contexts/CmsPreviewContext";
import UnsavedChangesDialog from "@/components/admin/UnsavedChangesDialog";
import { useUnsavedGuardHost, useRegisterContentGuard } from "@/components/admin/useUnsavedGuard";
import { humanizeKey } from "@/lib/contentDiff";
import { QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed, type LoadSource } from "@/lib/recoveryHelp";
import { FailureWithCause } from "@/lib/failureMessage";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ResizableTextarea, ResizeTip } from "@/components/admin/ResizableTextarea";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { FAILURE_NEXT_EDITOR_KEPT, refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import { refuseWhileOffline } from "@/lib/offline";
import { useConfirm } from "@/components/shared/ConfirmDialogProvider";
import { applyInlineEdit } from "@/lib/cmsInlineEdit";
import { Switch } from "@/components/ui/switch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import {
  Save, ExternalLink, Plus, Trash2, Check, Loader2,
  Sparkles, Users, MousePointerClick, MapPin, PanelBottom,
  Menu, BookOpen, UserCheck, Calendar, Image, MessageSquare,
  CreditCard, HelpCircle, GripVertical, Navigation, ChevronDown, Undo2, Redo2, ChevronsUpDown, X, Trophy,
  Eye, Lock, RefreshCw, Handshake, Newspaper,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { COMING_UP_SECTION_FALLBACKS, COMMUNITY_MAX_TAGS, COMMUNITY_SECTION_FALLBACKS, FOOTER_WORK_WITH_US_LINK, WORK_WITH_US_MAX_STATS, WORK_WITH_US_PATH, WORK_WITH_US_SECTION_FALLBACKS, CTA_SECTION_FALLBACKS, FOOTER_LEGAL_LINKS, FOOTER_SECTION_FALLBACKS, HEADER_SECTION_FALLBACKS, HERO_SECTION_FALLBACKS, LOCATION_SECTION_FALLBACKS, PRICING_BADGE_FALLBACK, SECTION_ITEM_LIMITS, SECTION_LINK_FALLBACKS, SPECIAL_CLASSES_SECTION_FALLBACKS, isClassesMenuItem, isRemovedNavItem, isShownFooterLink } from "@/lib/homepageSectionFallbacks";
import {
  getHomepagePreviewGeometry,
  HOMEPAGE_PREVIEW_DESIGN_WIDTH,
} from "@/lib/homepagePreview";
import { getOptimizedImageUrl } from "@/lib/imageDelivery";
import CardArrangeGrid from "@/components/admin/content/CardArrangeGrid";
import { formatRowLayout, moveInArray, normalizeRowLayout, resolveRowLayout } from "@/lib/cardRowLayout";
import { FORM_LABEL_CLS } from "@/lib/formStyles";
import { useAuthContext } from "@/contexts/AuthContext";
import { canAccessAdminPath } from "@/lib/adminAccess";
import { useSpecialClasses } from "@/hooks/useSpecialClasses";
import { formatDate } from "@/lib/format";
import PageImageUpload from "@/components/admin/content/PageImageUpload";
import { mergeSectionOrder } from "@/lib/homepageSectionOrder";

// Shares the currently-focused field key between the form inputs and the live
// preview, so focusing one highlights the matching part of the other.
const InlineEditContext = createContext<{
  activeField: string | null;
  setActiveField: (field: string | null) => void;
}>({ activeField: null, setActiveField: () => {} });

function useInlineEdit() {
  return useContext(InlineEditContext);
}

// Props bridging a form input ↔ its preview node: focus highlight + active ring.
function useFieldLink(field: string) {
  const { activeField, setActiveField } = useInlineEdit();
  return {
    isActive: activeField === field,
    fieldProps: {
      "data-field": field,
      onFocus: () => setActiveField(field),
      onBlur: () => setActiveField(null),
    },
  };
}

// A labeled input linked to its preview node - highlights both when focused.
// Pass `field` matching the `data-cms-field` anchor in the section component.
function FieldInput({
  field, label, value, onChange, placeholder, type,
}: {
  field: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
}) {
  const { isActive, fieldProps } = useFieldLink(field);
  return (
    <div className="space-y-1.5">
      <Label className="text-sm font-medium">{label}</Label>
      <Input
        {...fieldProps}
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={cn(isActive && "!border-accent ring-2 ring-accent/40")}
      />
    </div>
  );
}

function FieldTextarea({
  field, label, value, onChange, rows = 3, placeholder,
}: {
  field: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  placeholder?: string;
}) {
  const { isActive, fieldProps } = useFieldLink(field);
  return (
    <div className="space-y-1.5">
      <Label className="text-sm font-medium">{label}</Label>
      <ResizableTextarea
        {...fieldProps}
        rows={rows}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={cn(isActive && "!border-accent ring-2 ring-accent/40")}
      />
    </div>
  );
}

function useSection(sectionKey: string) {
  const [data, setData] = useState<Record<string, any> | null>(null);
  const [loading, setLoading] = useState(true);
  const [dirty, setDirty] = useState(false);
  // Pristine copy of what was loaded (or last saved). The unsaved-changes dialog
  // diffs against this to show the admin exactly what they would lose.
  const baselineRef = useRef<Record<string, any> | null>(null);
  const qc = useQueryClient();

  // A query, so a failed read is a load failure (`SectionLoadState` shows the recovery box) and
  // offline it waits for the connection. Never open the editor on the defaults after a failed
  // read: a save from there would replace the real section.
  // Read once per section; the editor's state is local from here on. The key is per hook instance.
  const instance = useId();
  const sectionQuery = useQuery({
    queryKey: ["admin", "homepage-editor-section", sectionKey, instance],
    queryFn: async () => {
      const { data: row, error } = await supabase
        .from("page_content")
        .select("content")
        .eq("page_slug", "homepage")
        .eq("section_key", sectionKey)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      const content = (row?.content as Record<string, any>) || {};
      const loaded = {
        ...content,
        is_enabled: content?.is_enabled !== false,
      };
      baselineRef.current = JSON.parse(JSON.stringify(loaded));
      setData(loaded);
      setLoading(false);
      return true;
    },
    staleTime: Infinity,
    gcTime: 0,
  });

  // Mirror live edits into the React Query cache the public components read, so
  // the preview updates as you type (without waiting for a save).
  useEffect(() => {
    if (data) {
      qc.setQueryData(["page-section", "homepage", sectionKey], data);
    }
  }, [data, qc, sectionKey]);

  // Apply inline edits committed from the preview (dispatched on blur).
  // Paths may be flat ("heading") or dotted list paths - "nav_links.2.label"
  // (header nav), "highlight_tags.0" (string list), "stats.1.value".
  useEffect(() => {
    const onInlineEdit = (event: Event) => {
      const detail = (event as CustomEvent<{ sectionKey: string; field: string; value: string }>).detail;
      if (!detail || detail.sectionKey !== sectionKey) return;
      setData((prev) => applyInlineEdit(prev || {}, detail.field, detail.value));
      setDirty(true);
    };
    window.addEventListener("homepage-inline-edit", onInlineEdit as EventListener);
    return () => window.removeEventListener("homepage-inline-edit", onInlineEdit as EventListener);
  }, [sectionKey]);

  const update = useCallback((key: string, value: any) => {
    setData((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  }, []);

  const setAll = useCallback((val: Record<string, any>) => {
    setData(val);
    setDirty(true);
  }, []);

  // Save handler, assigned by the owning editor after it defines one. Held in a
  // ref because every section editor early-returns while loading - a hook placed
  // after that return would break the Rules of Hooks, so registration happens
  // here (always the first call in the component) and the editor only assigns.
  const saveRef = useRef<null | (() => Promise<void> | void)>(null);

  useRegisterContentGuard({
    sectionName: SECTIONS.find((x) => x.key === sectionKey)?.label ?? humanizeKey(sectionKey),
    baseline: baselineRef.current,
    current: data,
    save: () => saveRef.current?.(),
    enabled: !loading && !!data,
  });

  /** Adopt the current content as the new pristine baseline (call after a save). */
  const markSaved = useCallback(() => {
    setData((prev) => {
      baselineRef.current = prev ? JSON.parse(JSON.stringify(prev)) : null;
      return prev;
    });
    setDirty(false);
  }, []);

  return { data, loading, dirty, update, setAll, setDirty, baselineRef, markSaved, saveRef, sectionQuery };
}

/** What a section editor shows before its content is there: the loader, or the recovery box when the read failed. */
function SectionLoadState({ query }: { query: LoadSource }) {
  if (loadFailed(query)) return <AdminLoadFailed title="Couldn't load this section" queries={[query]} />;
  return (
    <div className="space-y-2">
      <p className="text-muted-foreground">Loading...</p>
      <AdminSlowLine />
    </div>
  );
}

async function saveSection(sectionKey: string, content: Record<string, any>) {
  refuseWhileOffline("change"); // nothing is sent offline; the editor keeps what was typed
  const payload = {
    page_slug: "homepage",
    section_key: sectionKey,
    content: content as any,
    is_published: true,
    updated_at: new Date().toISOString(),
  };

  const { error } = await supabase
    .from("page_content")
    .upsert(payload, { onConflict: "page_slug,section_key" });
  if (error) throw error;
}

/** A section save that failed: one upsert, so a refusal saved nothing. */
function showSectionSaveFailure(error: unknown) {
  showFailureToast({
    title: "Couldn't save the section",
    error,
    unchanged: "Nothing was saved.",
    next: FAILURE_NEXT_EDITOR_KEPT,
  });
}

async function refreshHomepageSectionCache(qc: QueryClient, sectionKey: string) {
  await Promise.all([
    qc.invalidateQueries({ queryKey: ["page-section", "homepage", sectionKey] }),
    qc.invalidateQueries({ queryKey: ["page-content", "homepage"] }),
    qc.refetchQueries({ queryKey: ["page-section", "homepage", sectionKey], type: "active" }),
  ]);
}

function SaveButton({ onClick, disabled, sectionKey }: { onClick: () => Promise<void>; disabled: boolean; sectionKey: string }) {
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");

  const emitState = (nextState: "idle" | "saving" | "saved" | "error") => {
    window.dispatchEvent(
      new CustomEvent("homepage-save-state", {
        detail: { sectionKey, state: nextState },
      })
    );
  };

  const handleClick = async () => {
    setState("saving");
    emitState("saving");
    try {
      await onClick();
      setState("saved");
      emitState("saved");
      setTimeout(() => {
        setState("idle");
        emitState("idle");
      }, 400);
    } catch {
      setState("idle");
      emitState("error");
    }
  };

  return (
    <Button
      data-homepage-save-trigger="true"
      onClick={handleClick}
      disabled={disabled || state === "saving"}
      className="bg-accent text-white px-4 py-2 rounded-md text-sm font-medium flex items-center gap-2 hover:bg-accent/90 transition-colors duration-150"
    >
      {state === "saving" && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
      {state === "saved" && <Check className="w-4 h-4 mr-2" />}
      {state === "idle" && <Save className="w-4 h-4 mr-2" />}
      {state === "saving" ? "Saving..." : state === "saved" ? "Saved!" : "Save Changes"}
    </Button>
  );
}

function SectionVisibilityToggle({
  enabled,
  onChange,
}: {
  enabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div data-help="homepage-visibility" className="flex items-center gap-3 rounded-xl bg-card border border-border px-4 py-3">
      <div className="rounded-lg bg-muted/40 p-2 shrink-0">
        <Eye className="w-4 h-4 text-muted-foreground" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold">
          {enabled ? "Section is visible on the homepage." : "Section is hidden from the homepage."}
        </p>
        <p className="text-xs text-muted-foreground">
          Toggle to publish or unpublish without losing content. The frontend cache refreshes on save.
        </p>
      </div>
      <Switch checked={enabled} onCheckedChange={onChange} />
    </div>
  );
}

const SECTIONS = [
  { key: "header", label: "Header / Nav", icon: Navigation },
  { key: "hero", label: "Hero", icon: Sparkles },
  { key: "community", label: "Community", icon: Users },
  { key: "schedule", label: "Schedule", icon: Calendar },
  { key: "coming_up", label: "Coming Up", icon: Newspaper },
  { key: "special_classes", label: "Special Classes", icon: Trophy },
  { key: "gallery", label: "Gallery", icon: Image },
  { key: "classes", label: "Classes", icon: BookOpen },
  { key: "coaches", label: "Coaches", icon: UserCheck },
  { key: "testimonials", label: "Testimonials", icon: MessageSquare },
  { key: "pricing", label: "Pricing", icon: CreditCard },
  { key: "faq", label: "FAQ", icon: HelpCircle },
  { key: "cta", label: "CTA", icon: MousePointerClick },
  { key: "location", label: "Location", icon: MapPin },
  { key: "work_with_us", label: "Work With Us", icon: Handshake },
  { key: "footer", label: "Footer", icon: PanelBottom },
];

const SECTION_KEYS = SECTIONS.map((section) => section.key);
const LOCKED_SECTION_KEYS = new Set(["header", "footer"]);

const sectionDescriptions: Record<string, string> = {
  hero: "Controls the first section visitors see - the main headline, subtitle, and call-to-action buttons",
  community: "The about/community section - heading, body text, and image",
  schedule: "The schedule preview section - heading and description text only. Actual schedule managed in Classes",
  coming_up: "A carousel of upcoming events, competitions and special classes, then the latest news — the cards come from News & Events",
  special_classes: "The section that announces special classes — the events themselves are created in the Schedule",
  gallery: "The gallery section heading - photos managed in Gallery",
  classes: "The classes section heading - individual classes managed in Classes",
  coaches: "The coaches section heading - coach profiles managed in Coaches",
  testimonials: "Google review screenshots section - heading text only; the screenshots are chosen in Testimonials",
  pricing: "Membership pricing section heading - plans managed in Memberships",
  faq: "FAQ section heading - questions managed in FAQs",
  cta: "The call-to-action section near the bottom of the page",
  location: "Gym location section - address, map, and contact info",
  work_with_us: "Teaser for sponsors and partners, with a button to the Work With Us page",
  footer: "Footer content - links, contact details, social media",
  header: "Header navigation - nav links and social icons",
};

const externallyManagedSectionPreviews: Record<string, string> = {
  schedule: "Managed in Classes/Schedule",
  gallery: "Managed in Gallery",
  classes: "Managed in Classes",
  coaches: "Managed in Coaches",
  testimonials: "Managed in Testimonials",
  pricing: "Managed in Memberships",
  faq: "Managed in FAQs",
};

const defaultBackedSectionPreviews: Record<string, string> = {
  header: "Content configured",
  special_classes: "Content configured",
  coming_up: "Content configured",
  hero: "Content configured",
  community: "Content configured",
  cta: "Content configured",
  location: "Content configured",
  work_with_us: "Content configured",
  footer: "Content configured",
};

function extractSectionPreview(content: any): string | null {
  if (!content || typeof content !== "object") return null;
  const order = ["title", "heading", "heading_line_1", "badge_text", "subtitle"];
  for (const key of order) {
    const value = content[key];
    if (typeof value === "string" && value.trim()) {
      return value.length > 60 ? `${value.slice(0, 60)}...` : value;
    }
  }
  return null;
}

type PickerOption = {
  id: string;
  label: string;
  meta?: string;
  /** Thumbnail used by the drag-and-drop card arranger. */
  image?: string | null;
  inactive?: boolean;
};

function SearchableMultiSelect({
  label,
  placeholder,
  options,
  selected,
  onChange,
}: {
  label: string;
  placeholder: string;
  options: PickerOption[];
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  // Only active options count as selectable - a selected id that becomes inactive is
  // pruned from the selection automatically (the effect below calls onChange).
  const optionIdSet = new Set(options.filter((opt) => !opt.inactive).map((opt) => opt.id));

  // Selection order is meaningful - it is the order the cards render in (and what
  // the card arranger drags around), so it is preserved as-is, never re-sorted.
  const normalizeSelected = useCallback(
    (ids: string[]) => ids.filter((id) => optionIdSet.has(id)),
    [optionIdSet],
  );

  const validSelected = normalizeSelected(selected);

  const selectedOptions = validSelected
    .map((id) => options.find((opt) => opt.id === id))
    .filter(Boolean) as PickerOption[];

  useEffect(() => {
    // No options yet = still loading: pruning against an empty list would wipe the
    // whole selection (and mark the tab dirty) before the real list arrives.
    if (options.length === 0) return;
    const changed =
      validSelected.length !== selected.length ||
      validSelected.some((id, index) => id !== selected[index]);
    if (changed) {
      onChange(validSelected);
    }
  }, [options.length, validSelected, selected, onChange]);

  const toggleItem = (id: string) => {
    if (validSelected.includes(id)) {
      onChange(validSelected.filter((x) => x !== id));
      return;
    }
    onChange(normalizeSelected([...validSelected, id]));
  };

  return (
    <div data-help="homepage-selection" className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label className={FORM_LABEL_CLS}>{label}</Label>
        {selectedOptions.length > 0 && (
          <span className="font-mono text-[11px] text-muted-foreground/60">{selectedOptions.length} selected</span>
        )}
      </div>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="w-full flex items-center justify-between rounded-xl bg-card border border-border px-3 py-2 text-sm hover:border-accent/50 data-[state=open]:border-accent data-[state=open]:bg-accent/5 transition-colors"
          >
            <span className={cn("truncate text-left", selectedOptions.length === 0 && "text-muted-foreground")}>
              {selectedOptions.length > 0 ? `${selectedOptions.length} selected` : placeholder}
            </span>
            <ChevronsUpDown className="w-4 h-4 opacity-60 shrink-0" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-[min(420px,calc(100vw-2rem))] p-0 rounded-xl" align="start">
          <Command>
            <CommandInput placeholder={`Search ${label.toLowerCase()}...`} />
            <CommandList>
              <CommandEmpty>No results found.</CommandEmpty>
              <CommandGroup>
                {options.map((option) => {
                  const isInactive = !!option.inactive;
                  const checked = !isInactive && validSelected.includes(option.id);
                  const position = validSelected.indexOf(option.id);
                  return (
                    <CommandItem
                      key={option.id}
                      value={`${option.label} ${option.meta || ""}`}
                      onSelect={() => { if (!isInactive) toggleItem(option.id); }}
                      disabled={isInactive}
                      className={cn("flex items-center gap-2.5 py-2", isInactive && "opacity-45")}
                    >
                      <Checkbox checked={checked} disabled={isInactive} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm leading-tight truncate">{option.label}</p>
                        {(option.meta || isInactive) ? (
                          <p className="text-xs text-muted-foreground truncate">
                            {option.meta}{isInactive ? `${option.meta ? " · " : ""}Inactive` : ""}
                          </p>
                        ) : null}
                      </div>
                      {checked && (
                        <span className="font-mono text-[11px] font-semibold text-accent shrink-0">
                          {String(position + 1).padStart(2, "0")}
                        </span>
                      )}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {selectedOptions.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {selectedOptions.map((option, index) => (
            <span
              key={option.id}
              className="inline-flex items-center gap-1.5 rounded-lg bg-card border border-border/60 pl-1.5 pr-2 py-1 text-sm"
            >
              <span className="font-mono text-[10px] font-semibold text-accent">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="max-w-[200px] truncate">{option.label}</span>
              <button
                type="button"
                className="rounded p-0.5 text-destructive/70 hover:bg-destructive/10 hover:text-destructive transition-colors"
                onClick={() => toggleItem(option.id)}
                aria-label={`Remove ${option.label}`}
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function usePickerOptions(source: "coaches" | "testimonials" | "gallery" | "faqs" | "classes" | "pricing") {
  return useQuery({
    queryKey: ["homepage-editor-picker-options", source],
    queryFn: async (): Promise<PickerOption[]> => {
      if (source === "coaches") {
        const { data, error } = await supabase
          .from("coaches")
          .select("id, full_name, name, belt_rank, profile_image, photo_url")
          .eq("is_active", true)
          .order("order", { ascending: true });
        if (error) throw error;
        return (data || []).map((row: any) => ({
          id: row.id,
          label: row.full_name || row.name,
          meta: row.belt_rank || undefined,
          image: row.profile_image || row.photo_url || null,
        }));
      }

      if (source === "testimonials") {
        const { data, error } = await supabase
          .from("testimonials")
          .select("id, author_name, class_type, source")
          .eq("is_published", true)
          .order("display_order", { ascending: true });
        if (error) throw error;
        return (data || []).map((row: any) => ({
          id: row.id,
          label: row.author_name,
          meta:
            row.source === "google_uploaded"
              ? "Google uploaded"
              : row.class_type || "App member",
        }));
      }

      if (source === "gallery") {
        const { data, error } = await supabase
          .from("gallery")
          .select("id, title, category, image_url, thumbnail_url")
          .eq("is_published", true)
          .order("display_order", { ascending: true });
        if (error) throw error;
        return (data || []).map((row: any) => ({
          id: row.id,
          label: row.title || "Untitled Image",
          meta: row.category || undefined,
          image: row.thumbnail_url || row.image_url || null,
        }));
      }

      if (source === "faqs") {
        const { data, error } = await supabase
          .from("faqs")
          .select("id, question, category")
          .eq("is_published", true)
          .order("display_order", { ascending: true });
        if (error) throw error;
        return (data || []).map((row: any) => ({
          id: row.id,
          label: row.question,
          meta: row.category || undefined,
        }));
      }

      if (source === "classes") {
        const { data, error } = await supabase
          .from("classes")
          .select("id, name, category, skill_level, image_url")
          .eq("is_active", true)
          .order("order", { ascending: true });
        if (error) throw error;
        return (data || []).map((row: any) => ({
          id: row.id,
          label: row.name,
          meta: row.category || row.skill_level || undefined,
          image: row.image_url || null,
        }));
      }

      // Include inactive plans so they show "shadowed" in the picker; deactivating a plan
      // auto-clears its tick (see SearchableMultiSelect - inactive ids aren't selectable).
      const { data, error } = await supabase
        .from("membership_plans")
        .select("id, name, target_audience, access_track, is_active")
        .order("order", { ascending: true });
      if (error) throw error;
      return (data || []).map((row: any) => ({
        id: row.id,
        label: row.name,
        meta: row.access_track
          ? `${row.target_audience || "adult"} · ${row.access_track}`
          : (row.target_audience || undefined),
        inactive: !row.is_active,
      }));
    },
  });
}

function ManagedSectionTab({
  sectionKey,
  selectedIdsKey,
  optionsSource,
  limitLabel = "Max items on homepage",
  showLimit = true,
  defaults = {},
  showCtaFields = true,
  showNoteText = false,
  noteTextLabel = "Footnote Text",
  managePath,
  manageText,
  arrangeable = false,
  arrangeFallbackCols = 3,
  arrangeLabel = "Card Layout",
  phoneNote,
}: {
  sectionKey: string;
  selectedIdsKey?: string;
  optionsSource?: "coaches" | "testimonials" | "gallery" | "faqs" | "classes" | "pricing";
  limitLabel?: string;
  showLimit?: boolean;
  defaults?: Record<string, any>;
  showCtaFields?: boolean;
  showNoteText?: boolean;
  noteTextLabel?: string;
  managePath?: string;
  manageText?: string;
  /** Renders the drag-and-drop card arranger + per-row column editor. */
  arrangeable?: boolean;
  arrangeFallbackCols?: number;
  arrangeLabel?: string;
  /** What the phone layout shows of this section (the form fields are the desktop copy). */
  phoneNote?: string;
}) {
  const { data, loading, dirty, update, setDirty, baselineRef, markSaved, saveRef, sectionQuery } = useSection(sectionKey);
  const { toast } = useToast();
  const qc = useQueryClient();
  const picker = usePickerOptions(optionsSource || "coaches");
  // Assigned further down (after the card list is derived) - held in a ref because
  // this component early-returns while loading, so the listener has to be
  // registered before that return. Same pattern as `saveRef`.
  const previewReorderRef = useRef<(fromId: string, toId: string) => void>(() => {});

  // Drops made directly on the cards in the live preview arrive as a window event.
  useEffect(() => {
    if (!arrangeable) return;
    const onPreviewReorder = (event: Event) => {
      const detail = (event as CustomEvent<{ sectionKey: string; fromId: string; toId: string }>).detail;
      if (!detail || detail.sectionKey !== sectionKey) return;
      previewReorderRef.current?.(detail.fromId, detail.toId);
    };
    window.addEventListener("homepage-card-reorder", onPreviewReorder as EventListener);
    return () => window.removeEventListener("homepage-card-reorder", onPreviewReorder as EventListener);
  }, [arrangeable, sectionKey]);

  useEffect(() => {
    if (loading || !data) return;

    const patch: Record<string, any> = {};
    // Only a value that was never set: a field the admin cleared stays cleared.
    const shouldFill = (value: unknown) => value === null || value === undefined;

    if (shouldFill(data.badge_text) && typeof defaults.badge_text === "string") {
      patch.badge_text = defaults.badge_text;
    }
    if (shouldFill(data.heading) && typeof defaults.heading === "string") {
      patch.heading = defaults.heading;
    }
    if (shouldFill(data.heading_accent) && typeof defaults.heading_accent === "string") {
      patch.heading_accent = defaults.heading_accent;
    }
    if (shouldFill(data.subtitle) && typeof defaults.subtitle === "string") {
      patch.subtitle = defaults.subtitle;
    }
    if (showCtaFields) {
      if (shouldFill(data.cta_text) && typeof defaults.cta_text === "string") {
        patch.cta_text = defaults.cta_text;
      }
      if (shouldFill(data.cta_url) && typeof defaults.cta_url === "string") {
        patch.cta_url = defaults.cta_url;
      }
    }
    if (showNoteText && shouldFill(data.note_text) && typeof defaults.note_text === "string") {
      patch.note_text = defaults.note_text;
    }
    if (typeof data.item_limit !== "number" && typeof defaults.item_limit === "number") {
      patch.item_limit = defaults.item_limit;
    }

    const entries = Object.entries(patch);
    if (entries.length === 0) return;
    entries.forEach(([key, value]) => update(key, value));
  }, [data, defaults, loading, showCtaFields, showNoteText, update]);

  if (loading || !data) return <SectionLoadState query={sectionQuery} />;

  const selectedIds = selectedIdsKey && Array.isArray(data[selectedIdsKey])
    ? (data[selectedIdsKey] as string[])
    : [];
  const optionIds = new Set((picker.data || []).map((opt) => opt.id));
  const selectedIdsSanitized = (picker.data && picker.data.length > 0)
    ? selectedIds.filter((id) => optionIds.has(id))
    : selectedIds;

  const effective = {
    badge_text: data.badge_text ?? defaults.badge_text ?? "",
    heading: data.heading ?? defaults.heading ?? "",
    heading_accent: data.heading_accent ?? defaults.heading_accent ?? "",
    subtitle: data.subtitle ?? defaults.subtitle ?? "",
    item_limit: typeof data.item_limit === "number" ? data.item_limit : defaults.item_limit,
    cta_text: data.cta_text ?? defaults.cta_text ?? "",
    cta_url: data.cta_url ?? defaults.cta_url ?? "",
    note_text: data.note_text ?? defaults.note_text ?? "",
  };

  // The stored layout is only a *shape* - it is rebalanced against the real card
  // count, so 7 classes always render as 7 cards (e.g. 4 + 3), never with an
  // empty slot and never clipped.
  const rowLayout = arrangeable ? normalizeRowLayout(data.row_layout) : null;
  const arrangeLimit = typeof effective.item_limit === "number" && effective.item_limit > 0
    ? effective.item_limit
    : arrangeFallbackCols * 2;
  const optionById = new Map((picker.data || []).map((opt) => [opt.id, opt]));
  // With no explicit selection the section falls back to default ordering - seed
  // the arranger from it so the first drag materialises a concrete order.
  const arrangeIds = selectedIdsSanitized.length > 0
    ? selectedIdsSanitized
    : (picker.data || []).filter((opt) => !opt.inactive).map((opt) => opt.id).slice(0, arrangeLimit);
  const arrangeItems = arrangeIds
    .map((id) => optionById.get(id))
    .filter(Boolean)
    .map((opt) => ({ id: opt!.id, label: opt!.label, image: opt!.image, meta: opt!.meta }));
  const effectiveRowLayout = resolveRowLayout(rowLayout, arrangeItems.length);

  const reorderIds = (next: string[]) => {
    if (selectedIdsKey) update(selectedIdsKey, next);
  };

  // Serves drops coming from the live preview (see LivePreview's card handlers).
  previewReorderRef.current = (fromId: string, toId: string) => {
    const from = arrangeIds.indexOf(fromId);
    const to = arrangeIds.indexOf(toId);
    if (from < 0 || to < 0 || from === to) return;
    reorderIds(moveInArray(arrangeIds, from, to));
  };

  const handleSave = async () => {
    try {
      const normalizedContent = {
        ...data,
        badge_text: effective.badge_text,
        heading: effective.heading,
        heading_accent: effective.heading_accent,
        subtitle: effective.subtitle,
        ...(showLimit ? { item_limit: effective.item_limit ?? null } : {}),
        ...(showCtaFields ? { cta_text: effective.cta_text, cta_url: effective.cta_url } : {}),
        ...(showNoteText ? { note_text: effective.note_text } : {}),
      };

      const contentToSave = selectedIdsKey
        ? { ...normalizedContent, [selectedIdsKey]: selectedIdsSanitized }
        : normalizedContent;

      await saveSection(sectionKey, contentToSave);

      markSaved();
      await refreshHomepageSectionCache(qc, sectionKey);
      toast({ title: "Changes saved!", description: "Homepage updated instantly." });
    } catch (error) {
      showSectionSaveFailure(error);
    }
  };
  saveRef.current = handleSave;

  return (
    <div data-help="homepage-form" className="space-y-5">
      <SectionVisibilityToggle enabled={data.is_enabled !== false} onChange={(checked) => update("is_enabled", checked)} />

      {phoneNote && <p className="text-xs text-muted-foreground">On phones: {phoneNote}</p>}

      <div className="space-y-1.5"><Label className="text-sm font-medium">Label Above Heading</Label><Input value={effective.badge_text} onChange={(e) => update("badge_text", e.target.value)} placeholder={sectionKey === "pricing" ? PRICING_BADGE_FALLBACK : "Leave empty to show no label"} /></div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5"><Label className="text-sm font-medium">Heading</Label><Input value={effective.heading} onChange={(e) => update("heading", e.target.value)} /></div>
        <div className="space-y-1.5"><Label className="text-sm font-medium">Heading Accent (green)</Label><Input value={effective.heading_accent} onChange={(e) => update("heading_accent", e.target.value)} /></div>
      </div>
      <div className="space-y-1.5"><Label className="text-sm font-medium">Text Under the Heading</Label><ResizableTextarea value={effective.subtitle} onChange={(e) => update("subtitle", e.target.value)} rows={3} placeholder="Leave empty to show no text" /></div>

      {showLimit && (
        <div className="space-y-1.5">
          <Label className="text-sm font-medium">{limitLabel}</Label>
          <Input
            type="number"
            min={1}
            value={typeof effective.item_limit === "number" && effective.item_limit > 0 ? effective.item_limit : ""}
            onChange={(e) => update("item_limit", e.target.value === "" ? null : Number(e.target.value))}
            placeholder={SECTION_ITEM_LIMITS[sectionKey] ? `Empty = ${SECTION_ITEM_LIMITS[sectionKey]}` : "Empty = all"}
          />
          {arrangeable && arrangeItems.length > 0 && (
            <p className="text-[11px] text-muted-foreground/70">
              {selectedIdsSanitized.length > 0
                ? `Your selection sets the count — ${arrangeItems.length} cards`
                : `Showing the first ${arrangeItems.length} by default`}
              {effectiveRowLayout ? `, laid out as ${formatRowLayout(effectiveRowLayout)}.` : "."}
            </p>
          )}
        </div>
      )}

      {showCtaFields && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5"><Label className="text-sm font-medium">Link Text</Label><Input value={effective.cta_text} onChange={(e) => update("cta_text", e.target.value)} placeholder={SECTION_LINK_FALLBACKS[sectionKey]?.cta_text ?? "Leave empty to show no link"} /></div>
          <div className="space-y-1.5"><Label className="text-sm font-medium">Link</Label><Input value={effective.cta_url} onChange={(e) => update("cta_url", e.target.value)} placeholder={SECTION_LINK_FALLBACKS[sectionKey]?.cta_url ?? "Required for the link"} /></div>
        </div>
      )}

      {showNoteText && (
        <div className="space-y-1.5"><Label className="text-sm font-medium">{noteTextLabel}</Label><Input value={effective.note_text} onChange={(e) => update("note_text", e.target.value)} /></div>
      )}

      {managePath && (
        <div data-help="homepage-manage-items" className="rounded-xl bg-accent/5 border border-accent/20 px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <ExternalLink className="w-4 h-4 text-accent mt-0.5 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold">Manage individual items</p>
              <p className="text-xs text-muted-foreground">{manageText || "Open the related admin page to edit item details. Pick which items appear below."}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => window.location.assign(managePath)}
            className="rounded-xl bg-card border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:border-accent/50 transition-colors shrink-0 inline-flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />Open Editor
          </button>
        </div>
      )}

      {arrangeable && selectedIdsKey && (
        <CardArrangeGrid
          label={arrangeLabel}
          items={arrangeItems}
          layout={rowLayout}
          fallbackCols={arrangeFallbackCols}
          onReorder={reorderIds}
          onLayoutChange={(next) => update("row_layout", next)}
        />
      )}

      {selectedIdsKey && optionsSource && (
        <SearchableMultiSelect
          label="Homepage Selection"
          placeholder="Use default ordering"
          options={picker.data || []}
          selected={selectedIds}
          onChange={(next) => update(selectedIdsKey, next)}
        />
      )}

      <div className="hidden" aria-hidden="true">
        <SaveButton onClick={handleSave} disabled={!dirty} sectionKey={sectionKey} />
      </div>
    </div>
  );
}

/**
 * The homepage Special Classes section. The section's own copy lives here; the events
 * themselves are created in Admin → Schedule, because a special class *is* a
 * session - see src/lib/specialClasses.ts. This tab lists them read-only and links out.
 */
function SpecialClassesTab() {
  const { data, loading, dirty, update, markSaved, saveRef, sectionQuery } = useSection("special_classes");
  const { toast } = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { isModerator, managedAdminPermissions } = useAuthContext();
  const { data: specials = [], isLoading: specialsLoading } = useSpecialClasses();

  const canOpenSchedule = canAccessAdminPath("/admin/classes/schedule", {
    isModerator,
    permissions: managedAdminPermissions,
  });

  const handleSave = async () => {
    try {
      // A stored `events` array is dropped: the events themselves come from the Schedule.
      const { events: _legacyEvents, ...sectionOnly } = (data || {}) as Record<string, unknown>;
      await saveSection("special_classes", sectionOnly);
      markSaved();
      await refreshHomepageSectionCache(qc, "special_classes");
      toast({ title: "Changes saved!" });
    } catch (error) {
      showSectionSaveFailure(error);
    }
  };
  saveRef.current = handleSave;

  if (loading || !data) return <SectionLoadState query={sectionQuery} />;

  const isEnabled = data.is_enabled !== false;

  return (
    <div data-help="homepage-form" className="space-y-5">
      <SectionVisibilityToggle enabled={isEnabled} onChange={(checked) => update("is_enabled", checked)} />

      {/* The section only appears once a special class is scheduled. */}
      {!specialsLoading && specials.length === 0 && (
        <div data-help="homepage-special-empty" className="rounded-xl border border-amber-500/40 bg-amber-500/5 px-4 py-3 space-y-2">
          <p className="text-sm font-semibold text-amber-600">No special class is scheduled yet</p>
          <p className="text-xs text-muted-foreground">
            {isEnabled
              ? "This section stays hidden on the homepage until one exists. Create it in the Schedule — a special class is a session."
              : "A special class is created in the Schedule, not here. Switch this section on once one exists."}
          </p>
          {canOpenSchedule && (
            <button
              type="button"
              onClick={() => navigate("/admin/classes/schedule?special=new")}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2"
            >
              <span className="text-xl leading-none">+</span>Create in Schedule
            </button>
          )}
        </div>
      )}

      {/* Only the fields SpecialClasses.tsx / SpecialClassesMobile.tsx render, in screen order. */}
      <div className="rounded-xl bg-card border border-border p-4 space-y-4">
        <div>
          <p className="text-sm font-semibold">Heading</p>
          <p className="text-xs text-muted-foreground">The heading above the special class cards. Phones show the three lines only.</p>
        </div>
        <div className="space-y-1.5"><Label className="text-sm font-medium">Label Above Heading</Label><Input value={data.badge_text || ""} onChange={(e) => update("badge_text", e.target.value)} placeholder="Leave empty to show no label. Not shown on phones." /></div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1.5"><Label className="text-sm font-medium">Line 1 (white)</Label><Input value={data.heading_line_1 || ""} onChange={(e) => update("heading_line_1", e.target.value)} /></div>
          <div className="space-y-1.5"><Label className="text-sm font-medium">Line 2 (green)</Label><Input value={data.heading_line_2 || ""} onChange={(e) => update("heading_line_2", e.target.value)} /></div>
          <div className="space-y-1.5"><Label className="text-sm font-medium">Line 3 (white)</Label><Input value={data.heading_line_3 || ""} onChange={(e) => update("heading_line_3", e.target.value)} placeholder="Optional" /></div>
        </div>
        <div className="space-y-1.5"><Label className="text-sm font-medium">Text Under the Heading</Label><ResizableTextarea value={data.subtitle || ""} onChange={(e) => update("subtitle", e.target.value)} rows={3} placeholder="Leave empty to show no text. Not shown on phones." /></div>
      </div>

      <div className="rounded-xl bg-card border border-border p-4 space-y-4">
        <div>
          <p className="text-sm font-semibold">Buttons</p>
          <p className="text-xs text-muted-foreground">With one special class coming up they sit inside its card; with several, beside the heading. Phones show the main button only, on each card. A button with no text is not shown, and the second button also needs a link. A link starting with # scrolls to that homepage section.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5"><Label className="text-sm font-medium">Main Button Text (green)</Label><Input value={data.primary_button_text || ""} onChange={(e) => update("primary_button_text", e.target.value)} /></div>
          <div className="space-y-1.5"><Label className="text-sm font-medium">Main Button Link</Label><Input value={data.primary_button_url || ""} onChange={(e) => update("primary_button_url", e.target.value)} placeholder={SPECIAL_CLASSES_SECTION_FALLBACKS.primary_button_url} /></div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5"><Label className="text-sm font-medium">Second Button Text (outline)</Label><Input value={data.secondary_button_text || ""} onChange={(e) => update("secondary_button_text", e.target.value)} placeholder="Leave empty for one button" /></div>
          <div className="space-y-1.5"><Label className="text-sm font-medium">Second Button Link</Label><Input value={data.secondary_button_url || ""} onChange={(e) => update("secondary_button_url", e.target.value)} placeholder="Required for the second button" /></div>
        </div>
      </div>

      <div className="rounded-xl bg-card border border-border p-4 space-y-2">
        <Label className="text-sm font-medium">Section Link ID</Label>
        <Input value={data.section_id || ""} onChange={(e) => update("section_id", e.target.value)} placeholder={SPECIAL_CLASSES_SECTION_FALLBACKS.section_id} />
        <p className="text-[11px] text-muted-foreground">Where the announcement bar's View Class button and a #{data.section_id || SPECIAL_CLASSES_SECTION_FALLBACKS.section_id} link land. Rarely needs changing; use letters, numbers and dashes.</p>
      </div>

      <div data-help="homepage-special-list" className="rounded-xl bg-card border border-border p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold">Scheduled special classes</p>
            <p className="text-xs text-muted-foreground">
              Created and edited in the Schedule, where the session itself lives.
            </p>
          </div>
          {canOpenSchedule && specials.length > 0 && (
            <button
              type="button"
              onClick={() => navigate("/admin/classes/schedule?special=new")}
              className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors"
            >
              Create in Schedule
            </button>
          )}
        </div>

        {specialsLoading ? (
          <p className="text-sm text-muted-foreground">Loading...</p>
        ) : specials.length === 0 ? (
          <p className="text-sm text-muted-foreground italic">Nothing scheduled.</p>
        ) : (
          <ul className="space-y-2">
            {specials.map((special) => (
              <li key={special.id} className="rounded-xl bg-muted/30 border border-border/60 px-3 py-2 flex flex-wrap items-center gap-2">
                <Badge className={cn("text-[10px] hover:bg-orange-500/15", SPECIAL_CLASS_TAG_CLS)}>
                  {special.label}
                </Badge>
                <span className="text-sm font-semibold">{special.title}</span>
                <span className="text-xs text-muted-foreground">
                  {formatDate(special.sessionDate)} · {special.startTime}–{special.endTime} ·{" "}
                  {special.kind === "takeover" ? `takes over ${special.className}` : `books as ${special.className}`}
                </span>
                {canOpenSchedule && (
                  <button
                    type="button"
                    onClick={() => navigate(`/admin/classes/schedule?special=${special.id}`)}
                    className="ml-auto text-xs font-semibold text-accent hover:text-accent/80 transition-colors"
                  >
                    Edit
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="hidden" aria-hidden="true">
        <SaveButton onClick={handleSave} disabled={!dirty} sectionKey="special_classes" />
      </div>
    </div>
  );
}


function GenericSectionEditor({ sectionKey }: { sectionKey: string }) {
  const { data, loading, dirty, update, setDirty, baselineRef, markSaved, saveRef, sectionQuery } = useSection(sectionKey);
  const { toast } = useToast();
  const qc = useQueryClient();

  if (loading || !data) return <SectionLoadState query={sectionQuery} />;

  const handleSave = async () => {
    try {
      await saveSection(sectionKey, data);
      markSaved();
      await refreshHomepageSectionCache(qc, sectionKey);
      toast({ title: "Changes saved!", description: "Homepage updated instantly." });
    } catch (error) {
      showSectionSaveFailure(error);
    }
  };
  saveRef.current = handleSave;

  if (Object.keys(data).length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground">No content configured for this section yet.</p>
        <p className="text-sm text-muted-foreground mt-1">This section pulls data from other admin pages (Classes, Coaches, etc.)</p>
      </div>
    );
  }

  return (
    <div data-help="homepage-form" className="space-y-5">
      <SectionVisibilityToggle enabled={data.is_enabled !== false} onChange={(checked) => update("is_enabled", checked)} />

      {Object.entries(data).map(([key, val]) => {
        if (key === "is_enabled") return null;
        const label = key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
        if (typeof val === "string") {
          const isLong = val.length > 100;
          return (
            <div key={key} className="space-y-1.5">
              <Label className="text-sm font-medium">{label}</Label>
              {isLong ? (
                <ResizableTextarea value={val} onChange={(e) => update(key, e.target.value)} rows={4} />
              ) : (
                <Input value={val} onChange={(e) => update(key, e.target.value)} />
              )}
            </div>
          );
        }
        if (typeof val === "number") {
          return (
            <div key={key} className="space-y-1.5">
              <Label className="text-sm font-medium">{label}</Label>
              <Input type="number" value={val} onChange={(e) => update(key, Number(e.target.value))} />
            </div>
          );
        }
        return null;
      })}
      <div className="hidden" aria-hidden="true">
        <SaveButton onClick={handleSave} disabled={!dirty} sectionKey={sectionKey} />
      </div>
    </div>
  );
}

function HeroTab() {
  const { data, loading, dirty, update, setDirty, baselineRef, markSaved, saveRef, sectionQuery } = useSection("hero");
  const { toast } = useToast();
  const qc = useQueryClient();
  if (loading || !data) return <SectionLoadState query={sectionQuery} />;

  const handleSave = async () => {
    try {
      await saveSection("hero", data);
      markSaved();
      await refreshHomepageSectionCache(qc, "hero");
      toast({ title: "Changes saved!", description: "Homepage updated instantly." });
    } catch (error) {
      showSectionSaveFailure(error);
    }
  };
  saveRef.current = handleSave;

  return (
    <div data-help="homepage-form" className="space-y-5">
      <SectionVisibilityToggle enabled={data.is_enabled !== false} onChange={(checked) => update("is_enabled", checked)} />

      {/* Only the fields Hero.tsx / HeroMobile.tsx render, in screen order. An empty
          field shows nothing, except the two links (placeholders = where they go). */}
      <div className="rounded-xl bg-card border border-border p-4 space-y-4">
        <div>
          <p className="text-sm font-semibold">Badge</p>
          <p className="text-xs text-muted-foreground">The small rounded label above the headline. Not shown on phones.</p>
        </div>
        <FieldInput field="badge_text" label="Badge Text" value={data.badge_text || ""} onChange={(v) => update("badge_text", v)} placeholder="Leave empty to show no badge" />
      </div>

      <div className="rounded-xl bg-card border border-border p-4 space-y-4">
        <div>
          <p className="text-sm font-semibold">Headline</p>
          <p className="text-xs text-muted-foreground">Up to three lines, top to bottom. An empty line is left out.</p>
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <FieldInput field="title_line1" label="Line 1 (large, white)" value={data.title_line1 || ""} onChange={(v) => update("title_line1", v)} />
          <FieldInput field="title_line2" label="Line 2 (small, handwritten)" value={data.title_line2 || ""} onChange={(v) => update("title_line2", v)} />
          <FieldInput field="title_line3" label="Line 3 (large, green)" value={data.title_line3 || ""} onChange={(v) => update("title_line3", v)} />
        </div>
        <FieldTextarea field="subtitle_extra" label="Text Under the Headline" value={data.subtitle_extra || ""} onChange={(v) => update("subtitle_extra", v)} rows={2} />
      </div>

      <div className="rounded-xl bg-card border border-border p-4 space-y-4">
        <div>
          <p className="text-sm font-semibold">Buttons</p>
          <p className="text-xs text-muted-foreground">A button with no text is not shown. A link starting with # scrolls to that homepage section (for example #schedule).</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FieldInput field="cta_primary_text" label="Main Button Text (white)" value={data.cta_primary_text || ""} onChange={(v) => update("cta_primary_text", v)} />
          <div className="space-y-1.5">
            <Label className="text-sm font-medium">Main Button Link</Label>
            <Input value={data.cta_primary_url || ""} onChange={(e) => update("cta_primary_url", e.target.value)} placeholder={HERO_SECTION_FALLBACKS.cta_primary_url} />
            <p className="text-[11px] text-muted-foreground">A link to Sign In (/auth or /login) opens sign-up instead.</p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FieldInput field="cta_secondary_text" label="Second Button Text" value={data.cta_secondary_text || ""} onChange={(v) => update("cta_secondary_text", v)} />
          <div className="space-y-1.5"><Label className="text-sm font-medium">Second Button Link</Label><Input value={data.cta_secondary_url || ""} onChange={(e) => update("cta_secondary_url", e.target.value)} placeholder={HERO_SECTION_FALLBACKS.cta_secondary_url} /></div>
        </div>
      </div>

      <div className="rounded-xl bg-card border border-border p-4 space-y-4">
        <div>
          <p className="text-sm font-semibold">Background</p>
          <p className="text-xs text-muted-foreground">The preview above shows the desktop hero. The photos below are used while the video loads, and instead of it when the video is off.</p>
        </div>
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border px-4 py-3">
          <div>
            <p className="text-sm font-semibold">Play background video</p>
            <p className="text-xs text-muted-foreground">On: the video plays behind the headline; the photos below are shown while it loads. Off: the photos below are shown instead.</p>
          </div>
          <Switch
            checked={data.show_background_video !== false}
            onCheckedChange={(checked) => update("show_background_video", checked)}
            aria-label="Play background video"
          />
        </div>
        <div data-help="homepage-image">
          <PageImageUpload label="Desktop Background Image" value={data.background_image_url || ""} onChange={(url) => update("background_image_url", url)} spec="homeHeroDesktop" />
          <p className="mt-1.5 text-[11px] text-muted-foreground">Screens 1024 px and wider. Leave empty for a plain black background.</p>
        </div>
        <div className="space-y-1.5">
          <PageImageUpload
            label="Mobile Background Image"
            value={data.mobile_background_image_url || ""}
            onChange={(url) => update("mobile_background_image_url", url)}
            spec="homeHeroMobile"
          />
          <p className="text-[11px] text-muted-foreground">Phones and tablets (below 1024 px) only — a portrait photo works best. Leave empty to use the sign-in page photo.</p>
        </div>
      </div>
      <div className="hidden" aria-hidden="true">
        <SaveButton onClick={handleSave} disabled={!dirty} sectionKey="hero" />
      </div>
    </div>
  );
}

// Visual multi-image picker for the Community slideshow - a thumbnail grid sourced
// from published gallery images. Selection order = slideshow order.
function GalleryMultiImagePicker({
  selected,
  onChange,
}: {
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["homepage-community-gallery-images"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("gallery")
        .select("id, title, category, image_url, thumbnail_url")
        .eq("is_published", true)
        .order("display_order", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data || [];
    },
  });

  // Prune selections whose gallery row no longer exists / was unpublished.
  useEffect(() => {
    if (rows.length === 0) return;
    const validIds = new Set(rows.map((r) => r.id));
    const pruned = selected.filter((id) => validIds.has(id));
    if (pruned.length !== selected.length) onChange(pruned);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);

  const toggle = (id: string) => {
    if (selected.includes(id)) onChange(selected.filter((x) => x !== id));
    else onChange([...selected, id]);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label className={FORM_LABEL_CLS}>Community Slideshow Images</Label>
        <div className="flex items-center gap-3">
          {selected.length > 0 && <span className="font-mono text-[11px] text-muted-foreground/60">{selected.length} selected</span>}
          {selected.length > 0 && (
            <button type="button" onClick={() => onChange([])} className="text-[11px] font-semibold text-destructive/70 hover:text-destructive transition-colors">
              Clear
            </button>
          )}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Pick images from the Gallery to rotate in the community section — they cross-fade in the order selected. Leave empty to use the fallback image below.
      </p>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading gallery…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No published gallery images yet. Add some in the Gallery manager first.</p>
      ) : (
        <div
          className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-[320px] overflow-y-auto pr-1
            [&::-webkit-scrollbar]:w-1.5
            [&::-webkit-scrollbar-track]:bg-transparent
            [&::-webkit-scrollbar-thumb]:bg-sage/40
            [&::-webkit-scrollbar-thumb]:rounded-full
            [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
          style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}
        >
          {rows.map((row) => {
            const pos = selected.indexOf(row.id);
            const isSel = pos >= 0;
            const thumb = row.thumbnail_url || row.image_url;
            return (
              <button
                key={row.id}
                type="button"
                onClick={() => toggle(row.id)}
                title={row.title || "Untitled"}
                className={cn(
                  "group relative aspect-video overflow-hidden rounded-lg border-2 transition-colors",
                  isSel ? "border-accent" : "border-transparent hover:border-accent/40",
                )}
              >
                <img src={thumb} alt={row.title || ""} className="h-full w-full object-cover" loading="lazy" />
                {isSel ? (
                  <span className="absolute top-1 left-1 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-[10px] font-bold text-white">
                    {pos + 1}
                  </span>
                ) : (
                  <span className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function CommunityTab() {
  const { data, loading, dirty, update, setDirty, baselineRef, markSaved, saveRef, sectionQuery } = useSection("community");
  const { toast } = useToast();
  const qc = useQueryClient();
  const [communityTagsText, setCommunityTagsText] = useState("");

  const communityTags = Array.isArray(data?.highlight_tags)
    ? data.highlight_tags.filter((tag: unknown): tag is string => typeof tag === "string" && tag.trim().length > 0)
    : [];

  useEffect(() => {
    if (!data) return;
    if (communityTagsText !== "") return;
    if (communityTags.length === 0) return;
    setCommunityTagsText(communityTags.join(", "));
  }, [data, communityTagsText, communityTags]);

  if (loading || !data) return <SectionLoadState query={sectionQuery} />;

  // The screen shows one stat: the green badge on the photo (desktop only). It is
  // stored as the single row of `stats`; a suffix from older rows is folded into the value.
  const badge = Array.isArray(data.stats) && data.stats[0] ? data.stats[0] : {};
  const badgeValue = `${badge.value ?? ""}${badge.suffix ?? ""}`;
  const updateBadge = (key: "value" | "label", val: string) => {
    const next = { value: badgeValue, label: badge.label || "", [key]: val };
    update("stats", [{ value: next.value, suffix: "", label: next.label }]);
  };

  const handleSave = async () => {
    try {
      await saveSection("community", data);
      markSaved();
      await refreshHomepageSectionCache(qc, "community");
      toast({ title: "Changes saved!", description: "Homepage updated instantly." });
    } catch (error) {
      showSectionSaveFailure(error);
    }
  };
  saveRef.current = handleSave;

  return (
    <div data-help="homepage-form" className="space-y-5">
      <SectionVisibilityToggle enabled={data.is_enabled !== false} onChange={(checked) => update("is_enabled", checked)} />

      {/* Only the fields Community.tsx / CommunityMobile.tsx render, in screen order. */}
      <div className="rounded-xl bg-card border border-border p-4 space-y-4">
        <div>
          <p className="text-sm font-semibold">Text Card</p>
          <p className="text-xs text-muted-foreground">The white card on the left. Phones show the heading, the first sentence of the main text, the tags and the link.</p>
        </div>
        <div className="space-y-1.5"><Label className="text-sm font-medium">Label Above Heading</Label><Input value={data.badge_text || ""} onChange={(e) => update("badge_text", e.target.value)} placeholder="Leave empty to show no label. Not shown on phones." /></div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5"><Label className="text-sm font-medium">Heading</Label><Input value={data.heading_line1 || ""} onChange={(e) => update("heading_line1", e.target.value)} /></div>
          <div className="space-y-1.5"><Label className="text-sm font-medium">Heading Accent (green)</Label><Input value={data.heading_accent || ""} onChange={(e) => update("heading_accent", e.target.value)} /></div>
        </div>
        <div className="space-y-1.5">
          <Label className="text-sm font-medium">Main Text</Label>
          <ResizableTextarea value={data.body_text || ""} onChange={(e) => update("body_text", e.target.value)} />
          <p className="text-[11px] text-muted-foreground">Phones show only the first sentence.</p>
        </div>
        <div className="space-y-1.5"><Label className="text-sm font-medium">Second Paragraph</Label><ResizableTextarea value={data.body_text_2 || ""} onChange={(e) => update("body_text_2", e.target.value)} placeholder="Leave empty to show no second paragraph. Not shown on phones." /></div>
        <div className="space-y-1.5">
          <Label className="text-sm font-medium">Tags (comma separated)</Label>
          <ResizableTextarea
            value={communityTagsText}
            onChange={(e) => {
              const nextValue = e.target.value;
              setCommunityTagsText(nextValue);

              const tags = nextValue
                .split(/[,\n]/)
                .map((tag) => tag.trim())
                .filter(Boolean);
              update("highlight_tags", tags);
            }}
            rows={2}
            placeholder="For example: Respect, Discipline, Growth, Family"
          />
          <p className="text-[11px] text-muted-foreground">The first {COMMUNITY_MAX_TAGS} are shown{communityTags.length > COMMUNITY_MAX_TAGS ? ` — ${communityTags.length - COMMUNITY_MAX_TAGS} more will not appear` : ""}.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5"><Label className="text-sm font-medium">Link Text</Label><Input value={data.story_text || ""} onChange={(e) => update("story_text", e.target.value)} placeholder={COMMUNITY_SECTION_FALLBACKS.story_text} /></div>
          <div className="space-y-1.5"><Label className="text-sm font-medium">Link</Label><Input value={data.story_url || ""} onChange={(e) => update("story_url", e.target.value)} placeholder={COMMUNITY_SECTION_FALLBACKS.story_url} /></div>
        </div>
      </div>

      <div className="rounded-xl bg-card border border-border p-4 space-y-4">
        <div>
          <p className="text-sm font-semibold">Photos</p>
          <p className="text-xs text-muted-foreground">The photo on the right (on phones, above the text).</p>
        </div>
        <GalleryMultiImagePicker
          selected={Array.isArray(data.gallery_image_ids) ? (data.gallery_image_ids as string[]) : []}
          onChange={(ids) => update("gallery_image_ids", ids)}
        />
        <PageImageUpload label="Fallback Image (used if no gallery images selected)" value={data.image_url || ""} onChange={(url) => update("image_url", url)} spec="pageImage" />
      </div>

      <div className="rounded-xl bg-card border border-border p-4 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold">Badge on the Photo</p>
            <p className="text-xs text-muted-foreground">A green box in the photo's bottom-right corner, for example 100% Dedication. Not shown on phones.</p>
          </div>
          <Switch
            checked={data.show_stats !== false}
            onCheckedChange={(checked) => update("show_stats", checked)}
            aria-label="Show the badge on the photo"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5"><Label className="text-sm font-medium">Big Text</Label><Input value={badgeValue} onChange={(e) => updateBadge("value", e.target.value)} placeholder="100%" /></div>
          <div className="space-y-1.5"><Label className="text-sm font-medium">Small Text</Label><Input value={badge.label || ""} onChange={(e) => updateBadge("label", e.target.value)} placeholder="Dedication" /></div>
        </div>
      </div>
      <div className="hidden" aria-hidden="true">
        <SaveButton onClick={handleSave} disabled={!dirty} sectionKey="community" />
      </div>
    </div>
  );
}

function CTATab() {
  const { data, loading, dirty, update, setDirty, baselineRef, markSaved, saveRef, sectionQuery } = useSection("cta");
  const { toast } = useToast();
  const qc = useQueryClient();

  if (loading || !data) return <SectionLoadState query={sectionQuery} />;

  const handleSave = async () => {
    try {
      await saveSection("cta", data);
      markSaved();
      await refreshHomepageSectionCache(qc, "cta");
      toast({ title: "Changes saved!", description: "Homepage updated instantly." });
    } catch (error) {
      showSectionSaveFailure(error);
    }
  };
  saveRef.current = handleSave;

  return (
    <div data-help="homepage-form" className="space-y-5">
      <SectionVisibilityToggle enabled={data.is_enabled !== false} onChange={(checked) => update("is_enabled", checked)} />

      {/* Only the fields CTASection.tsx / CTAMobile.tsx render, in screen order. */}
      <div className="rounded-xl bg-card border border-border p-4 space-y-4">
        <div>
          <p className="text-sm font-semibold">Text</p>
          <p className="text-xs text-muted-foreground">The closing band near the bottom of the homepage. Phones show the heading and only the last phrase of the subheading.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5"><Label className="text-sm font-medium">Heading</Label><Input value={data.heading || ""} onChange={(e) => update("heading", e.target.value)} /></div>
          <div className="space-y-1.5"><Label className="text-sm font-medium">Heading Accent (green, second line)</Label><Input value={data.heading_accent || ""} onChange={(e) => update("heading_accent", e.target.value)} placeholder="Leave empty for a one-line heading" /></div>
        </div>
        <div className="space-y-1.5">
          <Label className="text-sm font-medium">Subheading</Label>
          <ResizableTextarea value={data.subheading || ""} onChange={(e) => update("subheading", e.target.value)} />
          <p className="text-[11px] text-muted-foreground">Phones show only its last phrase, after the last dash of the last sentence (for example "No experience needed.").</p>
        </div>
      </div>

      <div className="rounded-xl bg-card border border-border p-4 space-y-4">
        <div>
          <p className="text-sm font-semibold">Button</p>
          <p className="text-xs text-muted-foreground">The white button and the small line under it. Not shown on phones, where visitors get the Join bar at the bottom of the screen instead. A button with no text is not shown.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5"><Label className="text-sm font-medium">Button Text</Label><Input value={data.button_text || ""} onChange={(e) => update("button_text", e.target.value)} /></div>
          <div className="space-y-1.5">
            <Label className="text-sm font-medium">Button Link</Label>
            <Input value={data.button_url || ""} onChange={(e) => update("button_url", e.target.value)} placeholder={CTA_SECTION_FALLBACKS.button_url} />
            <p className="text-[11px] text-muted-foreground">A link starting with # scrolls to that homepage section.</p>
          </div>
        </div>
        <div className="space-y-1.5"><Label className="text-sm font-medium">Line Under the Button</Label><Input value={data.subtext || ""} onChange={(e) => update("subtext", e.target.value)} placeholder="Leave empty to show no line" /></div>
      </div>

      <div className="rounded-xl bg-card border border-border p-4 space-y-2">
        <PageImageUpload
          label="Background Image"
          value={data.background_image_url || ""}
          onChange={(url) => update("background_image_url", url)}
          spec="homeCta"
        />
        <p className="text-[11px] text-muted-foreground">Optional, desktop only. Shown behind the band with a dark overlay for readability; leave empty for a plain dark band with a faint grid. Phones show the header logo as a faint watermark instead.</p>
      </div>
      <div className="hidden" aria-hidden="true">
        <SaveButton onClick={handleSave} disabled={!dirty} sectionKey="cta" />
      </div>
    </div>
  );
}

function LocationTab() {
  const { data, loading, dirty, update, setDirty, baselineRef, markSaved, saveRef, sectionQuery } = useSection("location");
  const { toast } = useToast();
  const qc = useQueryClient();
  if (loading || !data) return <SectionLoadState query={sectionQuery} />;

  const handleSave = async () => {
    try {
      await saveSection("location", data);
      markSaved();
      await refreshHomepageSectionCache(qc, "location");
      toast({ title: "Changes saved!", description: "Homepage updated instantly." });
    } catch (error) {
      showSectionSaveFailure(error);
    }
  };
  saveRef.current = handleSave;

  return (
    <div data-help="homepage-form" className="space-y-5">
      <SectionVisibilityToggle enabled={data.is_enabled !== false} onChange={(checked) => update("is_enabled", checked)} />

      {/* Only the fields LocationSection.tsx renders, in the order they appear on screen.
          An empty field shows its on-screen fallback as the placeholder. */}
      <div className="rounded-xl bg-card border border-border p-4 space-y-4">
        <div>
          <p className="text-sm font-semibold">On the Map</p>
          <p className="text-xs text-muted-foreground">The text over the map on the left. Phones show the heading only.</p>
        </div>
        <div className="space-y-1.5"><Label className="text-sm font-medium">Label Above Heading</Label><Input value={data.badge_text || ""} onChange={(e) => update("badge_text", e.target.value)} placeholder={LOCATION_SECTION_FALLBACKS.badge_text} /></div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5"><Label className="text-sm font-medium">Heading</Label><Input value={data.heading || ""} onChange={(e) => update("heading", e.target.value)} placeholder={LOCATION_SECTION_FALLBACKS.heading} /></div>
          <div className="space-y-1.5"><Label className="text-sm font-medium">Heading Accent</Label><Input value={data.heading_accent || ""} onChange={(e) => update("heading_accent", e.target.value)} placeholder={LOCATION_SECTION_FALLBACKS.heading_accent} /></div>
        </div>
      </div>

      <div className="rounded-xl bg-card border border-border p-4 space-y-4">
        <div>
          <p className="text-sm font-semibold">Info Column</p>
          <p className="text-xs text-muted-foreground">The address, phone and WhatsApp on the right. The status badge sits on the map (on phones, over the small map).</p>
        </div>
        <div className="space-y-1.5"><Label className="text-sm font-medium">Address Label</Label><Input value={data.address_label || ""} onChange={(e) => update("address_label", e.target.value)} placeholder={LOCATION_SECTION_FALLBACKS.address_label} /></div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5"><Label className="text-sm font-medium">Status While Open</Label><Input value={data.open_text || ""} onChange={(e) => update("open_text", e.target.value)} placeholder={LOCATION_SECTION_FALLBACKS.open_text} /></div>
          <div className="space-y-1.5"><Label className="text-sm font-medium">Status While Closed</Label><Input value={data.closed_text || ""} onChange={(e) => update("closed_text", e.target.value)} placeholder={LOCATION_SECTION_FALLBACKS.closed_text} /></div>
        </div>
        <div className="space-y-1.5">
          <Label className="text-sm font-medium">WhatsApp Link Text</Label>
          <Input value={data.whatsapp_text || ""} onChange={(e) => update("whatsapp_text", e.target.value)} placeholder={LOCATION_SECTION_FALLBACKS.whatsapp_text} />
          <p className="text-[11px] text-muted-foreground">Opens a chat with the academy WhatsApp set in Memberships → Plans → WhatsApp, the same number every WhatsApp button uses. Not shown on phones.</p>
        </div>
      </div>

      <div className="rounded-xl bg-card border border-border p-4 space-y-4">
        <div>
          <p className="text-sm font-semibold">Opening Hours</p>
          <p className="text-xs text-muted-foreground">The hours themselves come from Locations (see below).</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5"><Label className="text-sm font-medium">Hours Heading</Label><Input value={data.hours_heading_text || ""} onChange={(e) => update("hours_heading_text", e.target.value)} placeholder={LOCATION_SECTION_FALLBACKS.hours_heading_text} /></div>
          <div className="space-y-1.5"><Label className="text-sm font-medium">Text When No Hours Are Set</Label><Input value={data.hours_empty_text || ""} onChange={(e) => update("hours_empty_text", e.target.value)} placeholder={LOCATION_SECTION_FALLBACKS.hours_empty_text} /></div>
        </div>
      </div>

      <div className="rounded-xl bg-card border border-border p-4 space-y-4">
        <div>
          <p className="text-sm font-semibold">Directions Button</p>
          <p className="text-xs text-muted-foreground">The wide green button under the hours (on phones, under the address). It opens the Google Maps link set in Locations.</p>
        </div>
        <div className="space-y-1.5"><Label className="text-sm font-medium">Button Text</Label><Input value={data.map_button_text || ""} onChange={(e) => update("map_button_text", e.target.value)} placeholder={LOCATION_SECTION_FALLBACKS.map_button_text} /></div>
        <div className="space-y-1.5"><Label className="text-sm font-medium">Note Under the Button</Label><ResizableTextarea value={data.offer_text || ""} onChange={(e) => update("offer_text", e.target.value)} rows={2} placeholder="Leave empty to show no note. Not shown on phones." /></div>
      </div>

      <div className="rounded-xl bg-card border border-border p-4 space-y-3">
        <div>
          <p className="text-sm font-semibold">Photo When There Is No Map</p>
          <p className="text-xs text-muted-foreground">Shown in place of the map only while the location has no address. With an address, the map is shown and this photo is not.</p>
        </div>
        <PageImageUpload
          label="Location Photo"
          value={data.location_image_url || data.image_url || ""}
          onChange={(url) => update("location_image_url", url)}
          spec="location"
        />
      </div>

      <div className="rounded-xl bg-accent/5 border border-accent/20 px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <ExternalLink className="w-4 h-4 text-accent mt-0.5 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-semibold">Address, phone, WhatsApp and hours</p>
            <p className="text-xs text-muted-foreground">These come from Settings → Locations, not from this section.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => window.location.assign("/admin/settings/locations")}
          className="rounded-xl bg-card border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:border-accent/50 transition-colors shrink-0 inline-flex items-center gap-1.5"
        >
          <ExternalLink className="w-3.5 h-3.5" />Open Locations
        </button>
      </div>

      <div className="hidden" aria-hidden="true">
        <SaveButton onClick={handleSave} disabled={!dirty} sectionKey="location" />
      </div>
    </div>
  );
}

/**
 * The homepage *Coming up* carousel. Only its copy is edited here: the cards are the Public events,
 * competitions and news of News & Events, plus the upcoming special classes of the Schedule - never
 * typed twice.
 */
function ComingUpTab() {
  const { data, loading, dirty, update, markSaved, saveRef, sectionQuery } = useSection("coming_up");
  const { toast } = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { isModerator, managedAdminPermissions } = useAuthContext();
  const canOpenNews = canAccessAdminPath("/admin/news", { isModerator, permissions: managedAdminPermissions });

  const handleSave = async () => {
    try {
      await saveSection("coming_up", data);
      markSaved();
      await refreshHomepageSectionCache(qc, "coming_up");
      toast({ title: "Changes saved!", description: "Homepage updated instantly." });
    } catch (error) {
      showSectionSaveFailure(error);
    }
  };
  saveRef.current = handleSave;

  if (loading || !data) return <SectionLoadState query={sectionQuery} />;

  return (
    <div data-help="homepage-form" className="space-y-5">
      <SectionVisibilityToggle enabled={data.is_enabled !== false} onChange={(checked) => update("is_enabled", checked)} />

      <div className="rounded-xl bg-card border border-border p-4 space-y-2">
        <p className="text-sm font-semibold">Where the cards come from</p>
        <p className="text-xs text-muted-foreground">
          Upcoming Public events and competitions from News &amp; Events and the upcoming special classes from the Schedule, nearest first, then the latest one or two news — at most 6 cards. Past events leave by themselves. With nothing to show, the section is hidden on the site.
        </p>
        {canOpenNews && (
          <button
            type="button"
            onClick={() => navigate("/admin/news")}
            className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors"
          >
            Open News &amp; Events
          </button>
        )}
      </div>

      {/* Only the fields ComingUp.tsx / ComingUpMobile.tsx render, in screen order.
          An empty field shows its on-screen fallback as the placeholder. */}
      <div className="rounded-xl bg-card border border-border p-4 space-y-4">
        <div>
          <p className="text-sm font-semibold">Text</p>
          <p className="text-xs text-muted-foreground">Phones show the label, the heading, the cards and the link; not the text under the heading.</p>
        </div>
        <div className="space-y-1.5"><Label className="text-sm font-medium">Label Above Heading</Label><Input value={data.badge_text || ""} onChange={(e) => update("badge_text", e.target.value)} placeholder={COMING_UP_SECTION_FALLBACKS.badge_text} /></div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5"><Label className="text-sm font-medium">Heading</Label><Input value={data.heading || ""} onChange={(e) => update("heading", e.target.value)} placeholder={COMING_UP_SECTION_FALLBACKS.heading} /></div>
          <div className="space-y-1.5"><Label className="text-sm font-medium">Heading Accent (green)</Label><Input value={data.heading_accent || ""} onChange={(e) => update("heading_accent", e.target.value)} placeholder={COMING_UP_SECTION_FALLBACKS.heading_accent} /></div>
        </div>
        <div className="space-y-1.5"><Label className="text-sm font-medium">Text Under the Heading</Label><ResizableTextarea value={data.subtitle || ""} onChange={(e) => update("subtitle", e.target.value)} rows={2} placeholder={COMING_UP_SECTION_FALLBACKS.subtitle} /></div>
        <div className="space-y-1.5">
          <Label className="text-sm font-medium">Link Text</Label>
          <Input value={data.button_text || ""} onChange={(e) => update("button_text", e.target.value)} placeholder={COMING_UP_SECTION_FALLBACKS.button_text} />
          <p className="text-[11px] text-muted-foreground">Always opens the News &amp; Events page (/news), edited in Pages → News &amp; Events.</p>
        </div>
      </div>

      <div className="hidden" aria-hidden="true">
        <SaveButton onClick={handleSave} disabled={!dirty} sectionKey="coming_up" />
      </div>
    </div>
  );
}

function WorkWithUsTab() {
  const { data, loading, dirty, update, setDirty, baselineRef, markSaved, saveRef, sectionQuery } = useSection("work_with_us");
  const { toast } = useToast();
  const qc = useQueryClient();
  if (loading || !data) return <SectionLoadState query={sectionQuery} />;

  const stats: { value?: string; label?: string }[] = Array.isArray(data.stats) ? data.stats : [];
  const setStat = (index: number, key: "value" | "label", value: string) =>
    update("stats", stats.map((stat, i) => (i === index ? { value: stat?.value ?? "", label: stat?.label ?? "", [key]: value } : stat)));

  const handleSave = async () => {
    try {
      await saveSection("work_with_us", data);
      markSaved();
      await refreshHomepageSectionCache(qc, "work_with_us");
      toast({ title: "Changes saved!", description: "Homepage updated instantly." });
    } catch (error) {
      showSectionSaveFailure(error);
    }
  };
  saveRef.current = handleSave;

  return (
    <div data-help="homepage-form" className="space-y-5">
      <SectionVisibilityToggle enabled={data.is_enabled !== false} onChange={(checked) => update("is_enabled", checked)} />

      {/* Only the fields WorkWithUs.tsx / WorkWithUsMobile.tsx render, in screen order.
          An empty field shows its on-screen fallback as the placeholder. */}
      <div className="rounded-xl bg-card border border-border p-4 space-y-4">
        <div>
          <p className="text-sm font-semibold">Text</p>
          <p className="text-xs text-muted-foreground">The last section before the footer, for sponsors, partners and collaborators. Same on phones.</p>
        </div>
        <div className="space-y-1.5"><Label className="text-sm font-medium">Label Above Heading</Label><Input value={data.badge_text || ""} onChange={(e) => update("badge_text", e.target.value)} placeholder={WORK_WITH_US_SECTION_FALLBACKS.badge_text} /></div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5"><Label className="text-sm font-medium">Heading</Label><Input value={data.heading || ""} onChange={(e) => update("heading", e.target.value)} placeholder={WORK_WITH_US_SECTION_FALLBACKS.heading} /></div>
          <div className="space-y-1.5"><Label className="text-sm font-medium">Heading Accent (green, second line)</Label><Input value={data.heading_accent || ""} onChange={(e) => update("heading_accent", e.target.value)} placeholder={WORK_WITH_US_SECTION_FALLBACKS.heading_accent} /></div>
        </div>
        <div className="space-y-1.5">
          <Label className="text-sm font-medium">Supporting Line</Label>
          <ResizableTextarea value={data.subtitle || ""} onChange={(e) => update("subtitle", e.target.value)} rows={2} placeholder={WORK_WITH_US_SECTION_FALLBACKS.subtitle} />
          <p className="text-[11px] text-muted-foreground">One sentence: who you are looking for.</p>
        </div>
      </div>

      <div className="rounded-xl bg-card border border-border p-4 space-y-4">
        <div>
          <p className="text-sm font-semibold">Numbers</p>
          <p className="text-xs text-muted-foreground">Up to {WORK_WITH_US_MAX_STATS}, for example 120+ / Active members. A number left empty is not shown; with none, the row is hidden.</p>
        </div>
        {stats.map((stat, index) => (
          <div key={index} className="flex items-end gap-2">
            <div className="grid flex-1 grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="space-y-1.5"><Label className="text-[11px] font-medium text-muted-foreground">Number</Label><Input value={stat?.value || ""} onChange={(e) => setStat(index, "value", e.target.value)} placeholder="120+" /></div>
              <div className="space-y-1.5"><Label className="text-[11px] font-medium text-muted-foreground">Label</Label><Input value={stat?.label || ""} onChange={(e) => setStat(index, "label", e.target.value)} placeholder="Active members" /></div>
            </div>
            <button type="button" aria-label="Remove number" onClick={() => update("stats", stats.filter((_, i) => i !== index))} className="rounded-lg p-2 text-destructive hover:bg-destructive/10 transition-colors shrink-0">
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
        {stats.length < WORK_WITH_US_MAX_STATS && (
          <button type="button" onClick={() => update("stats", [...stats, { value: "", label: "" }])} className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-card border border-border px-3 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors">
            <Plus className="w-4 h-4" /> Add Number
          </button>
        )}
      </div>

      <div className="rounded-xl bg-card border border-border p-4 space-y-2">
        <PageImageUpload
          label="Photo"
          value={data.image_url || ""}
          onChange={(url) => update("image_url", url)}
          spec="homeWorkWithUs"
        />
        <p className="text-[11px] text-muted-foreground">Shown beside the text (on phones, under the numbers). Leave empty to use the training photo of the sign-in page.</p>
      </div>

      <div className="rounded-xl bg-card border border-border p-4 space-y-4">
        <div>
          <p className="text-sm font-semibold">Button</p>
          <p className="text-xs text-muted-foreground">Always opens the Work With Us page ({WORK_WITH_US_PATH}), edited in Pages → Work With Us.</p>
        </div>
        <div className="space-y-1.5"><Label className="text-sm font-medium">Button Text</Label><Input value={data.button_text || ""} onChange={(e) => update("button_text", e.target.value)} placeholder={WORK_WITH_US_SECTION_FALLBACKS.button_text} /></div>
      </div>

      <div className="hidden" aria-hidden="true">
        <SaveButton onClick={handleSave} disabled={!dirty} sectionKey="work_with_us" />
      </div>
    </div>
  );
}

function FooterTab() {
  const { data, loading, dirty, update, setDirty, baselineRef, markSaved, saveRef, sectionQuery } = useSection("footer");
  const { toast } = useToast();
  const qc = useQueryClient();
  if (loading || !data) return <SectionLoadState query={sectionQuery} />;

  const academyLinks: any[] = Array.isArray(data.academy_links) ? data.academy_links : [];
  const resourceLinks: any[] = Array.isArray(data.resource_links) ? data.resource_links : [];

  const updateLink = (listKey: string, list: any[], i: number, key: string, val: string) => {
    const n = [...list];
    n[i] = { ...n[i], [key]: val };
    update(listKey, n);
  };
  const addLink = (listKey: string, list: any[]) => update(listKey, [...list, { label: "", href: "/" }]);
  const removeLink = (listKey: string, list: any[], i: number) => update(listKey, list.filter((_, idx) => idx !== i));

  const handleSave = async () => {
    try {
      await saveSection("footer", data);
      markSaved();
      await refreshHomepageSectionCache(qc, "footer");
      toast({ title: "Changes saved!", description: "Homepage updated instantly." });
    } catch (error) {
      showSectionSaveFailure(error);
    }
  };
  saveRef.current = handleSave;

  const lbl = FORM_LABEL_CLS;
  const subLbl = "text-[11px] font-medium text-muted-foreground";
  const removeBtn = "rounded-lg p-2 text-destructive hover:bg-destructive/10 transition-colors shrink-0";
  const addBtn = "inline-flex items-center gap-1.5 rounded-xl bg-card border border-border px-3 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors";

  const renderLinkGroup = (title: string, titleKey: keyof typeof FOOTER_SECTION_FALLBACKS, listKey: string, list: any[]) => (
    <div className="rounded-xl bg-card border border-border p-4 space-y-3">
      <p className="text-sm font-semibold">{title}</p>
      <div className="space-y-1.5"><Label className={subLbl}>Column Heading</Label><Input value={data[titleKey] || ""} onChange={(e) => update(titleKey, e.target.value)} placeholder={FOOTER_SECTION_FALLBACKS[titleKey]} /></div>
      {list.length === 0 && <p className="text-xs text-muted-foreground/60 italic">No links yet.</p>}
      {list.map((l, i) => (
        <div key={i} className="space-y-1">
          <div className="flex gap-2 items-end">
            <div className="flex-1 space-y-1"><Label className={subLbl}>Label</Label><Input value={l.label} onChange={(e) => updateLink(listKey, list, i, "label", e.target.value)} /></div>
            <div className="flex-1 space-y-1"><Label className={subLbl}>URL</Label><Input value={l.href} onChange={(e) => updateLink(listKey, list, i, "href", e.target.value)} /></div>
            <button type="button" className={removeBtn} onClick={() => removeLink(listKey, list, i)} aria-label="Remove link"><Trash2 className="w-4 h-4" /></button>
          </div>
          {!isShownFooterLink(l) && <p className="text-[11px] text-amber-500">Not shown — this page no longer exists.</p>}
        </div>
      ))}
      {listKey === "academy_links" && !list.some((l) => String(l?.href || "").trim() === WORK_WITH_US_PATH) && (
        <p className="text-[11px] text-muted-foreground">A "{FOOTER_WORK_WITH_US_LINK.label}" link to {WORK_WITH_US_PATH} is always added at the end of this column. Add your own link to {WORK_WITH_US_PATH} to change its label or place.</p>
      )}
      <button type="button" className={addBtn} onClick={() => addLink(listKey, list)}><Plus className="w-4 h-4" />Add Link</button>
    </div>
  );

  return (
    <div data-help="homepage-form" className="space-y-5">
      <SectionVisibilityToggle enabled={data.is_enabled !== false} onChange={(checked) => update("is_enabled", checked)} />

      {/* Only the fields Footer.tsx / FooterMobile.tsx render, left to right. */}
      <div className="rounded-xl bg-card border border-border p-4 space-y-4">
        <div>
          <p className="text-sm font-semibold">Logo Column</p>
          <p className="text-xs text-muted-foreground">The logo and the social icons under the description come from the Header tab (Logo, Social Links) — one set for the whole site. Phones show Instagram only, as its @handle in the contact list.</p>
        </div>
        <div className="space-y-1.5"><Label className={lbl}>Description</Label><ResizableTextarea value={data.description || ""} onChange={(e) => update("description", e.target.value)} /></div>
      </div>

      {renderLinkGroup("Link Column 1", "academy_title", "academy_links", academyLinks)}
      {renderLinkGroup("Link Column 2", "resources_title", "resource_links", resourceLinks)}

      <div className="rounded-xl bg-card border border-border p-4 space-y-4">
        <div>
          <p className="text-sm font-semibold">Contact Column</p>
          <p className="text-xs text-muted-foreground">The phone number and the address come from Settings → Locations — the same ones the Location section, the map and Google use.</p>
        </div>
        <div className="space-y-1.5"><Label className={subLbl}>Column Heading</Label><Input value={data.contact_title || ""} onChange={(e) => update("contact_title", e.target.value)} placeholder={FOOTER_SECTION_FALLBACKS.contact_title} /></div>
        <button
          type="button"
          onClick={() => window.location.assign("/admin/settings/locations")}
          className="rounded-xl bg-card border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:border-accent/50 transition-colors inline-flex items-center gap-1.5"
        >
          <ExternalLink className="w-3.5 h-3.5" />Edit phone and address in Locations
        </button>
      </div>

      <div className="rounded-xl bg-card border border-border p-4 space-y-4">
        <div>
          <p className="text-sm font-semibold">Bottom Line</p>
          <p className="text-xs text-muted-foreground">The © sign and the current year are added in front automatically. The three links beside it always open the Privacy, Terms and Cookie pages; only their words change. Empty = the default (phones show the short one).</p>
        </div>
        <div className="space-y-1.5"><Label className={lbl}>Copyright Text</Label><Input value={data.copyright_text || ""} onChange={(e) => update("copyright_text", e.target.value)} /></div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {FOOTER_LEGAL_LINKS.map((link) => (
            <div key={link.key} className="space-y-1.5">
              <Label className={subLbl}>{link.desktop} Link</Label>
              <Input value={data[link.key] || ""} onChange={(e) => update(link.key, e.target.value)} placeholder={`${link.desktop} (phones: ${link.phone})`} />
            </div>
          ))}
        </div>
      </div>

      <div className="hidden" aria-hidden="true">
        <SaveButton onClick={handleSave} disabled={!dirty} sectionKey="footer" />
      </div>
    </div>
  );
}

function HeaderTab() {
  const { data, loading, dirty, update, setDirty, baselineRef, markSaved, saveRef, sectionQuery } = useSection("header");
  const { toast } = useToast();
  const qc = useQueryClient();
  const { activeField, setActiveField } = useInlineEdit();
  if (loading || !data) return <SectionLoadState query={sectionQuery} />;

  const navLinks: any[] = Array.isArray(data.nav_links) ? data.nav_links : [];
  const socials = data.social_links || {};

  const updateNav = (i: number, key: string, val: any) => {
    const n = [...navLinks];
    n[i] = { ...n[i], [key]: val };
    update("nav_links", n);
  };

  const addNavLink = () => update("nav_links", [...navLinks, { label: "New Link", href: "/" }]);
  const removeNavLink = (i: number) => update("nav_links", navLinks.filter((_, idx) => idx !== i));

  const addChild = (i: number) => {
    const n = [...navLinks];
    const children = n[i].children || [];
    n[i] = { ...n[i], children: [...children, { label: "Sub Link", href: "/" }] };
    delete n[i].href;
    update("nav_links", n);
  };

  const updateChild = (pi: number, ci: number, key: string, val: string) => {
    const n = [...navLinks];
    const children = [...(n[pi].children || [])];
    children[ci] = { ...children[ci], [key]: val };
    n[pi] = { ...n[pi], children };
    update("nav_links", n);
  };

  const removeChild = (pi: number, ci: number) => {
    const n = [...navLinks];
    const children = (n[pi].children || []).filter((_: any, idx: number) => idx !== ci);
    if (children.length === 0) {
      n[pi] = { label: n[pi].label, href: "/" };
    } else {
      n[pi] = { ...n[pi], children };
    }
    update("nav_links", n);
  };

  const updateSocial = (key: string, val: string) => {
    update("social_links", { ...socials, [key]: val });
  };

  const handleSave = async () => {
    try {
      await saveSection("header", data);
      markSaved();
      await refreshHomepageSectionCache(qc, "header");
      toast({ title: "Changes saved!", description: "Homepage updated instantly." });
    } catch (error) {
      showSectionSaveFailure(error);
    }
  };
  saveRef.current = handleSave;

  const lbl = FORM_LABEL_CLS;
  const subLbl = "text-[11px] font-medium text-muted-foreground";
  const removeBtn = "rounded-lg p-2 text-destructive hover:bg-destructive/10 transition-colors shrink-0";
  const addBtn = "inline-flex items-center gap-1.5 rounded-xl bg-card border border-border px-3 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors";

  return (
    <div data-help="homepage-form" className="space-y-5">
      {/* No visibility toggle: the header always renders (App.tsx mounts <Header /> on every
          page). Hiding the whole nav isn't supported - toggle individual elements instead. */}
      <div className="rounded-xl bg-card border border-border p-4 space-y-3">
        <PageImageUpload
          label="Logo (top-left)"
          value={data.logo_url || ""}
          onChange={(url) => update("logo_url", url)}
          spec="logo"
        />
        <p className="text-[11px] text-muted-foreground">Shown at the top-left of the navbar, and also used by the footer and the phone closing band. Leave empty to use the default Credence logo. Transparent PNG recommended.</p>
        {data.logo_url && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="space-y-1">
              <Label className={subLbl}>Width (px)</Label>
              <Input
                type="number"
                min={20}
                max={600}
                placeholder="auto"
                value={data.logo_width ?? ""}
                onChange={(e) => update("logo_width", e.target.value === "" ? "" : Number(e.target.value))}
              />
            </div>
            <div className="space-y-1">
              <Label className={subLbl}>Height (px)</Label>
              <Input
                type="number"
                min={20}
                max={400}
                placeholder="auto"
                value={data.logo_height ?? ""}
                onChange={(e) => update("logo_height", e.target.value === "" ? "" : Number(e.target.value))}
              />
            </div>
            <div className="space-y-1 col-span-2">
              <Label className={subLbl}>Move right (px)</Label>
              <Input
                type="number"
                min={0}
                max={600}
                placeholder="Empty = default position"
                value={data.logo_offset_x ?? ""}
                onChange={(e) => update("logo_offset_x", e.target.value === "" ? "" : Number(e.target.value))}
              />
            </div>
          </div>
        )}
        <p className="text-[11px] text-muted-foreground/70">Size and position apply to the full-width bar on desktop only — the scrolled bar and phones use a fixed logo size. Leave width and height empty for the default size; set one and the other scales to keep the shape. "Move right" moves the logo away from the left edge, never further than the free space beside the menu; 0 puts it at the very edge.</p>
      </div>

      <div className="rounded-xl bg-card border border-border p-4 space-y-3">
        <div className="flex items-center gap-3">
          <Switch
            checked={data.show_login_button !== false}
            onCheckedChange={(checked) => update("show_login_button", checked)}
          />
          <div>
            <p className="text-sm font-semibold">Show login button</p>
            <p className="text-xs text-muted-foreground">The LOGIN button at the top right, and the login line at the bottom of the phone menu. The phone menu's Join button (for visitors) always shows.</p>
          </div>
        </div>
        {data.show_login_button !== false && (
          <div className="space-y-1">
            <Label className={subLbl}>Move left (px) — enter a negative number, e.g. -110</Label>
            <Input
              type="number"
              min={-600}
              max={0}
              placeholder="0 = at the right edge"
              value={data.login_button_offset_x ?? ""}
              onChange={(e) => update("login_button_offset_x", e.target.value === "" ? "" : Number(e.target.value))}
            />
          </div>
        )}
      </div>

      <div className="rounded-xl bg-card border border-border p-4 space-y-3">
        <div>
          <p className={lbl}>Navigation Links</p>
          <p className="text-xs text-muted-foreground">The menu in the middle of the bar (on phones, the menu behind the button). An item with sub-links becomes a dropdown.</p>
        </div>
        {navLinks.length === 0 && <p className="text-xs text-muted-foreground/60 italic">No navigation links yet.</p>}
        {navLinks.map((item, i) => (
          <div key={i} className="rounded-xl bg-background border border-border/60 p-3 space-y-3">
            <div className="flex gap-2 items-end">
              <div className="flex-1 space-y-1"><Label className={subLbl}>Label</Label><Input value={item.label} data-field={`nav_links.${i}.label`} onFocus={() => setActiveField(`nav_links.${i}.label`)} onBlur={() => setActiveField(null)} className={cn(activeField === `nav_links.${i}.label` && "!border-accent ring-2 ring-accent/40")} onChange={(e) => updateNav(i, "label", e.target.value)} /></div>
              {!item.children && <div className="flex-1 space-y-1"><Label className={subLbl}>URL</Label><Input value={item.href || ""} onChange={(e) => updateNav(i, "href", e.target.value)} /></div>}
              <button type="button" className={removeBtn} onClick={() => removeNavLink(i)} aria-label="Remove nav link"><Trash2 className="w-4 h-4" /></button>
            </div>
            {isRemovedNavItem(item) && <p className="text-[11px] text-amber-500">Not shown — this page no longer exists.</p>}
            {isClassesMenuItem(item) ? (
              <div className="flex items-center justify-between gap-3 rounded-lg bg-accent/5 border border-accent/20 px-3 py-2">
                <p className="text-xs text-muted-foreground">Its dropdown lists the active classes from Class List automatically, plus the next special class while one is coming up.</p>
                <button type="button" onClick={() => window.location.assign("/admin/classes/list")} className="rounded-xl bg-card border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:border-accent/50 transition-colors shrink-0 inline-flex items-center gap-1.5">
                  <ExternalLink className="w-3.5 h-3.5" />Open Class List
                </button>
              </div>
            ) : item.children && (
              <div className="pl-4 border-l-2 border-accent/20 space-y-2">
                {item.children.map((child: any, ci: number) => (
                  <div key={ci} className="flex gap-2 items-end">
                    <div className="flex-1 space-y-1"><Label className={subLbl}>Sub Label</Label><Input value={child.label} onChange={(e) => updateChild(i, ci, "label", e.target.value)} /></div>
                    <div className="flex-1 space-y-1"><Label className={subLbl}>Sub URL</Label><Input value={child.href} onChange={(e) => updateChild(i, ci, "href", e.target.value)} /></div>
                    <button type="button" className={removeBtn} onClick={() => removeChild(i, ci)} aria-label="Remove sub-link"><Trash2 className="w-4 h-4" /></button>
                  </div>
                ))}
              </div>
            )}
            {!isClassesMenuItem(item) && <button type="button" className={addBtn} onClick={() => addChild(i)}><Plus className="w-4 h-4" />Add Sub-link</button>}
          </div>
        ))}
        <button type="button" className={addBtn} onClick={addNavLink}><Plus className="w-4 h-4" />Add Nav Link</button>
      </div>

      <div className="rounded-xl bg-card border border-border p-4 space-y-4">
        <div>
          <p className={lbl}>Phone Menu</p>
          <p className="text-xs text-muted-foreground">The full-screen menu on phones and narrow screens.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5"><Label className={subLbl}>Join Button (visitors only)</Label><Input value={data.join_text || ""} onChange={(e) => update("join_text", e.target.value)} placeholder={HEADER_SECTION_FALLBACKS.join_text} /></div>
          <div className="space-y-1.5"><Label className={subLbl}>Instagram Card Line</Label><Input value={data.instagram_card_text || ""} onChange={(e) => update("instagram_card_text", e.target.value)} placeholder={HEADER_SECTION_FALLBACKS.instagram_card_text} /></div>
        </div>
      </div>

      <div className="rounded-xl bg-card border border-border p-4 space-y-4">
        <div>
          <p className={lbl}>Social Links</p>
          <p className="text-xs text-muted-foreground">Desktop shows each filled link as an icon after the menu; phones use Instagram only (an icon on the scrolled bar and a card in the menu). An empty link is left out. The footer uses these same links.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1.5"><Label className={subLbl}>Instagram</Label><Input value={socials.instagram || ""} onChange={(e) => updateSocial("instagram", e.target.value)} /></div>
          <div className="space-y-1.5"><Label className={subLbl}>YouTube</Label><Input value={socials.youtube || ""} onChange={(e) => updateSocial("youtube", e.target.value)} /></div>
          <div className="space-y-1.5"><Label className={subLbl}>Facebook</Label><Input value={socials.facebook || ""} onChange={(e) => updateSocial("facebook", e.target.value)} /></div>
        </div>
      </div>

      <div className="hidden" aria-hidden="true">
        <SaveButton onClick={handleSave} disabled={!dirty} sectionKey="header" />
      </div>
    </div>
  );
}

function SectionEditor({ sectionKey }: { sectionKey: string }) {
  switch (sectionKey) {
    case "hero": return <HeroTab />;
    case "community": return <CommunityTab />;
    case "schedule": return <ManagedSectionTab sectionKey="schedule" showLimit={false} phoneNote="the heading, the timetable and the link; no label, text or footnote." defaults={{ badge_text: "Weekly Timetable", heading: "Class", heading_accent: "Schedule", subtitle: "Find the perfect class for your schedule. We offer training sessions throughout the week for all skill levels.", cta_text: "View Full Schedule & Book Classes", cta_url: "/schedule", note_text: "*subject to change overtime, more classes coming soon" }} showNoteText />;
    case "coming_up": return <ComingUpTab />;
    case "special_classes": return <SpecialClassesTab />;
    case "gallery": return <ManagedSectionTab sectionKey="gallery" selectedIdsKey="selected_gallery_ids" optionsSource="gallery" limitLabel="How many photos" phoneNote="the heading, the photos and the link; no label or text." defaults={{ badge_text: "Gallery", heading: "Academy", heading_accent: "Gallery", subtitle: "Get a glimpse of training sessions, tournaments, and our BJJ community in action.", cta_text: "View Full Gallery", cta_url: "/gallery" }} />;
    case "classes": return <ManagedSectionTab sectionKey="classes" selectedIdsKey="selected_class_ids" optionsSource="classes" limitLabel="How many classes" phoneNote="the heading and the class cards; no label or text." arrangeable arrangeFallbackCols={3} arrangeLabel="Class Card Layout" defaults={{ badge_text: "Training Programs", heading: "Our", heading_accent: "Classes", subtitle: "From beginner fundamentals to advanced competition training, we have a program designed for your goals." }} showCtaFields={false} managePath="/admin/classes/list" manageText="Class name and description are edited in Classes List." />;
    case "coaches": return <ManagedSectionTab sectionKey="coaches" selectedIdsKey="selected_coach_ids" optionsSource="coaches" limitLabel="How many coaches" phoneNote="the heading and the coach cards; no label or text." arrangeable arrangeFallbackCols={3} arrangeLabel="Coach Card Layout" defaults={{ badge_text: "Meet The Team", heading: "Our", heading_accent: "Coaches", subtitle: "Learn from experienced practitioners dedicated to sharing their knowledge and passion for the gentle art." }} showCtaFields={false} />;
    case "testimonials": return <ManagedSectionTab sectionKey="testimonials" showLimit={false} phoneNote="the heading, the screenshots as a swipe row and the link; no label or text." managePath="/admin/content/testimonials" manageText={'The Google review screenshots shown here (at most 3) are chosen with "Show on website" in Testimonials. With none chosen, the section is hidden on the site.'} defaults={{ badge_text: "What Members Say", heading: "Success", heading_accent: "Stories", subtitle: "Hear from our students about their journey and transformation", cta_text: "View All Testimonials", cta_url: "/testimonials" }} />;
    case "pricing": return <ManagedSectionTab sectionKey="pricing" selectedIdsKey="selected_plan_ids" optionsSource="pricing" showLimit={false} phoneNote="the heading, the packages and the link; no label, text or footer note." defaults={{ badge_text: "Membership", heading: "Train With", heading_accent: "Purpose", subtitle: "Flexible membership plans for adults and kids at every level.", cta_text: "Full Pricing", cta_url: "/pricing", note_text: "No contracts · pause or switch programs anytime." }} showNoteText noteTextLabel="Footer Note" />;
    case "faq": return <ManagedSectionTab sectionKey="faq" showLimit={false} phoneNote="the label, the heading and the questions; no text or link." managePath="/admin/content/faqs" manageText="FAQs shown here are chosen with the ⭐ Feature on homepage toggle in FAQs Manager." defaults={{ badge_text: "Common Questions", heading: "Frequently Asked", heading_accent: "Questions", subtitle: "Everything you need to know about training at Credence BJJ Academy.", cta_text: "", cta_url: "" }} />;
    case "location": return <LocationTab />;
    case "cta": return <CTATab />;
    case "work_with_us": return <WorkWithUsTab />;
    case "footer": return <FooterTab />;
    case "header": return <HeaderTab />;
    default: return <GenericSectionEditor sectionKey={sectionKey} />;
  }
}

type SectionStatus = { hasContent: boolean; preview: string | null; isEnabled: boolean; selectedCount: number };

// Maps each picker-fed section to the content key holding its curated id array.
const SELECTED_IDS_KEYS: Record<string, string> = {
  gallery: "selected_gallery_ids",
  classes: "selected_class_ids",
  coaches: "selected_coach_ids",
  pricing: "selected_plan_ids",
  faq: "selected_faq_ids",
};

// Externally-sourced sections → the admin manager that owns their records.
const EXTERNAL_MANAGERS: Record<string, { label: string; path: string }> = {
  schedule: { label: "Schedule", path: "/admin/classes/schedule" },
  gallery: { label: "Gallery", path: "/admin/content/gallery" },
  classes: { label: "Classes", path: "/admin/classes/list" },
  coaches: { label: "Coaches", path: "/admin/coaches" },
  testimonials: { label: "Testimonials", path: "/admin/content/testimonials" },
  pricing: { label: "Membership Plans", path: "/admin/memberships/plans" },
  faq: { label: "FAQs", path: "/admin/content/faqs" },
};

function selectedCountFromContent(sectionKey: string, content: any): number {
  const idsKey = SELECTED_IDS_KEYS[sectionKey];
  if (!idsKey || !content || typeof content !== "object") return 0;
  const ids = content[idsKey];
  return Array.isArray(ids) ? ids.length : 0;
}

// Live rail sub-line text, derived from current status.
function getSectionSubLine(key: string, meta: SectionStatus | undefined): string {
  if (LOCKED_SECTION_KEYS.has(key)) return "System section";
  if (!meta) return "Live";
  if (!meta.isEnabled) return "Hidden";
  if (meta.selectedCount > 0) return `${meta.selectedCount} item${meta.selectedCount === 1 ? "" : "s"} selected`;
  if (externallyManagedSectionPreviews[key]) return externallyManagedSectionPreviews[key];
  return "Live";
}

function getSectionDotClass(key: string, meta: SectionStatus | undefined): string {
  if (LOCKED_SECTION_KEYS.has(key)) return "bg-muted-foreground/40";
  if (!meta || !meta.isEnabled) return "bg-muted-foreground/40";
  return "bg-accent";
}

function useSectionStatuses() {
  const [statuses, setStatuses] = useState<Record<string, SectionStatus>>({});

  useEffect(() => {
    supabase
      .from("page_content")
      .select("section_key, content")
      .eq("page_slug", "homepage")
      .then(({ data }) => {
        const map: Record<string, SectionStatus> = {};
        (data || []).forEach((row: any) => {
          const content = row.content;
          const hasStoredContent = content && typeof content === "object" && Object.keys(content).length > 0;
          const fallbackPreview = externallyManagedSectionPreviews[row.section_key] || defaultBackedSectionPreviews[row.section_key];
          const hasContent = Boolean(hasStoredContent || fallbackPreview);
          const preview = extractSectionPreview(content);
          const isEnabled = content?.is_enabled !== false;
          map[row.section_key] = {
            hasContent,
            preview: hasStoredContent
              ? (preview || "Content configured")
              : (fallbackPreview || null),
            isEnabled,
            selectedCount: selectedCountFromContent(row.section_key, content),
          };
        });

        SECTION_KEYS.forEach((key) => {
          if (map[key]) return;
          const fallbackPreview = externallyManagedSectionPreviews[key] || defaultBackedSectionPreviews[key];
          if (fallbackPreview) {
            map[key] = { hasContent: true, preview: fallbackPreview, isEnabled: true, selectedCount: 0 };
            return;
          }
          map[key] = { hasContent: false, preview: null, isEnabled: true, selectedCount: 0 };
        });

        setStatuses(map);
      });
  }, []);

  return { statuses, setStatuses };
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
    <div data-help="homepage-save-state" className={cn("inline-flex items-center gap-2 rounded-full bg-card border border-border px-3 py-1.5 text-xs font-medium", config.text)}>
      <span className={cn("h-2 w-2 rounded-full shrink-0", config.dot)} />
      {config.label}
    </div>
  );
}

function StatusPill({ enabled }: { enabled: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider",
        enabled ? "bg-accent/15 text-accent" : "bg-muted text-muted-foreground"
      )}
    >
      {enabled ? "Visible" : "Hidden"}
    </span>
  );
}

// Sections whose preview cards can be dragged to rearrange them (they render
// `data-cms-card` anchors and are wired to the card arranger).
const ARRANGEABLE_SECTION_KEYS = new Set(["classes", "coaches"]);

// The real public-site components, lazy-loaded so they don't bloat the editor chunk.
// Default exports, mirroring how Index.tsx loads them.
const PREVIEW_COMPONENTS: Record<string, React.LazyExoticComponent<React.ComponentType<any>>> = {
  hero: lazy(() => import("@/components/Hero")),
  community: lazy(() => import("@/components/Community")),
  schedule: lazy(() => import("@/components/Schedule")),
  coming_up: lazy(() => import("@/components/ComingUp")),
  special_classes: lazy(() => import("@/components/SpecialClasses")),
  gallery: lazy(() => import("@/components/GalleryPreview")),
  classes: lazy(() => import("@/components/Classes")),
  coaches: lazy(() => import("@/components/Coaches")),
  testimonials: lazy(() => import("@/components/Testimonials")),
  pricing: lazy(() => import("@/components/PricingSection")),
  faq: lazy(() => import("@/components/FAQSection")),
  cta: lazy(() => import("@/components/CTASection")),
  location: lazy(() => import("@/components/LocationSection")),
  work_with_us: lazy(() => import("@/components/WorkWithUs")),
  header: lazy(() => import("@/components/Header")),
  footer: lazy(() => import("@/components/Footer")),
};

// Render the preview at the canonical desktop design width (matches the homepage's
// `.hero-nav-container` max-width of 1440px). At the live `window.innerWidth`, wide screens
// would show the 1440-capped content floating in empty side margins once scaled into the pane.
const PREVIEW_DESIGN_WIDTH = HOMEPAGE_PREVIEW_DESIGN_WIDTH;

// A preview can throw if its section data is in an unexpected shape - keep that
// contained so a bad preview never takes down the whole editor.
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
          Preview unavailable for this section.
        </div>
      );
    }
    return this.props.children;
  }
}

// Scoped styling for inline-editable preview nodes (hover ring, focus/active tint,
// editability dot). Mounted only while the editor is open, so it never touches the
// public site. Lives inside the `.cms-preview` frame.
const PREVIEW_INLINE_STYLE = `
.cms-preview [data-cms-field] {
  pointer-events: auto;
  cursor: text;
  border-radius: 4px;
  outline: none;
  caret-color: hsl(var(--accent));
  /* contenteditable makes browsers break long words mid-character; the live site
     doesn't. Reset to normal so headings wrap exactly like the real page. */
  word-break: normal;
  overflow-wrap: normal;
  transition: box-shadow .15s ease, background-color .15s ease;
}
.cms-preview [data-cms-field]::selection {
  background-color: hsl(var(--accent) / 0.3);
}
.cms-preview [data-cms-field]:hover {
  box-shadow: 0 0 0 2px hsl(var(--accent) / 0.4);
}
.cms-preview [data-cms-field]:focus,
.cms-preview [data-cms-field].cms-active {
  box-shadow: 0 0 0 2px hsl(var(--accent));
  background-color: hsl(var(--accent) / 0.12);
}
.cms-preview [data-cms-field].cms-active::after {
  content: "";
  position: absolute;
}
.cms-preview [data-cms-field]:empty::before {
  content: attr(data-ph);
  opacity: 0.5;
  font-style: italic;
}
/* Inline card arranging: the cards of a grid section are draggable right in the
   preview (the frame itself is pointer-events:none, so they opt back in). */
.cms-preview [data-cms-card] {
  pointer-events: auto;
  cursor: grab;
  transition: box-shadow .15s ease, opacity .15s ease;
}
.cms-preview [data-cms-card]:hover {
  box-shadow: 0 0 0 3px hsl(var(--accent) / 0.55);
}
.cms-preview [data-cms-card].cms-card-dragging {
  opacity: 0.35;
  cursor: grabbing;
}
.cms-preview [data-cms-card].cms-card-over {
  box-shadow: 0 0 0 3px hsl(var(--accent)), 0 0 0 7px hsl(var(--accent) / 0.25);
}
`;

function HeaderPreviewStage({ children }: { children: ReactNode }) {
  const { data: heroData } = useHomepageSection("hero");
  const backgroundImageUrl = String(heroData?.background_image_url || "").trim();
  const backgroundImageSrc = backgroundImageUrl
    ? getOptimizedImageUrl(backgroundImageUrl, { width: PREVIEW_DESIGN_WIDTH, quality: 80, format: "webp" })
    : "";

  return (
    <div className="relative min-h-[180px] overflow-hidden bg-black">
      {backgroundImageSrc ? (
        <img
          src={backgroundImageSrc}
          alt=""
          className="absolute inset-0 h-full w-full object-cover object-top"
          aria-hidden="true"
        />
      ) : null}
      <div className="absolute inset-0 bg-black/90" aria-hidden="true" />
      <div className="relative z-10">{children}</div>
    </div>
  );
}

// Renders the real homepage section in a scaled frame. Text nodes tagged with
// `data-cms-field` become inline-editable and stay highlight-linked to their form
// input. Reflects live edits via the mirrored React Query cache.
function LivePreview({ sectionKey }: { sectionKey: string }) {
  const Comp = PREVIEW_COMPONENTS[sectionKey];
  const needsClasses = sectionKey === "classes";
  const { data: classesData } = useClasses({ enabled: needsClasses, staleTime: 10 * 60 * 1000 });
  const { activeField, setActiveField } = useInlineEdit();

  // Height of the scroll window - long sections scroll inside this; short ones shrink to fit.
  const PREVIEW_WINDOW_HEIGHT = 620;
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  const [frameH, setFrameH] = useState(280);
  const [sizerH, setSizerH] = useState(280);
  // Most sections render at the fixed desktop width (1440) and scale down to fit the pane.
  // The header renders at the real viewport width instead: its layout (7.5vw padding, viewport
  // media queries, logo/login offsets) depends on it, and any other width misplaces the logo/login.
  const isFullBleed = sectionKey === "header";
  const [designWidth, setDesignWidth] = useState(PREVIEW_DESIGN_WIDTH);
  const [reloadKey, setReloadKey] = useState(0);
  const activeFieldRef = useRef<string | null>(null);
  activeFieldRef.current = activeField;
  // Id of the card currently being dragged inside the preview.
  const draggingCardRef = useRef<string | null>(null);

  useEffect(() => {
    const recompute = () => {
      const cw = outerRef.current?.clientWidth ?? PREVIEW_DESIGN_WIDTH;
      // Header: the real viewport width; other sections: the fixed 1440 width (see above).
      const vw = typeof window !== "undefined" && window.innerWidth ? window.innerWidth : cw;
      const dw = isFullBleed ? vw : PREVIEW_DESIGN_WIDTH;
      const s = isFullBleed ? (dw > 0 ? cw / dw : 1) : getHomepagePreviewGeometry(cw).scale;
      const ih = innerRef.current?.scrollHeight ?? 0;
      // Full scaled height of the section; the sizer reserves it so the scaled
      // (transform-only) content scrolls without leaving empty space.
      const fullH = Math.max(120, Math.round(ih * s));
      setDesignWidth(dw);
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
  }, [sectionKey]);

  // Make tagged nodes editable + keep the active highlight in sync as the preview
  // DOM re-renders (e.g. after a live edit). MutationObserver re-applies on change.
  useEffect(() => {
    const root = innerRef.current;
    if (!root) return;

    const decorate = () => {
      const nodes = root.querySelectorAll<HTMLElement>("[data-cms-field]");
      nodes.forEach((node) => {
        if (node.getAttribute("contenteditable") !== "true") {
          node.setAttribute("contenteditable", "true");
          node.setAttribute("spellcheck", "false");
        }
        node.classList.toggle("cms-active", node.dataset.cmsField === activeFieldRef.current);
      });
      // Card grids (Classes / Coaches) are rearranged by dragging the card itself.
      root.querySelectorAll<HTMLElement>("[data-cms-card]").forEach((card) => {
        if (card.getAttribute("draggable") !== "true") card.setAttribute("draggable", "true");
        if (!card.title) card.title = "Drag to move this card";
      });
    };

    decorate();
    const mo = new MutationObserver(decorate);
    mo.observe(root, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [sectionKey]);

  // Re-apply highlight when the active field changes from the form side.
  useEffect(() => {
    const root = innerRef.current;
    if (!root) return;
    root.querySelectorAll<HTMLElement>("[data-cms-field]").forEach((node) => {
      node.classList.toggle("cms-active", node.dataset.cmsField === activeField);
    });
  }, [activeField, sectionKey]);

  // Delegated inline-edit handlers: focus → highlight; blur/Enter → commit.
  useEffect(() => {
    const root = innerRef.current;
    if (!root) return;

    const fieldOf = (target: EventTarget | null): HTMLElement | null => {
      const el = target as HTMLElement | null;
      return el?.closest?.("[data-cms-field]") as HTMLElement | null;
    };

    const onFocusIn = (e: FocusEvent) => {
      const node = fieldOf(e.target);
      if (node?.dataset.cmsField) setActiveField(node.dataset.cmsField);
    };
    const onFocusOut = (e: FocusEvent) => {
      const node = fieldOf(e.target);
      if (!node?.dataset.cmsField) return;
      window.dispatchEvent(
        new CustomEvent("homepage-inline-edit", {
          detail: { sectionKey, field: node.dataset.cmsField, value: node.textContent ?? "" },
        })
      );
      setActiveField(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const node = fieldOf(e.target);
      if (!node) return;
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        node.blur();
      }
      if (e.key === "Escape") node.blur();
    };

    // A click in the preview must never take the admin anywhere - they click a
    // CTA to edit its label. preventDefault() only stops a plain link; a button
    // navigates from its React onClick (`navigate()`, `window.open`), so the
    // click is stopped in the capture phase, before it reaches React's root
    // listener. State toggles (filters, accordions, tabs, day picker) carry
    // aria-pressed/-expanded/-selected and keep working - unless the click is
    // on editable text.
    const onClickCapture = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const control = target?.closest?.('a, button, [role="button"], [role="link"]') as HTMLElement | null;
      if (!control || !root.contains(control)) return;
      e.preventDefault();
      const isToggle =
        control.hasAttribute("aria-pressed") ||
        control.hasAttribute("aria-expanded") ||
        control.hasAttribute("aria-selected") ||
        control.getAttribute("role") === "tab";
      const onEditableText = !!fieldOf(target) || !!control.querySelector("[data-cms-field]");
      if (!isToggle || onEditableText) e.stopPropagation();
    };

    const cardOf = (target: EventTarget | null): HTMLElement | null =>
      (target as HTMLElement | null)?.closest?.("[data-cms-card]") as HTMLElement | null;

    const clearCardMarks = () => {
      root.querySelectorAll<HTMLElement>("[data-cms-card]").forEach((card) => {
        card.classList.remove("cms-card-dragging", "cms-card-over");
      });
    };

    const onDragStart = (e: DragEvent) => {
      const card = cardOf(e.target);
      if (!card?.dataset.cmsCard) return;
      draggingCardRef.current = card.dataset.cmsCard;
      card.classList.add("cms-card-dragging");
      // Firefox refuses to start a drag without payload.
      e.dataTransfer?.setData("text/plain", card.dataset.cmsCard);
      if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
    };
    const onDragOver = (e: DragEvent) => {
      if (!draggingCardRef.current) return;
      const card = cardOf(e.target);
      if (!card) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
      if (card.dataset.cmsCard !== draggingCardRef.current) card.classList.add("cms-card-over");
    };
    const onDragLeave = (e: DragEvent) => {
      cardOf(e.target)?.classList.remove("cms-card-over");
    };
    const onDrop = (e: DragEvent) => {
      const fromId = draggingCardRef.current;
      const card = cardOf(e.target);
      const toId = card?.dataset.cmsCard;
      draggingCardRef.current = null;
      clearCardMarks();
      if (!fromId || !toId || fromId === toId) return;
      e.preventDefault();
      window.dispatchEvent(
        new CustomEvent("homepage-card-reorder", { detail: { sectionKey, fromId, toId } })
      );
    };
    const onDragEnd = () => {
      draggingCardRef.current = null;
      clearCardMarks();
    };

    root.addEventListener("focusin", onFocusIn);
    root.addEventListener("focusout", onFocusOut);
    root.addEventListener("keydown", onKeyDown);
    root.addEventListener("click", onClickCapture, true);
    root.addEventListener("dragstart", onDragStart);
    root.addEventListener("dragover", onDragOver);
    root.addEventListener("dragleave", onDragLeave);
    root.addEventListener("drop", onDrop);
    root.addEventListener("dragend", onDragEnd);
    return () => {
      root.removeEventListener("focusin", onFocusIn);
      root.removeEventListener("focusout", onFocusOut);
      root.removeEventListener("keydown", onKeyDown);
      root.removeEventListener("click", onClickCapture, true);
      root.removeEventListener("dragstart", onDragStart);
      root.removeEventListener("dragover", onDragOver);
      root.removeEventListener("dragleave", onDragLeave);
      root.removeEventListener("drop", onDrop);
      root.removeEventListener("dragend", onDragEnd);
    };
  }, [sectionKey, setActiveField]);

  if (!Comp) return null;

  return (
    <div className="space-y-2 mb-5">
      <style>{PREVIEW_INLINE_STYLE}</style>
      <div className="flex items-center justify-between">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground/60">
          Preview · click text to edit
          {ARRANGEABLE_SECTION_KEYS.has(sectionKey) ? " · drag cards to rearrange" : " · scroll to explore"}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            data-help="homepage-preview-refresh"
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground transition-colors"
            title="Reload the preview"
          >
            <RefreshCw className="w-3.5 h-3.5" />Refresh
          </button>
          <button
            type="button"
            onClick={() => window.open("/", "_blank")}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />Open live page
          </button>
        </div>
      </div>
      <div
        ref={outerRef}
        data-help="homepage-preview"
        className="relative overflow-y-auto overflow-x-hidden rounded-xl border border-border bg-background
          [&::-webkit-scrollbar]:w-1.5
          [&::-webkit-scrollbar-track]:bg-transparent
          [&::-webkit-scrollbar-thumb]:bg-sage/40
          [&::-webkit-scrollbar-thumb]:rounded-full
          [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
        style={{ height: frameH, scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}
      >
        {/* Sizer reserves the scaled height so the page scrolls naturally. */}
        <div style={{ height: sizerH, position: "relative" }}>
          <div
            ref={innerRef}
            className="cms-preview"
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
                  {needsClasses ? (
                    <Comp classesData={classesData} />
                  ) : sectionKey === "header" ? (
                    <HeaderPreviewStage>
                      <Comp previewMode />
                    </HeaderPreviewStage>
                  ) : (
                    <Comp />
                  )}
                </CmsPreviewProvider>
              </Suspense>
            </PreviewErrorBoundary>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function HomepageEditor() {
  const [activeSection, setActiveSection] = useState("hero");
  const [topSaveState, setTopSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [orderedSections, setOrderedSections] = useState<string[]>(SECTION_KEYS);
  const [draggingSection, setDraggingSection] = useState<string | null>(null);
  const [dragOverSection, setDragOverSection] = useState<string | null>(null);
  const [orderHistory, setOrderHistory] = useState<string[][]>([]);
  /** The saved order could not be read: the list shows the default order, which must not be saved over it. */
  const [orderLoadError, setOrderLoadError] = useState<unknown>(null);
  const [redoHistory, setRedoHistory] = useState<string[][]>([]);
  const [lastOrderSavedAt, setLastOrderSavedAt] = useState<Date | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [visibilitySavingKey, setVisibilitySavingKey] = useState<string | null>(null);
  const [activeField, setActiveField] = useState<string | null>(null);
  const { toast } = useToast();
  const confirm = useConfirm();
  const { statuses, setStatuses } = useSectionStatuses();
  const qc = useQueryClient();
  // Warns (with a visual diff) before switching sections or leaving the editor
  // while the active section still has unsaved edits.
  const { guard, Provider: UnsavedGuardProvider, dialogProps } = useUnsavedGuardHost();
  const navigate = useNavigate();

  const sectionByKey = (key: string) => SECTIONS.find((section) => section.key === key);

  const saveSectionOrder = async (keys: string[]) => {
    if (orderLoadError) {
      throw new FailureWithCause(
        "The saved order couldn't be read, so the list shows the default order — saving it could replace yours. Reload the page and try again.",
        orderLoadError,
      );
    }
    const payload = keys.map((key, index) => ({
      page_slug: "homepage",
      section_key: key,
      order: index,
      is_published: true,
      updated_at: new Date().toISOString(),
    }));

    const { error } = await supabase
      .from("page_content")
      .upsert(payload, { onConflict: "page_slug,section_key" });

    if (error) throw error;
  };

  const moveSection = async (sourceKey: string, targetKey: string) => {
    if (sourceKey === targetKey) return;
    if (LOCKED_SECTION_KEYS.has(sourceKey) || LOCKED_SECTION_KEYS.has(targetKey)) return;
    // Before the order or its undo history changes on screen.
    if (refusedOffline("Couldn't save the section order")) return;

    const previousOrder = [...orderedSections];
    const nextOrder = [...orderedSections];
    const fromIndex = nextOrder.indexOf(sourceKey);
    const toIndex = nextOrder.indexOf(targetKey);
    if (fromIndex < 0 || toIndex < 0) return;

    nextOrder.splice(fromIndex, 1);
    nextOrder.splice(toIndex, 0, sourceKey);
    setOrderHistory((prev) => [...prev, previousOrder]);
    setRedoHistory([]);
    setOrderedSections(nextOrder);

    try {
      await saveSectionOrder(nextOrder);
      setLastOrderSavedAt(new Date());
      toast({ title: "Section order saved", description: "Homepage section order updated." });
    } catch (error) {
      setOrderedSections(previousOrder);
      showFailureToast({ title: "Couldn't save the section order", error, unchanged: "The order is as it was." });
    }
  };

  const toggleSectionVisibility = async (sectionKey: string, currentValue: boolean) => {
    const nextValue = !currentValue;
    const sectionLabel = sectionByKey(sectionKey)?.label || sectionKey;
    const confirmed = await confirm({
      title: `${nextValue ? "SHOW" : "HIDE"} SECTION`,
      description: `${nextValue ? "Show" : "Hide"} ${sectionLabel} on homepage?`,
      confirmLabel: nextValue ? "Show" : "Hide",
    });
    if (!confirmed) return;

    try {
      refuseWhileOffline("change");
      setVisibilitySavingKey(sectionKey);
      const { data: existingRow, error: readError } = await supabase
        .from("page_content")
        .select("content")
        .eq("page_slug", "homepage")
        .eq("section_key", sectionKey)
        .maybeSingle();
      // Writing over a row that could not be read would replace its whole content with the switch alone.
      if (readError) throw readError;

      const mergedContent = {
        ...((existingRow?.content as Record<string, any>) || {}),
        is_enabled: nextValue,
      };

      const { error } = await supabase
        .from("page_content")
        .upsert(
          {
            page_slug: "homepage",
            section_key: sectionKey,
            content: mergedContent,
            is_published: true,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "page_slug,section_key" }
        );

      if (error) throw error;

      toast({
        title: "Visibility updated",
        description: `${sectionLabel} is now ${nextValue ? "visible" : "hidden"}.`,
      });
      setStatuses((prev) => {
        const current = prev[sectionKey];
        return {
          ...prev,
          [sectionKey]: {
            hasContent: current?.hasContent ?? false,
            preview: current?.preview ?? null,
            isEnabled: nextValue,
            selectedCount: current?.selectedCount ?? 0,
          },
        };
      });
      await refreshHomepageSectionCache(qc, sectionKey);
    } catch (error) {
      showFailureToast({ title: `Couldn't ${nextValue ? "show" : "hide"} ${sectionLabel}`, error, unchanged: "Nothing was changed." });
    } finally {
      setVisibilitySavingKey(null);
    }
  };

  const handleUndoReorder = async () => {
    if (orderHistory.length === 0) return;
    if (refusedOffline("Couldn't undo the reorder")) return;
    const previousOrder = orderHistory[orderHistory.length - 1];
    const currentOrder = [...orderedSections];

    setOrderHistory((prev) => prev.slice(0, -1));
    setRedoHistory((prev) => [...prev, currentOrder]);
    setOrderedSections(previousOrder);

    try {
      await saveSectionOrder(previousOrder);
      setLastOrderSavedAt(new Date());
      toast({ title: "Reorder undone", description: "Previous section order restored." });
    } catch (error) {
      setOrderedSections(currentOrder);
      showFailureToast({ title: "Couldn't undo the reorder", error, unchanged: "The order is as it was." });
    }
  };

  const handleRedoReorder = async () => {
    if (redoHistory.length === 0) return;
    if (refusedOffline("Couldn't redo the reorder")) return;
    const nextOrder = redoHistory[redoHistory.length - 1];
    const currentOrder = [...orderedSections];

    setRedoHistory((prev) => prev.slice(0, -1));
    setOrderHistory((prev) => [...prev, currentOrder]);
    setOrderedSections(nextOrder);

    try {
      await saveSectionOrder(nextOrder);
      setLastOrderSavedAt(new Date());
      toast({ title: "Reorder redone", description: "Section order re-applied." });
    } catch (error) {
      setOrderedSections(currentOrder);
      showFailureToast({ title: "Couldn't redo the reorder", error, unchanged: "The order is as it was." });
    }
  };

  const triggerSectionSave = (sectionKey: string) => {
    const saveBtn = document.querySelector(
      `[data-section-editor="${sectionKey}"] [data-homepage-save-trigger="true"]`
    ) as HTMLButtonElement | null;
    if (!saveBtn) {
      setTopSaveState("error");
      setTimeout(() => setTopSaveState("idle"), 1000);
      return;
    }
    saveBtn.click();
  };

  useEffect(() => {
    const onSaveState = (event: Event) => {
      const custom = event as CustomEvent<{ sectionKey: string; state: "idle" | "saving" | "saved" | "error" }>;
      if (!custom.detail || custom.detail.sectionKey !== activeSection) return;
      setTopSaveState(custom.detail.state);
      if (custom.detail.state === "saved") {
        setLastSavedAt(new Date());
      }
      if (custom.detail.state === "error") {
        setTimeout(() => setTopSaveState("idle"), 1000);
      }
    };

    window.addEventListener("homepage-save-state", onSaveState as EventListener);
    return () => window.removeEventListener("homepage-save-state", onSaveState as EventListener);
  }, [activeSection]);

  useEffect(() => {
    setTopSaveState("idle");
    setActiveField(null);
  }, [activeSection]);

  useEffect(() => {
    supabase
      .from("page_content")
      .select("section_key, order")
      .eq("page_slug", "homepage")
      .then(({ data, error }) => {
        // A failed read keeps the default order on screen and blocks saving it.
        if (error) {
          setOrderLoadError(error);
          return;
        }
        // A section with no saved number yet goes last, before the footer - where the homepage shows it.
        const byOrder = mergeSectionOrder((data || []) as { section_key: string; order: number | null }[], SECTION_KEYS);
        setOrderedSections(byOrder);
      });
  }, []);

  const activeSectionDef = sectionByKey(activeSection);
  const activeMeta = statuses[activeSection];
  const activeIsEnabled = activeMeta?.isEnabled ?? true;
  const activeIsLocked = LOCKED_SECTION_KEYS.has(activeSection);
  const activeManager = EXTERNAL_MANAGERS[activeSection];
  const visibleCount = SECTION_KEYS.filter((k) => statuses[k]?.isEnabled ?? true).length;

  const utilityBtn =
    "rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none";

  return (
    <UnsavedGuardProvider>
    <div className="space-y-4">
      <UnsavedChangesDialog {...dialogProps} />
      <AdminPageHeader
        title="HOMEPAGE EDITOR"
        subtitle="Compose your public homepage — toggle visibility, reorder, and edit each section."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <SaveStatePill state={topSaveState} lastSavedAt={lastSavedAt} />
            <button
              type="button"
              className={utilityBtn}
              onClick={handleUndoReorder}
              data-help="homepage-undo"
              disabled={orderHistory.length === 0}
              aria-label="Undo section reorder"
              title="Undo section reorder"
            >
              <Undo2 className="w-4 h-4 text-foreground" />
            </button>
            <button
              type="button"
              className={utilityBtn}
              onClick={handleRedoReorder}
              data-help="homepage-redo"
              disabled={redoHistory.length === 0}
              aria-label="Redo section reorder"
              title="Redo section reorder"
            >
              <Redo2 className="w-4 h-4 text-foreground" />
            </button>
            <button
              type="button"
              className={utilityBtn}
              onClick={() => window.open("/", "_blank")}
              data-help="homepage-open-live"
              aria-label="Preview homepage"
              title="Preview homepage"
            >
              <ExternalLink className="w-4 h-4 text-foreground" />
            </button>
            <button
              type="button"
              onClick={() => triggerSectionSave(activeSection)}
              disabled={topSaveState === "saving"}
              data-help="homepage-save"
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
            >
              {topSaveState === "saving" ? <Loader2 className="w-4 h-4 animate-spin" /> : topSaveState === "saved" ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
              {topSaveState === "saving" ? "Saving…" : topSaveState === "saved" ? "Saved!" : "Save Changes"}
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-4 items-start">
        {/*  Left rail: section list  */}
        <aside data-help="homepage-sections" className="rounded-2xl border border-border bg-card/40 p-3">
          <div className="px-1.5 pt-1 pb-3">
            <div className="flex items-center gap-2">
              <span className="h-3 w-1 rounded-full bg-accent" />
              <h2 className="text-xs font-black uppercase tracking-[0.14em] text-foreground">Sections</h2>
            </div>
            <p className="text-[11px] leading-relaxed text-muted-foreground mt-1.5">
              Toggle visibility, reorder, and pick the section to edit. System sections can't be reordered.
            </p>
            <div data-help="homepage-visible-count" className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-muted/40 px-2.5 py-1 text-[11px] font-semibold">
              <span className="uppercase tracking-wide text-muted-foreground/60">Visible</span>
              <span className="text-foreground">{visibleCount}</span>
              <span className="text-muted-foreground/40">/ {SECTION_KEYS.length}</span>
            </div>
          </div>

          <div data-help="homepage-section-list" className="space-y-1.5">
            {orderedSections.map((sectionKey) => {
              const section = sectionByKey(sectionKey);
              if (!section) return null;
              const isActive = activeSection === section.key;
              const isLockedSection = LOCKED_SECTION_KEYS.has(section.key);
              const Icon = section.icon;
              const meta = statuses[section.key];
              const isEnabled = meta?.isEnabled ?? true;
              const subLine = getSectionSubLine(section.key, meta);
              const dotClass = getSectionDotClass(section.key, meta);
              const isOver = draggingSection && dragOverSection === section.key && draggingSection !== section.key;

              return (
                <div
                  key={section.key}
                  data-help="homepage-section"
                  data-help-current={isActive ? "" : undefined}
                  draggable={!isLockedSection}
                  onDragStart={() => {
                    if (isLockedSection) return;
                    setDraggingSection(section.key);
                  }}
                  onDragEnter={(e) => {
                    e.preventDefault();
                    if (isLockedSection) return;
                    setDragOverSection(section.key);
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={async (e) => {
                    e.preventDefault();
                    if (!draggingSection) return;
                    if (isLockedSection) return;
                    await moveSection(draggingSection, section.key);
                    setDraggingSection(null);
                    setDragOverSection(null);
                  }}
                  onDragEnd={() => {
                    setDraggingSection(null);
                    setDragOverSection(null);
                  }}
                  onClick={() => guard(() => setActiveSection(section.key))}
                  className={cn(
                    "group relative flex items-center gap-2.5 rounded-xl border px-2.5 py-2.5 cursor-pointer transition-colors",
                    isActive ? "border-accent bg-accent/5" : "border-border bg-card hover:border-accent/40",
                    isLockedSection && !isActive && "bg-muted/30",
                    isOver && "border-accent border-dashed bg-accent/10"
                  )}
                >
                  <span
                    className={cn(
                      "shrink-0 -ml-0.5 text-muted-foreground/40",
                      isLockedSection ? "opacity-30" : "cursor-grab active:cursor-grabbing group-hover:text-muted-foreground"
                    )}
                    onClick={(e) => e.stopPropagation()}
                    data-help="homepage-section-grip"
                    title={isLockedSection ? "Position locked" : "Drag to reorder"}
                  >
                    {isLockedSection ? <Lock className="w-3.5 h-3.5" /> : <GripVertical className="w-4 h-4" />}
                  </span>

                  <div className={cn("rounded-lg p-2 shrink-0", isActive ? "bg-accent/15" : "bg-muted/50")}>
                    <Icon className={cn("w-4 h-4", isActive ? "text-accent" : "text-foreground/70")} />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-semibold truncate">{section.label}</p>
                      {isLockedSection && (
                        <span className="rounded bg-muted px-1 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                          SYS
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", dotClass)} />
                      <p className="text-[11px] text-muted-foreground truncate">{subLine}</p>
                    </div>
                  </div>

                  <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                    <Switch
                      data-help="homepage-section-switch"
                      className="scale-90"
                      checked={isEnabled}
                      disabled={isLockedSection || visibilitySavingKey === section.key}
                      onCheckedChange={() => toggleSectionVisibility(section.key, isEnabled)}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/*  Right editor pane  */}
        <section className="rounded-2xl border border-border bg-card/40 overflow-hidden">
          <div data-help="homepage-editor-head" className="px-5 pt-5 pb-4 border-b border-border/60">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground/60">
                  {activeIsLocked ? "System Section" : "Homepage Section"}
                </p>
                <div className="flex items-center gap-2.5 mt-1.5">
                  <h1 className="text-2xl font-black tracking-tight text-foreground">{activeSectionDef?.label}</h1>
                  <StatusPill enabled={activeIsEnabled} />
                </div>
                {sectionDescriptions[activeSection] && (
                  <p className="text-sm text-muted-foreground mt-1.5 max-w-2xl">{sectionDescriptions[activeSection]}</p>
                )}
              </div>
              <div className="flex flex-col items-end gap-2 shrink-0">
                <span className="font-mono text-[11px] text-muted-foreground/50">page_content · {activeSection}</span>
                {activeManager && (
                  <button
                    type="button"
                    onClick={() => navigate(activeManager.path)}
                    data-help="homepage-open-manager"
                    className="rounded-xl bg-card border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:border-accent/50 transition-colors inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />Open {activeManager.label}
                  </button>
                )}
              </div>
            </div>

            {activeIsLocked && (
              <div className="mt-3 flex items-start gap-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-3">
                <Lock className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                <p className="text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">System section.</span> Header and Footer always render — toggle individual elements below instead of hiding the whole block.
                </p>
              </div>
            )}
          </div>

          <div
            key={activeSection}
            data-section-editor={activeSection}
            className="group/form px-5 py-5
              [&_input]:rounded-xl [&_input]:bg-card [&_input]:border-border [&_input]:transition-colors
              [&_input:focus-visible]:ring-0 [&_input:focus-visible]:ring-offset-0 [&_input:focus-visible]:border-accent [&_input:focus-visible]:bg-accent/5
              [&_textarea]:rounded-xl [&_textarea]:bg-card [&_textarea]:border-border [&_textarea]:transition-colors
              [&_textarea:focus-visible]:ring-0 [&_textarea:focus-visible]:ring-offset-0 [&_textarea:focus-visible]:border-accent [&_textarea:focus-visible]:bg-accent/5"
          >
            <InlineEditContext.Provider value={{ activeField, setActiveField }}>
              <LivePreview sectionKey={activeSection} />

              <ResizeTip className="mb-4" />
              <SectionEditor sectionKey={activeSection} />
            </InlineEditContext.Provider>

            <div className="flex items-center justify-between gap-3 mt-6 pt-4 border-t border-border/60">
              <p className="text-xs text-muted-foreground">Changes apply to the live homepage on save.</p>
              <button
                type="button"
                onClick={() => triggerSectionSave(activeSection)}
                disabled={topSaveState === "saving"}
                data-help="homepage-bottom-save"
                className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
              >
                {topSaveState === "saving" ? <Loader2 className="w-4 h-4 animate-spin" /> : topSaveState === "saved" ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
                {topSaveState === "saving" ? "Saving…" : topSaveState === "saved" ? "Saved!" : "Save Changes"}
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
    </UnsavedGuardProvider>
  );
}
