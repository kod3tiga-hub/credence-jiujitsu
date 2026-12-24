import { StatusChip } from "@/components/shared/StatusChip";
import { useEffect, useMemo, useState } from "react";
import { formatIDR } from "@/lib/format";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { SortIcon } from "@/components/shared/SortIcon";
import {
  Check,
  CreditCard,
  Edit,
  ListChecks,
  MessageCircle,
  Save,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import PhoneNumberInput from "@/components/ui/phone-number-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "@/hooks/use-toast";
import { FAILURE_NEXT_FORM_KEPT, refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import { refuseWhileOffline } from "@/lib/offline";
import { cn } from "@/lib/utils";
import { classLevelLabel, classLevelTagClass } from "@/lib/classLevel";
import { PLAN_CARD_COLOR_PRESETS, resolvePlanCardColor } from "@/lib/planColors";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { deletedNothing, toastNotDeleted } from "@/lib/adminDelete";
import { isVisitPass } from "@/lib/membershipStatus";
import { VisitPackageDialog } from "@/components/admin/memberships/VisitPackageDialog";
import { VisitPackagesCard } from "@/components/admin/memberships/VisitPackagesCard";

interface MembershipPlan {
  id: string;
  name: string;
  slug: string | null;
  description: string | null;
  price: number;
  duration_days: number | null;
  duration_months: number | null;
  plan_type: string | null;
  sale_channel: string | null;
  target_audience: string | null;
  access_track: string | null;
  booking_limit: number | null;
  features: unknown;
  class_access: unknown;
  card_color: string | null;
  is_active: boolean;
}

interface ClassOption {
  id: string;
  name: string;
  class_type: string;
  is_active: boolean;
}

// Adult plans split into two tracks (All Levels / Beginner); kids stay single-track.
type FeatureTemplateKey =
  | "adult_all-levels_monthly"
  | "adult_all-levels_daily_pass"
  | "adult_beginner_monthly"
  | "adult_beginner_daily_pass"
  | "kids_monthly"
  | "kids_daily_pass";
type AudienceFilter = "all" | "adult" | "kids";
type AdultTrack = "all-levels" | "beginner";
type SettingsDialog = "features" | "access" | "whatsapp" | null;
type SortColumn = "name" | "audience" | "type" | "duration" | "price" | "status";
type SortDirection = "asc" | "desc";

// Normalize a stored access_track value to one of the two adult tracks (default All Levels).
// The DB check constraint on membership_plans.card_color only accepts #RRGGBB.
const HEX6_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

const normalizeTrack = (track?: string | null): AdultTrack =>
  (track || "").toLowerCase() === "beginner" ? "beginner" : "all-levels";

const FEATURE_TEMPLATE_OPTIONS: Array<{ key: FeatureTemplateKey; label: string }> = [
  { key: "adult_all-levels_monthly", label: "Adults (All Levels) · Monthly" },
  { key: "adult_all-levels_daily_pass", label: "Adults (All Levels) · Visit Pass" },
  { key: "adult_beginner_monthly", label: "Adults (Beginner) · Monthly" },
  { key: "adult_beginner_daily_pass", label: "Adults (Beginner) · Visit Pass" },
  { key: "kids_monthly", label: "Kids · Monthly" },
  { key: "kids_daily_pass", label: "Kids · Visit Pass" },
];

const getTemplateKey = (
  targetAudience?: string | null,
  planType?: string | null,
  accessTrack?: string | null,
): FeatureTemplateKey => {
  const isKids = (targetAudience || "adult").toLowerCase() === "kids";
  // The feature lists are kept per audience and kind: every public Visit Pass of an audience shares
  // one list (its keys still carry the Daily Pass names).
  const type = isVisitPass({ plan_type: (planType || "monthly").toLowerCase() }) ? "daily_pass" : "monthly";
  if (isKids) return `kids_${type}` as FeatureTemplateKey;
  return `adult_${normalizeTrack(accessTrack)}_${type}` as FeatureTemplateKey;
};

const parseFeatures = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  if (typeof value !== "string") return [];

  const trimmed = value.trim();
  if (!trimmed) return [];

  try {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) return parsed.map((item) => String(item).trim()).filter(Boolean);
  } catch {
    // Plain text is accepted below.
  }

  return trimmed
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
};

