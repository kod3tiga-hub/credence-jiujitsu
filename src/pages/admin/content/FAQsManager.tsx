import { StatusChip } from "@/components/shared/StatusChip";
import { FEATURED_TAG_CLS } from "@/lib/tagStyles";
import { useState, useMemo } from "react";
import { useConfirm } from "@/components/shared/ConfirmDialogProvider";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQuery } from "@tanstack/react-query";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Plus, Search, Edit, Trash2, Save, GripVertical, Tag, RefreshCw, Star, StarOff } from "lucide-react";
import { BulkActionBar, RowSelectCheckbox } from "@/components/admin/BulkActionBar";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { toast } from "@/hooks/use-toast";
import { FAILURE_NEXT_FORM_KEPT, showFailureToast } from "@/components/shared/failureToast";
import { FailureWithCause } from "@/lib/failureMessage";
import { refuseWhileOffline } from "@/lib/offline";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS, FORM_TEXTAREA_CLS } from "@/lib/formStyles";
import { deletedNothing, toastNotDeleted } from "@/lib/adminDelete";

interface FAQ {
  id: string;
  question: string;
  answer: string;
  category: string | null;
  display_order: number | null;
  order: number | null;
  is_published: boolean | null;
  is_featured: boolean | null;
}

const faqSchema = z.object({
  question: z.string().min(5, "Question must be at least 5 characters"),
  answer: z.string().min(10, "Answer must be at least 10 characters"),
  category: z.string().min(1, "Category is required"),
  display_order: z.number().int().min(0),
  is_published: z.boolean(),
});
type FAQFormValues = z.infer<typeof faqSchema>;

/** The FAQ change itself saved; the homepage's FAQ list, synced after it, did not update. */
class HomepageFaqSyncError extends FailureWithCause {
  constructor(cause: unknown) {
    super("The FAQ change was saved, but the homepage's FAQ list didn't update. Check it in the Homepage editor's FAQ section.", cause);
  }
}

/** A failed FAQ action; a failed homepage sync after it gets its own title, since the change itself saved. */
function showFaqFailure(failure: Parameters<typeof showFailureToast>[0]) {
  showFailureToast(failure.error instanceof HomepageFaqSyncError ? { title: "The homepage FAQ list didn't update", error: failure.error } : failure);
}

