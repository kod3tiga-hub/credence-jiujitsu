import { useEffect, useState, type ReactNode } from "react";
import { failureText } from "@/lib/offline";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { audienceForDob } from "@/lib/packageAudience";
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { z } from "zod";
import { useAuthContext } from "@/contexts/AuthContext";
import { useMemberContext } from "@/contexts/MemberContext";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { useAdminWhatsApp } from "@/hooks/useMembership";
import { useClasses, usePageSection, useLocation as useAcademyLocation } from "@/hooks/useContent";
import { daysUntil, useMemberTraining, usePortalMember, usePortalMembership, type PortalMembership } from "@/hooks/useMemberPortal";
import { useMemberFriendships } from "@/hooks/useMemberFriendships";
import { useMemberOrders } from "@/hooks/usePortalShop";
import {
  useBeltHistory, useChildProfile, useOwnHealth, useOwnProfile, useProfilePhoto, useSaveChildProfile, useSaveMemberDetails,
  useSaveOwnProfile, useSubmitStory, type ChildProfile, type OwnHealth, type OwnProfile,
} from "@/hooks/usePortalProfile";
import {
  MEDICAL_NONE, medicalNotesError, programLabel, programOptions, studioProfileErrors, studioProfileFromRow, studioProfilePayload,
  REFERRAL_CHANNELS, REFERRAL_DETAIL_MAX, referralChannelOption, RESIDENCE_AREAS, RESIDENCE_OTHER, studioColumnOf,
  type StudioProfileForm,
} from "@/lib/memberProfileFields";
import { attendedInARow, profileIdentity, trainingTimeOfDay } from "@/services/portal/memberTraining";
import { getSectionDefaults } from "@/lib/pageSectionDefaults";
import { academyAddress } from "@/lib/academyLocation";
import { ADULT_BELT_COLORS } from "@/lib/beltUtils";
import { BELT_LOCKED_NOTE, isDeclaredBeltLocked } from "@/lib/beltVerification";
import { dayMonthYear, mediumDate } from "@/lib/portalFormat";
import { toast } from "@/hooks/use-toast";
import { failureSentence } from "@/lib/failureMessage";
import { cn } from "@/lib/utils";
import { beltName, beltRingColor, beltSwatchStyle, beltWithStripes, firstNameOf } from "@/components/portal/portalTheme";
import {
  StickyActionBar, RowChevron, ChevronRow, DateField, DESKTOP_FIELD, DESKTOP_SELECT, PageTitle, PButton, PortalPhoneInput, PortalSelect, PHONE_FIELD, SelectField,
  PRIMARY_BTN, SECONDARY_BTN, SectionLabel, CountUp, PHOTO_OVERLAY, PortalAvatar, BeltStrip, READ_ONLY_FIELD, type PickerOption,
} from "@/components/portal/PortalUI";
import { GuardianContactToggle, useGuardianContact } from "@/components/portal/GuardianContactToggle";
import { PORTAL_PATHS } from "@/components/portal/portalRoutes";
import { NotificationSettings, PrivacySettings, replayTour } from "@/components/portal/SettingsPanels";
import { useCoverPhoto, usePortalSettings } from "@/hooks/usePortalSettings";
import { ProfileCard, ProfileLayout, PROFILE_PATHS, type ProfileSection } from "@/components/portal/ProfileLayout";
import { PasswordDialog, PhotoDialog } from "@/components/portal/ProfileDialogs";
import { ImageUploadField } from "@/components/shared/ImageUploadField";
import { LogoutDialog } from "@/components/portal/MemberShell";
import { birthDatePickerProps } from "@/lib/datePickerRanges";
import { isPhoneTakenError, PHONE_TAKEN_MESSAGE } from "@/lib/phoneNumber";
import { RichText } from "@/components/shared/RichText";
import { richBodyHtml } from "@/lib/richText";
import { SignedWaiversList } from "@/components/portal/SignedWaiversList";

/**
 * Profile. Desktop: a section nav with Overview, Personal info, BJJ info, Family,
 * Friends, Account, Language, Share your story and Legal. Phone: the profile hub, Personal
 * Information, one form per section (each with its own Save), App Settings, Share Your Story,
 * Language and Legal. A selected child shows and edits that child's details
 * (`update_member_profile`).
 *
  * Left out for lack of data: notification and privacy preferences, and a second language (the
  * app is English only). Belt columns are never written here.
 */

type Screen = "hub" | "personal" | "edit" | "settings" | "story" | "language" | "legal" | "notifications" | "privacy";
type EditSection = "personal" | "details" | "health" | "bjj" | "bio" | "emergency" | "account" | "belt";

function useRoute(): { screen: Screen; edit: EditSection | null; kind: string } {
  const { pathname } = useLocation();
  const params = useParams();
  const sub = pathname.replace(/\/+$/, "").replace(/^\/(user\/)?profile\/?/, "");
  if (sub.startsWith("edit/")) return { screen: "edit", edit: (params.section as EditSection) || "personal", kind: "" };
  if (sub.startsWith("legal")) return { screen: "legal", edit: null, kind: params.kind || "terms" };
  if (sub === "personal" || sub === "settings" || sub === "story" || sub === "language" || sub === "notifications" || sub === "privacy") return { screen: sub, edit: null, kind: "" };
  return { screen: "hub", edit: null, kind: "" };
}

const desktopSectionOf = (screen: Screen, edit: EditSection | null): ProfileSection => {
  if (screen === "edit") return edit === "bjj" || edit === "belt" ? "bjj" : edit === "account" ? "account" : "personal";
  if (screen === "personal") return "personal";
  if (screen === "story" || screen === "language" || screen === "legal" || screen === "notifications" || screen === "privacy") return screen;
  return "overview";
};

// Male / Female, as on the studio's form - the database refuses anything else
// (users/members gender CHECK).
const GENDERS: PickerOption[] = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
];
const EXPERIENCE: PickerOption[] = [
  { value: "beginner", label: "Beginner" },
  { value: "some_experience", label: "Some Experience" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
];
const BELTS: PickerOption[] = ADULT_BELT_COLORS.map((c) => ({ value: c, label: beltName(c) }));
const YES_NO: PickerOption[] = [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }];

const personalSchema = z.object({
  full_name: z.string().trim().min(2, "Full Name is required.").max(100, "Name is too long."),
  phone: z.string().max(20, "Phone number is too long.").optional().or(z.literal("")),
  emergency_contact_name: z.string().max(100, "Contact name is too long.").optional().or(z.literal("")),
  emergency_contact_phone: z.string().max(20, "Contact phone is too long.").optional().or(z.literal("")),
  bio: z.string().max(500, "Bio must be 500 characters or less.").optional().or(z.literal("")),
});

const maskDob = (dob: string | null | undefined) => (dob ? `•• ••••• ${dob.slice(0, 4)}` : "Not set");

function useProfileData() {
  const { user } = useAuthContext();
  const { activeMember } = useMemberContext();
  const member = usePortalMember();
  const training = useMemberTraining();
  const membership = usePortalMembership();
  const own = useOwnProfile();
  const child = useChildProfile(member.isChild ? activeMember?.id ?? null : null);
  const health = useOwnHealth();
  const { data: classes = [] } = useClasses();
  const { data: fr } = useMemberFriendships();
  const { data: orders = [] } = useMemberOrders();
  const stats = training.stats;
  const since = member.isChild ? child.data?.joined_at || child.data?.created_at || null : own.data?.joined_at || own.data?.created_at || null;
  const identity = profileIdentity({
    audience: member.audience,
    topClass: stats?.mix[0]?.name ?? null,
    timeOfDay: trainingTimeOfDay(training.bookings),
    since,
  });
  return {
    user, member, training, stats, membership: membership.data ?? null, own: own.data, child: child.data,
    health: health.data ?? null, classes,
    friends: fr?.friends.length ?? 0, requests: fr?.pendingReceived.length ?? 0, orders: orders.length, identity,
    inARow: attendedInARow(training.bookings, training.today),
    isPending: training.isPending || (member.isChild ? child.isPending : own.isPending),
    /**
     * For `loadFailed()`. Without them the page reads "No membership", and an edit form would
     * open blank and could be saved over the real details (medical notes included).
     */
    queries: [training.queries, membership, member.isChild ? child : own, member.isChild ? null : health],
  };
}
type PD = ReturnType<typeof useProfileData>;

/** Every Profile screen reads the same data, so each one fails the same way. */
function ProfileLoadFailed({ d }: { d: PD }) {
  return <PortalLoadFailed title="Couldn't load your profile" safety={LOAD_SAFETY.profile} page="Profile" queries={d.queries} />;
}

