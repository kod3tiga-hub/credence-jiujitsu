import { useEffect, useMemo, useState, type ReactNode } from "react";
import { formatIDR, todayJakartaYmd } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ADULT_MIN_AGE, getAgeFromDob, getMemberAudience, getMemberStage as getAgeStage } from "@/lib/agePolicy";
import { useQuery } from "@tanstack/react-query";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { UnguardedMinorsBanner } from "@/components/admin/members/UnguardedMinorsBanner";
import { Link, useSearchParams } from "react-router-dom";
import { useAuthContext } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { fetchNonMemberAccountIds } from "@/lib/staffAccounts";
import { fetchIncompleteRegistrations, listedIncompleteRegistrations } from "@/services/registration/incompleteRegistrations";
import { notReadyKeys, useTrainingOverview } from "@/services/registration/trainingOverview";
import { stoppedAtLabel } from "@/lib/registrationFlow";
import { followUpMessage } from "@/lib/whatsapp";
import WhatsAppButton from "@/components/admin/reports/WhatsAppButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useClasses } from "@/hooks/useContent";
import { normalizeResidenceArea, parseReferral, programOptions, REFERRAL_CHANNELS, RESIDENCE_AREAS, RESIDENCE_OTHER, residenceAreaForm } from "@/lib/memberProfileFields";
import { awaitingPaymentKey, awaitingPaymentLabel, fetchAwaitingPaymentIds, fetchAwaitingPayments, pickAwaitingPayment, type AwaitingPayment } from "@/services/memberships/awaitingPayment";
import { RECORD_ROW_CLS, RecordLink, RecordRowLink, useRecordPathResolver } from "@/components/admin/RecordLink";
import type { RecordTarget } from "@/lib/recordLinks";
import { canAccessAdminPath } from "@/lib/adminAccess";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { Search, ArrowUp, ArrowDown, ArrowUpCircle, ChevronsUpDown, CircleAlert, Eye, Plus, Upload, UserPlus, X, RefreshCw, RotateCcw } from "lucide-react";
import ExportButton from "@/components/shared/ExportButton";
import { downloadReport, reportFileName, REPORT_FILE_FORMATS, type ReportFileFormat } from "@/lib/reportExport";
import { isLegacyMember, useGoLiveDate } from "@/lib/memberTenure";
import MemberImportDialog from "@/pages/admin/members/MemberImportDialog";
import { StatBar } from "@/components/admin/StatBar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import BeltAvatar from "@/components/shared/BeltAvatar";
import DataPaginationControls from "@/components/shared/DataPaginationControls";
import { toast } from "@/hooks/use-toast";
import { FAILURE_NEXT_STALE, refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { type Plan } from "@/services/memberships/memberMembershipsService";
import { useDeskPayment } from "@/hooks/useDeskPayment";
import { PaymentActionFailure, withRecoveredNote } from "@/components/admin/memberships/PaymentActionFailure";
import { audienceForDob, planFitsAudience } from "@/lib/packageAudience";
import { PackageFitNote } from "@/components/admin/memberships/PackageFitNote";
import {
  displayMembership,
  getMembershipLifecycleStatus,
  isDeskPayable,
  isVisitPass,
  membershipStatusMeta,
  nextMembershipStartDateFor,
  runningMemberships,
  upcomingMemberships,
  MEMBERSHIP_STATUS_FILTER_OPTIONS,
} from "@/lib/membershipStatus";
import { heldPackageDetail, visitPassResultLine, visitPassTermsText } from "@/lib/visitPass";
import ThemedDatePicker from "@/components/ui/themed-date-picker";
import { BIRTH_YEAR_FROM } from "@/lib/datePickerRanges";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { normalizeBelt, BELT_COLOR_ORDER, BELT_HEX, BELT_BAR_HEX, KIDS_BELT_COLORS, beltBackground, beltBar, beltBase, beltName, getNextBeltRankInDivision, beltDivisionForAge, beltDivisionForMemberType, beltSortKey, beltDisplayLabel, beltCompactLabel, type BeltColor } from "@/lib/beltUtils";
import GrantMembershipDialog from "@/components/admin/family/GrantMembershipDialog";
import AddChildDialog, { type GuardianOption } from "@/components/admin/family/AddChildDialog";
import { canRegisterIndependently } from "@/lib/familyPolicy";
import { guardianLinkStatusMeta, toGuardianLinkStatus, VERIFY_LINK_FIRST, type GuardianLinkStatus } from "@/lib/guardianLinkStatus";
import { useMemberAttention } from "@/hooks/useMemberAttention";
import { attentionFilterFromUrl, attentionForMember, distinctAttentionCount, membersWithBeltWaiting, membersWithGuardianLinkWaiting, type AttentionFilter, type AttentionItem } from "@/services/members/attention";
import { BELT_WAITING_LABEL, BELT_WAITING_TONE, VERIFY_BELT_LABEL } from "@/lib/beltVerification";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { logMemberActivity as writeMemberActivity } from "@/lib/memberActivityLog";
import { failureOf } from "@/lib/failureMessage";
import { saveBeltChange } from "@/services/members/beltChange";
import { PromoteBeltDialog, BulkPromoteDialog } from "@/components/admin/members/PromoteBeltDialog";
import { fetchAllPagesResult } from "@/lib/supabasePaging";
import { StatusChip } from "@/components/shared/StatusChip";
import { AUDIENCE_TAG_CLASS, LEGACY_TAG_CLS } from "@/lib/tagStyles";


const BELT_VALUE_CLASS: Record<string, string> = {
  white:  "text-white",
  grey:   "text-gray-400",
  yellow: "text-yellow-400",
  orange: "text-orange-400",
  green:  "text-green-500",
  blue:   "text-blue-500",
  purple: "text-purple-500",
  brown:  "text-amber-600",
  black:  "text-zinc-400",
};

/** The value colour of a belt stat: a bar belt (Grey/White …) reads as its plain colour. */
const beltValueClass = (belt: string): string => BELT_VALUE_CLASS[belt in BELT_HEX ? beltBase(belt as BeltColor) : belt];

function BeltStatIcon({ belt, stripes = 0 }: { belt: string; stripes?: number }) {
  const hex = BELT_HEX[belt as keyof typeof BELT_HEX] ?? "#888";
  const bar = belt in BELT_HEX ? beltBar(belt as BeltColor) : null;
  // Tip spans x=13..20 (width=7); divide into (stripes+1) equal sections
  const stripePositions = Array.from({ length: stripes }, (_, i) =>
    13 + (7 / (stripes + 1)) * (i + 1) - 0.4
  );
  return (
    <svg width="20" height="7" viewBox="0 0 20 7" className="inline-block shrink-0">
      <rect x="0" y="0" width="14" height="7" rx="1.5" fill={hex} stroke={belt === "white" ? "#666" : "none"} strokeWidth="0.5" />
      {bar && <rect x="0" y="2.4" width="13" height="2.2" fill={BELT_BAR_HEX[bar]} />}
      <rect x="13" y="0" width="7" height="7" rx="1.5" fill="#111" />
      {stripePositions.map((sx, i) => (
        <rect key={i} x={sx} y="0.5" width="0.8" height="6" fill="white" opacity="0.85" />
      ))}
    </svg>
  );
}

interface BeltFilterItem { value: string; label: string; hex: string; background: string; border: boolean }

// The 13 IBJJF kids belts; a bar belt is drawn with its lengthwise stripe (BELT_HEX / beltBackground).
const BELT_FILTER_KIDS: BeltFilterItem[] = KIDS_BELT_COLORS.map((c) => ({
  value: c, label: beltName(c), hex: BELT_HEX[c], background: beltBackground(c), border: c === "white",
}));

const BELT_FILTER_ADULTS: BeltFilterItem[] = [
  { value: "white",  label: "White",     hex: "#FFFFFF", border: true  },
  { value: "blue",   label: "Blue",      hex: "#2E5C8A", border: false },
  { value: "purple", label: "Purple",    hex: "#6B3FA0", border: false },
  { value: "brown",  label: "Brown",     hex: "#6B4423", border: false },
  { value: "black",  label: "Black",     hex: "#222222", border: true  },
  { value: "coral",  label: "Coral/Red", hex: "#E85D3A", border: false },
].map((b) => ({ ...b, background: b.hex }));

const BELT_FILTER_ITEMS: BeltFilterItem[] = [...BELT_FILTER_KIDS, ...BELT_FILTER_ADULTS.filter(b => b.value !== "white")];

const NO_STRIPE_BELTS = new Set(["black", "coral"]);

function BeltDot({ hex, background, border }: { hex: string; background?: string; border?: boolean }) {
  return (
    <span
      style={{ background: background ?? hex }}
      className={cn("inline-block w-2.5 h-2.5 rounded-full shrink-0 flex-none", border && "ring-1 ring-white/30")}
    />
  );
}

function StripeTicks({ count, total = 4 }: { count: number; total?: number }) {
  return (
    <span className="inline-flex items-center gap-[3px]">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={cn("w-[3px] h-3.5 rounded-sm", i < count ? "bg-current" : "bg-current/15")} />
      ))}
    </span>
  );
}

function BeltFilterCell({
  belt,
  stripe,
  onBeltChange,
  onStripeChange,
}: {
  belt: string;
  stripe: number | null;
  onBeltChange: (b: string) => void;
  onStripeChange: (s: number | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"belt" | "stripe">("belt");
  const item = BELT_FILTER_ITEMS.find((b) => b.value === belt);
  const isActive = belt !== "all";

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) setStep("belt");
  };

  const handleBeltPick = (value: string) => {
    onBeltChange(value);
    onStripeChange(null);
    if (NO_STRIPE_BELTS.has(value)) {
      setOpen(false);
    } else {
      setStep("stripe");
    }
  };

  return (
    <div data-help="members-belt-filter" className="flex items-center gap-1 h-8 w-full">
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cn(
              "h-8 flex-1 min-w-0 flex items-center gap-2 px-2.5 rounded-xl bg-card border-border border text-xs font-normal transition-colors",
              open ? "border-accent bg-accent/5" : "hover:border-accent/50",
              isActive && "border-accent bg-accent/5",
            )}
          >
            {item ? (
              <>
                <BeltDot hex={item.hex} background={item.background} border={item.border} />
                <span className="truncate text-foreground">
                  {item.label}
                  {stripe !== null && ` · ${stripe === 0 ? "No stripe" : `${stripe} stripe${stripe > 1 ? "s" : ""}`}`}
                </span>
              </>
            ) : (
              <span className="text-foreground">All belts</span>
            )}
            <ChevronsUpDown className="w-3.5 h-3.5 shrink-0 opacity-50 ml-auto" />
          </button>
        </PopoverTrigger>

        <PopoverContent className="w-48 max-h-80 overflow-y-auto p-1.5 rounded-xl bg-card border border-border shadow-lg" align="start">
          {step === "belt" ? (
            <>
              <p className="px-2.5 py-1 text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-widest">Kids</p>
              {BELT_FILTER_KIDS.map((b) => (
                <button
                  key={b.value + "-kids"}
                  type="button"
                  onClick={() => handleBeltPick(b.value)}
                  className={cn(
                    "w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium transition-colors hover:bg-muted/40",
                    belt === b.value && "bg-accent/10 text-accent",
                  )}
                >
                  <BeltDot hex={b.hex} background={b.background} border={b.border} />
                  {b.label}
                  {!NO_STRIPE_BELTS.has(b.value) && <span className="ml-auto text-muted-foreground/40 text-[10px]">›</span>}
                </button>
              ))}
              <div className="border-t border-border/40 my-1.5" />
              <p className="px-2.5 py-1 text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-widest">Adults</p>
              {BELT_FILTER_ADULTS.map((b) => (
                <button
                  key={b.value + "-adults"}
                  type="button"
                  onClick={() => handleBeltPick(b.value)}
                  className={cn(
                    "w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium transition-colors hover:bg-muted/40",
                    belt === b.value && "bg-accent/10 text-accent",
                  )}
                >
                  <BeltDot hex={b.hex} background={b.background} border={b.border} />
                  {b.label}
                  {!NO_STRIPE_BELTS.has(b.value) && <span className="ml-auto text-muted-foreground/40 text-[10px]">›</span>}
                </button>
              ))}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setStep("belt")}
                className="w-full flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs text-muted-foreground hover:bg-muted/40 transition-colors"
              >
                <span className="text-sm leading-none">‹</span> Change belt
              </button>
              <div className="border-t border-border/40 my-1.5" />
              <p className="px-2.5 py-1 text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-widest">Stripes</p>
              {[0, 1, 2, 3, 4].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => { onStripeChange(s); setOpen(false); }}
                  className={cn(
                    "w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium transition-colors hover:bg-muted/40",
                    stripe === s && "bg-accent/10 text-accent",
                  )}
                >
                  <StripeTicks count={s} />
                  <span>{s === 0 ? "No stripe" : `${s} stripe${s > 1 ? "s" : ""}`}</span>
                </button>
              ))}
            </>
          )}
        </PopoverContent>
      </Popover>

      {isActive && (
        <button
          type="button"
          onClick={() => { onBeltChange("all"); onStripeChange(null); }}
          className="h-8 w-7 flex items-center justify-center rounded-lg hover:bg-muted/50 transition-colors shrink-0"
          aria-label="Clear belt filter"
        >
          <X className="w-3 h-3 text-muted-foreground" />
        </button>
      )}
    </div>
  );
}

