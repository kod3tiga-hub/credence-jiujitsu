import { inferClassHexColors, resolveCardColor } from "@/lib/classCardColors";
import { STATUS_TONE_NOTE_CLASS } from "@/lib/statusTone";
import { FRAME_CLS } from "@/lib/imageSpecs";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { sanitizeText } from "@/lib/sanitize";
import { classTypeForCategory } from "@/lib/scheduleClassColors";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminTabsBar } from "@/components/admin/AdminTabsBar";
import { supabase } from "@/integrations/supabase/client";
import { NEW_PATH_UPLOAD } from "@/lib/storageUpload";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Plus, Search, Edit, Trash2, Save, Upload, X, Copy } from "lucide-react";
import { SortIcon } from "@/components/shared/SortIcon";
import { toast } from "@/hooks/use-toast";
import { FAILURE_NEXT_FORM_KEPT, FAILURE_NEXT_SAME_FILE, refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { CLASS_LEVELS, classLevelLabel } from "@/lib/classLevel";
import { cn } from "@/lib/utils";
import { normalizeClassSlug } from "@/lib/classPath";
import { ImageUploadField } from "@/components/shared/ImageUploadField";
import { refuseWhileOffline } from "@/lib/offline";
import { DELETE_CLASS_DESCRIPTION } from "@/components/admin/schedule/scheduleDeleteCopy";
import { fetchClassCancellableBookingCount } from "@/components/admin/schedule/scheduleData";
import { useReasonPrompt } from "@/components/admin/cancelReasons/useReasonPrompt";
import { MEMBERS_SEE_REASON } from "@/lib/cancelReasons";
import { deleteClass } from "@/services/schedule/scheduleCancel";
import { useAuthContext } from "@/contexts/AuthContext";
import { CLASS_CAPACITY_LIMITS_QUERY_KEY, useClassCapacityLimits } from "@/hooks/useClassCapacityLimits";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { CLASS_CAPACITY_LIMITS_KEY } from "@/lib/classCapacity";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS, FORM_TEXTAREA_CLS } from "@/lib/formStyles";
import { toastNotDeleted } from "@/lib/adminDelete";
import { classJoinLabel, parseGenderRule } from "@/lib/classEligibility";

interface ClassItem {
  id: string;
  name: string;
  class_type: string;
  card_dot_color: string | null;
  card_border_color: string | null;
  category: string | null;
  max_capacity: number | null;
  is_active: boolean;
  description: string | null;
  full_description: string | null;
  skill_level: string | null;
  duration_minutes: number | null;
  image_url: string | null;
  header_image_url: string | null;
  what_you_learn: string[] | null;
  what_to_bring: string[] | null;
  slug: string | null;
  /** Who can join: age range on the class date, and gender. */
  min_age: number | null;
  max_age: number | null;
  gender_rule: string | null;
}

const CLASS_TYPES = [
  { value: "adult_gi", label: "Adults Gi" },
  { value: "adult_nogi", label: "Adults No-Gi" },
  { value: "kids", label: "Kids" },
  { value: "no-gi", label: "No-Gi" },
  { value: "gi", label: "Gi" },
  { value: "open-mat", label: "Open Mat" },
  { value: "private", label: "Private" },
  { value: "community", label: "Community" },
];

const normalizeListField = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === "string" ? item.trim() : String(item ?? "").trim()))
      .filter(Boolean);
  }

  if (typeof value === "string") {
    const raw = value.trim();
    if (!raw) return [];

    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .map((item) => (typeof item === "string" ? item.trim() : String(item ?? "").trim()))
          .filter(Boolean);
      }
    } catch {
      // Not JSON, continue with text split.
    }

    return raw
      .split(/\r?\n|,|•|•|-\s+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  if (value && typeof value === "object") {
    const candidate = (value as Record<string, unknown>).items;
    if (Array.isArray(candidate)) {
      return candidate
        .map((item) => (typeof item === "string" ? item.trim() : String(item ?? "").trim()))
        .filter(Boolean);
    }
  }

  return [];
};

type ClassesData = { classes: ClassItem[]; scheduleCounts: Record<string, number> };
type SortDir = "asc" | "desc";
type SortCol = "name" | "type" | "level" | "duration" | "capacity" | "slots" | "status";

const classSchema = z.object({
  name: z.string().min(2, "Class name must be at least 2 characters"),
  slug: z.string().optional().default(""),
  // `class_type` is not a form field - it is derived from `category` on save via
  // `classTypeForCategory()`, so the legacy column cannot drift.
  category: z.string().min(1, "Category is required"),
  skill_level: z.string().min(1, "Skill level is required"),
  duration_minutes: z.number().int().positive("Duration must be a positive number"),
  max_capacity: z.number().int().min(0, "Capacity must be 0 or more"),
  is_active: z.boolean(),
  description: z.string().optional().default(""),
  full_description: z.string().optional().default(""),
  // Who can join: an empty age is no limit, so "16 to (empty)" is 16 and over.
  min_age: z.number().int("Use a whole number").min(0, "Age can't be negative").max(120, "Age can't be over 120").nullable(),
  max_age: z.number().int("Use a whole number").min(0, "Age can't be negative").max(120, "Age can't be over 120").nullable(),
  gender_rule: z.enum(["all", "female", "male"]),
}).refine((v) => v.min_age == null || v.max_age == null || v.min_age <= v.max_age, {
  message: "Age from can't be higher than age to",
  path: ["max_age"],
});
type ClassFormValues = z.infer<typeof classSchema>;

