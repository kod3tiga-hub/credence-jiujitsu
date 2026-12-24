import { FileText, ImageOff } from "lucide-react";
import { isPdfUrl } from "@/lib/paymentProof";
import { useProofUrl } from "@/hooks/useProofUrl";
import { cn } from "@/lib/utils";

const BOX_CLS = "w-16 h-12 rounded-xl border border-border/50 overflow-hidden bg-muted/20";

/**
 * A table's small proof preview, loaded through a 5-minute link. It pulses while the link is
 * made and says so when it cannot be - an empty box would read as "no proof".
 */
export function ProofMiniThumb({ value }: { value: string }) {
  const proof = useProofUrl(value);
  if (isPdfUrl(value)) {
    return (
      <div className={cn(BOX_CLS, "flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-foreground/70")}>
        <FileText className="w-4 h-4 text-accent" aria-hidden="true" />
        PDF
      </div>
    );
  }
  if (proof.status === "error") {
    return (
      <div className={cn(BOX_CLS, "flex items-center justify-center")} title="The proof could not be loaded — open the payment to try again">
        <ImageOff className="w-4 h-4 text-muted-foreground" aria-label="Proof could not be loaded" />
      </div>
    );
  }
  return (
    <div className={cn(BOX_CLS, proof.status !== "ready" && "animate-pulse")}>
      {proof.status === "ready" && (
        <img src={proof.url} alt="Payment proof" className="w-full h-full object-cover" loading="lazy" />
      )}
    </div>
  );
}
