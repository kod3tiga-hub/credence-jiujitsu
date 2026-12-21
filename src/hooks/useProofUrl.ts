import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PROOF_LINK_SECONDS, proofStorageRef } from "@/lib/paymentProof";

export type ProofUrlState =
  | { status: "none"; url: null }
  | { status: "loading"; url: null }
  | { status: "error"; url: null }
  | { status: "ready"; url: string };

/**
 * A short-lived link to show a stored payment proof: the database keeps only `<bucket>/<path>`,
 * and a {@link PROOF_LINK_SECONDS}-second signed URL is made at the moment it is shown, under the
 * viewer's own storage rights (admin, a sub-admin with the Payments or Merch grant, or the member
 * who uploaded it). An old stored signed URL is re-signed the same way. Anything that is not a
 * proof in our buckets is returned unchanged.
 */
export function useProofUrl(value?: string | null): ProofUrlState & { retry: () => void } {
  const ref = proofStorageRef(value);
  const query = useQuery({
    queryKey: ["proof-url", ref?.bucket ?? null, ref?.path ?? null],
    enabled: !!ref,
    // Re-sign well before the link runs out, and never keep one past its life.
    staleTime: (PROOF_LINK_SECONDS - 60) * 1000,
    gcTime: (PROOF_LINK_SECONDS - 30) * 1000,
    retry: 1,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(ref!.bucket).createSignedUrl(ref!.path, PROOF_LINK_SECONDS);
      if (error || !data?.signedUrl) throw error ?? new Error("No link");
      return data.signedUrl;
    },
  });
  const retry = () => void query.refetch();

  if (!value) return { status: "none", url: null, retry };
  if (!ref) return { status: "ready", url: value, retry };
  if (query.data) return { status: "ready", url: query.data, retry };
  if (query.isError) return { status: "error", url: null, retry };
  return { status: "loading", url: null, retry };
}
