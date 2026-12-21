import { StatusChip } from "@/components/shared/StatusChip";
import { useState } from "react";
import { useConfirm } from "@/components/shared/ConfirmDialogProvider";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { FAILURE_NEXT_FORM_KEPT, showFailureToast } from "@/components/shared/failureToast";
import { FailureWithCause } from "@/lib/failureMessage";
import { refuseWhileOffline } from "@/lib/offline";
import { z } from "zod";
import { sanitizeText } from "@/lib/sanitize";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const testimonialSchema = z
  .object({
    source:            z.enum(["app_member", "google_uploaded"]),
    author_name:       z.string().trim().min(2, "Name must be at least 2 characters").max(100, "Name is too long"),
    content:           z.string().trim().min(2, "Type the words of the review or story").max(1000, "The words are too long (at most 1000 characters)"),
    rating:            z.number().int().min(1).max(5).nullable().optional(),
    screenshot_url:    z.string().nullable().optional(),
    source_review_url: z.union([z.literal(""), z.string().trim().url("The Google link must start with https://")]).nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.source === "google_uploaded" && !value.screenshot_url?.trim()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["screenshot_url"], message: "Upload the screenshot of the Google review" });
    }
  });
import { Switch } from "@/components/ui/switch";
import { Search, Edit, Trash2, Save, Star, RefreshCw, ImageOff } from "lucide-react";
import PageImageUpload, { deletePageImageByPublicUrl } from "@/components/admin/content/PageImageUpload";
import { GOOGLE_REVIEWS_SHOWN, isGoogleReview, testimonialRuleMessage } from "@/lib/testimonials";
import { cn } from "@/lib/utils";
import { BulkActionBar, RowSelectCheckbox } from "@/components/admin/BulkActionBar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS, FORM_TEXTAREA_CLS } from "@/lib/formStyles";
import { deletedNothing, toastNotDeleted } from "@/lib/adminDelete";
import { readImageSize } from "@/lib/imageDelivery";

// The only values testimonials_class_type_check accepts (or null).
const CLASS_TYPE_LABELS: Record<string, string> = {
  adult_gi: "Adults Gi",
  adult_nogi: "Adults No-Gi",
  kids: "Kids",
  private: "Private",
  general: "General",
};
const NO_CLASS_TYPE = "none";

interface Testimonial {
  id: string;
  author_name: string;
  content: string;
  class_type: string | null;
  rating: number | null;
  source: "app_member" | "google_uploaded";
  source_review_url: string | null;
  screenshot_url: string | null;
  screenshot_width: number | null;
  screenshot_height: number | null;
  is_published: boolean | null;
  order: number | null;
  created_at: string | null;
}

