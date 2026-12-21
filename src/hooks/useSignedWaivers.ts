import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { useWaiverDocument } from "@/hooks/useWaiverDocument";
import { signatureObjectPath } from "@/hooks/useWaiverSignatureUrl";
import { fetchWaiverSignatures, WAIVER_BUCKET, type WaiverSignature } from "@/services/registration/waiverService";

/**
 * The signed waivers of some members, and their PDF copies: an adult on
 * Profile, a child on Family, staff on Member Detail. The rows come from `waiver_signatures` (RLS: the
 * signer, the member's guardians, staff); the PDF is built in the browser when Download is pressed
 * (`downloadWaiverPdf`, imported on click so jsPDF loads only then).
 */

export const signedWaiversKey = (memberIds: string[]) => ["waiver-signatures", [...memberIds].sort().join(",")] as const;

export function useSignedWaivers(memberIds: string[]) {
  return useQuery({
    queryKey: signedWaiversKey(memberIds),
    enabled: memberIds.length > 0,
    staleTime: 0,
    queryFn: (): Promise<WaiverSignature[]> => fetchWaiverSignatures(memberIds),
  });
}

/** The person a signature covers, for the printed copy. */
export interface WaiverPerson {
  name: string;
  /** Signed by a guardian on their behalf. */
  isChild: boolean;
}

/**
 * `download(signature, person)` builds and saves the PDF. `assistedByName` is given only to staff: a member's
 * own copy never mentions assisted signing.
 */
export function useWaiverPdfDownload() {
  const doc = useWaiverDocument();
  const [busyId, setBusyId] = useState<string | null>(null);

  const download = async (sig: WaiverSignature, person: WaiverPerson, assistedByName: string | null = null) => {
    if (!doc.textHash) {
      toast({ title: "The waiver is still loading", description: "Wait a moment and try again.", tone: "info" });
      return;
    }
    setBusyId(sig.id);
    try {
      let imagePng: Uint8Array | null = null;
      const path = signatureObjectPath(sig.image_path);
      if (sig.kind === "drawn" && path) {
        const { data, error } = await supabase.storage.from(WAIVER_BUCKET).download(path);
        if (error || !data) throw error ?? new Error("Signature image unavailable");
        imagePng = new Uint8Array(await data.arrayBuffer());
      }
      const { downloadWaiverPdf } = await import("@/lib/waiverPdf");
      await downloadWaiverPdf({
        memberName: person.name,
        signerName: sig.signer_name,
        onBehalf: person.isChild,
        signedAt: sig.signed_at,
        version: sig.waiver_version,
        kind: sig.kind,
        typedName: sig.typed_name,
        imagePng,
        textHash: sig.text_hash,
        currentTextHash: doc.textHash,
        parts: doc.parts,
        assistedByName,
        ipAddress: sig.ip_address,
        userAgent: sig.user_agent,
      });
    } catch (e) {
      console.error("Signed waiver not downloaded:", e);
      toast({ title: "The PDF couldn't be made", description: "Check your connection and try again.", variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  };
  return { download, busyId, ready: !!doc.textHash };
}
