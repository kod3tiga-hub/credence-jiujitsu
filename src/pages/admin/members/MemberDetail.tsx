import { useState, useEffect, useMemo } from "react";
import { formatIDR, todayJakartaYmd } from "@/lib/format";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { sanitizeText } from "@/lib/sanitize";
import { getMemberAudience } from "@/lib/agePolicy";
import { isLegacyMember, useGoLiveDate } from "@/lib/memberTenure";
import { AdminTabsBar } from "@/components/admin/AdminTabsBar";
import { ResetMemberPasswordButton } from "@/components/admin/members/ResetMemberPasswordDialog";
import { CoachChip } from "@/components/shared/CoachChip";
import { StatusChip } from "@/components/shared/StatusChip";
import type { StatusTone } from "@/lib/statusTone";
import { bookingStatusTone } from "@/lib/bookingStatus";
import { LEGACY_TAG_CLS } from "@/lib/tagStyles";
import { paymentMethodLabel, paymentStatusMeta } from "@/lib/paymentStatus";
import { MembershipStatusLine } from "@/components/admin/members/MembershipStatusLine";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { StatBar } from "@/components/admin/StatBar";
import { Navigate, useParams, useNavigate, useLocation } from "react-router-dom";
import { reasonWithNote } from "@/lib/cancelReasons";
import { useAuthContext } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { fetchStaffAccountIds } from "@/lib/staffAccounts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import PhoneNumberInput from "@/components/ui/phone-number-input";
import { isPhoneTakenError, PHONE_TAKEN_ADMIN_MESSAGE } from "@/lib/phoneNumber";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ArrowLeft, Mail, Phone, Calendar, User, Edit, Save, X, Send, Bell, DollarSign, Upload, Clock, AlertTriangle, Eye, EyeOff, FileCheck } from "lucide-react";
import BeltAvatar from "@/components/shared/BeltAvatar";
import { beltCompactLabel, beltDisplayLabel, beltDivisionForAge, beltDivisionForMemberType, normalizeBelt, BELT_BADGE } from "@/lib/beltUtils";
import { failureOf } from "@/lib/failureMessage";
import { BELT_WAITING_LABEL, BELT_WAITING_TONE } from "@/lib/beltVerification";
import { PromoteBeltDialog } from "@/components/admin/members/PromoteBeltDialog";
import { saveBeltChange } from "@/services/members/beltChange";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import { refuseWhileOffline } from "@/lib/offline";
import { type Plan } from "@/services/memberships/memberMembershipsService";
import { useDeskPayment } from "@/hooks/useDeskPayment";
import { PaymentActionFailure, withRecoveredNote } from "@/components/admin/memberships/PaymentActionFailure";
import { audienceForDob, planFitsAudience } from "@/lib/packageAudience";
import { PackageFitNote } from "@/components/admin/memberships/PackageFitNote";
import { PaymentProofThumbnail } from "@/components/admin/memberships/PaymentProofThumbnail";
import { ImageLightbox } from "@/components/shared/ImageLightbox";
import {
  getMembershipLifecycleStatus,
  isDeskPayable,
  isVisitPass,
  membershipStatusMeta,
  nextMembershipStartDateFor,
  runningMemberships,
  upcomingMemberships,
} from "@/lib/membershipStatus";
import { creditsText, visitPassResultLine, visitPassTermsText } from "@/lib/visitPass";
import { membershipRowChip } from "@/lib/visitPassMember";
import ThemedDatePicker from "@/components/ui/themed-date-picker";
import { birthDatePickerProps } from "@/lib/datePickerRanges";
import DataPaginationControls from "@/components/shared/DataPaginationControls";
import { ProofMiniThumb } from "@/components/admin/memberships/ProofMiniThumb";
import { fetchProcessorNames, PAYMENT_PACKAGE_EMBEDS, paymentPackageName } from "@/services/memberships/paymentLedger";
import { formatPaymentMoment, formatTransferDate, paymentMembershipLabel, paymentTimeline } from "@/lib/paymentTimeline";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS, FORM_TEXTAREA_CLS } from "@/lib/formStyles";
import { useClasses } from "@/hooks/useContent";
import {
  EMPTY_STUDIO_PROFILE, MEDICAL_NONE, medicalNotesError, programLabel, programOptions, referralLabel, studioProfileErrors, studioProfileFromRow,
  studioProfilePayload, type StudioProfileForm,
} from "@/lib/memberProfileFields";
import { StudioAnswerFields } from "@/components/admin/members/StudioAnswerFields";
import {
  MEMBER_PROFILE_UPDATED, changedFields, classificationLabel, logMemberActivity, type ProfileValue,
} from "@/lib/memberActivityLog";
import { cn } from "@/lib/utils";
import { RECORD_ROW_CLS, RecordLink, RecordRowLink, useRecordPathResolver } from "@/components/admin/RecordLink";
import { useCoachIdLookup } from "@/hooks/useCoachIdLookup";
import { canAccessAdminPath } from "@/lib/adminAccess";
import { MemberFamilyTab, type MemberFamily } from "@/components/admin/family/MemberFamilyTab";
import { TrainingReadinessCard } from "@/components/admin/members/TrainingReadinessCard";
import type { FamilySubject } from "@/services/members/guardianLinks";
import { MemberAttentionStrip } from "@/components/admin/members/MemberAttentionStrip";
import { MemberCompetitionsTab } from "@/components/admin/members/MemberCompetitionsTab";
import { useMemberAttention } from "@/hooks/useMemberAttention";
import {
  ATTENTION_TAB, MEMBER_ATTENTION_KEY, attentionCountByTab, attentionForMember, packageRequestUrl, type AttentionItem,
} from "@/services/members/attention";

/** A stable empty list, so the memo keyed on it does not rebuild on every render. */
const NO_ATTENTION: AttentionItem[] = [];
const NO_AGREEMENTS: { consent_type: string; policy_version: string; granted_at: string; withdrawn_at: string | null }[] = [];

/** The Payments tab's rows: each upload with its package, invoice and reviewer, read like the Payments page. */
async function toMemberPayments(rows: any[]): Promise<Payment[]> {
  const processorNames = await fetchProcessorNames(rows);
  return rows.map((p) => ({
    ...p,
    plan_name: paymentPackageName(p),
    processed_by_name: p.processed_by ? processorNames.get(p.processed_by) ?? null : null,
  }));
}

interface MemberProfile {
  id: string;
  full_name: string | null;
  email: string;
  phone: string | null;
  gender: string | null;
  date_of_birth: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  profile_photo_url: string | null;
  is_active: boolean | null;
  created_at: string | null;
  /** Real join date (member-since); separate from created_at (record creation). */
  joined_at: string | null;
  /** Manual legacy/new override: null=auto, true=legacy, false=new. */
  is_legacy_override: boolean | null;
  belt_rank: string | null;
  belt_stripes: number | null;
  /** Child members only - carried so a profile save does not clear it. */
  medical_notes?: string | null;
}

interface Booking {
  id: string;
  booking_date: string;
  status: string | null;
  checked_in_at: string | null;
  schedule_id?: string | null;
  class_name?: string;
  class_time?: string;
  instructor?: string;
}

interface Payment {
  id: string;
  membership_id: string | null;
  amount: number;
  status: string | null;
  payment_method: string | null;
  /** Transfer date the member typed on the form - a calendar date, not a timestamp. */
  paid_at: string | null;
  created_at: string | null;
  uploaded_by: string | null;
  uploaded_at: string | null;
  processed_at: string | null;
  payment_proof_url: string | null;
  notes: string | null;
  rejection_reason: string | null;
  rejection_note?: string | null;
  /** From the payment's own package, so a denied proof (no membership) still names it. */
  plan_name: string | null;
  invoice: { id: string; invoice_number: string } | null;
  processed_by_name: string | null;
}

interface Membership {
  id: string;
  start_date: string;
  end_date: string;
  status: string | null;
  plan_name?: string;
  category?: string | null;
  plan_type?: string | null;
  bookings_remaining: number | null;
}

interface Registration {
  id: string;
  registration_type: string;
  status: string;
  registered_at: string | null;
  created_at?: string | null;
  plan_name?: string;
  membership_start?: string | null;
  membership_end?: string | null;
}

const INITIAL_PAYMENT_FORM = {
  plan_id: "",
  amount: 0,
  payment_method: "bank_transfer",
  paid_at: todayJakartaYmd(),
  membership_start_date: todayJakartaYmd(),
  notes: "",
  proof_file: null as File | null,
};

const editProfileSchema = z.object({
  full_name: z.string().min(2, "Full name must be at least 2 characters").max(100),
  phone: z.string().optional().default(""),
  gender: z.string().optional().default(""),
  date_of_birth: z.string().optional().default(""),
  joined_at: z.string().optional().default(""),
  is_legacy_override: z.string().optional().default("auto"),
  emergency_contact_name: z.string().optional().default(""),
  emergency_contact_phone: z.string().optional().default(""),
});
type EditProfileFormValues = z.infer<typeof editProfileSchema>;

const DETAIL_TABS = ["attendance", "memberships", "payments", "registrations", "family", "competitions"];

