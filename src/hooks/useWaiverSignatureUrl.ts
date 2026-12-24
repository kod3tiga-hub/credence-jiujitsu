import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { WAIVER_BUCKET } from "@/services/registration/waiverService";

/** Seconds a signature image link lives (like a payment proof's). */
export const SIGNATURE_LINK_SECONDS = 300;

/** `waiver-signatures/<path>` → the path inside the bucket, else null. */
export function signatureObjectPath(imagePath: string | null | undefined): string | null {
  const prefix = `${WAIVER_BUCKET}/`;
  return imagePath && imagePath.startsWith(prefix) ? imagePath.slice(prefix.length) : null;
}

/**
 * A short-lived link to a drawn signature: the private bucket is read under the viewer's
 * own storage rights - the signer, the member's guardians, staff who may open Members.
 */
export function useWaiverSignatureUrl(imagePath: string | null | undefined) {
  const path = signatureObjectPath(imagePath);
  return useQuery({
    queryKey: ["waiver-signature-url", path],
    enabled: !!path,
    staleTime: (SIGNATURE_LINK_SECONDS - 60) * 1000,
    gcTime: (SIGNATURE_LINK_SECONDS - 30) * 1000,
    retry: 1,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(WAIVER_BUCKET).createSignedUrl(path!, SIGNATURE_LINK_SECONDS);
      if (error || !data?.signedUrl) throw error ?? new Error("No link");
      return data.signedUrl;
    },
  });
}
