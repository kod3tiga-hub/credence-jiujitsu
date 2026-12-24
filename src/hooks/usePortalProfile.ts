import { useQuery, useQueryClient } from "@tanstack/react-query";
import { refuseWhileOffline } from "@/lib/offline";
import { supabase } from "@/integrations/supabase/client";
import { NEW_PATH_UPLOAD } from "@/lib/storageUpload";
import { useAuthContext } from "@/contexts/AuthContext";
import { sanitizeText } from "@/lib/sanitize";
import { CURRENT_CONSENT_POLICY_VERSION } from "@/lib/familyPolicy";
import type { StudioProfileRow } from "@/lib/memberProfileFields";

/**
 * Data behind the Profile, Family and Friends pages. The account holder's details are their
 * `users` row; a selected child's are that child's `members` row, written through
 * `update_member_profile` (guardians may call it - `can_manage_member`). Belt columns are never
 * written from here (belt guards).
 */

export interface OwnProfile {
  full_name: string | null;
  phone: string | null;
  date_of_birth: string | null;
  gender: string | null;
  bio: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  declared_belt: string | null;
  /** Set once the academy verified the belt; the declared belt is then locked. */
  belt_verified_at: string | null;
  experience_level: string | null;
  first_time_bjj: boolean | null;
  profile_photo_url: string | null;
  joined_at: string | null;
  created_at: string | null;
  // The studio's registration form.
  weight_kg: number | null;
  height_cm: number | null;
  institution: string | null;
  residence_area: string | null;
  previous_academy: string | null;
  referral_source: string | null;
  program_interest: string | null;
}

export interface ChildProfile extends StudioProfileRow {
  id: string;
  full_name: string | null;
  date_of_birth: string | null;
  gender: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  medical_notes: string | null;
  /** Confidential: anything that helps the child feel comfortable (coaches only). */
  support_notes: string | null;
  profile_photo_url: string | null;
  joined_at: string | null;
  created_at: string | null;
}

const STUDIO_COLUMNS = "weight_kg, height_cm, institution, residence_area, previous_academy, referral_source, program_interest";

export const ownProfileKey = (uid: string | undefined) => ["member-profile", uid] as const;

export function useOwnProfile() {
  const { user } = useAuthContext();
  return useQuery({
    queryKey: ownProfileKey(user?.id),
    enabled: !!user?.id,
    staleTime: 0,
    queryFn: async (): Promise<OwnProfile> => {
      const { data, error } = await supabase
        .from("users")
        .select(`full_name, phone, date_of_birth, gender, bio, emergency_contact_name, emergency_contact_phone, declared_belt, belt_verified_at, experience_level, first_time_bjj, profile_photo_url, joined_at, created_at, ${STUDIO_COLUMNS}`)
        .eq("id", user!.id)
        .single();
      if (error) throw error;
      return data as unknown as OwnProfile;
    },
  });
}

export function useChildProfile(memberId: string | null) {
  return useQuery({
    queryKey: ["member-profile", "child", memberId],
    enabled: !!memberId,
    staleTime: 0,
    queryFn: async (): Promise<ChildProfile> => {
      const { data, error } = await (supabase as any)
        .from("members")
        .select(`id, full_name, date_of_birth, gender, emergency_contact_name, emergency_contact_phone, medical_notes, support_notes, profile_photo_url, joined_at, created_at, ${STUDIO_COLUMNS}`)
        .eq("id", memberId)
        .single();
      if (error) throw error;
      return data as ChildProfile;
    },
  });
}

/**
 * The account holder's health notes. They live on their self `members` row, never on
 * `users` (specific personal data under UU 27/2022), so they are read and saved apart.
 */
export interface OwnHealth {
  id: string;
  medical_notes: string | null;
}

