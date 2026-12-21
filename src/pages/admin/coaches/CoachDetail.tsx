import { StatusChip } from "@/components/shared/StatusChip";
import { useState, useEffect, useMemo } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { useUrlState, pageFromUrl } from "@/hooks/useUrlState";
import { RECORD_ROW_CLS, RecordRowLink, useRecordPathResolver } from "@/components/admin/RecordLink";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { sanitizeText } from "@/lib/sanitize";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { StatBar, STAT_LABEL_CLS, STAT_VALUE_CLS } from "@/components/admin/StatBar";
import { AdminTabsBar } from "@/components/admin/AdminTabsBar";
import { supabase } from "@/integrations/supabase/client";
import { NEW_PATH_UPLOAD } from "@/lib/storageUpload";
import { BELT_HEX, ADULT_BELT_COLORS, beltCompactLabel } from "@/lib/beltUtils";
import { getCoachSessionHistory, getCoachUpcomingSessions } from "@/services/coaches/coachSessions";
import { UPCOMING_KIND_LABEL, type CoachSession, type CoachUpcomingSession } from "@/lib/sessionCoach";
import { AdminLoadFailed, AdminLoading, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { todayJakartaYmd, addDays, formatYmd, parseYmd } from "@/lib/format";
import { nextSessionDate, jakartaNowHHMM } from "@/lib/specialClasses";
import BeltAvatar from "@/components/shared/BeltAvatar";
import { ImageUploadField } from "@/components/shared/ImageUploadField";
import DataPaginationControls from "@/components/shared/DataPaginationControls";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import { FAILURE_NEXT_FORM_KEPT, FAILURE_NEXT_SAME_FILE, showFailureToast } from "@/components/shared/failureToast";
import { refuseWhileOffline } from "@/lib/offline";
import { ArrowLeft, Save, X, Edit, Upload, ExternalLink, Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";
import PhoneNumberInput from "@/components/ui/phone-number-input";
import { FORM_INPUT_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";

// Belt constants (same as CoachesManager)

const SENIOR_HEX: Record<string, string> = {
  coral: '#E85D3A',
  red:   '#b91c1c',
};

const COACH_BELT_RANKS = [...ADULT_BELT_COLORS, 'coral', 'red'] as const;

const BELT_TIP: Record<string, string> = {
  white:  '#bbbbbb',
  blue:   '#0d2d52',
  purple: '#3a1a55',
  brown:  '#1a1a1a',
  black:  '#b91c1c',
  coral:  '#1a1a1a',
  red:    '#1a1a1a',
};

function getBeltHex(rank: string): string {
  return BELT_HEX[rank as keyof typeof BELT_HEX] ?? SENIOR_HEX[rank] ?? '#6b7280';
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_BUTTONS = [
  { label: "M", dow: 1 }, { label: "T", dow: 2 }, { label: "W", dow: 3 },
  { label: "T", dow: 4 }, { label: "F", dow: 5 }, { label: "S", dow: 6 }, { label: "S", dow: 0 },
];

interface Coach {
  id: string;
  full_name: string;
  name?: string;
  slug?: string;
  title?: string;
  email?: string;
  phone?: string;
  belt_rank?: string;
  belt_degree?: number;
  bio?: string;
  full_bio?: string;
  credentials?: string;
  achievements?: string;
  teaching_philosophy?: string;
  specializations?: string[];
  certifications?: string[];
  profile_image?: string;
  photo_url?: string;
  hero_image_url?: string;
  photo_focus_x?: number;
  photo_focus_y?: number;
  hero_zoom?: number;
  cta_focus_x?: number;
  cta_focus_y?: number;
  cta_zoom?: number;
  is_active?: boolean;
  user_id?: string | null;
  order?: number;
  experience_years?: number;
  social_handle?: string;
  social_url?: string;
  lineage_chain?: { name: string; belt?: string }[] | null;
  metrics_years_teaching?: number;
  metrics_promoted_students?: number;
  metrics_competition_medals?: number;
  since_year?: number;
  gender?: string;
  created_at?: string;
}

interface ScheduleSlot {
  id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  class: {
    id: string;
    name: string;
    class_type: string | null;
    max_capacity: number | null;
    card_dot_color: string | null;
    card_border_color: string | null;
  } | null;
}

interface Student {
  id: string;
  full_name: string | null;
  email: string;
  belt_rank: string | null;
  belt_stripes: number | null;
  profile_photo_url: string | null;
  gender: string | null;
  date_of_birth: string | null;
  phone: string | null;
  created_at: string | null;
  current_membership: {
    start_date: string | null;
    end_date: string | null;
    membership_plans: { name: string } | null;
  } | null;
}

interface EditForm {
  full_name: string;
  slug: string;
  title: string;
  email: string;
  phone: string;
  belt_rank: string;
  belt_degree: number;
  bio: string;
  full_bio: string;
  credentials: string;
  achievements: string;
  teaching_philosophy: string;
  specializations: string[];
  certifications: string[];
  profile_image: string;
  hero_image_url: string;
  photo_focus_x: number;
  photo_focus_y: number;
  hero_zoom: number;
  cta_focus_x: number;
  cta_focus_y: number;
  cta_zoom: number;
  is_active: boolean;
  order: number;
  experience_years: number | undefined;
  social_handle: string;
  social_url: string;
  lineage_chain: { name: string; belt?: string }[];
  metrics_years_teaching: number | undefined;
  metrics_promoted_students: number | undefined;
  metrics_competition_medals: number | undefined;
  since_year: number | undefined;
  gender: string;
}

function nameInitials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");
}

function toSlug(value: string) {
  return value.toLowerCase().trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function formatLineageInput(lineage: { name: string; belt?: string }[] | null | undefined): string {
  if (!lineage || lineage.length === 0) return "";
  return lineage.map((node) => {
    const name = node.name?.trim();
    if (!name) return "";
    const belt = node.belt?.trim();
    return belt ? `${name} | ${belt}` : name;
  }).filter(Boolean).join("\n");
}

function parseLineageInput(value: string): { name: string; belt?: string }[] {
  const result: { name: string; belt?: string }[] = [];
  for (const line of value.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const [namePart, beltPart] = trimmed.split("|").map((s) => s.trim());
    if (!namePart) continue;
    const node: { name: string; belt?: string } = { name: namePart };
    if (beltPart) node.belt = beltPart;
    result.push(node);
  }
  return result;
}

// One labelled range row used by the framing controls.
function FramingSlider({
  label, value, min, max, onChange,
}: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-[70px] shrink-0 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground/60">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(parseInt(e.target.value, 10))}
        className="h-1.5 flex-1 cursor-pointer accent-accent"
      />
      <span className="w-9 shrink-0 text-right text-xs tabular-nums text-foreground">{value}%</span>
    </div>
  );
}

// Non-destructive image framing: focal point (position) + zoom (size), with a
// live preview that mirrors exactly how the public page crops the image.
function FramingControl({
  title, hint, image, aspect, x, y, zoom, onChange,
}: {
  title: string;
  hint: string;
  image: string;
  aspect: string;
  x: number;
  y: number;
  zoom: number;
  onChange: (patch: Partial<{ x: number; y: number; zoom: number }>) => void;
}) {
  const pos = `${x}% ${y}%`;
  return (
    <div className="rounded-xl bg-card border border-border p-4 space-y-3">
      <div>
        <p className="text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-widest">{title}</p>
        <p className="text-[11px] text-muted-foreground/60 mt-0.5">{hint}</p>
      </div>
      <div
        className="relative w-full overflow-hidden rounded-lg border border-border bg-muted/20"
        style={{ aspectRatio: aspect }}
      >
        {image ? (
          <>
            <img
              src={image}
              alt="Framing preview"
              className="absolute inset-0 h-full w-full object-cover"
              style={{ objectPosition: pos, transform: `scale(${zoom / 100})`, transformOrigin: pos }}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent bg-accent/25"
              style={{ left: `${x}%`, top: `${y}%` }}
            />
          </>
        ) : (
          <div className="w-full h-full flex items-center justify-center text-[10px] text-muted-foreground/50">
            No image
          </div>
        )}
      </div>
      <div className="space-y-2.5">
        <FramingSlider label="Horizontal" value={x} min={0} max={100} onChange={(v) => onChange({ x: v })} />
        <FramingSlider label="Vertical" value={y} min={0} max={100} onChange={(v) => onChange({ y: v })} />
        <FramingSlider label="Zoom" value={zoom} min={100} max={250} onChange={(v) => onChange({ zoom: v })} />
      </div>
    </div>
  );
}

function buildEditForm(coach: Coach): EditForm {
  return {
    full_name: coach.full_name || "",
    slug: coach.slug || "",
    title: coach.title || "",
    email: coach.email || "",
    phone: coach.phone || "",
    belt_rank: coach.belt_rank || "black",
    belt_degree: coach.belt_degree ?? 0,
    bio: coach.bio || "",
    full_bio: coach.full_bio || "",
    credentials: coach.credentials || "",
    achievements: coach.achievements || "",
    teaching_philosophy: coach.teaching_philosophy || "",
    specializations: coach.specializations || [],
    certifications: coach.certifications || [],
    profile_image: coach.profile_image || "",
    hero_image_url: coach.hero_image_url || "",
    photo_focus_x: coach.photo_focus_x ?? 50,
    photo_focus_y: coach.photo_focus_y ?? 50,
    hero_zoom: coach.hero_zoom ?? 100,
    cta_focus_x: coach.cta_focus_x ?? 50,
    cta_focus_y: coach.cta_focus_y ?? 50,
    cta_zoom: coach.cta_zoom ?? 100,
    is_active: coach.is_active ?? true,
    order: coach.order ?? 0,
    experience_years: coach.experience_years ?? undefined,
    social_handle: coach.social_handle || "",
    social_url: coach.social_url || "",
    lineage_chain: (coach.lineage_chain as { name: string; belt?: string }[]) || [],
    metrics_years_teaching: coach.metrics_years_teaching ?? undefined,
    metrics_promoted_students: coach.metrics_promoted_students ?? undefined,
    metrics_competition_medals: coach.metrics_competition_medals ?? undefined,
    since_year: coach.since_year ?? undefined,
    gender: coach.gender || "",
  };
}

// BeltStripe (same visual as CoachesManager)

function BeltStripe({ beltRank, degree = 0 }: { beltRank: string; degree?: number }) {
  const bodyColor = getBeltHex(beltRank);
  const tipColor = BELT_TIP[beltRank] ?? '#111111';
  const label = beltRank ? beltRank.charAt(0).toUpperCase() + beltRank.slice(1) : "Belt";
  const beltSurface = beltRank === "white" ? "#e5e7eb" : bodyColor;
  const degreeLabel = degree > 0 ? ` ${degree}°` : "";

  return (
    <div className="flex items-center gap-3 px-3 py-2" style={{ background: "linear-gradient(to top, hsl(var(--card)) 0%, transparent 100%)" }}>
      <div className="flex-1 flex items-center overflow-hidden rounded-[3px]" style={{ height: "18px" }}>
        <div
          className="h-full flex-1"
          style={{ backgroundColor: beltSurface, boxShadow: "inset 0 1px 0 rgba(255,255,255,0.1), inset 0 -1px 0 rgba(0,0,0,0.3)" }}
        />
        <div className="h-full w-[2px] shrink-0 bg-black/50" />
        <div
          className="h-full w-14 shrink-0 flex items-center justify-center gap-[4px]"
          style={{ backgroundColor: tipColor }}
        >
          {degree > 0 && Array.from({ length: degree }).map((_, i) => (
            <div key={i} className="shrink-0 rounded-[1px]" style={{ width: "3px", height: "65%", backgroundColor: "rgba(255,255,255,0.75)" }} />
          ))}
        </div>
      </div>
      <span
        className="text-[9px] font-black tracking-[0.18em] uppercase shrink-0 tabular-nums"
        style={{ color: beltRank === "white" ? "#9ca3af" : bodyColor }}
      >
        {label}{degreeLabel}
      </span>
    </div>
  );
}

const NO_SCHEDULE: ScheduleSlot[] = [];
const NO_PREVIOUS: CoachSession[] = [];
const NO_UPCOMING: CoachUpcomingSession[] = [];
/** How far ahead the Schedule tab lists the coach's sessions. */
const UPCOMING_DAYS = 14;
const NO_STUDENTS: Student[] = [];
const COACH_TABS = ["profile", "schedule", "activity", "students"];
const ACTIVITY_PERIODS = ["week", "month", "year", "all"];
/** The address params of Coach Detail (`useUrlState`): `tab`, Activity `period`, Schedule `day`, and a `page` per table. */
const URL_DEFAULTS = { tab: "profile", period: "all", day: "", apage: "1", spage: "1", stpage: "1" } as const;

export default function CoachDetailAdmin() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [editing, setEditing] = useState(false);
  // The tab, the Activity period and each table's page live in the address, so Back from a row's
  // link (a session, a student) returns to the same place.
  const [urlState, setUrlState] = useUrlState(URL_DEFAULTS);
  const resolveRecord = useRecordPathResolver();
  const activeTab = COACH_TABS.includes(urlState.tab) ? urlState.tab : "profile";
  const setActiveTab = (tab: string) => setUrlState({ tab });
  const [saving, setSaving] = useState(false);
  const [revealedFields, setRevealedFields] = useState<Set<string>>(new Set());
  const toggleReveal = (field: string) =>
    setRevealedFields((prev) => {
      const next = new Set(prev);
      if (next.has(field)) next.delete(field);
      else next.add(field);
      return next;
    });
  const maskEmail = (email: string) => {
    const at = email.indexOf("@");
    if (at < 0) return "•••";
    const local = email.slice(0, at);
    return `${local[0] ?? ""}${"•".repeat(Math.min(local.length - 1, 6))}@${email.slice(at + 1)}`;
  };
  const maskPhone = (phone: string) => {
    const visible = phone.slice(0, 3);
    const tail = phone.slice(-2);
    const masked = "•".repeat(Math.max(phone.length - 5, 3));
    return `${visible}${masked}${tail}`;
  };
  const [editForm, setEditForm] = useState<EditForm>(buildEditForm({ id: "", full_name: "" }));
  const [uploading, setUploading] = useState(false);

  const activityPage = pageFromUrl(urlState.apage);
  const setActivityPage = (page: number) => setUrlState({ apage: String(page) });
  const ACTIVITY_PER_PAGE = 10;
  type ActivityPeriod = "week" | "month" | "year" | "all";
  const activityFilter: ActivityPeriod = ACTIVITY_PERIODS.includes(urlState.period as ActivityPeriod) ? (urlState.period as ActivityPeriod) : "all";
  const schedulePage = pageFromUrl(urlState.spage);
  const setSchedulePage = (page: number) => setUrlState({ spage: String(page) });
  const SCHEDULE_PER_PAGE = 10;
  const scheduleDayFilter = urlState.day === "" ? null : Number.isInteger(Number(urlState.day)) && Number(urlState.day) >= 0 && Number(urlState.day) <= 6 ? Number(urlState.day) : null;
  const studentsPage = pageFromUrl(urlState.stpage);
  const setStudentsPage = (page: number) => setUrlState({ stpage: String(page) });
  const STUDENTS_PER_PAGE = 10;

  const coachQuery = useQuery({
    queryKey: ["admin", "coach-detail", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("coaches")
        .select("*")
        .eq("id", id!)
        .single();
      if (error) throw error;
      return data as unknown as Coach;
    },
    enabled: !!id,
    staleTime: 60_000,
  });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data: coach, isPending: loadingCoach } = coachQuery;

  const scheduleQuery = useQuery({
    queryKey: ["admin", "coach-schedule", id],
    queryFn: async () => {
      // A coach can also be a slot's extra_coach_ids (multi-coach session), not only its
      // primary coach_id - query both and de-dupe, same pattern as the public coach page.
      const baseQuery = () =>
        supabase
          .from("class_schedule")
          .select("id, day_of_week, start_time, end_time, class:classes!class_schedule_class_id_fkey(id, name, class_type, max_capacity, card_dot_color, card_border_color)")
          // A weekly list, so one-time sessions (special classes) stay out of it.
          .is("specific_date", null)
          .eq("is_cancelled", false)
          .order("day_of_week")
          .order("start_time");
      const [primaryRes, extraRes] = await Promise.all([
        baseQuery().eq("coach_id", id!),
        baseQuery().contains("extra_coach_ids", [id!]),
      ]);
      if (primaryRes.error) throw primaryRes.error;
      if (extraRes.error) throw extraRes.error;
      const seen = new Set<string>();
      const merged = [...(primaryRes.data || []), ...(extraRes.data || [])].filter((s: any) => {
        if (seen.has(s.id)) return false;
        seen.add(s.id);
        return true;
      });
      return merged as unknown as ScheduleSlot[];
    },
    enabled: !!id,
    staleTime: 5 * 60_000,
  });
  const { data: schedule = NO_SCHEDULE } = scheduleQuery;

  // The past sessions this coach was the session coach of - not every booking of the
  // slots they teach now. Activity, Students and the stats read it.
  const previousClassesQuery = useQuery({
    queryKey: ["admin", "coach-previous-classes", id],
    queryFn: () => getCoachSessionHistory(id!),
    enabled: !!id,
    staleTime: 5 * 60_000,
  });
  const { data: previousClasses = NO_PREVIOUS } = previousClassesQuery;

  const upcomingQuery = useQuery({
    queryKey: ["admin", "coach-upcoming-sessions", id, UPCOMING_DAYS],
    queryFn: () => getCoachUpcomingSessions(id!, UPCOMING_DAYS),
    enabled: !!id,
    staleTime: 60_000,
  });
  const { data: upcoming = NO_UPCOMING } = upcomingQuery;

  // The members booked into those sessions, the most recent first (at most 50).
  const studentIds = useMemo(
    () => [...new Set(previousClasses.flatMap((c) => c.student_ids))].slice(0, 50),
    [previousClasses],
  );

  const studentsQuery = useQuery({
    queryKey: ["admin", "coach-students", id, studentIds.join(",")],
    queryFn: async () => {
      const uniqueIds = studentIds;
      if (uniqueIds.length === 0) return [];
      // Each read throws, so a failure is a load failure, not "No attendance data yet".
      const { data: userData, error: userError } = await supabase
        .from("users")
        .select("id, full_name, email, belt_rank, belt_stripes, profile_photo_url, gender, date_of_birth, phone, created_at")
        .in("id", uniqueIds);
      if (userError) throw userError;
      const users = (userData || []) as Omit<Student, "current_membership">[];
      const { data: memberships, error: membershipError } = await supabase
        .from("user_memberships")
        .select("user_id, start_date, end_date, membership_plans(name)")
        .in("user_id", uniqueIds)
        .order("start_date", { ascending: false });
      if (membershipError) throw membershipError;
      const membershipMap: Record<string, any> = {};
      ((memberships || []) as any[]).forEach((m) => {
        if (!membershipMap[m.user_id]) membershipMap[m.user_id] = m;
      });
      return users.map((u) => ({ ...u, current_membership: membershipMap[u.id] || null })) as Student[];
    },
    enabled: studentIds.length > 0,
    staleTime: 5 * 60_000,
  });
  const { data: students = NO_STUDENTS } = studentsQuery;

  useEffect(() => {
    if (coach) setEditForm(buildEditForm(coach));
  }, [coach]);

  const handleCancel = () => {
    if (coach) setEditForm(buildEditForm(coach));
    setEditing(false);
  };

  const handleSave = async () => {
    if (!coach) return;
    if (!editForm.full_name.trim()) {
      toast({ title: "Error", description: "Full name is required", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      refuseWhileOffline("change");
      const { error } = await supabase.from("coaches").update({
        full_name: sanitizeText(editForm.full_name),
        name: sanitizeText(editForm.full_name),
        slug: editForm.slug.trim() || toSlug(editForm.full_name) || null,
        title: editForm.title ? sanitizeText(editForm.title) : null,
        email: editForm.email || null,
        phone: editForm.phone || null,
        belt_rank: editForm.belt_rank,
        belt_degree: editForm.belt_degree,
        bio: editForm.bio ? sanitizeText(editForm.bio) : null,
        full_bio: editForm.full_bio ? sanitizeText(editForm.full_bio) : null,
        credentials: editForm.credentials ? sanitizeText(editForm.credentials) : null,
        achievements: editForm.achievements ? sanitizeText(editForm.achievements) : null,
        teaching_philosophy: editForm.teaching_philosophy ? sanitizeText(editForm.teaching_philosophy) : null,
        specializations: editForm.specializations.map((s) => sanitizeText(s)).filter(Boolean),
        certifications: editForm.certifications.map((s) => sanitizeText(s)).filter(Boolean),
        profile_image: editForm.profile_image || null,
        hero_image_url: editForm.hero_image_url || null,
        photo_focus_x: editForm.photo_focus_x,
        photo_focus_y: editForm.photo_focus_y,
        hero_zoom: editForm.hero_zoom,
        cta_focus_x: editForm.cta_focus_x,
        cta_focus_y: editForm.cta_focus_y,
        cta_zoom: editForm.cta_zoom,
        is_active: editForm.is_active,
        order: editForm.order,
        experience_years: editForm.experience_years ?? null,
        social_handle: editForm.social_handle || null,
        social_url: editForm.social_url || null,
        lineage_chain: editForm.lineage_chain.length > 0
          ? editForm.lineage_chain.map((n) => ({ name: n.name.trim(), belt: n.belt?.trim() || undefined })).filter((n) => n.name)
          : null,
        metrics_years_teaching: editForm.metrics_years_teaching ?? null,
        metrics_promoted_students: editForm.metrics_promoted_students ?? null,
        metrics_competition_medals: editForm.metrics_competition_medals ?? null,
        since_year: editForm.since_year ?? null,
        gender: editForm.gender || null,
      }).eq("id", coach.id);
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: ["admin", "coach-detail", id] });
      await queryClient.invalidateQueries({ queryKey: ["admin", "coaches-manager"] });
      setEditing(false);
      toast({ title: "Coach updated" });
    } catch (err) {
      console.error(err);
      showFailureToast({ title: "Couldn't save the coach", error: err, unchanged: "Nothing was saved.", next: FAILURE_NEXT_FORM_KEPT });
    } finally {
      setSaving(false);
    }
  };

  /** Throws after its toast, so the cropper stays open on the photo (ImageUploadField's contract). */
  const uploadCoachPhoto = (target: "profile_image" | "hero_image_url") => async (file: File) => {
    setUploading(true);
    try {
      refuseWhileOffline("photo");
      const prefix = target === "hero_image_url" ? "hero" : "profile";
      const fileName = `${prefix}-${Date.now()}-${Math.random().toString(36).substring(2)}.webp`;
      const { error: uploadError } = await supabase.storage
        .from("coach-photos")
        .upload(fileName, file, { ...NEW_PATH_UPLOAD, contentType: "image/webp" });
      if (uploadError) throw uploadError;
      const { data: urlData } = supabase.storage.from("coach-photos").getPublicUrl(fileName);
      setEditForm((f) => ({ ...f, [target]: urlData.publicUrl }));
    } catch (error) {
      showFailureToast({ title: "Couldn't upload the photo", error, next: FAILURE_NEXT_SAME_FILE });
      throw error;
    } finally {
      setUploading(false);
    }
  };

  const teachingDays = useMemo(() => new Set(schedule.map((s) => s.day_of_week)), [schedule]);
  const classesPerDay = useMemo(() => {
    const map: Record<number, number> = {};
    schedule.forEach((s) => { map[s.day_of_week] = (map[s.day_of_week] || 0) + 1; });
    return map;
  }, [schedule]);

  const sinceYear = (editing ? editForm.since_year : coach?.since_year)
    ?? (coach?.created_at ? new Date(coach.created_at).getFullYear() : null);

  // Jakarta's date, not the browser clock.
  const todayYmd = todayJakartaYmd();
  const thisMonthPrefix = todayYmd.slice(0, 7);
  const classesThisMonth = previousClasses.filter((c) => c.booking_date.startsWith(thisMonthPrefix)).length;

  const filteredActivity = useMemo(() => {
    if (activityFilter === "week") {
      const today = parseYmd(todayJakartaYmd());
      const startOfWeek = addDays(today, -today.getDay());
      const weekStart = formatYmd(startOfWeek);
      const weekEnd = formatYmd(addDays(startOfWeek, 6));
      return previousClasses.filter((c) => c.booking_date >= weekStart && c.booking_date <= weekEnd);
    }
    if (activityFilter === "month") {
      return previousClasses.filter((c) => c.booking_date.startsWith(thisMonthPrefix));
    }
    if (activityFilter === "year") {
      return previousClasses.filter((c) => c.booking_date.startsWith(todayYmd.slice(0, 4)));
    }
    return previousClasses;
  }, [previousClasses, activityFilter, thisMonthPrefix, todayYmd]);

  // A session the coach checked in to with nobody booked has no rate, so it is left out.
  const bookedActivity = filteredActivity.filter((c) => c.total_count > 0);
  const avgAttendance = bookedActivity.length > 0
    ? Math.round(bookedActivity.reduce((sum, c) => sum + (c.attended_count / c.total_count) * 100, 0) / bookedActivity.length)
    : 0;

  const totalActivityPages = Math.max(1, Math.ceil(filteredActivity.length / ACTIVITY_PER_PAGE));
  const pagedActivity = filteredActivity.slice(
    (activityPage - 1) * ACTIVITY_PER_PAGE,
    activityPage * ACTIVITY_PER_PAGE,
  );

  const filteredSchedule = useMemo(
    () => scheduleDayFilter === null ? schedule : schedule.filter((s) => s.day_of_week === scheduleDayFilter),
    [schedule, scheduleDayFilter]
  );

  const totalSchedulePages = Math.max(1, Math.ceil(filteredSchedule.length / SCHEDULE_PER_PAGE));
  const pagedSchedule = filteredSchedule.slice(
    (schedulePage - 1) * SCHEDULE_PER_PAGE,
    schedulePage * SCHEDULE_PER_PAGE,
  );

  const totalStudentsPages = Math.max(1, Math.ceil(students.length / STUDENTS_PER_PAGE));
  const pagedStudents = students.slice(
    (studentsPage - 1) * STUDENTS_PER_PAGE,
    studentsPage * STUDENTS_PER_PAGE,
  );

  const photoSrc = coach?.profile_image || null;
  const displayBeltRank = editing ? editForm.belt_rank : (coach?.belt_rank || "white");
  const displayDegree = editing ? editForm.belt_degree : (coach?.belt_degree ?? 0);

  if (loadingCoach) {
    return (
      <div className="space-y-5">
        <div className="h-10 bg-muted/30 rounded-xl animate-pulse w-48" />
        <div className="rounded-2xl bg-muted/20 animate-pulse h-56" />
        <div className="rounded-xl bg-muted/20 animate-pulse h-32" />
        <AdminSlowLine />
      </div>
    );
  }

  // A failed read is not "Coach not found", and an unread schedule must not read as "teaches no class".
  if (loadFailed(coachQuery, scheduleQuery)) {
    return <AdminLoadFailed title="Couldn't load this coach" queries={[coachQuery, scheduleQuery]} />;
  }

  if (!coach) {
    return (
      <div className="text-center py-20 text-muted-foreground text-sm">
        Coach not found.{" "}
        <button type="button" onClick={() => navigate("/admin/coaches")} className="text-accent underline">
          Back to coaches
        </button>
      </div>
    );
  }

  return (
    <>
    <div className="space-y-5">
      <AdminPageHeader
        title="COACH DETAIL"
        subtitle={coach.full_name}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigate("/admin/coaches")}
              data-help="coach-detail-back"
              className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
              aria-label="Back to coaches"
            >
              <ArrowLeft className="w-4 h-4 text-foreground" />
            </button>
            {!editing ? (
              <button
                type="button"
                onClick={() => setEditing(true)}
                data-help="coach-detail-edit"
                className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2"
              >
                <Edit className="w-4 h-4" /> Edit Profile
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleCancel}
                  data-help="coach-detail-cancel"
                  className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
                  aria-label="Cancel editing"
                >
                  <X className="w-4 h-4 text-foreground" />
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  data-help="coach-detail-save"
                  disabled={saving}
                  className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
                >
                  <Save className="w-4 h-4" />
                  {saving ? "Saving…" : "Save Coach"}
                </button>
              </>
            )}
          </div>
        }
      />

      <div data-help="coach-detail-hero" className="rounded-2xl overflow-hidden border border-border/50 bg-card">
        <div className="flex flex-col md:flex-row">
          {/* Photo - secondary frame on purpose: 15:13 here, the coach photo's main frame is 3:4. */}
          <div
            className="relative md:w-56 shrink-0 bg-muted/20"
            style={{ aspectRatio: "15/13" }}
          >
            {photoSrc ? (
              <img
                src={editing ? (editForm.profile_image || photoSrc) : photoSrc}
                alt={coach.full_name}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-accent/5">
                <span className="text-4xl font-black text-accent/30">{nameInitials(coach.full_name)}</span>
              </div>
            )}
            <div
              className="absolute inset-x-0 bottom-0 h-24 pointer-events-none"
              style={{ background: "linear-gradient(to top, hsl(var(--card)), transparent)" }}
            />
            {editing && (
              <ImageUploadField spec="coachPhoto" onChange={uploadCoachPhoto("profile_image")}>
                {({ open, dragProps, dragging, busy }) => (
                  <button
                    type="button"
                    onClick={open}
                    {...dragProps}
                    data-help="coach-detail-photo-upload"
                    disabled={uploading || busy}
                    className={cn(
                      "absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/40 hover:bg-black/55 transition-colors disabled:opacity-50 group",
                      dragging && "bg-black/55"
                    )}
                    aria-label="Upload photo"
                  >
                    <div className="rounded-xl bg-card/20 border border-white/20 p-3 group-hover:bg-card/30 transition-colors backdrop-blur-sm">
                      <Upload className="w-5 h-5 text-white" />
                    </div>
                    <span className="text-[11px] font-semibold text-white/80">Upload Photo</span>
                  </button>
                )}
              </ImageUploadField>
            )}
          </div>

          <div className="flex-1 flex flex-col min-w-0">
            <BeltStripe beltRank={displayBeltRank} degree={displayDegree} />

            {/* Belt editor - only visible when editing */}
            {editing && (
              <div data-help="coach-detail-belt" className="px-4 py-2 flex items-center gap-2 border-b border-border/30 flex-wrap">
                <Select value={editForm.belt_rank} onValueChange={(v) => setEditForm((f) => ({ ...f, belt_rank: v }))}>
                  <SelectTrigger className="h-7 text-xs rounded-lg bg-card border-border focus:ring-0 focus:ring-offset-0 w-28 shrink-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {COACH_BELT_RANKS.map((belt) => (
                      <SelectItem key={belt} value={belt}>
                        <span className="flex items-center gap-2">
                          <span className="inline-block w-3 h-3 rounded-sm shrink-0 border border-black/10" style={{ backgroundColor: getBeltHex(belt) }} />
                          {belt.charAt(0).toUpperCase() + belt.slice(1)}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="flex gap-1">
                  {[0, 1, 2, 3, 4].map((d) => (
                    <button key={d} type="button" onClick={() => setEditForm((f) => ({ ...f, belt_degree: d }))}
                      className={cn("w-7 h-7 rounded-lg text-xs font-bold border transition-colors",
                        editForm.belt_degree === d ? "bg-accent text-background border-accent" : "bg-card border-border text-muted-foreground hover:border-accent/50")}>
                      {d === 0 ? "—" : `${d}°`}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="p-5 flex flex-col gap-4 flex-1">
              <div className="space-y-2">
                {editing ? (
                  <Input
                    value={editForm.full_name}
                    onChange={(e) => setEditForm((f) => ({ ...f, full_name: e.target.value }))}
                    placeholder="Coach Name"
                    className={cn(FORM_INPUT_CLS, "text-xl font-black")}
                  />
                ) : (
                  <h1 className="text-2xl font-black leading-tight truncate">{coach.full_name}</h1>
                )}
                {editing ? (
                  <Input
                    value={editForm.title}
                    onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
                    placeholder="Title / Role"
                    className={cn(FORM_INPUT_CLS, "text-sm")}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">{coach.title || ""}</p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  {editing ? (
                    <div className="flex items-center gap-1.5 rounded-xl bg-card border border-border px-3 h-9 text-xs text-muted-foreground focus-within:border-accent transition-colors">
                      <span className="shrink-0">Since</span>
                      <input
                        type="number" min={1900} max={new Date().getFullYear()}
                        value={editForm.since_year ?? ""}
                        onChange={(e) => setEditForm((f) => ({ ...f, since_year: e.target.value ? parseInt(e.target.value, 10) : undefined }))}
                        placeholder={String(new Date().getFullYear())}
                        className="w-14 bg-transparent focus:outline-none tabular-nums"
                      />
                    </div>
                  ) : sinceYear ? (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-muted/50 border border-border/40 text-muted-foreground">Since {sinceYear}</span>
                  ) : null}
                  {/* A button while editing (it toggles), a plain chip otherwise. Saving Inactive also
                      locks the coach's login (trg_sync_coach_login_access). */}
                  <StatusChip
                    tone={(editing ? editForm.is_active : coach.is_active) ? "success" : "neutral"}
                    onClick={editing ? () => setEditForm((f) => ({ ...f, is_active: !f.is_active })) : undefined}
                    data-help="coach-detail-active"
                    title={coach.user_id
                      ? "An inactive coach is hidden from the website and can't sign in"
                      : "An inactive coach is hidden from the website"}
                    className="px-2"
                  >
                    {(editing ? editForm.is_active : coach.is_active) ? "Active" : "Inactive"}
                  </StatusChip>
                  {editing && <span className="text-[10px] text-amber-400 font-semibold">● Unsaved changes</span>}
                </div>
              </div>

              {editing ? (
                // Same geometry as StatBar (2 columns on a phone, one row from lg) -
                // the editable variant has to match the read-only one it replaces.
                <div data-help="coach-detail-stats" className="rounded-xl overflow-hidden bg-card">
                  <div className="grid grid-cols-2 lg:flex lg:items-stretch -mb-px -mr-px">
                    {(["metrics_years_teaching", "metrics_competition_medals"] as const).map((field, i) => {
                      const labels = ["Yrs Teaching", "Medals"];
                      return (
                        <div key={field} className="flex-1 flex flex-col justify-center px-3.5 sm:px-5 py-3 min-w-0 border-b border-r border-white/[0.07]">
                          <p className={STAT_LABEL_CLS}>{labels[i]}</p>
                          <input
                            type="number" min={0}
                            value={editForm[field] ?? ""}
                            onChange={(e) => setEditForm((f) => ({ ...f, [field]: e.target.value ? parseInt(e.target.value, 10) : undefined }))}
                            placeholder="—"
                            className={cn(STAT_VALUE_CLS, "bg-transparent focus:outline-none w-full text-foreground placeholder:text-muted-foreground/30")}
                          />
                        </div>
                      );
                    })}
                    <div className="flex-1 flex flex-col justify-center px-3.5 sm:px-5 py-3 min-w-0 border-b border-r border-white/[0.07]">
                      <p className={STAT_LABEL_CLS}>Students</p>
                      <p className={cn(STAT_VALUE_CLS, !students.length && "text-muted-foreground/40")}>{students.length || "—"}</p>
                    </div>
                    <div className="flex-1 flex flex-col justify-center px-3.5 sm:px-5 py-3 min-w-0 border-b border-r border-white/[0.07]">
                      <p className={STAT_LABEL_CLS}>Classes / Wk</p>
                      <p className={cn(STAT_VALUE_CLS, !schedule.length && "text-muted-foreground/40")}>{schedule.length || "—"}</p>
                    </div>
                  </div>
                </div>
              ) : (
                <div data-help="coach-detail-stats">
                <StatBar
                  stats={[
                    { label: "Yrs Teaching", value: coach.metrics_years_teaching ?? coach.experience_years ?? "—" },
                    { label: "Students", value: students.length || "—" },
                    { label: "Medals", value: coach.metrics_competition_medals ?? "—" },
                    { label: "Classes / Wk", value: schedule.length || "—" },
                  ]}
                  className="rounded-xl overflow-hidden bg-transparent"
                />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <div data-help="coach-detail-tabs">
        <AdminTabsBar
          breakpoint="sm"
          value={activeTab}
          onValueChange={setActiveTab}
          items={[
            { value: "profile", label: "Profile" },
            { value: "schedule", label: "Schedule" },
            { value: "activity", label: "Activity" },
            { value: "students", label: "Students" },
          ]}
        />
        </div>

        <TabsContent value="profile" className="mt-5">
          <div className="space-y-5">
            {/* Detail Page Hero Image - separate full-bleed cover for /coaches/:id */}
            {(editing || coach.hero_image_url) && (
              <div data-help="coach-detail-hero-image" className="rounded-xl bg-card border border-border p-4">
                <p className="text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-widest mb-1">Detail Page Hero Image</p>
                <p className="text-[11px] text-muted-foreground/60 mb-3">
                  Separate full-bleed cover shown on the public coach detail page. Falls back to the profile photo if empty.
                </p>
                <div className="flex items-start gap-4">
                  <div
                    className="relative w-40 shrink-0 overflow-hidden rounded-lg border border-border bg-muted/20"
                    style={{ aspectRatio: "16/10" }}
                  >
                    {(editing ? editForm.hero_image_url : coach.hero_image_url) ? (
                      <img
                        src={editing ? editForm.hero_image_url : coach.hero_image_url}
                        alt="Coach detail hero"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center px-2 text-center text-[10px] text-muted-foreground/50">
                        No hero image
                      </div>
                    )}
                  </div>
                  {editing && (
                    <div className="flex flex-col gap-2">
                      <ImageUploadField spec="coachHero" onChange={uploadCoachPhoto("hero_image_url")}>
                        {({ open, dragProps, dragging, busy }) => (
                          <button
                            type="button"
                            onClick={open}
                            {...dragProps}
                            disabled={uploading || busy}
                            className={cn(
                              "rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none",
                              dragging && "border-accent/50"
                            )}
                          >
                            <Upload className="w-4 h-4" /> {editForm.hero_image_url ? "Replace" : "Upload"} Hero
                          </button>
                        )}
                      </ImageUploadField>
                      {editForm.hero_image_url && (
                        <button
                          type="button"
                          onClick={() => setEditForm((f) => ({ ...f, hero_image_url: "" }))}
                          className="rounded-xl bg-card border border-destructive/50 px-4 py-2 text-sm font-semibold text-destructive hover:bg-destructive hover:text-destructive-foreground hover:border-destructive transition-colors flex items-center gap-2"
                        >
                          <X className="w-4 h-4" /> Remove
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Detail Page Image Framing - non-destructive focal point + zoom for the
                public coach page hero and closing CTA band. */}
            {editing && (() => {
              const framingImage =
                editForm.hero_image_url || editForm.profile_image || coach.photo_url || "";
              return (
                <div data-help="coach-detail-framing" className="rounded-xl bg-card border border-border p-4">
                  <p className="text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-widest mb-1">
                    Detail Page Image Framing
                  </p>
                  <p className="text-[11px] text-muted-foreground/60 mb-3">
                    Reposition and zoom the cover image on the public coach page — no re-upload needed.
                    Uses the hero image, falling back to the profile photo.
                  </p>
                  <div className="grid gap-4 md:grid-cols-2">
                    <FramingControl
                      title="Hero Cover"
                      hint="Full-bleed image at the top of the page."
                      image={framingImage}
                      aspect="16 / 9"
                      x={editForm.photo_focus_x}
                      y={editForm.photo_focus_y}
                      zoom={editForm.hero_zoom}
                      onChange={(patch) =>
                        setEditForm((f) => ({
                          ...f,
                          ...(patch.x !== undefined ? { photo_focus_x: patch.x } : {}),
                          ...(patch.y !== undefined ? { photo_focus_y: patch.y } : {}),
                          ...(patch.zoom !== undefined ? { hero_zoom: patch.zoom } : {}),
                        }))
                      }
                    />
                    <FramingControl
                      title="Closing CTA Band"
                      hint="Wide image band at the bottom of the page."
                      image={framingImage}
                      aspect="12 / 5"
                      x={editForm.cta_focus_x}
                      y={editForm.cta_focus_y}
                      zoom={editForm.cta_zoom}
                      onChange={(patch) =>
                        setEditForm((f) => ({
                          ...f,
                          ...(patch.x !== undefined ? { cta_focus_x: patch.x } : {}),
                          ...(patch.y !== undefined ? { cta_focus_y: patch.y } : {}),
                          ...(patch.zoom !== undefined ? { cta_zoom: patch.zoom } : {}),
                        }))
                      }
                    />
                  </div>
                </div>
              );
            })()}

            <div data-help="coach-detail-settings" className="rounded-xl bg-card border border-border p-4">
              <p className="text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-widest mb-3">Settings</p>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="space-y-1.5">
                  <p className="text-[10px] text-muted-foreground/50 uppercase tracking-wide">Slug</p>
                  {editing ? (
                    <Input value={editForm.slug} onChange={(e) => setEditForm((f) => ({ ...f, slug: e.target.value }))}
                      placeholder="coach-slug"
                      className={FORM_INPUT_CLS} />
                  ) : (
                    <p className="text-sm text-muted-foreground">{coach.slug || "—"}</p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <p className="text-[10px] text-muted-foreground/50 uppercase tracking-wide">Experience Years</p>
                  {editing ? (
                    <Input type="number" min={0} value={editForm.experience_years ?? ""}
                      onChange={(e) => setEditForm((f) => ({ ...f, experience_years: e.target.value ? parseInt(e.target.value) : undefined }))}
                      placeholder="e.g. 10"
                      className={FORM_INPUT_CLS} />
                  ) : (
                    <p className="text-sm text-muted-foreground">{coach.experience_years ?? "—"}</p>
                  )}
                </div>
                <div data-help="coach-detail-order" className="space-y-1.5">
                  <p className="text-[10px] text-muted-foreground/50 uppercase tracking-wide">Display Order</p>
                  {editing ? (
                    <Input type="number" min={0} value={editForm.order ?? ""}
                      onChange={(e) => setEditForm((f) => ({ ...f, order: e.target.value ? parseInt(e.target.value) : 0 }))}
                      placeholder="0"
                      className={FORM_INPUT_CLS} />
                  ) : (
                    <p className="text-sm text-muted-foreground">{coach.order ?? 0}</p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <p className="text-[10px] text-muted-foreground/50 uppercase tracking-wide">Gender</p>
                  {editing ? (
                    <Select value={editForm.gender} onValueChange={(v) => setEditForm((f) => ({ ...f, gender: v }))}>
                      <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}>
                        <SelectValue placeholder="Select…" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="male">Male</SelectItem>
                        <SelectItem value="female">Female</SelectItem>
                        <SelectItem value="other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {coach.gender ? coach.gender.charAt(0).toUpperCase() + coach.gender.slice(1) : "—"}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {(editing || coach.email || coach.phone || coach.social_handle) && (
              <div data-help="coach-detail-contact" data-help-private className="rounded-xl bg-card border border-border p-5 space-y-4">
                <p className="text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-widest">Contact</p>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {(editing || coach.email) && (
                    <div className="space-y-1.5">
                      <p className="text-[10px] text-muted-foreground/50 uppercase tracking-wide">Email</p>
                      {editing ? (
                        <Input type="email" value={editForm.email}
                          onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                          placeholder="email@example.com"
                          className={FORM_INPUT_CLS} />
                      ) : coach.email ? (
                        <div className="flex items-center gap-1.5">
                          <p className={cn("text-sm", !revealedFields.has("email") && "tracking-wider")}>
                            {revealedFields.has("email") ? coach.email : maskEmail(coach.email)}
                          </p>
                          <button type="button" onClick={() => toggleReveal("email")}
                            className="text-muted-foreground/40 hover:text-accent transition-colors shrink-0"
                            aria-label={revealedFields.has("email") ? "Hide email" : "Show email"}>
                            {revealedFields.has("email") ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  )}
                  {(editing || coach.phone) && (
                    <div className="space-y-1.5">
                      <p className="text-[10px] text-muted-foreground/50 uppercase tracking-wide">Phone</p>
                      {editing ? (
                        <PhoneNumberInput value={editForm.phone}
                          onChange={(value) => setEditForm((f) => ({ ...f, phone: value }))} />
                      ) : coach.phone ? (
                        <div className="flex items-center gap-1.5">
                          <p className={cn("text-sm", !revealedFields.has("phone") && "tracking-wider")}>
                            {revealedFields.has("phone") ? coach.phone : maskPhone(coach.phone)}
                          </p>
                          <button type="button" onClick={() => toggleReveal("phone")}
                            className="text-muted-foreground/40 hover:text-accent transition-colors shrink-0"
                            aria-label={revealedFields.has("phone") ? "Hide phone" : "Show phone"}>
                            {revealedFields.has("phone") ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  )}
                  {(editing || coach.social_handle) && (
                    <div className="space-y-1.5">
                      <p className="text-[10px] text-muted-foreground/50 uppercase tracking-wide">Social</p>
                      {editing ? (
                        <div className="space-y-1.5">
                          <Input value={editForm.social_handle}
                            onChange={(e) => setEditForm((f) => ({ ...f, social_handle: e.target.value }))}
                            placeholder="@handle"
                            className={FORM_INPUT_CLS} />
                          <Input type="url" value={editForm.social_url}
                            onChange={(e) => setEditForm((f) => ({ ...f, social_url: e.target.value }))}
                            placeholder="https://instagram.com/…"
                            className={FORM_INPUT_CLS} />
                        </div>
                      ) : coach.social_url ? (
                        <a href={coach.social_url} target="_blank" rel="noopener noreferrer"
                          className="text-sm text-accent hover:underline flex items-center gap-1">
                          {coach.social_handle}<ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <p className="text-sm">{coach.social_handle}</p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {(editing || coach.bio || coach.full_bio || coach.teaching_philosophy) && (
              <div data-help="coach-detail-bio" className="rounded-xl bg-card border border-border p-5 space-y-4">
                <p className="text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-widest">Biography</p>
                {(editing || coach.bio) && (
                  <div className="space-y-1.5">
                    <p className="text-[10px] text-muted-foreground/50 uppercase tracking-wide">Short Bio</p>
                    {editing ? (
                      <textarea value={editForm.bio} rows={3}
                        onChange={(e) => setEditForm((f) => ({ ...f, bio: e.target.value }))}
                        placeholder="Short bio…"
                        className="rounded-xl bg-card border border-border w-full px-3 py-2 text-sm italic text-muted-foreground leading-relaxed focus:outline-none focus:border-accent focus:bg-accent/5 transition-colors resize-none" />
                    ) : (
                      <blockquote className="pl-3 border-l-2 border-accent/40 text-sm italic text-muted-foreground leading-relaxed">{coach.bio}</blockquote>
                    )}
                  </div>
                )}
                {(editing || coach.full_bio) && (
                  <div className="space-y-1.5">
                    <p className="text-[10px] text-muted-foreground/50 uppercase tracking-wide">Full Bio</p>
                    {editing ? (
                      <textarea value={editForm.full_bio} rows={5}
                        onChange={(e) => setEditForm((f) => ({ ...f, full_bio: e.target.value }))}
                        placeholder="Full bio…"
                        className="rounded-xl bg-card border border-border w-full px-3 py-2 text-sm text-muted-foreground leading-relaxed focus:outline-none focus:border-accent focus:bg-accent/5 transition-colors resize-none" />
                    ) : (
                      <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">{coach.full_bio}</p>
                    )}
                  </div>
                )}
                {(editing || coach.teaching_philosophy) && (
                  <div className="space-y-1.5">
                    <p className="text-[10px] text-muted-foreground/50 uppercase tracking-wide">Teaching Philosophy</p>
                    {editing ? (
                      <textarea value={editForm.teaching_philosophy} rows={3}
                        onChange={(e) => setEditForm((f) => ({ ...f, teaching_philosophy: e.target.value }))}
                        placeholder="Teaching philosophy…"
                        className="rounded-xl bg-card border border-border w-full px-3 py-2 text-sm text-muted-foreground leading-relaxed focus:outline-none focus:border-accent focus:bg-accent/5 transition-colors resize-none" />
                    ) : (
                      <p className="text-sm text-muted-foreground leading-relaxed">{coach.teaching_philosophy}</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {(editing || (coach.specializations?.length ?? 0) > 0 || (coach.certifications?.length ?? 0) > 0) && (
              <div className="rounded-xl bg-card border border-border p-5 space-y-4">
                <p className="text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-widest">Specializations & Certifications</p>
                {(editing || (coach.specializations?.length ?? 0) > 0) && (
                  <div className="space-y-1.5">
                    <p className="text-[10px] text-muted-foreground/50 uppercase tracking-wide">Specializations</p>
                    {editing ? (
                      <Input value={editForm.specializations.join(", ")}
                        onChange={(e) => setEditForm((f) => ({ ...f, specializations: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) }))}
                        placeholder="BJJ, No-Gi, Competition"
                        className={FORM_INPUT_CLS} />
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {coach.specializations?.map((s, i) => (
                          <span key={i} className="text-[11px] px-2.5 py-1 rounded-full bg-accent/10 border border-accent/20 text-accent font-medium">{s}</span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {(editing || (coach.certifications?.length ?? 0) > 0) && (
                  <div className="space-y-1.5">
                    <p className="text-[10px] text-muted-foreground/50 uppercase tracking-wide">Certifications</p>
                    {editing ? (
                      <Input value={editForm.certifications.join(", ")}
                        onChange={(e) => setEditForm((f) => ({ ...f, certifications: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) }))}
                        placeholder="IBJJF Black Belt, First Aid"
                        className={FORM_INPUT_CLS} />
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {coach.certifications?.map((c, i) => (
                          <span key={i} className="text-[11px] px-2.5 py-1 rounded-full bg-muted/50 border border-border/40 text-muted-foreground">{c}</span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Credentials & Record (shown on the public coach detail page) */}
            {(editing || coach.credentials || coach.achievements) && (
              <div className="rounded-xl bg-card border border-border p-5 space-y-4">
                <p className="text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-widest">Credentials & Record</p>
                {(editing || coach.credentials) && (
                  <div className="space-y-1.5">
                    <p className="text-[10px] text-muted-foreground/50 uppercase tracking-wide">Credentials</p>
                    {editing ? (
                      <textarea value={editForm.credentials} rows={3}
                        onChange={(e) => setEditForm((f) => ({ ...f, credentials: e.target.value }))}
                        placeholder="Credentials…"
                        className="rounded-xl bg-card border border-border w-full px-3 py-2 text-sm text-muted-foreground focus:outline-none focus:border-accent focus:bg-accent/5 transition-colors resize-none" />
                    ) : (
                      <p className="text-sm text-muted-foreground whitespace-pre-wrap">{coach.credentials}</p>
                    )}
                  </div>
                )}
                {(editing || coach.achievements) && (
                  <div className="space-y-1.5">
                    <p className="text-[10px] text-muted-foreground/50 uppercase tracking-wide">Record</p>
                    {editing ? (
                      <textarea value={editForm.achievements} rows={3}
                        onChange={(e) => setEditForm((f) => ({ ...f, achievements: e.target.value }))}
                        placeholder="Competition record, titles, medals…"
                        className="rounded-xl bg-card border border-border w-full px-3 py-2 text-sm text-muted-foreground focus:outline-none focus:border-accent focus:bg-accent/5 transition-colors resize-none" />
                    ) : (
                      <p className="text-sm text-muted-foreground whitespace-pre-wrap">{coach.achievements}</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {(editing || (coach.lineage_chain && (coach.lineage_chain as any[]).length > 0)) && (
              <div className="rounded-xl bg-card border border-border p-5 space-y-3">
                <p className="text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-widest">Lineage Chain</p>
                {editing ? (
                  <textarea value={formatLineageInput(editForm.lineage_chain)} rows={4}
                    placeholder={"One entry per line: Name | Belt\nExample:\nHelio Gracie | Black Belt"}
                    onChange={(e) => setEditForm((f) => ({ ...f, lineage_chain: parseLineageInput(e.target.value) }))}
                    className="rounded-xl bg-card border border-border w-full px-3 py-2 text-sm text-muted-foreground font-mono focus:outline-none focus:border-accent focus:bg-accent/5 transition-colors resize-none" />
                ) : (
                  <div className="space-y-1.5">
                    {(coach.lineage_chain as { name: string; belt?: string }[]).map((node, i, arr) => (
                      <div key={i} className="flex items-center gap-3">
                        <div className="flex flex-col items-center shrink-0">
                          <div className="w-2 h-2 rounded-full bg-accent/50" />
                          {i < arr.length - 1 && <div className="w-[1px] h-5 bg-accent/20 mt-0.5" />}
                        </div>
                        <div className="flex items-center gap-2 pb-1.5">
                          <span className="text-sm font-medium">{node.name}</span>
                          {node.belt && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted/50 border border-border/40 text-muted-foreground">{node.belt}</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {!editing && !coach.bio && !coach.full_bio && !coach.credentials && !coach.achievements &&
              !coach.email && !coach.phone && !coach.social_handle &&
              (coach.specializations?.length ?? 0) === 0 && (!coach.lineage_chain || (coach.lineage_chain as any[])?.length === 0) && (
              <div data-help="coach-detail-profile-empty" className="text-center py-12 text-muted-foreground text-sm">
                No profile information added yet.{" "}
                <button type="button" onClick={() => setEditing(true)} className="text-accent underline">Edit profile</button>{" "}
                to add details.
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent value="schedule" className="mt-5 space-y-4">
          <div data-help="coach-detail-days" className="flex gap-1.5">
            {DAY_BUTTONS.map((d) => {
              const teaches = teachingDays.has(d.dow);
              const isActive = scheduleDayFilter === d.dow;
              const dayFull = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.dow];
              return (
                <button
                  key={d.dow}
                  type="button"
                  disabled={!teaches}
                  onClick={() => setUrlState({ day: scheduleDayFilter === d.dow ? "" : String(d.dow), spage: "1" })}
                  className={cn(
                    "flex-1 flex flex-col items-center justify-center rounded-xl py-3 gap-0.5 border transition-colors",
                    isActive
                      ? "bg-accent border-accent text-background"
                      : teaches
                      ? "bg-card border-border text-foreground hover:border-accent/50 hover:bg-accent/10 cursor-pointer"
                      : "bg-muted/10 border-transparent text-muted-foreground/20 cursor-default"
                  )}
                >
                  <span className="text-[10px] font-black tracking-wide">{dayFull}</span>
                  <div className="flex items-center gap-0.5 h-2">
                    {teaches && Array.from({ length: Math.min(classesPerDay[d.dow] || 0, 5) }).map((_, i) => (
                      <span key={i} className={cn("w-1 h-1 rounded-full shrink-0", isActive ? "bg-background/70" : "bg-accent/60")} />
                    ))}
                    {(classesPerDay[d.dow] || 0) > 5 && (
                      <span className={cn("text-[8px] font-black leading-none", isActive ? "text-background/70" : "text-accent/60")}>+</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {schedule.length === 0 ? (
            <div data-help="coach-detail-schedule-empty" className="text-center py-12 text-muted-foreground text-sm">No classes assigned to this coach</div>
          ) : (
            <>
              <div data-help="coach-detail-schedule-table" className="bg-muted/30 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px]">
                    <thead className="bg-muted/50 sticky top-0 z-10">
                      <tr className="border-b border-accent/20">
                        <th className="text-left p-3 font-black text-xs">Day</th>
                        <th className="text-left p-3 font-black text-xs">Time</th>
                        <th className="text-left p-3 font-black text-xs">Class</th>
                        <th className="text-left p-3 font-black text-xs">Type</th>
                        <th className="text-left p-3 font-black text-xs">Capacity</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSchedule.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="p-6 text-center text-sm text-muted-foreground">
                            No classes on {["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][scheduleDayFilter!]}
                          </td>
                        </tr>
                      ) : (
                        pagedSchedule.map((slot) => {
                          // The slot's next real occurrence on Bookings, the way the Classes report table opens it.
                          const session = {
                            type: "session",
                            date: nextSessionDate(slot.day_of_week, slot.start_time || "00:00", todayJakartaYmd(), jakartaNowHHMM()),
                            scheduleId: slot.id,
                          } as const;
                          return (
                          <tr key={slot.id} className={cn("border-b border-accent/10 hover:bg-muted/20", resolveRecord(session) && RECORD_ROW_CLS)}>
                            <td className="p-3 text-sm font-medium"><RecordRowLink to={session}>{DAY_NAMES[slot.day_of_week] ?? "—"}</RecordRowLink></td>
                            <td className="p-3 text-sm text-muted-foreground tabular-nums">
                              {slot.start_time?.slice(0, 5)} – {slot.end_time?.slice(0, 5)}
                            </td>
                            <td className="p-3 text-sm font-semibold">{slot.class?.name ?? "—"}</td>
                            <td className="p-3">
                              {slot.class?.class_type && (
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted/50 border border-border/40 text-muted-foreground">
                                  {slot.class.class_type}
                                </span>
                              )}
                            </td>
                            <td className="p-3 text-sm text-muted-foreground">{slot.class?.max_capacity ?? "—"}</td>
                          </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
              <DataPaginationControls
                totalItems={filteredSchedule.length}
                currentPage={schedulePage}
                totalPages={totalSchedulePages}
                rowsPerPage={SCHEDULE_PER_PAGE}
                onRowsPerPageChange={() => setSchedulePage(1)}
                onPageChange={setSchedulePage}
                itemLabel="classes"
              />
            </>
          )}

          {/*  Coming sessions: the next days as they will run, changes included  */}
          <div data-help="coach-detail-upcoming" className="space-y-3">
            <p className="text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-widest">
              Next {UPCOMING_DAYS} days
            </p>
            {loadFailed(upcomingQuery) ? (
              <AdminLoadFailed title="Couldn't load this coach's coming classes" queries={[upcomingQuery]} />
            ) : upcomingQuery.isPending ? (
              <AdminLoading preset="lines" />
            ) : upcoming.length === 0 ? (
              <p className="text-sm text-muted-foreground/50 py-4 text-center">No classes for this coach in the next {UPCOMING_DAYS} days</p>
            ) : (
              <div className="bg-muted/30 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px]">
                    <thead className="bg-muted/50 sticky top-0 z-10">
                      <tr className="border-b border-accent/20">
                        <th className="text-left p-3 font-black text-xs">Date</th>
                        <th className="text-left p-3 font-black text-xs">Time</th>
                        <th className="text-left p-3 font-black text-xs">Class</th>
                        <th className="text-left p-3 font-black text-xs">Session</th>
                      </tr>
                    </thead>
                    <tbody>
                      {upcoming.map(({ date, slot, scheduleId, kind }) => {
                        // A one-time class added for that date has no slot row: it is addressed by its class.
                        const session = { type: "session", date, scheduleId, classId: slot.class_id } as const;
                        return (
                        <tr
                          key={`${date}-${slot.id}`}
                          className={cn("border-b border-accent/10 hover:bg-muted/20", resolveRecord(session) && RECORD_ROW_CLS)}
                        >
                          <td className="p-3 text-sm text-muted-foreground tabular-nums">
                            <RecordRowLink to={session}>
                            {parseYmd(date).toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short" })}
                            {date === todayYmd && <span className="ml-1.5 text-[10px] text-accent font-semibold">Today</span>}
                            </RecordRowLink>
                          </td>
                          <td className="p-3 text-sm text-muted-foreground tabular-nums">
                            {slot.start_time?.slice(0, 5)} – {slot.end_time?.slice(0, 5)}
                          </td>
                          <td className={cn("p-3 text-sm font-semibold", kind === "cancelled" && "line-through text-muted-foreground")}>
                            {slot.class_name}
                          </td>
                          <td className="p-3">
                            {kind === "cancelled" ? (
                              <StatusChip tone="error" className="px-2 text-[10px]">Cancelled</StatusChip>
                            ) : kind === "weekly" ? (
                              <span className="text-[10px] text-muted-foreground/50">{UPCOMING_KIND_LABEL.weekly}</span>
                            ) : (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-accent/10 border border-accent/30 text-accent font-semibold">
                                {UPCOMING_KIND_LABEL[kind]}
                              </span>
                            )}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent value="activity" className="mt-5 space-y-4">
          <div className="flex justify-end">
            <Select value={activityFilter} onValueChange={(v) => setUrlState({ period: v, apage: "1" })}>
              <SelectTrigger data-help="coach-detail-activity-filter" className={cn(FORM_SELECT_TRIGGER_CLS, "w-36 text-xs")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Time</SelectItem>
                <SelectItem value="week">This Week</SelectItem>
                <SelectItem value="month">This Month</SelectItem>
                <SelectItem value="year">This Year</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div data-help="coach-detail-activity-stats">
          <StatBar
            stats={[
              { label: "This Month", value: classesThisMonth || "—" },
              { label: "Avg Attendance", value: bookedActivity.length > 0 ? `${avgAttendance}%` : "—" },
              { label: activityFilter === "all" ? "All-time" : "In Period", value: filteredActivity.length || "—" },
            ]}
            className="rounded-xl overflow-hidden"
          />
          </div>

          {loadFailed(previousClassesQuery) ? (
            <AdminLoadFailed title="Couldn't load this coach's activity" queries={[previousClassesQuery]} />
          ) : filteredActivity.length === 0 ? (
            <div data-help="coach-detail-activity-empty" className="text-center py-12 text-muted-foreground text-sm">
              {previousClasses.length === 0 ? "No activity recorded yet" : "No activity in this period"}
            </div>
          ) : (
            <>
              <div data-help="coach-detail-activity-table" className="bg-muted/30 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px]">
                    <thead className="bg-muted/50 sticky top-0 z-10">
                      <tr className="border-b border-accent/20">
                        <th className="text-left p-3 font-black text-xs">Date</th>
                        <th className="text-left p-3 font-black text-xs">Class</th>
                        <th className="text-left p-3 font-black text-xs">Time</th>
                        <th className="text-left p-3 font-black text-xs">Attendance</th>
                        <th className="text-left p-3 font-black text-xs">Rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedActivity.map((c, i) => {
                        const rate = c.total_count > 0
                          ? Math.round((c.attended_count / c.total_count) * 100)
                          : 0;
                        // The whole row opens that session on Bookings.
                        const session = { type: "session", date: c.booking_date, scheduleId: c.schedule_id } as const;
                        return (
                          <tr key={i} className={cn("border-b border-accent/10 hover:bg-muted/20", resolveRecord(session) && RECORD_ROW_CLS)}>
                            <td className="p-3 text-sm text-muted-foreground tabular-nums">
                              <RecordRowLink to={session}>
                                {parseYmd(c.booking_date).toLocaleDateString("en-GB", {
                                  day: "2-digit", month: "short", year: "numeric",
                                })}
                              </RecordRowLink>
                            </td>
                            <td className="p-3 text-sm font-medium">{c.class_name}</td>
                            <td className="p-3 text-sm text-muted-foreground tabular-nums">{c.class_time}</td>
                            <td className="p-3 text-sm text-muted-foreground">
                              {c.attended_count}/{c.total_count}
                            </td>
                            <td className="p-3">
                              {c.total_count === 0 ? (
                                <span className="text-xs text-muted-foreground/50">—</span>
                              ) : (
                                <span className={cn(
                                  "text-xs font-semibold",
                                  rate >= 75 ? "text-green-400" : rate >= 50 ? "text-amber-400" : "text-muted-foreground"
                                )}>
                                  {rate}%
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
              {totalActivityPages > 1 && (
                <DataPaginationControls
                  totalItems={filteredActivity.length}
                  currentPage={activityPage}
                  totalPages={totalActivityPages}
                  rowsPerPage={ACTIVITY_PER_PAGE}
                  onRowsPerPageChange={() => setActivityPage(1)}
                  onPageChange={setActivityPage}
                  itemLabel="classes"
                />
              )}
            </>
          )}
        </TabsContent>

        <TabsContent value="students" className="mt-5 space-y-4">
          {loadFailed(previousClassesQuery, studentsQuery) ? (
            <AdminLoadFailed title="Couldn't load this coach's students" queries={[previousClassesQuery, studentsQuery]} />
          ) : students.length === 0 ? (
            <div data-help="coach-detail-students-empty" className="text-center py-12 text-muted-foreground text-sm">No attendance data yet</div>
          ) : (
            <>
              <div data-help="coach-detail-students" data-help-private className="bg-muted/30 rounded-xl overflow-x-auto">
                  <table className="w-full min-w-[980px] table-fixed">
                    <thead className="bg-muted/50">
                      <tr className="border-b border-accent/10">
                        <th className="w-[18%] p-2.5 text-left text-xs font-black">Name</th>
                        <th className="w-[9%] p-2.5 text-left text-xs font-black">Joined</th>
                        <th className="w-[9%] p-2.5 text-left text-xs font-black">DOB</th>
                        <th className="w-[7%] p-2.5 text-left text-xs font-black">Gender</th>
                        <th className="w-[10%] p-2.5 text-left text-xs font-black">Phone</th>
                        <th className="w-[13%] p-2.5 text-left text-xs font-black">Email</th>
                        <th className="w-[7%] p-2.5 text-left text-xs font-black">Belt</th>
                        <th className="w-[10%] p-2.5 text-left text-xs font-black">Package</th>
                        <th className="w-[9%] p-2.5 text-left text-xs font-black">Start</th>
                        <th className="w-[9%] p-2.5 text-left text-xs font-black">End</th>
                        <th className="w-[8%] p-2.5 text-left text-xs font-black">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedStudents.map((s) => {
                        const mem = s.current_membership;
                        const isExpired = mem?.end_date ? mem.end_date < todayJakartaYmd() : false;
                        const fmtDate = (d: string | null) => d ? new Date(d).toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" }) : "—";
                        const memberPath = resolveRecord({ type: "member", id: s.id });
                        return (
                          <tr key={s.id} className={cn("border-b border-accent/10 hover:bg-muted/20", memberPath && RECORD_ROW_CLS)}>
                            <td className="p-2.5 align-middle">
                              <div className="flex items-center gap-2">
                                <BeltAvatar name={s.full_name ?? ""} imageUrl={s.profile_photo_url ?? undefined} beltRank={s.belt_rank ?? "white"} stripes={s.belt_stripes ?? 0} size="sm" />
                                <p className="font-semibold text-xs truncate"><RecordRowLink to={{ type: "member", id: s.id }}>{s.full_name ?? "—"}</RecordRowLink></p>
                              </div>
                            </td>
                            <td className="p-2.5 align-middle text-xs truncate">{fmtDate(s.created_at)}</td>
                            <td className="p-2.5 align-middle text-xs truncate">{fmtDate(s.date_of_birth)}</td>
                            <td className="p-2.5 align-middle text-xs truncate capitalize">{s.gender || "—"}</td>
                            <td className="p-2.5 align-middle text-xs truncate">{s.phone || "—"}</td>
                            <td className="p-2.5 align-middle text-xs truncate">{s.email}</td>
                            <td className="p-2.5 align-middle text-xs truncate">{beltCompactLabel(s.belt_rank, s.belt_stripes)}</td>
                            <td className="p-2.5 align-middle text-xs truncate">{(mem?.membership_plans as any)?.name || "No package"}</td>
                            <td className={cn("p-2.5 align-middle text-xs truncate", isExpired && "text-red-500 font-semibold")}>{fmtDate(mem?.start_date ?? null)}</td>
                            <td className={cn("p-2.5 align-middle text-xs truncate", isExpired && "text-red-500 font-semibold")}>{fmtDate(mem?.end_date ?? null)}</td>
                            <td className="p-2.5 align-middle">
                              {memberPath && (
                                <Button asChild size="sm" variant="ghost"
                                  className="relative z-[1] h-8 min-w-0 px-2 text-xs font-medium whitespace-nowrap rounded-md border border-transparent bg-transparent text-muted-foreground hover:text-accent hover:bg-accent/10 transition-all duration-150">
                                  <Link to={memberPath} aria-label={`Open ${s.full_name ?? "member"}`}>
                                    <Eye className="w-3.5 h-3.5" />
                                  </Link>
                                </Button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
              </div>
              <DataPaginationControls
                totalItems={students.length}
                currentPage={studentsPage}
                totalPages={totalStudentsPages}
                rowsPerPage={STUDENTS_PER_PAGE}
                onRowsPerPageChange={() => setStudentsPage(1)}
                onPageChange={setStudentsPage}
                itemLabel="students"
              />
            </>
          )}
        </TabsContent>
      </Tabs>
    </div>
    </>
  );
}