function membershipLine(m: PortalMembership | null): { text: string; dot: string } {
  if (!m) return { text: "No membership · See plans", dot: "#f87171" };
  const name = m.plan?.name ?? "Membership";
  if (m.lifecycle === "pending") return { text: `${name} · Waiting for verification`, dot: "#fbbf24" };
  if (m.lifecycle === "expired_membership") return { text: `${name} · Ended ${m.end_date ? mediumDate(m.end_date) : ""}`.trim(), dot: "#f87171" };
  // Paid in advance with nothing running yet: the shown row is the queued one.
  if (m.start_date && daysUntil(m.start_date) > 0) {
    return { text: `${name} · Starts ${mediumDate(m.start_date)}`, dot: "#8db097" };
  }
  if (m.end_date) {
    const left = daysUntil(m.end_date);
    // A renewal paid early waits for this plan to end, so the end is no warning.
    if (m.next?.start_date) {
      return { text: `${name} · Ends ${mediumDate(m.end_date)} · Next: ${m.next.plan?.name ?? "plan"} from ${mediumDate(m.next.start_date)}`, dot: "#8db097" };
    }
    return { text: `${name} · Ends ${mediumDate(m.end_date)}`, dot: left <= 7 ? "#fbbf24" : "#8db097" };
  }
  const n = m.bookings_remaining ?? 0;
  return { text: `${name} · ${n} ${n === 1 ? "session" : "sessions"} left`, dot: "#8db097" };
}

const Avatar = ({ photo, name, size, ring }: { photo: string; name: string; size: number; ring: string }) => (
  <PortalAvatar photo={photo} name={name} size={size} ring={ring} ringWidth={3} fontSize={Math.round(size * 0.3)} />
);

function useLegal(kind: string) {
  const terms = usePageSection("terms", "terms_content");
  const privacy = usePageSection("privacy", "privacy_content");
  const { data: location } = useAcademyLocation();
  const pick = (data: any, slug: string, key: string, title: string) => {
    const d = { ...getSectionDefaults(slug, key), ...(data || {}) } as any;
    const items = (Array.isArray(d.sections) ? d.sections : []).map((s: any) => ({ h: s.heading, p: s.content }));
    return { title, updated: d.last_updated ? `Last updated ${dayMonthYear(String(d.last_updated).slice(0, 10))}` : "", items };
  };
  if (kind === "privacy") return pick(privacy.data, "privacy", "privacy_content", "Privacy Policy");
  if (kind === "about") {
    const addr = academyAddress(location);
    return {
      title: "About",
      updated: "Credence member portal",
      items: [
        { h: "Credence Jiu Jitsu", p: "Brazilian Jiu-Jitsu classes for adults and children." },
        ...(addr.fullAddress ? [{ h: "Visit us", p: addr.fullAddress }] : []),
        { h: "Help", p: "For questions about your membership or bookings, contact the admin at the front desk." },
      ],
    };
  }
  return pick(terms.data, "terms", "terms_content", "Terms & Conditions");
}

// Personal form state (desktop card + phone sections)

interface Form extends StudioProfileForm {
  full_name: string; phone: string; date_of_birth: string; gender: string;
  emergency_contact_name: string; emergency_contact_phone: string; bio: string; medical_notes: string; support_notes: string;
  declared_belt: string; experience_level: string; first_time_bjj: string;
}

/** The studio fields (memberProfileFields.ts) - saved on users for the account, on members for a child. */
const STUDIO_KEYS: (keyof StudioProfileForm)[] = [
  "weight_kg", "height_cm", "institution", "residence_area", "previous_academy", "referral_source", "program_interest",
];
/** The two list answers as the portal pickers show them ("" = not set). */
const AREA_OPTIONS = [
  { value: "", label: "Not set" },
  ...RESIDENCE_AREAS.map((a) => ({ value: a.value, label: a.value })),
  { value: RESIDENCE_OTHER, label: "Other" },
];
const REFERRAL_OPTIONS = [{ value: "", label: "Not set" }, ...REFERRAL_CHANNELS.map((c) => ({ value: c.value, label: c.label }))];

/** Health notes - always on the members row (update_member_details). */
const HEALTH_KEYS: (keyof Form)[] = ["medical_notes", "support_notes"];

const formOf = (own: OwnProfile | undefined, child: ChildProfile | undefined, isChild: boolean, health: OwnHealth | null): Form => ({
  ...studioProfileFromRow(isChild ? child : own),
  full_name: (isChild ? child?.full_name : own?.full_name) || "",
  phone: isChild ? "" : own?.phone || "",
  date_of_birth: (isChild ? child?.date_of_birth : own?.date_of_birth) || "",
  gender: (isChild ? child?.gender : own?.gender) || "",
  emergency_contact_name: (isChild ? child?.emergency_contact_name : own?.emergency_contact_name) || "",
  emergency_contact_phone: (isChild ? child?.emergency_contact_phone : own?.emergency_contact_phone) || "",
  bio: own?.bio || "",
  medical_notes: (isChild ? child?.medical_notes : health?.medical_notes) || "",
  support_notes: (isChild && child?.support_notes) || "",
  declared_belt: own?.declared_belt || "",
  experience_level: own?.experience_level || "beginner",
  first_time_bjj: own?.first_time_bjj == null ? "" : own.first_time_bjj ? "yes" : "no",
});

/** The form seeds once from the loaded row, so a background refetch never overwrites edits. */
function useProfileForm(d: PD) {
  // Keyed to the person shown, so switching between the account holder and a child starts a fresh form.
  const key = d.member.isChild ? `child:${d.child?.id ?? ""}` : "self";
  const [state, setState] = useState<{ key: string; form: Form } | null>(null);
  const loaded = d.member.isChild ? d.child : d.own;
  useEffect(() => {
    if (loaded && (!state || state.key !== key)) setState({ key, form: formOf(d.own, d.child, d.member.isChild, d.health) });
  }, [loaded, key, state, d.own, d.child, d.member.isChild, d.health]);
  const form = state && state.key === key ? state.form : null;
  const set = (k: keyof Form, v: string) => setState((s) => (s ? { ...s, form: { ...s.form, [k]: v } } : s));
  return { form, set };
}

/** "I'm the emergency contact" on a child's Personal info - the account holder is the guardian. Never ticked on their own profile. */
function useChildGuardianContact(d: PD, form: Form | null, set: (k: keyof Form, v: string) => void) {
  return useGuardianContact({
    guardian: d.member.isChild ? d.own : null,
    name: form?.emergency_contact_name ?? "",
    phone: form?.emergency_contact_phone ?? "",
    setContact: (n, p) => { set("emergency_contact_name", n); set("emergency_contact_phone", p); },
    start: "match",
    ready: !!form && d.member.isChild,
    scope: d.member.isChild ? `child:${d.child?.id ?? ""}` : "self",
  });
}

function useSaves(d: PD) {
  const saveOwn = useSaveOwnProfile();
  const saveChild = useSaveChildProfile();
  const saveDetails = useSaveMemberDetails();
  const [busy, setBusy] = useState(false);
  /** null = saved; a message = shown by the form; "" = already toasted. */
  const run = async (fn: () => Promise<void>): Promise<string | null> => {
    setBusy(true);
    try {
      await fn();
      return null;
    } catch (e) {
      // Another account has this phone number (unique): the form says so.
      if (isPhoneTakenError(e as { code?: string; message?: string })) return PHONE_TAKEN_MESSAGE;
      toast({ title: "Error", description: failureText(e, "Your changes could not be saved. Please try again."), variant: "destructive" });
      return "";
    } finally {
      setBusy(false);
    }
  };
  /** Validate the given fields, then save them. Returns the first validation error, if any. */
  const save = async (f: Form, fields: (keyof Form)[]): Promise<string | null> => {
    const check = personalSchema.partial().safeParse(Object.fromEntries(fields.filter((k) => k in personalSchema.shape).map((k) => [k, f[k]])));
    if (!check.success) return check.error.issues[0]?.message ?? "Please check your entries.";
    const studioKeys = fields.filter((k): k is keyof StudioProfileForm => (STUDIO_KEYS as string[]).includes(k));
    if (studioKeys.length) {
      const studioError = Object.entries(studioProfileErrors(f)).find(([k]) => (studioKeys as string[]).includes(studioColumnOf(k)));
      if (studioError) return studioError[1];
    }
    if (fields.includes("medical_notes")) {
      const medicalError = medicalNotesError(f.medical_notes);
      if (medicalError) return medicalError;
    }
    const studio = studioProfilePayload(f);
    const studioPatch = Object.fromEntries(studioKeys.map((k) => [k, studio[k]]));
    const healthPatch = Object.fromEntries(
      fields.filter((k) => HEALTH_KEYS.includes(k) && (k !== "support_notes" || d.member.isChild)).map((k) => [k, f[k].trim() || null]),
    );
    if (d.member.isChild) {
      if (!d.child) return null;
      return run(async () => {
        await saveChild({
          ...d.child!, full_name: f.full_name, date_of_birth: f.date_of_birth || null, gender: f.gender || null,
          emergency_contact_name: f.emergency_contact_name, emergency_contact_phone: f.emergency_contact_phone, medical_notes: f.medical_notes,
        });
        if (studioKeys.length || Object.keys(healthPatch).length) await saveDetails(d.child!.id, { ...studioPatch, ...healthPatch });
      });
    }
    const patch: Record<string, unknown> = { ...studioPatch };
    // Once the academy verified the belt, the declared belt is theirs to change, not the member's.
    const locked = isDeclaredBeltLocked(d.own);
    fields.forEach((k) => {
      if (locked && (k === "declared_belt" || k === "first_time_bjj")) return;
      if (k === "first_time_bjj") patch.first_time_bjj = f.first_time_bjj === "" ? null : f.first_time_bjj === "yes";
      else if (k === "declared_belt") patch.declared_belt = f.first_time_bjj === "yes" ? "white" : f.declared_belt || null;
      else if (!HEALTH_KEYS.includes(k) && !(STUDIO_KEYS as string[]).includes(k)) patch[k] = f[k];
    });
    return run(async () => {
      if (Object.keys(patch).length) await saveOwn(patch);
      if (Object.keys(healthPatch).length) {
        if (!d.health) throw new Error("No member record for this account");
        await saveDetails(d.health.id, healthPatch);
      }
    });
  };
  return { save, busy };
}

