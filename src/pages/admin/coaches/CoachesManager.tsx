import { StatusChip } from "@/components/shared/StatusChip";
import { useState, useMemo } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { sanitizeText } from "@/lib/sanitize";
import { Link, useNavigate } from "react-router-dom";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminPageTabs } from "@/components/admin/AdminPageTabs";
import GuestCoachesPanel from "@/pages/admin/coaches/GuestCoachesPanel";
import { PasswordRequirements } from "@/components/shared/PasswordRequirements";
import { useAuthContext } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { BELT_HEX, ADULT_BELT_COLORS } from "@/lib/beltUtils";
import { PASSWORD_REQUIREMENT_MESSAGE, strongPasswordSchema } from "@/lib/passwordPolicy";
import { describeCoachDeletionBlockers, type CoachDeletionBlockers } from "@/lib/coachDeletion";
import { invokeEdgeFunction } from "@/lib/edgeFunctions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Search, Edit, Trash2, LayoutGrid, List, X, AlertTriangle, Loader2, Copy, UserX, Users, UserPlus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { failureOf } from "@/lib/failureMessage";
import { refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import { cn } from "@/lib/utils";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { isPlaceholderEmail } from "@/lib/placeholderEmail";

interface Coach {
  id: string;
  full_name: string;
  title?: string;
  email?: string;
  belt_rank?: string;
  belt_degree?: number;
  bio?: string;
  specializations?: string[];
  is_active?: boolean;
  order?: number;
  profile_image?: string;
  user_id?: string | null;
}

interface RecurringSlot {
  coach_id: string | null;
  extra_coach_ids: string[];
  day_of_week: number | null;
}

const SENIOR_HEX: Record<string, string> = {
  coral: '#E85D3A',
  red:   '#b91c1c',
};

const COACH_BELT_RANKS = [...ADULT_BELT_COLORS, 'coral', 'red'] as const;

const BELT_ORDER = [...ADULT_BELT_COLORS, 'coral', 'red'];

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

const DAY_BUTTONS = [
  { label: "M", dow: 1 }, { label: "T", dow: 2 }, { label: "W", dow: 3 },
  { label: "T", dow: 4 }, { label: "F", dow: 5 }, { label: "S", dow: 6 }, { label: "S", dow: 0 },
];

function nameInitials(name: string | null | undefined): string {
  return (name ?? "").trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");
}

function toSlug(value: string) {
  return value.toLowerCase().trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function BeltStripe({ beltRank, degree = 0 }: { beltRank: string; degree?: number }) {
  const bodyColor = getBeltHex(beltRank);
  const tipColor = BELT_TIP[beltRank] ?? '#111111';
  const label = beltRank ? beltRank.charAt(0).toUpperCase() + beltRank.slice(1) : "Belt";
  const beltSurface = beltRank === "white" ? "#e5e7eb" : bodyColor;
  const degreeLabel = degree > 0 ? ` ${degree}°` : "";

  return (
    <div className="flex items-center gap-3 px-3 py-2">
      <div className="flex-1 flex items-center overflow-hidden rounded-[3px]" style={{ height: "18px" }}>
        <div className="h-full flex-1"
          style={{ backgroundColor: beltSurface, boxShadow: "inset 0 1px 0 rgba(255,255,255,0.1), inset 0 -1px 0 rgba(0,0,0,0.3)" }} />
        <div className="h-full w-[2px] shrink-0 bg-black/50" />
        <div className="h-full w-14 shrink-0 flex items-center justify-center gap-[4px]"
          style={{ backgroundColor: tipColor }}>
          {degree > 0 && Array.from({ length: degree }).map((_, i) => (
            <div key={i} className="shrink-0 rounded-[1px]"
              style={{ width: "3px", height: "65%", backgroundColor: "rgba(255,255,255,0.75)" }} />
          ))}
        </div>
      </div>
      <span className="text-[9px] font-black tracking-[0.18em] uppercase shrink-0 tabular-nums"
        style={{ color: beltRank === "white" ? "#9ca3af" : bodyColor }}>
        {label}{degreeLabel}
      </span>
    </div>
  );
}

function CoachCard({
  coach, teachingDays, onDelete,
}: {
  coach: Coach;
  teachingDays: Set<number>;
  /** Admin only - DELETE is never granted to a moderator. */
  onDelete?: (id: string, name: string) => void;
}) {
  const photoSrc = coach.profile_image || null;
  // Deactivated, not deleted: a coach with a record is kept, so the card
  // must read as switched off at a glance.
  const inactive = coach.is_active === false;

  return (
    <div data-help="coaches-card" className={cn(
      "rounded-2xl overflow-hidden border transition-all flex flex-col",
      inactive ? "border-dashed border-border opacity-60 hover:opacity-100" : "border-border/50",
    )}>
      {/* Photo - secondary frame on purpose: 15:13 here, the coach photo's main frame is 3:4. */}
      <Link to={`/admin/coaches/${coach.id}`} className="block relative overflow-hidden" style={{ aspectRatio: "15/13" }}>
        {inactive && (
          <span data-help="coaches-inactive" className="absolute top-2 left-2 z-10 inline-flex items-center gap-1 rounded-full bg-background/90 border border-destructive/50 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-destructive">
            <UserX className="w-3 h-3" /> Inactive
          </span>
        )}
        {photoSrc ? (
          <img src={photoSrc} alt={coach.full_name} className={cn("w-full h-full object-cover", inactive && "grayscale")} />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-accent/5">
            <span className="text-3xl sm:text-5xl font-black text-accent/30">{nameInitials(coach.full_name)}</span>
          </div>
        )}
        <div
          className="absolute inset-x-0 bottom-0 h-32 pointer-events-none"
          style={{ background: "linear-gradient(to top, #121212 0%, transparent 100%)" }}
        />
        {coach.belt_rank && (
          <div className="absolute inset-x-0 bottom-0">
            <BeltStripe beltRank={coach.belt_rank} degree={coach.belt_degree ?? 0} />
          </div>
        )}
      </Link>

      <div className="p-3 sm:p-4 flex flex-col gap-2.5 sm:gap-3 flex-1 bg-card">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 mb-0.5">
              <Link
                to={`/admin/coaches/${coach.id}`}
                className={cn(
                  "font-black text-sm leading-tight truncate hover:text-accent transition-colors",
                  inactive && "line-through decoration-destructive/60 text-muted-foreground",
                )}
              >
                {coach.full_name}
              </Link>
            </div>
            {coach.title && (
              <p className="text-[11px] text-muted-foreground leading-tight">{coach.title}</p>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0 mt-0.5">
            <Link
              to={`/admin/coaches/${coach.id}`}
              data-help="coaches-edit"
              className="rounded-xl bg-muted/30 border border-border/50 p-1.5 hover:border-accent/50 transition-colors"
              aria-label="Edit coach"
            >
              <Edit className="w-3.5 h-3.5 text-muted-foreground" />
            </Link>
            {onDelete && (
              <button
                type="button"
                onClick={() => onDelete(coach.id, coach.full_name)}
                data-help="coaches-delete"
                className="rounded-xl bg-muted/30 border border-border/50 p-1.5 hover:border-destructive/50 hover:text-destructive transition-colors"
                aria-label="Delete coach"
              >
                <Trash2 className="w-3.5 h-3.5 text-muted-foreground" />
              </button>
            )}
          </div>
        </div>

        {coach.bio && (
          <blockquote className="pl-3 border-l-2 border-accent/40 text-[11px] italic text-muted-foreground leading-relaxed line-clamp-2">
            {coach.bio}
          </blockquote>
        )}

        {coach.specializations && coach.specializations.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {coach.specializations.slice(0, 5).map((spec, i) => (
              <span key={i} className="text-[10px] px-2 py-0.5 rounded-full bg-muted/50 border border-border/40 text-muted-foreground">
                {spec}
              </span>
            ))}
          </div>
        )}

        {teachingDays.size > 0 && (
          <div data-help="coaches-days" className="flex gap-0.5 sm:gap-1">
            {DAY_BUTTONS.map((d) => {
              const teaches = teachingDays.has(d.dow);
              return (
                <div key={d.dow} className={cn(
                  "flex-1 flex items-center justify-center rounded-lg py-1.5 text-[9px] font-black",
                  teaches ? "bg-accent/15 text-accent" : "bg-muted/20 text-muted-foreground/25"
                )}>
                  {d.label}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// Add Coach creates the login itself - a real email plus an initial password - through the
// `create-coach-account` edge function, which also inserts the linked `coaches` row. There is no
// admin reset for a coach password later, so the email must be one that can receive "Forgot password?".

const addCoachSchema = z
  .object({
    full_name: z.string().trim().min(2, "Name must be at least 2 characters").max(100, "Name is too long"),
    email: z
      .string()
      .trim()
      .min(1, "Email is required")
      .email("Enter a valid email address")
      .refine((v) => !isPlaceholderEmail(v), "Use the coach's real email address"),
    belt_rank: z.string().min(1, "Belt rank is required"),
    password_mode: z.enum(["auto", "manual"]),
    password: z.string(),
  })
  .superRefine((values, ctx) => {
    if (values.password_mode !== "manual") return;
    const result = strongPasswordSchema.safeParse(values.password);
    if (!result.success) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["password"],
        message: result.error.issues[0]?.message ?? PASSWORD_REQUIREMENT_MESSAGE,
      });
    }
  });
type AddCoachForm = z.infer<typeof addCoachSchema>;

const ADD_COACH_DEFAULTS: AddCoachForm = {
  full_name: "",
  email: "",
  belt_rank: "black",
  password_mode: "auto",
  password: "",
};

/** What the credentials screen shows - once, then it is cleared. */
interface IssuedCoachAccount {
  coachId: string;
  fullName: string;
  email: string;
  password: string;
}

const NO_COACHES: Coach[] = [];
const NO_SLOTS: RecurringSlot[] = [];

export default function CoachesManager() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // Creating a coach login is admin-only - a moderator with the
  // /admin/coaches grant still edits profiles, but the edge function refuses them.
  const { isAdmin } = useAuthContext();
  // Coaches, or the guest coach names a class takeover uses. `?tab=guests` opens the second.
  const [tab, setTab] = useState<"coaches" | "guests">(
    () => (new URLSearchParams(window.location.search).get("tab") === "guests" ? "guests" : "coaches"),
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"card" | "list">("card");
  const [addOpen, setAddOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [issued, setIssued] = useState<IssuedCoachAccount | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string; isActive: boolean } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const {
    register: registerAdd,
    handleSubmit: handleAddSubmit,
    reset: resetAdd,
    setValue: setAddValue,
    watch: watchAdd,
    formState: { errors: addErrors },
  } = useForm<AddCoachForm>({
    resolver: zodResolver(addCoachSchema),
    defaultValues: ADD_COACH_DEFAULTS,
  });
  const formBelt = watchAdd("belt_rank");
  const passwordMode = watchAdd("password_mode");
  const manualPassword = watchAdd("password");

  const coachesQuery = useQuery({
    queryKey: ["admin", "coaches-manager"],
    queryFn: async (): Promise<Coach[]> => {
      const { data, error } = await supabase
        .from("coaches")
        .select("id, full_name, title, email, belt_rank, belt_degree, bio, specializations, is_active, order, profile_image, user_id")
        .order("order", { ascending: true })
        .order("full_name", { ascending: true });
      if (error) throw error;
      return (data as any) || [];
    },
    staleTime: 60_000,
  });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data: coaches = NO_COACHES, isPending: loadingCoaches } = coachesQuery;

  const recurringSlotsQuery = useQuery({
    queryKey: ["coaches-manager", "recurring-slots"],
    queryFn: async (): Promise<RecurringSlot[]> => {
      const { data, error } = await supabase
        .from("class_schedule")
        .select("coach_id, extra_coach_ids, day_of_week")
        .eq("is_recurring", true)
        .eq("is_cancelled", false);
      if (error) throw error;
      return (data as any[]) || [];
    },
    staleTime: 5 * 60_000,
  });
  const { data: recurringSlots = NO_SLOTS } = recurringSlotsQuery;
  // The roster and each coach's teaching days: a failed read is the recovery box, never
  // "No coaches found" or coaches who seem to teach no day.
  const rosterQueries = [coachesQuery, recurringSlotsQuery];
  const rosterFailed = loadFailed(rosterQueries);

  const {
    data: deletionBlockers,
    isLoading: checkingBlockers,
    isError: blockersFailed,
  } = useQuery({
    queryKey: ["admin", "coach-deletion-blockers", deleteTarget?.id],
    queryFn: async (): Promise<CoachDeletionBlockers> => {
      const { data, error } = await supabase.rpc("coach_deletion_blockers", { p_coach_id: deleteTarget!.id });
      if (error) throw error;
      return data as unknown as CoachDeletionBlockers;
    },
    enabled: !!deleteTarget,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });

  const coachTeachingDays = useMemo(() => {
    const map: Record<string, Set<number>> = {};
    for (const slot of recurringSlots) {
      if (slot.day_of_week === null) continue;
      const ids = [slot.coach_id, ...(slot.extra_coach_ids || [])].filter(Boolean) as string[];
      for (const id of ids) {
        if (!map[id]) map[id] = new Set();
        map[id].add(slot.day_of_week);
      }
    }
    return map;
  }, [recurringSlots]);

  const filteredCoaches = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return coaches.filter(
      (c) =>
        (c.full_name || "").toLowerCase().includes(q) ||
        (c.email && c.email.toLowerCase().includes(q))
    );
  }, [coaches, searchQuery]);

  const closeAdd = () => {
    setAddOpen(false);
    resetAdd(ADD_COACH_DEFAULTS);
    // The password is never shown twice - drop it the moment the dialog closes.
    setIssued(null);
  };

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: `${what} copied` });
    } catch {
      toast({ title: "Couldn't copy", description: "Select the text and copy it by hand.", variant: "destructive" });
    }
  };

  const handleCreate = handleAddSubmit(async (values) => {
    const fullName = sanitizeText(values.full_name);
    if (!toSlug(fullName)) {
      toast({ title: "Error", description: "The name must contain at least one letter or number", variant: "destructive" });
      return;
    }
    setCreating(true);
    try {
      const manual = values.password_mode === "manual";
      // The login and the profile are created together server-side; the `coach` role is
      // derived from coaches.user_id by trg_sync_coach_role, never written here.
      const response = await invokeEdgeFunction<{
        coach_id: string;
        full_name: string;
        email: string;
        temporary_password?: string;
      }>(
        "create-coach-account",
        {
          body: {
            full_name: fullName,
            email: values.email.trim().toLowerCase(),
            belt_rank: values.belt_rank,
            ...(manual ? { password: values.password } : {}),
          },
        },
      );
      if (!response.success) throw failureOf(response);

      const result = response.data;
      setIssued({
        coachId: result.coach_id,
        fullName: result.full_name,
        email: result.email,
        password: result.temporary_password ?? values.password,
      });
      await queryClient.invalidateQueries({ queryKey: ["admin", "coaches-manager"] });
      toast({ title: "Coach account created — copy the password before closing" });
    } catch (err) {
      console.error(err);
      showFailureToast({ title: "Couldn't create the coach account", error: err, next: "The form still has what you typed. Try again in a moment; if it keeps happening, tap Copy details and send them to the developer." });
    } finally {
      setCreating(false);
    }
  });

  const handleDelete = (id: string, name: string) => {
    const coach = coaches.find((c) => c.id === id);
    setDeleteTarget({ id, name, isActive: coach?.is_active !== false });
  };

  const refreshCoaches = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin", "coaches-manager"] }),
      queryClient.invalidateQueries({ queryKey: ["coaches"] }),
    ]);

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    if (refusedOffline(`Couldn't delete ${deleteTarget.name}`)) return;
    setDeleting(true);
    try {
      // Deletes the profile and, when it has one, the coach's login in one transaction.
      const { data, error } = await supabase.rpc("admin_delete_coach", { p_coach_id: deleteTarget.id });
      if (error) throw error;
      const loginDeleted = (data as { login_deleted?: boolean } | null)?.login_deleted;
      await refreshCoaches();
      toast({ title: loginDeleted ? "Coach and login deleted" : "Coach deleted" });
      setDeleteTarget(null);
    } catch (err) {
      console.error(err);
      showFailureToast({ title: `Couldn't delete ${deleteTarget.name}`, error: err, unchanged: "The coach is still there." });
    } finally {
      setDeleting(false);
    }
  };

  const confirmDeactivate = async () => {
    if (!deleteTarget) return;
    if (refusedOffline(`Couldn't deactivate ${deleteTarget.name}`)) return;
    setDeleting(true);
    try {
      const { data, error } = await supabase
        .from("coaches")
        .update({ is_active: false })
        .eq("id", deleteTarget.id)
        .select("id");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("You do not have permission to change this coach");
      await refreshCoaches();
      toast({ title: `${deleteTarget.name} deactivated` });
      setDeleteTarget(null);
    } catch (err) {
      console.error(err);
      showFailureToast({ title: `Couldn't deactivate ${deleteTarget.name}`, error: err });
    } finally {
      setDeleting(false);
    }
  };

  const blockerLines = deletionBlockers ? describeCoachDeletionBlockers(deletionBlockers) : [];
  const deleteBlocked = !!deletionBlockers?.blocked;

  return (
    <div className="space-y-5">
      {/* Delete dialog - refuses a coach with a record and offers Deactivate */}
      <Dialog open={!!deleteTarget} onOpenChange={(open) => { if (!open && !deleting) setDeleteTarget(null); }}>
        <DialogContent data-help="coaches-delete-dialog" className="max-w-md w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 overflow-hidden">
          <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
            <DialogTitle className="text-2xl font-black tracking-wider">
              <span className="text-muted-foreground/50">{deleteBlocked ? "CANNOT DELETE" : "DELETE"}</span>{" "}
              <span className="text-foreground">COACH</span>
            </DialogTitle>
          </DialogHeader>
          <div className="px-6 py-2 pb-6 flex flex-col gap-4">
            {checkingBlockers ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Checking the coach's record…
              </div>
            ) : blockersFailed ? (
              <div className="flex items-start gap-3 rounded-xl bg-destructive/8 border border-destructive/20 px-4 py-3">
                <AlertTriangle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
                <p className="text-sm text-foreground leading-relaxed">
                  Could not check this coach's record. Close this dialog and try again.
                </p>
              </div>
            ) : deleteBlocked ? (
              <>
                <div className="flex items-start gap-3 rounded-xl bg-accent/5 border border-accent/30 px-4 py-3">
                  <AlertTriangle className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                  <p className="text-sm text-foreground leading-relaxed">
                    <span className="font-semibold">{deleteTarget?.name}</span> can't be deleted because
                    they have a teaching or training record. Deleting them would erase it.
                  </p>
                </div>
                {blockerLines.length > 0 && (
                  <div data-help="coaches-delete-record" className="space-y-1.5">
                    <p className={FORM_LABEL_CLS}>Record</p>
                    <ul className="space-y-1">
                      {blockerLines.map((line) => (
                        <li key={line} className="text-sm text-foreground/80 flex items-start gap-2">
                          <span className="mt-2 h-1 w-1 rounded-full bg-muted-foreground shrink-0" />
                          {line}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <p className="text-sm text-foreground/70 leading-relaxed">
                  {deleteTarget?.isActive
                    ? "Deactivate the coach instead. They are hidden from the website and can no longer sign in, and every record is kept."
                    : "This coach is already inactive: hidden from the website, unable to sign in, and every record is kept."}
                </p>
              </>
            ) : (
              <div className="flex items-start gap-3 rounded-xl bg-destructive/8 border border-destructive/20 px-4 py-3">
                <AlertTriangle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
                <p className="text-sm text-foreground leading-relaxed">
                  Are you sure you want to delete{" "}
                  <span className="font-semibold">{deleteTarget?.name}</span>?
                  {deletionBlockers?.has_login && " Their login is deleted too, so they can no longer sign in."}
                  {" "}This action cannot be undone.
                </p>
              </div>
            )}
          </div>
          <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
              className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none"
            >
              {deleteBlocked && !deleteTarget?.isActive ? "Close" : "Cancel"}
            </button>
            {deleteBlocked ? (
              deleteTarget?.isActive && (
                <button
                  type="button"
                  onClick={confirmDeactivate}
                  data-help="coaches-deactivate"
                  disabled={deleting}
                  className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
                >
                  {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserX className="w-4 h-4" />}
                  {deleting ? "Deactivating…" : "Deactivate Coach"}
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={confirmDelete}
                data-help="coaches-delete-confirm"
                disabled={deleting || checkingBlockers || blockersFailed}
                className="rounded-xl bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
              >
                {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                {deleting ? "Deleting…" : "Delete"}
              </button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add dialog - creates the coach login, then shows its credentials once */}
      <Dialog open={addOpen} onOpenChange={(open) => { if (open) setAddOpen(true); else if (!creating) closeAdd(); }}>
        <DialogContent data-help="coaches-add-dialog" className="max-w-md w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
          <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
            <DialogTitle className="text-2xl font-black tracking-wider">
              <span className="text-muted-foreground/50">{issued ? "COACH" : "ADD"}</span>{" "}
              <span className="text-foreground">{issued ? "ACCOUNT CREATED" : "COACH"}</span>
            </DialogTitle>
            <p className="text-xs text-muted-foreground">
              {issued
                ? "Hand these credentials to the coach. They can change the password in Coach Profile."
                : "Creates the coach's login and profile. The coach signs in with this email and password."}
            </p>
          </DialogHeader>
          <div
            className="flex-1 overflow-y-auto px-6 py-2 space-y-4
              [&::-webkit-scrollbar]:w-1.5
              [&::-webkit-scrollbar-track]:bg-transparent
              [&::-webkit-scrollbar-thumb]:bg-sage/40
              [&::-webkit-scrollbar-thumb]:rounded-full
              [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
            style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}
          >
            {issued ? (
              <div data-help="coaches-credentials" data-help-private className="space-y-3 pb-2">
                {([
                  { label: "Name", value: issued.fullName, copyable: false },
                  { label: "Email", value: issued.email, copyable: true },
                  { label: "Temporary Password", value: issued.password, copyable: true },
                ] as const).map((row) => (
                  <div key={row.label} className="space-y-1.5">
                    <Label className={FORM_LABEL_CLS}>{row.label}</Label>
                    <div className={cn(
                      "flex items-center gap-2 rounded-xl border px-3 py-2",
                      row.label === "Temporary Password" ? "border-accent/30 bg-accent/5" : "border-border bg-card",
                    )}>
                      <span className={cn("flex-1 text-sm text-foreground break-all", row.copyable && "font-mono")}>
                        {row.value}
                      </span>
                      {row.copyable && (
                        <button
                          type="button"
                          onClick={() => void copy(row.value, row.label)}
                          className="rounded-lg p-1 text-muted-foreground hover:bg-accent/10 hover:text-accent transition-colors shrink-0"
                          aria-label={`Copy ${row.label.toLowerCase()}`}
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                <p className="text-[11px] text-muted-foreground">
                  The password is shown once and is not stored anywhere. Copy it before closing
                  this dialog. If it is lost, the coach uses “Forgot password?” with this email.
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Full Name *</Label>
                  <Input
                    autoFocus
                    {...registerAdd("full_name")}
                    data-help="coaches-add-name"
                    onKeyDown={(e) => e.key === "Enter" && handleCreate()}
                    placeholder="e.g. Mario Reis"
                    className={FORM_INPUT_CLS}
                  />
                  {addErrors.full_name && (
                    <p className="text-xs text-destructive">{addErrors.full_name.message}</p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Email *</Label>
                  <Input
                    type="email"
                    autoComplete="off"
                    {...registerAdd("email")}
                    data-help="coaches-add-email"
                    data-help-private
                    onKeyDown={(e) => e.key === "Enter" && handleCreate()}
                    placeholder="coach@example.com"
                    className={FORM_INPUT_CLS}
                  />
                  {addErrors.email ? (
                    <p className="text-xs text-destructive">{addErrors.email.message}</p>
                  ) : (
                    <p className="text-[11px] text-muted-foreground/70">
                      The coach signs in with this address and uses it for “Forgot password?”.
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Belt Rank</Label>
                  <Select value={formBelt} onValueChange={(v) => setAddValue("belt_rank", v)}>
                    <SelectTrigger data-help="coaches-add-belt" className={FORM_SELECT_TRIGGER_CLS}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {COACH_BELT_RANKS.map((belt) => (
                        <SelectItem key={belt} value={belt}>
                          <span className="flex items-center gap-2">
                            <span className="inline-block w-3 h-3 rounded-sm shrink-0 border border-black/10"
                              style={{ backgroundColor: getBeltHex(belt) }} />
                            {belt.charAt(0).toUpperCase() + belt.slice(1)}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div data-help="coaches-add-password" className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Password</Label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {([
                      { mode: "auto", title: "Generate", hint: "Strong temporary password, shown once" },
                      { mode: "manual", title: "Set manually", hint: "Type the password yourself" },
                    ] as const).map((option) => (
                      <button
                        key={option.mode}
                        type="button"
                        onClick={() => setAddValue("password_mode", option.mode)}
                        className={cn(
                          "rounded-xl border p-3 text-left transition-colors",
                          passwordMode === option.mode ? "border-accent bg-accent/5" : "border-border bg-card hover:border-accent/50",
                        )}
                      >
                        <p className="text-sm font-semibold text-foreground">{option.title}</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">{option.hint}</p>
                      </button>
                    ))}
                  </div>
                  {passwordMode === "manual" && (
                    <div className="space-y-1.5 pt-1">
                      <Input
                        type="text"
                        autoComplete="new-password"
                        {...registerAdd("password")}
                        placeholder="Type the initial password"
                        className={FORM_INPUT_CLS}
                      />
                      <PasswordRequirements password={manualPassword} />
                      {addErrors.password && (
                        <p className="text-xs text-destructive">{addErrors.password.message}</p>
                      )}
                    </div>
                  )}
                </div>

                <p className="text-xs text-muted-foreground pb-1">
                  All other details can be filled in on the coach profile page.
                </p>
              </>
            )}
          </div>
          <div className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
            {issued ? (
              <>
                <button type="button" onClick={closeAdd} data-help="coaches-credentials-done"
                  className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors">
                  Done
                </button>
                <button type="button"
                  onClick={() => { const id = issued.coachId; closeAdd(); navigate(`/admin/coaches/${id}`); }}
                  className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2">
                  <Edit className="w-4 h-4" /> Edit Profile
                </button>
              </>
            ) : (
              <>
                <button type="button" onClick={closeAdd} disabled={creating}
                  className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none">
                  Cancel
                </button>
                <button type="button" onClick={handleCreate} disabled={creating} data-help="coaches-add-create"
                  className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none">
                  {creating && <Loader2 className="w-4 h-4 animate-spin" />}
                  {creating ? "Creating…" : "Create Account"}
                </button>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <AdminPageHeader
        title="COACHES MANAGER"
        subtitle="Manage all academy coaches"
        actions={
          isAdmin && tab === "coaches" ? (
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              data-help="coaches-add"
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2"
            >
              <span className="text-xl leading-none">+</span>Add Coach
            </button>
          ) : undefined
        }
      />

      <AdminPageTabs
        aria-label="Coaches view"
        data-help="coaches-tabs"
        value={tab}
        onValueChange={(v) => setTab(v as "coaches" | "guests")}
        items={[
          { value: "coaches", label: "Coaches", icon: Users, help: "coaches-tab-coaches" },
          { value: "guests", label: "Guest Coaches", icon: UserPlus, help: "coaches-tab-guests" },
        ]}
      />

      {tab === "guests" ? (
        <GuestCoachesPanel canRemove={isAdmin} />
      ) : (
      <>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Search coaches…"
          data-help="coaches-search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className={cn(FORM_INPUT_CLS, "pl-9")}
        />
        {searchQuery && (
          <button type="button" onClick={() => setSearchQuery("")}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
            aria-label="Clear search">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-xs font-black tracking-[0.1em] text-muted-foreground/60 uppercase">Roster</span>
          <span className="text-xs text-muted-foreground/40">·</span>
          <span className="text-xs text-muted-foreground">{coaches.length} coaches</span>
        </div>
        <div data-help="coaches-view-toggle" className="flex items-center gap-1 rounded-xl bg-muted/30 border border-border p-1">
          <button
            type="button"
            onClick={() => setViewMode("card")}
            className={cn(
              "rounded-[10px] p-1.5 transition-colors",
              viewMode === "card" ? "bg-accent text-background" : "text-muted-foreground hover:text-foreground"
            )}
            aria-label="Card view"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode("list")}
            data-help="coaches-view-list"
            className={cn(
              "rounded-[10px] p-1.5 transition-colors",
              viewMode === "list" ? "bg-accent text-background" : "text-muted-foreground hover:text-foreground"
            )}
            aria-label="List view"
          >
            <List className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {rosterFailed && <AdminLoadFailed title="Couldn't load the coaches" queries={rosterQueries} />}

      {viewMode === "card" && !rosterFailed && (
        loadingCoaches ? (
          <div className="grid grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              // Not a photo frame: the loading block stands in for the whole card, photo and text.
              <div key={i} className="rounded-2xl bg-muted/20 animate-pulse" style={{ aspectRatio: "15/22" }} />
            ))}
          </div>
        ) : filteredCoaches.length === 0 ? (
          <div data-help="coaches-empty" className="text-center py-16 text-muted-foreground text-sm">No coaches found</div>
        ) : (
          <div data-help="coaches-roster" className="grid grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
            {filteredCoaches.map((coach) => (
              <CoachCard
                key={coach.id}
                coach={coach}
                teachingDays={coachTeachingDays[coach.id] ?? new Set()}
                onDelete={isAdmin ? handleDelete : undefined}
              />
            ))}
          </div>
        )
      )}

      {viewMode === "list" && !rosterFailed && (
        loadingCoaches ? (
          <div className="rounded-xl bg-muted/30 h-40 animate-pulse" />
        ) : filteredCoaches.length === 0 ? (
          <div data-help="coaches-empty" className="text-center py-16 text-muted-foreground text-sm">No coaches found</div>
        ) : (
          <div data-help="coaches-roster" className="bg-muted/30 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px]">
                <thead className="bg-muted/50 sticky top-0 z-10">
                  <tr className="border-b border-accent/20">
                    <th className="text-left p-3 font-black text-xs w-10"></th>
                    <th className="text-left p-3 font-black text-xs">Name</th>
                    <th className="text-left p-3 font-black text-xs">Belt</th>
                    <th className="text-left p-3 font-black text-xs">Schedule</th>
                    <th className="text-left p-3 font-black text-xs">Status</th>
                    <th className="text-right p-3 font-black text-xs">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCoaches.map((coach) => {
                    const photoSrc = coach.profile_image || null;
                    const beltColor = getBeltHex(coach.belt_rank || "white");
                    const teachingDays = coachTeachingDays[coach.id] ?? new Set<number>();
                    const inactive = coach.is_active === false;
                    return (
                      <tr key={coach.id} className={cn("border-b border-accent/10 hover:bg-muted/20", inactive && "opacity-60 hover:opacity-100")}>
                        <td className="p-3">
                          {photoSrc ? (
                            <img src={photoSrc} alt={coach.full_name}
                              className={cn("w-8 h-8 rounded-lg object-cover shrink-0", inactive && "grayscale")}
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-lg bg-accent/10 flex items-center justify-center shrink-0">
                              <span className="text-[10px] font-black text-accent/50">{nameInitials(coach.full_name)}</span>
                            </div>
                          )}
                        </td>
                        <td className="p-3">
                          <p className={cn(
                            "text-sm font-semibold text-foreground leading-tight",
                            inactive && "line-through decoration-destructive/60 text-muted-foreground",
                          )}>{coach.full_name}</p>
                          {coach.title && <p className="text-[11px] text-muted-foreground leading-tight">{coach.title}</p>}
                        </td>
                        <td className="p-3">
                          <div className="flex items-center gap-1.5">
                            <span className="inline-block w-2.5 h-2.5 rounded-sm shrink-0 border border-black/10"
                              style={{ backgroundColor: beltColor }} />
                            <span className="text-xs text-muted-foreground capitalize">
                              {coach.belt_rank ?? "—"}{coach.belt_degree ? ` ${coach.belt_degree}°` : ""}
                            </span>
                          </div>
                        </td>
                        <td className="p-3">
                          <div className="flex gap-0.5">
                            {DAY_BUTTONS.map((d) => (
                              <span key={d.dow} className={cn(
                                "w-5 h-5 flex items-center justify-center rounded text-[9px] font-black",
                                teachingDays.has(d.dow)
                                  ? "bg-accent/15 text-accent"
                                  : "bg-muted/30 text-muted-foreground/25"
                              )}>{d.label}</span>
                            ))}
                          </div>
                        </td>
                        <td className="p-3">
                          <StatusChip tone={inactive ? "neutral" : "success"} data-help="coaches-status" className="gap-1 px-2 text-[10px]">
                            {inactive && <UserX className="w-3 h-3" />}
                            {inactive ? "Inactive" : "Active"}
                          </StatusChip>
                        </td>
                        <td className="p-3">
                          <div className="flex items-center justify-end gap-1">
                            <Link
                              to={`/admin/coaches/${coach.id}`}
                              data-help="coaches-edit"
                              className="rounded-lg p-1.5 hover:bg-accent/10 hover:text-accent transition-colors"
                              aria-label="Edit coach"
                            >
                              <Edit className="w-3.5 h-3.5 text-muted-foreground" />
                            </Link>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => handleDelete(coach.id, coach.full_name)}
                                data-help="coaches-delete"
                                className="rounded-lg p-1.5 hover:bg-destructive/10 hover:text-destructive transition-colors"
                                aria-label="Delete coach"
                              >
                                <Trash2 className="w-3.5 h-3.5 text-muted-foreground" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}
      {loadingCoaches && !rosterFailed && <AdminSlowLine />}
      </>
      )}
    </div>
  );
}