const stripDurationTokens = (name?: string | null): string =>
  (name || "")
    .toLowerCase()
    .replace(/\badults\b/g, "adult")
    .replace(/\bkids\b/g, "kid")
    .replace(/\bchildren\b/g, "kid")
    .replace(/\b\d+\b/g, " ")
    .replace(/\b(months?|monthly|years?|yearly|annual(?:ly)?|weeks?|weekly|days?|daily)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const accessGroupKey = (plan: {
  target_audience?: string | null;
  plan_type?: string | null;
  access_track?: string | null;
  name?: string | null;
}): string =>
  `${getTemplateKey(plan.target_audience, plan.plan_type, plan.access_track)}|${stripDurationTokens(plan.name)}`;

interface AccessGroup {
  key: string;
  planIds: string[];
  planNames: string[];
  audienceLabel: string;
  typeLabel: string;
}

const getAccessGroupLabel = (group: AccessGroup): string => {
  const primaryName = group.planNames[0] || `${group.audienceLabel} ${group.typeLabel}`;
  return group.planNames.length > 1
    ? `${primaryName} (${group.planNames.length} durations)`
    : primaryName;
};

const createPlanSlug = (name: string): string =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "membership-plan";

const getUniquePlanSlug = (name: string, plans: MembershipPlan[]): string => {
  const baseSlug = createPlanSlug(name);
  const existingSlugs = new Set(plans.map((plan) => plan.slug).filter(Boolean));
  if (!existingSlugs.has(baseSlug)) return baseSlug;

  let suffix = 2;
  while (existingSlugs.has(`${baseSlug}-${suffix}`)) suffix += 1;
  return `${baseSlug}-${suffix}`;
};

// How long a package runs, in days, for sorting only: a package is valid for days OR months, never both.
const getPlanDurationDays = (plan: MembershipPlan): number => {
  const storedDays = Number(plan.duration_days);
  if (Number.isFinite(storedDays) && storedDays > 0) return storedDays;

  const storedMonths = Number(plan.duration_months);
  if (!Number.isFinite(storedMonths) || storedMonths <= 0) return 0;
  const fullYears = Math.floor(storedMonths / 12);
  return fullYears * 365 + (storedMonths % 12) * 30;
};

const NO_PLANS: MembershipPlan[] = [];
const NO_CLASS_OPTIONS: ClassOption[] = [];

export default function MembershipsManager() {
  const [audienceFilter, setAudienceFilter] = useState<AudienceFilter>("all");
  const [sortColumn, setSortColumn] = useState<SortColumn>("duration");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const [editingPlan, setEditingPlan] = useState<Partial<MembershipPlan> | null>(null);
  const [planDialogOpen, setPlanDialogOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MembershipPlan | null>(null);
  const [visitDialogOpen, setVisitDialogOpen] = useState(false);
  const [visitDialogPlan, setVisitDialogPlan] = useState<MembershipPlan | null>(null);
  const [settingsDialog, setSettingsDialog] = useState<SettingsDialog>(null);
  const [settingsBaseline, setSettingsBaseline] = useState("");
  const [discardSettingsOpen, setDiscardSettingsOpen] = useState(false);
  const [selectedFeatureTemplate, setSelectedFeatureTemplate] =
    useState<FeatureTemplateKey>("adult_all-levels_monthly");
  const [selectedAccessGroup, setSelectedAccessGroup] = useState("");

  const [featureTemplates, setFeatureTemplates] = useState<Record<FeatureTemplateKey, string>>({
    "adult_all-levels_monthly": "",
    "adult_all-levels_daily_pass": "",
    "adult_beginner_monthly": "",
    "adult_beginner_daily_pass": "",
    kids_monthly: "",
    kids_daily_pass: "",
  });
  const [savingTemplates, setSavingTemplates] = useState(false);
  const [classAccess, setClassAccess] = useState<Record<string, string[]>>({});
  const [savingClassAccess, setSavingClassAccess] = useState(false);
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [savingWa, setSavingWa] = useState(false);

  const fetchPlans = async (): Promise<MembershipPlan[]> => {
    const { data, error } = await supabase.from("membership_plans").select("*").order("price");
    if (error) throw error;
    return (data || []) as MembershipPlan[];
  };

  const queryClient = useQueryClient();
  const plansQuery = useQuery({
    queryKey: ["admin", "membership-plans-manager"],
    queryFn: fetchPlans,
    staleTime: 60_000,
  });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data: plans = NO_PLANS, isPending: loadingPlans, refetch } = plansQuery;

  const classesQuery = useQuery({
    queryKey: ["admin", "membership-class-options"],
    queryFn: async (): Promise<ClassOption[]> => {
      const { data, error } = await supabase
        .from("classes")
        .select("id, name, class_type, is_active")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return (data || []) as ClassOption[];
    },
    staleTime: 60_000,
  });
  const { data: classes = NO_CLASS_OPTIONS } = classesQuery;
  // A failed read is the recovery box in place of the plans - and the plan and settings dialogs
  // stay shut: on an unread class list a save would clear every package's classes.
  const pageQueries = [plansQuery, classesQuery];
  const pageFailed = loadFailed(pageQueries);

  // Visit passes (Daily Pass, Free Trial, Open Mat Pass…) are managed in the Visit Packages card - each keeps
  // its own credits, validity and classes - so the monthly table and the class-access families hold the
  // packages counted by time only.
  const visitPlans = useMemo(() => plans.filter((plan) => isVisitPass(plan)), [plans]);
  const visiblePlans = useMemo(() => plans.filter((plan) => !isVisitPass(plan)), [plans]);

  const accessGroups = useMemo<AccessGroup[]>(() => {
    const groups = new Map<string, AccessGroup>();

    for (const plan of visiblePlans) {
      const key = accessGroupKey(plan);
      const existing = groups.get(key);
      if (existing) {
        existing.planIds.push(plan.id);
        existing.planNames.push(plan.name);
        continue;
      }

      groups.set(key, {
        key,
        planIds: [plan.id],
        planNames: [plan.name],
        audienceLabel: (plan.target_audience || "").toLowerCase() === "kids" ? "Kids" : "Adults",
        typeLabel: "Monthly",
      });
    }

    return [...groups.values()];
  }, [visiblePlans]);

  const filteredPlans = useMemo(
    () =>
      audienceFilter === "all"
        ? visiblePlans
        : visiblePlans.filter((plan) => (plan.target_audience || "adult").toLowerCase() === audienceFilter),
    [audienceFilter, visiblePlans],
  );

  const sortedPlans = useMemo(() => {
    return [...filteredPlans].sort((left, right) => {
      let comparison = 0;

      if (sortColumn === "name") comparison = left.name.localeCompare(right.name);
      if (sortColumn === "audience") {
        comparison = (left.target_audience || "adult").localeCompare(right.target_audience || "adult");
      }
      if (sortColumn === "type") {
        comparison = (left.plan_type || "monthly").localeCompare(right.plan_type || "monthly");
      }
      if (sortColumn === "duration") {
        comparison = getPlanDurationDays(left) - getPlanDurationDays(right);
      }
      if (sortColumn === "price") comparison = Number(left.price) - Number(right.price);
      if (sortColumn === "status") {
        comparison = left.is_active === right.is_active ? 0 : left.is_active ? -1 : 1;
      }

      if (comparison === 0) comparison = left.name.localeCompare(right.name);
      return sortDirection === "asc" ? comparison : -comparison;
    });
  }, [filteredPlans, sortColumn, sortDirection]);

  const handleSort = (column: SortColumn) => {
    if (sortColumn === column) {
      setSortDirection((direction) => direction === "asc" ? "desc" : "asc");
      return;
    }
    setSortColumn(column);
    setSortDirection("asc");
  };

  const currentAccessGroup = accessGroups.find((group) => group.key === selectedAccessGroup);
  const currentAccess = selectedAccessGroup ? classAccess[selectedAccessGroup] || [] : [];

  const getSettingsSnapshot = (dialog: Exclude<SettingsDialog, null>) => {
    if (dialog === "features") return JSON.stringify(featureTemplates);
    if (dialog === "access") return JSON.stringify(classAccess);
    return whatsappNumber;
  };

  const openSettingsDialog = (dialog: Exclude<SettingsDialog, null>) => {
    setSettingsBaseline(getSettingsSnapshot(dialog));
    setSettingsDialog(dialog);
  };

  const requestSettingsClose = () => {
    if (settingsDialog && getSettingsSnapshot(settingsDialog) !== settingsBaseline) {
      setDiscardSettingsOpen(true);
      return;
    }
    setSettingsDialog(null);
  };

  const discardSettingsChanges = () => {
    if (settingsDialog === "features") {
      setFeatureTemplates(JSON.parse(settingsBaseline) as Record<FeatureTemplateKey, string>);
    } else if (settingsDialog === "access") {
      setClassAccess(JSON.parse(settingsBaseline) as Record<string, string[]>);
    } else if (settingsDialog === "whatsapp") {
      setWhatsappNumber(settingsBaseline);
    }

    setDiscardSettingsOpen(false);
    setSettingsDialog(null);
  };

  useEffect(() => {
    const fetchWhatsApp = async () => {
      const { data } = await supabase
        .from("site_settings")
        .select("setting_value")
        .eq("setting_key", "admin_whatsapp_number")
        .single();

      if (!data) return;
      const value = data.setting_value;
      const rawValue = typeof value === "string" ? value.replace(/"/g, "") : String(value);
      setWhatsappNumber(rawValue.replace(/\D/g, ""));
    };

    fetchWhatsApp();
  }, []);

  useEffect(() => {
    const firstFeatures: Partial<Record<FeatureTemplateKey, string[]>> = {};
    const firstAccess: Record<string, string[]> = {};

    plans.forEach((plan) => {
      const templateKey = getTemplateKey(plan.target_audience, plan.plan_type, plan.access_track);
      if (!firstFeatures[templateKey]) firstFeatures[templateKey] = parseFeatures(plan.features);

      const groupKey = accessGroupKey(plan);
      if (!(groupKey in firstAccess)) firstAccess[groupKey] = parseFeatures(plan.class_access);
    });

    setFeatureTemplates({
      "adult_all-levels_monthly": (firstFeatures["adult_all-levels_monthly"] || []).join("\n"),
      "adult_all-levels_daily_pass": (firstFeatures["adult_all-levels_daily_pass"] || []).join("\n"),
      "adult_beginner_monthly": (firstFeatures["adult_beginner_monthly"] || []).join("\n"),
      "adult_beginner_daily_pass": (firstFeatures["adult_beginner_daily_pass"] || []).join("\n"),
      kids_monthly: (firstFeatures.kids_monthly || []).join("\n"),
      kids_daily_pass: (firstFeatures.kids_daily_pass || []).join("\n"),
    });
    setClassAccess(firstAccess);

  }, [plans]);

  useEffect(() => {
    if (!accessGroups.length) {
      setSelectedAccessGroup("");
      return;
    }

    if (!accessGroups.some((group) => group.key === selectedAccessGroup)) {
      setSelectedAccessGroup(accessGroups[0].key);
    }
  }, [accessGroups, selectedAccessGroup]);

  const openNewPlan = () => {
    setEditingPlan({
      name: "",
      description: "",
      price: 0,
      duration_months: 1,
      plan_type: "monthly",
      target_audience: "adult",
      sale_channel: "public",
      is_active: true,
    });
    setPlanDialogOpen(true);
  };

  const handleSavePlan = async () => {
    if (!editingPlan) return;
    const name = editingPlan.name?.trim() || "";
    const price = Number(editingPlan.price);
    const durationMonths = Number(editingPlan.duration_months);

    if (
      !name ||
      !Number.isFinite(price) ||
      price < 0 ||
      !Number.isInteger(durationMonths) ||
      durationMonths < 1
    ) {
      toast({
        title: "Check required fields",
        description: "Enter a valid package name, price, and duration.",
        variant: "destructive",
      });
      return;
    }

    const isKids = (editingPlan.target_audience || "adult").toLowerCase() === "kids";
    const accessTrack = isKids ? null : normalizeTrack(editingPlan.access_track);
    const templateKey = getTemplateKey(editingPlan.target_audience, "monthly", accessTrack);
    const planData = {
      name,
      description: editingPlan.description?.trim() || null,
      price,
      // One structure: a monthly package is counted by months and has no credits. Visit passes are
      // made and edited in the Visit Packages card.
      plan_type: "monthly",
      booking_limit: null,
      duration_days: null,
      duration_months: durationMonths,
      target_audience: editingPlan.target_audience || "adult",
      access_track: accessTrack,
      is_active: editingPlan.is_active ?? true,
      features: parseFeatures(featureTemplates[templateKey]),
      class_access: classAccess[accessGroupKey({ ...editingPlan, plan_type: "monthly", access_track: accessTrack })] || [],
      // Public pricing-card accent. NULL falls back to the audience default.
      card_color: HEX6_COLOR_REGEX.test(editingPlan.card_color || "")
        ? (editingPlan.card_color as string).toUpperCase()
        : null,
    };

    if (refusedOffline("Couldn't save the plan")) return;
    const result = editingPlan.id
      ? await supabase.from("membership_plans").update(planData).eq("id", editingPlan.id)
      : await supabase.from("membership_plans").insert({
          ...planData,
          slug: getUniquePlanSlug(name, plans),
        });

    if (result.error) {
      showFailureToast({ title: "Couldn't save the plan", error: result.error, unchanged: "Nothing was saved.", next: FAILURE_NEXT_FORM_KEPT });
      return;
    }

    await refetch();
    // The public pricing page reads this key and persists it for 24h - a save must bust it.
    void queryClient.invalidateQueries({ queryKey: ["membership-plans"] });
    setPlanDialogOpen(false);
    setEditingPlan(null);
    toast({ title: "Saved", description: "Plan saved successfully." });
  };

  const handleDeletePlan = async () => {
    if (!deleteTarget) return;
    if (refusedOffline(`Couldn't delete ${deleteTarget.name}`)) return;
    const { data: removed, error } = await supabase.from("membership_plans").delete().eq("id", deleteTarget.id).select("id");

    if (error) {
      // Records still name this plan: a registration (a paid invoice) blocks by its key (23503), a
      // package request by its own check (23514, package_requests_plan_or_program). Both get the
      // same plain refusal.
      if (error.code === "23503" || error.code === "23514") {
        toast({
          title: "Can't delete this plan",
          description: "This plan has been used by members and can't be deleted. Turn it off (inactive) instead.",
          variant: "destructive",
        });
        return;
      }
      showFailureToast({ title: `Couldn't delete ${deleteTarget.name}`, error, unchanged: "The plan is still there." });
      return;
    }
    if (deletedNothing(removed)) { toastNotDeleted(); return; }

    setDeleteTarget(null);
    await refetch();
    void queryClient.invalidateQueries({ queryKey: ["membership-plans"] });
    toast({ title: "Deleted", description: "The membership plan was removed." });
  };

  const handleToggleActive = async (plan: MembershipPlan) => {
    const failTitle = `Couldn't turn ${plan.name} ${plan.is_active ? "off" : "on"}`;
    if (refusedOffline(failTitle)) return;
    const { error } = await supabase
      .from("membership_plans")
      .update({ is_active: !plan.is_active })
      .eq("id", plan.id);

    if (error) {
      showFailureToast({ title: failTitle, error, unchanged: "Nothing was changed." });
      return;
    }
    await refetch();
    void queryClient.invalidateQueries({ queryKey: ["membership-plans"] });
  };

  const saveFeatureTemplates = async () => {
    setSavingTemplates(true);
    try {
      refuseWhileOffline("change");
      const updates: Array<{
        audience: "adult" | "kids";
        track: AdultTrack | null;
        plan_type: "monthly" | "daily_pass";
        features: string[];
      }> = [
        { audience: "adult", track: "all-levels", plan_type: "monthly", features: parseFeatures(featureTemplates["adult_all-levels_monthly"]) },
        { audience: "adult", track: "all-levels", plan_type: "daily_pass", features: parseFeatures(featureTemplates["adult_all-levels_daily_pass"]) },
        { audience: "adult", track: "beginner", plan_type: "monthly", features: parseFeatures(featureTemplates["adult_beginner_monthly"]) },
        { audience: "adult", track: "beginner", plan_type: "daily_pass", features: parseFeatures(featureTemplates["adult_beginner_daily_pass"]) },
        { audience: "kids", track: null, plan_type: "monthly", features: parseFeatures(featureTemplates.kids_monthly) },
        { audience: "kids", track: null, plan_type: "daily_pass", features: parseFeatures(featureTemplates.kids_daily_pass) },
      ];

      for (const item of updates) {
        // .in([...]) covers the singular/plural audience rows (e.g. an "adults" plan).
        const base = supabase.from("membership_plans").update({ features: item.features } as never);
        // A Visit Pass uses the Daily Pass bucket; the Free Trial (admin only) has its own card.
        let query = item.plan_type === "monthly"
          ? base.eq("plan_type", "monthly")
          : base.eq("plan_type", "visit_pass").eq("sale_channel", "public");
        query = item.audience === "adult"
          ? query.in("target_audience", ["adult", "adults"]).eq("access_track", item.track as string)
          : query.in("target_audience", ["kids", "kid"]);
        const { error } = await query;
        if (error) throw error;
      }

      await refetch();
      void queryClient.invalidateQueries({ queryKey: ["membership-plans"] });
      setSettingsDialog(null);
      toast({ title: "Saved", description: "Feature templates updated." });
    } catch (error: unknown) {
      // One update per package bucket: a failure part-way leaves the earlier buckets saved.
      showFailureToast({ title: "Couldn't save every feature list", error, next: "Some packages may already show the new list. Your changes are still here — save again." });
    } finally {
      setSavingTemplates(false);
    }
  };

  const toggleClassAccess = (classId: string) => {
    if (!selectedAccessGroup) return;
    setClassAccess((previous) => {
      const selected = previous[selectedAccessGroup] || [];
      return {
        ...previous,
        [selectedAccessGroup]: selected.includes(classId)
          ? selected.filter((id) => id !== classId)
          : [...selected, classId],
      };
    });
  };

  const setAllClassAccess = (selected: boolean) => {
    if (!selectedAccessGroup) return;
    setClassAccess((previous) => ({
      ...previous,
      [selectedAccessGroup]: selected ? classes.map((item) => item.id) : [],
    }));
  };

  const saveClassAccess = async () => {
    setSavingClassAccess(true);
    try {
      refuseWhileOffline("change");
      for (const group of accessGroups) {
        if (!group.planIds.length) continue;
        const { error } = await supabase
          .from("membership_plans")
          .update({ class_access: classAccess[group.key] || [] } as never)
          .in("id", group.planIds);
        if (error) throw error;
      }

      await refetch();
      void queryClient.invalidateQueries({ queryKey: ["membership-plans"] });
      setSettingsDialog(null);
      toast({ title: "Saved", description: "Class access updated." });
    } catch (error: unknown) {
      showFailureToast({ title: "Couldn't save every class access list", error, next: "Some packages may already have the new classes. Your changes are still here — save again." });
    } finally {
      setSavingClassAccess(false);
    }
  };

  const saveWhatsApp = async () => {
    if (refusedOffline("Couldn't save the WhatsApp number")) return;
    setSavingWa(true);
    const { error } = await supabase
      .from("site_settings")
      .update({ setting_value: JSON.stringify(whatsappNumber) })
      .eq("setting_key", "admin_whatsapp_number");
    setSavingWa(false);

    if (error) {
      showFailureToast({ title: "Couldn't save the WhatsApp number", error, unchanged: "The number is as it was." });
      return;
    }

    setSettingsDialog(null);
    // Every WhatsApp button in the app reads `["admin-whatsapp"]` (persisted for 24 h).
    void queryClient.invalidateQueries({ queryKey: ["admin-whatsapp"] });
    toast({ title: "Saved", description: "WhatsApp number updated." });
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="MEMBERSHIP PLANS"
        subtitle="Manage pricing, availability, and plan settings"
        actions={
          <Tooltip delayDuration={0}>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={openNewPlan}
                data-help="plans-add"
                className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90"
              >
                <span className="text-xl leading-none">+</span>
                Add Plan
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Create a membership plan</TooltipContent>
          </Tooltip>
        }
      />

      {pageFailed ? (
        <AdminLoadFailed title="Couldn't load the membership plans" queries={pageQueries} />
      ) : (<>
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5">
          <span className={FORM_LABEL_CLS}>Audience</span>
          <Select value={audienceFilter} onValueChange={(value) => setAudienceFilter(value as AudienceFilter)}>
            <SelectTrigger
              data-help="plans-audience-filter"
              className={cn(
                FORM_SELECT_TRIGGER_CLS, "h-8 w-32 text-xs",
                audienceFilter !== "all" && "border-accent bg-accent/5",
              )}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All ({visiblePlans.length})</SelectItem>
              <SelectItem value="adult">
                Adults ({visiblePlans.filter((plan) => (plan.target_audience || "adult").toLowerCase() === "adult").length})
              </SelectItem>
              <SelectItem value="kids">
                Kids ({visiblePlans.filter((plan) => (plan.target_audience || "adult").toLowerCase() === "kids").length})
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <span className="text-xs text-muted-foreground">
          {filteredPlans.length} {filteredPlans.length === 1 ? "plan" : "plans"}
        </span>

        <div data-help="plans-settings" className="ml-auto flex flex-wrap items-center gap-2">
          {[
            { dialog: "features" as const, label: "Features", icon: ListChecks, help: "plans-features" },
            { dialog: "access" as const, label: "Class Access", icon: ShieldCheck, help: "plans-class-access" },
            { dialog: "whatsapp" as const, label: "WhatsApp", icon: MessageCircle, help: "plans-whatsapp" },
          ].map(({ dialog, label, icon: Icon, help }) => (
            <button
              key={dialog}
              type="button"
              data-help={help}
              onClick={() => openSettingsDialog(dialog)}
              className="flex h-8 items-center gap-1.5 rounded-xl border border-border bg-card px-3 text-xs font-semibold text-foreground transition-colors hover:border-accent/50"
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      <VisitPackagesCard<MembershipPlan>
        packages={visitPlans}
        classes={classes}
        onNew={() => {
          setVisitDialogPlan(null);
          setVisitDialogOpen(true);
        }}
        onEdit={(plan) => {
          setVisitDialogPlan(plan);
          setVisitDialogOpen(true);
        }}
        onDelete={setDeleteTarget}
        onToggleActive={handleToggleActive}
      />

      <div data-help="plans-table" className="overflow-hidden rounded-xl bg-muted/30">
        {loadingPlans ? (
          <div className="space-y-px">
            {[1, 2, 3, 4].map((item) => (
              <div key={item} className="h-16 animate-pulse bg-muted/20" />
            ))}
            <AdminSlowLine className="p-4" />
          </div>
        ) : filteredPlans.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <CreditCard className="mb-3 h-10 w-10 text-muted-foreground/40" />
            <p className="font-semibold">No plans found</p>
            <p className="mt-1 text-sm text-muted-foreground">Add a plan or choose another audience filter.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px]">
              <thead className="sticky top-0 z-10 bg-muted/50">
                <tr className="border-b border-accent/20">
                  {[
                    { column: "name" as const, label: "Plan", className: "min-w-[260px] text-left" },
                    { column: "audience" as const, label: "Audience", className: "text-left" },
                    { column: "type" as const, label: "Type", className: "text-left" },
                    { column: "duration" as const, label: "Duration", className: "text-left" },
                    { column: "price" as const, label: "Price", className: "text-right" },
                    { column: "status" as const, label: "Status", className: "text-left" },
                  ].map(({ column, label, className }) => (
                    <th
                      key={column}
                      className={cn(
                        "cursor-pointer select-none p-3 text-xs font-black text-muted-foreground transition-colors hover:text-foreground",
                        sortColumn === column && "text-foreground",
                        className,
                      )}
                      onClick={() => handleSort(column)}
                      aria-sort={
                        sortColumn === column
                          ? sortDirection === "asc" ? "ascending" : "descending"
                          : "none"
                      }
                    >
                      <span className={cn("inline-flex items-center", column === "price" && "justify-end")}>
                        {label}
                        <SortIcon
                          col={column}
                          sortCol={sortColumn}
                          sortDir={sortDirection}
                          accentActive
                        />
                      </span>
                    </th>
                  ))}
                  <th className="p-3 text-right text-xs font-black text-muted-foreground">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {sortedPlans.map((plan) => (
                  <tr
                    key={plan.id}
                    className={cn(
                      "border-b border-accent/10 hover:bg-muted/20",
                      !plan.is_active && "bg-background/20 text-muted-foreground",
                    )}
                  >
                    <td className="p-3 align-middle">
                      <div className="flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{
                            backgroundColor: resolvePlanCardColor(
                              plan.card_color,
                              (plan.target_audience || "adult").toLowerCase() === "kids" ? "kids" : "adults",
                            ),
                          }}
                        />
                        <p className="text-sm font-semibold text-foreground">{plan.name}</p>
                        {(plan.target_audience || "").toLowerCase() !== "kids" && plan.access_track && (
                          <span className={cn(
                            "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                            classLevelTagClass(plan.access_track),
                          )}>
                            {classLevelLabel(plan.access_track)}
                          </span>
                        )}
                      </div>
                      {plan.description && (
                        <p className="mt-0.5 max-w-[360px] truncate text-xs text-muted-foreground">
                          {plan.description}
                        </p>
                      )}
                    </td>
                    <td className="p-3 align-middle text-sm capitalize text-muted-foreground">
                      {plan.target_audience || "Adult"}
                    </td>
                    <td className="p-3 align-middle text-sm text-muted-foreground">Monthly</td>
                    <td className="p-3 align-middle text-sm text-muted-foreground">
                      {`${plan.duration_months} ${plan.duration_months === 1 ? "month" : "months"}`}
                    </td>
                    <td className="p-3 text-right align-middle text-sm font-bold tabular-nums text-accent">
                      {formatIDR(plan.price)}
                    </td>
                    <td className="p-3 align-middle">
                      <div className="flex items-center gap-2">
                        <Switch
                          data-help="plans-row-status"
                          checked={plan.is_active}
                          onCheckedChange={() => handleToggleActive(plan)}
                          aria-label={`${plan.is_active ? "Deactivate" : "Activate"} ${plan.name}`}
                        />
                        <StatusChip tone={plan.is_active ? "success" : "neutral"} className="px-1.5 text-[10px] uppercase">
                          {plan.is_active ? "Active" : "Inactive"}
                        </StatusChip>
                      </div>
                    </td>
                    <td className="p-3 align-middle text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Tooltip delayDuration={0}>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              data-help="plans-row-edit"
                              className="h-8 w-8 hover:bg-accent/10 hover:text-foreground"
                              onClick={() => {
                                setEditingPlan(plan);
                                setPlanDialogOpen(true);
                              }}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Edit plan</TooltipContent>
                        </Tooltip>
                        <Tooltip delayDuration={0}>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 rounded-md border border-transparent text-destructive hover:bg-destructive/10 hover:text-destructive"
                              data-help="plans-row-delete"
                              onClick={() => setDeleteTarget(plan)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Delete plan</TooltipContent>
                        </Tooltip>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </>)}

      <Dialog
        open={planDialogOpen && !pageFailed}
        onOpenChange={(open) => {
          setPlanDialogOpen(open);
          if (!open) setEditingPlan(null);
        }}
      >
        <DialogContent className="flex max-h-[90vh] w-full max-w-xl flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:rounded-3xl">
          <DialogHeader className="shrink-0 px-6 pb-4 pt-6">
            <DialogTitle className="text-2xl font-black tracking-wider">
              <span className="text-muted-foreground/50">{editingPlan?.id ? "EDIT" : "ADD"}</span>{" "}
              <span className="text-foreground">PLAN</span>
            </DialogTitle>
          </DialogHeader>

          {editingPlan && (
            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              <div className="space-y-1.5">
                <Label htmlFor="plan-name" className={FORM_LABEL_CLS}>Plan name</Label>
                <Input
                  id="plan-name"
                  data-help="plans-form-name"
                  value={editingPlan.name || ""}
                  onChange={(event) => setEditingPlan({ ...editingPlan, name: event.target.value })}
                  className={FORM_INPUT_CLS}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Audience</Label>
                  <Select
                    value={editingPlan.target_audience || "adult"}
                    onValueChange={(value) =>
                      setEditingPlan({
                        ...editingPlan,
                        target_audience: value,
                        // Track only applies to adults; clear it for kids.
                        access_track: value === "kids" ? null : normalizeTrack(editingPlan.access_track),
                      })
                    }
                  >
                    <SelectTrigger data-help="plans-form-audience" className="rounded-xl border-border bg-card focus:ring-0 focus:ring-offset-0"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="adult">Adults</SelectItem>
                      <SelectItem value="kids">Kids</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Type</Label>
                  <div data-help="plans-form-type" className="rounded-xl border border-border bg-muted/20 px-3 py-2 text-sm font-semibold">
                    Monthly
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Counted by time. A package counted in credits is a visit package: make it in the Visit Packages card.
                  </p>
                </div>
              </div>

              {(editingPlan.target_audience || "adult").toLowerCase() !== "kids" && (
                <div className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Access track</Label>
                  <Select
                    value={normalizeTrack(editingPlan.access_track)}
                    onValueChange={(value) => setEditingPlan({ ...editingPlan, access_track: value })}
                  >
                    <SelectTrigger data-help="plans-form-track" className="rounded-xl border-border bg-card focus:ring-0 focus:ring-offset-0"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all-levels">All Levels</SelectItem>
                      <SelectItem value="beginner">Beginner Only</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">Each track keeps its own features &amp; class access.</p>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="plan-price" className={FORM_LABEL_CLS}>Price (IDR)</Label>
                  <Input
                    id="plan-price"
                    data-help="plans-form-price"
                    type="number"
                    min="0"
                    value={editingPlan.price ?? 0}
                    onChange={(event) =>
                      setEditingPlan({ ...editingPlan, price: Number(event.target.value) })
                    }
                    className={FORM_INPUT_CLS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="plan-duration" className={FORM_LABEL_CLS}>Duration (months)</Label>
                  <Input
                    id="plan-duration"
                    data-help="plans-form-duration"
                    type="number"
                    min="1"
                    value={editingPlan.duration_months ?? 1}
                    onChange={(event) =>
                      setEditingPlan({ ...editingPlan, duration_months: Number(event.target.value) })
                    }
                    className={FORM_INPUT_CLS}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="plan-description" className={FORM_LABEL_CLS}>Description</Label>
                <Textarea
                  id="plan-description"
                  rows={3}
                  value={editingPlan.description || ""}
                  onChange={(event) =>
                    setEditingPlan({ ...editingPlan, description: event.target.value })
                  }
                  className={cn(FORM_INPUT_CLS, "resize-none")}
                />
              </div>

              {/* Card color - drives the accent on the public pricing card. */}
              {(() => {
                const audience =
                  (editingPlan.target_audience || "adult").toLowerCase() === "kids" ? "kids" : "adults";
                const resolved = resolvePlanCardColor(editingPlan.card_color, audience);
                const isCustom = HEX6_COLOR_REGEX.test(editingPlan.card_color || "");

                return (
                  <div data-help="plans-form-color" className="space-y-3 rounded-xl border border-border bg-card p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className={FORM_LABEL_CLS}>Card color</p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          Accent for this package on the public pricing page.
                        </p>
                      </div>
                      {isCustom && (
                        <button
                          type="button"
                          onClick={() => setEditingPlan({ ...editingPlan, card_color: null })}
                          className="shrink-0 rounded-lg px-2 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:text-foreground"
                        >
                          Reset to default
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        aria-label="Pick card color"
                        value={resolved}
                        onChange={(event) =>
                          setEditingPlan({ ...editingPlan, card_color: event.target.value.toUpperCase() })
                        }
                        className="h-10 w-12 shrink-0 cursor-pointer rounded-xl border border-border bg-card p-1"
                      />
                      <Input
                        value={editingPlan.card_color || ""}
                        placeholder={resolved}
                        onChange={(event) => {
                          const raw = event.target.value.trim();
                          setEditingPlan({ ...editingPlan, card_color: raw ? raw.toUpperCase() : null });
                        }}
                        className={cn(FORM_INPUT_CLS, "font-mono uppercase")}
                      />
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {PLAN_CARD_COLOR_PRESETS.map((preset) => (
                        <Tooltip key={preset.value} delayDuration={0}>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              aria-label={preset.label}
                              onClick={() => setEditingPlan({ ...editingPlan, card_color: preset.value })}
                              className={cn(
                                "h-7 w-7 rounded-full border-2 transition-transform hover:scale-110",
                                resolved.toUpperCase() === preset.value.toUpperCase()
                                  ? "border-foreground"
                                  : "border-border",
                              )}
                              style={{ backgroundColor: preset.value }}
                            />
                          </TooltipTrigger>
                          <TooltipContent side="bottom">{preset.label}</TooltipContent>
                        </Tooltip>
                      ))}
                    </div>

                    {editingPlan.card_color && !isCustom ? (
                      <p className="text-[11px] font-medium text-destructive">
                        Use a 6-digit hex like #8CB097 — anything else falls back to the default.
                      </p>
                    ) : null}
                  </div>
                );
              })()}

              <div data-help="plans-form-active" className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3">
                <div>
                  <p className="text-sm font-semibold">Active plan</p>
                  <p className="text-xs text-muted-foreground">Visible on the public pricing page.</p>
                </div>
                <Switch
                  checked={editingPlan.is_active ?? true}
                  onCheckedChange={(checked) => setEditingPlan({ ...editingPlan, is_active: checked })}
                />
              </div>

              <p className="text-xs text-muted-foreground">
                Features and class access are inherited from this plan's audience, access track, and package family.
              </p>
            </div>
          )}

          <DialogFooter className="shrink-0 flex-row items-center justify-end gap-2 border-t border-border/60 px-6 py-4">
            <button type="button" onClick={() => setPlanDialogOpen(false)} className="rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-accent/50">Cancel</button>
            <button type="button" onClick={handleSavePlan} data-help="plans-form-save" className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90">
              <Save className="h-4 w-4" />
              Save plan
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <VisitPackageDialog
        open={visitDialogOpen && !pageFailed}
        onOpenChange={(open) => {
          setVisitDialogOpen(open);
          if (!open) setVisitDialogPlan(null);
        }}
        plan={visitDialogPlan}
        classes={classes}
        takenSlugs={plans.map((plan) => plan.slug)}
        featuresFor={(audience) =>
          parseFeatures(featureTemplates[audience === "kids" ? "kids_daily_pass" : "adult_all-levels_daily_pass"])
        }
      />

      <Dialog open={settingsDialog === "features" && !pageFailed} onOpenChange={(open) => !open && requestSettingsClose()}>
        <DialogContent className="flex max-h-[90vh] w-full max-w-lg flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:rounded-3xl">
          <DialogHeader className="shrink-0 px-6 pb-4 pt-6">
            <DialogTitle className="text-2xl font-black tracking-wider">
              <span className="text-muted-foreground/50">FEATURE</span>{" "}
              <span className="text-foreground">TEMPLATES</span>
            </DialogTitle>
          </DialogHeader>
          <div
            className="flex-1 space-y-4 overflow-y-auto px-6 py-5
              [&::-webkit-scrollbar]:w-1.5
              [&::-webkit-scrollbar-track]:bg-transparent
              [&::-webkit-scrollbar-thumb]:rounded-full
              [&::-webkit-scrollbar-thumb]:bg-sage/40
              [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
            style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}
          >
            <div className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>
                Plan category
              </Label>
              <Select
                value={selectedFeatureTemplate}
                onValueChange={(value) => setSelectedFeatureTemplate(value as FeatureTemplateKey)}
              >
                <SelectTrigger data-help="plans-features-category" className={FORM_SELECT_TRIGGER_CLS}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FEATURE_TEMPLATE_OPTIONS.map((option) => (
                    <SelectItem key={option.key} value={option.key}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="feature-template" className={FORM_LABEL_CLS}>One feature per line</Label>
              <Textarea
                id="feature-template"
                data-help="plans-features-text"
                rows={6}
                value={featureTemplates[selectedFeatureTemplate]}
                onChange={(event) =>
                  setFeatureTemplates((previous) => ({
                    ...previous,
                    [selectedFeatureTemplate]: event.target.value,
                  }))
                }
                placeholder="Unlimited classes"
                className={cn(FORM_INPUT_CLS, "resize-none")}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Saving applies each template to every matching plan.
            </p>
          </div>
          <DialogFooter className="shrink-0 flex-row items-center justify-end gap-2 border-t border-border/60 px-6 py-4">
            <button
              type="button"
              onClick={requestSettingsClose}
              className="rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-accent/50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={saveFeatureTemplates}
              data-help="plans-features-save"
              disabled={savingTemplates}
              className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90 disabled:pointer-events-none disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {savingTemplates ? "Saving..." : "Save changes"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={settingsDialog === "access" && !pageFailed} onOpenChange={(open) => !open && requestSettingsClose()}>
        <DialogContent className="flex max-h-[90vh] w-full max-w-2xl flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:rounded-3xl">
          <DialogHeader className="shrink-0 px-6 pb-4 pt-6">
            <DialogTitle className="text-2xl font-black tracking-wider">
              <span className="text-muted-foreground/50">CLASS</span>{" "}
              <span className="text-foreground">ACCESS</span>
            </DialogTitle>
          </DialogHeader>
          <div
            className="flex-1 space-y-4 overflow-y-auto px-6 py-5
              [&::-webkit-scrollbar]:w-1.5
              [&::-webkit-scrollbar-track]:bg-transparent
              [&::-webkit-scrollbar-thumb]:rounded-full
              [&::-webkit-scrollbar-thumb]:bg-sage/40
              [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
            style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}
          >
            {accessGroups.length === 0 ? (
              <div className="rounded-lg border border-border py-10 text-center text-sm text-muted-foreground">
                Add a membership plan before assigning class access.
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Package family</Label>
                  <Select value={selectedAccessGroup} onValueChange={setSelectedAccessGroup}>
                    <SelectTrigger data-help="plans-access-family" className={cn(FORM_SELECT_TRIGGER_CLS, "min-w-0")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-3rem)]">
                      {accessGroups.map((group) => (
                        <SelectItem
                          key={group.key}
                          value={group.key}
                          className="overflow-hidden [&>span:last-child]:truncate"
                        >
                          {getAccessGroupLabel(group)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">
                    Controls which classes members on this package can book. For the{" "}
                    <span className="font-semibold text-foreground">Beginner</span> package, the
                    selected classes are also shown on the public homepage pricing card.
                  </p>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">
                      {currentAccessGroup ? getAccessGroupLabel(currentAccessGroup) : ""}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {currentAccess.length} of {classes.length} classes selected
                      {currentAccessGroup && currentAccessGroup.planNames.length > 1
                        ? ` · applies to ${currentAccessGroup.planNames.length} plans`
                        : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2 self-end sm:self-auto">
                    <Button variant="ghost" size="sm" className="h-8 px-2 text-xs text-muted-foreground hover:bg-transparent hover:text-accent" onClick={() => setAllClassAccess(true)}>Select all</Button>
                    <Button variant="ghost" size="sm" className="h-8 px-2 text-xs text-muted-foreground hover:bg-transparent hover:text-accent" onClick={() => setAllClassAccess(false)}>Clear</Button>
                  </div>
                </div>

                {classes.length === 0 ? (
                  <div className="rounded-lg border border-border py-10 text-center text-sm text-muted-foreground">
                    No active classes are available.
                  </div>
                ) : (
                  <div data-help="plans-access-classes" className="grid gap-2 sm:grid-cols-2">
                    {classes.map((item) => {
                      const checked = currentAccess.includes(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-help="plans-access-class"
                          onClick={() => toggleClassAccess(item.id)}
                          className={cn(
                            "flex min-h-10 items-center gap-2 rounded-lg border px-3 text-left text-sm transition-colors",
                            checked
                              ? "border-accent bg-accent/5 text-foreground"
                              : "border-border text-muted-foreground hover:border-accent/50",
                          )}
                        >
                          <span
                            className={cn(
                              "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                              checked ? "border-accent bg-accent text-background" : "border-border",
                            )}
                          >
                            {checked && <Check className="h-3 w-3" />}
                          </span>
                          <span className="truncate">{item.name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
          <DialogFooter className="shrink-0 flex-row items-center justify-end gap-2 border-t border-border/60 px-6 py-4">
            <button
              type="button"
              onClick={requestSettingsClose}
              className="rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-accent/50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={saveClassAccess}
              data-help="plans-access-save"
              disabled={savingClassAccess || accessGroups.length === 0}
              className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90 disabled:pointer-events-none disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {savingClassAccess ? "Saving..." : "Save changes"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={settingsDialog === "whatsapp"} onOpenChange={(open) => !open && requestSettingsClose()}>
        <DialogContent className="flex w-full max-w-md flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:rounded-3xl">
          <DialogHeader className="shrink-0 px-6 pb-4 pt-6">
            <DialogTitle className="text-2xl font-black tracking-wider">
              <span className="text-muted-foreground/50">WHATSAPP</span>{" "}
              <span className="text-foreground">CONTACT</span>
            </DialogTitle>
          </DialogHeader>
          <div data-help="plans-whatsapp-number" className="space-y-2 px-6 py-5">
            <Label className={FORM_LABEL_CLS}>Admin WhatsApp number</Label>
            <PhoneNumberInput
              value={whatsappNumber}
              onChange={(value) => setWhatsappNumber(value.replace(/\D/g, ""))}
            />
            <p className="text-xs text-muted-foreground">
              Used by the public pricing page. Enter an international number without a leading +.
            </p>
          </div>
          <DialogFooter className="shrink-0 flex-row items-center justify-end gap-2 border-t border-border/60 px-6 py-4">
            <button
              type="button"
              onClick={requestSettingsClose}
              className="rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-accent/50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={saveWhatsApp}
              data-help="plans-whatsapp-save"
              disabled={savingWa}
              className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90 disabled:pointer-events-none disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {savingWa ? "Saving..." : "Save"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent className="rounded-3xl sm:rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl font-black tracking-wider">
              <span className="text-muted-foreground/50">DELETE</span>{" "}
              <span className="text-foreground">PLAN</span>
            </AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes {deleteTarget?.name}. Existing membership records may still reference it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-auto rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-accent/50">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeletePlan}
              data-help="plans-delete-confirm"
              className="flex h-auto items-center gap-2 rounded-xl bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground transition-colors hover:bg-destructive/90"
            >
              <Trash2 className="h-4 w-4" />
              Delete plan
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={discardSettingsOpen} onOpenChange={setDiscardSettingsOpen}>
        <AlertDialogContent className="rounded-3xl sm:rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl font-black tracking-wider">
              <span className="text-muted-foreground/50">DISCARD</span>{" "}
              <span className="text-foreground">CHANGES?</span>
            </AlertDialogTitle>
            <AlertDialogDescription>
              Your edits in this settings panel have not been saved.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-auto rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-accent/50">
              Keep editing
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={discardSettingsChanges}
              className="h-auto rounded-xl bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground transition-colors hover:bg-destructive/90"
            >
              Discard changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