// Desktop

/**
 * The profile cover: the member's own cover photo (`users.cover_photo_url`), else - on the
 * phone - the profile photo faded. Only the member sees it on their Profile.
 */
function CoverImage({ fallback }: { fallback?: string | null }) {
  const { data } = usePortalSettings();
  const cover = data?.cover_photo_url;
  if (cover) return <img src={cover} alt="" className="absolute inset-0 h-full w-full object-cover" />;
  if (fallback) return <div className="absolute inset-0 bg-cover bg-center opacity-60" style={{ backgroundImage: `url(${fallback})` }} />;
  return null;
}

/** Change or remove the cover photo; a new one is cropped to the `cover` kind. */
function CoverControl({ className, round = false }: { className?: string; round?: boolean }) {
  const { data } = usePortalSettings();
  const cover = useCoverPhoto();
  const [busy, setBusy] = useState(false);
  const has = !!data?.cover_photo_url;
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      toast({ title: done });
    } catch (e) {
      toast({ title: "Error", description: failureSentence(e, "Couldn't change your cover photo. Please try again."), variant: "destructive" });
      throw e;
    } finally {
      setBusy(false);
    }
  };
  const camera = (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z" /><circle cx="12" cy="13" r="3" /></svg>
  );
  return (
    // A failed upload rethrows, so the cropper stays open to try again (ImageUploadField's contract).
    <ImageUploadField spec="cover" surface="portal" disabled={busy} onChange={(f) => run(() => cover.upload(f), "Cover photo updated.")}>
      {({ open, dragProps, dragging, busy: cropping }) => (
        <span className={cn("flex items-center gap-2", className)}>
          {round ? (
            <button type="button" aria-label="Change cover photo" title="Change cover photo" disabled={busy || cropping} onClick={open} className={cn("flex h-11 w-11 items-center justify-center rounded-full disabled:opacity-60", PHOTO_OVERLAY)}>{camera}</button>
          ) : (
            <>
              {has && (
                <button type="button" disabled={busy || cropping} onClick={() => run(cover.remove, "Cover photo removed.").catch(() => {})} className={cn("min-h-9 rounded-xl px-3 text-[14px] font-semibold text-white disabled:opacity-60", PHOTO_OVERLAY)}>Remove</button>
              )}
              <button type="button" disabled={busy || cropping} onClick={open} {...dragProps} className={cn("flex min-h-9 items-center gap-2 rounded-xl px-3 text-[14px] font-semibold text-white disabled:opacity-60", PHOTO_OVERLAY, dragging && "ring-2 ring-portal-sage")}>{camera}{busy ? "Saving…" : has ? "Change cover" : "Add cover"}</button>
            </>
          )}
        </span>
      )}
    </ImageUploadField>
  );
}

// Sections are reached from the ProfileLayout nav only (no link cards here).
function DesktopOverview({ d }: { d: PD }) {
  const photo = useProfilePhoto();
  const [photoOpen, setPhotoOpen] = useState(false);
  const ring = beltRingColor(d.member.belt);
  const stats: [string, string][] = d.member.isChild
    ? [[String(d.stats?.total ?? 0), "Classes all time"], [`${d.stats?.streakWeeks ?? 0} wk`, "Training streak"], [String(d.stats?.monthCount ?? 0), "Classes this month"]]
    : [[String(d.stats?.total ?? 0), "Classes all time"], [`${d.stats?.streakWeeks ?? 0} wk`, "Training streak"], [String(d.friends), "Friends"]];
  return (
    <div className="flex flex-col gap-6">
      <div className="relative h-[280px] overflow-hidden rounded-xl border border-portal-line bg-[linear-gradient(160deg,#2a2a2a_0%,#141414_55%,#0a0a0a_100%)]">
        {!d.member.isChild && <CoverImage />}
        {!d.member.isChild && <CoverControl className="absolute right-3 top-3" />}
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(10,10,10,0)_30%,rgba(10,10,10,.8)_78%,#0a0a0a_100%)]" />
        <div className="pointer-events-none absolute bottom-[22px] left-7 right-7 flex items-end gap-[18px]">
          {d.member.isChild ? (
            <Avatar photo={d.member.photo} name={d.member.name} size={88} ring={ring} />
          ) : (
            // The same photo dialog as Personal info → Change photo.
            <button
              type="button"
              aria-label="Change profile photo"
              title="Change profile photo"
              onClick={() => setPhotoOpen(true)}
              className="group pointer-events-auto relative flex-none rounded-full border-0 bg-transparent p-0"
            >
              <Avatar photo={d.member.photo} name={d.member.name} size={88} ring={ring} />
              <span aria-hidden className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full border-2 border-portal-bg bg-portal-card transition-colors group-hover:bg-portal-chip">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z" /><circle cx="12" cy="13" r="3" /></svg>
              </span>
            </button>
          )}
          <span className="flex flex-col gap-1">
            {d.member.isChild && <span className="text-[13px] text-portal-soft">Managed by {d.member.guardianName}</span>}
            <span className="text-[36px] font-bold leading-[1.05]">{d.member.name}</span>
            <span className="text-[15px] text-portal-soft">{d.identity}</span>
          </span>
        </div>
      </div>
      <div className="grid grid-cols-3 rounded-xl border border-portal-line bg-portal-card">
        {stats.map(([v, l], i) => (
          <div key={l} className="flex flex-col gap-1 px-5 py-4" style={{ borderLeft: `1px solid ${i ? "#262626" : "transparent"}` }}>
            <CountUp value={v} className="text-[24px] font-bold" />
            <span className="text-[13px] text-portal-sub">{l}</span>
          </div>
        ))}
      </div>
      {!d.member.isChild && <PhotoDialog open={photoOpen} onOpenChange={setPhotoOpen} hasPhoto={!!d.member.photo} onUpload={photo.upload} onRemove={photo.remove} desktop />}
    </div>
  );
}

function DField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-[14px] font-bold">{label}</label>
      {children}
    </div>
  );
}

function SavedTick() {
  return (
    <span className="flex items-center gap-1.5 text-[15px] text-portal-green">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#4ade80" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M20 6 9 17l-5-5" /></svg>
      Saved
    </span>
  );
}

