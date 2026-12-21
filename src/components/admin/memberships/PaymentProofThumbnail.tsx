import { ImageOff, Loader2, Maximize2 } from "lucide-react";
import { useProofUrl } from "@/hooks/useProofUrl";
import { PdfProofFrame } from "@/components/shared/PdfProofFrame";
import { proofPreviewKind } from "@/lib/paymentProof";
import { cn } from "@/lib/utils";

interface PaymentProofThumbnailProps {
  url: string | null;
  alt: string;
  /** Opens the full-screen viewer for an image proof. Omitted = the image is shown, not clickable. */
  onOpenImage?: (url: string) => void;
  className?: string;
  imageClassName?: string;
  /** Height of the in-page PDF viewer. */
  pdfFrameClassName?: string;
}

/**
 * A payment proof - membership payment or merch order. An image opens full screen on click; a
 * PDF is shown right here (`PdfProofFrame`), never by sending the admin to the storage URL.
 * `url` is the stored value (`<bucket>/<path>`, or an older signed URL): the picture is loaded
 * through a 5-minute link made for the viewer (`useProofUrl`), and `onOpenImage` hands back the
 * stored value, which the lightbox resolves the same way.
 */
export function PaymentProofThumbnail({
  url,
  alt,
  onOpenImage,
  className,
  imageClassName = "max-h-[420px]",
  pdfFrameClassName,
}: PaymentProofThumbnailProps) {
  const kind = proofPreviewKind(url);
  const proof = useProofUrl(kind === "image" ? url : null);

  if (kind === "none") {
    return (
      <div className={cn("rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground", className)}>
        No payment proof uploaded.
      </div>
    );
  }

  if (kind === "pdf") {
    return <PdfProofFrame url={url} title={alt} className={className} frameClassName={pdfFrameClassName} />;
  }

  if (proof.status !== "ready") {
    return (
      <div
        role={proof.status === "loading" ? "status" : undefined}
        className={cn("flex flex-col items-center justify-center gap-2 rounded-xl border border-border bg-black/40 p-8 text-center text-sm text-muted-foreground", className)}
      >
        {proof.status === "loading" ? (
          <>
            <Loader2 className="h-5 w-5 animate-spin text-accent" /> Loading proof…
          </>
        ) : (
          <>
            <ImageOff className="h-5 w-5 text-destructive" />
            The proof could not be shown. You may not have access to payments.
            <button type="button" onClick={proof.retry} className="text-xs font-semibold text-accent hover:underline">
              Try Again
            </button>
          </>
        )}
      </div>
    );
  }

  if (!onOpenImage) {
    return (
      <div className={cn("overflow-hidden rounded-xl border border-border bg-black/40", className)}>
        <img src={proof.url} alt={alt} className={cn("w-full object-contain", imageClassName)} />
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onOpenImage(url)}
      className={cn(
        "group relative block w-full cursor-zoom-in overflow-hidden rounded-xl border border-border bg-black/40 transition-colors hover:border-accent/50",
        className,
      )}
      aria-label={`${alt} — view full screen`}
    >
      <img src={proof.url} alt={alt} className={cn("w-full object-contain", imageClassName)} />
      <span className="absolute right-3 top-3 flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1 text-xs font-semibold text-white transition-colors group-hover:bg-accent group-hover:text-background">
        <Maximize2 className="h-3.5 w-3.5" /> Full screen
      </span>
    </button>
  );
}
