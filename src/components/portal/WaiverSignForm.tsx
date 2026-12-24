import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuthContext } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";
import { useWaiverDocument } from "@/hooks/useWaiverDocument";
import { signatureMark, signatureReady, type SignatureDraft } from "@/lib/signatureDraft";
import { signWaiver } from "@/services/registration/waiverService";
import { cn } from "@/lib/utils";
import { PButton, PRIMARY_BTN, Spinner } from "@/components/portal/PortalUI";
import { WaiverSigner } from "@/components/register/SignaturePad";

/**
 * Sign (or sign again) the waiver from inside the app: the same signature block the sign-up ends
 * with (`WaiverSigner`), for the account holder or a child they manage (signed on their behalf).
 * The database records the signature, the evidence trail and the terms / waiver / media consents
 * at the current version; `onDone` runs once it is saved.
 */
export function WaiverSignForm({ memberId, isChild, memberName, onDone }: {
  memberId: string;
  isChild: boolean;
  /** The child's name, for "I also sign on behalf of …". */
  memberName?: string;
  onDone: () => void;
}) {
  const { profile } = useAuthContext();
  const queryClient = useQueryClient();
  const doc = useWaiverDocument();
  const signerName = (profile as { full_name?: string | null } | null)?.full_name ?? "";
  const [agreed, setAgreed] = useState(false);
  const [signature, setSignature] = useState<SignatureDraft | null>(null);
  const [errors, setErrors] = useState<{ agree?: string | null; signature?: string | null }>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next = {
      agree: agreed ? null : "Tick the box to confirm you have read and agree.",
      signature: signatureReady(signature) ? null : "Draw your signature, or type your full name.",
    };
    setErrors(next);
    if (next.agree || next.signature || !signatureReady(signature)) return;
    if (!doc.textHash) return setFailure("The waiver is still loading. Wait a moment and try again.");
    setBusy(true);
    setFailure(null);
    const result = await signWaiver({
      memberIds: [memberId],
      mark: await signatureMark(signature),
      signerName: signerName || (signature.kind === "typed" ? signature.name : ""),
      textHash: doc.textHash,
    });
    setBusy(false);
    if (!result.success) return setFailure(result.error);
    void queryClient.invalidateQueries({ queryKey: ["member-dashboard"] });
    void queryClient.invalidateQueries({ queryKey: ["member-waiver"] });
    void queryClient.invalidateQueries({ queryKey: ["waiver-signatures"] });
    toast({ title: "Waiver signed. See you on the mat." });
    onDone();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      <WaiverSigner
        idPrefix="resign"
        agreed={agreed}
        onAgreedChange={(v) => { setAgreed(v); setErrors((er) => ({ ...er, agree: null })); }}
        signature={signature}
        onSignatureChange={(d) => { setSignature(d); setErrors((er) => ({ ...er, signature: null })); }}
        signerName={signerName}
        forNames={isChild && memberName ? [memberName] : []}
        errors={errors}
      />
      <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">Ask the front desk if you need help.</p>
      {failure && <p data-err="" className="m-0 text-[14px] leading-[1.5] text-portal-danger">{failure}</p>}
      <PButton type="submit" tier="primary" disabled={busy || doc.isLoading} aria-busy={busy} className={cn(PRIMARY_BTN, "min-h-[52px] w-full text-[17px]")}>
        {busy ? <><Spinner />Saving…</> : "Sign Waiver"}
      </PButton>
    </form>
  );
}