function DesktopPersonal({ d }: { d: PD }) {
  const { form, set } = useProfileForm(d);
  const { save, busy } = useSaves(d);
  const photo = useProfilePhoto();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [photoOpen, setPhotoOpen] = useState(false);
  const guardianContact = useChildGuardianContact(d, form, (k, v) => { set(k, v); setSaved(false); });
  if (!form) return <PortalPageLoading />;
  const ecLocked = guardianContact.ticked;
  const edit = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => { set(k, e.target.value); setSaved(false); };
  const onSave = async () => {
    const fields: (keyof Form)[] = d.member.isChild
      ? ["full_name", "date_of_birth", "gender", "emergency_contact_name", "emergency_contact_phone", ...STUDIO_KEYS, "medical_notes", "support_notes"]
      : ["full_name", "phone", "date_of_birth", "gender", "emergency_contact_name", "emergency_contact_phone", ...STUDIO_KEYS, "medical_notes", "bio"];
    const err = await save(form, fields);
    if (err === null) { setError(""); setSaved(true); toast({ title: "Personal info saved." }); } else if (err) setError(err);
  };
  const email = d.member.isChild ? `Managed by ${d.user?.email ?? ""}` : d.user?.email ?? "";
  return (
    <ProfileCard title="Personal info">
      {!d.member.isChild && (
        <div className="flex items-center gap-4">
          <Avatar photo={d.member.photo} name={d.member.name} size={64} ring={beltRingColor(d.member.belt)} />
          <PButton tier="secondary" onClick={() => setPhotoOpen(true)} className={cn(SECONDARY_BTN, "min-h-10 px-4 text-[14px]")}>Change photo</PButton>
        </div>
      )}
      <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
        <DField label="Full Name"><input type="text" value={form.full_name} onChange={edit("full_name")} className={DESKTOP_FIELD} /></DField>
        {!d.member.isChild && <DField label="Phone Number"><PortalPhoneInput value={form.phone} onChange={(v) => { set("phone", v); setSaved(false); }} className={DESKTOP_FIELD} /></DField>}
        <DateField {...birthDatePickerProps()} label="Date of Birth" value={form.date_of_birth} onChange={(v) => { set("date_of_birth", v); setSaved(false); }} field={DESKTOP_FIELD} labelClassName="text-[14px] font-bold" />
        <DField label="Gender">
          <PortalSelect ariaLabel="Gender" value={form.gender} onChange={(v) => { set("gender", v); setSaved(false); }} className={DESKTOP_FIELD}
            options={[{ value: "", label: "Not set" }, ...GENDERS]} />
        </DField>
        <div className="flex flex-col gap-1.5">
          <span className="text-[14px] font-bold">Email Address</span>
          <span className="flex min-h-12 items-center text-[16px] text-portal-soft [overflow-wrap:anywhere]">{email}</span>
        </div>
      </div>
      <span className="mt-2 text-[13px] font-bold uppercase tracking-[.06em] text-portal-sub">Emergency contact</span>
      {d.member.isChild && <GuardianContactToggle contact={guardianContact} />}
      <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
        <DField label="Name"><input type="text" value={form.emergency_contact_name} readOnly={ecLocked} onChange={edit("emergency_contact_name")} className={cn(DESKTOP_FIELD, ecLocked && READ_ONLY_FIELD)} /></DField>
        <DField label="Phone"><PortalPhoneInput value={form.emergency_contact_phone} onChange={(v) => { set("emergency_contact_phone", v); setSaved(false); }} readOnly={ecLocked} className={DESKTOP_FIELD} /></DField>
      </div>
      <span className="mt-2 text-[13px] font-bold uppercase tracking-[.06em] text-portal-sub">Training details</span>
      <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
        <DField label="Weight (kg)"><input type="text" inputMode="decimal" value={form.weight_kg} onChange={edit("weight_kg")} placeholder="e.g. 68" className={DESKTOP_FIELD} /></DField>
        <DField label="Height (cm)"><input type="text" inputMode="decimal" value={form.height_cm} onChange={edit("height_cm")} placeholder="e.g. 167" className={DESKTOP_FIELD} /></DField>
        <DField label={d.member.isChild ? "School" : "School / Workplace"}><input type="text" value={form.institution} onChange={edit("institution")} className={DESKTOP_FIELD} /></DField>
        <DField label="Area of Residence">
          <PortalSelect ariaLabel="Area of Residence" value={form.residence_area} onChange={(v) => { set("residence_area", v); setSaved(false); }} className={DESKTOP_FIELD}
            options={AREA_OPTIONS} />
        </DField>
        {form.residence_area === RESIDENCE_OTHER && (
          <DField label="Your Area"><input type="text" value={form.residence_other} onChange={edit("residence_other")} placeholder="Type your area" className={DESKTOP_FIELD} /></DField>
        )}
        <DField label="Previous Academy / Gym"><input type="text" value={form.previous_academy} onChange={edit("previous_academy")} placeholder="If any" className={DESKTOP_FIELD} /></DField>
        <DField label="How did you hear about us?">
          <PortalSelect ariaLabel="How did you hear about us?" value={form.referral_source} onChange={(v) => { set("referral_source", v); setSaved(false); }} className={DESKTOP_FIELD}
            options={REFERRAL_OPTIONS} />
        </DField>
        {referralChannelOption(form.referral_source) && (
          <DField label={referralChannelOption(form.referral_source)!.detailLabel}>
            <input type="text" value={form.referral_detail} onChange={edit("referral_detail")} maxLength={REFERRAL_DETAIL_MAX}
              placeholder={referralChannelOption(form.referral_source)!.detailPlaceholder} className={DESKTOP_FIELD} />
          </DField>
        )}
        <DField label="Registered for">
          <PortalSelect ariaLabel="Registered for" value={form.program_interest} onChange={(v) => { set("program_interest", v); setSaved(false); }} className={DESKTOP_FIELD}
            options={[{ value: "", label: "Not set" }, ...programOptions(d.classes, audienceForDob(form.date_of_birth).audience, form.program_interest)]} />
        </DField>
      </div>
      <span className="mt-2 text-[13px] font-bold uppercase tracking-[.06em] text-portal-sub">Medical information</span>
      <textarea
        rows={3}
        value={form.medical_notes}
        onChange={edit("medical_notes")}
        placeholder={`Medical conditions or allergies — write "${MEDICAL_NONE}" if there are none`}
        className={cn(DESKTOP_FIELD, "min-h-[90px] resize-y py-3")}
      />
      {d.member.isChild && (
        <textarea
          rows={3}
          value={form.support_notes}
          onChange={edit("support_notes")}
          placeholder="Anything that helps your child feel comfortable in class (optional, coaches only)"
          className={cn(DESKTOP_FIELD, "min-h-[90px] resize-y py-3")}
        />
      )}
      <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">Kept confidential — only the academy and the coaches of your classes can see it.</p>
      {!d.member.isChild && (
        <>
          <span className="mt-2 text-[13px] font-bold uppercase tracking-[.06em] text-portal-sub">Bio</span>
          <textarea
            rows={4}
            value={form.bio}
            onChange={edit("bio")}
            placeholder="A few words about your training"
            className={cn(DESKTOP_FIELD, "min-h-[110px] resize-y py-3")}
          />
        </>
      )}
      {error && <p role="alert" className="m-0 text-[14px] text-portal-danger">{error}</p>}
      <div className="flex items-center gap-3">
        <PButton tier="primary" disabled={busy} onClick={onSave} className={cn(PRIMARY_BTN, "min-h-12 px-6 text-[16px]")}>{busy ? "Saving…" : "Save"}</PButton>
        {saved && <SavedTick />}
      </div>
      {!d.member.isChild && <PhotoDialog open={photoOpen} onOpenChange={setPhotoOpen} hasPhoto={!!d.member.photo} onUpload={photo.upload} onRemove={photo.remove} desktop />}
    </ProfileCard>
  );
}

function BeltHistoryList({ d }: { d: PD }) {
  const { data: rows = [] } = useBeltHistory(d.member.isChild ? "member_id" : "user_id", d.member.ownerVal);
  return (
    <div className="flex flex-col">
      {rows.map((r) => (
        <div key={r.id} className="flex items-center gap-3 border-b border-portal-line px-0.5 py-4">
          <span className="h-3 w-[26px] flex-none rounded-full" style={beltSwatchStyle(r.to_belt)} />
          <span className="flex-1 text-[16px] font-bold text-white">{beltWithStripes(r.to_belt, r.to_stripes)}</span>
          <span className="truncate whitespace-nowrap text-[14px] text-portal-sub">{dayMonthYear(r.promotion_date)}</span>
        </div>
      ))}
      {rows.length === 0 && <p className="m-0 border-b border-portal-line py-4 text-[15px] text-portal-sub">No promotions recorded yet.</p>}
      <p className="m-0 mt-2.5 text-[14px] leading-[1.5] text-portal-sub">Promotions are recorded by the academy. Contact the front desk if something is missing.</p>
    </div>
  );
}

function DesktopBjj({ d }: { d: PD }) {
  const { form, set } = useProfileForm(d);
  const { save, busy } = useSaves(d);
  const [saved, setSaved] = useState(false);
  if (!form) return <PortalPageLoading />;
  const pick = (k: keyof Form) => (v: string) => { set(k, v); setSaved(false); };
  const beltLocked = isDeclaredBeltLocked(d.own);
  const onSave = async () => {
    const err = await save(form, ["declared_belt", "experience_level", "first_time_bjj"]);
    if (err === null) { setSaved(true); toast({ title: "BJJ info saved." }); }
  };
  return (
    <>
      <ProfileCard title="BJJ info">
        <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
          <DField label="Declared Belt">
            <PortalSelect ariaLabel="Declared Belt" value={form.first_time_bjj === "yes" ? "white" : form.declared_belt} disabled={form.first_time_bjj === "yes" || beltLocked} onChange={pick("declared_belt")} className={cn(DESKTOP_SELECT, "min-h-12 w-full bg-portal-bg")}
              options={[{ value: "", label: "Not set" }, ...BELTS]} />
            {beltLocked && <p className="m-0 mt-1.5 text-[14px] leading-[1.5] text-portal-sub">{BELT_LOCKED_NOTE}</p>}
          </DField>
          <DField label="Experience Level">
            <PortalSelect ariaLabel="Experience Level" value={form.experience_level} onChange={pick("experience_level")} className={cn(DESKTOP_SELECT, "min-h-12 w-full bg-portal-bg")} options={EXPERIENCE} />
          </DField>
          <DField label="First time training BJJ?">
            <PortalSelect ariaLabel="First time training BJJ?" value={form.first_time_bjj} disabled={beltLocked} onChange={pick("first_time_bjj")} className={cn(DESKTOP_SELECT, "min-h-12 w-full bg-portal-bg")}
              options={[{ value: "", label: "Not set" }, ...YES_NO]} />
          </DField>
        </div>
        <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">This is what you tell us. Your official belt is set by the academy.</p>
        <div className="flex items-center gap-3">
          <PButton tier="primary" disabled={busy} onClick={onSave} className={cn(PRIMARY_BTN, "min-h-12 px-6 text-[16px]")}>{busy ? "Saving…" : "Save"}</PButton>
          {saved && <SavedTick />}
        </div>
      </ProfileCard>
      <ProfileCard title="Belt history" className="gap-0">
        <div className="mt-2"><BeltHistoryList d={d} /></div>
      </ProfileCard>
    </>
  );
}