// Which form tab each schema field's error should be surfaced on, so a validation
// error on a hidden tab (e.g. full_description on "Content & Image") isn't silently
// swallowed when the admin is looking at a different tab and clicks Save.
const FIELD_TAB: Record<keyof ClassFormValues, string> = {
  name: "basic", slug: "basic", category: "basic", skill_level: "basic",
  duration_minutes: "basic", max_capacity: "basic", is_active: "basic",
  description: "basic", full_description: "content",
  min_age: "basic", max_age: "basic", gender_rule: "basic",
};

/** A number field's text as the form stores it: empty = no limit. */
// A decimal or text is kept as typed so Zod refuses it - it must never silently mean "no limit".
const ageValue = (v: unknown): number | null => (v === "" || v == null ? null : Number(v));

const defaultFormValues: ClassFormValues = {
  name: "", slug: "", category: "adults",
  skill_level: "all-levels", duration_minutes: 60, max_capacity: 20,
  is_active: true, description: "", full_description: "",
  min_age: null, max_age: null, gender_rule: "all",
};

export default function ClassesList() {
  const { askReason, reasonPrompt } = useReasonPrompt();
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [sortCol, setSortCol] = useState<SortCol | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [formTab, setFormTab] = useState("basic");
  const [uploading, setUploading] = useState(false);
  const [newLearnItem, setNewLearnItem] = useState("");
  const [newBringItem, setNewBringItem] = useState("");

  // Tracks which class is being edited; null = creating new
  const [editingId, setEditingId] = useState<string | null>(null);
  // Complex fields managed outside the form
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [headerImageUrl, setHeaderImageUrl] = useState<string | null>(null);
  const [cardDotColor, setCardDotColor] = useState<string | null>(null);
  const [cardBorderColor, setCardBorderColor] = useState<string | null>(null);
  const [whatYouLearn, setWhatYouLearn] = useState<string[]>([]);
  const [whatToBring, setWhatToBring] = useState<string[]>([]);

  const {
    register: registerClass,
    handleSubmit: handleClassSubmit,
    reset: resetClass,
    setValue: setClassValue,
    watch: watchClass,
    formState: { errors: classErrors },
  } = useForm<ClassFormValues>({
    resolver: zodResolver(classSchema),
    defaultValues: defaultFormValues,
  });

  const formName = watchClass("name");
  const formCategory = watchClass("category");
  const formSkillLevel = watchClass("skill_level");
  const formIsActive = watchClass("is_active");
  const formMinAge = watchClass("min_age");
  const formMaxAge = watchClass("max_age");
  const formGenderRule = watchClass("gender_rule");

  const fetchClasses = async (): Promise<ClassesData> => {
    const [classesRes, schedulesRes] = await Promise.all([
      supabase.from("classes").select("*").order("order", { ascending: true }),
      // The weekly session count per class - one-time sessions (special classes) excluded.
      supabase.from("class_schedule").select("class_id").eq("is_cancelled", false).is("specific_date", null),
    ]);
    if (classesRes.error) throw classesRes.error;

    const classes = ((classesRes.data as any[]) || []).map((cls) => ({
      ...cls,
      what_you_learn: normalizeListField(cls.what_you_learn),
      what_to_bring: normalizeListField(cls.what_to_bring),
    })) as ClassItem[];

    const scheduleCounts: Record<string, number> = {};
    (schedulesRes.data || []).forEach((s: any) => {
      scheduleCounts[s.class_id] = (scheduleCounts[s.class_id] || 0) + 1;
    });

    return { classes, scheduleCounts };
  };

  const queryClient = useQueryClient();

  // Capacity limits switch
  // Off = every class books as unlimited (src/lib/classCapacity.ts, and
  // effective_class_capacity in the database). Each class keeps its Max Capacity,
  // which applies again the moment the switch is back on. Admin-only: it is a
  // site-wide setting, and a Class List grant does not cover site_settings.
  const { isAdmin } = useAuthContext();
  const capacityLimitsOn = useClassCapacityLimits();
  const [savingCapacityLimits, setSavingCapacityLimits] = useState(false);
  const handleCapacityLimitsChange = async (on: boolean) => {
    const title = on ? "Couldn't switch capacity limits on" : "Couldn't switch capacity limits off";
    if (refusedOffline(title)) return;
    setSavingCapacityLimits(true);
    const { error } = await supabase
      .from("site_settings")
      .upsert(
        { setting_key: CLASS_CAPACITY_LIMITS_KEY, setting_value: on ? "true" : "false", type: "boolean" },
        { onConflict: "setting_key" },
      );
    setSavingCapacityLimits(false);
    if (error) {
      showFailureToast({ title, error, unchanged: "The switch is as it was." });
      return;
    }
    queryClient.setQueryData(CLASS_CAPACITY_LIMITS_QUERY_KEY, on);
    void queryClient.invalidateQueries({ queryKey: ["site-settings"] });
    toast({
      title: on ? "Capacity limits on" : "Capacity limits off",
      description: on
        ? "Each class's Max Capacity applies again."
        : "Every class can now be booked without a limit.",
    });
  };
  const classesQuery = useQuery({
    queryKey: ["admin", "classes-list"],
    queryFn: fetchClasses,
    staleTime: 60_000,
  });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data, isPending: loading, refetch } = classesQuery;
  const classes = data?.classes ?? [];
  const scheduleCounts = data?.scheduleCounts ?? {};

  const resetDialogState = () => {
    setEditingId(null);
    setImageUrl(null);
    setHeaderImageUrl(null);
    setCardDotColor(null);
    setCardBorderColor(null);
    setWhatYouLearn([]);
    setWhatToBring([]);
    setNewLearnItem("");
    setNewBringItem("");
    resetClass(defaultFormValues);
  };

  const openAdd = () => {
    resetDialogState();
  };

  const openEdit = (cls: ClassItem) => {
    setEditingId(cls.id);
    setImageUrl(cls.image_url || null);
    setHeaderImageUrl(cls.header_image_url || null);
    setCardDotColor(cls.card_dot_color || null);
    setCardBorderColor(cls.card_border_color || null);
    setWhatYouLearn(normalizeListField(cls.what_you_learn));
    setWhatToBring(normalizeListField(cls.what_to_bring));
    setNewLearnItem("");
    setNewBringItem("");
    resetClass({
      name: cls.name,
      slug: cls.slug || "",
      category: cls.category || "adults",
      skill_level: cls.skill_level || "all-levels",
      duration_minutes: cls.duration_minutes ?? 60,
      max_capacity: cls.max_capacity ?? 20,
      is_active: cls.is_active,
      description: cls.description || "",
      full_description: cls.full_description || "",
      min_age: cls.min_age ?? null,
      max_age: cls.max_age ?? null,
      gender_rule: parseGenderRule(cls.gender_rule),
    });
    setDialogOpen(true);
  };

  /** Throws after its toast, so the cropper stays open on the photo (ImageUploadField's contract). */
  const uploadClassImage = (target: "card" | "wide") => async (file: File) => {
    setUploading(true);
    try {
      refuseWhileOffline("photo");
      const prefix = target === "wide" ? "class-header" : "class";
      const fileName = `${prefix}-${Date.now()}.webp`;

      const { error: uploadError } = await supabase.storage
        .from("page-images")
        .upload(fileName, file, NEW_PATH_UPLOAD);
      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from("page-images")
        .getPublicUrl(fileName);

      if (target === "wide") setHeaderImageUrl(publicUrl);
      else setImageUrl(publicUrl);
      toast({ title: "Image uploaded" });
    } catch (error) {
      showFailureToast({ title: "Couldn't upload the image", error, next: FAILURE_NEXT_SAME_FILE });
      throw error;
    } finally {
      setUploading(false);
    }
  };

  const handleSave = handleClassSubmit(async (values) => {
    try {
      const payload = {
        name: values.name,
        slug: normalizeClassSlug(values.slug || values.name),
        class_type: classTypeForCategory(values.category),
        category: values.category,
        skill_level: values.skill_level,
        duration_minutes: values.duration_minutes,
        max_capacity: values.max_capacity,
        min_age: values.min_age,
        max_age: values.max_age,
        gender_rule: values.gender_rule,
        is_active: values.is_active,
        description: values.description ? sanitizeText(values.description) : "",
        full_description: values.full_description ? sanitizeText(values.full_description) : "",
        card_dot_color: cardDotColor || null,
        card_border_color: cardBorderColor || null,
        image_url: imageUrl || null,
        header_image_url: headerImageUrl || null,
        what_you_learn: whatYouLearn,
        what_to_bring: whatToBring,
      };

      if (editingId) {
        const { error } = await supabase.from("classes").update(payload).eq("id", editingId);
        if (error) throw error;
        toast({ title: "Class Updated" });
      } else {
        const { error } = await supabase.from("classes").insert([payload] as any);
        if (error) throw error;
        toast({ title: "Class Added" });
      }
      await refetch();
      setDialogOpen(false);
      resetDialogState();
    } catch (error) {
      showFailureToast({
        title: "Couldn't save the class",
        error,
        next: (error as { code?: string })?.code === "23505"
          ? "Another class already uses this URL slug — change the slug, then save again."
          : FAILURE_NEXT_FORM_KEPT,
      });
    }
  }, (formErrors) => {
    // Validation failed on a field that may be on a tab the admin isn't looking at -
    // jump to the first erroring field's tab so the message is actually visible.
    const firstErrorField = Object.keys(formErrors)[0] as keyof ClassFormValues | undefined;
    const targetTab = firstErrorField ? FIELD_TAB[firstErrorField] : undefined;
    if (targetTab && targetTab !== formTab) {
      setFormTab(targetTab);
    }
  });

  const handleDelete = async (id: string) => {
    // Deleting the class deletes its slots, and each slot's upcoming bookings are
    // cancelled by trg_cancel_bookings_on_schedule_delete - with
    // one reason for all of them when there are any.
    const cancelled = await fetchClassCancellableBookingCount(id);
    const reason = await askReason({
      context: "slot",
      title: "DELETE CLASS",
      description: DELETE_CLASS_DESCRIPTION,
      confirmLabel: "Delete",
      required: cancelled !== 0,
      memberLine: cancelled !== 0 ? MEMBERS_SEE_REASON : null,
    });
    if (!reason) return;
    try {
      const { data: removed, error } = await deleteClass(id, reason);
      if (error) throw error;
      if (!removed) { toastNotDeleted(); return; }
      toast({ title: "Class Deleted" });
      void queryClient.invalidateQueries({ queryKey: ["admin", "bookings"] });
      await refetch();
    } catch (error) {
      showFailureToast({ title: "Couldn't delete the class", error });
    }
  };

  const handleToggle = async (cls: ClassItem) => {
    try {
      const { error } = await supabase.from("classes").update({ is_active: !cls.is_active }).eq("id", cls.id);
      if (error) throw error;
      await refetch();
    } catch (error) {
      showFailureToast({ title: "Couldn't change whether the class is active", error });
    }
  };

  const handleCategoryUpdate = async (cls: ClassItem, category: string) => {
    try {
      const { error } = await supabase.from("classes").update({ category }).eq("id", cls.id);
      if (error) throw error;
      queryClient.setQueryData<ClassesData>(["admin", "classes-list"], (prev) =>
        prev ? { ...prev, classes: prev.classes.map((c) => (c.id === cls.id ? { ...c, category } : c)) } : prev,
      );
      toast({ title: "Category updated" });
    } catch (error) {
      showFailureToast({ title: "Couldn't change the category", error });
    }
  };

  const handleSkillLevelUpdate = async (cls: ClassItem, skill_level: string) => {
    try {
      const { error } = await supabase.from("classes").update({ skill_level }).eq("id", cls.id);
      if (error) throw error;
      queryClient.setQueryData<ClassesData>(["admin", "classes-list"], (prev) =>
        prev ? { ...prev, classes: prev.classes.map((c) => (c.id === cls.id ? { ...c, skill_level } : c)) } : prev,
      );
      toast({ title: "Level updated" });
    } catch (error) {
      showFailureToast({ title: "Couldn't change the level", error });
    }
  };

  const addListItem = (field: "learn" | "bring", value: string) => {
    if (!value.trim()) return;
    if (field === "learn") {
      setWhatYouLearn((prev) => [...prev, value.trim()]);
      setNewLearnItem("");
    } else {
      setWhatToBring((prev) => [...prev, value.trim()]);
      setNewBringItem("");
    }
  };

  const removeListItem = (field: "learn" | "bring", index: number) => {
    if (field === "learn") setWhatYouLearn((prev) => prev.filter((_, i) => i !== index));
    else setWhatToBring((prev) => prev.filter((_, i) => i !== index));
  };

  const typeLabel = (val: string) => CLASS_TYPES.find(t => t.value === val)?.label || val;

  const handleSort = (col: SortCol) => {
    if (sortCol === col) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortCol(col); setSortDir("asc"); }
  };

  const filtered = classes.filter((cls) => {
    const matchQuery =
      cls.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      cls.class_type.toLowerCase().includes(searchQuery.toLowerCase());
    const matchCategory = categoryFilter === "all" || (cls.category || "adults") === categoryFilter;
    return matchQuery && matchCategory;
  }).sort((a, b) => {
    if (!sortCol) return 0;
    let cmp = 0;
    if (sortCol === "name") cmp = a.name.localeCompare(b.name);
    else if (sortCol === "type") cmp = (typeLabel(a.class_type)).localeCompare(typeLabel(b.class_type));
    else if (sortCol === "level") cmp = (a.skill_level || "").localeCompare(b.skill_level || "");
    else if (sortCol === "duration") cmp = (a.duration_minutes ?? 60) - (b.duration_minutes ?? 60);
    else if (sortCol === "capacity") cmp = (a.max_capacity ?? 0) - (b.max_capacity ?? 0);
    else if (sortCol === "slots") cmp = (scheduleCounts[a.id] || 0) - (scheduleCounts[b.id] || 0);
    else if (sortCol === "status") cmp = (a.is_active === b.is_active ? 0 : a.is_active ? -1 : 1);
    return sortDir === "asc" ? cmp : -cmp;
  });

  // Computed for the color preview panel
  const suggested = inferClassHexColors(classTypeForCategory(formCategory), formName);
  const effectiveDot = resolveCardColor(cardDotColor, suggested.dot);
  const effectiveBorder = resolveCardColor(cardBorderColor, suggested.border);

  return (
    <div className="space-y-6">
      {reasonPrompt}
      <AdminPageHeader
        title="CLASSES MANAGER"
        subtitle="Manage class types, details, images, and content."
        actions={
          <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <label data-help="class-list-capacity-switch" className="flex items-center gap-2 rounded-xl bg-card border border-border px-3 py-2 text-sm font-semibold text-foreground cursor-pointer">
                  <Switch
                    checked={capacityLimitsOn}
                    onCheckedChange={(on) => void handleCapacityLimitsChange(on)}
                    disabled={savingCapacityLimits}
                    aria-label="Capacity limits"
                  />
                  Capacity limits
                </label>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                {capacityLimitsOn
                  ? "On: each class's Max Capacity is enforced."
                  : "Off: every class can be booked without a limit."}
              </TooltipContent>
            </Tooltip>
          )}
          <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) resetDialogState(); }}>
          <DialogTrigger asChild>
            <button
              type="button"
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2"
              onClick={openAdd}
              data-help="class-list-add"
            >
              <span className="text-xl leading-none">+</span>Add Class
            </button>
          </DialogTrigger>
          <DialogContent className="max-w-3xl w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
            <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
              <DialogTitle className="text-2xl font-black tracking-wider">
                {editingId
                  ? <><span className="text-muted-foreground/50">EDIT</span>{" "}<span className="text-foreground">CLASS</span></>
                  : <><span className="text-muted-foreground/50">ADD</span>{" "}<span className="text-foreground">CLASS</span></>
                }
              </DialogTitle>
            </DialogHeader>

            <Tabs value={formTab} onValueChange={setFormTab} className="flex flex-col flex-1 min-h-0">
              {/* Tab bar - the three labels do not fit a phone-width dialog */}
              <div data-help="class-list-form-tabs" className="px-6 shrink-0">
                <AdminTabsBar
                  breakpoint="sm"
                  value={formTab}
                  onValueChange={setFormTab}
                  items={[
                    { value: "basic", label: "Basic Info" },
                    { value: "content", label: "Content & Image" },
                    { value: "lists", label: "Learn / Bring" },
                  ]}
                />
              </div>

              <div className="flex-1 overflow-y-auto px-6 py-5 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-sage/40 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:hover:bg-sage/70" style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}>
                <TabsContent value="basic" className="space-y-5 mt-0">
                  <div data-help="class-list-form-name" className="space-y-1.5">
                    <Label className={FORM_LABEL_CLS}>Class Name *</Label>
                    <Input
                      {...registerClass("name")}
                      className={FORM_INPUT_CLS}
                    />
                    {classErrors.name && (
                      <p className="text-xs text-destructive">{classErrors.name.message}</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label className={FORM_LABEL_CLS}>URL Slug</Label>
                    <Input
                      {...registerClass("slug")}
                      placeholder="auto-generated from name"
                      className={FORM_INPUT_CLS}
                    />
                  </div>

                  <div data-help="class-list-form-category" className="space-y-1.5">
                    <Label className={FORM_LABEL_CLS}>Category</Label>
                    <Select value={formCategory} onValueChange={(v) => setClassValue("category", v)}>
                      <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="adults">Adults</SelectItem>
                        <SelectItem value="kids">Kids</SelectItem>
                        <SelectItem value="open">Open</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid md:grid-cols-3 gap-4">
                    <div data-help="class-list-form-level" className="space-y-1.5">
                      <Label className={FORM_LABEL_CLS}>Skill Level</Label>
                      <Select value={formSkillLevel} onValueChange={(v) => setClassValue("skill_level", v)}>
                        <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {CLASS_LEVELS.map((l) => <SelectItem key={l.value} value={l.value}>{l.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label className={FORM_LABEL_CLS}>Duration (min)</Label>
                      <Input
                        type="number"
                        {...registerClass("duration_minutes", { valueAsNumber: true })}
                        className={FORM_INPUT_CLS}
                      />
                      {classErrors.duration_minutes && (
                        <p className="text-xs text-destructive">{classErrors.duration_minutes.message}</p>
                      )}
                    </div>
                    <div data-help="class-list-form-capacity" className="space-y-1.5">
                      <Label className={FORM_LABEL_CLS}>Max Capacity</Label>
                      <Input
                        type="number"
                        {...registerClass("max_capacity", { valueAsNumber: true })}
                        className={FORM_INPUT_CLS}
                      />
                      {classErrors.max_capacity && (
                        <p className="text-xs text-destructive">{classErrors.max_capacity.message}</p>
                      )}
                      {!capacityLimitsOn && (
                        <p className="text-xs text-muted-foreground">Not enforced while capacity limits are off.</p>
                      )}
                    </div>
                  </div>

                  {/* Who can join: the one place that decides who may book this class. */}
                  <div data-help="class-list-form-who-can-join" className="rounded-xl bg-card border border-border p-4 space-y-4">
                    <div className="space-y-1">
                      <p className={FORM_LABEL_CLS}>Who can join</p>
                      <p className="text-xs text-muted-foreground">
                        Who may book this class, by their age on the class date and by gender. Leave an age empty for no limit.
                        Members see this on the class page, the schedule and when they book.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="space-y-1.5">
                        <Label className={FORM_LABEL_CLS}>Age from</Label>
                        <Input
                          type="number" min={0} max={120} inputMode="numeric" placeholder="No limit"
                          {...registerClass("min_age", { setValueAs: ageValue })}
                          className={FORM_INPUT_CLS}
                        />
                        {classErrors.min_age && <p className="text-xs text-destructive">{classErrors.min_age.message}</p>}
                      </div>
                      <div className="space-y-1.5">
                        <Label className={FORM_LABEL_CLS}>Age to</Label>
                        <Input
                          type="number" min={0} max={120} inputMode="numeric" placeholder="No limit"
                          {...registerClass("max_age", { setValueAs: ageValue })}
                          className={FORM_INPUT_CLS}
                        />
                        {classErrors.max_age && <p className="text-xs text-destructive">{classErrors.max_age.message}</p>}
                      </div>
                      <div className="space-y-1.5">
                        <Label className={FORM_LABEL_CLS}>Gender</Label>
                        <Select value={formGenderRule} onValueChange={(v) => setClassValue("gender_rule", parseGenderRule(v))}>
                          <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">Everyone</SelectItem>
                            <SelectItem value="female">Girls only</SelectItem>
                            <SelectItem value="male">Boys only</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Shown as: <span className="font-semibold text-foreground">
                        {classJoinLabel({ minAge: formMinAge ?? null, maxAge: formMaxAge ?? null, genderRule: formGenderRule }) ?? "Everyone, every age"}
                      </span>
                    </p>
                  </div>

                  <div data-help="class-list-form-colors" className="rounded-xl bg-card border border-border p-4 space-y-4">
                    <p className={FORM_LABEL_CLS}>Card Colors</p>
                    <div className="grid md:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground">Dot Color</Label>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={effectiveDot}
                            onChange={(e) => setCardDotColor(e.target.value)}
                            className="w-9 h-9 rounded-lg border border-border bg-card cursor-pointer p-0.5 shrink-0"
                          />
                          <Input
                            value={cardDotColor || ""}
                            onChange={(e) => setCardDotColor(e.target.value || null)}
                            placeholder="#22c55e"
                            className={cn(FORM_INPUT_CLS, "font-mono text-xs")}
                          />
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground">Border Color</Label>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={effectiveBorder}
                            onChange={(e) => setCardBorderColor(e.target.value)}
                            className="w-9 h-9 rounded-lg border border-border bg-card cursor-pointer p-0.5 shrink-0"
                          />
                          <Input
                            value={cardBorderColor || ""}
                            onChange={(e) => setCardBorderColor(e.target.value || null)}
                            placeholder="#22c55e"
                            className={cn(FORM_INPUT_CLS, "font-mono text-xs")}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl border border-border/60 bg-background/40 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/60 mb-2">Preview</p>
                      <div
                        className="rounded-lg border border-border/60 border-l-4 px-3 py-2.5"
                        style={{ borderLeftColor: effectiveBorder }}
                      >
                        <div className="flex items-center gap-2 mb-1.5">
                          <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: effectiveDot }} />
                          <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                            {(formCategory || "adults").replace("_", " ")}
                          </span>
                        </div>
                        <p className="text-sm font-semibold leading-none">
                          {formName?.trim() || "Class Name Preview"}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <p className="text-xs text-muted-foreground">Leave empty to use automatic color mapping.</p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => { setCardDotColor(suggested.dot); setCardBorderColor(suggested.border); }}
                          className="rounded-xl bg-muted/50 border border-border px-3 py-1.5 text-xs font-semibold hover:border-accent/50 transition-colors"
                        >
                          Apply Suggested
                        </button>
                        <button
                          type="button"
                          onClick={() => { setCardDotColor(null); setCardBorderColor(null); }}
                          className="rounded-xl px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                        >
                          Reset
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className={FORM_LABEL_CLS}>Short Description</Label>
                    <Textarea
                      {...registerClass("description")}
                      rows={2}
                      placeholder="Brief overview shown on class cards"
                      className={FORM_TEXTAREA_CLS}
                    />
                  </div>

                  <div data-help="class-list-form-active" className="flex items-center gap-3 rounded-xl bg-card border border-border px-4 py-3">
                    <Switch checked={formIsActive} onCheckedChange={(v) => setClassValue("is_active", v)} />
                    <div>
                      <p className="text-sm font-semibold">Active</p>
                      <p className="text-xs text-muted-foreground">Class is visible and bookable</p>
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="content" className="space-y-5 mt-0">
                  {/* Card image - 4:5 portrait, the homepage class grid */}
                  <div data-help="class-list-card-image" className="space-y-1.5">
                    <Label className={FORM_LABEL_CLS}>Card Image &middot; 4:5</Label>
                    <div className="space-y-3">
                      <div className={cn("relative w-40 rounded-xl overflow-hidden border border-border/60 bg-muted/30 flex items-center justify-center", FRAME_CLS.classCard)}>
                        {imageUrl ? (
                          <>
                            <img
                              src={imageUrl}
                              alt="Class card preview"
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() => setImageUrl(null)}
                              className="absolute top-2 right-2 rounded-full bg-destructive p-1.5 hover:bg-destructive/90 transition-colors"
                            >
                              <X className="w-3.5 h-3.5 text-destructive-foreground" />
                            </button>
                          </>
                        ) : (
                          <span className="text-xs text-muted-foreground">No image</span>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <ImageUploadField spec="classCard" onChange={uploadClassImage("card")}>
                          {({ open, dragProps, dragging, busy }) => (
                            <button
                              type="button"
                              onClick={open}
                              {...dragProps}
                              disabled={uploading || busy}
                              className={cn(
                                "rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold hover:border-accent/50 transition-colors flex items-center gap-2 shrink-0 disabled:opacity-50 disabled:pointer-events-none",
                                dragging && "border-accent/50"
                              )}
                            >
                              <Upload className="w-4 h-4" />
                              {uploading ? "Uploading..." : "Upload Image"}
                            </button>
                          )}
                        </ImageUploadField>
                        {/* Copy = Crop again on the other slot's stored photo, at this slot's kind. */}
                        <ImageUploadField spec="classCard" value={headerImageUrl} onChange={uploadClassImage("card")}>
                          {({ cropAgain, busy }) => (
                            <Tooltip delayDuration={0}>
                              <TooltipTrigger asChild>
                                <button
                                  type="button"
                                  onClick={cropAgain}
                                  disabled={uploading || busy || !headerImageUrl}
                                  className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors shrink-0 disabled:opacity-50 disabled:pointer-events-none"
                                  aria-label="Copy from the wide image"
                                >
                                  <Copy className="w-4 h-4 text-foreground" />
                                </button>
                              </TooltipTrigger>
                              <TooltipContent side="bottom">Copy from the wide image and re-crop to 4:5</TooltipContent>
                            </Tooltip>
                          )}
                        </ImageUploadField>
                        <Input
                          placeholder="Or paste image URL"
                          value={imageUrl || ""}
                          onChange={(e) => setImageUrl(e.target.value || null)}
                          className={cn(FORM_INPUT_CLS, "flex-1")}
                        />
                      </div>
                      <p className="text-xs text-muted-foreground">Portrait photo for the class card on the homepage, plus the thumbnail in this list.</p>
                    </div>
                  </div>

                  {/* Wide image - 16:9, the class detail page */}
                  <div data-help="class-list-wide-image" className="space-y-1.5">
                    <Label className={FORM_LABEL_CLS}>Wide Image &middot; 16:9</Label>
                    <div className="space-y-3">
                      <div className={cn("relative w-full max-w-sm rounded-xl overflow-hidden border border-border/60 bg-muted/30 flex items-center justify-center", FRAME_CLS.classHeader)}>
                        {headerImageUrl ? (
                          <>
                            <img
                              src={headerImageUrl}
                              alt="Class wide preview"
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() => setHeaderImageUrl(null)}
                              className="absolute top-2 right-2 rounded-full bg-destructive p-1.5 hover:bg-destructive/90 transition-colors"
                            >
                              <X className="w-3.5 h-3.5 text-destructive-foreground" />
                            </button>
                          </>
                        ) : (
                          <span className="text-xs text-muted-foreground">No image</span>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <ImageUploadField spec="classHeader" onChange={uploadClassImage("wide")}>
                          {({ open, dragProps, dragging, busy }) => (
                            <button
                              type="button"
                              onClick={open}
                              {...dragProps}
                              disabled={uploading || busy}
                              className={cn(
                                "rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold hover:border-accent/50 transition-colors flex items-center gap-2 shrink-0 disabled:opacity-50 disabled:pointer-events-none",
                                dragging && "border-accent/50"
                              )}
                            >
                              <Upload className="w-4 h-4" />
                              {uploading ? "Uploading..." : "Upload Image"}
                            </button>
                          )}
                        </ImageUploadField>
                        <ImageUploadField spec="classHeader" value={imageUrl} onChange={uploadClassImage("wide")}>
                          {({ cropAgain, busy }) => (
                            <Tooltip delayDuration={0}>
                              <TooltipTrigger asChild>
                                <button
                                  type="button"
                                  onClick={cropAgain}
                                  disabled={uploading || busy || !imageUrl}
                                  className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors shrink-0 disabled:opacity-50 disabled:pointer-events-none"
                                  aria-label="Copy from the card image"
                                >
                                  <Copy className="w-4 h-4 text-foreground" />
                                </button>
                              </TooltipTrigger>
                              <TooltipContent side="bottom">Copy from the card image and re-crop to 16:9</TooltipContent>
                            </Tooltip>
                          )}
                        </ImageUploadField>
                        <Input
                          placeholder="Or paste image URL"
                          value={headerImageUrl || ""}
                          onChange={(e) => setHeaderImageUrl(e.target.value || null)}
                          className={cn(FORM_INPUT_CLS, "flex-1")}
                        />
                      </div>
                      <p className="text-xs text-muted-foreground">Landscape photo for the hero banner and the in-page image on the class detail page. Falls back to the card image when empty.</p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className={FORM_LABEL_CLS}>Full Description (Detail Page)</Label>
                    <Textarea
                      {...registerClass("full_description")}
                      rows={9}
                      placeholder="Detailed description shown on the class detail page."
                      className={FORM_TEXTAREA_CLS}
                    />
                  </div>
                </TabsContent>

                <TabsContent value="lists" className="space-y-6 mt-0">
                  <div data-help="class-list-learn" className="space-y-2">
                    <Label className={FORM_LABEL_CLS}>What You'll Learn</Label>
                    <div className="space-y-2">
                      {whatYouLearn.map((item, i) => (
                        <div key={i} className="flex items-center gap-2 bg-card border border-border/60 rounded-xl px-3 py-2">
                          <span className="flex-1 text-sm">{item}</span>
                          <button
                            type="button"
                            onClick={() => removeListItem("learn", i)}
                            className="rounded-lg p-1 text-destructive hover:bg-destructive/10 transition-colors shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                      <div className="flex gap-2">
                        <Input
                          placeholder="e.g. Guard passing techniques"
                          value={newLearnItem}
                          onChange={(e) => setNewLearnItem(e.target.value)}
                          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addListItem("learn", newLearnItem); } }}
                          className={FORM_INPUT_CLS}
                        />
                        <button
                          type="button"
                          onClick={() => addListItem("learn", newLearnItem)}
                          className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors shrink-0"
                          aria-label="Add item"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>

                  <div data-help="class-list-bring" className="space-y-2">
                    <Label className={FORM_LABEL_CLS}>What to Bring</Label>
                    <div className="space-y-2">
                      {whatToBring.map((item, i) => (
                        <div key={i} className="flex items-center gap-2 bg-card border border-border/60 rounded-xl px-3 py-2">
                          <span className="flex-1 text-sm">{item}</span>
                          <button
                            type="button"
                            onClick={() => removeListItem("bring", i)}
                            className="rounded-lg p-1 text-destructive hover:bg-destructive/10 transition-colors shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                      <div className="flex gap-2">
                        <Input
                          placeholder="e.g. Gi/Kimono, mouthguard"
                          value={newBringItem}
                          onChange={(e) => setNewBringItem(e.target.value)}
                          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addListItem("bring", newBringItem); } }}
                          className={FORM_INPUT_CLS}
                        />
                        <button
                          type="button"
                          onClick={() => addListItem("bring", newBringItem)}
                          className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors shrink-0"
                          aria-label="Add item"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </TabsContent>
              </div>

              <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => { setDialogOpen(false); resetDialogState(); }}
                  className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  data-help="class-list-form-save"
                  className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2"
                >
                  <Save className="w-4 h-4" />
                  {editingId ? "Save Changes" : "Add Class"}
                </button>
              </DialogFooter>
            </Tabs>
          </DialogContent>
          </Dialog>
          </div>
        }
      />

      {!capacityLimitsOn && (
        <p data-help="class-list-capacity-banner" className={cn(STATUS_TONE_NOTE_CLASS.warning, "px-4")}>
          Capacity limits are off — every class can be booked without a limit. Each class keeps its
          Max Capacity for when the limits are turned back on.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input data-help="class-list-search" placeholder="Search by name or type..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className={cn(FORM_INPUT_CLS, "pl-9")} />
        </div>
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger data-help="class-list-category-filter" className={cn(FORM_SELECT_TRIGGER_CLS, "w-48", categoryFilter !== "all" && "border-accent bg-accent/5")}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All</SelectItem>
            <SelectItem value="adults">Adults</SelectItem>
            <SelectItem value="kids">Kids</SelectItem>
            <SelectItem value="open">Open</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Table - a failed load is the recovery box, never an empty class list. */}
      {loadFailed(classesQuery) ? (
        <AdminLoadFailed title="Couldn't load the classes" queries={[classesQuery]} />
      ) : loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-16 bg-muted/30 rounded animate-pulse" />)}
          <AdminSlowLine />
        </div>
      ) : (
        <div data-help="class-list-table" className="bg-muted/30 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px]">
              <thead className="bg-muted/50 sticky top-0 z-10">
                <tr className="border-b border-accent/20">
                  <th className="text-left p-3 font-black text-xs">Image</th>
                  <th className="text-left p-3 font-black text-xs cursor-pointer select-none hover:text-foreground" onClick={() => handleSort("name")}>
                    <span className="inline-flex items-center">Name<SortIcon col="name" sortCol={sortCol} sortDir={sortDir} /></span>
                  </th>
                  <th className="text-left p-3 font-black text-xs">Category</th>
                  <th className="text-left p-3 font-black text-xs cursor-pointer select-none hover:text-foreground" onClick={() => handleSort("level")}>
                    <span className="inline-flex items-center">Level<SortIcon col="level" sortCol={sortCol} sortDir={sortDir} /></span>
                  </th>
                  <th className="text-left p-3 font-black text-xs cursor-pointer select-none hover:text-foreground" onClick={() => handleSort("duration")}>
                    <span className="inline-flex items-center">Duration<SortIcon col="duration" sortCol={sortCol} sortDir={sortDir} /></span>
                  </th>
                  <th className="text-left p-3 font-black text-xs cursor-pointer select-none hover:text-foreground" onClick={() => handleSort("capacity")}>
                    <span className="inline-flex items-center">Capacity<SortIcon col="capacity" sortCol={sortCol} sortDir={sortDir} /></span>
                  </th>
                  <th className="text-left p-3 font-black text-xs cursor-pointer select-none hover:text-foreground" onClick={() => handleSort("slots")}>
                    <span className="inline-flex items-center">Slots<SortIcon col="slots" sortCol={sortCol} sortDir={sortDir} /></span>
                  </th>
                  <th className="text-left p-3 font-black text-xs cursor-pointer select-none hover:text-foreground" onClick={() => handleSort("status")}>
                    <span className="inline-flex items-center">Status<SortIcon col="status" sortCol={sortCol} sortDir={sortDir} /></span>
                  </th>
                  <th className="text-right p-3 font-black text-xs">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((cls) => {
                  const clsSuggested = inferClassHexColors(cls.class_type, cls.name);
                  const dotColor = resolveCardColor(cls.card_dot_color, clsSuggested.dot);
                  return (
                    <tr key={cls.id} className="border-b border-accent/10 hover:bg-muted/20">
                      <td className="p-3">
                        <div className="w-12 h-12 rounded-lg overflow-hidden bg-muted">
                          {cls.image_url && (
                            <img
                              src={cls.image_url}
                              alt={cls.name}
                              className="w-full h-full object-cover"
                            />
                          )}
                        </div>
                      </td>
                      <td className="p-3 font-semibold text-sm">
                        <div className="inline-flex items-center gap-2">
                          <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: dotColor }} />
                          <span>{cls.name}</span>
                        </div>
                      </td>
                      <td className="p-3">
                        <Select value={cls.category || "adults"} onValueChange={(v) => handleCategoryUpdate(cls, v)}>
                          <SelectTrigger data-help="class-list-row-category" className={cn(FORM_SELECT_TRIGGER_CLS, "h-8 w-[110px] text-xs")}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="adults">Adults</SelectItem>
                            <SelectItem value="kids">Kids</SelectItem>
                            <SelectItem value="open">Open</SelectItem>
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="p-3">
                        <Select value={cls.skill_level || "all-levels"} onValueChange={(v) => handleSkillLevelUpdate(cls, v)}>
                          <SelectTrigger data-help="class-list-row-level" className={cn(FORM_SELECT_TRIGGER_CLS, "h-8 w-[130px] text-xs")}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {CLASS_LEVELS.map((l) => <SelectItem key={l.value} value={l.value}>{l.label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="p-3 text-sm text-muted-foreground">{cls.duration_minutes || 60} min</td>
                      <td data-help="class-list-row-capacity" className="p-3 text-sm text-muted-foreground">
                        {!cls.max_capacity || cls.max_capacity === 0 ? "Unlimited" : capacityLimitsOn ? cls.max_capacity : (
                          <>Unlimited <span className="text-muted-foreground/60">({cls.max_capacity} when on)</span></>
                        )}
                      </td>
                      <td className="p-3 text-xs text-muted-foreground">{scheduleCounts[cls.id] || 0}</td>
                      <td className="p-3">
                        <Switch data-help="class-list-row-status" checked={cls.is_active} onCheckedChange={() => handleToggle(cls)} />
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Tooltip delayDuration={0}>
                            <TooltipTrigger asChild>
                              <Button type="button" variant="ghost" size="icon"
                                data-help="class-list-row-edit"
                                onClick={() => openEdit(cls)}
                                className="h-8 w-8 hover:bg-accent/10 hover:text-foreground">
                                <Edit className="h-4 w-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent side="top">Edit class</TooltipContent>
                          </Tooltip>
                          <Tooltip delayDuration={0}>
                            <TooltipTrigger asChild>
                              <Button type="button" variant="ghost" size="icon"
                                data-help="class-list-row-delete"
                                onClick={() => handleDelete(cls.id)}
                                className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive">
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent side="top">Delete class</TooltipContent>
                          </Tooltip>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={9} className="text-center py-12 text-muted-foreground text-sm">No classes found</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

    </div>
  );
}
