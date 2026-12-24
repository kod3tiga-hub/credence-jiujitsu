import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchNoPhotoCount,
  fetchSessionPhotoCounts,
  fetchSessionPhotos,
  signSessionPhotos,
  type PhotoSession,
} from "@/services/sessionPhotos/sessionPhotos";

/** Every session-photo view lives under this root (never persisted - see persistedQueries.ts). */
export const SESSION_PHOTOS_ROOT = "session-photos";

export function useSessionPhotos(session: PhotoSession | null, enabled = true) {
  return useQuery({
    queryKey: [SESSION_PHOTOS_ROOT, "session", session?.scheduleId ?? null, session?.date ?? null, session?.classId ?? null, session?.className ?? null],
    enabled: enabled && !!session?.date,
    staleTime: 0,
    queryFn: () => fetchSessionPhotos(session!),
  });
}

/** 5-minute links for the photos on screen; refreshed before they run out. */
export function useSessionPhotoUrls(paths: string[]) {
  const sorted = [...paths].sort();
  return useQuery({
    queryKey: [SESSION_PHOTOS_ROOT, "urls", sorted.join("|")],
    enabled: sorted.length > 0,
    staleTime: 240_000,
    refetchInterval: 240_000,
    queryFn: () => signSessionPhotos(sorted),
  });
}

export function useSessionPhotoCounts(from: string | null, to: string | null) {
  return useQuery({
    queryKey: [SESSION_PHOTOS_ROOT, "counts", from, to],
    enabled: !!from && !!to,
    staleTime: 30_000,
    queryFn: () => fetchSessionPhotoCounts(from!, to!),
  });
}

export function useNoPhotoCount(scheduleId: string | null, date: string | null, enabled = true) {
  return useQuery({
    queryKey: [SESSION_PHOTOS_ROOT, "no-photos", scheduleId, date],
    enabled: enabled && !!scheduleId && !!date,
    staleTime: 60_000,
    queryFn: () => fetchNoPhotoCount(scheduleId!, date!),
  });
}

/** After an upload, a publish or a removal: every photo view, and the public Gallery. */
export function useInvalidateSessionPhotos() {
  const queryClient = useQueryClient();
  return (galleryChanged = false) => {
    void queryClient.invalidateQueries({ queryKey: [SESSION_PHOTOS_ROOT] });
    if (galleryChanged) {
      void queryClient.invalidateQueries({ queryKey: ["gallery"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "gallery"] });
    }
  };
}