function DesktopAccount({ d }: { d: PD }) {
  const [open, setOpen] = useState(false);
  return (
    <ProfileCard title="Account">
      <div className="flex flex-col gap-1.5">
        <span className="text-[14px] font-bold">Email Address</span>
        <span className="flex min-h-12 items-center rounded-xl border border-portal-edge bg-portal-chip px-4 text-[16px] text-portal-sub [overflow-wrap:anywhere]">{d.user?.email}</span>
        <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">Contact the academy to change your email.</p>
      </div>
      <PButton tier="secondary" onClick={() => setOpen(true)} className={cn(SECONDARY_BTN, "min-h-12 self-start px-5 text-[15px]")}>Change Password</PButton>
      <PasswordDialog open={open} onOpenChange={setOpen} desktop />
    </ProfileCard>
  );
}

function RadioRow({ label, on }: { label: string; on: boolean }) {
  return (
    <div role="radio" aria-checked={on} className="flex items-center gap-3 rounded-xl border p-3.5 text-white" style={{ borderColor: on ? "rgba(141,176,151,.45)" : "#262626", background: on ? "rgba(141,176,151,.06)" : "transparent" }}>
      <span className="flex h-5 w-5 flex-none items-center justify-center rounded-full border-2" style={{ borderColor: on ? "#8db097" : "#4d4d4d" }}>
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: on ? "#8db097" : "transparent" }} />
      </span>
      <span className="text-[16px] font-semibold">{label}</span>
    </div>
  );
}

function DesktopLanguage() {
  return (
    <ProfileCard title="Language" className="gap-2.5">
      <div role="radiogroup" aria-label="Language"><RadioRow label="English" on /></div>
      <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">The app is available in English only.</p>
    </ProfileCard>
  );
}

function useStory() {
  const submit = useSubmitStory();
  const [text, setText] = useState("");
  const [ok, setOk] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!text.trim()) return setError(true);
    setBusy(true);
    try {
      await submit(text, ok);
      setSent(true);
      setText("");
      setError(false);
    } catch (e) {
      toast({ title: "Error", description: failureText(e, "Your story could not be sent. Please try again later."), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };
  return { text, setText: (v: string) => { setText(v); setError(false); }, ok, setOk, sent, again: () => { setSent(false); setOk(false); }, send, error, busy };
}

function DesktopStory({ d }: { d: PD }) {
  const s = useStory();
  const has = !!s.text.trim();
  return (
    <ProfileCard title="Share your story">
      {s.sent ? (
        <div className="flex flex-col gap-2 rounded-xl border border-[rgba(141,176,151,.3)] bg-[rgba(141,176,151,.08)] p-5">
          <span className="text-[18px] font-bold text-portal-sage">Thank you, {firstNameOf(d.member.name)}.</span>
          <span className="text-[15px] leading-[1.5] text-portal-soft">The academy reads every story. If we’d like to share yours, we’ll ask you first.</span>
          <button type="button" onClick={s.again} className="min-h-9 self-start border-0 bg-transparent p-0 text-[15px] font-bold text-portal-sage">Write another</button>
        </div>
      ) : (
        <>
          <p className="m-0 text-[15px] leading-[1.5] text-portal-sub">How has jiu jitsu changed things for you? A few sentences is plenty.</p>
          <textarea rows={6} value={s.text} onChange={(e) => s.setText(e.target.value)} placeholder="Write your story" className={cn(DESKTOP_FIELD, "min-h-[160px] resize-y py-3")} />
          <button type="button" role="checkbox" aria-checked={s.ok} onClick={() => s.setOk(!s.ok)} className="flex items-start gap-3 border-0 bg-transparent p-0 text-left text-white">
            <span className="mt-px flex h-[22px] w-[22px] flex-none items-center justify-center rounded-md border-2" style={{ borderColor: s.ok ? "#8db097" : "#4d4d4d", background: s.ok ? "#8db097" : "transparent" }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0a0a0a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: s.ok ? 1 : 0 }} aria-hidden><path d="M20 6 9 17l-5-5" /></svg>
            </span>
            <span className="text-[15px] leading-[1.5] text-portal-soft">The academy may share my story with my first name.</span>
          </button>
          <PButton
            tier={has ? "primary" : undefined}
            disabled={!has || s.busy}
            onClick={s.send}
            className="min-h-12 self-start whitespace-nowrap rounded-xl border-0 px-6 text-[16px] font-bold"
            style={{ background: has ? "#8db097" : "#1f1f1f", color: has ? "#0a0a0a" : "#8a8a8a" }}
          >
            {s.busy ? "Sending…" : "Send story"}
          </PButton>
        </>
      )}
    </ProfileCard>
  );
}

/** The account holder's own signed copies of the waiver, shown with the Membership Terms. */
function OwnSignedWaiver({ className }: { className?: string }) {
  const { members } = useMemberContext();
  const self = members.find((m) => m.relation === "self");
  if (!self) return null;
  return <SignedWaiversList members={[{ id: self.id, name: self.full_name ?? "You", isChild: false }]} className={className} />;
}

function DesktopLegal({ kind }: { kind: string }) {
  const navigate = useNavigate();
  const legal = useLegal(kind);
  const tabs: [string, string][] = [["terms", "Terms"], ["privacy", "Privacy"], ["about", "About"]];
  return (
    <ProfileCard>
      <div role="tablist" className="flex self-start rounded-xl border border-portal-line bg-portal-bg p-1">
        {tabs.map(([k, label]) => {
          const on = kind === k;
          return (
            <button key={k} type="button" role="tab" aria-selected={on} onClick={() => navigate(`${PROFILE_PATHS.legal}/${k}`, { replace: true })} className="min-h-9 whitespace-nowrap rounded-[10px] border-0 px-4 text-[14px] font-semibold" style={{ background: on ? "#8db097" : "transparent", color: on ? "#0a0a0a" : "#d9d9d9" }}>
              {label}
            </button>
          );
        })}
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-[24px] font-bold">{legal.title}</span>
        {legal.updated && <span className="text-[14px] text-portal-sub">{legal.updated}</span>}
      </div>
      {kind === "terms" && <OwnSignedWaiver />}
      {legal.items.map((i: { h: string; p: string }, n: number) => (
        <div key={n} className="flex flex-col gap-1 border-t border-portal-line py-3.5">
          <span className="text-[16px] font-semibold">{i.h}</span>
          <RichText html={richBodyHtml({ content: i.p })} className="text-[15px] leading-[1.55] text-portal-soft" />
        </div>
      ))}
    </ProfileCard>
  );
}

function ProfileDesktop() {
  const d = useProfileData();
  const { screen, edit, kind } = useRoute();
  const section = desktopSectionOf(screen, edit);
  if (d.member.isChild && (section === "bjj" || section === "account" || section === "story" || section === "notifications" || section === "privacy")) return <Navigate to={PROFILE_PATHS.overview} replace />;
  return (
    <ProfileLayout section={section}>
      {loadFailed(d.queries) ? <ProfileLoadFailed d={d} /> : d.isPending ? <PortalPageLoading /> : (
        <>
          {section === "overview" && <DesktopOverview d={d} />}
          {section === "personal" && <DesktopPersonal d={d} />}
          {section === "bjj" && <DesktopBjj d={d} />}
          {section === "account" && <DesktopAccount d={d} />}
          {section === "notifications" && <NotificationSettings desktop />}
          {section === "privacy" && <PrivacySettings desktop />}
          {section === "language" && <DesktopLanguage />}
          {section === "story" && <DesktopStory d={d} />}
          {section === "legal" && <DesktopLegal kind={kind} />}
        </>
      )}
    </ProfileLayout>
  );
}

// Phone

const MENU_ICONS: Record<string, [string, string]> = {
  edit: ["M12 20h9", "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"],
  payments: ["M2 7h20v12H2z", "M2 11h20M6 15h4"],
  membership: ["M3 5h18v14H3z", "M7 15h4M15 9h2"],
  friends: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M9 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"],
  family: ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z", ""],
  shop: ["M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z", "M3 6h18M16 10a4 4 0 0 1-8 0"],
  notifications: ["M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9", "M13.7 21a2 2 0 0 1-3.4 0"],
};