export default function MemberDetail() {
  const { user, isModerator, managedAdminPermissions } = useAuthContext();
  const { id } = useParams();
  const navigate = useNavigate();
  const resolveRecord = useRecordPathResolver();
  const coachIdOf = useCoachIdLookup();
  const location = useLocation();
  const fromReport = Boolean((location.state as { fromReport?: boolean } | null)?.fromReport);
  const backTarget = fromReport ? "/admin/reports?tab=members" : "/admin/members/list";
  const backLabel = fromReport ? "Back to Report" : "Back to Members";
  const queryClient = useQueryClient();
  const goLiveDate = useGoLiveDate();

  // Controlled so the dropdown and the strip drive one state. Seeded from `?tab=`,
  // which several pages already link to (the Dashboard payments rows, notifications).
  const [activeTab, setActiveTab] = useState(() => {
    const requested = new URLSearchParams(location.search).get("tab");
    return requested && DETAIL_TABS.includes(requested) ? requested : "attendance";
  });
  // A link to another member's page (`?tab=family` on the guardian card, a staff alert, the
  // Needs attention strip) keeps this component mounted - follow the new `?tab=` too.
  useEffect(() => {
    const requested = new URLSearchParams(location.search).get("tab");
    if (requested && DETAIL_TABS.includes(requested)) setActiveTab(requested);
  }, [id, location.search]);

  // Sensitive field reveal
  const [revealedFields, setRevealedFields] = useState<Set<string>>(new Set());
  const toggleReveal = (field: string) =>
    setRevealedFields((prev) => {
      const next = new Set(prev);
      if (next.has(field)) next.delete(field);
      else next.add(field);
      return next;
    });

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  // The studio's registration fields and the health notes - read from the member row (an adult's is
  // kept equal to their users row by trg_sync_self_member_details).
  const [studioForm, setStudioForm] = useState<StudioProfileForm>(EMPTY_STUDIO_PROFILE);
  const [medicalForm, setMedicalForm] = useState("");
  const [supportForm, setSupportForm] = useState("");
  const { data: classes = [] } = useClasses();

  const {
    register: registerProfile,
    handleSubmit: handleProfileSubmit,
    reset: resetProfile,
    setValue: setProfileValue,
    watch: watchProfile,
    formState: { errors: profileErrors },
  } = useForm<EditProfileFormValues>({
    resolver: zodResolver(editProfileSchema),
    defaultValues: { full_name: "", phone: "", gender: "", date_of_birth: "", emergency_contact_name: "", emergency_contact_phone: "" },
  });
  const formPhone = watchProfile("phone");
  const formGender = watchProfile("gender");
  const formDob = watchProfile("date_of_birth");
  const formJoinedAt = watchProfile("joined_at");
  const formLegacy = watchProfile("is_legacy_override");
  const formEmergencyPhone = watchProfile("emergency_contact_phone");

  const [notifOpen, setNotifOpen] = useState(false);
  const [notifTitle, setNotifTitle] = useState("");
  const [notifMessage, setNotifMessage] = useState("");
  const [notifSending, setNotifSending] = useState(false);
  const [paymentDetailOpen, setPaymentDetailOpen] = useState(false);
  const [proofLightboxSrc, setProofLightboxSrc] = useState<string | null>(null);
  const [selectedPayment, setSelectedPayment] = useState<Payment | null>(null);
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [paymentForm, setPaymentForm] = useState(INITIAL_PAYMENT_FORM);
  const [recordingPayment, setRecordingPayment] = useState(false);
  // A failed Record Payment stays in its dialog, the form kept (error recovery).
  const deskPayment = useDeskPayment();
  const [attendanceRowsPerPage, setAttendanceRowsPerPage] = useState<number>(10);
  const [attendanceCurrentPage, setAttendanceCurrentPage] = useState<number>(1);
  const [paymentsRowsPerPage, setPaymentsRowsPerPage] = useState<number>(10);
  const [paymentsCurrentPage, setPaymentsCurrentPage] = useState<number>(1);
  const [membershipsRowsPerPage, setMembershipsRowsPerPage] = useState<number>(10);
  const [membershipsCurrentPage, setMembershipsCurrentPage] = useState<number>(1);

  // A coach account is not a member: it opens COACH TRAINING
  // instead - reached this way from the Bookings drawer's "View Full Profile" too. Resolved
  // before the member query runs, so a coach never loads member data here.
  const coachLinkQuery = useQuery({
    queryKey: ["admin", "member-detail-coach-link", id],
    enabled: !!id,
    queryFn: async (): Promise<string | null> => {
      const { data: link, error } = await supabase.from("coaches").select("id").eq("user_id", id!).maybeSingle();
      if (error) throw error;
      return link?.id ?? null;
    },
  });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data: coachLinkId, isPending: coachLinkLoading } = coachLinkQuery;

  const memberQuery = useQuery({
    queryKey: ["admin", "member-detail", id],
    queryFn: fetchAll,
    enabled: !!id && !coachLinkLoading && !coachLinkId,
  });
  const { data, isPending: loading, refetch } = memberQuery;
  const member = data?.member ?? null;
  const role = data?.role ?? "user";
  const bookings = data?.bookings ?? [];
  const payments = data?.payments ?? [];
  const memberships = data?.memberships ?? [];
  const registrations = data?.registrations ?? [];
  const plans = data?.plans ?? [];
  // Update Membership Status offers only the packages for the member's age
  // (admin_record_payment refuses any other).
  const paymentAudience = audienceForDob(member?.date_of_birth);
  const paymentPlans = plans.filter((p) => isDeskPayable(p) && planFitsAudience(p, paymentAudience.audience));
  // Child members (member-only) vs adult accounts. `familyMemberId` is the members.id
  // used for the Family tab (resolved from the account for adults).
  const isChild = (data as any)?.isChild ?? false;
  const isCoach: boolean = data?.isCoach ?? false;
  const holdsCoachProfile: boolean = data?.holdsCoachProfile ?? false;
  const familyMemberId: string | null = (data as any)?.familyMemberId ?? null;
  const family: MemberFamily = (data as any)?.family ?? { guardians: [], children: [], siblings: [] };
  // Verify / Reject a guardian link: the same grant as the page (admin_decide_guardian_link
  // checks it again; a moderator with the Members grant may decide).
  const canDecideGuardianLinks = canAccessAdminPath("/admin/members", { isModerator, permissions: managedAdminPermissions });

  // Needs attention: what waits on the academy about this member - a child by `members.id`, an
  // adult by the account id the page is keyed by.
  const { data: attentionItems = NO_ATTENTION } = useMemberAttention(canDecideGuardianLinks);
  const memberAttention = useMemo(
    () => attentionForMember(attentionItems, familyMemberId, isChild ? null : id ?? null),
    [attentionItems, familyMemberId, isChild, id],
  );
  const attentionTabs = attentionCountByTab(memberAttention);
  const beltWaiting = memberAttention.some((item) => item.kind === "belt");
  const [verifyBeltOpen, setVerifyBeltOpen] = useState(false);
  const [savingBelt, setSavingBelt] = useState(false);
  const saveBelt = async (value: { belt_rank: string; belt_stripes: number; date: string }) => {
    if (!member || !id) return;
    const failTitle = `Couldn't update the belt of ${member.full_name || "this member"}`;
    if (refusedOffline(failTitle)) return;
    setSavingBelt(true);
    try {
      const result = await saveBeltChange({
        target: { id, source: isChild ? "member" : "user", fullName: member.full_name || "" },
        from: { belt_rank: member.belt_rank, belt_stripes: member.belt_stripes },
        to: { belt_rank: value.belt_rank, belt_stripes: value.belt_stripes },
        date: value.date,
        notes: "Member Detail belt verification",
        actorId: user?.id || null,
        verify: true,
      });
      if (!result.success) {
        showFailureToast({ title: failTitle, error: failureOf(result as { error?: string; cause?: unknown }), unchanged: "The belt is as it was." });
        return;
      }
      const toLabel = beltDisplayLabel(value.belt_rank, value.belt_stripes);
      toast({
        title: result.kind === "verified" ? "Belt verified" : result.kind === "correction" ? "Belt corrected" : "Promotion saved",
        description: result.kind === "verified" ? `${member.full_name}'s ${toLabel} is confirmed.` : `${member.full_name}'s belt is now ${toLabel}.`,
      });
      setVerifyBeltOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["admin", "member-detail", id] });
      void queryClient.invalidateQueries({ queryKey: MEMBER_ATTENTION_KEY });
      void queryClient.invalidateQueries({ queryKey: ["admin", "members"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "system-logs"] });
    } finally {
      setSavingBelt(false);
    }
  };
  const canOpenPayments = canAccessAdminPath("/admin/memberships/payments", { isModerator, permissions: managedAdminPermissions });
  // The attention items: a package request opens on the Payments page, highlighted; a guardian link
  // and a payment open their tab here (the link's card is scrolled into view once the tab mounts).
  const openAttention = (item: AttentionItem) => {
    // Verify belt: the Promote Belt dialog, prefilled with the belt they hold.
    if (item.kind === "belt") {
      setVerifyBeltOpen(true);
      return;
    }
    setActiveTab(ATTENTION_TAB[item.kind]);
    if (item.kind === "guardian_link") {
      window.setTimeout(() => {
        document
          .querySelector(`[data-relationship-id="${item.itemId}"]`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 50);
    }
  };

  // The studio's registration data and health notes, from the member row.
  const memberRowQuery = useQuery({
    queryKey: ["admin", "member-studio-details", familyMemberId],
    enabled: !!familyMemberId,
    staleTime: 0,
    queryFn: async () => {
      const { data: row, error } = await supabase
        .from("members")
        .select("weight_kg, height_cm, institution, residence_area, previous_academy, referral_source, program_interest, medical_notes, support_notes")
        .eq("id", familyMemberId!)
        .maybeSingle();
      if (error) throw error;
      return row;
    },
  });
  const { data: memberRow } = memberRowQuery;

  // Membership T&C, waiver and media consent (consent_records, member_agreements()).
  const agreementsQuery = useQuery({
    queryKey: ["admin", "member-agreements", familyMemberId],
    enabled: !!familyMemberId,
    staleTime: 0,
    queryFn: async () => {
      const { data: rows, error } = await supabase.rpc("member_agreements", { p_member_id: familyMemberId! });
      if (error) throw error;
      return (rows ?? []) as { consent_type: string; policy_version: string; granted_at: string; withdrawn_at: string | null }[];
    },
  });
  const { data: agreements = NO_AGREEMENTS, refetch: refetchAgreements } = agreementsQuery;
  const agreementOf = (type: string) => agreements.find((a) => a.consent_type === type) ?? null;
  const waiver = agreementOf("training_waiver");
  const waiverSignedAt = waiver && !waiver.withdrawn_at ? waiver.granted_at : null;
  const media = agreementOf("media");
  const noPhotos = !!media?.withdrawn_at;
  const [mediaSaving, setMediaSaving] = useState(false);
  const toggleMediaConsent = async () => {
    if (!familyMemberId) return;
    if (refusedOffline("Couldn't update the photo consent")) return;
    setMediaSaving(true);
    const { error } = await supabase.rpc("set_media_consent", { p_member_id: familyMemberId, p_allow: noPhotos });
    setMediaSaving(false);
    if (error) {
      showFailureToast({ title: "Couldn't update the photo consent", error, unchanged: "The consent is as it was." });
      return;
    }
    void refetchAgreements();
    toast({ title: noPhotos ? "Photos allowed" : "Marked as no photos", description: noPhotos ? undefined : "Staff and coaches will see that this member must not be photographed or filmed." });
  };

  // Seed the extra fields each time the form opens, so a background refetch never overwrites edits.
  useEffect(() => {
    if (!editing) return;
    setStudioForm(studioProfileFromRow(memberRow));
    setMedicalForm(memberRow?.medical_notes ?? "");
    setSupportForm(memberRow?.support_notes ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  const attendedBookings = bookings
    .filter((b) => b.status === "attended")
    .sort((a, b) => (b.booking_date > a.booking_date ? 1 : -1));
  const attendanceTotalPages = Math.max(1, Math.ceil(attendedBookings.length / attendanceRowsPerPage));
  const safeAttendancePage = Math.min(attendanceCurrentPage, attendanceTotalPages);
  const attendancePageStart = (safeAttendancePage - 1) * attendanceRowsPerPage;
  const attendancePageEndExclusive = attendancePageStart + attendanceRowsPerPage;
  const pagedBookings = attendedBookings.slice(attendancePageStart, attendancePageEndExclusive);

  const paymentsTotalPages = Math.max(1, Math.ceil(payments.length / paymentsRowsPerPage));
  const safePaymentsPage = Math.min(paymentsCurrentPage, paymentsTotalPages);
  const paymentsPageStart = (safePaymentsPage - 1) * paymentsRowsPerPage;
  const paymentsPageEndExclusive = paymentsPageStart + paymentsRowsPerPage;

  useEffect(() => {
    if (data?.member) {
      resetProfile({
        full_name: data.member.full_name || "",
        phone: data.member.phone || "",
        gender: data.member.gender || "",
        emergency_contact_name: data.member.emergency_contact_name || "",
        emergency_contact_phone: data.member.emergency_contact_phone || "",
        date_of_birth: data.member.date_of_birth || "",
        joined_at: data.member.joined_at || (data.member.created_at?.split("T")[0] ?? ""),
        is_legacy_override: data.member.is_legacy_override === true ? "legacy" : data.member.is_legacy_override === false ? "new" : "auto",
      });
    }
  }, [data?.member]);

  useEffect(() => {
    setAttendanceCurrentPage(1);
  }, [id, attendanceRowsPerPage, bookings.length]);

  useEffect(() => {
    setPaymentsCurrentPage(1);
  }, [id, paymentsRowsPerPage, payments.length]);

  useEffect(() => {
    if (attendanceCurrentPage > attendanceTotalPages) {
      setAttendanceCurrentPage(attendanceTotalPages);
    }
  }, [attendanceCurrentPage, attendanceTotalPages]);

  useEffect(() => {
    if (paymentsCurrentPage > paymentsTotalPages) {
      setPaymentsCurrentPage(paymentsTotalPages);
    }
  }, [paymentsCurrentPage, paymentsTotalPages]);

  useEffect(() => {
    setMembershipsCurrentPage(1);
  }, [id, membershipsRowsPerPage, memberships.length]);

  async function fetchAll() {
    try {
      // Resolve whether :id is an adult account (users.id) or a child member (members.id, no login).
      // Every read below throws on failure: an unread account must not fall through to the child path
      // and say "Member not found", and an unread tab must not read as empty.
      const { data: userExists, error: userExistsError } = await supabase.from("users").select("id").eq("id", id!).maybeSingle();
      if (userExistsError) throw userExistsError;

      // members.id used for the Family tab (resolved from the account for adults).
      let familyMemberId: string = id!;
      if (userExists) {
        const { data: selfMember, error: selfMemberError } = await supabase
          .from("members").select("id")
          .or(`account_id.eq.${id},legacy_user_id.eq.${id}`)
          .limit(1).maybeSingle();
        if (selfMemberError) throw selfMemberError;
        if (selfMember?.id) familyMemberId = selfMember.id;
      }
      let family: { guardians: any[]; children: any[]; siblings: any[] } = { guardians: [], children: [], siblings: [] };
      // A failed read throws too: the Family tab must not say "no guardians" when it could not look.
      // The function's own refusal (P0001 "Not authorized", a viewer without the Members grant)
      // stays what it was: no family shown.
      const { data: famData, error: famError } = await supabase.rpc("get_member_family", { p_member_id: familyMemberId });
      if (famError && famError.code !== "P0001") throw famError;
      if (famData) family = famData as any;

      // Child member path (no login): read operational data by member_id
      if (!userExists) {
        const _n = new Date();
        const todayL = `${_n.getFullYear()}-${String(_n.getMonth() + 1).padStart(2, "0")}-${String(_n.getDate()).padStart(2, "0")}`;
        const [mRes, cbRes, cpRes, cmRes, cplRes] = await Promise.all([
          supabase.from("members").select("*").eq("id", id!).single(),
          supabase.from("bookings").select(`*, coach_name_snapshot, class_name_snapshot, class_time_snapshot, classes!bookings_class_id_fkey(name, time_slot, instructor_name), class_schedule!bookings_schedule_id_fkey(start_time, end_time, coaches!class_schedule_coach_id_fkey(full_name, name))`).eq("member_id", id!).order("booking_date", { ascending: false }).limit(50),
          supabase.from("payment_history").select(`*, ${PAYMENT_PACKAGE_EMBEDS}`).eq("beneficiary_member_id", id!).order("created_at", { ascending: false }),
          supabase.from("user_memberships").select(`*, membership_plans!user_memberships_plan_id_fkey(name, plan_type)`).eq("member_id", id!).order("created_at", { ascending: false }),
          supabase.from("membership_plans").select("id, slug, name, price, plan_type, duration_months, duration_days, booking_limit, sale_channel, target_audience, is_active, class_access").eq("is_active", true).order("price"),
        ]);
        const childFailure = [mRes, cbRes, cpRes, cmRes, cplRes].find((r) => r.error)?.error;
        if (childFailure) throw childFailure;
        const mr: any = mRes.data;
        const member: MemberProfile | null = mr ? {
          id: mr.id, full_name: mr.full_name, email: "", phone: null, gender: mr.gender,
          date_of_birth: mr.date_of_birth, emergency_contact_name: mr.emergency_contact_name,
          emergency_contact_phone: mr.emergency_contact_phone, profile_photo_url: mr.profile_photo_url,
          is_active: mr.is_active, created_at: mr.created_at, joined_at: mr.joined_at, is_legacy_override: mr.is_legacy_override, belt_rank: mr.belt_rank, belt_stripes: mr.belt_stripes,
          medical_notes: mr.medical_notes,
        } : null;
        const bookings = (cbRes.data || []).map((b: any) => {
          const isPast = b.booking_date < todayL;
          const sched = b.class_schedule;
          const fmt = (t?: string) => (t ? t.slice(0, 5) : "");
          const liveSlot = sched?.start_time ? `${fmt(sched.start_time)}${sched.end_time ? ` - ${fmt(sched.end_time)}` : ""}` : b.classes?.time_slot;
          const liveCoach = sched?.coaches?.full_name || sched?.coaches?.name || b.classes?.instructor_name;
          return {
            ...b,
            class_name: isPast ? (b.class_name_snapshot ?? b.classes?.name) : (b.classes?.name ?? b.class_name_snapshot),
            class_time: isPast ? (b.class_time_snapshot ?? liveSlot) : (liveSlot ?? b.class_time_snapshot),
            instructor: isPast ? (b.coach_name_snapshot ?? liveCoach) : (liveCoach ?? b.coach_name_snapshot),
          };
        });
        const memberships = (cmRes.data || []).map((m: any) => ({ ...m, plan_name: m.membership_plans?.name, category: m.category || null, plan_type: m.membership_plans?.plan_type || null }));
        const payments = await toMemberPayments(cpRes.data || []);
        return { member, role: "child", bookings, memberships, payments, registrations: [] as Registration[], plans: (cplRes.data || []) as Plan[], isChild: true, familyMemberId, family, isCoach: false, holdsCoachProfile: false };
      }

      const [profileRes, roleRes, bookingsRes, paymentsRes, membershipsRes, registrationsRes, plansRes, staffIds, coachRes] = await Promise.all([
        supabase.from("users").select("*").eq("id", id!).single(),
        supabase.from("user_roles").select("role").eq("user_id", id!),
        supabase.from("bookings").select(`*, coach_name_snapshot, class_name_snapshot, class_time_snapshot, classes!bookings_class_id_fkey(name, time_slot, instructor_name), class_schedule!bookings_schedule_id_fkey(start_time, end_time, coaches!class_schedule_coach_id_fkey(full_name, name))`).eq("user_id", id!).order("booking_date", { ascending: false }).limit(50),
        supabase.from("payment_history").select(`*, ${PAYMENT_PACKAGE_EMBEDS}`).eq("user_id", id!).order("created_at", { ascending: false }),
        supabase.from("user_memberships").select(`*, membership_plans!user_memberships_plan_id_fkey(name, plan_type)`).eq("user_id", id!).order("created_at", { ascending: false }),
        supabase.from("registrations").select(`*, membership_plans!registrations_package_id_fkey(name), payment_history!registrations_payment_id_fkey(membership_id)`).eq("user_id", id!).not("registration_type", "in", '("renewal","daily_pass")').order("created_at", { ascending: false }),
        supabase.from("membership_plans").select("id, slug, name, price, plan_type, duration_months, duration_days, booking_limit, sale_channel, target_audience, is_active, class_access").eq("is_active", true).order("price"),
        fetchStaffAccountIds(),
        // A coach is `coaches.user_id` + `is_active` - the single marker. Read it here so
        // the header can say so; a coach trains in other coaches' classes too.
        supabase.from("coaches").select("id, is_active").eq("user_id", id!).maybeSingle(),
      ]);
      const adultFailure = [profileRes, roleRes, bookingsRes, paymentsRes, membershipsRes, registrationsRes, plansRes, coachRes].find((r) => r.error)?.error;
      if (adultFailure) throw adultFailure;

      const member: MemberProfile | null = profileRes.data ? (profileRes.data as MemberProfile) : null;
      // A staff account also holds a "user" row, and user_roles RLS hides other users'
      // roles from a moderator - so rank the visible rows, then fall back to the
      // server-side staff set so staff is never labelled as a plain member.
      const visibleRoles = ((roleRes.data || []) as any[]).map((r) => r.role);
      const role: string = visibleRoles.includes("admin") ? "admin"
        : visibleRoles.includes("moderator") ? "moderator"
        : staffIds.has(id!) ? "staff"
        : "user";

      // Use local calendar date so that "yesterday" in WIB (UTC+7) is still treated as past
      // even when the UTC clock hasn't rolled over yet.
      const _now = new Date();
      const todayLocal = `${_now.getFullYear()}-${String(_now.getMonth() + 1).padStart(2, "0")}-${String(_now.getDate()).padStart(2, "0")}`;
      const bookings = (bookingsRes.data || []).map((b: any) => {
        const isPast = b.booking_date < todayLocal;
        const sched = b.class_schedule;
        const fmt = (t?: string) => (t ? t.slice(0, 5) : "");
        const liveSlot = sched?.start_time
          ? `${fmt(sched.start_time)}${sched.end_time ? ` - ${fmt(sched.end_time)}` : ""}`
          : b.classes?.time_slot;
        const liveCoach = sched?.coaches?.full_name || sched?.coaches?.name || b.classes?.instructor_name;
        return {
          ...b,
          class_name: isPast
            ? (b.class_name_snapshot ?? b.classes?.name)
            : (b.classes?.name ?? b.class_name_snapshot),
          class_time: isPast
            ? (b.class_time_snapshot ?? liveSlot)
            : (liveSlot ?? b.class_time_snapshot),
          instructor: isPast
            ? (b.coach_name_snapshot ?? liveCoach)
            : (liveCoach ?? b.coach_name_snapshot),
        };
      });

      const memberships = (membershipsRes.data || []).map((m: any) => ({
        ...m,
        plan_name: m.membership_plans?.name,
        category: m.category || null,
        plan_type: m.membership_plans?.plan_type || null,
      }));

      // Build membership lookup for registration rendering.
      const membershipById: Record<string, { start_date: string; end_date: string; created_at: string | null; plan_name: string | null }> = {};
      const membershipsByPlanId: Record<string, Array<{ start_date: string; end_date: string; created_at: string | null; plan_name: string | null }>> = {};
      (membershipsRes.data || []).forEach((m: any) => {
        membershipById[m.id] = {
          start_date: m.start_date,
          end_date: m.end_date,
          created_at: m.created_at || null,
          plan_name: m.membership_plans?.name || null,
        };

        const planId = m.plan_id || m.membership_plan_id;
        if (planId) {
          if (!membershipsByPlanId[planId]) membershipsByPlanId[planId] = [];
          membershipsByPlanId[planId].push({
            start_date: m.start_date,
            end_date: m.end_date,
            created_at: m.created_at || null,
            plan_name: m.membership_plans?.name || null,
          });
        }
      });

      const payments = await toMemberPayments(paymentsRes.data || []);

      const memberSignupDate = (profileRes.data as MemberProfile | null)?.created_at || null;

      const mappedRegistrations = (registrationsRes.data || []).map((r: any) => {
        // 1) Primary link: payment_history.membership_id via registrations.payment_id
        const membershipId = r.payment_history?.membership_id;
        let membership = membershipId ? membershipById[membershipId] : null;

        // 2) Fallback for older rows: match by package_id and nearest created_at timestamp.
        if (!membership && r.package_id) {
          const candidates = membershipsByPlanId[r.package_id] || [];
          if (candidates.length === 1) {
            membership = candidates[0];
          } else if (candidates.length > 1) {
            const regTs = new Date(r.created_at || r.registered_at || 0).getTime();
            membership = candidates.reduce((best, current) => {
              const bestTs = new Date(best.created_at || 0).getTime();
              const curTs = new Date(current.created_at || 0).getTime();
              return Math.abs(curTs - regTs) < Math.abs(bestTs - regTs) ? current : best;
            });
          }
        }

        return {
          ...r,
          plan_name: r.membership_plans?.name,
          membership_start: membership?.start_date || null,
          membership_end: membership?.end_date || null,
          registered_at: r.registered_at || r.created_at || memberSignupDate || null,
        };
      });

      // Fallback: if there are no explicit registration rows, use account creation as registration event.
      if (mappedRegistrations.length === 0 && memberSignupDate) {
        mappedRegistrations.push({
          id: `account-signup-${id}`,
          registration_type: "new_member",
          status: "completed",
          registered_at: memberSignupDate,
          plan_name: "Account Registration",
          membership_start: null,
          membership_end: null,
        });
      }

      const registrations = mappedRegistrations as Registration[];

      const plans = (plansRes.data || []) as Plan[];

      const isCoach = !!(coachRes.data as { is_active?: boolean } | null)?.is_active;
      // Any linked profile, active or not - the account is a coach login either way, and
      // its password belongs to the coach, never to an admin reset.
      const holdsCoachProfile = !!coachRes.data;

      return { member, role, bookings, memberships, payments, registrations, plans, isChild: false, familyMemberId, family, isCoach, holdsCoachProfile };
    } catch (error) {
      console.error("Error fetching member data:", error);
      throw error;
    }
  }

  const handleSaveProfile = handleProfileSubmit(async (values) => {
    if (!member) return;
    const studioError = Object.values(studioProfileErrors(studioForm))[0] ?? medicalNotesError(medicalForm, false);
    if (studioError) {
      toast({ title: "Check the profile", description: studioError, variant: "destructive" });
      return;
    }
    const studioPayload = studioProfilePayload(studioForm);
    const healthPayload = {
      medical_notes: medicalForm.trim() || null,
      ...(isChild ? { support_notes: supportForm.trim() || null } : {}),
    };
    setSaving(true);
    const legacyOverride = values.is_legacy_override === "legacy" ? true : values.is_legacy_override === "new" ? false : null;
    // The profile as the form showed it, and as it is about to be written - the
    // Activity Log records the fields that differ.
    const shownBefore: Record<string, ProfileValue> = {
      full_name: member.full_name,
      ...(isChild ? {} : { phone: member.phone }),
      date_of_birth: member.date_of_birth,
      gender: member.gender,
      emergency_contact_name: member.emergency_contact_name,
      emergency_contact_phone: member.emergency_contact_phone,
      // The form falls back to the account's creation date when joined_at is empty.
      joined_at: member.joined_at || (member.created_at?.split("T")[0] ?? null),
      classification: classificationLabel(member.is_legacy_override),
    };
    const written: Record<string, ProfileValue> = {
      full_name: values.full_name ? sanitizeText(values.full_name) : (isChild ? member.full_name || "" : null),
      ...(isChild ? {} : { phone: values.phone || null }),
      date_of_birth: values.date_of_birth || null,
      gender: values.gender || null,
      emergency_contact_name: values.emergency_contact_name ? sanitizeText(values.emergency_contact_name) : null,
      emergency_contact_phone: values.emergency_contact_phone || null,
      joined_at: values.joined_at || null,
      classification: classificationLabel(legacyOverride),
    };
    try {
      refuseWhileOffline("change");
      if (isChild) {
        // Child members have no users row - edit via the member RPC (member_id keyed).
        const { error } = await supabase.rpc("update_member_profile", {
          p_member_id: member.id,
          p_full_name: written.full_name || "",
          p_date_of_birth: written.date_of_birth || undefined,
          p_gender: written.gender || undefined,
          p_emergency_contact_name: written.emergency_contact_name || undefined,
          p_emergency_contact_phone: written.emergency_contact_phone || undefined,
          // The RPC writes every column it is given: leaving this one out would clear the notes.
          p_medical_notes: healthPayload.medical_notes || undefined,
        });
        if (error) throw error;
        const { error: detailsError } = await supabase.rpc("update_member_details", {
          p_member_id: member.id,
          p_details: { ...studioPayload, ...healthPayload } as never,
        });
        if (detailsError) throw detailsError;
        // joined_at (member-since) + legacy override aren't RPC params - set directly.
        const { error: memberError } = await supabase
          .from("members")
          .update({ joined_at: written.joined_at, is_legacy_override: legacyOverride })
          .eq("id", member.id);
        if (memberError) throw memberError;
      } else {
      const { error } = await supabase
        .from("users")
        .update({
          full_name: written.full_name,
          phone: written.phone,
          gender: written.gender,
          emergency_contact_name: written.emergency_contact_name,
          emergency_contact_phone: written.emergency_contact_phone,
          date_of_birth: written.date_of_birth,
          joined_at: written.joined_at,
          is_legacy_override: legacyOverride,
          ...studioPayload,
        })
        .eq("id", member.id);
      if (error) throw error;
      if (familyMemberId) {
        // Health notes live on the self members row, never on users.
        const { error: healthError } = await supabase.rpc("update_member_details", {
          p_member_id: familyMemberId,
          p_details: healthPayload as never,
        });
        if (healthError) throw healthError;
      }
      }
      void queryClient.invalidateQueries({ queryKey: ["admin", "member-studio-details", familyMemberId] });
      const changes = changedFields(shownBefore, written);
      if (changes) {
        await logMemberActivity({
          // activity_logs.user_id references users: a child is identified by entity_id.
          userId: isChild ? null : member.id,
          action: MEMBER_PROFILE_UPDATED,
          entityType: isChild ? "members" : "users",
          entityId: member.id,
          before: changes.before,
          after: changes.after,
          message: `Profile updated for ${written.full_name || member.full_name || "member"}`,
          actorId: user?.id ?? null,
        });
        void queryClient.invalidateQueries({ queryKey: ["admin", "system-logs"] });
      }
      queryClient.setQueryData(["admin", "member-detail", id], (prev: any) =>
        prev
          ? {
              ...prev,
              member: {
                ...prev.member,
                full_name: values.full_name || null,
                phone: values.phone || null,
                gender: values.gender || null,
                emergency_contact_name: values.emergency_contact_name || null,
                emergency_contact_phone: values.emergency_contact_phone || null,
                date_of_birth: values.date_of_birth || null,
                joined_at: values.joined_at || null,
                is_legacy_override: legacyOverride,
              },
            }
          : prev,
      );
      setEditing(false);
      toast({ title: "Profile updated" });
    } catch (error) {
      console.error("Error updating profile:", error);
      // Another account has this phone number (unique) - the importer's words.
      if (isPhoneTakenError(error as { code?: string; message?: string })) {
        toast({ title: PHONE_TAKEN_ADMIN_MESSAGE, description: "Another account already uses this number. Each account needs its own phone number.", variant: "destructive" });
      } else {
        // Several writes: an early one may have landed, so nothing is promised - saving again is safe.
        showFailureToast({
          title: "Couldn't save the profile",
          error,
          next: "Your changes are still in the form, and saving again is safe. Try again in a moment; if it keeps happening, tap Copy details and send them to the developer.",
        });
      }
    } finally {
      setSaving(false);
    }
  });

  const handleSendNotification = async () => {
    if (!notifTitle.trim() || !notifMessage.trim() || !member) return;
    setNotifSending(true);
    try {
      refuseWhileOffline("notification");
      const { error } = await supabase.from("notifications").insert({
        user_id: member.id,
        title: notifTitle.trim(),
        message: notifMessage.trim(),
        // A manual send: records the admin as sender (the database accepts only the signed-in one).
        sent_by: user?.id ?? null,
      });
      if (error) throw error;
      toast({ title: `Notification sent to ${member.full_name || member.email}` });
      setNotifOpen(false);
      setNotifTitle("");
      setNotifMessage("");
    } catch (error) {
      showFailureToast({ title: "Couldn't send the notification", error, unchanged: "It wasn't sent; your message is still in the form." });
    } finally {
      setNotifSending(false);
    }
  };

  const formatDate = (d: string | null) =>
    d ? new Date(d).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) : "—";

  const maskEmail = (email: string) => {
    const at = email.indexOf("@");
    if (at < 0) return "•••";
    const local = email.slice(0, at);
    return `${local[0] ?? ""}${"•".repeat(Math.min(local.length - 1, 6))}@${email.slice(at + 1)}`;
  };

  const maskPhone = (phone: string) => {
    const clean = phone.replace(/\D/g, "");
    if (clean.length < 4) return "••••";
    const visible = phone.slice(0, 3);
    const tail = phone.slice(-2);
    const masked = "•".repeat(Math.max(phone.length - 5, 3));
    return `${visible}${masked}${tail}`;
  };

  const openPaymentDetail = (payment: Payment) => {
    setSelectedPayment(payment);
    setPaymentDetailOpen(true);
  };

  const openRecordPaymentDialog = () => {
    // A member who is still covered - by the running
    // package or one already queued after it - starts the day after the last one ends;
    // anyone else starts today.
    const startDate = nextMembershipStartDateFor(
      memberships.map((m) => ({ ...m, plan: { plan_type: m.plan_type ?? null } })),
    );

    setPaymentForm({ ...INITIAL_PAYMENT_FORM, membership_start_date: startDate });
    // The last unsettled attempt is kept on purpose: the next try checks it first (useDeskPayment).
    deskPayment.clearFailure();
    setPaymentDialogOpen(true);
  };

  const handlePlanChange = (planId: string) => {
    const plan = paymentPlans.find((p) => p.id === planId);
    setPaymentForm((prev) => ({
      ...prev,
      plan_id: planId,
      amount: plan?.price || 0,
      // A Visit Pass starts today, beside whatever the person holds; a monthly package starts after the last one ends.
      membership_start_date: isVisitPass(plan)
        ? todayJakartaYmd()
        : nextMembershipStartDateFor(memberships.map((m) => ({ ...m, plan: { plan_type: m.plan_type ?? null } }))),
    }));
  };

  const handleRecordPayment = async () => {
    if (!member) return;

    if (!paymentForm.plan_id || !paymentForm.amount) {
      toast({ title: "Error", description: "Package and amount are required", variant: "destructive" });
      return;
    }

    setRecordingPayment(true);
    try {
      const result = await deskPayment.record({
        userId: member.id,
        userName: member.full_name || member.email,
        planId: paymentForm.plan_id,
        amount: paymentForm.amount,
        paymentMethod: paymentForm.payment_method,
        paidAt: paymentForm.paid_at,
        membershipStartDate: paymentForm.membership_start_date,
        notes: paymentForm.notes,
        proofFile: paymentForm.proof_file,
        processedBy: user?.id || null,
        plans,
      });
      if (result.status !== "done") {
        void refetch(); // not awaited: offline, a refetch waits for the connection
        return;
      }
      // A Visit Pass says what it gave: "2 credits · valid until Dec 2, 2026".
      const paidPlan = plans.find((p) => p.id === paymentForm.plan_id);
      const given = paidPlan ? visitPassResultLine(paidPlan, paymentForm.membership_start_date) : null;
      toast({ title: `Payment recorded. ${result.planName} activated.`, description: withRecoveredNote(given ?? undefined, result.recovered) });
      setPaymentDialogOpen(false);
      await refetch();
    } finally {
      setRecordingPayment(false);
    }
  };

  /** A raw status word in its tone (the colour comes from the status module or the rule below). */
  const statusBadge = (status: string | null, tone: StatusTone) => (
    <StatusChip tone={tone} className="capitalize">
      {(status || "unknown").replace("_", " ")}
    </StatusChip>
  );
  // A registration is done once active or completed; pending waits on the academy.
  const registrationTone = (status: string): StatusTone =>
    status === "cancelled" ? "error" : status === "pending" ? "warning" : status === "active" || status === "completed" ? "success" : "neutral";

  if (coachLinkId) {
    return <Navigate to={`/admin/coaches/${coachLinkId}`} replace />;
  }

  // A failed read is not "Member not found".
  const pageQueries = [coachLinkQuery, memberQuery];
  if (loadFailed(pageQueries)) {
    return <AdminLoadFailed title="Couldn't load this member" queries={pageQueries} />;
  }

  if (loading || coachLinkLoading) {
    return (
      <div className="space-y-6">
        <div className="h-40 bg-muted/30 rounded-xl animate-pulse" />
        <div className="h-96 bg-muted/30 rounded-xl animate-pulse" />
        <AdminSlowLine />
      </div>
    );
  }

  // The studio details and the agreements feed switches and an edit form: never shown on blanks
  // after a failed read - a save or a toggle from there would write over the real answers.
  const detailQueries = [memberRowQuery, agreementsQuery];
  if (loadFailed(detailQueries)) {
    return <AdminLoadFailed title="Couldn't load this member's details" queries={detailQueries} />;
  }

  if (!member) {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground">Member not found</p>
        <Button className="mt-4" onClick={() => navigate(backTarget)}>
          <ArrowLeft className="w-4 h-4 mr-2" /> {backLabel}
        </Button>
      </div>
    );
  }

  const attendedCount = bookings.filter((b) => b.status === "attended").length;

  const memberName = member.full_name || "member";
  const joinedDate = member.joined_at || member.created_at;
  const memberIsLegacy = isLegacyMember(joinedDate, goLiveDate, member.is_legacy_override);

  const daysBetween = (a: string, b: string) =>
    Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000);

  function timeSinceJoin(joinDate: string): string {
    const days = daysBetween(joinDate, new Date().toISOString());
    const years = Math.floor(days / 365);
    const months = Math.floor((days % 365) / 30);
    const rem = days % 30;
    if (years > 0) return `${years}y ${months}m`;
    if (months > 0) return `${months}m ${rem}d`;
    return `${days}d`;
  }

  const lastSeen = [...bookings]
    .filter((b) => b.status === "attended" && b.checked_in_at)
    .sort((a, b) => (b.checked_in_at! > a.checked_in_at! ? 1 : -1))[0]?.checked_in_at ?? null;

  const todayLocal = todayJakartaYmd();
  // The packages running today, and the ones already paid that start after them. A person may hold several at
  // once (a monthly package and a Visit Pass): the one counted by time is shown first. A Visit
  // Pass can have no end_date and is gated by bookings_remaining - the shared lifecycle rule reads it the same
  // way everywhere.
  const membershipTimeline = memberships.map((m) => ({ row: m, start_date: m.start_date, status: m.status, end_date: m.end_date, bookings_remaining: m.bookings_remaining, plan: { plan_type: m.plan_type ?? null } }));
  const runningRows = runningMemberships(membershipTimeline).map((t) => t.row);
  const activeMembership = runningRows[0] ?? null;
  const nextMemberships = upcomingMemberships(membershipTimeline).map((t) => t.row);
  const pastMemberships = memberships.filter((m) => !runningRows.includes(m) && !nextMemberships.includes(m));
  // Running + queued: what the member has paid for that is not over yet.
  const activeMemberships = runningRows.length + nextMemberships.length;
  const membershipsTotalPages = Math.max(1, Math.ceil(pastMemberships.length / membershipsRowsPerPage));
  const safeMembershipsPage = Math.min(membershipsCurrentPage, membershipsTotalPages);
  const membershipsPageStart = (safeMembershipsPage - 1) * membershipsRowsPerPage;
  const membershipsPageEndExclusive = membershipsPageStart + membershipsRowsPerPage;
  const pagedPastMemberships = pastMemberships.slice(membershipsPageStart, membershipsPageEndExclusive);

  const pagedPayments = payments.slice(paymentsPageStart, paymentsPageEndExclusive);
  const selectedPaymentTimeline = selectedPayment ? paymentTimeline(selectedPayment) : null;

  // The member the Family tab is about: a child is a bare `members.id`; an adult page is keyed
  // by the account id, which is also the guardian side of every link.
  const familySubject: FamilySubject = {
    memberId: familyMemberId,
    accountId: isChild ? null : member.id,
    name: member.full_name || "Unnamed member",
    dateOfBirth: member.date_of_birth,
    beltRank: member.belt_rank,
    beltStripes: member.belt_stripes,
    photoUrl: member.profile_photo_url,
  };

  const deduplicatedRegistrations = Object.values(
    registrations.reduce((acc, r) => {
      const key = r.registration_type ?? "unknown";
      if (!acc[key] || (r.created_at && acc[key].created_at && r.created_at < acc[key].created_at)) {
        acc[key] = r;
      }
      return acc;
    }, {} as Record<string, (typeof registrations)[0]>),
  );

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="MEMBER DETAIL"
        subtitle={<span data-help-private>{member.full_name || "Unnamed member"}</span>}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" data-help="member-detail-back" onClick={() => navigate(backTarget)}
              className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
              aria-label={backLabel}>
              <ArrowLeft className="w-4 h-4 text-foreground" />
            </button>
            {!isChild && (
              <button type="button" data-help="member-detail-notify" onClick={() => setNotifOpen(true)}
                className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
                aria-label="Send Notification">
                <Bell className="w-4 h-4 text-foreground" />
              </button>
            )}
            {/* A child member has no login of its own - it is reached through a guardian. A coach
                changes their own password or uses "Forgot password?"; the server refuses
                a coach target too. A moderator never gets this affordance at all. */}
            {!isChild && !holdsCoachProfile && !isModerator && (
              <ResetMemberPasswordButton
                userId={member.id}
                memberName={member.full_name || member.email}
                email={member.email}
              />
            )}
            {!editing ? (
              <button type="button" data-help="member-detail-edit" onClick={() => setEditing(true)}
                className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2">
                <Edit className="w-4 h-4" /> Edit Profile
              </button>
            ) : (
              <>
                <button type="button" data-help="member-detail-cancel-edit" onClick={() => setEditing(false)}
                  className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
                  aria-label="Cancel">
                  <X className="w-4 h-4 text-foreground" />
                </button>
                <button type="button" data-help="member-detail-save" onClick={handleSaveProfile} disabled={saving}
                  className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none">
                  <Save className="w-4 h-4" /> {saving ? "Saving…" : "Save"}
                </button>
              </>
            )}
          </div>
        }
      />

      <div data-help="member-detail-profile" className="bg-muted/30 p-4 sm:p-6 rounded-xl">
        {/* The four stats need ~670 px. Beside the profile they only fit from ~1800 px wide;
            below that they take their own full-width row instead of overflowing the card
            and squeezing the contact lines into each other. */}
        <div className="flex flex-col md:flex-row md:flex-wrap min-[1800px]:flex-nowrap items-start gap-6">
          {/* Ask's belt questions open here: the photo's ring is the belt. */}
          <div data-help="member-detail-belt" className="flex shrink-0">
            <BeltAvatar
              imageUrl={member.profile_photo_url || ''}
              beltRank={member.belt_rank || undefined}
              stripes={member.belt_stripes ?? 0}
              name={member.full_name || undefined}
              size="lg"
            />
          </div>
          <div className="flex-1 min-w-0">
            {editing ? (
              <div className="space-y-4">
                <div className="space-y-3">
                  <p className="text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-widest">Personal Info</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className={FORM_LABEL_CLS}>Full Name</Label>
                      <Input data-help-private {...registerProfile("full_name")} className={FORM_INPUT_CLS} />
                      {profileErrors.full_name && (
                        <p className="text-xs text-destructive">{profileErrors.full_name.message}</p>
                      )}
                    </div>
                    {/* A child member has no `users` row and no phone column on `members` -
                        `update_member_profile` doesn't accept one, so this field never saves
                        anything for a child. Show it only for adult accounts. */}
                    {!isChild && (
                      <div className="space-y-1.5">
                        <Label className={FORM_LABEL_CLS}>Phone</Label>
                        <PhoneNumberInput value={formPhone} onChange={(value) => setProfileValue("phone", value)} />
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <Label className={FORM_LABEL_CLS}>Date of Birth</Label>
                      <ThemedDatePicker {...birthDatePickerProps()} value={formDob} onChange={(value) => setProfileValue("date_of_birth", value)} />
                    </div>
                    <div data-help="member-detail-member-since" className="space-y-1.5">
                      <Label className={FORM_LABEL_CLS}>Member Since</Label>
                      <ThemedDatePicker value={formJoinedAt} onChange={(value) => setProfileValue("joined_at", value)} />
                      <p className="text-[11px] text-muted-foreground/70">The real date they started training. For a legacy member, use a date before this system went live.</p>
                    </div>
                    <div data-help="member-detail-classification" className="space-y-1.5">
                      <Label className={FORM_LABEL_CLS}>Classification</Label>
                      <Select value={formLegacy} onValueChange={(v) => setProfileValue("is_legacy_override", v)}>
                        <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "h-9 text-sm")}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="auto">Auto (by join date)</SelectItem>
                          <SelectItem value="legacy">Legacy member</SelectItem>
                          <SelectItem value="new">New member</SelectItem>
                        </SelectContent>
                      </Select>
                      <p className="text-[11px] text-muted-foreground/70">"Auto" follows the go-live date. Pick Legacy or New to set it manually.</p>
                    </div>
                    <div className="space-y-1.5">
                      <Label className={FORM_LABEL_CLS}>Gender</Label>
                      <Select value={formGender} onValueChange={(v) => setProfileValue("gender", v)}>
                        <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "h-9 text-sm")}>
                          <SelectValue placeholder="Select gender" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="male">Male</SelectItem>
                          <SelectItem value="female">Female</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
                <div className="space-y-3">
                  <p className="text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-widest">Emergency Contact</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className={FORM_LABEL_CLS}>Name</Label>
                      <Input {...registerProfile("emergency_contact_name")} className={FORM_INPUT_CLS} />
                    </div>
                    <div className="space-y-1.5">
                      <Label className={FORM_LABEL_CLS}>Phone</Label>
                      <PhoneNumberInput value={formEmergencyPhone} onChange={(value) => setProfileValue("emergency_contact_phone", value)} />
                    </div>
                  </div>
                </div>
                <div data-help="member-detail-studio-fields" className="space-y-3">
                  <p className="text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-widest">Registration Details</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {([
                      ["weight_kg", "Weight (kg)", "e.g. 68"],
                      ["height_cm", "Height (cm)", "e.g. 167"],
                      ["institution", isChild ? "School" : "School / Workplace", ""],
                      ["previous_academy", "Previous Academy / Gym", "If any"],
                    ] as [keyof StudioProfileForm, string, string][]).map(([key, label, placeholder]) => (
                      <div key={key} className="space-y-1.5">
                        <Label className={FORM_LABEL_CLS}>{label}</Label>
                        <Input
                          className={FORM_INPUT_CLS}
                          inputMode={key === "weight_kg" || key === "height_cm" ? "decimal" : undefined}
                          value={studioForm[key]}
                          placeholder={placeholder}
                          onChange={(e) => setStudioForm((f) => ({ ...f, [key]: e.target.value }))}
                        />
                      </div>
                    ))}
                    <StudioAnswerFields value={studioForm} onChange={(patch) => setStudioForm((f) => ({ ...f, ...patch }))} />
                    <div className="space-y-1.5">
                      <Label className={FORM_LABEL_CLS}>Registered For</Label>
                      <Select value={studioForm.program_interest || "unset"} onValueChange={(v) => setStudioForm((f) => ({ ...f, program_interest: v === "unset" ? "" : v }))}>
                        <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "h-9 text-sm")}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="unset">—</SelectItem>
                          {programOptions(classes, audienceForDob(formDob || member.date_of_birth).audience, studioForm.program_interest).map((o) => (<SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
                <div data-help="member-detail-health" data-help-private className="space-y-3">
                  <p className="text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-widest">Medical (confidential)</p>
                  <div className="space-y-1.5">
                    <Label className={FORM_LABEL_CLS}>Medical Conditions / Allergies</Label>
                    <Textarea className={FORM_TEXTAREA_CLS} rows={2} value={medicalForm} placeholder={`If none, write "${MEDICAL_NONE}"`} onChange={(e) => setMedicalForm(e.target.value)} />
                  </div>
                  {isChild && (
                    <div className="space-y-1.5">
                      <Label className={FORM_LABEL_CLS}>Comfort Note (coaches only)</Label>
                      <Textarea className={FORM_TEXTAREA_CLS} rows={2} value={supportForm} placeholder="Sensory, developmental, learning or medical considerations" onChange={(e) => setSupportForm(e.target.value)} />
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-3 mb-2 flex-wrap">
                  <h1 data-help-private className="text-2xl sm:text-4xl font-black tracking-wider text-primary break-words">{member.full_name || "Unnamed"}</h1>
                  {isCoach && <CoachChip size="md" />}
                  {member.belt_rank && (
                    <span className={`text-xs px-2 py-1 rounded font-medium ${BELT_BADGE[normalizeBelt(member.belt_rank)]}`}>
                      {beltCompactLabel(member.belt_rank, member.belt_stripes)}
                    </span>
                  )}
                  {beltWaiting && <StatusChip tone={BELT_WAITING_TONE} data-help="member-detail-belt-waiting">{BELT_WAITING_LABEL}</StatusChip>}
                  <span className="text-xs px-2 py-1 rounded font-medium bg-muted text-muted-foreground capitalize">{role}</span>
                  {member.is_active === false && <StatusChip tone="neutral">Inactive</StatusChip>}
                </div>
                {id && (
                  <MembershipStatusLine
                    memberKey={id}
                    isChild={isChild}
                    memberships={memberships.map((m) => ({ ...m, plan: { plan_type: m.plan_type ?? null } }))}
                  />
                )}
                <div data-help="member-detail-contact" className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground min-w-0">
                    <Mail className="w-4 h-4 shrink-0" />
                    <span data-help-private className={cn("min-w-0 break-all", !revealedFields.has("email") && "tracking-wider")}>
                      {revealedFields.has("email") ? member.email : maskEmail(member.email)}
                    </span>
                    <button
                      type="button"
                      data-help="member-detail-reveal"
                      onClick={() => toggleReveal("email")}
                      className="text-muted-foreground/40 hover:text-accent transition-colors shrink-0"
                      aria-label={revealedFields.has("email") ? "Hide email" : "Show email"}
                    >
                      {revealedFields.has("email") ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  {member.phone && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Phone className="w-4 h-4 shrink-0" />
                      <span data-help-private className={revealedFields.has("phone") ? "" : "tracking-wider"}>
                        {revealedFields.has("phone") ? member.phone : maskPhone(member.phone)}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleReveal("phone")}
                        className="text-muted-foreground/40 hover:text-accent transition-colors shrink-0"
                        aria-label={revealedFields.has("phone") ? "Hide phone" : "Show phone"}
                      >
                        {revealedFields.has("phone") ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  )}
                  {member.gender && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <User className="w-4 h-4 shrink-0" />
                      <span className="capitalize">{member.gender.replace(/_/g, " ")}</span>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <Calendar className="w-4 h-4 shrink-0" />
                    <span className="whitespace-nowrap">Joined {formatDate(joinedDate)}</span>
                    {joinedDate && (
                      <span className="whitespace-nowrap px-1.5 py-0.5 rounded bg-accent/10 text-accent text-xs font-semibold">
                        {timeSinceJoin(joinedDate)}
                      </span>
                    )}
                    {memberIsLegacy && (
                      <span className={cn("whitespace-nowrap text-xs", LEGACY_TAG_CLS)}>Legacy</span>
                    )}
                  </div>
                  {lastSeen && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Clock className="w-4 h-4 shrink-0" />
                      Last seen {new Date(lastSeen).toLocaleString("en-ID", { dateStyle: "medium", timeStyle: "short" })}
                    </div>
                  )}
                  {member.emergency_contact_name && (
                    <div data-help-private className="flex items-center gap-2 text-sm text-muted-foreground">
                      <User className="w-4 h-4 shrink-0" /> Emergency: {member.emergency_contact_name} {member.emergency_contact_phone && `(${member.emergency_contact_phone})`}
                    </div>
                  )}
                  {memberRow && (memberRow.weight_kg || memberRow.height_cm) && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <User className="w-4 h-4 shrink-0" /> {[memberRow.weight_kg && `${memberRow.weight_kg} kg`, memberRow.height_cm && `${memberRow.height_cm} cm`].filter(Boolean).join(" · ")}
                    </div>
                  )}
                  {memberRow?.institution && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground min-w-0">
                      <User className="w-4 h-4 shrink-0" /> <span className="min-w-0 break-words">{isChild ? "School" : "School / work"}: {memberRow.institution}</span>
                    </div>
                  )}
                  {memberRow?.residence_area && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground min-w-0">
                      <User className="w-4 h-4 shrink-0" /> <span className="min-w-0 break-words">Lives in {memberRow.residence_area}</span>
                    </div>
                  )}
                  {memberRow?.previous_academy && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground min-w-0">
                      <User className="w-4 h-4 shrink-0" /> <span className="min-w-0 break-words">Previously trained at {memberRow.previous_academy}</span>
                    </div>
                  )}
                  {memberRow?.referral_source && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground min-w-0">
                      <User className="w-4 h-4 shrink-0" /> <span className="min-w-0 break-words">Heard about us: {referralLabel(memberRow.referral_source)}</span>
                    </div>
                  )}
                  {memberRow?.program_interest && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground min-w-0">
                      <Calendar className="w-4 h-4 shrink-0" /> <span className="min-w-0 break-words">Registered for {programLabel(memberRow.program_interest, classes)}</span>
                    </div>
                  )}
                  <div data-help="member-detail-health-view" data-help-private className="flex items-start gap-2 text-sm text-muted-foreground min-w-0 sm:col-span-2">
                    <AlertTriangle className={cn("w-4 h-4 shrink-0 mt-0.5", memberRow?.medical_notes && !/^none$/i.test(memberRow.medical_notes.trim()) ? "text-amber-500" : "")} />
                    <span className="min-w-0 break-words">Medical: {memberRow?.medical_notes || "Not filled in"}</span>
                  </div>
                  {isChild && memberRow?.support_notes && (
                    <div data-help-private className="flex items-start gap-2 text-sm text-muted-foreground min-w-0 sm:col-span-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span className="min-w-0 break-words">Comfort note: {memberRow.support_notes}</span>
                    </div>
                  )}
                  <div data-help="member-detail-waiver" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground sm:col-span-2">
                    <FileCheck className="w-4 h-4 shrink-0" />
                    {waiverSignedAt
                      ? <span>Terms &amp; waiver accepted {new Date(waiverSignedAt).toLocaleDateString("en-ID", { dateStyle: "medium" })}{waiver?.policy_version ? ` (version ${waiver.policy_version})` : ""}</span>
                      : <span className="text-amber-600">Terms &amp; waiver not accepted yet</span>}
                    <StatusChip tone={noPhotos ? "error" : "success"}>{noPhotos ? "No photos" : "Photos allowed"}</StatusChip>
                    <button type="button" data-help="member-detail-media" onClick={toggleMediaConsent} disabled={mediaSaving}
                      className="text-xs font-semibold text-accent hover:underline disabled:opacity-50">
                      {noPhotos ? "Allow photos" : "Mark no photos"}
                    </button>
                  </div>
                  {familyMemberId && !isCoach && (
                    <TrainingReadinessCard
                      memberId={familyMemberId}
                      memberName={member.full_name || "this member"}
                      isChild={isChild}
                      accountId={isChild ? null : id ?? null}
                      guardians={((family.guardians ?? []) as Record<string, unknown>[])
                        .filter((g) => typeof g.account_id === "string" && g.verification_status !== "rejected")
                        .map((g) => ({ accountId: g.account_id as string, name: String(g.full_name ?? "Guardian"), verified: g.verification_status === "verified" }))}
                      onChanged={() => void queryClient.invalidateQueries({ queryKey: ["admin", "member-detail", id] })}
                    />
                  )}
                </div>
              </>
            )}
          </div>

          <StatBar
            className="bg-transparent rounded-none overflow-visible w-full min-[1800px]:w-auto min-[1800px]:shrink-0"
            itemClassName="border-l-0"
            stats={[
              { label: "Classes Attended", value: attendedCount },
              { label: "Active Package",   value: activeMemberships },
              { label: "Total Payments",   value: payments.length },
              { label: "Member Since",     value: formatDate(joinedDate), valueClass: "text-xl leading-tight whitespace-nowrap" },
            ]}
          />
        </div>
      </div>

      <MemberAttentionStrip
        items={memberAttention}
        onOpen={openAttention}
        linkFor={(item) => (item.kind === "package_request" ? packageRequestUrl(item.itemId) : null)}
        canOpen={(item) => item.kind !== "package_request" || canOpenPayments}
      />
      {member && (
        <PromoteBeltDialog
          open={verifyBeltOpen}
          onOpenChange={setVerifyBeltOpen}
          name={member.full_name || ""}
          division={isChild ? beltDivisionForMemberType("child", member.date_of_birth) : beltDivisionForAge(member.date_of_birth)}
          dateOfBirth={member.date_of_birth}
          current={{ belt_rank: member.belt_rank, belt_stripes: member.belt_stripes }}
          saving={savingBelt}
          waiting={beltWaiting}
          onSave={saveBelt}
        />
      )}

      {/* Tabs - five of them beside a wide action, so they are a dropdown below `lg` */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 lg:gap-4">
          <div data-help="member-detail-tabs">
            <AdminTabsBar
              value={activeTab}
              onValueChange={setActiveTab}
              items={[
                { value: "attendance", label: "Attendance" },
                { value: "memberships", label: "Memberships" },
                { value: "payments", label: "Payments", attention: attentionTabs.payments },
                { value: "registrations", label: "Registrations", hidden: isChild },
                { value: "family", label: "Family", attention: attentionTabs.family },
                { value: "competitions", label: "Competitions" },
              ]}
            />
          </div>
          {!isChild && (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" data-help="member-detail-create-invoice"
                onClick={() => navigate(`/admin/memberships/payments?tab=invoices&create=${member.id}&member=${member.id}`)}
                className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors flex items-center justify-center gap-2 shrink-0 whitespace-nowrap">
                <span className="text-xl leading-none">+</span>Create Invoice
              </button>
              <button type="button" data-help="member-detail-update-membership" onClick={openRecordPaymentDialog}
                className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center justify-center gap-2 shrink-0 whitespace-nowrap">
                <span className="text-xl leading-none">+</span>Update Membership Status
              </button>
            </div>
          )}
        </div>

        <TabsContent value="family" data-help="member-detail-family" className="mt-6">
          <MemberFamilyTab subject={familySubject} isChild={isChild} family={family} canDecide={canDecideGuardianLinks} canInvoice={canOpenPayments} />
        </TabsContent>

        <TabsContent value="competitions" data-help="member-detail-competitions" className="mt-6">
          <MemberCompetitionsTab memberId={familyMemberId} />
        </TabsContent>

        <TabsContent value="attendance" data-help="member-detail-attendance" className="space-y-3 mt-6">
          {attendedBookings.length === 0 ? (
            <p className="text-center py-12 text-muted-foreground">No attended classes yet</p>
          ) : (
            <>
              <div className="bg-muted/30 rounded-xl overflow-x-auto">
                <table className="w-full min-w-[760px]">
                  <thead className="bg-muted/50 sticky top-0 z-10">
                    <tr className="border-b border-accent/20">
                      <th className="text-left p-3 font-black text-xs">Class</th>
                      <th className="text-left p-3 font-black text-xs">Instructor</th>
                      <th className="text-left p-3 font-black text-xs">Time Slot</th>
                      <th className="text-left p-3 font-black text-xs">Date</th>
                      <th className="text-left p-3 font-black text-xs">Checked In</th>
                      <th className="text-left p-3 font-black text-xs">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedBookings.map((b) => {
                      // The row opens that session on Bookings; the Instructor name opens Coach Detail.
                      const session = { type: "session", date: b.booking_date, scheduleId: b.schedule_id } as const;
                      return (
                      <tr
                        key={b.id}
                        data-help="member-detail-attendance-row"
                        className={cn("border-b border-accent/10 hover:bg-muted/20 transition-colors", resolveRecord(session) && RECORD_ROW_CLS)}
                      >
                        <td className="p-3 text-sm font-semibold"><RecordRowLink to={session}>{b.class_name || "Unknown Class"}</RecordRowLink></td>
                        <td className="p-3 text-sm">
                          {b.instructor ? <RecordLink to={{ type: "coach", id: coachIdOf(b.instructor) }}>{b.instructor}</RecordLink> : "—"}
                        </td>
                        <td className="p-3 text-sm">{b.class_time || "—"}</td>
                        <td className="p-3 text-sm">{formatDate(b.booking_date)}</td>
                        <td className="p-3 text-xs text-muted-foreground">
                          {b.checked_in_at ? new Date(b.checked_in_at).toLocaleTimeString() : "—"}
                        </td>
                        <td className="p-3">{statusBadge(b.status, bookingStatusTone(b.status))}</td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="pr-20">
                <DataPaginationControls
                  totalItems={attendedBookings.length}
                  currentPage={safeAttendancePage}
                  totalPages={attendanceTotalPages}
                  rowsPerPage={attendanceRowsPerPage}
                  onRowsPerPageChange={(rows) => {
                    setAttendanceRowsPerPage(rows);
                    setAttendanceCurrentPage(1);
                  }}
                  onPageChange={setAttendanceCurrentPage}
                />
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="memberships" data-help="member-detail-memberships" className="space-y-4 mt-6">
          {/* One card per package running today - a Visit Pass shows its credits left, a dated package its days */}
          {runningRows.length > 0 ? (
            runningRows.map((running) => {
              const hasEndDate = !!running.end_date;
              const usedDays = hasEndDate ? Math.max(0, daysBetween(running.start_date, todayLocal) + 1) : 0;
              const totalDays = hasEndDate ? Math.max(1, daysBetween(running.start_date, running.end_date) + 1) : 1;
              const remainingDays = hasEndDate ? Math.max(0, daysBetween(todayLocal, running.end_date)) : 0;
              const progressPct = Math.min(100, Math.round((usedDays / totalDays) * 100));
              const isPass = isVisitPass({ plan_type: running.plan_type });
              const meta = membershipStatusMeta(
                getMembershipLifecycleStatus({ ...running, plan: { plan_type: running.plan_type ?? null } }),
              );
              return (
                <div key={running.id} data-help="member-detail-active-membership" className="bg-muted/30 rounded-xl p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                      <p className="text-xs text-muted-foreground mb-1">{isPass ? "Visit Pass" : "Active Package"}</p>
                      <p className="font-black text-lg text-primary">{running.plan_name || "—"}</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {hasEndDate
                          ? `${formatDate(running.start_date)} – ${formatDate(running.end_date)}`
                          : `Since ${formatDate(running.start_date)} · no expiry date`}
                      </p>
                    </div>
                    <StatusChip tone={meta.tone}>{meta.label}</StatusChip>
                  </div>
                  {isPass && (
                    <p data-help="member-detail-pass-credits" className="text-sm font-semibold text-foreground">
                      {creditsText(running.bookings_remaining ?? 0)} left
                      <span className="font-normal text-muted-foreground">
                        {running.end_date ? ` · valid until ${formatDate(running.end_date)}` : " · no end date"}
                      </span>
                    </p>
                  )}
                  {hasEndDate && !isPass ? (
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>{usedDays} days used</span>
                        <span>{remainingDays} days remaining</span>
                      </div>
                      <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                        <div
                          className="bg-accent h-2 rounded-full transition-all"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                      <p className="text-xs text-muted-foreground text-right">{progressPct}%</p>
                    </div>
                  ) : null}
                </div>
              );
            })
          ) : (
            <div className="bg-muted/30 rounded-xl p-8 text-center">
              <p className="text-muted-foreground text-sm">No active membership</p>
            </div>
          )}

          {/* Paid in advance: waits for the running package to end */}
          {nextMemberships.map((next) => (
            <div key={next.id} data-help="member-detail-next-membership" className="rounded-xl border border-sky-500/30 bg-sky-500/5 p-5">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Next Package</p>
                  <p className="font-black text-lg text-primary">{next.plan_name || "—"}</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {next.end_date
                      ? `${formatDate(next.start_date)} – ${formatDate(next.end_date)}`
                      : `From ${formatDate(next.start_date)}`}
                  </p>
                </div>
                <StatusChip tone="success">starts {formatDate(next.start_date)}</StatusChip>
              </div>
              <p className="text-xs text-muted-foreground mt-3">
                Already paid. It starts the day after {activeMembership?.end_date ? `the current package ends (${formatDate(activeMembership.end_date)})` : "the current package ends"}.
              </p>
            </div>
          ))}

          {pastMemberships.length > 0 && (
            <div data-help="member-detail-past-memberships" className="space-y-3">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Past Memberships</p>
              <div className="bg-muted/30 rounded-xl overflow-x-auto">
                <table className="w-full min-w-[680px]">
                  <thead className="bg-muted/50 sticky top-0 z-10">
                    <tr className="border-b border-accent/20">
                      <th className="text-left p-3 font-black text-xs">Package</th>
                      <th className="text-left p-3 font-black text-xs">Start Date</th>
                      <th className="text-left p-3 font-black text-xs">End Date</th>
                      <th className="text-left p-3 font-black text-xs">Duration</th>
                      <th className="text-left p-3 font-black text-xs">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedPastMemberships.map((m) => (
                      <tr key={m.id} className="border-b border-accent/10 hover:bg-muted/20 transition-colors">
                        <td className="p-3 text-sm font-semibold">{m.plan_name || "—"}</td>
                        <td className="p-3 text-sm">{formatDate(m.start_date)}</td>
                        <td className="p-3 text-sm">{formatDate(m.end_date)}</td>
                        <td className="p-3 text-sm text-muted-foreground">
                          {m.start_date && m.end_date ? `${daysBetween(m.start_date, m.end_date) + 1}d` : "—"}
                        </td>
                        <td className="p-3">
                          {(() => {
                            // A spent Visit Pass whose date still runs reads "All visits used", not Expired.
                            const meta = membershipRowChip({
                              status: m.status,
                              end_date: m.end_date,
                              bookings_remaining: m.bookings_remaining,
                              plan: { plan_type: m.plan_type ?? null },
                            });
                            return (
                              <StatusChip tone={meta.tone}>{meta.label}</StatusChip>
                            );
                          })()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="pr-20">
                <DataPaginationControls
                  totalItems={pastMemberships.length}
                  currentPage={safeMembershipsPage}
                  totalPages={membershipsTotalPages}
                  rowsPerPage={membershipsRowsPerPage}
                  onRowsPerPageChange={(rows) => {
                    setMembershipsRowsPerPage(rows);
                    setMembershipsCurrentPage(1);
                  }}
                  onPageChange={setMembershipsCurrentPage}
                />
              </div>
            </div>
          )}

          {memberships.length === 0 && (
            <p className="text-center py-12 text-muted-foreground">No memberships yet</p>
          )}
        </TabsContent>

        <TabsContent value="payments" data-help="member-detail-payments" className="space-y-3 mt-6">
          <div className="bg-muted/30 rounded-xl overflow-x-auto">
            <table className="w-full min-w-[680px]">
              <thead className="bg-muted/50 sticky top-0 z-10">
                <tr className="border-b border-accent/20">
                  <th className="text-left p-3 font-black text-xs">Timestamp</th>
                  <th className="text-left p-3 font-black text-xs">Invoice</th>
                  <th className="text-left p-3 font-black text-xs">Package</th>
                  <th className="text-left p-3 font-black text-xs">Status</th>
                  <th className="text-left p-3 font-black text-xs">Proof</th>
                </tr>
              </thead>
              <tbody>
                {payments.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center py-12 text-muted-foreground">No payments yet</td>
                  </tr>
                ) : (
                  pagedPayments.map((p) => {
                    const status = paymentStatusMeta(p.status);
                    return (
                      <tr
                        key={p.id}
                        className="border-b border-accent/10 hover:bg-muted/20 cursor-pointer"
                        onClick={() => openPaymentDetail(p)}
                      >
                        <td className="p-3 text-xs text-muted-foreground whitespace-nowrap">
                          {formatPaymentMoment(p.uploaded_at ?? p.created_at)}
                        </td>
                        <td className="p-3 text-sm whitespace-nowrap">{p.invoice?.invoice_number || "—"}</td>
                        <td data-help-private className="p-3 text-sm max-w-[320px] break-words">
                          <span className="font-semibold">{p.plan_name || "—"}</span>
                          {status.kind === "denied" && p.rejection_reason && (
                            <span className="block text-xs text-muted-foreground mt-0.5">{reasonWithNote(p.rejection_reason, p.rejection_note)}</span>
                          )}
                        </td>
                        <td className="p-3">
                          <StatusChip tone={status.tone}>{status.label}</StatusChip>
                        </td>
                        <td className="p-3 text-xs text-muted-foreground">
                          {p.payment_proof_url ? <ProofMiniThumb value={p.payment_proof_url} /> : "—"}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {payments.length > 0 && (
            <div className="pr-20">
              <DataPaginationControls
                totalItems={payments.length}
                currentPage={safePaymentsPage}
                totalPages={paymentsTotalPages}
                rowsPerPage={paymentsRowsPerPage}
                onRowsPerPageChange={(rows) => {
                  setPaymentsRowsPerPage(rows);
                  setPaymentsCurrentPage(1);
                }}
                onPageChange={setPaymentsCurrentPage}
              />
            </div>
          )}
        </TabsContent>

        <TabsContent value="registrations" data-help="member-detail-registrations" className="space-y-3 mt-6">
          {deduplicatedRegistrations.length === 0 ? (
            <p className="text-center py-12 text-muted-foreground">No registrations yet</p>
          ) : (
            <div className="space-y-3">
              {deduplicatedRegistrations.map((r) => (
                <div key={r.id} className="bg-muted/30 rounded-xl p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="space-y-1">
                      <p className="text-xs text-muted-foreground">Registered</p>
                      <p className="font-semibold text-sm">
                        {r.registered_at || r.created_at
                          ? new Date(r.registered_at || r.created_at!).toLocaleString("en-ID", {
                              dateStyle: "long",
                              timeStyle: "short",
                            })
                          : "—"}
                      </p>
                    </div>
                    {statusBadge(r.status || "active", registrationTone(r.status || "active"))}
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs px-2 py-0.5 rounded bg-muted text-muted-foreground font-medium capitalize">
                      {(r.registration_type || "new member").replace(/_/g, " ")}
                    </span>
                    {r.plan_name && (
                      <span className="text-xs text-muted-foreground">{r.plan_name}</span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground italic">
                    This record represents the member's initial onboarding event.
                  </p>
                </div>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={notifOpen} onOpenChange={setNotifOpen}>
        <DialogContent className="max-w-md w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
          <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
            <DialogTitle className="text-2xl font-black tracking-wider">
              <span className="text-muted-foreground/50">SEND</span>{" "}
              <span className="text-foreground">NOTIFICATION</span>
            </DialogTitle>
            <p data-help-private className="text-xs text-muted-foreground mt-1">To: {member.full_name || member.email}</p>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4
            [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent
            [&::-webkit-scrollbar-thumb]:bg-sage/40 [&::-webkit-scrollbar-thumb]:rounded-full
            [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
            style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}>
            <div className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>Title *</Label>
              <Input data-help="member-detail-notif-title" value={notifTitle} onChange={(e) => setNotifTitle(e.target.value)} placeholder="Notification title" maxLength={100}
                className={FORM_INPUT_CLS} />
            </div>
            <div className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>Message *</Label>
              <Textarea data-help="member-detail-notif-message" value={notifMessage} onChange={(e) => setNotifMessage(e.target.value)} placeholder="Write your message..." rows={4} maxLength={500}
                className={FORM_TEXTAREA_CLS} />
            </div>
          </div>
          <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
            <button type="button" onClick={() => setNotifOpen(false)}
              className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors">
              Cancel
            </button>
            <button type="button" data-help="member-detail-notif-send" onClick={handleSendNotification} disabled={notifSending || !notifTitle.trim() || !notifMessage.trim()}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none">
              <Send className="w-4 h-4" /> {notifSending ? "Sending…" : "Send Notification"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={paymentDetailOpen} onOpenChange={setPaymentDetailOpen}>
        <DialogContent className="max-w-2xl w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
          <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
            <DialogTitle className="text-2xl font-black tracking-wider">
              <span className="text-muted-foreground/50">PAYMENT</span>{" "}
              <span className="text-foreground">DETAIL</span>
            </DialogTitle>
          </DialogHeader>
          {selectedPayment && (
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4
              [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent
              [&::-webkit-scrollbar-thumb]:bg-sage/40 [&::-webkit-scrollbar-thumb]:rounded-full
              [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
              style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}>
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="bg-card border border-border rounded-xl p-4 space-y-2 text-sm">
                  <p><span className={FORM_LABEL_CLS}>Payment ID</span><br /><span className="font-mono text-xs break-all">{selectedPayment.id}</span></p>
                  <p>
                    <span className={FORM_LABEL_CLS}>Invoice</span><br />
                    {/* → that invoice on Payments; the package stays plain. */}
                    {selectedPayment.invoice
                      ? <RecordLink to={{ type: "invoice", id: selectedPayment.invoice.id }}>{selectedPayment.invoice.invoice_number}</RecordLink>
                      : "—"}
                  </p>
                  <p><span className={FORM_LABEL_CLS}>Package</span><br />{selectedPayment.plan_name || "—"}</p>
                  <p><span className={FORM_LABEL_CLS}>Membership ID</span><br /><span className={cn(selectedPayment.membership_id && "font-mono text-xs")}>{paymentMembershipLabel(selectedPayment)}</span></p>
                </div>
                <div className="bg-card border border-border rounded-xl p-4 space-y-2 text-sm">
                  <p><span className={FORM_LABEL_CLS}>Amount</span><br /><span className="font-black text-accent">{formatIDR(selectedPayment.amount)}</span></p>
                  <p><span className={FORM_LABEL_CLS}>Method</span><br />{paymentMethodLabel(selectedPayment.payment_method)}</p>
                  <p><span className={FORM_LABEL_CLS}>Status</span><br /><StatusChip tone={paymentStatusMeta(selectedPayment.status).tone}>{paymentStatusMeta(selectedPayment.status).label}</StatusChip></p>
                </div>
              </div>
              {/* Only the transfer date comes from the member; every time below is one the app recorded itself. */}
              <div className="bg-card border border-border rounded-xl p-4 grid gap-x-6 gap-y-2 sm:grid-cols-2 text-sm">
                <p><span className={FORM_LABEL_CLS}>Transfer Date</span> <span className="text-[11px] text-muted-foreground">as entered on the form</span><br />{formatTransferDate(selectedPayment.paid_at)}</p>
                {selectedPaymentTimeline?.entries.map((entry) => (
                  <p key={entry.label}><span className={FORM_LABEL_CLS}>{entry.label}</span><br />{formatPaymentMoment(entry.at)}</p>
                ))}
                {selectedPaymentTimeline?.actorLabel && (
                  <p><span className={FORM_LABEL_CLS}>{selectedPaymentTimeline.actorLabel}</span><br />{selectedPayment.processed_by_name || "—"}</p>
                )}
              </div>
              {selectedPayment.rejection_reason && (
                <div className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Reason for Declining</Label>
                  <div className="whitespace-pre-wrap rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-foreground/80">
                    {reasonWithNote(selectedPayment.rejection_reason, selectedPayment.rejection_note)}
                  </div>
                </div>
              )}
              <div className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Notes</Label>
                <div className="bg-card border border-border rounded-xl p-3 text-sm text-muted-foreground">{selectedPayment.notes || "—"}</div>
              </div>
              <div className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Payment Proof</Label>
                {selectedPayment.payment_proof_url ? (
                  <PaymentProofThumbnail
                    url={selectedPayment.payment_proof_url}
                    alt="Payment proof"
                    onOpenImage={setProofLightboxSrc}
                    imageClassName="max-h-72"
                    pdfFrameClassName="h-80"
                  />
                ) : (
                  <div className="bg-card border border-border rounded-xl p-3">
                    <p className="text-xs text-muted-foreground">No proof uploaded.</p>
                  </div>
                )}
              </div>
            </div>
          )}
          <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0">
            <button type="button" onClick={() => setPaymentDetailOpen(false)}
              className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors">
              Close
            </button>
          </DialogFooter>
          <ImageLightbox
            src={proofLightboxSrc}
            alt="Payment proof"
            open={!!proofLightboxSrc}
            onOpenChange={(open) => { if (!open) setProofLightboxSrc(null); }}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={paymentDialogOpen} onOpenChange={setPaymentDialogOpen}>
        <DialogContent className="max-w-2xl w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
          <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
            <DialogTitle className="text-2xl font-black tracking-wider">
              <span className="text-muted-foreground/50">UPDATE</span>{" "}
              <span className="text-foreground">MEMBERSHIP STATUS</span>
            </DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4
            [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent
            [&::-webkit-scrollbar-thumb]:bg-sage/40 [&::-webkit-scrollbar-thumb]:rounded-full
            [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
            style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}>
            <div className="bg-card border border-border rounded-xl p-3">
              <p className={FORM_LABEL_CLS}>Member</p>
              <p data-help-private className="font-semibold mt-0.5">{member.full_name || member.email}</p>
            </div>

                <div className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Package *</Label>
                  <Select value={paymentForm.plan_id} onValueChange={handlePlanChange}>
                    <SelectTrigger data-help="member-detail-payment-package" className={FORM_SELECT_TRIGGER_CLS}><SelectValue placeholder="Select package" /></SelectTrigger>
                    <SelectContent>
                      {paymentPlans.length === 0 && <div className="px-2 py-1.5 text-sm text-muted-foreground">No package for this age group.</div>}
                      {paymentPlans.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name} — {isVisitPass(p) ? `${visitPassTermsText(p)} — ` : ""}{formatIDR(p.price)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <PackageFitNote
                    audience={paymentAudience.audience}
                    age={paymentAudience.age}
                    plan={paymentPlans.find((p) => p.id === paymentForm.plan_id) ?? null}
                    classes={classes}
                    startDate={paymentForm.membership_start_date}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label className={FORM_LABEL_CLS}>Amount (IDR) *</Label>
                    <Input data-help="member-detail-payment-amount" type="number" value={paymentForm.amount} onChange={(e) => setPaymentForm((prev) => ({ ...prev, amount: Number(e.target.value) || 0 }))}
                      className={FORM_INPUT_CLS} />
                  </div>
                  <div className="space-y-1.5">
                    <Label className={FORM_LABEL_CLS}>Method</Label>
                    <Select value={paymentForm.payment_method} onValueChange={(value) => setPaymentForm((prev) => ({ ...prev, payment_method: value }))}>
                      <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                        <SelectItem value="cash">Cash</SelectItem>
                        <SelectItem value="other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Payment Date</Label>
                  <ThemedDatePicker className="mt-0" value={paymentForm.paid_at} onChange={(value) => setPaymentForm((prev) => ({ ...prev, paid_at: value }))} />
                </div>

                <div data-help="member-detail-payment-start" className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>New Package Start Date *</Label>
                  <ThemedDatePicker className="mt-0" value={paymentForm.membership_start_date} onChange={(value) => setPaymentForm((prev) => ({ ...prev, membership_start_date: value }))} allowClear={false} />
                </div>

                <div className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Notes (optional)</Label>
                  <Textarea value={paymentForm.notes} onChange={(e) => setPaymentForm((prev) => ({ ...prev, notes: e.target.value }))} rows={2}
                    className={FORM_TEXTAREA_CLS} />
                </div>

                <div data-help="member-detail-payment-proof" className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Payment Proof (required)</Label>
                  {paymentForm.proof_file ? (
                    <div className="flex items-center gap-2 bg-card border border-border/60 rounded-xl px-3 py-2">
                      <span className="text-sm truncate flex-1">{paymentForm.proof_file.name}</span>
                      <button type="button" onClick={() => setPaymentForm((prev) => ({ ...prev, proof_file: null }))}
                        className="rounded-lg p-1 text-destructive hover:bg-destructive/10 transition-colors shrink-0">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <label className="flex items-center justify-center gap-2 p-6 border-2 border-dashed border-accent/30 rounded-xl cursor-pointer hover:border-accent/60 transition-colors">
                      <Upload className="w-5 h-5 text-muted-foreground" />
                      <span className="text-sm text-muted-foreground">Click to upload proof image</span>
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) setPaymentForm((prev) => ({ ...prev, proof_file: file }));
                      }} />
                    </label>
                  )}
                </div>

                {deskPayment.failure && <PaymentActionFailure kind="record" result={deskPayment.failure} onRetry={handleRecordPayment} />}
          </div>
            <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
              <button type="button" onClick={() => setPaymentDialogOpen(false)}
                className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors">
                Cancel
              </button>
              <button type="button" data-help="member-detail-payment-submit" onClick={handleRecordPayment} disabled={recordingPayment || !paymentForm.plan_id || !paymentForm.proof_file || !paymentForm.membership_start_date}
                className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none">
                <Save className="w-4 h-4" /> {recordingPayment ? "Processing…" : "Update Membership Status"}
              </button>
            </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