export default function TestimonialsManager() {
  const confirm = useConfirm();
  const [searchQuery, setSearchQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"all" | Testimonial["source"]>("all");
  const [editingTestimonial, setEditingTestimonial] = useState<Partial<Testimonial> | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const fetchTestimonials = async (): Promise<Testimonial[]> => {
    const { data, error } = await supabase
      .from("testimonials")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;
    return (data as any) || [];
  };

  const queryClient = useQueryClient();
  const testimonialsQuery = useQuery({
    queryKey: ["admin", "testimonials"],
    queryFn: fetchTestimonials,
    staleTime: 60_000,
  });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data: testimonials = [], isPending: loading, refetch: refetchList } = testimonialsQuery;

  // A change here must reach the website's own copy too (["testimonials"], kept for 3 minutes
  // and saved in the browser), or the homepage in this browser keeps showing the old reviews.
  const refetch = async () => {
    await queryClient.invalidateQueries({ queryKey: ["testimonials"] });
    return refetchList();
  };

  // A Google review shows on the website when it is published and has its screenshot;
  // at most GOOGLE_REVIEWS_SHOWN at a time (the database refuses a fourth).
  const isShownGoogleReview = (t: Partial<Testimonial>) => isGoogleReview(t) && t.is_published !== false && Boolean(t.screenshot_url?.trim());
  const shownGoogleCount = testimonials.filter(isShownGoogleReview).length;

  /** A testimonial rule the database refused with, as our own words; any other error is passed on for showFailureToast to word. */
  const ruleOrError = (error: unknown) => {
    const rule = testimonialRuleMessage(error);
    return rule ? new FailureWithCause(rule, error) : error;
  };

  const handleSave = async () => {
    if (!editingTestimonial) return;

    const validation = testimonialSchema.safeParse({
      source:            editingTestimonial.source ?? "google_uploaded",
      author_name:       editingTestimonial.author_name ?? "",
      content:           editingTestimonial.content ?? "",
      rating:            editingTestimonial.rating,
      screenshot_url:    editingTestimonial.screenshot_url,
      source_review_url: editingTestimonial.source_review_url,
    });
    if (!validation.success) {
      toast({ title: "Invalid input", description: validation.error.errors[0]?.message || "Please check the form", variant: "destructive" });
      return;
    }

    // The screenshot's size gives the website's <img> its shape before it loads.
    const screenshotUrl = validation.data.screenshot_url?.trim() || null;
    const keepsSize = screenshotUrl && editingTestimonial.screenshot_width && editingTestimonial.screenshot_height;
    const size = screenshotUrl && !keepsSize ? await readImageSize(screenshotUrl) : null;

    const sanitized = {
      ...editingTestimonial,
      screenshot_width:  !screenshotUrl ? null : keepsSize ? editingTestimonial.screenshot_width : size?.width ?? null,
      screenshot_height: !screenshotUrl ? null : keepsSize ? editingTestimonial.screenshot_height : size?.height ?? null,
      author_name:       sanitizeText(validation.data.author_name),
      content:           sanitizeText(validation.data.content),
      source_review_url: validation.data.source_review_url?.trim() || null,
      screenshot_url:    screenshotUrl,
      // testimonials_class_type_check allows only the CLASS_TYPE_LABELS codes or null - never "".
      class_type:        validation.data.source === "google_uploaded" ? null : editingTestimonial.class_type || null,
    };

    try {
      refuseWhileOffline("change");
      if (sanitized.id) {
        const { id, created_at, ...updateData } = sanitized;
        const { error } = await supabase
          .from("testimonials")
          .update(updateData)
          .eq("id", id);
        if (error) throw error;
      } else {
        const { id, created_at, ...insertData } = sanitized;
        const { error } = await supabase
          .from("testimonials")
          .insert([insertData as any]);
        if (error) throw error;
      }

      await refetch();
      setDialogOpen(false);
      setEditingTestimonial(null);
    } catch (error) {
      console.error("Error saving testimonial:", error);
      showFailureToast({ title: "Couldn't save the testimonial", error: ruleOrError(error), unchanged: "Nothing was saved.", next: FAILURE_NEXT_FORM_KEPT });
    }
  };

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const selectAllFiltered = () => setSelectedIds(new Set(filteredTestimonials.map((t) => t.id)));
  const clearSelection = () => setSelectedIds(new Set());

  const handleBulkDelete = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    if (!(await confirm({
      title: "DELETE TESTIMONIALS",
      description: `Delete ${ids.length} selected testimonial(s)? This action cannot be undone.`,
      confirmLabel: "Delete",
      destructive: true,
    }))) return;
    try {
      refuseWhileOffline("change");
      const { data: removed, error } = await supabase.from("testimonials").delete().in("id", ids).select("id");
      if (error) throw error;
      if (deletedNothing(removed)) { toastNotDeleted(); return; }
      await removeScreenshots(testimonials.filter((t) => ids.includes(t.id)));
      await refetch();
      setSelectedIds(new Set());
    } catch (error) {
      console.error("Error deleting testimonials:", error);
      showFailureToast({ title: "Couldn't delete the selected testimonials", error, unchanged: "They are all still there." });
    }
  };

  // The deleted rows' screenshot files go too (best effort: a leftover file is harmless).
  const removeScreenshots = async (rows: Testimonial[]) => {
    for (const row of rows) {
      if (!row.screenshot_url) continue;
      try { await deletePageImageByPublicUrl(row.screenshot_url); } catch { /* left in storage */ }
    }
  };

  const handleDelete = async (id: string) => {
    if (!(await confirm({
      title: "DELETE TESTIMONIAL",
      description: "Are you sure you want to delete this testimonial?",
      confirmLabel: "Delete",
      destructive: true,
    }))) return;

    try {
      refuseWhileOffline("change");
      const { data: removed, error } = await supabase
        .from("testimonials")
        .delete()
        .eq("id", id)
        .select("id");

      if (error) throw error;
      if (deletedNothing(removed)) { toastNotDeleted(); return; }
      await removeScreenshots(testimonials.filter((t) => t.id === id));
      await refetch();
    } catch (error) {
      console.error("Error deleting testimonial:", error);
      showFailureToast({ title: "Couldn't delete the testimonial", error, unchanged: "The testimonial is still there." });
    }
  };

  const togglePublished = async (id: string, isPublished: boolean) => {
    try {
      refuseWhileOffline("change");
      const { error } = await supabase
        .from("testimonials")
        .update({ is_published: !isPublished })
        .eq("id", id);

      if (error) throw error;
      await refetch();
    } catch (error) {
      console.error("Error updating published status:", error);
      showFailureToast({ title: isPublished ? "Couldn't unpublish the testimonial" : "Couldn't publish the testimonial", error: ruleOrError(error), unchanged: "Nothing was changed." });
    }
  };

  const sourceCounts = testimonials.reduce<Record<string, number>>((acc, t) => {
    acc[t.source] = (acc[t.source] || 0) + 1;
    return acc;
  }, {});

  const filteredTestimonials = testimonials.filter((t) => {
    const matchesSearch =
      (t.author_name || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
      (t.content || "").toLowerCase().includes(searchQuery.toLowerCase());
    const matchesSource = sourceFilter === "all" || t.source === sourceFilter;
    return matchesSearch && matchesSource;
  });

  const editingGoogle = editingTestimonial?.source !== "app_member";

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="TESTIMONIALS MANAGER"
        subtitle={`Google review screenshots (${shownGoogleCount} of ${GOOGLE_REVIEWS_SHOWN} on the website) and member stories`}
        actions={
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <button
                type="button"
                data-help="testimonials-add"
                className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2"
                onClick={() =>
                  setEditingTestimonial({
                    author_name: "",
                    content: "",
                    class_type: null,
                    rating: 5,
                    source: "google_uploaded",
                    source_review_url: "",
                    screenshot_url: "",
                    // Shown straight away while there is room for it among the three.
                    is_published: shownGoogleCount < GOOGLE_REVIEWS_SHOWN,
                  })
                }
              >
                <span className="text-xl leading-none">+</span>Add Testimonial
              </button>
            </DialogTrigger>

            <DialogContent className="max-w-2xl w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
              <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
                <DialogTitle className="text-2xl font-black tracking-wider">
                  <span className="text-muted-foreground/50">
                    {editingTestimonial?.id ? "EDIT" : "ADD"}
                  </span>{" "}
                  <span className="text-foreground">TESTIMONIAL</span>
                </DialogTitle>
              </DialogHeader>

              {editingTestimonial && (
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

                      <div className="space-y-1.5" data-help="testimonials-form-source">
                        <Label className={FORM_LABEL_CLS}>Kind</Label>
                        <Select
                          value={editingTestimonial.source || "google_uploaded"}
                          onValueChange={(value) =>
                            setEditingTestimonial({
                              ...editingTestimonial,
                              source: value as Testimonial["source"],
                            })
                          }
                        >
                          <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}>
                            <SelectValue placeholder="Choose the kind" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="google_uploaded">Google review (screenshot)</SelectItem>
                            <SelectItem value="app_member">Member story</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      {editingGoogle && (
                        <div className="space-y-1.5" data-help="testimonials-form-screenshot">
                          <PageImageUpload
                            label="Screenshot of the review *"
                            value={editingTestimonial.screenshot_url || ""}
                            // A new file: its size is read again on save.
                            onChange={(url) => setEditingTestimonial({ ...editingTestimonial, screenshot_url: url, screenshot_width: null, screenshot_height: null })}
                            folder="testimonials"
                            spec="testimonial"
                          />
                          <p className="text-xs text-muted-foreground">
                            Take the screenshot on your phone. When the crop window opens, keep only the name, photo, stars and words:
                            cut out the date (it never updates), your reply and the buttons. Pick a review short enough to show in full.
                          </p>
                        </div>
                      )}

                      <div className="space-y-1.5" data-help="testimonials-form-author">
                        <Label className={FORM_LABEL_CLS}>{editingGoogle ? "Reviewer's Name *" : "Name Shown *"}</Label>
                        <Input
                          value={editingTestimonial.author_name || ""}
                          onChange={(e) =>
                            setEditingTestimonial({ ...editingTestimonial, author_name: e.target.value })
                          }
                          placeholder={editingGoogle ? "As it appears on Google" : "First name, or Credence member"}
                          className={FORM_INPUT_CLS}
                          data-help-private
                        />
                      </div>

                      <div className="space-y-1.5" data-help="testimonials-form-content">
                        <Label className={FORM_LABEL_CLS}>{editingGoogle ? "The Review's Words *" : "Story *"}</Label>
                        <Textarea
                          value={editingTestimonial.content || ""}
                          onChange={(e) =>
                            setEditingTestimonial({ ...editingTestimonial, content: e.target.value })
                          }
                          rows={5}
                          className={FORM_TEXTAREA_CLS}
                        />
                        {editingGoogle && (
                          <p className="text-xs text-muted-foreground">
                            Paste the same words as in the screenshot. Visitors don't see this text, but Google Search and screen readers for blind visitors read it.
                          </p>
                        )}
                      </div>

                      {editingGoogle ? (
                        <div className="space-y-1.5" data-help="testimonials-form-link">
                          <Label className={FORM_LABEL_CLS}>Link to This Review on Google</Label>
                          <Input
                            value={editingTestimonial.source_review_url || ""}
                            onChange={(e) =>
                              setEditingTestimonial({ ...editingTestimonial, source_review_url: e.target.value })
                            }
                            placeholder="https://maps.app.goo.gl/..."
                            className={FORM_INPUT_CLS}
                          />
                          <p className="text-xs text-muted-foreground">
                            Optional. On Google Maps open the review, tap Share and copy the link. Visitors can then tap the screenshot to see the review on Google.
                          </p>
                        </div>
                      ) : (
                        <>
                          <div className="space-y-1.5">
                            <Label className={FORM_LABEL_CLS}>Class Type</Label>
                            <Select
                              value={editingTestimonial.class_type || NO_CLASS_TYPE}
                              onValueChange={(value) =>
                                setEditingTestimonial({ ...editingTestimonial, class_type: value === NO_CLASS_TYPE ? null : value })
                              }
                            >
                              <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value={NO_CLASS_TYPE}>None</SelectItem>
                                {Object.entries(CLASS_TYPE_LABELS).map(([code, label]) => (
                                  <SelectItem key={code} value={code}>{label}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="space-y-1.5" data-help="testimonials-form-rating">
                            <Label className={FORM_LABEL_CLS}>Rating</Label>
                            <div className="flex items-center gap-2">
                              {[1, 2, 3, 4, 5].map((star) => (
                                <button
                                  key={star}
                                  type="button"
                                  onClick={() =>
                                    setEditingTestimonial({ ...editingTestimonial, rating: star })
                                  }
                                  className="transition-colors"
                                >
                                  <Star
                                    className={`w-6 h-6 ${
                                      star <= (editingTestimonial.rating || 0)
                                        ? "fill-yellow-500 text-yellow-500"
                                        : "text-muted-foreground/30"
                                    }`}
                                  />
                                </button>
                              ))}
                            </div>
                          </div>
                        </>
                      )}

                      <div className="space-y-2" data-help="testimonials-form-toggles">
                        <div className="flex items-center gap-3 rounded-xl bg-card border border-border px-4 py-3">
                          <Switch
                            checked={editingTestimonial.is_published ?? true}
                            onCheckedChange={(c) =>
                              setEditingTestimonial({ ...editingTestimonial, is_published: c })
                            }
                          />
                          <div>
                            <p className="text-sm font-semibold">{editingGoogle ? "Show on Website" : "Published"}</p>
                            <p className="text-xs text-muted-foreground">
                              {editingGoogle
                                ? `On the Testimonials page and the homepage. At most ${GOOGLE_REVIEWS_SHOWN} Google reviews show at a time (${shownGoogleCount} now).`
                                : "Visible on the Testimonials page, under the Google reviews"}
                            </p>
                          </div>
                        </div>
                      </div>

                    </div>
                  </div>

                  <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => { setDialogOpen(false); setEditingTestimonial(null); }}
                      className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      data-help="testimonials-save"
                      onClick={handleSave}
                      className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2"
                    >
                      <Save className="w-4 h-4" />Save Testimonial
                    </button>
                  </DialogFooter>
                </>
              )}
            </DialogContent>
          </Dialog>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
          <Input
            data-help="testimonials-search"
            placeholder="Search by name or text..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className={cn(FORM_INPUT_CLS, "pl-9")}
          />
        </div>
        <Select value={sourceFilter} onValueChange={(v) => setSourceFilter(v as typeof sourceFilter)}>
          <SelectTrigger data-help="testimonials-source-filter" className={cn(
            FORM_SELECT_TRIGGER_CLS, "w-[200px]",
            sourceFilter !== "all" && "border-accent bg-accent/5"
          )}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Sources ({testimonials.length})</SelectItem>
            <SelectItem value="google_uploaded">Google reviews ({sourceCounts["google_uploaded"] ?? 0})</SelectItem>
            <SelectItem value="app_member">Member stories ({sourceCounts["app_member"] ?? 0})</SelectItem>
          </SelectContent>
        </Select>
        <Tooltip delayDuration={0}>
          <TooltipTrigger asChild>
            <button
              type="button"
              data-help="testimonials-refresh"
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

      <div data-help="testimonials-bulk">
      <BulkActionBar
        selectedCount={selectedIds.size}
        totalLabel={`${filteredTestimonials.length} testimonial${filteredTestimonials.length !== 1 ? "s" : ""}`}
        noun="testimonial"
        onSelectAll={selectAllFiltered}
        onClear={clearSelection}
        onDelete={handleBulkDelete}
        disableSelectAll={filteredTestimonials.length === 0}
      />
      </div>

      {/* Testimonials List - a failed load is the recovery box, never an empty list. */}
      {loadFailed(testimonialsQuery) ? (
        <AdminLoadFailed title="Couldn't load the testimonials" queries={[testimonialsQuery]} />
      ) : loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 bg-muted/30 rounded-xl animate-pulse" />
          ))}
          <AdminSlowLine />
        </div>
      ) : (
        <div className="space-y-4" data-help="testimonials-list">
          {filteredTestimonials.map((testimonial) => (
            <div
              key={testimonial.id}
              data-help="testimonials-card"
              className="bg-muted/30 p-5 rounded-xl transition-colors"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  <RowSelectCheckbox
                    checked={selectedIds.has(testimonial.id)}
                    onToggle={() => toggleSelected(testimonial.id)}
                    className="mt-0.5"
                  />
                  <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <h3 className="font-semibold text-sm" data-help-private>{testimonial.author_name}</h3>
                    {testimonial.class_type && (
                      <span className="text-xs px-2 py-0.5 rounded-lg bg-primary/10 text-primary">
                        {CLASS_TYPE_LABELS[testimonial.class_type] ?? testimonial.class_type}
                      </span>
                    )}
                    <span className="text-xs px-2 py-0.5 rounded-lg bg-accent/10 text-accent">
                      {isGoogleReview(testimonial) ? "Google review" : "Member story"}
                    </span>
                    {isShownGoogleReview(testimonial) && (
                      <span className="text-xs px-2 py-0.5 rounded-lg bg-accent/10 text-accent">
                        On website
                      </span>
                    )}
                    {isGoogleReview(testimonial) && !testimonial.screenshot_url && (
                      <StatusChip tone="neutral" className="px-2 font-normal">
                        No screenshot · not shown
                      </StatusChip>
                    )}
                    {!testimonial.is_published && (
                      <StatusChip tone="neutral" className="px-2 font-normal">
                        {isGoogleReview(testimonial) ? "Hidden" : "Unpublished"}
                      </StatusChip>
                    )}
                  </div>
                  {isGoogleReview(testimonial) ? (
                    testimonial.screenshot_url ? (
                      <img
                        src={testimonial.screenshot_url}
                        alt=""
                        className="mb-2 max-h-40 w-auto max-w-full rounded-lg border border-border bg-white"
                        data-help-private
                      />
                    ) : (
                      <p className="mb-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <ImageOff className="h-3.5 w-3.5" /> Typed in before screenshots: edit it to add one, or delete it.
                      </p>
                    )
                  ) : (
                  <div className="flex items-center gap-1 mb-2">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        className={`w-3.5 h-3.5 ${
                          star <= (testimonial.rating || 0)
                            ? "fill-yellow-500 text-yellow-500"
                            : "text-muted-foreground/30"
                        }`}
                      />
                    ))}
                  </div>
                  )}
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {testimonial.content}
                  </p>
                  {testimonial.source === "google_uploaded" && testimonial.source_review_url && (
                    <a
                      href={testimonial.source_review_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-accent hover:underline mt-2 inline-block"
                    >
                      View on Google
                    </a>
                  )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {(() => {
                    const google = isGoogleReview(testimonial);
                    const shown = google ? isShownGoogleReview(testimonial) : !!testimonial.is_published;
                    const blocked = google && !shown
                      ? !testimonial.screenshot_url
                        ? "Add the screenshot first (edit the review)"
                        : shownGoogleCount >= GOOGLE_REVIEWS_SHOWN
                          ? `${GOOGLE_REVIEWS_SHOWN} Google reviews already show. Hide one first.`
                          : null
                      : null;
                    const label = google ? (shown ? "Hide from website" : "Show on website") : shown ? "Unpublish" : "Publish";
                    const button = (
                      <button
                        type="button"
                        data-help="testimonials-publish"
                        disabled={!!blocked}
                        onClick={() => togglePublished(testimonial.id, !!testimonial.is_published)}
                        className="rounded-xl bg-card border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none"
                      >
                        {label}
                      </button>
                    );
                    if (!blocked) return button;
                    return (
                      <Tooltip delayDuration={0}>
                        <TooltipTrigger asChild>
                          <span tabIndex={0}>{button}</span>
                        </TooltipTrigger>
                        <TooltipContent side="top">{blocked}</TooltipContent>
                      </Tooltip>
                    );
                  })()}
                  <Tooltip delayDuration={0}>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        data-help="testimonials-edit"
                        className="h-8 w-8 hover:bg-accent/10 hover:text-foreground"
                        onClick={() => {
                          setEditingTestimonial(testimonial);
                          setDialogOpen(true);
                        }}
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top">Edit testimonial</TooltipContent>
                  </Tooltip>
                  <Tooltip delayDuration={0}>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        data-help="testimonials-delete"
                        className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => handleDelete(testimonial.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top">Delete testimonial</TooltipContent>
                  </Tooltip>
                </div>
              </div>
            </div>
          ))}
          {filteredTestimonials.length === 0 && (
            <div className="text-center py-12 text-muted-foreground">
              No testimonials found
            </div>
          )}
        </div>
      )}
    </div>
  );
}