/** The phone profile's belt: a full-width bar with the black tab and the earned stripes. */
const PhoneBelt = ({ belt, stripes }: { belt: string | null; stripes: number }) => (
  <BeltStrip belt={belt} stripes={stripes} label={beltWithStripes(belt, stripes)} bleed />
);

function PhoneHub() {
  const navigate = useNavigate();
  const d = useProfileData();
  const [logoutOpen, setLogoutOpen] = useState(false);
  if (loadFailed(d.queries)) return <ProfileLoadFailed d={d} />;
  if (d.isPending) return <PortalPageLoading />;
  const line = membershipLine(d.membership);
  const from = { state: { backLabel: "Profile", backTo: PORTAL_PATHS.profile } };
  const menu: [string, string, () => void][] = [
    ["Edit Profile", "edit", () => (d.member.isChild ? navigate(`${PORTAL_PATHS.profile}/edit/personal`, from) : navigate(PROFILE_PATHS.personal))],
    ["Payment History", "payments", () => navigate(`${PORTAL_PATHS.membership}/payments`, from)],
    ["My Membership", "membership", () => navigate(PORTAL_PATHS.membership, from)],
    ...(!d.member.isChild ? [
      ["Friends", "friends", () => navigate(PORTAL_PATHS.friends)] as [string, string, () => void],
      ["Family", "family", () => navigate(PORTAL_PATHS.family, from)] as [string, string, () => void],
    ] : []),
    ["Shop", "shop", () => navigate(PORTAL_PATHS.shop, from)],
    ["Notifications", "notifications", () => navigate(PORTAL_PATHS.notifications, from)],
  ];
  const stats: [string, string][] = [
    [String(d.stats?.monthCount ?? 0), "Classes this month"],
    [String(d.inARow), "Classes in a row"],
    [String(d.stats?.total ?? 0), "Total classes"],
  ];
  return (
    <div className="flex flex-col gap-6 animate-portal-in">
      <div className="relative -mx-6 -mt-6 h-[300px] overflow-hidden bg-[linear-gradient(160deg,#2a2a2a_0%,#141414_55%,#0a0a0a_100%)]">
        {d.member.isChild
          ? d.member.photo && <div className="absolute inset-0 bg-cover bg-center opacity-60" style={{ backgroundImage: `url(${d.member.photo})` }} />
          : <CoverImage fallback={d.member.photo} />}
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(10,10,10,0)_30%,rgba(10,10,10,.75)_72%,#0a0a0a_100%)]" />
        {!d.member.isChild && (
          <div className="absolute right-3 top-3 flex gap-2">
            <CoverControl round />
            <button type="button" aria-label="Settings" title="Settings" onClick={() => navigate(`${PORTAL_PATHS.profile}/settings`)} className={cn("flex h-11 w-11 items-center justify-center rounded-full", PHOTO_OVERLAY)}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" /><circle cx="12" cy="12" r="3" /></svg>
            </button>
          </div>
        )}
        <div className="pointer-events-none absolute bottom-4 left-6 right-6 flex flex-col gap-1.5">
          {d.member.isChild && <span className="text-[13px] text-portal-soft">Managed by {d.member.guardianName}</span>}
          <span data-portal-title="" className="text-[34px] font-bold leading-[1.05] text-white [text-wrap:balance]">{d.member.name}</span>
          <span className="text-[16px] font-semibold text-white">{beltWithStripes(d.member.belt, d.member.stripes)}</span>
          <span className="text-[15px] text-portal-soft">{d.identity}</span>
        </div>
      </div>

      <div className="-mt-2 flex flex-col gap-2.5">
        <PhoneBelt belt={d.member.belt} stripes={d.member.stripes} />
        <span className="self-end whitespace-nowrap text-[13px] text-portal-sub">Awarded by your coach</span>
      </div>

      <div className="flex flex-col">
        <button type="button" onClick={() => navigate(PORTAL_PATHS.membership, from)} className="flex min-h-11 w-full items-center gap-2 border-0 bg-transparent px-0.5 text-left">
          <span className="h-1.5 w-1.5 flex-none rounded-full" style={{ background: line.dot }} />
          <span className="min-w-0 flex-1 truncate text-[14px] text-portal-sub">{line.text}</span>
          <RowChevron />
        </button>
        <div className="grid grid-cols-3 border-y border-portal-line">
          {stats.map(([v, l], i) => (
            <div key={l} className="flex flex-col gap-1 px-3 py-4" style={{ borderLeft: `1px solid ${i ? "#262626" : "transparent"}` }}>
              <CountUp value={v} className="text-[18px] font-medium leading-[1.1] text-white" />
              <span className="text-[13px] leading-[1.3] text-portal-sub [text-wrap:balance]">{l}</span>
            </div>
          ))}
        </div>
        <div className="flex flex-col border-b border-portal-line">
          {menu.map(([label, icon, go], i) => (
            <button key={label} type="button" onClick={go} className="flex min-h-14 w-full items-center gap-3 border-0 bg-transparent py-3 text-left" style={{ borderTop: `1px solid ${i ? "#262626" : "transparent"}` }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#a6a6a6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-none" aria-hidden>
                <path d={MENU_ICONS[icon][0]} />{MENU_ICONS[icon][1] && <path d={MENU_ICONS[icon][1]} />}
              </svg>
              <span className="min-w-0 flex-1 text-[16px] font-medium text-white">{label}</span>
              <RowChevron />
            </button>
          ))}
        </div>
      </div>

      {d.member.isChild && (
        <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">Account settings, friends and family belong to {d.member.guardianName}. Switch back to see them.</p>
      )}
      <button type="button" onClick={() => setLogoutOpen(true)} className="min-h-[52px] w-full whitespace-nowrap rounded-xl border border-portal-edge bg-transparent px-4 text-left text-[16px] font-semibold text-portal-red">Sign Out</button>
      <LogoutDialog open={logoutOpen} onOpenChange={setLogoutOpen} desktop={false} />
    </div>
  );
}

function PhonePersonal() {
  const navigate = useNavigate();
  const d = useProfileData();
  const photo = useProfilePhoto();
  const [photoOpen, setPhotoOpen] = useState(false);
  if (d.member.isChild) return <Navigate to={`${PORTAL_PATHS.profile}/edit/personal`} replace />;
  if (loadFailed(d.queries)) return <ProfileLoadFailed d={d} />;
  if (d.isPending || !d.own) return <PortalPageLoading />;
  const go = (s: EditSection) => () => navigate(`${PORTAL_PATHS.profile}/edit/${s}`);
  const o = d.own;
  const groups: [string, [string, string, () => void][]][] = [
    ["Identity", [
      ["Profile Photo", "Tap to change your photo", () => setPhotoOpen(true)],
      ["Full Name", o.full_name || "Not set", go("personal")],
      ["Email Address", d.user?.email ?? "", go("account")],
      ["Phone Number", o.phone || "Not set", go("personal")],
      ["Date of Birth", maskDob(o.date_of_birth), go("personal")],
    ]],
    ["More about you", [
      ["Training Details", [o.weight_kg ? `${o.weight_kg} kg` : "", o.height_cm ? `${o.height_cm} cm` : "", o.residence_area || ""].filter(Boolean).join(" · ")
        || "Weight, height, school, area", go("details")],
      ["Registered For", programLabel(o.program_interest, d.classes) === "—" ? "Not set" : programLabel(o.program_interest, d.classes), go("details")],
      ["Emergency Contact", [o.emergency_contact_name, o.emergency_contact_phone].filter(Boolean).join(" · ") || "Not set", go("emergency")],
      ["Medical Information", d.health?.medical_notes ? d.health.medical_notes.slice(0, 60) : "Not set", go("health")],
      ["Bio", o.bio ? o.bio.slice(0, 60) : "A few words about your training", go("bio")],
    ]],
  ];
  return (
    <div className="flex flex-col gap-6 animate-portal-in">
      <PageTitle desktop={false}>Personal Information</PageTitle>
      {groups.map(([label, rows]) => (
        <div key={label} className="flex flex-col gap-2.5">
          <SectionLabel>{label}</SectionLabel>
          {rows.map(([l, v, fn]) => <ChevronRow key={l} label={l} value={v} onClick={fn} />)}
        </div>
      ))}
      <PhotoDialog open={photoOpen} onOpenChange={setPhotoOpen} hasPhoto={!!d.member.photo} onUpload={photo.upload} onRemove={photo.remove} desktop={false} />
    </div>
  );
}

const SECTION_TITLE: Record<EditSection, string> = {
  personal: "Personal Info", details: "Training Details", health: "Medical Information", bjj: "BJJ Info", bio: "Bio",
  emergency: "Emergency Contact", account: "Account", belt: "Belt History",
};

function PhoneSection({ section }: { section: EditSection }) {
  const d = useProfileData();
  const { form, set } = useProfileForm(d);
  const { save, busy } = useSaves(d);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [pwOpen, setPwOpen] = useState(false);
  const guardianContact = useChildGuardianContact(d, form, (k, v) => { set(k, v); setSaved(false); });
  if (d.member.isChild && section !== "personal") return <Navigate to={`${PORTAL_PATHS.profile}/edit/personal`} replace />;
  if (loadFailed(d.queries)) return <ProfileLoadFailed d={d} />;
  if (d.isPending || !form) return <PortalPageLoading />;
  const change = (k: keyof Form, v: string) => { set(k, v); setSaved(false); };
  const beltLocked = isDeclaredBeltLocked(d.own);
  const ecLocked = guardianContact.ticked;
  const text = (k: keyof Form, label: string, placeholder: string, type = "text", readOnly = false) => (
    <div key={k} className="flex flex-col gap-1.5">
      <label className="text-[14px] font-bold text-white" htmlFor={`f-${k}`}>{label}</label>
      {type === "tel"
        ? <PortalPhoneInput id={`f-${k}`} value={form[k]} onChange={(v) => change(k, v)} readOnly={readOnly} className={PHONE_FIELD} />
        : <input id={`f-${k}`} type={type} value={form[k]} placeholder={placeholder} readOnly={readOnly} onChange={(e) => change(k, e.target.value)} className={cn(PHONE_FIELD, error && k === "full_name" && !form.full_name.trim() && "border-portal-danger", readOnly && READ_ONLY_FIELD)} />}
    </div>
  );
  const area = (k: keyof Form, label: string, placeholder: string) => (
    <div key={k} className="flex flex-col gap-1.5">
      <label className="text-[14px] font-bold text-white" htmlFor={`f-${k}`}>{label}</label>
      <textarea id={`f-${k}`} rows={5} value={form[k]} placeholder={placeholder} onChange={(e) => change(k, e.target.value)} className={cn(PHONE_FIELD, "resize-y py-3 leading-[1.5]")} />
    </div>
  );
  const studioFields = (
    <>
      {text("weight_kg", "Weight (kg)", "e.g. 68")}
      {text("height_cm", "Height (cm)", "e.g. 167")}
      {text("institution", d.member.isChild ? "School" : "School / Workplace", "The school or workplace you attend")}
      <SelectField label="Area of Residence" placeholder="Not set" options={AREA_OPTIONS.slice(1)} value={form.residence_area} onChange={(v) => change("residence_area", v)} />
      {form.residence_area === RESIDENCE_OTHER && text("residence_other", "Your Area", "Type your area")}
      {text("previous_academy", "Previous Academy / Gym", "If any")}
      <SelectField label="How did you hear about us?" placeholder="Not set" options={REFERRAL_OPTIONS.slice(1)} value={form.referral_source} onChange={(v) => change("referral_source", v)} />
      {referralChannelOption(form.referral_source)
        && text("referral_detail", referralChannelOption(form.referral_source)!.detailLabel, referralChannelOption(form.referral_source)!.detailPlaceholder)}
      <SelectField label="Registered For" placeholder="Not set" options={programOptions(d.classes, audienceForDob(form.date_of_birth).audience, form.program_interest)} value={form.program_interest} onChange={(v) => change("program_interest", v)} />
    </>
  );
  const fields: (keyof Form)[] =
    section === "personal"
      ? (d.member.isChild
        ? ["full_name", "date_of_birth", "gender", "emergency_contact_name", "emergency_contact_phone", ...STUDIO_KEYS, "medical_notes", "support_notes"]
        : ["full_name", "phone", "date_of_birth", "gender"])
      : section === "details" ? STUDIO_KEYS
      : section === "health" ? ["medical_notes"]
      : section === "bjj" ? ["declared_belt", "experience_level", "first_time_bjj"]
        : section === "bio" ? ["bio"]
          : section === "emergency" ? ["emergency_contact_name", "emergency_contact_phone"] : [];
  const onSave = async () => {
    const err = await save(form, fields);
    if (err === null) { setError(""); setSaved(true); window.scrollTo({ top: 0, behavior: "smooth" }); } else if (err) setError(err);
  };
  const title = SECTION_TITLE[section].split(" ");
  return (
    <div className="flex flex-col gap-5 animate-portal-in">
      <PageTitle desktop={false}>{title.join(" ")}</PageTitle>
      {saved && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[rgba(141,176,151,.3)] bg-[rgba(141,176,151,.1)] px-4 py-3.5">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 flex-none" aria-hidden><path d="M20 6 9 17l-5-5" /></svg>
          <p className="m-0 text-[16px] leading-[1.5] text-white">Saved. Your changes are stored.</p>
        </div>
      )}
      <div className="flex flex-col gap-4">
        {section === "personal" && (
          <>
            {text("full_name", "Full Name (required)", "Your full name")}
            {error && !form.full_name.trim() && <p data-err="" className="-mt-2.5 m-0 text-[14px] leading-[1.5] text-portal-danger">{error}</p>}
            {!d.member.isChild && text("phone", "Phone Number", "+62 …", "tel")}
            <DateField {...birthDatePickerProps()} label="Date of Birth" value={form.date_of_birth} onChange={(v) => change("date_of_birth", v)} />
            <SelectField label="Gender" placeholder="Not set" options={GENDERS} value={form.gender} onChange={(v) => change("gender", v)} />
            {d.member.isChild && (
              <>
                <GuardianContactToggle contact={guardianContact} />
                {text("emergency_contact_name", "Emergency Contact Name", "Who should we call?", "text", ecLocked)}
                {text("emergency_contact_phone", "Emergency Contact Phone", "+62 …", "tel", ecLocked)}
                {studioFields}
                {area("medical_notes", "Medical Conditions / Allergies", `If none, write "${MEDICAL_NONE}"`)}
                {area("support_notes", "Help your child feel comfortable (optional)", "Sensory, developmental, learning or medical considerations — coaches only")}
              </>
            )}
          </>
        )}
        {section === "details" && studioFields}
        {section === "health" && (
          <>
            {area("medical_notes", "Medical Conditions / Allergies", `If none, write "${MEDICAL_NONE}"`)}
            <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">Kept confidential — only the academy and the coaches of your classes can see it.</p>
          </>
        )}
        {section === "bjj" && (
          <>
            <div className="flex flex-col gap-1.5">
              <SelectField label="Declared Belt" placeholder="Not set" options={BELTS} value={form.first_time_bjj === "yes" ? "white" : form.declared_belt} disabled={form.first_time_bjj === "yes" || beltLocked} onChange={(v) => change("declared_belt", v)} />
              <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">{beltLocked ? BELT_LOCKED_NOTE : "This is what you tell us. Your official belt is set by the academy."}</p>
            </div>
            <SelectField label="Experience Level" placeholder="Not set" options={EXPERIENCE} value={form.experience_level} onChange={(v) => change("experience_level", v)} />
            <SelectField label="First time training BJJ?" placeholder="Not set" options={YES_NO} value={form.first_time_bjj} disabled={beltLocked} onChange={(v) => change("first_time_bjj", v)} />
          </>
        )}
        {section === "bio" && area("bio", "About you", "A few words about your training")}
        {section === "emergency" && (
          <>
            {text("emergency_contact_name", "Contact Name", "Who should we call?")}
            {text("emergency_contact_phone", "Contact Phone", "+62 …", "tel")}
          </>
        )}
        {section === "account" && (
          <div className="flex flex-col gap-1.5">
            <label className="text-[14px] font-bold text-white">Email Address</label>
            <div className="flex min-h-12 w-full items-center rounded-xl border border-portal-edge bg-portal-chip px-4 text-[16px] text-portal-sub [overflow-wrap:anywhere]">{d.user?.email}</div>
            <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">Contact support to change your email</p>
          </div>
        )}
      </div>
      {error && form.full_name.trim() && <p role="alert" className="m-0 text-[14px] text-portal-danger">{error}</p>}
      {section === "account" && (
        <PButton tier="secondary" onClick={() => setPwOpen(true)} className="min-h-12 w-full whitespace-nowrap rounded-xl border border-portal-edge bg-portal-card text-[16px] font-bold text-white">Change Password</PButton>
      )}
      {section === "belt" && <BeltHistoryList d={d} />}
      {fields.length > 0 && (
        <StickyActionBar>
          <PButton tier="primary" disabled={busy} onClick={onSave} className={cn(PRIMARY_BTN, "min-h-[52px] w-full text-[17px]")}>{busy ? "Saving…" : "Save"}</PButton>
        </StickyActionBar>
      )}

      <PasswordDialog open={pwOpen} onOpenChange={setPwOpen} desktop={false} />
    </div>
  );
}

