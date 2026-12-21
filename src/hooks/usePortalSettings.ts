import { useQuery, useQueryClient } from "@tanstack/react-query";
import { refuseWhileOffline } from "@/lib/offline";
import { supabase } from "@/integrations/supabase/client";
import { NEW_PATH_UPLOAD } from "@/lib/storageUpload";
import { useAuthContext } from "@/contexts/AuthContext";
import type { NotificationPrefs, PrivacyPrefs } from "@/services/portal/portalPrefs";

/**
 * The member's own portal settings: notification and privacy preferences, the app tour, and the
 * profile cover photo - all on the member's own `users` row. The database validates the
 * preference JSON (`fn_sanitize_portal_prefs`).
 */

export interface PortalSettings {
  notification_prefs: NotificationPrefs;
  privacy_prefs: PrivacyPrefs;
  tour_state: "done" | "skipped" | null;
  cover_photo_url: string | null;
}

export const portalSettingsKey = (userId: string | undefined) => ["member-settings", userId] as const;

export function usePortalSettings() {
  const { user } = useAuthContext();
  return useQuery({
    queryKey: portalSettingsKey(user?.id),
    enabled: !!user?.id,
    staleTime: 0,
    queryFn: async (): Promise<PortalSettings> => {
      const { data, error } = await supabase
        .from("users")
        .select("notification_prefs, privacy_prefs, tour_state, cover_photo_url")
        .eq("id", user!.id)
        .single();
      if (error) throw error;
      return {
        notification_prefs: (data?.notification_prefs as NotificationPrefs) || {},
        privacy_prefs: (data?.privacy_prefs as PrivacyPrefs) || {},
        tour_state: (data?.tour_state as PortalSettings["tour_state"]) ?? null,
        cover_photo_url: data?.cover_photo_url ?? null,
      };
    },
  });
}

/** Write part of the settings row, updating the cache first so a switch answers at once. */
export function useSavePortalSettings() {
  const { user } = useAuthContext();
  const queryClient = useQueryClient();
  return async (patch: Partial<PortalSettings>) => {
    if (!user?.id) throw new Error("Your session has expired. Please sign in again.");
    refuseWhileOffline("change"); // before the cache shows the switch moved
    const key = portalSettingsKey(user.id);
    const before = queryClient.getQueryData<PortalSettings>(key);
    if (before) queryClient.setQueryData<PortalSettings>(key, { ...before, ...patch });
    const { error } = await supabase.from("users").update(patch as any).eq("id", user.id);
    if (error) {
      if (before) queryClient.setQueryData(key, before);
      throw error;
    }
    void queryClient.invalidateQueries({ queryKey: key });
  };
}

/** Upload a cover photo (`profile-photos/<user>/cover-<time>.webp`; the cover cropper already made it WebP) or remove it. */
export function useCoverPhoto() {
  const { user } = useAuthContext();
  const save = useSavePortalSettings();
  return {
    upload: async (file: File) => {
      if (!user?.id) throw new Error("Your session has expired. Please sign in again.");
      if (!file.type.startsWith("image/")) throw new Error("Please choose a photo.");
      refuseWhileOffline("photo");
      // A new name every time, so never upsert: an upsert also needs a storage SELECT policy,
      // which members do not have on this public bucket (RLS 42501 → "Could not upload").
      const path = `${user.id}/cover-${Date.now()}.webp`;
      const { error } = await supabase.storage.from("profile-photos").upload(path, file, { ...NEW_PATH_UPLOAD, contentType: file.type || "image/webp" });
      if (error) throw new Error("Could not upload the photo. Please try again.");
      const { data } = supabase.storage.from("profile-photos").getPublicUrl(path);
      await save({ cover_photo_url: data.publicUrl });
    },
    remove: () => save({ cover_photo_url: null }),
  };
}