type MembershipLite = {
  id: string;
  user_id: string;
  member_id?: string | null;
  plan_id: string;
  status: string | null;
  start_date: string;
  end_date: string;
  bookings_remaining: number | null;
  created_at: string | null;
  category: string | null;
  plan: {
    id: string;
    name: string;
    plan_type: string | null;
    duration_months: number;
    price: number;
    target_audience: string | null;
  } | null;
};

interface MemberUnified {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  gender: string | null;
  date_of_birth: string | null;
  belt_rank: string | null;
  belt_stripes: number | null;
  effective_belt: string | null;
  first_time_bjj: boolean | null;
  declared_belt: string | null;
  role: "member" | "coach";
  is_active: boolean | null;
  created_at: string;
  /** Real join date (member-since); falls back to created_at when unset. */
  joined_at: string | null;
  /** Manual legacy/new override: null=auto, true=legacy, false=new. */
  is_legacy_override: boolean | null;
  profile_photo_url?: string;
  /** The package running today (else the newest one that is not queued). */
  current_membership: MembershipLite | null;
  /** A package already paid that starts after the running one ends. */
  next_membership?: MembershipLite | null;
  /** Every package running today beyond `current_membership` (a person may hold several). */
  other_running?: MembershipLite[];
  /** Every package of the member, newest first - for the next start date. */
  all_memberships?: MembershipLite[];
  /** Where the row comes from: "user" (adult account) | "member" (child member). */
  source?: "user" | "member";
  /** The studio's registration form - for the Registration filters. */
  residence_area?: string | null;
  referral_source?: string | null;
  program_interest?: string | null;
  /** Waiting on a payment: an open invoice or a package request with no invoice yet. */
  awaiting_payment?: AwaitingPayment | null;
  /** A sign-up not finished yet: where it stopped. Hidden from the default list. */
  registration_incomplete?: { stoppedAt: string } | null;
  /** A child member's guardian links, verified first. */
  guardians?: { accountId: string; name: string; status: GuardianLinkStatus }[];
  /** An account's child members - links not rejected. */
  child_count?: number;
}

/** "Family" filter: child members (a guardian's), or accounts that are guardians. */
type FamilyFilter = "all" | "children" | "guardians";

/** Stable empty lists, so the memos keyed on them do not rebuild on every render. */
const NO_MEMBERS: MemberUnified[] = [];
const NO_ATTENTION: AttentionItem[] = [];



type PendingConfirmAction =
  | { type: "membership-payment"; member: MemberUnified; plan: Plan }
  | null;

const normalizeDigits = (value?: string | null) => (value || "").replace(/\D/g, "");

const maskEmail = (email: string): string => {
  if (!email) return "-";
  const [local, domain] = email.split("@");
  if (!domain) return email;
  const visible = local.slice(0, 2);
  return `${visible}***@${domain}`;
};

const maskPhone = (phone: string | null): string => {
  if (!phone) return "-";
  const cleaned = phone.replace(/\s/g, "");
  if (cleaned.length <= 6) return cleaned;
  return `${cleaned.slice(0, 4)}***${cleaned.slice(-3)}`;
};


const formatDate = (value?: string | null) => {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" });
};

const getTodayIso = () => todayJakartaYmd();

type DateFilterMode = "=" | "<" | ">" | "↔";

/** A cell of the filter row that sits above the column names. */
const FILTER_TH_CLS = "px-2.5 pt-2.5 pb-2 text-left align-top font-normal";

/** A column name in the header (the second header row). */
const COLUMN_TH_CLS = "p-2.5 text-left text-xs font-black whitespace-nowrap";

/** One labelled filter above the table (filters that have no column of their own). */
function FilterField({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      <p className={FORM_LABEL_CLS}>{label}</p>
      {children}
    </div>
  );
}

/** A filter's date: the app's date picker (`ThemedDatePicker`) at the filter row's size, sage while set. */
function DateFilterInput({ value, onChange, ariaLabel, placeholder = "Any date", fromYear }: { value: string; onChange: (v: string) => void; ariaLabel?: string; placeholder?: string; fromYear?: number }) {
  return (
    <ThemedDatePicker
      value={value}
      onChange={onChange}
      ariaLabel={ariaLabel}
      placeholder={placeholder}
      fromYear={fromYear}
      className={cn("h-8 min-w-0 px-2.5 text-xs tabular-nums hover:border-accent/50", value && "border-accent bg-accent/5")}
    />
  );
}