function PhoneSettings() {
  const navigate = useNavigate();
  const { data: whatsapp } = useAdminWhatsApp();
  const { members } = useMemberContext();
  const [pwOpen, setPwOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const d = useProfileData();
  if (d.member.isChild) return <Navigate to={PORTAL_PATHS.profile} replace />;
  const settingsState = { state: { backLabel: "Settings", backTo: `${PORTAL_PATHS.profile}/settings` } };
  const wa = whatsapp ? `https://wa.me/${String(whatsapp).replace(/\D/g, "")}` : "";
  const extra: [string, () => void][] = [
    ["Notifications", () => navigate(`${PORTAL_PATHS.profile}/notifications`)],
    ["Achievements", () => navigate(PORTAL_PATHS.achievements, { state: { backLabel: "Settings", backTo: `${PORTAL_PATHS.profile}/settings` } })],
    ["Privacy", () => navigate(`${PORTAL_PATHS.profile}/privacy`)],
  ];
  const family = members.map((m) => firstNameOf(m.full_name)).join(" and ");
  const groups: [string, [string, string, () => void][]][] = [
    ["App", [
      ["Language", "English", () => navigate(`${PORTAL_PATHS.profile}/language`)],
      ["App tour", "See what each part of the app does", replayTour],
    ]],
    ["Account", [
      ["Change Password", "", () => setPwOpen(true)],
      ["Family", family, () => navigate(PORTAL_PATHS.family, settingsState)],
    ]],
    ["Help and academy", [
      ...(wa ? [["Contact Admin", "Opens WhatsApp", () => window.open(wa, "_blank", "noopener,noreferrer")] as [string, string, () => void]] : []),
      ["Shop", "Gear from the academy", () => navigate(PORTAL_PATHS.shop, settingsState)],
      ["My Orders", "", () => navigate(PORTAL_PATHS.orders, settingsState)],
      ["Share Your Story", "", () => navigate(`${PORTAL_PATHS.profile}/story`)],
    ]],
    ["About", [
      ["Terms & Conditions", "", () => navigate(`${PORTAL_PATHS.profile}/legal/terms`)],
      ["Privacy Policy", "", () => navigate(`${PORTAL_PATHS.profile}/legal/privacy`)],
      ["About", "Credence member portal", () => navigate(`${PORTAL_PATHS.profile}/legal/about`)],
    ]],
  ];
  return (
    <div className="flex flex-col gap-6 animate-portal-in">
      <PageTitle desktop={false}>App Settings</PageTitle>
      <div className="flex flex-col border-y border-portal-line">
        {extra.map(([label, fn], i) => (
          <button key={label} type="button" onClick={fn} className="flex min-h-14 w-full items-center gap-3 border-0 bg-transparent py-3 text-left" style={{ borderTop: `1px solid ${i ? "#262626" : "transparent"}` }}>
            <span className="min-w-0 flex-1 text-[16px] font-medium text-white">{label}</span>
            <RowChevron />
          </button>
        ))}
      </div>
      {groups.map(([label, rows]) => (
        <div key={label} className="flex flex-col gap-2.5">
          <SectionLabel>{label}</SectionLabel>
          {rows.map(([l, v, fn]) => <ChevronRow key={l} label={l} value={v} onClick={fn} />)}
        </div>
      ))}
      <button type="button" onClick={() => setLogoutOpen(true)} className="min-h-[52px] w-full whitespace-nowrap rounded-xl border border-portal-edge bg-transparent px-4 text-left text-[16px] font-semibold text-portal-red">Sign Out</button>
      <PasswordDialog open={pwOpen} onOpenChange={setPwOpen} desktop={false} />
      <LogoutDialog open={logoutOpen} onOpenChange={setLogoutOpen} desktop={false} />
    </div>
  );
}

function PhoneStory() {
  const navigate = useNavigate();
  const s = useStory();
  const d = useProfileData();
  return (
    <div className="flex flex-col gap-5 animate-portal-in">
      <PageTitle desktop={false}>Share Your Story</PageTitle>
      {s.sent ? (
        <div className="flex flex-col gap-3">
          <div className="rounded-xl border border-[rgba(141,176,151,.3)] bg-[rgba(141,176,151,.1)] p-4">
            <div className="mb-1 text-[16px] font-bold text-portal-sage">Thank you</div>
            <p className="m-0 text-[16px] leading-[1.5] text-white">The academy reads every story before it is shared on the website.</p>
          </div>
          <PButton tier="secondary" onClick={() => navigate(`${PORTAL_PATHS.profile}/settings`)} className="min-h-12 w-full whitespace-nowrap rounded-xl border border-portal-edge bg-portal-card text-[16px] font-bold text-white">Back to Settings</PButton>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">Tell other people what training here has meant to you or your family.</p>
          <div className="flex flex-col gap-1.5">
            <label className="text-[14px] font-bold text-white" htmlFor="story">Your story</label>
            <textarea id="story" rows={6} value={s.text} onChange={(e) => s.setText(e.target.value)} placeholder="How did you start, and what changed?" className={cn(PHONE_FIELD, "resize-y py-3 leading-[1.5]")} />
            {s.error && <p data-err="" className="m-0 text-[14px] leading-[1.5] text-portal-danger">Please write at least one sentence.</p>}
          </div>
          <button type="button" role="switch" aria-checked={s.ok} onClick={() => s.setOk(!s.ok)} className="flex min-h-16 w-full items-center gap-3 rounded-none border-0 border-b border-portal-line bg-transparent px-0.5 py-3 text-left">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[16px] font-semibold text-white">Show my name</span>
              <span className="text-[14px] text-portal-sub">{s.ok ? `Shared as ${firstNameOf(d.member.name)}` : "Shared without your name"}</span>
            </div>
            <span className="w-[30px] flex-none text-right text-[14px] font-bold" style={{ color: s.ok ? "#8db097" : "#a6a6a6" }}>{s.ok ? "On" : "Off"}</span>
            <span className="flex h-7 w-12 flex-none items-center rounded-full border p-0.5" style={{ background: s.ok ? "#8db097" : "#262626", borderColor: s.ok ? "#8db097" : "#4d4d4d", justifyContent: s.ok ? "flex-end" : "flex-start" }}>
              <span className="h-[22px] w-[22px] rounded-full" style={{ background: s.ok ? "#0a0a0a" : "#a6a6a6" }} />
            </span>
          </button>
          <PButton tier="primary" disabled={s.busy} onClick={s.send} className={cn(PRIMARY_BTN, "min-h-[52px] w-full text-[17px]")}>{s.busy ? "Sending…" : "Submit"}</PButton>
        </div>
      )}
    </div>
  );
}

function PhoneLanguage() {
  return (
    <div className="flex flex-col gap-5 animate-portal-in">
      <PageTitle desktop={false}>Language</PageTitle>
      <div className="flex min-h-14 items-center gap-3 rounded-xl border border-[rgba(141,176,151,.3)] bg-[rgba(141,176,151,.08)] px-4">
        <span className="flex-1 text-[16px] font-bold text-white">English</span>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M20 6 9 17l-5-5" /></svg>
      </div>
      <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">The app is available in English only.</p>
    </div>
  );
}

function PhoneLegal({ kind }: { kind: string }) {
  const legal = useLegal(kind);
  return (
    <div className="flex flex-col gap-5 animate-portal-in">
      <PageTitle desktop={false}>{legal.title}</PageTitle>
      {legal.updated && <p className="-mt-2 m-0 text-[14px] text-portal-sub">{legal.updated}</p>}
      {kind === "terms" && <OwnSignedWaiver />}
      <div className="flex flex-col gap-3">
        {legal.items.map((i: { h: string; p: string }, n: number) => (
          <div key={n} className="flex flex-col gap-1 border-b border-portal-line px-0.5 py-3">
            <span className="text-[16px] font-bold text-white">{i.h}</span>
            <RichText html={richBodyHtml({ content: i.p })} className="text-[16px] leading-[1.5] text-portal-sub" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Notification Settings / Privacy on the phone - adults only (a child has no login). */
function PhoneSettingsScreen({ screen }: { screen: "notifications" | "privacy" }) {
  const d = useProfileData();
  if (d.member.isChild) return <Navigate to={PORTAL_PATHS.profile} replace />;
  return screen === "notifications" ? <NotificationSettings desktop={false} /> : <PrivacySettings desktop={false} />;
}

function ProfileMobile() {
  const { screen, edit, kind } = useRoute();
  if (screen === "personal") return <PhonePersonal />;
  if (screen === "edit") return <PhoneSection section={edit ?? "personal"} key={edit ?? "personal"} />;
  if (screen === "settings") return <PhoneSettings />;
  if (screen === "story") return <PhoneStory />;
  if (screen === "language") return <PhoneLanguage />;
  if (screen === "notifications" || screen === "privacy") return <PhoneSettingsScreen screen={screen} />;
  if (screen === "legal") return <PhoneLegal kind={kind} />;
  return <PhoneHub />;
}

export default function Profile() {
  const desktop = useIsPortalDesktop();
  return desktop ? <ProfileDesktop /> : <ProfileMobile />;
}