export function useOwnHealth() {
  const { user } = useAuthContext();
  return useQuery({
    queryKey: [...ownProfileKey(user?.id), "health"],
    enabled: !!user?.id,
    staleTime: 0,
    queryFn: async (): Promise<OwnHealth | null> => {
      const { data, error } = await supabase
        .from("members")
        .select("id, medical_notes")
        .eq("legacy_user_id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return (data as OwnHealth | null) ?? null;
    },
  });
}

/** The columns a member may write on their own `users` row from the Profile page. */
export type OwnProfilePatch = Partial<Pick<OwnProfile,
  "full_name" | "phone" | "date_of_birth" | "gender" | "bio" | "emergency_contact_name" | "emergency_contact_phone" |
  "declared_belt" | "experience_level" | "first_time_bjj" |
  "weight_kg" | "height_cm" | "institution" | "residence_area" | "previous_academy" | "referral_source" | "program_interest">>;

const clean = (v: string | null | undefined) => (v && v.trim() ? sanitizeText(v.trim()) : null);

/** Save part of the member's own profile, then refresh the auth profile (header, avatar). */
export function useSaveOwnProfile() {
  const { user, refreshProfile } = useAuthContext();
  const queryClient = useQueryClient();
  return async (patch: OwnProfilePatch) => {
    refuseWhileOffline("change");
    const payload: Record<string, unknown> = {};
    (Object.keys(patch) as (keyof OwnProfilePatch)[]).forEach((k) => {
      const v = patch[k];
      payload[k] = typeof v === "string" ? (k === "date_of_birth" || k === "gender" || k === "experience_level" || k === "declared_belt" || k === "program_interest" ? v || null : clean(v)) : v;
    });
    const { error } = await supabase.from("users").update(payload as any).eq("id", user!.id);
    if (error) throw error;
    await refreshProfile();
    void queryClient.invalidateQueries({ queryKey: ownProfileKey(user?.id) });
    void queryClient.invalidateQueries({ queryKey: ["member-dashboard"] });
  };
}

/**
 * Save some columns of a members row - a child's studio details, anyone's health notes -
 * through `update_member_details` (only the keys sent change; own account, a verified
 * guardian, or staff).
 */
export function useSaveMemberDetails() {
  const { user } = useAuthContext();
  const queryClient = useQueryClient();
  return async (memberId: string, details: Record<string, string | number | boolean | null>) => {
    refuseWhileOffline("change");
    const { error } = await supabase.rpc("update_member_details", { p_member_id: memberId, p_details: details });
    if (error) throw error;
    void queryClient.invalidateQueries({ queryKey: ["member-profile", "child", memberId] });
    void queryClient.invalidateQueries({ queryKey: [...ownProfileKey(user?.id), "health"] });
  };
}

/** Save a child's details - every field, as `update_member_profile` replaces them all. */
export function useSaveChildProfile() {
  const queryClient = useQueryClient();
  return async (child: ChildProfile) => {
    refuseWhileOffline("change");
    const { error } = await supabase.rpc("update_member_profile", {
      p_member_id: child.id,
      p_full_name: (child.full_name || "").trim(),
      p_date_of_birth: child.date_of_birth || undefined,
      p_gender: child.gender || undefined,
      p_emergency_contact_name: clean(child.emergency_contact_name) ?? undefined,
      p_emergency_contact_phone: clean(child.emergency_contact_phone) ?? undefined,
      p_medical_notes: clean(child.medical_notes) ?? undefined,
    });
    if (error) throw error;
    void queryClient.invalidateQueries({ queryKey: ["member-profile", "child", child.id] });
    void queryClient.invalidateQueries({ queryKey: ["managed-members"] });
    void queryClient.invalidateQueries({ queryKey: ["my-family"] });
  };
}

/** Upload a cropped profile photo (WebP) or remove it - the member's own `users` row only. */
export function useProfilePhoto() {
  const { user, refreshProfile } = useAuthContext();
  const queryClient = useQueryClient();
  const done = async () => {
    await refreshProfile();
    void queryClient.invalidateQueries({ queryKey: ownProfileKey(user?.id) });
    void queryClient.invalidateQueries({ queryKey: ["managed-members"] });
  };
  return {
    upload: async (blob: Blob) => {
      refuseWhileOffline("photo");
      // A new name every time, so never upsert - see useCoverPhoto (usePortalSettings.ts).
      const path = `${user!.id}/${Date.now()}.webp`;
      const { error: upErr } = await supabase.storage.from("profile-photos").upload(path, blob, { ...NEW_PATH_UPLOAD, contentType: "image/webp" });
      if (upErr) throw upErr;
      const { data } = supabase.storage.from("profile-photos").getPublicUrl(path);
      const { error } = await supabase.from("users").update({ profile_photo_url: data.publicUrl }).eq("id", user!.id);
      if (error) throw error;
      await done();
    },
    remove: async () => {
      refuseWhileOffline("change");
      const { error } = await supabase.from("users").update({ profile_photo_url: null }).eq("id", user!.id);
      if (error) throw error;
      await done();
    },
  };
}

export interface BeltPromotionRow {
  id: string;
  to_belt: string | null;
  to_stripes: number | null;
  promotion_date: string;
}

/** Belt promotions of the selected person (own `user_id`, a child's `member_id`), newest first. */
export function useBeltHistory(col: "user_id" | "member_id", val: string) {
  return useQuery({
    queryKey: ["member-dashboard", "belt-history", col, val],
    enabled: !!val,
    staleTime: 0,
    queryFn: async (): Promise<BeltPromotionRow[]> => {
      const { data, error } = await supabase
        .from("belt_promotions")
        .select("id, to_belt, to_stripes, promotion_date")
        .eq(col, val)
        .order("promotion_date", { ascending: false });
      if (error) throw error;
      return (data as BeltPromotionRow[]) || [];
    },
  });
}

// Family

export interface FamilyRow {
  id: string;
  full_name: string | null;
  member_type: string;
  profile_photo_url: string | null;
  belt_rank: string | null;
  belt_stripes: number | null;
  date_of_birth: string | null;
  role: "self" | "child";
  verification_status: string;
  /** Why the academy rejected this guardian link (5–300 characters); null unless rejected. */
  rejection_reason?: string | null;
  /** When the academy verified or rejected the link (timestamptz); null while waiting. */
  decided_at?: string | null;
  membership: { plan: string | null; status: string | null; end_date: string | null } | null;
}

export function useMyFamily() {
  return useQuery({
    queryKey: ["my-family"],
    staleTime: 0,
    queryFn: async (): Promise<FamilyRow[]> => {
      const { data, error } = await supabase.rpc("get_my_family");
      if (error) throw error;
      return (data as unknown as FamilyRow[]) || [];
    },
  });
}

export interface ConsentRow {
  member_id: string;
  consent_type: string;
  granted_at: string;
  withdrawn_at: string | null;
}

/** Consents of the children on the account (guardians may read them - can_manage_member). */
export function useChildConsents(memberIds: string[]) {
  return useQuery({
    queryKey: ["my-family", "consents", memberIds.join(",")],
    enabled: memberIds.length > 0,
    staleTime: 0,
    queryFn: async (): Promise<ConsentRow[]> => {
      const { data, error } = await supabase
        .from("consent_records")
        .select("member_id, consent_type, granted_at, withdrawn_at")
        .in("member_id", memberIds)
        .order("granted_at", { ascending: false });
      if (error) throw error;
      return (data as ConsentRow[]) || [];
    },
  });
}

/**
 * Add a child as their guardian (`add_child_as_guardian`) - pending academy verification.
 * Resolves to the new child's member id.
 */
export function useAddChild() {
  const queryClient = useQueryClient();
  return async (input: {
    fullName: string; dateOfBirth: string; gender: string; consents: string[];
    /** The rest of the studio form (update_member_details keys) and the guardian's T&C + waiver acceptance. */
    details?: Record<string, string | number | boolean | null>;
    acceptTerms?: boolean;
  }) => {
    refuseWhileOffline("change");
    const { data: memberId, error } = await supabase.rpc("add_child_as_guardian", {
      p_full_name: input.fullName.trim(),
      p_date_of_birth: input.dateOfBirth || undefined,
      p_gender: input.gender || undefined,
      p_consent_types: input.consents,
      p_policy_version: CURRENT_CONSENT_POLICY_VERSION,
    });
    if (error) throw error;
    if (memberId && (input.details || input.acceptTerms)) {
      // The guardian link is still pending here, so this goes through complete_child_registration.
      const { error: detailsError } = await supabase.rpc("complete_child_registration", {
        p_member_id: memberId as string,
        p_details: (input.details ?? {}) as never,
        p_accept_terms: !!input.acceptTerms,
      });
      if (detailsError) throw detailsError;
    }
    void queryClient.invalidateQueries({ queryKey: ["my-family"] });
    void queryClient.invalidateQueries({ queryKey: ["managed-members"] });
    return (memberId as string | null) ?? null;
  };
}

// Story

/** Share your story: an unpublished testimonial the academy reviews (source `app_member`). */
export function useSubmitStory() {
  const { profile } = useAuthContext();
  return async (text: string, showName: boolean) => {
    refuseWhileOffline("story");
    const name = (profile as any)?.full_name as string | undefined;
    const { error } = await supabase.from("testimonials").insert([{
      author_name: showName && name ? name.split(/\s+/)[0] : "Credence member",
      content: sanitizeText(text.trim()),
      source: "app_member",
      is_published: false,
      is_featured: false,
    }]);
    if (error) throw error;
  };
}

// Friends' training

export interface FriendTrainingRow {
  user_id: string;
  booking_date: string;
  class_name: string;
}

/** Attended classes of accepted friends (`get_friend_training` returns nothing for anyone else). */
export function useFriendTraining(userIds: string[]) {
  const { user } = useAuthContext();
  return useQuery({
    queryKey: ["member-friendships", user?.id, "training", userIds.slice().sort().join(",")],
    enabled: !!user?.id && userIds.length > 0,
    staleTime: 60_000,
    queryFn: async (): Promise<Map<string, FriendTrainingRow[]>> => {
      const { data, error } = await (supabase as any).rpc("get_friend_training", { p_user_ids: userIds });
      if (error) throw error;
      const map = new Map<string, FriendTrainingRow[]>();
      ((data as FriendTrainingRow[]) || []).forEach((r) => map.set(r.user_id, [...(map.get(r.user_id) || []), r]));
      return map;
    },
  });
}