export default function MembersList() {
  const { user, isAdmin, isModerator, managedAdminPermissions } = useAuthContext();
  const resolveRecord = useRecordPathResolver();
  // The invoice / request behind each "Pending" line, read only by a viewer who can open Payments.
  const canOpenPayments = canAccessAdminPath("/admin/memberships/payments", { isModerator, permissions: managedAdminPermissions });
  const { data: awaitingIds } = useQuery({
    queryKey: ["admin", "members-awaiting-payment", "ids"],
    queryFn: fetchAwaitingPaymentIds,
    enabled: canOpenPayments,
  });
  const awaitingTarget = (awaiting: AwaitingPayment): RecordTarget => ({
    type: awaiting.source === "invoice" ? "invoice" : "package-request",
    id: awaitingIds?.get(awaitingPaymentKey(awaiting)),
  });

  const [rowsPerPage, setRowsPerPage] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [nameFilter, setNameFilter] = useState("");
  const [phoneFilter, setPhoneFilter] = useState("");
  const [emailFilter, setEmailFilter] = useState("");
  const [genderFilter, setGenderFilter] = useState("all");
  const [beltFilter, setBeltFilter] = useState("all");
  const [beltStripeFilter, setBeltStripeFilter] = useState<number | null>(null);
  const [packageFilter, setPackageFilter] = useState("all");
  const [ageGroupFilter, setAgeGroupFilter] = useState("all");
  // `?membership=active` (Dashboard → Active Memberships) opens the list already filtered.
  const [searchParams] = useSearchParams();
  const [membershipStatusFilter, setMembershipStatusFilter] = useState(() => {
    const fromUrl = searchParams.get("membership");
    return MEMBERSHIP_STATUS_FILTER_OPTIONS.some((o) => o.value === fromUrl) ? fromUrl : "all";
  });
  const [legacyFilter, setLegacyFilter] = useState("all"); // all | legacy | new
  // Unfinished sign-ups are not members yet: hidden unless this filter asks for them.
  // "Not ready to train" lists registered members with something still missing before a check-in.
  const registrationFromUrl = (): string => {
    const v = searchParams.get("registration");
    return v === "incomplete" || v === "not_ready" ? v : "complete";
  };
  const [registrationFilter, setRegistrationFilter] = useState(registrationFromUrl);
  // `?registration=incomplete` also when the list is already open (Ask opened on this page).
  useEffect(() => {
    const v = searchParams.get("registration");
    if (v === "incomplete" || v === "not_ready") setRegistrationFilter(v);
  }, [searchParams]);
  const trainingQ = useTrainingOverview(registrationFilter === "not_ready");
  const trainingKnown = !!trainingQ.data;
  const notReadyIds = useMemo(() => (trainingQ.data ? notReadyKeys(trainingQ.data) : new Set<string>()), [trainingQ.data]);
  // `?name=` (Ask's not-in-Members-List Why check): every filter cleared, that name searched.
  const nameFromUrl = searchParams.get("name");
  useEffect(() => {
    if (!nameFromUrl) return;
    clearFilters();
    setNameFilter(nameFromUrl);
  }, [nameFromUrl]);
  // The studio's registration data: where members live, how they found us, what they signed up for.
  // `?area=` / `?program=` (Reports → Members → Where members live / Signed up for) open the list
  // on one answer.
  const [areaFilter, setAreaFilter] = useState(() => {
    const fromUrl = searchParams.get("area") ?? "";
    return fromUrl === "none" || fromUrl === RESIDENCE_OTHER || RESIDENCE_AREAS.some((a) => a.value === fromUrl) ? fromUrl : "";
  });
  // `?referral=<channel>` (Reports → Members → How members found us) opens the list on one channel.
  const [referralFilter, setReferralFilter] = useState(() => {
    const fromUrl = searchParams.get("referral") ?? "";
    return fromUrl === "none" || REFERRAL_CHANNELS.some((c) => c.value === fromUrl) ? fromUrl : "";
  });
  const [programFilter, setProgramFilter] = useState(() => searchParams.get("program") || "all");
  const [familyFilter, setFamilyFilter] = useState<FamilyFilter>("all");
  // `?attention=1` opens the list on Needs attention, and `?attention=guardian_link` (Ask) on the
  // child members whose guardian link waits - also when the list is already open, since a link in
  // the bell keeps this page mounted.
  const [attentionFilter, setAttentionFilter] = useState<AttentionFilter>(() => attentionFilterFromUrl(searchParams.get("attention")));
  useEffect(() => {
    const fromUrl = attentionFilterFromUrl(searchParams.get("attention"));
    if (fromUrl !== "all") setAttentionFilter(fromUrl);
  }, [searchParams]);
  const attentionOnly = attentionFilter !== "all";
  const { data: liveClasses = [] } = useClasses();
  const goLiveDate = useGoLiveDate();
  const [sortColumn, setSortColumn] = useState("created_at");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const [joinedFilter, setJoinedFilter] = useState("");
  const [dobFilter, setDobFilter] = useState("");
  const [membershipStartFilter, setMembershipStartFilter] = useState("");
  const [membershipEndFilter, setMembershipEndFilter] = useState("");
  const [joinedFilterMode, setJoinedFilterMode] = useState<DateFilterMode>("=");
  const [dobFilterMode, setDobFilterMode] = useState<DateFilterMode>("=");
  const [joinedFilterEnd, setJoinedFilterEnd] = useState("");
  const [dobFilterEnd, setDobFilterEnd] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [importOpen, setImportOpen] = useState(false);
  const [addChildOpen, setAddChildOpen] = useState(false);
  const [importMode, setImportMode] = useState<"import" | "single">("import");
  const [membershipDialogOpen, setMembershipDialogOpen] = useState(false);
  const [membershipTarget, setMembershipTarget] = useState<MemberUnified | null>(null);
  // Child members can't go through the user-id payment flow (payment_history.user_id
  // is NOT NULL + FK to users). They use the member-RPC grant dialog instead.
  const [grantTarget, setGrantTarget] = useState<{ id: string; name: string; kids: boolean } | null>(null);
  const [membershipForm, setMembershipForm] = useState({
    plan_id: "",
    amount: 0,
    payment_method: "bank_transfer",
    paid_at: getTodayIso(),
    membership_start_date: getTodayIso(),
    notes: "",
    proof_file: null as File | null,
  });
  const [isSavingMembership, setIsSavingMembership] = useState(false);
  // A failed Record Payment stays in its dialog, the form kept (error recovery).
  const deskPayment = useDeskPayment();
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmAction>(null);
  const [promoteTarget, setPromoteTarget] = useState<MemberUnified | null>(null);
  const [bulkPromoteOpen, setBulkPromoteOpen] = useState(false);
  const [isSavingPromotion, setIsSavingPromotion] = useState(false);
  const [isConfirmingAction, setIsConfirmingAction] = useState(false);

  const fetchUnifiedMembers = async (): Promise<{ members: MemberUnified[]; plans: Plan[] }> => {
    try {
      // Staff and coach accounts are not students - both are left out of the roster. A coach
      // who trains still shows up wherever they actually booked: the Bookings tables and the
      // booker list. Resolved server-side, so a moderator cannot see a deactivated coach here.
      const [usersRes, nonMemberIds, promotionsRes, membershipsRes, plansRes, childrenRes, awaitingRes, incompleteRes, guardianLinksRes] = await Promise.all([
        // Every read here pages past the API's 1 000-row cap.
        fetchAllPagesResult((from, to) => supabase
          .from("users")
          .select("id, full_name, email, phone, gender, date_of_birth, created_at, joined_at, is_legacy_override, profile_photo_url, belt_rank, belt_stripes, is_active, first_time_bjj, declared_belt, residence_area, referral_source, program_interest, weight_kg, height_cm, institution, emergency_contact_name, emergency_contact_phone")
          .order("full_name").order("id").range(from, to)),
        fetchNonMemberAccountIds(),
        fetchAllPagesResult((from, to) => supabase.from("belt_promotions").select("user_id, to_belt, promotion_date, created_at").order("id").range(from, to)),
        fetchAllPagesResult((from, to) => supabase
          .from("user_memberships")
          .select("id, user_id, member_id, plan_id, status, start_date, end_date, bookings_remaining, created_at, category, plan:membership_plans(id, name, plan_type, duration_months, price, target_audience)")
          .order("created_at", { ascending: false }).order("id").range(from, to)),
        supabase
          .from("membership_plans")
          .select("id, slug, name, price, plan_type, duration_months, duration_days, booking_limit, sale_channel, target_audience, is_active, class_access")
          .eq("is_active", true)
          .order("price"),
        // Child members (no login) live only in the members table - append them.
        fetchAllPagesResult((from, to) => supabase
          .from("members")
          .select("id, full_name, gender, date_of_birth, created_at, joined_at, is_legacy_override, profile_photo_url, belt_rank, belt_stripes, is_active, member_type, residence_area, referral_source, program_interest")
          .eq("member_type", "child")
          .order("full_name").order("id").range(from, to)),
        // Open invoices + package requests - "Pending" in the Membership status filter.
        // An RPC because a moderator with the Members grant cannot read invoices.
        fetchAwaitingPayments(),
        // Sign-ups not finished yet (registration_incomplete); an empty map when unreadable.
        fetchIncompleteRegistrations(),
        // Guardian links: "Guardian: <name>" on a child, "N child members" on a guardian. Readable
        // by an admin and a moderator with the Members grant.
        fetchAllPagesResult((from, to) => supabase
          .from("guardian_relationships")
          .select("member_id, guardian_account_id, verification_status")
          .order("id").range(from, to)),
      ]);

      if (usersRes.error) throw usersRes.error;
      if (membershipsRes.error) throw membershipsRes.error;
      if (plansRes.error) throw plansRes.error;

      const allUsers = (usersRes.data || []) as any[];
      const promotions = (promotionsRes.data || []) as any[];
      const allMemberships = (membershipsRes.data || []) as any[];
      const activePlans = (plansRes.data || []) as Plan[];

      // One row per member: an invoice outranks a request (it is further along), then the newest.
      const awaitingByUser = new Map<string, AwaitingPayment>();
      const awaitingByMember = new Map<string, AwaitingPayment>();
      const groups = new Map<string, AwaitingPayment[]>();
      awaitingRes.forEach((row) => {
        const key = row.member_id ? `m:${row.member_id}` : row.user_id ? `u:${row.user_id}` : null;
        if (key) groups.set(key, [...(groups.get(key) ?? []), row]);
      });
      groups.forEach((rows, key) => {
        const best = pickAwaitingPayment(rows);
        if (!best) return;
        const entry = { source: best.source, status: best.status, plan_name: best.plan_name, created_at: best.created_at };
        if (key.startsWith("m:")) awaitingByMember.set(key.slice(2), entry);
        else awaitingByUser.set(key.slice(2), entry);
      });

      // Guardian links both ways. A rejected link is still named on the child (with its chip),
      // but the account is not counted as that child's guardian.
      const nameById = new Map<string, string>(allUsers.map((u) => [u.id, u.full_name || u.email || "Unknown"]));
      const guardiansByChild = new Map<string, NonNullable<MemberUnified["guardians"]>>();
      const childCountByGuardian = new Map<string, number>();
      ((guardianLinksRes.data || []) as { member_id: string; guardian_account_id: string; verification_status: string }[]).forEach((link) => {
        const status = toGuardianLinkStatus(link.verification_status);
        const entry = { accountId: link.guardian_account_id, name: nameById.get(link.guardian_account_id) ?? "Unknown", status };
        guardiansByChild.set(link.member_id, [...(guardiansByChild.get(link.member_id) ?? []), entry]);
        if (status !== "rejected") {
          childCountByGuardian.set(link.guardian_account_id, (childCountByGuardian.get(link.guardian_account_id) ?? 0) + 1);
        }
      });
      const LINK_ORDER: Record<GuardianLinkStatus, number> = { verified: 0, pending: 1, rejected: 2 };
      guardiansByChild.forEach((list) => list.sort((a, b) => LINK_ORDER[a.status] - LINK_ORDER[b.status]));

      const latestPromotionBeltByUser: Record<string, { belt: string; key: string }> = {};
      promotions.forEach((p: any) => {
        const key = String(p.promotion_date || p.created_at || "");
        if (!p.user_id || !p.to_belt || !key) return;
        const existing = latestPromotionBeltByUser[p.user_id];
        if (!existing || key > existing.key) {
          latestPromotionBeltByUser[p.user_id] = {
            belt: String(p.to_belt).toLowerCase(),
            key,
          };
        }
      });

      // Every package per person, newest first. The one shown is the package running today:
      // a renewal paid in advance is its own row and waits for it (see membershipStatus.ts).
      const membershipsByUser = new Map<string, MembershipLite[]>();
      (allMemberships as MembershipLite[]).forEach((m) => {
        if (!m.user_id) return;
        membershipsByUser.set(m.user_id, [...(membershipsByUser.get(m.user_id) ?? []), m]);
      });
      // A person may hold several packages at once (a monthly one and a Visit Pass): the one shown first is
      // the package counted by time, the rest list beside it.
      const membershipView = (rows: MembershipLite[] = []) => {
        const running = runningMemberships(rows);
        const current = running[0] ?? displayMembership(rows);
        return {
          current_membership: current,
          next_membership: upcomingMemberships(rows)[0] ?? null,
          other_running: running.filter((m) => m !== current),
          all_memberships: rows,
        };
      };

      // Unfinished sign-ups, by the rule Ask counts them with (staff and coaches never listed).
      const listedIncomplete = listedIncompleteRegistrations(incompleteRes, nonMemberIds);

      // Exclude all staff (full admins AND moderators/sub-admins) from the member
      // roster - only real students should appear here.
      const nonAdminMembers: MemberUnified[] = allUsers
        .filter((u) => !nonMemberIds.has(u.id))
        .map((u) => {
          const sourceBelt = (u.belt_rank || latestPromotionBeltByUser[u.id]?.belt || null) as string | null;
          return {
            id: u.id,
            full_name: u.full_name || "Unknown",
            email: u.email,
            phone: u.phone || null,
            gender: u.gender || null,
            date_of_birth: u.date_of_birth || null,
            belt_rank: u.belt_rank ? String(u.belt_rank).toLowerCase() : null,
            belt_stripes: u.belt_stripes != null ? Number(u.belt_stripes) : null,
            effective_belt: sourceBelt ? String(sourceBelt).toLowerCase() : null,
            first_time_bjj: typeof u.first_time_bjj === "boolean" ? u.first_time_bjj : null,
            declared_belt: u.declared_belt ? String(u.declared_belt).toLowerCase() : null,
            role: "member",
            is_active: u.is_active ?? null,
            created_at: u.created_at,
            joined_at: u.joined_at ?? u.created_at,
            is_legacy_override: u.is_legacy_override ?? null,
            profile_photo_url: u.profile_photo_url || undefined,
            ...membershipView(membershipsByUser.get(u.id)),
            awaiting_payment: awaitingByUser.get(u.id) ?? null,
            registration_incomplete: listedIncomplete.has(u.id)
              ? { stoppedAt: stoppedAtLabel(u, listedIncomplete.get(u.id)!.signupFor) }
              : null,
            source: "user",
            child_count: childCountByGuardian.get(u.id) ?? 0,
            residence_area: u.residence_area ?? null,
            referral_source: u.referral_source ?? null,
            program_interest: u.program_interest ?? null,
          };
        });

      // Child members (member-only) appended as rows keyed by members.id
      const membershipsByMember = new Map<string, MembershipLite[]>();
      (allMemberships as MembershipLite[]).forEach((m) => {
        if (!m.member_id) return;
        membershipsByMember.set(m.member_id, [...(membershipsByMember.get(m.member_id) ?? []), m]);
      });
      const childMembers: MemberUnified[] = ((childrenRes.data || []) as any[]).map((c) => ({
        id: c.id,
        full_name: c.full_name || "Unknown",
        email: "",
        phone: null,
        gender: c.gender || null,
        date_of_birth: c.date_of_birth || null,
        belt_rank: c.belt_rank ? String(c.belt_rank).toLowerCase() : null,
        belt_stripes: c.belt_stripes != null ? Number(c.belt_stripes) : null,
        effective_belt: c.belt_rank ? String(c.belt_rank).toLowerCase() : null,
        first_time_bjj: null,
        declared_belt: null,
        role: "member",
        is_active: c.is_active ?? null,
        created_at: c.created_at,
        joined_at: c.joined_at ?? c.created_at,
        is_legacy_override: c.is_legacy_override ?? null,
        profile_photo_url: c.profile_photo_url || undefined,
        ...membershipView(membershipsByMember.get(c.id)),
        awaiting_payment: awaitingByMember.get(c.id) ?? null,
        source: "member",
        guardians: guardiansByChild.get(c.id) ?? [],
        residence_area: c.residence_area ?? null,
        referral_source: c.referral_source ?? null,
        program_interest: c.program_interest ?? null,
      }));

      return { members: [...nonAdminMembers, ...childMembers], plans: activePlans };
    } catch (error) {
      console.error("Error fetching members:", error);
      throw error;
    }
  };

  const membersQuery = useQuery({
    queryKey: ["admin", "members"],
    queryFn: fetchUnifiedMembers,
    staleTime: 60_000,
  });
  // `isPending`, not `isLoading`: offline a first load is paused, not fetching, and must still read as loading.
  const { data, isPending: isLoading, error, refetch } = membersQuery;
  const members = data?.members ?? NO_MEMBERS;
  const plans = data?.plans ?? [];

  // Needs attention: what waits on the academy, placed on every
  // member it concerns - a child row by `members.id`, an account row by its account id.
  const { data: attentionItems = NO_ATTENTION } = useMemberAttention();
  const attentionByRow = useMemo(() => {
    const byRow = new Map<string, AttentionItem[]>();
    members.forEach((m) => {
      const items = m.source === "member"
        ? attentionForMember(attentionItems, m.id, null)
        : attentionForMember(attentionItems, null, m.id);
      if (items.length > 0) byRow.set(m.id, items);
    });
    return byRow;
  }, [members, attentionItems]);
  // Members, not items - like every other stat cell, and equal to the filter's count and the rows
  // it shows. A guardian link sits on two rows, so items would read 3 beside "4 results".
  const attentionCount = attentionByRow.size;
  // `?attention=guardian_link`: child rows only, counted as Ask counts them.
  const guardianLinkWaitingRows = useMemo(() => {
    const waiting = membersWithGuardianLinkWaiting(attentionItems);
    return new Set(members.filter((m) => m.source === "member" && waiting.has(m.id)).map((m) => m.id));
  }, [members, attentionItems]);

  // `?attention=belt`: the rows whose belt waits for the academy to verify it - the
  // amber chip on the belt and the filter below. A row id is `users.id` or the child's `members.id`.
  const beltWaitingRows = useMemo(() => {
    const waiting = membersWithBeltWaiting(attentionItems);
    return new Set(members.filter((m) => waiting.has(m.id)).map((m) => m.id));
  }, [members, attentionItems]);

  // Add Child Member: any adult account that finished signing up can be the guardian.
  const guardianOptions = useMemo<GuardianOption[]>(
    () => members
      .filter((m) => m.source === "user" && !m.registration_incomplete && canRegisterIndependently(m.date_of_birth))
      .map((m) => ({ accountId: m.id, name: m.full_name, email: m.email, phone: m.phone }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    [members],
  );

  // A first load that failed is the recovery box below; a Refresh that fails keeps the list on screen and says so.
  useEffect(() => {
    if (error && data) {
      showFailureToast({ title: "Couldn't refresh the members", error, next: FAILURE_NEXT_STALE });
    }
  }, [error, data]);

  const packageOptions = useMemo(() => {
    const seen = new Map<string, string>();
    members.forEach((member) => {
      const plan = member.current_membership?.plan;
      if (plan?.id && plan.name) seen.set(plan.id, plan.name);
    });
    return Array.from(seen.entries()).map(([id, name]) => ({ id, name }));
  }, [members]);

  const filteredMembers = useMemo(() => {
    const qName = nameFilter.trim().toLowerCase();
    const qEmail = emailFilter.trim().toLowerCase();
    const qPhoneDigits = normalizeDigits(phoneFilter);

    const matchedMembers = members.filter((member) => {
      const beltKey = member.effective_belt ? normalizeBelt(member.effective_belt) : "no_belt";
      const packageKey = member.current_membership?.plan_id || "no_package";
      const ageStage = getAgeStage(member.date_of_birth);
      const membershipStatus = getMembershipLifecycleStatus(member.current_membership);
      const membershipStart = member.current_membership?.start_date?.slice(0, 10) || "";
      const membershipEnd = member.current_membership?.end_date?.slice(0, 10) || "";
      const joinedDate = (member.joined_at || member.created_at)?.slice(0, 10) || "";
      const dobDate = member.date_of_birth?.slice(0, 10) || "";

      const matchesName = !qName || member.full_name.toLowerCase().includes(qName);
      const matchesEmail = !qEmail || member.email.toLowerCase().includes(qEmail);
      const matchesPhone = !qPhoneDigits || normalizeDigits(member.phone).includes(qPhoneDigits);
      const matchesBelt = beltFilter === "all"
        ? true
        : beltFilter === "coral"
          ? Boolean(member.effective_belt?.toLowerCase().match(/coral|red/))
          : beltKey === beltFilter && (beltStripeFilter === null || (member.belt_stripes ?? 0) === beltStripeFilter);
      const matchesPackage = packageFilter === "all" || packageKey === packageFilter;
      const matchesAgeGroup = ageGroupFilter === "all" || ageStage === ageGroupFilter;
      // "Pending" = waiting on a payment, beside the current membership's own status
      // (a member renewing while their plan runs is Active and Pending at once).
      const matchesMembershipStatus = membershipStatusFilter === "all"
        || (membershipStatusFilter === "pending" ? Boolean(member.awaiting_payment) : membershipStatus === membershipStatusFilter);
      const matchesMembershipStart = !membershipStartFilter || (membershipStart && membershipStart >= membershipStartFilter);
      const matchesMembershipEnd = !membershipEndFilter || (membershipEnd && membershipEnd <= membershipEndFilter);
      const matchesJoined = !joinedFilter
        ? true
        : joinedFilterMode === "=" ? joinedDate === joinedFilter
        : joinedFilterMode === "<" ? joinedDate < joinedFilter
        : joinedFilterMode === ">" ? joinedDate > joinedFilter
        : joinedDate >= joinedFilter && (!joinedFilterEnd || joinedDate <= joinedFilterEnd);

      const matchesDob = !dobFilter
        ? true
        : dobFilterMode === "=" ? dobDate === dobFilter
        : dobFilterMode === "<" ? dobDate < dobFilter
        : dobFilterMode === ">" ? dobDate > dobFilter
        : dobDate >= dobFilter && (!dobFilterEnd || dobDate <= dobFilterEnd);

      const matchesGender = genderFilter === "all" || (member.gender || "").toLowerCase() === genderFilter;
      const memberLegacy = isLegacyMember(member.joined_at || member.created_at, goLiveDate, member.is_legacy_override);
      const matchesLegacy = legacyFilter === "all" || (legacyFilter === "legacy" ? memberLegacy : !memberLegacy);
      const matchesArea = !areaFilter
        || (areaFilter === "none" ? !member.residence_area : residenceAreaForm(member.residence_area).residence_area === areaFilter);
      const matchesReferral = !referralFilter
        || (referralFilter === "none" ? !member.referral_source : parseReferral(member.referral_source).channel === referralFilter);
      const matchesProgram = programFilter === "all" || (programFilter === "none" ? !member.program_interest : member.program_interest === programFilter);
      const matchesRegistration = registrationFilter === "incomplete"
        ? !!member.registration_incomplete
        : registrationFilter === "not_ready"
          ? !member.registration_incomplete && (notReadyIds.has(member.id) || !trainingKnown)
          : !member.registration_incomplete;
      const matchesFamily = familyFilter === "all"
        || (familyFilter === "children" ? member.source === "member" : (member.child_count ?? 0) > 0);
      const matchesAttention = attentionFilter === "all"
        || (attentionFilter === "yes" ? attentionByRow.has(member.id)
          : attentionFilter === "belt" ? beltWaitingRows.has(member.id)
          : guardianLinkWaitingRows.has(member.id));

      return (
        matchesRegistration &&
        matchesName &&
        matchesEmail &&
        matchesPhone &&
        matchesBelt &&
        matchesPackage &&
        matchesAgeGroup &&
        matchesMembershipStatus &&
        matchesMembershipStart &&
        matchesMembershipEnd &&
        matchesJoined &&
        matchesDob &&
        matchesGender &&
        matchesLegacy &&
        matchesArea &&
        matchesReferral &&
        matchesProgram &&
        matchesFamily &&
        matchesAttention
      );
    });

    return matchedMembers.sort((a, b) => {
      let aVal: string | number = "";
      let bVal: string | number = "";
      switch (sortColumn) {
        case "full_name":
          aVal = a.full_name.toLowerCase();
          bVal = b.full_name.toLowerCase();
          break;
        case "created_at":
          aVal = a.joined_at || a.created_at || "";
          bVal = b.joined_at || b.created_at || "";
          break;
        case "date_of_birth":
          aVal = a.date_of_birth || "";
          bVal = b.date_of_birth || "";
          break;
        case "phone":
          aVal = a.phone || "";
          bVal = b.phone || "";
          break;
        case "email":
          aVal = a.email.toLowerCase();
          bVal = b.email.toLowerCase();
          break;
        case "gender":
          aVal = (a.gender || "").toLowerCase();
          bVal = (b.gender || "").toLowerCase();
          break;
        case "belt_rank": {
          aVal = beltSortKey(a.effective_belt, a.belt_stripes);
          bVal = beltSortKey(b.effective_belt, b.belt_stripes);
          break;
        }
        case "residence_area":
          aVal = (normalizeResidenceArea(a.residence_area) || "").toLowerCase();
          bVal = (normalizeResidenceArea(b.residence_area) || "").toLowerCase();
          break;
        case "plan_name":
          aVal = a.current_membership?.plan?.name?.toLowerCase() || "";
          bVal = b.current_membership?.plan?.name?.toLowerCase() || "";
          break;
        case "membership_start":
          aVal = a.current_membership?.start_date || "";
          bVal = b.current_membership?.start_date || "";
          break;
        case "membership_end":
          aVal = a.current_membership?.end_date || "";
          bVal = b.current_membership?.end_date || "";
          break;
        default:
          return 0;
      }
      if (aVal < bVal) return sortDirection === "asc" ? -1 : 1;
      if (aVal > bVal) return sortDirection === "asc" ? 1 : -1;
      return 0;
    });
  }, [
    members,
    nameFilter,
    emailFilter,
    phoneFilter,
    genderFilter,
    beltFilter,
    beltStripeFilter,
    packageFilter,
    ageGroupFilter,
    membershipStatusFilter,
    sortColumn,
    sortDirection,
    membershipStartFilter,
    membershipEndFilter,
    joinedFilter,
    joinedFilterMode,
    joinedFilterEnd,
    dobFilter,
    dobFilterMode,
    dobFilterEnd,
    legacyFilter,
    registrationFilter,
    notReadyIds,
    trainingKnown,
    areaFilter,
    referralFilter,
    programFilter,
    familyFilter,
    attentionFilter,
    attentionByRow,
    guardianLinkWaitingRows,
    beltWaitingRows,
    goLiveDate,
  ]);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    rowsPerPage,
    nameFilter,
    phoneFilter,
    emailFilter,
    genderFilter,
    beltFilter,
    beltStripeFilter,
    packageFilter,
    ageGroupFilter,
    membershipStatusFilter,
    sortColumn,
    sortDirection,
    membershipStartFilter,
    membershipEndFilter,
    joinedFilter,
    joinedFilterMode,
    joinedFilterEnd,
    dobFilter,
    dobFilterMode,
    dobFilterEnd,
    legacyFilter,
    registrationFilter,
    areaFilter,
    referralFilter,
    programFilter,
    familyFilter,
    attentionFilter,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredMembers.length / rowsPerPage));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const pageStartIndex = (safeCurrentPage - 1) * rowsPerPage;
  const pageEndIndexExclusive = pageStartIndex + rowsPerPage;
  const pagedMembers = filteredMembers.slice(pageStartIndex, pageEndIndexExclusive);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const getAgeStageInfo = (member: MemberUnified) => {
    const stage = getAgeStage(member.date_of_birth);
    const age = getAgeFromDob(member.date_of_birth);

    if (stage === "adults") {
      return {
        label: age === null ? "Adults" : `Adults (${age})`,
        className: AUDIENCE_TAG_CLASS.adults,
      };
    }
    if (stage === "kids") {
      return {
        label: age === null ? "Kids" : `Kids (${age})`,
        className: AUDIENCE_TAG_CLASS.kids,
      };
    }
    return {
      label: "Unknown age",
      className: AUDIENCE_TAG_CLASS.unknown,
    };
  };

  const selectedMembers = useMemo(
    () => members.filter((member) => selectedIds.includes(member.id)),
    [members, selectedIds],
  );

  const toggleSelectMember = (memberId: string, checked: boolean) => {
    setSelectedIds((prev) => {
      if (checked) return [...new Set([...prev, memberId])];
      return prev.filter((id) => id !== memberId);
    });
  };

  const toggleSelectAllFiltered = (checked: boolean) => {
    if (!checked) {
      setSelectedIds((prev) => prev.filter((id) => !filteredMembers.some((m) => m.id === id)));
      return;
    }
    const filteredIds = filteredMembers.map((member) => member.id);
    setSelectedIds((prev) => [...new Set([...prev, ...filteredIds])]);
  };

  const logMemberActivity = (
    memberId: string,
    action: string,
    entityType: string,
    entityId: string,
    before: Record<string, unknown> | null,
    after: Record<string, unknown> | null,
    message: string,
  ) =>
    writeMemberActivity({
      userId: memberId,
      action,
      entityType,
      entityId,
      before,
      after,
      message,
      actorId: user?.id || null,
    });

  // Everyone advances within their own belt division: kids white→grey→…→green, adults
  // white→blue→purple→brown→black. A member-source row is a child member (< 18): placed
  // by age like an account, since a 16–17-year-old child wears adult belts; kids only
  // when the age is unknown. Never one combined order: it would send an adult white belt to grey.
  const nextBeltFor = (member: MemberUnified) =>
    getNextBeltRankInDivision(
      member.effective_belt,
      member.belt_stripes,
      member.source === "member"
        ? beltDivisionForMemberType("child", member.date_of_birth)
        : beltDivisionForAge(member.date_of_birth),
      getAgeFromDob(member.date_of_birth),
    );

  const promoteSingleMember = (member: MemberUnified) => setPromoteTarget(member);

  const beltTargetOf = (member: MemberUnified) => ({
    id: member.id,
    source: member.source === "member" ? ("member" as const) : ("user" as const),
    fullName: member.full_name,
  });

  const executeSinglePromotion = async (
    member: MemberUnified,
    value: { belt_rank: string; belt_stripes: number; date: string },
  ) => {
    const failTitle = `Couldn't update the belt of ${member.full_name || "this member"}`;
    if (refusedOffline(failTitle)) return;
    setIsSavingPromotion(true);
    try {
      // One database function: a refusal saved neither the belt nor its history row.
      const result = await saveBeltChange({
        target: beltTargetOf(member),
        from: { belt_rank: member.effective_belt, belt_stripes: member.belt_stripes },
        to: { belt_rank: value.belt_rank, belt_stripes: value.belt_stripes },
        date: value.date,
        notes: "Unified page promotion",
        actorId: user?.id || null,
        verify: beltWaitingRows.has(member.id),
      });
      if (!result.success) {
        showFailureToast({ title: failTitle, error: failureOf(result as { error?: string; cause?: unknown }), unchanged: "The belt is as it was." });
        return;
      }
      const toLabel = beltDisplayLabel(value.belt_rank, value.belt_stripes);
      toast({
        title: result.kind === "verified" ? "Belt verified" : result.kind === "correction" ? "Belt corrected" : "Promotion saved",
        description: result.kind === "verified"
          ? `${member.full_name}'s ${toLabel} is confirmed.`
          : result.kind === "correction"
            ? `${member.full_name}'s belt is now ${toLabel}.`
            : `${member.full_name} promoted to ${toLabel}.`,
      });
      setPromoteTarget(null);
      await refetch();
    } finally {
      setIsSavingPromotion(false);
    }
  };

  const bulkPromoteSelected = () => {
    if (selectedMembers.length === 0) {
      toast({ title: "Info", description: "Select members to promote.", tone: "info" });
      return;
    }
    setBulkPromoteOpen(true);
  };

  const executeBulkPromotion = async (membersToPromote: MemberUnified[], date: string) => {
    if (refusedOffline("Couldn't promote the selected members")) return;
    setIsSavingPromotion(true);
    let successCount = 0;
    let skippedCount = 0;
    let failedCount = 0;

    for (const member of membersToPromote) {
      const next = nextBeltFor(member);
      if (!next) {
        skippedCount += 1;
        continue;
      }
      const result = await saveBeltChange({
        target: beltTargetOf(member),
        from: { belt_rank: member.effective_belt, belt_stripes: member.belt_stripes },
        to: next,
        date,
        notes: "Unified page bulk promotion",
        actorId: user?.id || null,
        bulk: true,
      });
      if (result.success) successCount += 1;
      else failedCount += 1;
    }

    setIsSavingPromotion(false);
    setBulkPromoteOpen(false);
    setSelectedIds([]);
    await refetch();
    toast({
      title: "Bulk promote completed",
      description: `Success: ${successCount}. Skipped: ${skippedCount}.${failedCount > 0 ? ` Failed: ${failedCount}.` : ""}`,
      ...(failedCount > 0 ? { variant: "destructive" as const } : {}),
    });
  };

  // Update Membership Status offers only the packages for the member's age
  // (admin_record_payment refuses any other).
  const paymentPlansFor = (dob: string | null | undefined) =>
    plans.filter((p) => isDeskPayable(p) && planFitsAudience(p, audienceForDob(dob).audience));
  const membershipAudience = audienceForDob(membershipTarget?.date_of_birth);
  const membershipPlans = paymentPlansFor(membershipTarget?.date_of_birth);

  const openMembershipDialog = (member: MemberUnified) => {
    const firstPlan = paymentPlansFor(member.date_of_birth)[0];
    const today = getTodayIso();
    // A member who is still covered - by the running
    // package or one already queued - starts the day after the last one ends; anyone else
    // starts today. No confirmation step.
    const defaultStartDate = nextMembershipStartDateFor(member.all_memberships ?? []);

    setMembershipTarget(member);
    // A member's last unsettled attempt is kept on purpose: the next try checks it first (useDeskPayment).
    deskPayment.clearFailure();
    setMembershipForm({
      plan_id: firstPlan?.id || "",
      amount: firstPlan?.price || 0,
      payment_method: "bank_transfer",
      paid_at: today,
      membership_start_date: defaultStartDate,
      notes: "",
      proof_file: null,
    });

    setMembershipDialogOpen(true);
  };

  const submitMembershipPayment = () => {
    if (!membershipTarget) return;

    if (!membershipForm.plan_id || !membershipForm.amount) {
      toast({ title: "Error", description: "Plan and amount are required.", variant: "destructive" });
      return;
    }

    if (!membershipForm.proof_file) {
      toast({ title: "Error", description: "Payment proof is required.", variant: "destructive" });
      return;
    }

    const selectedPlan = plans.find((plan) => plan.id === membershipForm.plan_id);
    if (!selectedPlan) {
      toast({ title: "Error", description: "Selected plan not found.", variant: "destructive" });
      return;
    }

    setPendingConfirm({ type: "membership-payment", member: membershipTarget, plan: selectedPlan });
  };

  const executeMembershipPayment = async (targetMember: MemberUnified, selectedPlan: Plan) => {
    setIsSavingMembership(true);
    const beforeMembership = targetMember.current_membership
      ? {
          plan_id: targetMember.current_membership.plan_id,
          plan_name: targetMember.current_membership.plan?.name || null,
          status: targetMember.current_membership.status,
          start_date: targetMember.current_membership.start_date,
          end_date: targetMember.current_membership.end_date,
        }
      : null;

    try {
      const result = await deskPayment.record({
        userId: targetMember.id,
        userName: targetMember.full_name,
        planId: membershipForm.plan_id,
        amount: membershipForm.amount,
        paymentMethod: membershipForm.payment_method,
        paidAt: membershipForm.paid_at,
        membershipStartDate: membershipForm.membership_start_date,
        notes: membershipForm.notes,
        proofFile: membershipForm.proof_file,
        processedBy: user?.id || null,
        plans,
      });
      if (result.status !== "done") {
        void refetch(); // not awaited: offline, a refetch waits for the connection
        return;
      }

      const { data: latestMembership } = await supabase
        .from("user_memberships")
        .select("id, user_id, plan_id, status, start_date, end_date, created_at, plan:membership_plans(name)")
        .eq("user_id", targetMember.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      await logMemberActivity(
        targetMember.id,
        "membership_status_updated",
        "user_memberships",
        latestMembership?.id || targetMember.id,
        beforeMembership,
        {
          plan_id: latestMembership?.plan_id || membershipForm.plan_id,
          plan_name: (latestMembership as any)?.plan?.name || selectedPlan.name,
          status: latestMembership?.status || "active",
          start_date: latestMembership?.start_date || membershipForm.paid_at,
          end_date: latestMembership?.end_date || null,
        },
        beforeMembership
          ? `${targetMember.full_name} membership status has been updated`
          : `${targetMember.full_name} membership status has been set for the first time`,
      );

      // A Visit Pass says what it gave: "2 credits · valid until Dec 2, 2026".
      const given = visitPassResultLine(selectedPlan, membershipForm.membership_start_date);
      toast({
        title: "Payment recorded",
        description: withRecoveredNote(
          given
            ? `${selectedPlan.name} for ${targetMember.full_name}: ${given}.`
            : beforeMembership
              ? `Membership renewed for ${targetMember.full_name}.`
              : `New membership activated for ${targetMember.full_name}.`,
          result.recovered,
        ),
      });
      setMembershipDialogOpen(false);
      setMembershipTarget(null);
      await refetch();
    } finally {
      setIsSavingMembership(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!pendingConfirm) return;
    setIsConfirmingAction(true);
    try {
      if (pendingConfirm.type === "membership-payment") {
        await executeMembershipPayment(pendingConfirm.member, pendingConfirm.plan);
      }
      setPendingConfirm(null);
    } finally {
      setIsConfirmingAction(false);
    }
  };

  // Title is rendered two-tone (muted verb + solid noun), so the copy is split rather than
  // returned as one string.
  const getConfirmDialogCopy = () => {
    if (!pendingConfirm) {
      return {
        verb: "CONFIRM",
        noun: "ACTION",
        description: "Please confirm this action.",
        confirmLabel: "Confirm",
      };
    }

    return {
      verb: "UPDATE",
      noun: "MEMBERSHIP STATUS",
      description: `Record the payment and set ${pendingConfirm.member.full_name}'s membership to ${pendingConfirm.plan.name}, starting ${formatDate(membershipForm.membership_start_date)}?`,
      confirmLabel: "Update Status",
    };
  };

  const confirmCopy = getConfirmDialogCopy();

  const activeFilterCount =
    (nameFilter ? 1 : 0) +
    (phoneFilter ? 1 : 0) +
    (emailFilter ? 1 : 0) +
    (genderFilter !== "all" ? 1 : 0) +
    (beltFilter !== "all" ? 1 : 0) +
    (beltStripeFilter !== null ? 1 : 0) +
    (packageFilter !== "all" ? 1 : 0) +
    (ageGroupFilter !== "all" ? 1 : 0) +
    (membershipStatusFilter !== "all" ? 1 : 0) +
    (membershipStartFilter ? 1 : 0) +
    (membershipEndFilter ? 1 : 0) +
    (joinedFilter ? 1 : 0) +
    (legacyFilter !== "all" ? 1 : 0) +
    (registrationFilter !== "complete" ? 1 : 0) +
    (areaFilter ? 1 : 0) +
    (referralFilter ? 1 : 0) +
    (programFilter !== "all" ? 1 : 0) +
    (familyFilter !== "all" ? 1 : 0) +
    (attentionOnly ? 1 : 0) +
    (dobFilter ? 1 : 0);

  const clearFilters = () => {
    setNameFilter("");
    setPhoneFilter("");
    setEmailFilter("");
    setGenderFilter("all");
    setBeltFilter("all");
    setBeltStripeFilter(null);
    setPackageFilter("all");
    setAgeGroupFilter("all");
    setMembershipStatusFilter("all");
    setMembershipStartFilter("");
    setMembershipEndFilter("");
    setJoinedFilter("");
    setJoinedFilterMode("=");
    setJoinedFilterEnd("");
    setLegacyFilter("all");
    setRegistrationFilter("complete");
    setAreaFilter("");
    setReferralFilter("");
    setProgramFilter("all");
    setFamilyFilter("all");
    setAttentionFilter("all");
    setDobFilter("");
    setDobFilterMode("=");
    setDobFilterEnd("");
  };

  const exportMembers = (format: ReportFileFormat) => {
    if (filteredMembers.length === 0) return;
    const today = todayJakartaYmd();
    // Full, unmasked email + phone go into the export (table view masks them).
    return downloadReport(
      {
        title: "Members",
        period: { from: today, to: today },
        filters: filteredMembers.length < members.length
          ? [{ label: "Filtered", value: `${filteredMembers.length} of ${members.length} members` }]
          : [],
        tables: [{
          title: "Members",
          columns: [
            { key: "name", label: "Name" },
            { key: "email", label: "Email" },
            { key: "phone", label: "Phone", type: "phone" },
            { key: "gender", label: "Gender" },
            { key: "dob", label: "Date of birth", type: "date" },
            { key: "ageGroup", label: "Age group" },
            { key: "guardian", label: "Guardian" },
            { key: "belt", label: "Belt" },
            { key: "package", label: "Package" },
            { key: "area", label: "Area" },
            { key: "status", label: "Membership" },
            { key: "awaiting", label: "Waiting on payment" },
            { key: "start", label: "Membership start", type: "date" },
            { key: "end", label: "Membership end", type: "date" },
            { key: "joined", label: "Member since", type: "date" },
          ],
          rows: filteredMembers.map((m) => ({
            name: m.full_name,
            email: m.email,
            phone: m.phone,
            gender: m.gender ? m.gender.charAt(0).toUpperCase() + m.gender.slice(1) : "",
            dob: m.date_of_birth,
            ageGroup: getAgeStage(m.date_of_birth),
            guardian: (m.guardians ?? [])
              .map((g) => (g.status === "verified" ? g.name : `${g.name} (${guardianLinkStatusMeta(g.status).label})`))
              .join(", "),
            belt: m.effective_belt ? beltCompactLabel(m.effective_belt, m.belt_stripes ?? 0) : "No belt",
            package: m.current_membership?.plan?.name,
            area: normalizeResidenceArea(m.residence_area),
            status: membershipStatusMeta(getMembershipLifecycleStatus(m.current_membership ?? null, today)).label,
            awaiting: m.awaiting_payment ? `${m.awaiting_payment.plan_name} — ${awaitingPaymentLabel(m.awaiting_payment)}` : "",
            start: m.current_membership?.start_date?.slice(0, 10),
            end: m.current_membership?.end_date?.slice(0, 10),
            joined: (m.joined_at || m.created_at)?.slice(0, 10),
          })),
        }],
      },
      format,
      reportFileName("members", { from: today, to: today }, format),
    );
  };

  const handleSort = (col: string) => {
    if (sortColumn === col) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortColumn(col);
      setSortDirection("asc");
    }
  };

  const sortIcon = (col: string) =>
    sortColumn === col
      ? sortDirection === "asc"
        ? <ArrowUp className="w-2.5 h-2.5 text-accent" />
        : <ArrowDown className="w-2.5 h-2.5 text-accent" />
      : <ChevronsUpDown className="w-2.5 h-2.5 text-muted-foreground/30" />;

  const sortableTh = (col: string, label: string) => (
    <th key={col} className={cn(COLUMN_TH_CLS, "cursor-pointer select-none hover:text-foreground")} onClick={() => handleSort(col)}>
      <span className="inline-flex items-center gap-1">{label} {sortIcon(col)}</span>
    </th>
  );


  const beltCounts = useMemo(() => {
    const counts = new Map<string, number>();
    members.forEach((m) => {
      if (m.effective_belt) {
        const b = normalizeBelt(m.effective_belt);
        counts.set(b, (counts.get(b) ?? 0) + 1);
      }
    });
    return counts;
  }, [members]);

  const [activeStat, setActiveStat] = useState<string | null>(null);

  const toggleStat = (key: string) => setActiveStat((prev) => (prev === key ? null : key));

  const ageBreakdown = useMemo(() => ({
    adults:  members.filter((m) => getAgeStage(m.date_of_birth) === "adults").length,
    kids:    members.filter((m) => getAgeStage(m.date_of_birth) === "kids").length,
    unknown: members.filter((m) => getAgeStage(m.date_of_birth) === "unknown").length,
  }), [members]);

  const genderBreakdown = useMemo(() => ({
    male:    members.filter((m) => m.gender === "male").length,
    female:  members.filter((m) => m.gender === "female").length,
    unknown: members.filter((m) => !m.gender).length,
  }), [members]);

  // Keyed by plan id, so a double-click can filter the list by that package.
  const packageBreakdown = useMemo(() => {
    const counts = new Map<string, { name: string; count: number }>();
    members.forEach((m) => {
      if (getMembershipLifecycleStatus(m.current_membership) === "active") {
        const id = m.current_membership?.plan_id || "";
        const prev = counts.get(id);
        counts.set(id, { name: m.current_membership?.plan?.name ?? "Unknown", count: (prev?.count ?? 0) + 1 });
      }
    });
    return counts;
  }, [members]);

  /**
   * Double-click a number → the table shows those members (the breakdown underneath stays
   * open); double-click it again → that filter is cleared. A single click still only opens
   * or closes the breakdown - the two clicks of a double-click cancel each other out.
   */
  const filterFromStat = ({ isOn, apply, clear, label, openStat }: {
    isOn: boolean; apply: () => void; clear: () => void; label: string; openStat?: string;
  }) => {
    if (isOn) {
      clear();
      toast({ title: "Filter cleared", description: `No longer showing only ${label}.`, tone: "info" });
      return;
    }
    apply();
    if (openStat) setActiveStat(openStat);
    toast({ title: `Showing ${label}`, description: "Double-click the number again to clear this filter.", tone: "info" });
  };
  const STAT_HINT = "Click: breakdown · Double-click: filter the list";
  const FILTER_HINT = "Double-click: filter the list";

  const stripeDistribution = useMemo(() => {
    const isBelt = activeStat && !["total", "active"].includes(activeStat);
    if (!isBelt) return null;
    const dist = new Map<number, number>();
    members.forEach((m) => {
      if (m.effective_belt && normalizeBelt(m.effective_belt) === activeStat) {
        const s = m.belt_stripes ?? 0;
        dist.set(s, (dist.get(s) ?? 0) + 1);
      }
    });
    return dist;
  }, [members, activeStat]);

  const dynamicStats = useMemo(() => {
    const activeMembershipCount = members.filter((m) => getMembershipLifecycleStatus(m.current_membership) === "active").length;
    const base = [
      {
        label: "TOTAL MEMBERS",
        value: members.length,
        onClick: () => toggleStat("total"),
        onDoubleClick: () => {
          clearFilters();
          setActiveStat("total");
          toast({ title: "Showing all members", description: "Every filter on the list was cleared.", tone: "info" });
        },
        isActive: activeStat === "total",
        title: "Click: breakdown · Double-click: clear every filter",
      },
      {
        label: "ACTIVE MEMBERSHIPS",
        value: activeMembershipCount,
        tone: "success" as const,
        onClick: () => toggleStat("active"),
        onDoubleClick: () => filterFromStat({
          isOn: membershipStatusFilter === "active" && packageFilter === "all",
          apply: () => { setMembershipStatusFilter("active"); setPackageFilter("all"); },
          clear: () => setMembershipStatusFilter("all"),
          label: "members with an active membership",
          openStat: "active",
        }),
        isActive: activeStat === "active",
        isFiltered: membershipStatusFilter === "active" && packageFilter === "all",
        title: STAT_HINT,
      },
      {
        // Members with at least one item - the guardian and the child of one link are two.
        label: "NEEDS ATTENTION",
        value: attentionCount,
        tone: "warning" as const,
        onDoubleClick: () => filterFromStat({
          isOn: attentionFilter === "yes",
          apply: () => setAttentionFilter("yes"),
          clear: () => setAttentionFilter("all"),
          label: "members who need attention",
        }),
        isFiltered: attentionFilter === "yes",
        title: FILTER_HINT,
      },
    ];
    const beltStats = BELT_COLOR_ORDER
      .filter((belt) => beltCounts.has(belt))
      .map((belt) => ({
        label: (
          <span className="flex items-center gap-1.5">
            <BeltStatIcon belt={belt} />
            {beltName(belt).toUpperCase()} BELT
          </span>
        ),
        value: beltCounts.get(belt) ?? 0,
        valueClass: beltValueClass(belt),
        onClick: () => toggleStat(belt),
        onDoubleClick: () => filterFromStat({
          isOn: beltFilter === belt && beltStripeFilter === null,
          apply: () => { setBeltFilter(belt); setBeltStripeFilter(null); },
          clear: () => { setBeltFilter("all"); setBeltStripeFilter(null); },
          label: `${beltName(belt)} belt members`,
          openStat: belt,
        }),
        isActive: activeStat === belt,
        isFiltered: beltFilter === belt && beltStripeFilter === null,
        title: STAT_HINT,
      }));
    return [...base, ...beltStats];
  }, [members, beltCounts, activeStat, membershipStatusFilter, packageFilter, beltFilter, beltStripeFilter, attentionCount, attentionFilter]);

  const detailActionClass = "h-8 min-w-0 px-2 text-xs font-medium whitespace-nowrap rounded-md border border-transparent bg-transparent text-muted-foreground hover:text-accent hover:bg-accent/10 transition-all duration-150";
  const renewActionClass = "h-8 min-w-0 px-2 text-xs font-medium whitespace-nowrap rounded-md border border-accent bg-accent text-background hover:bg-accent/90 hover:text-background hover:border-accent";
  const promoteActionClass = "h-8 min-w-0 px-2 text-xs font-medium whitespace-nowrap rounded-md border border-border bg-card text-foreground hover:bg-muted hover:text-foreground hover:border-accent/50";

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="UNIFIED MEMBER OPS"
        subtitle="Find members once, then update membership status or promote belt from one place."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <span data-help="members-export" className="inline-flex">
              <ExportButton formats={REPORT_FILE_FORMATS} onExport={exportMembers} disabled={filteredMembers.length === 0} ariaLabel="Export members" />
            </span>
            <button
              type="button"
              data-help="members-refresh"
              onClick={() => void refetch()}
              disabled={isLoading}
              className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none"
              aria-label="Refresh"
            >
              <RefreshCw className={`w-4 h-4 text-foreground${isLoading ? " animate-spin" : ""}`} />
            </button>
            {/* A child member has no login, so a moderator with the Members grant may add one
                (admin_add_child checks the grant); the link starts Verified. */}
            <button
              type="button"
              data-help="members-add-child"
              onClick={() => setAddChildOpen(true)}
              className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors flex items-center gap-2"
            >
              <UserPlus className="w-4 h-4" /> Add Child Member
            </button>
            {/* Creating a login is admin-only (bulk-import-members refuses a moderator),
                so a moderator holding the Members grant does not get the buttons - the
                same rule as Add Coach. */}
            {isAdmin && (
              <>
                <button
                  type="button"
                  data-help="members-import"
                  onClick={() => { setImportMode("import"); setImportOpen(true); }}
                  className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors flex items-center gap-2"
                >
                  <Upload className="w-4 h-4" /> Import Legacy Members
                </button>
                <button
                  type="button"
                  data-help="members-add"
                  onClick={() => { setImportMode("single"); setImportOpen(true); }}
                  className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2"
                >
                  <span className="text-xl leading-none">+</span>Add Member
                </button>
              </>
            )}
          </div>
        }
      />

      <MemberImportDialog
        mode={importMode}
        open={importOpen}
        onClose={() => setImportOpen(false)}
        // Stay open on the result screen: it holds the temporary passwords, shown only once.
        onImported={() => void refetch()}
        goLiveDate={goLiveDate}
      />

      <AddChildDialog open={addChildOpen} onOpenChange={setAddChildOpen} guardianOptions={guardianOptions} />

      <UnguardedMinorsBanner />

      {registrationFilter === "not_ready" && trainingQ.isError && (
        <AdminLoadFailed title="Couldn't load who is not ready to train" queries={[trainingQ]} safety="Nothing was changed. The list below is not filtered until this loads." />
      )}

      {/* A failed first load is a recovery box, never "0 members" and an empty table. */}
      {loadFailed(membersQuery) ? (
        <AdminLoadFailed title="Couldn't load the members" queries={[membersQuery]} />
      ) : (<>
      <div data-help="members-stats">
        <StatBar stats={dynamicStats} />
      </div>

      {activeStat === "total" && (
        <StatBar stats={[
          ...[
            { key: "adults", label: `ADULTS (${ADULT_MIN_AGE}+)`, value: ageBreakdown.adults, what: "adult members" },
            { key: "kids", label: `KIDS (under ${ADULT_MIN_AGE})`, value: ageBreakdown.kids, what: "kids" },
            ...(ageBreakdown.unknown > 0 ? [{ key: "unknown", label: "NOT DEFINED", value: ageBreakdown.unknown, valueClass: "text-muted-foreground", what: "members with no date of birth" }] : []),
          ].map(({ key, what, ...stat }) => ({
            ...stat,
            onDoubleClick: () => filterFromStat({
              isOn: ageGroupFilter === key,
              apply: () => setAgeGroupFilter(key),
              clear: () => setAgeGroupFilter("all"),
              label: what,
            }),
            isFiltered: ageGroupFilter === key,
            title: FILTER_HINT,
          })),
          ...[
            { key: "male", label: "MALE", value: genderBreakdown.male, what: "male members" },
            { key: "female", label: "FEMALE", value: genderBreakdown.female, what: "female members" },
          ].map(({ key, what, ...stat }) => ({
            ...stat,
            onDoubleClick: () => filterFromStat({
              isOn: genderFilter === key,
              apply: () => setGenderFilter(key),
              clear: () => setGenderFilter("all"),
              label: what,
            }),
            isFiltered: genderFilter === key,
            title: FILTER_HINT,
          })),
          // The gender filter has no "not set" option, so this one only counts.
          ...(genderBreakdown.unknown > 0 ? [{ label: "NOT SET", value: genderBreakdown.unknown, valueClass: "text-muted-foreground" }] : []),
        ]} />
      )}

      {activeStat === "active" && packageBreakdown.size > 0 && (
        <StatBar
          stats={Array.from(packageBreakdown.entries()).map(([planId, { name, count }]) => ({
            label: name.toUpperCase(),
            value: count,
            ...(planId ? {
              onDoubleClick: () => filterFromStat({
                isOn: packageFilter === planId,
                apply: () => { setPackageFilter(planId); setMembershipStatusFilter("active"); },
                clear: () => setPackageFilter("all"),
                label: `active members on ${name}`,
              }),
              isFiltered: packageFilter === planId,
              title: FILTER_HINT,
            } : {}),
          }))}
        />
      )}

      {activeStat && !["total", "active"].includes(activeStat) && stripeDistribution && (
        <StatBar
          stats={[0, 1, 2, 3, 4]
            .filter((s) => stripeDistribution.has(s))
            .map((s) => ({
              label: (
                <span className="flex items-center gap-1.5">
                  <BeltStatIcon belt={activeStat} stripes={s} />
                  {s === 0 ? "NO STRIPE" : `${s} STRIPE${s > 1 ? "S" : ""}`}
                </span>
              ),
              value: stripeDistribution.get(s) ?? 0,
              valueClass: beltValueClass(activeStat),
              onDoubleClick: () => filterFromStat({
                isOn: beltFilter === activeStat && beltStripeFilter === s,
                apply: () => { setBeltFilter(activeStat); setBeltStripeFilter(s); },
                clear: () => setBeltStripeFilter(null),
                label: `${activeStat} belts with ${s === 0 ? "no stripe" : `${s} stripe${s > 1 ? "s" : ""}`}`,
              }),
              isFiltered: beltFilter === activeStat && beltStripeFilter === s,
              title: FILTER_HINT,
            }))}
        />
      )}

      {/* One card: the filters that have no column of their own → the table. Every other
          filter sits in the table header, above its column's name. The table keeps its
          natural width and scrolls sideways at every screen size and zoom level, so the
          columns never squeeze and nothing is cut off. */}
      <div className="rounded-xl bg-muted/30 overflow-hidden">
        <div className="flex flex-wrap items-end gap-3 p-4">
          <FilterField label="Joined period" className="w-full sm:w-48">
            <Select value={legacyFilter} onValueChange={setLegacyFilter}>
              <SelectTrigger data-help="members-legacy-filter" className={cn(FORM_SELECT_TRIGGER_CLS, "h-8 text-xs", legacyFilter !== "all" && "border-accent bg-accent/5")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All time</SelectItem>
                <SelectItem value="legacy">Legacy (before go-live)</SelectItem>
                <SelectItem value="new">New (since go-live)</SelectItem>
              </SelectContent>
            </Select>
          </FilterField>

          <FilterField label="Registration" className="w-full sm:w-48">
            <Select value={registrationFilter} onValueChange={setRegistrationFilter}>
              <SelectTrigger data-help="members-registration-status-filter" className={cn(FORM_SELECT_TRIGGER_CLS, "h-8 text-xs", registrationFilter !== "complete" && "border-accent bg-accent/5")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="complete">Registered</SelectItem>
                <SelectItem value="incomplete">Registration incomplete</SelectItem>
                <SelectItem value="not_ready">Not ready to train</SelectItem>
              </SelectContent>
            </Select>
          </FilterField>

          <FilterField label="Membership status" className="w-full sm:w-48">
            <Select value={membershipStatusFilter} onValueChange={setMembershipStatusFilter}>
              <SelectTrigger data-help="members-membership-status-filter" className={cn(FORM_SELECT_TRIGGER_CLS, "h-8 text-xs", membershipStatusFilter !== "all" && "border-accent bg-accent/5")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MEMBERSHIP_STATUS_FILTER_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>

          <FilterField label="Needs attention" className="w-full sm:w-48">
            <Select value={attentionFilter} onValueChange={(v) => setAttentionFilter(v as AttentionFilter)}>
              <SelectTrigger data-help="members-attention-filter" className={cn(FORM_SELECT_TRIGGER_CLS, "h-8 text-xs", attentionOnly && "border-accent bg-accent/5")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Everyone</SelectItem>
                <SelectItem value="yes">Needs attention ({attentionByRow.size})</SelectItem>
                <SelectItem value="guardian_link">Guardian link to verify ({guardianLinkWaitingRows.size})</SelectItem>
                <SelectItem value="belt">Belt waiting for verification ({beltWaitingRows.size})</SelectItem>
              </SelectContent>
            </Select>
          </FilterField>

          <FilterField label="Family" className="w-full sm:w-48">
            <Select value={familyFilter} onValueChange={(v) => setFamilyFilter(v as FamilyFilter)}>
              <SelectTrigger data-help="members-family-filter" className={cn(FORM_SELECT_TRIGGER_CLS, "h-8 text-xs", familyFilter !== "all" && "border-accent bg-accent/5")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Everyone</SelectItem>
                <SelectItem value="children">Child members ({members.filter((m) => m.source === "member").length})</SelectItem>
                <SelectItem value="guardians">Guardians ({members.filter((m) => (m.child_count ?? 0) > 0).length})</SelectItem>
              </SelectContent>
            </Select>
          </FilterField>

          {/* The studio's registration form answers. */}
          <div data-help="members-registration-filters" className="flex w-full flex-wrap items-end gap-3 sm:w-auto">
            <FilterField label="Heard about us" className="w-full sm:w-48">
              <Select value={referralFilter || "any"} onValueChange={(v) => setReferralFilter(v === "any" ? "" : v)}>
                <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "h-8 text-xs", referralFilter && "border-accent bg-accent/5")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Any way they heard</SelectItem>
                  {REFERRAL_CHANNELS.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                  <SelectItem value="none">Not filled in</SelectItem>
                </SelectContent>
              </Select>
            </FilterField>

            <FilterField label="Registered for" className="w-full sm:w-48">
              <Select value={programFilter} onValueChange={setProgramFilter}>
                <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "h-8 text-xs", programFilter !== "all" && "border-accent bg-accent/5")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Any registered class</SelectItem>
                  {programOptions(liveClasses).map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                  <SelectItem value="none">Not filled in</SelectItem>
                </SelectContent>
              </Select>
            </FilterField>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <span className="text-xs text-muted-foreground tabular-nums mr-1">{filteredMembers.length} results</span>
            <button
              type="button"
              data-help="members-reset"
              onClick={clearFilters}
              disabled={activeFilterCount === 0}
              className="h-8 rounded-xl bg-card border border-border px-3 text-xs font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 disabled:pointer-events-none"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
            </button>
            <button
              type="button"
              data-help="members-bulk-promote"
              onClick={bulkPromoteSelected}
              disabled={selectedIds.length === 0 || isSavingPromotion}
              className="h-8 rounded-xl bg-accent px-3 text-xs font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40 disabled:pointer-events-none"
            >
              <ArrowUp className="w-3.5 h-3.5" />
              {isSavingPromotion ? "Promoting…" : `Bulk Promote (${selectedIds.length})`}
            </button>
          </div>
        </div>

        <div data-help="members-list" className="border-t border-accent/10 overflow-x-auto">
          <table className="w-full min-w-max">
            <thead className="bg-muted/50">
              {/* Filter row - each control sits above the column it filters. */}
              <tr data-help="members-filters" className="border-b border-accent/10 bg-muted/20">
                <th className={cn(FILTER_TH_CLS, "w-10")} />
                <th className={cn(FILTER_TH_CLS, "min-w-[220px]")}>
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
                    <Input data-help="members-search-name" value={nameFilter} onChange={(e) => setNameFilter(e.target.value)} placeholder="Search name…" aria-label="Search by name" className={cn(FORM_INPUT_CLS, "pl-8 h-8 text-xs", nameFilter && "border-accent bg-accent/5")} />
                  </div>
                </th>
                <th className={cn(FILTER_TH_CLS, "min-w-[210px]")}>
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <Select value={joinedFilterMode} onValueChange={(v) => { const next = v as DateFilterMode; setJoinedFilterMode(next); if (next !== "↔") setJoinedFilterEnd(""); }}>
                        <SelectTrigger data-help="members-joined-filter" aria-label="How to compare the join date" className={cn(FORM_SELECT_TRIGGER_CLS, "h-8 w-14 shrink-0 text-xs px-2", joinedFilter && "border-accent bg-accent/5")}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="=">=</SelectItem>
                          <SelectItem value="<">&lt;</SelectItem>
                          <SelectItem value=">">&gt;</SelectItem>
                          <SelectItem value="↔">↔</SelectItem>
                        </SelectContent>
                      </Select>
                      <div className="min-w-0 flex-1">
                        <DateFilterInput value={joinedFilter} onChange={setJoinedFilter} ariaLabel="Join date" />
                      </div>
                    </div>
                    {joinedFilterMode === "↔" && (
                      <DateFilterInput value={joinedFilterEnd} onChange={setJoinedFilterEnd} ariaLabel="Joined until" placeholder="Until…" />
                    )}
                  </div>
                </th>
                <th className={cn(FILTER_TH_CLS, "min-w-[210px]")}>
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <Select value={dobFilterMode} onValueChange={(v) => { const next = v as DateFilterMode; setDobFilterMode(next); if (next !== "↔") setDobFilterEnd(""); }}>
                        <SelectTrigger aria-label="How to compare the birth date" className={cn(FORM_SELECT_TRIGGER_CLS, "h-8 w-14 shrink-0 text-xs px-2", dobFilter && "border-accent bg-accent/5")}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="=">=</SelectItem>
                          <SelectItem value="<">&lt;</SelectItem>
                          <SelectItem value=">">&gt;</SelectItem>
                          <SelectItem value="↔">↔</SelectItem>
                        </SelectContent>
                      </Select>
                      <div className="min-w-0 flex-1">
                        <DateFilterInput fromYear={BIRTH_YEAR_FROM} value={dobFilter} onChange={setDobFilter} ariaLabel="Date of birth" />
                      </div>
                    </div>
                    {dobFilterMode === "↔" && (
                      <DateFilterInput fromYear={BIRTH_YEAR_FROM} value={dobFilterEnd} onChange={setDobFilterEnd} ariaLabel="Born until" placeholder="Until…" />
                    )}
                  </div>
                </th>
                <th className={cn(FILTER_TH_CLS, "min-w-[140px]")}>
                  <Select value={ageGroupFilter} onValueChange={setAgeGroupFilter}>
                    <SelectTrigger data-help="members-age-filter" className={cn(FORM_SELECT_TRIGGER_CLS, "h-8 text-xs", ageGroupFilter !== "all" && "border-accent bg-accent/5")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All ({members.length})</SelectItem>
                      <SelectItem value="adults">Adults ({ageBreakdown.adults})</SelectItem>
                      <SelectItem value="kids">Kids ({ageBreakdown.kids})</SelectItem>
                      <SelectItem value="unknown">Unknown age ({ageBreakdown.unknown})</SelectItem>
                    </SelectContent>
                  </Select>
                </th>
                <th className={cn(FILTER_TH_CLS, "min-w-[130px]")}>
                  <Select value={genderFilter} onValueChange={setGenderFilter}>
                    <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "h-8 text-xs", genderFilter !== "all" && "border-accent bg-accent/5")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All</SelectItem>
                      <SelectItem value="male">Male</SelectItem>
                      <SelectItem value="female">Female</SelectItem>
                    </SelectContent>
                  </Select>
                </th>
                <th className={cn(FILTER_TH_CLS, "min-w-[170px]")}>
                  <div className="relative">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground pointer-events-none select-none">+62</span>
                    <Input data-help="members-search-phone" value={phoneFilter} onChange={(e) => setPhoneFilter(e.target.value)} placeholder="812…" inputMode="numeric" aria-label="Search by phone" className={cn(FORM_INPUT_CLS, "pl-10 h-8 text-xs", phoneFilter && "border-accent bg-accent/5")} />
                  </div>
                </th>
                <th className={cn(FILTER_TH_CLS, "min-w-[220px]")}>
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
                    <Input data-help="members-search-email" value={emailFilter} onChange={(e) => setEmailFilter(e.target.value)} placeholder="Search email…" aria-label="Search by email" className={cn(FORM_INPUT_CLS, "pl-8 h-8 text-xs", emailFilter && "border-accent bg-accent/5")} />
                  </div>
                </th>
                <th className={cn(FILTER_TH_CLS, "min-w-[170px]")}>
                  <Select value={areaFilter || "any"} onValueChange={(v) => setAreaFilter(v === "any" ? "" : v)}>
                    <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "h-8 text-xs", areaFilter && "border-accent bg-accent/5")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="any">Any area</SelectItem>
                      {RESIDENCE_AREAS.map((a) => <SelectItem key={a.value} value={a.value}>{a.value}</SelectItem>)}
                      <SelectItem value={RESIDENCE_OTHER}>Other area</SelectItem>
                      <SelectItem value="none">Not filled in</SelectItem>
                    </SelectContent>
                  </Select>
                </th>
                <th className={cn(FILTER_TH_CLS, "min-w-[190px]")}>
                  <BeltFilterCell
                    belt={beltFilter}
                    stripe={beltStripeFilter}
                    onBeltChange={setBeltFilter}
                    onStripeChange={setBeltStripeFilter}
                  />
                </th>
                <th className={cn(FILTER_TH_CLS, "min-w-[190px]")}>
                  <Select value={packageFilter} onValueChange={setPackageFilter}>
                    <SelectTrigger data-help="members-package-filter" className={cn(FORM_SELECT_TRIGGER_CLS, "h-8 text-xs", packageFilter !== "all" && "border-accent bg-accent/5")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All packages</SelectItem>
                      <SelectItem value="no_package">No package</SelectItem>
                      {packageOptions.map((p) => (
                        <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </th>
                <th className={cn(FILTER_TH_CLS, "min-w-[160px]")}>
                  <DateFilterInput value={membershipStartFilter} onChange={setMembershipStartFilter} ariaLabel="Membership starts on or after" placeholder="Starts from…" />
                </th>
                <th className={cn(FILTER_TH_CLS, "min-w-[160px]")}>
                  <DateFilterInput value={membershipEndFilter} onChange={setMembershipEndFilter} ariaLabel="Membership ends on or before" placeholder="Ends by…" />
                </th>
                <th className={cn(FILTER_TH_CLS, "min-w-[130px]")} />
              </tr>
              {/* Column names (click to sort). */}
              <tr className="border-b border-accent/20">
                <th className="p-2.5 w-10 font-normal text-left">
                  <Checkbox
                    data-help="members-select-all"
                    aria-label="Select every member the filters show"
                    checked={filteredMembers.length > 0 && filteredMembers.every((m) => selectedIds.includes(m.id))}
                    onCheckedChange={(checked) => toggleSelectAllFiltered(Boolean(checked))}
                  />
                </th>
                {sortableTh("full_name", "Member")}
                {sortableTh("created_at", "Joined")}
                {sortableTh("date_of_birth", "DOB")}
                <th className={COLUMN_TH_CLS}>Age Group</th>
                {sortableTh("gender", "Gender")}
                {sortableTh("phone", "Phone")}
                {sortableTh("email", "Email")}
                {sortableTh("residence_area", "Area")}
                {sortableTh("belt_rank", "Belt")}
                {sortableTh("plan_name", "Package")}
                {sortableTh("membership_start", "Start")}
                {sortableTh("membership_end", "End")}
                <th className={COLUMN_TH_CLS}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {pagedMembers.map((member) => {
                const membershipStatus = getMembershipLifecycleStatus(member.current_membership);
                const isExpiredMembership = membershipStatus === "expired_membership";
                const rowAttention = attentionByRow.get(member.id) ?? [];
                const memberPath = resolveRecord({ type: "member", id: member.id });

                return (
                <tr
                  key={member.id}
                  data-help="members-row"
                  className={cn("group border-b border-accent/10 transition-colors", memberPath && RECORD_ROW_CLS, "hover:bg-accent/10")}
                >
                  {/* The accent bar on the hovered row's left edge (a cell carries it: a row's own box-shadow is not drawn in every browser).
                      `relative z-[1]`: the checkbox and the action buttons sit above the row's link. */}
                  <td className="relative z-[1] p-2.5 align-middle transition-shadow group-hover:shadow-[inset_3px_0_0_hsl(var(--accent))]">
                    <Checkbox checked={selectedIds.includes(member.id)} onCheckedChange={(checked) => toggleSelectMember(member.id, Boolean(checked))} aria-label={`Select ${member.full_name}`} />
                  </td>
                  <td className="p-2.5 align-middle">
                    <div className="flex items-center gap-2">
                      <BeltAvatar imageUrl={member.profile_photo_url || ""} beltRank={(member.effective_belt || undefined) as any} stripes={member.belt_stripes ?? 0} size="sm" name={member.full_name} division={getAgeStage(member.date_of_birth) === "kids" ? "kids" : "adult"} />
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-1.5">
                          <p data-help-private className="font-semibold whitespace-nowrap transition-colors group-hover:text-accent">
                            <RecordRowLink to={{ type: "member", id: member.id }}>{member.full_name}</RecordRowLink>
                          </p>
                          {rowAttention.length > 0 && (
                            // The academy acts next (amber); the items are listed on hover.
                            <StatusChip
                              tone="warning"
                              data-help="members-row-attention"
                              title={rowAttention.map((item) => item.summary).join("\n")}
                              aria-label={`${distinctAttentionCount(rowAttention)} item(s) need attention`}
                              className="relative z-[1] gap-1 px-1.5 text-[10px]"
                            >
                              <CircleAlert className="w-3 h-3" />
                              {distinctAttentionCount(rowAttention)}
                            </StatusChip>
                          )}
                        </div>
                        {(member.guardians ?? []).map((g) => {
                          const meta = guardianLinkStatusMeta(g.status);
                          return (
                            <div key={g.accountId} data-help="members-row-guardian" className="flex items-center gap-1.5 text-[11px] text-muted-foreground whitespace-nowrap">
                              <span>
                                Guardian:{" "}
                                <span data-help-private>
                                  <RecordLink to={{ type: "member", id: g.accountId, tab: "family" }} className="text-foreground">{g.name}</RecordLink>
                                </span>
                              </span>
                              {g.status !== "verified" && (
                                <StatusChip tone={meta.tone} className="w-fit px-1.5 text-[10px]">{meta.label}</StatusChip>
                              )}
                            </div>
                          );
                        })}
                        {(member.child_count ?? 0) > 0 && (
                          <span data-help="members-row-children" className="text-[11px] text-muted-foreground whitespace-nowrap">
                            {member.child_count} child member{member.child_count === 1 ? "" : "s"}
                          </span>
                        )}
                        {member.registration_incomplete && (
                          <div className="flex items-center gap-1.5">
                            {/* The member has to finish it, so it takes the member's tone. */}
                            <StatusChip tone="info" className="w-fit px-1.5 text-[10px]">
                              Registration incomplete · stopped at {member.registration_incomplete.stoppedAt}
                            </StatusChip>
                            <WhatsAppButton phone={member.phone} contactLabel={member.full_name} className="relative z-[1] px-2 py-0.5 text-[11px]"
                              message={followUpMessage("finishRegistration", { name: member.full_name })} />
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="p-2.5 align-middle text-xs whitespace-nowrap">
                    <div className="flex flex-col gap-0.5">
                      <span>{formatDate(member.joined_at || member.created_at)}</span>
                      {isLegacyMember(member.joined_at || member.created_at, goLiveDate, member.is_legacy_override) && (
                        <span className={cn("w-fit text-[10px]", LEGACY_TAG_CLS)}>Legacy</span>
                      )}
                    </div>
                  </td>
                  <td className="p-2.5 align-middle text-xs whitespace-nowrap">{formatDate(member.date_of_birth)}</td>
                  <td className="p-2.5 align-middle">
                    {(() => { const a = getAgeStageInfo(member); return (
                      <span className={cn("inline-block whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-semibold", a.className)}>{a.label}</span>
                    ); })()}
                  </td>
                  <td className="p-2.5 align-middle text-xs whitespace-nowrap capitalize">{member.gender ? member.gender.replace(/_/g, " ") : "-"}</td>
                  <td data-help-private className="p-2.5 align-middle text-xs whitespace-nowrap">{maskPhone(member.phone)}</td>
                  <td data-help-private className="p-2.5 align-middle text-xs whitespace-nowrap">{maskEmail(member.email)}</td>
                  <td className="p-2.5 align-middle text-xs whitespace-nowrap">{normalizeResidenceArea(member.residence_area) || "-"}</td>
                  <td className="p-2.5 align-middle text-xs whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5">
                      {member.effective_belt ? beltCompactLabel(member.effective_belt, member.belt_stripes ?? 0) : "No belt"}
                      {beltWaitingRows.has(member.id) && (
                        <StatusChip tone={BELT_WAITING_TONE} data-help="members-belt-waiting">{BELT_WAITING_LABEL}</StatusChip>
                      )}
                    </span>
                  </td>
                  <td className="p-2.5 align-middle text-xs whitespace-nowrap">
                    {(() => {
                      const meta = membershipStatusMeta(membershipStatus);
                      const awaiting = member.awaiting_payment;
                      return (
                        <div className="flex flex-col gap-1">
                          <span>{member.current_membership?.plan?.name || "No package"}</span>
                          {member.current_membership && isVisitPass(member.current_membership.plan) && (
                            <span data-help="members-pass-credits" className="text-[11px] text-muted-foreground">
                              {heldPackageDetail({ ...member.current_membership, plan_type: member.current_membership.plan?.plan_type })}
                            </span>
                          )}
                          {(member.other_running ?? []).map((other) => (
                            <span key={other.id} className="relative z-[1] text-[11px] text-muted-foreground" title="Also running">
                              + {other.plan?.name || "Package"} · {heldPackageDetail({ ...other, plan_type: other.plan?.plan_type })}
                            </span>
                          ))}
                          <div className="flex flex-wrap items-center gap-1">
                            <StatusChip tone={meta.tone} className="w-fit px-2 text-[10px]">{meta.label}</StatusChip>
                            {awaiting && (
                              <StatusChip tone={membershipStatusMeta("pending").tone} className="w-fit px-2 text-[10px]">Pending</StatusChip>
                            )}
                          </div>
                          {member.next_membership && (
                            <span
                              title="Already paid. It starts the day after the current package ends."
                              className="relative z-[1] text-[11px] text-sky-500"
                            >
                              Next: {member.next_membership.plan?.name || "Package"} · from {formatDate(member.next_membership.start_date)}
                            </span>
                          )}
                          {awaiting && (
                            // → that invoice / request on Payments; plain text without its id or the Payments page.
                            <RecordLink
                              to={awaitingTarget(awaiting)}
                              title={`${awaiting.source === "invoice" ? "Invoice" : "Package request"}: ${awaiting.plan_name}`}
                              className="relative z-[1] text-[11px] text-amber-500"
                            >
                              {awaiting.plan_name} · {awaitingPaymentLabel(awaiting)}
                            </RecordLink>
                          )}
                        </div>
                      );
                    })()}
                  </td>
                  <td className={cn("p-2.5 align-middle text-xs whitespace-nowrap", isExpiredMembership && "text-red-500 font-semibold")}>
                    {formatDate(member.current_membership?.start_date)}
                  </td>
                  <td className={cn("p-2.5 align-middle text-xs whitespace-nowrap", isExpiredMembership && "text-red-500 font-semibold")}>
                    {formatDate(member.current_membership?.end_date)}
                  </td>
                  <td className="relative z-[1] p-2.5 align-middle">
                    <TooltipProvider delayDuration={200}>
                      <div className="flex gap-1.5">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button size="sm" variant="ghost" data-help="members-row-view" className={detailActionClass} asChild>
                              <Link to={`/admin/members/${member.id}`} aria-label="View Detail">
                                <Eye className="w-3.5 h-3.5" />
                              </Link>
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent side="top"><p>View Detail</p></TooltipContent>
                        </Tooltip>
                        {/* Adults go through the user-id payment dialog; child members grant
                            membership by member_id via the RPC dialog (no users row to bill),
                            and only once a guardian link is Verified -
                            disabled with the reason, the span keeping the tooltip reachable. */}
                        {(() => {
                          const lockedChild = member.source === "member" && !(member.guardians ?? []).some((g) => g.status === "verified");
                          return (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span className="inline-flex">
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    data-help="members-row-membership"
                                    disabled={lockedChild}
                                    aria-label={lockedChild ? `Update Membership Status: ${VERIFY_LINK_FIRST}` : "Update Membership Status"}
                                    className={cn(renewActionClass, "disabled:opacity-35")}
                                    onClick={() =>
                                      member.source === "member"
                                        ? setGrantTarget({ id: member.id, name: member.full_name || "member", kids: !member.date_of_birth || getMemberAudience(member.date_of_birth) === "kids" })
                                        : openMembershipDialog(member)
                                    }
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </Button>
                                </span>
                              </TooltipTrigger>
                              <TooltipContent side="top">
                                {lockedChild ? (
                                  <>
                                    <p className="font-semibold">Update Membership Status</p>
                                    <p className="text-muted-foreground">{VERIFY_LINK_FIRST}</p>
                                  </>
                                ) : (
                                  <p>Update Membership Status</p>
                                )}
                              </TooltipContent>
                            </Tooltip>
                          );
                        })()}
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button size="sm" variant="ghost" data-help="members-row-promote" className={promoteActionClass} onClick={() => promoteSingleMember(member)}>
                              <ArrowUpCircle className="w-3.5 h-3.5" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent side="top"><p>{beltWaitingRows.has(member.id) ? VERIFY_BELT_LABEL : "Promote Belt"}</p></TooltipContent>
                        </Tooltip>
                      </div>
                    </TooltipProvider>
                  </td>
                </tr>
              );})}
            </tbody>
          </table>
          {isLoading && (
            <div className="space-y-2 p-4">
              {[1, 2, 3, 4].map((i) => <div key={i} className="h-12 bg-muted/30 rounded-lg animate-pulse" />)}
              <AdminSlowLine />
            </div>
          )}
          {!isLoading && filteredMembers.length === 0 && (
            <div className="text-center py-12 text-muted-foreground">No members found for current filters.</div>
          )}
        </div>
      </div>

      {!isLoading && filteredMembers.length > 0 && (
        <div className="pr-20">
          <DataPaginationControls
            totalItems={filteredMembers.length}
            currentPage={safeCurrentPage}
            totalPages={totalPages}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={(rows) => {
              setRowsPerPage(rows);
              setCurrentPage(1);
            }}
            onPageChange={setCurrentPage}
          />
        </div>
      )}
      </>)}

      <GrantMembershipDialog
        open={grantTarget != null}
        onOpenChange={(v) => { if (!v) { setGrantTarget(null); refetch(); } }}
        memberId={grantTarget?.id ?? null}
        memberName={grantTarget?.name ?? "member"}
        preferKids={grantTarget?.kids ?? true}
      />

      <Dialog open={membershipDialogOpen} onOpenChange={setMembershipDialogOpen}>
        <DialogContent className="max-w-3xl w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
          <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
            <DialogTitle className="text-2xl font-black tracking-wider">
              <span className="text-muted-foreground/50">UPDATE</span>{" "}
              <span className="text-foreground">MEMBERSHIP STATUS</span>
            </DialogTitle>
            <DialogDescription>
              Record the payment and set the package for {membershipTarget?.full_name || "member"}.
            </DialogDescription>
          </DialogHeader>

          <div
            className="flex-1 space-y-4 overflow-y-auto px-6 py-5
              [&::-webkit-scrollbar]:w-1.5
              [&::-webkit-scrollbar-track]:bg-transparent
              [&::-webkit-scrollbar-thumb]:bg-sage/40
              [&::-webkit-scrollbar-thumb]:rounded-full
              [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
            style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}
          >
            <div className="bg-muted/30 p-3 rounded-xl">
              <p className="text-xs text-muted-foreground">Member</p>
              <div className="flex flex-wrap items-center gap-2">
                <p data-help-private className="font-semibold">{membershipTarget?.full_name || membershipTarget?.email}</p>
                {(() => {
                  const meta = membershipStatusMeta(
                    getMembershipLifecycleStatus(membershipTarget?.current_membership ?? null),
                  );
                  return (
                    <StatusChip tone={meta.tone} className="text-[11px]">
                      {meta.label}
                    </StatusChip>
                  );
                })()}
              </div>
            </div>

                <div>
                  <Label>Package *</Label>
                  <Select
                    value={membershipForm.plan_id}
                    onValueChange={(value) => {
                      const plan = membershipPlans.find((p) => p.id === value);
                      setMembershipForm((prev) => ({
                        ...prev,
                        plan_id: value,
                        amount: plan?.price || 0,
                        // A Visit Pass starts today, beside whatever the person holds; a monthly package
                        // starts after the last one ends.
                        membership_start_date: isVisitPass(plan)
                          ? getTodayIso()
                          : nextMembershipStartDateFor(membershipTarget?.all_memberships ?? []),
                      }));
                    }}
                  >
                    <SelectTrigger data-help="members-membership-package" className={cn(FORM_SELECT_TRIGGER_CLS, "mt-2")}><SelectValue placeholder="Select package" /></SelectTrigger>
                    <SelectContent>
                      {membershipPlans.length === 0 && <div className="px-2 py-1.5 text-sm text-muted-foreground">No package for this age group.</div>}
                      {membershipPlans.map((plan) => (
                        <SelectItem key={plan.id} value={plan.id}>
                          {plan.name} — {isVisitPass(plan) ? `${visitPassTermsText(plan)} — ` : ""}{formatIDR(plan.price)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <div className="mt-2">
                    <PackageFitNote
                      audience={membershipAudience.audience}
                      age={membershipAudience.age}
                      plan={membershipPlans.find((p) => p.id === membershipForm.plan_id) ?? null}
                      classes={liveClasses}
                      startDate={membershipForm.membership_start_date}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label>Amount (IDR) *</Label>
                    <Input data-help="members-membership-amount" className={cn(FORM_INPUT_CLS, "mt-2")} type="number" value={membershipForm.amount} onChange={(e) => setMembershipForm((prev) => ({ ...prev, amount: Number(e.target.value) || 0 }))} />
                  </div>
                  <div>
                    <Label>Method</Label>
                    <Select value={membershipForm.payment_method} onValueChange={(value) => setMembershipForm((prev) => ({ ...prev, payment_method: value }))}>
                      <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "mt-2")}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                        <SelectItem value="cash">Cash</SelectItem>
                        <SelectItem value="other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div>
                  <Label>Payment Date</Label>
                  <ThemedDatePicker className="mt-2" value={membershipForm.paid_at} onChange={(value) => setMembershipForm((prev) => ({ ...prev, paid_at: value }))} />
                </div>

                <div data-help="members-membership-start">
                  <Label>New Package Start Date *</Label>
                  <ThemedDatePicker className="mt-2" value={membershipForm.membership_start_date} onChange={(value) => setMembershipForm((prev) => ({ ...prev, membership_start_date: value }))} allowClear={false} />
                </div>

                <div>
                  <Label>Notes (optional)</Label>
                  <Input className={cn(FORM_INPUT_CLS, "mt-2")} value={membershipForm.notes} onChange={(e) => setMembershipForm((prev) => ({ ...prev, notes: e.target.value }))} placeholder="Optional notes" />
                </div>

                <div data-help="members-membership-proof">
                  <Label>Payment Proof (required)</Label>
                  <div className="mt-2">
                    {membershipForm.proof_file ? (
                      <div className="flex items-center gap-3 bg-muted/30 p-3 rounded-xl">
                        <span className="text-sm truncate flex-1">{membershipForm.proof_file.name}</span>
                        <Button size="sm" variant="ghost" onClick={() => setMembershipForm((prev) => ({ ...prev, proof_file: null }))}>
                          <X className="w-4 h-4" />
                        </Button>
                      </div>
                    ) : (
                      <label className="flex items-center justify-center gap-2 p-6 border-2 border-dashed border-accent/30 rounded-lg cursor-pointer hover:border-accent/60 transition-colors">
                        <Upload className="w-5 h-5 text-muted-foreground" />
                        <span className="text-sm text-muted-foreground">Click to upload proof image</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) setMembershipForm((prev) => ({ ...prev, proof_file: file }));
                          }}
                        />
                      </label>
                    )}
                  </div>
                </div>

                {deskPayment.failure && membershipTarget && (
                  <PaymentActionFailure
                    kind="record"
                    result={deskPayment.failure}
                    onRetry={() => {
                      const plan = plans.find((p) => p.id === membershipForm.plan_id);
                      return plan ? executeMembershipPayment(membershipTarget, plan) : submitMembershipPayment();
                    }}
                  />
                )}
          </div>

          <div className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setMembershipDialogOpen(false)}
              className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              data-help="members-membership-submit"
              onClick={submitMembershipPayment}
              disabled={isSavingMembership || !membershipForm.plan_id || !membershipForm.proof_file || !membershipForm.membership_start_date}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors disabled:opacity-50 disabled:pointer-events-none"
            >
              {isSavingMembership ? "Processing..." : "Update Membership Status"}
            </button>
          </div>
        </DialogContent>
      </Dialog>

      <PromoteBeltDialog
        open={Boolean(promoteTarget)}
        onOpenChange={(open) => { if (!open) setPromoteTarget(null); }}
        name={promoteTarget?.full_name || ""}
        division={promoteTarget ? (promoteTarget.source === "member" ? beltDivisionForMemberType("child", promoteTarget.date_of_birth) : beltDivisionForAge(promoteTarget.date_of_birth)) : "adult"}
        dateOfBirth={promoteTarget?.date_of_birth ?? null}
        current={{ belt_rank: promoteTarget?.effective_belt ?? null, belt_stripes: promoteTarget?.belt_stripes ?? null }}
        waiting={promoteTarget ? beltWaitingRows.has(promoteTarget.id) : false}
        saving={isSavingPromotion}
        onSave={(value) => promoteTarget && executeSinglePromotion(promoteTarget, value)}
      />

      <BulkPromoteDialog
        open={bulkPromoteOpen}
        onOpenChange={setBulkPromoteOpen}
        count={selectedMembers.length}
        saving={isSavingPromotion}
        onConfirm={(date) => executeBulkPromotion(selectedMembers, date)}
      />

      <AlertDialog
        open={Boolean(pendingConfirm)}
        onOpenChange={(open) => {
          if (!open && !isConfirmingAction) setPendingConfirm(null);
        }}
      >
        <AlertDialogContent className="rounded-3xl sm:rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl font-black tracking-wider">
              <span className="text-muted-foreground/50">{confirmCopy.verb}</span>{" "}
              <span className="text-foreground">{confirmCopy.noun}</span>
            </AlertDialogTitle>
            <AlertDialogDescription data-help-private>{confirmCopy.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={isConfirmingAction}
              className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors h-auto"
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              data-help="members-confirm"
              // preventDefault keeps the dialog open while the async action runs -
              // handleConfirmAction clears pendingConfirm itself once it finishes.
              onClick={(e) => { e.preventDefault(); handleConfirmAction(); }}
              disabled={isConfirmingAction}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors h-auto disabled:opacity-50 disabled:pointer-events-none"
            >
              {isConfirmingAction ? "Processing..." : confirmCopy.confirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