export default function FAQsManager() {
  const confirm = useConfirm();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [newCategoryInput, setNewCategoryInput] = useState("");
  const [showNewCategory, setShowNewCategory] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const {
    register: registerFaq,
    handleSubmit: handleFaqSubmit,
    reset: resetFaq,
    setValue: setFaqValue,
    watch: watchFaq,
    formState: { errors: faqErrors },
  } = useForm<FAQFormValues>({
    resolver: zodResolver(faqSchema),
    defaultValues: { question: "", answer: "", category: "general", display_order: 1, is_published: true },
  });
  const formCategory = watchFaq("category");
  const formIsPublished = watchFaq("is_published");

  const fetchFAQs = async (): Promise<FAQ[]> => {
    const { data, error } = await supabase
      .from("faqs")
      .select("*")
      .order("display_order", { ascending: true })
      .order("order", { ascending: true });
    if (error) throw error;
    return (data as FAQ[]) || [];
  };

  const faqsQuery = useQuery({
    queryKey: ["admin", "faqs"],
    queryFn: fetchFAQs,
    staleTime: 60_000,
  });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data: faqs = [], isPending: loading, refetch } = faqsQuery;

  const existingCategories = useMemo(() => {
    const cats = [...new Set(faqs.map((f) => f.category).filter(Boolean))] as string[];
    return cats.sort();
  }, [faqs]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    faqs.forEach((f) => {
      const cat = f.category || "uncategorized";
      counts[cat] = (counts[cat] || 0) + 1;
    });
    return counts;
  }, [faqs]);

  const byDisplayOrder = (a: FAQ, b: FAQ) => {
    const aOrder = typeof a.display_order === "number" ? a.display_order : (a.order || 0);
    const bOrder = typeof b.display_order === "number" ? b.display_order : (b.order || 0);
    return aOrder - bOrder;
  };

  const syncHomepageSelectionFromFeatured = async (sourceFaqs: FAQ[] | undefined) => {
    // A list that failed to reload would read as "nothing featured" and empty the homepage's list.
    if (!sourceFaqs) throw new HomepageFaqSyncError(new Error("The FAQ list did not reload before the homepage sync."));
    const featuredIds = sourceFaqs
      .filter((f) => f.is_featured && f.is_published !== false)
      .sort(byDisplayOrder)
      .map((f) => f.id);

    const { data: row, error: readError } = await supabase
      .from("page_content")
      .select("content")
      .eq("page_slug", "homepage")
      .eq("section_key", "faq")
      .maybeSingle();
    // Writing over a row that could not be read would replace the whole FAQ section with the list alone.
    if (readError) throw new HomepageFaqSyncError(readError);

    const currentContent = (row?.content as Record<string, any> | null) || {};
    const nextContent: Record<string, any> = {
      ...currentContent,
      selected_faq_ids: featuredIds,
    };
    if (featuredIds.length > 0) nextContent.item_limit = featuredIds.length;

    const { error } = await supabase
      .from("page_content")
      .upsert(
        {
          page_slug: "homepage",
          section_key: "faq",
          content: nextContent,
          is_published: true,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "page_slug,section_key" }
      );
    if (error) throw new HomepageFaqSyncError(error);
  };

  const handleSave = handleFaqSubmit(async (values) => {
    try {
      refuseWhileOffline("change");
      const payload = {
        question: values.question,
        answer: values.answer,
        category: values.category,
        display_order: values.display_order,
        is_published: values.is_published,
      };
      if (editingId) {
        const { error } = await supabase.from("faqs").update(payload).eq("id", editingId);
        if (error) throw error;
        toast({ title: "FAQ updated" });
      } else {
        const { error } = await supabase.from("faqs").insert([payload] as any);
        if (error) throw error;
        toast({ title: "FAQ created" });
      }
      // The form closes before the homepage sync: a sync failure must not leave it open to save the FAQ twice.
      setDialogOpen(false);
      setEditingId(null);
      resetFaq();
      setShowNewCategory(false);
      setNewCategoryInput("");
      const { data: loaded } = await refetch();
      await syncHomepageSelectionFromFeatured(loaded);
    } catch (error) {
      console.error("Error saving FAQ:", error);
      showFaqFailure({ title: "Couldn't save the FAQ", error, unchanged: "Nothing was saved.", next: FAILURE_NEXT_FORM_KEPT });
    }
  });

  const handleDelete = async () => {
    if (!deleteId) return;
    try {
      refuseWhileOffline("change");
      const { data: removed, error } = await supabase.from("faqs").delete().eq("id", deleteId).select("id");
      if (error) throw error;
      if (deletedNothing(removed)) { toastNotDeleted(); return; }
      toast({ title: "FAQ deleted" });
      const { data: loaded } = await refetch();
      await syncHomepageSelectionFromFeatured(loaded);
    } catch (error) {
      console.error("Error deleting FAQ:", error);
      showFaqFailure({ title: "Couldn't delete the FAQ", error, unchanged: "The FAQ is still there." });
    } finally {
      setDeleteId(null);
    }
  };

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const selectAllFiltered = () => setSelectedIds(new Set(filteredFaqs.map((f) => f.id)));
  const clearSelection = () => setSelectedIds(new Set());

  const handleBulkDelete = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    if (!(await confirm({
      title: "DELETE FAQS",
      description: `Delete ${ids.length} selected FAQ(s)? This action cannot be undone.`,
      confirmLabel: "Delete",
      destructive: true,
    }))) return;
    try {
      refuseWhileOffline("change");
      const { data: removed, error } = await supabase.from("faqs").delete().in("id", ids).select("id");
      if (error) throw error;
      if (deletedNothing(removed)) { toastNotDeleted(); return; }
      const { data: loaded } = await refetch();
      await syncHomepageSelectionFromFeatured(loaded);
      setSelectedIds(new Set());
      toast({ title: `${ids.length} FAQ(s) deleted` });
    } catch (error) {
      showFaqFailure({ title: "Couldn't delete the selected FAQs", error, unchanged: "They are all still there." });
    }
  };

  const handleToggleActive = async (faq: FAQ) => {
    try {
      refuseWhileOffline("change");
      const { error } = await supabase
        .from("faqs")
        .update({ is_published: !faq.is_published })
        .eq("id", faq.id);
      if (error) throw error;
      const { data: loaded } = await refetch();
      await syncHomepageSelectionFromFeatured(loaded);
      toast({ title: faq.is_published ? "FAQ deactivated" : "FAQ activated" });
    } catch (error) {
      showFaqFailure({ title: `Couldn't ${faq.is_published ? "deactivate" : "activate"} the FAQ`, error, unchanged: "Nothing was changed." });
    }
  };

  const handleToggleFeatured = async (faq: FAQ) => {
    try {
      refuseWhileOffline("change");
      const { error } = await supabase
        .from("faqs")
        .update({ is_featured: !faq.is_featured })
        .eq("id", faq.id);
      if (error) throw error;
      const { data: loaded } = await refetch();
      await syncHomepageSelectionFromFeatured(loaded);
      toast({ title: faq.is_featured ? "Removed from homepage" : "Featured on homepage" });
    } catch (error) {
      showFaqFailure({ title: faq.is_featured ? "Couldn't remove the FAQ from the homepage" : "Couldn't feature the FAQ on the homepage", error, unchanged: "Nothing was changed." });
    }
  };

  const allFeatured = faqs.length > 0 && faqs.every((f) => !!f.is_featured);

  // Bulk-toggle every FAQ's "Feature on homepage" star in one request.
  const handleFeatureAll = async () => {
    if (faqs.length === 0) return;
    const next = !allFeatured;
    try {
      refuseWhileOffline("change");
      const { error } = await supabase
        .from("faqs")
        .update({ is_featured: next })
        .in("id", faqs.map((f) => f.id));
      if (error) throw error;
      const { data: loaded } = await refetch();
      await syncHomepageSelectionFromFeatured(loaded);
      toast({ title: next ? "All FAQs featured on homepage" : "All FAQs removed from homepage" });
    } catch (error) {
      showFaqFailure({ title: next ? "Couldn't feature all FAQs on the homepage" : "Couldn't remove all FAQs from the homepage", error, unchanged: "Nothing was changed." });
    }
  };

  const handleDragStart = (id: string) => setDraggedId(id);
  const handleDragOver = (e: React.DragEvent) => e.preventDefault();
  const handleDrop = async (targetId: string) => {
    if (!draggedId || draggedId === targetId) return;
    // Always reorder against the full, unfiltered list - a filter only changes which
    // rows are shown, not what their drag means. Reordering `filteredFaqs` directly
    // would renumber only the visible rows 1..N and corrupt the order of every FAQ
    // hidden by the active filter.
    const oldIndex = faqs.findIndex((f) => f.id === draggedId);
    if (oldIndex === -1) return;
    const reordered = [...faqs];
    const [moved] = reordered.splice(oldIndex, 1);
    const newIndex = reordered.findIndex((f) => f.id === targetId);
    if (newIndex === -1) return;
    reordered.splice(newIndex, 0, moved);
    try {
      refuseWhileOffline("change");
      // One row at a time: a failure part-way leaves the rows before it moved.
      for (let i = 0; i < reordered.length; i++) {
        const { error } = await supabase.from("faqs").update({ display_order: i + 1 }).eq("id", reordered[i].id);
        if (error) throw error;
      }
      const { data: loaded } = await refetch();
      await syncHomepageSelectionFromFeatured(loaded);
      toast({ title: "Order updated" });
    } catch (error) {
      void refetch();
      showFaqFailure({
        title: "Couldn't save the new order",
        error,
        next: "Part of it may have saved — the list now shows the order as it is saved. Drag again in a moment; if it keeps happening, tap Copy details and send them to the developer.",
      });
    }
    setDraggedId(null);
  };

  const filteredFaqs = faqs.filter((faq) => {
    const matchesSearch =
      faq.question.toLowerCase().includes(searchQuery.toLowerCase()) ||
      faq.answer.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = selectedCategory === "all" || faq.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  const allCategories = ["general", "membership", "training", "schedule", "equipment", "other", ...existingCategories]
    .filter((v, i, a) => a.indexOf(v) === i)
    .sort();

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="FAQS MANAGER"
        subtitle={`Manage frequently asked questions · ${faqs.length} total`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
          <Tooltip delayDuration={0}>
            <TooltipTrigger asChild>
              <button
                type="button"
                data-help="faqs-feature-all"
                onClick={handleFeatureAll}
                disabled={faqs.length === 0}
                className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors disabled:opacity-50 disabled:pointer-events-none flex items-center gap-2"
              >
                {allFeatured ? <StarOff className="w-4 h-4" /> : <Star className="w-4 h-4" />}
                {allFeatured ? "Unfeature All" : "Feature All"}
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom">
              {allFeatured ? "Remove every FAQ from the homepage" : "Show every FAQ on the homepage"}
            </TooltipContent>
          </Tooltip>
          <Dialog
            open={dialogOpen}
            onOpenChange={(open) => {
              setDialogOpen(open);
              if (!open) {
                setShowNewCategory(false);
                setNewCategoryInput("");
                setEditingId(null);
                resetFaq();
              }
            }}
          >
            <DialogTrigger asChild>
              <button
                type="button"
                data-help="faqs-add"
                className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2"
                onClick={() => {
                  setEditingId(null);
                  resetFaq({ question: "", answer: "", category: "general", display_order: faqs.length + 1, is_published: true });
                }}
              >
                <span className="text-xl leading-none">+</span>Add FAQ
              </button>
            </DialogTrigger>

            <DialogContent className="max-w-2xl w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
              <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
                <DialogTitle className="text-2xl font-black tracking-wider">
                  <span className="text-muted-foreground/50">{editingId ? "EDIT" : "ADD"}</span>{" "}
                  <span className="text-foreground">FAQ</span>
                </DialogTitle>
              </DialogHeader>

              <>
                  <div
                    className="flex-1 overflow-y-auto px-6 py-5
                      [&::-webkit-scrollbar]:w-1.5
                      [&::-webkit-scrollbar-track]:bg-transparent
                      [&::-webkit-scrollbar-thumb]:bg-sage/40
                      [&::-webkit-scrollbar-thumb]:rounded-full
                      [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
                    style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}
                  >
                    <div className="space-y-4">

                      <div className="space-y-1.5" data-help="faqs-form-question">
                        <Label className={FORM_LABEL_CLS}>Question *</Label>
                        <Input
                          {...registerFaq("question")}
                          placeholder="Enter the question"
                          className={FORM_INPUT_CLS}
                        />
                        {faqErrors.question && (
                          <p className="text-xs text-destructive">{faqErrors.question.message}</p>
                        )}
                      </div>

                      <div className="space-y-1.5" data-help="faqs-form-answer">
                        <Label className={FORM_LABEL_CLS}>Answer *</Label>
                        <Textarea
                          {...registerFaq("answer")}
                          placeholder="Enter the answer (supports HTML)"
                          rows={6}
                          className={FORM_TEXTAREA_CLS}
                        />
                        {faqErrors.answer && (
                          <p className="text-xs text-destructive">{faqErrors.answer.message}</p>
                        )}
                      </div>

                      <div className="space-y-1.5" data-help="faqs-form-category">
                        <Label className={FORM_LABEL_CLS}>Category</Label>
                        {showNewCategory ? (
                          <div className="flex gap-2">
                            <Input
                              value={newCategoryInput}
                              onChange={(e) => setNewCategoryInput(e.target.value)}
                              placeholder="Type new category name"
                              className={cn(FORM_INPUT_CLS, "flex-1")}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (newCategoryInput.trim()) {
                                  setFaqValue("category", newCategoryInput.trim().toLowerCase());
                                }
                                setShowNewCategory(false);
                                setNewCategoryInput("");
                              }}
                              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors"
                            >
                              Set
                            </button>
                            <button
                              type="button"
                              onClick={() => { setShowNewCategory(false); setNewCategoryInput(""); }}
                              className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="flex gap-2">
                            <Select
                              value={formCategory}
                              onValueChange={(value) => setFaqValue("category", value)}
                            >
                              <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "flex-1")}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {allCategories.map((cat) => (
                                  <SelectItem key={cat} value={cat}>
                                    {cat.charAt(0).toUpperCase() + cat.slice(1)}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <Tooltip delayDuration={0}>
                              <TooltipTrigger asChild>
                                <button
                                  type="button"
                                  data-help="faqs-new-category"
                                  onClick={() => setShowNewCategory(true)}
                                  className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors shrink-0"
                                  aria-label="Add new category"
                                >
                                  <Tag className="w-4 h-4 text-foreground" />
                                </button>
                              </TooltipTrigger>
                              <TooltipContent side="bottom">New category</TooltipContent>
                            </Tooltip>
                          </div>
                        )}
                      </div>

                      <div className="space-y-1.5" data-help="faqs-form-order">
                        <Label className={FORM_LABEL_CLS}>Display Order</Label>
                        <Input
                          type="number"
                          {...registerFaq("display_order", { valueAsNumber: true })}
                          className={FORM_INPUT_CLS}
                        />
                      </div>

                      <div className="flex items-center gap-3 rounded-xl bg-card border border-border px-4 py-3" data-help="faqs-form-active">
                        <Switch
                          checked={formIsPublished}
                          onCheckedChange={(checked) => setFaqValue("is_published", checked)}
                        />
                        <div>
                          <p className="text-sm font-semibold">Active</p>
                          <p className="text-xs text-muted-foreground">Show this FAQ to visitors</p>
                        </div>
                      </div>

                    </div>
                  </div>

                  <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setDialogOpen(false)}
                      className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      data-help="faqs-save"
                      onClick={handleSave}
                      className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2"
                    >
                      <Save className="w-4 h-4" /> Save FAQ
                    </button>
                  </DialogFooter>
                </>
            </DialogContent>
          </Dialog>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            data-help="faqs-search"
            placeholder="Search questions or answers..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className={cn(FORM_INPUT_CLS, "pl-9")}
          />
        </div>
        <Select value={selectedCategory} onValueChange={setSelectedCategory}>
          <SelectTrigger data-help="faqs-category-filter" className={cn(
            FORM_SELECT_TRIGGER_CLS, "w-[220px]",
            selectedCategory !== "all" && "border-accent bg-accent/5"
          )}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Categories ({faqs.length})</SelectItem>
            {existingCategories.map((cat) => (
              <SelectItem key={cat} value={cat}>
                {cat.charAt(0).toUpperCase() + cat.slice(1)} ({categoryCounts[cat] || 0})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Tooltip delayDuration={0}>
          <TooltipTrigger asChild>
            <button
              type="button"
              data-help="faqs-refresh"
              onClick={() => refetch()}
              className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
              aria-label="Refresh"
            >
              <RefreshCw className="w-4 h-4 text-foreground" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Refresh</TooltipContent>
        </Tooltip>
      </div>

      <div data-help="faqs-bulk">
      <BulkActionBar
        selectedCount={selectedIds.size}
        totalLabel={`${filteredFaqs.length} FAQ${filteredFaqs.length !== 1 ? "s" : ""}`}
        noun="FAQ"
        onSelectAll={selectAllFiltered}
        onClear={clearSelection}
        onDelete={handleBulkDelete}
        disableSelectAll={filteredFaqs.length === 0}
      />
      </div>

      {/* FAQs List - a failed load is the recovery box, never an empty list. */}
      {loadFailed(faqsQuery) ? (
        <AdminLoadFailed title="Couldn't load the FAQs" queries={[faqsQuery]} />
      ) : loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 bg-muted/30 rounded-xl animate-pulse" />
          ))}
          <AdminSlowLine />
        </div>
      ) : (
        <div className="space-y-3" data-help="faqs-list">
          <p className="text-xs text-muted-foreground">
            Drag items to reorder · {filteredFaqs.length} FAQ{filteredFaqs.length !== 1 ? "s" : ""} shown
          </p>
          {filteredFaqs.map((faq) => (
            <div
              key={faq.id}
              data-help="faqs-row"
              draggable
              onDragStart={() => handleDragStart(faq.id)}
              onDragOver={handleDragOver}
              onDrop={() => handleDrop(faq.id)}
              className={cn(
                "bg-muted/30 p-5 rounded-xl transition-colors cursor-grab active:cursor-grabbing border border-transparent hover:border-border/50",
                draggedId === faq.id && "opacity-50"
              )}
            >
              <div className="flex items-start gap-3">
                <RowSelectCheckbox
                  checked={selectedIds.has(faq.id)}
                  onToggle={() => toggleSelected(faq.id)}
                  className="mt-0.5"
                />
                <GripVertical data-help="faqs-drag" className="w-5 h-5 text-muted-foreground mt-1 flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <h3 className="font-semibold text-sm">{faq.question}</h3>
                    <span className="text-xs px-2 py-0.5 rounded-lg bg-accent/10 text-accent capitalize">
                      {faq.category || "general"}
                    </span>
                    {faq.is_featured && (
                      <span className={cn("text-xs px-2 py-0.5 rounded-lg", FEATURED_TAG_CLS)}>
                        ★ Featured
                      </span>
                    )}
                    {!faq.is_published && (
                      <StatusChip tone="neutral" className="px-2 font-normal">
                        Inactive
                      </StatusChip>
                    )}
                    <span className="text-xs text-muted-foreground/50">
                      #{faq.display_order ?? faq.order ?? 0}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground line-clamp-2">
                    {faq.answer.replace(/<[^>]*>/g, "")}
                  </p>
                </div>
                <div className="flex items-center gap-3 flex-shrink-0">
                  <Tooltip delayDuration={0}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        data-help="faqs-star"
                        onClick={() => handleToggleFeatured(faq)}
                        className={cn(
                          "rounded-lg text-sm w-7 h-7 flex items-center justify-center border transition-colors",
                          faq.is_featured
                            ? cn(FEATURED_TAG_CLS, "bg-amber-500/20 border-amber-500/40 hover:bg-amber-500/30")
                            : "bg-card border-border text-muted-foreground hover:text-foreground hover:border-accent/50"
                        )}
                      >
                        ★
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="top">{faq.is_featured ? "Remove from homepage" : "Feature on homepage"}</TooltipContent>
                  </Tooltip>

                  <Switch
                    data-help="faqs-active"
                    checked={faq.is_published ?? true}
                    onCheckedChange={() => handleToggleActive(faq)}
                  />

                  <div className="w-px h-5 bg-border/60 shrink-0" />

                  <Tooltip delayDuration={0}>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        data-help="faqs-edit"
                        onClick={() => {
                          setEditingId(faq.id);
                          resetFaq({
                            question: faq.question,
                            answer: faq.answer,
                            category: faq.category || "general",
                            display_order: faq.display_order ?? faq.order ?? faqs.length + 1,
                            is_published: faq.is_published ?? true,
                          });
                          setDialogOpen(true);
                        }}
                        className="h-8 w-8 hover:bg-accent/10 hover:text-foreground"
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top">Edit FAQ</TooltipContent>
                  </Tooltip>

                  <Tooltip delayDuration={0}>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        data-help="faqs-delete"
                        onClick={() => setDeleteId(faq.id)}
                        className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top">Delete FAQ</TooltipContent>
                  </Tooltip>
                </div>
              </div>
            </div>
          ))}
          {filteredFaqs.length === 0 && (
            <div className="text-center py-12 text-muted-foreground">
              No FAQs found
            </div>
          )}
        </div>
      )}

      <AlertDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent className="rounded-3xl sm:rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl font-black tracking-wider">
              <span className="text-muted-foreground/50">DELETE</span>{" "}
              <span className="text-foreground">FAQ</span>
            </AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. The FAQ will be permanently removed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors h-auto">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              data-help="faqs-delete-confirm"
              onClick={handleDelete}
              className="rounded-xl bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90 transition-colors h-auto flex items-center gap-2"
            >
              <Trash2 className="w-4 h-4" /> Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
