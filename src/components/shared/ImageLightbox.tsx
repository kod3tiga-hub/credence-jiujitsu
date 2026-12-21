import { ExternalLink } from "lucide-react";
import { PdfProofFrame } from "@/components/shared/PdfProofFrame";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { isPdfUrl } from "@/lib/paymentProof";
import { useProofUrl } from "@/hooks/useProofUrl";

interface ImageLightboxProps {
  src: string | null;
  alt: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Full-screen image viewer. A PDF payment proof is shown in the in-page PDF viewer instead,
 * which carries its own Open in new tab / Download. Render it inside the dialog that opens it,
 * so Radix stacks it on top and Escape / outside-click close only the lightbox.
 */
export function ImageLightbox({ src, alt, open, onOpenChange }: ImageLightboxProps) {
  const pdf = isPdfUrl(src);
  // A stored payment proof (`<bucket>/<path>` or an older signed URL) gets a 5-minute link;
  // any other image address is used as it is. PdfProofFrame resolves its own.
  const image = useProofUrl(open && src && !pdf ? src : null);
  const imageUrl = image.status === "ready" ? image.url : null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[94vh] w-[96vw] max-w-[96vw] flex-col gap-0 overflow-hidden rounded-2xl border-border bg-black/95 p-0 sm:rounded-2xl">
        <DialogTitle className="sr-only">{alt}</DialogTitle>
        <div
          className="flex min-h-0 flex-1 items-center justify-center p-4"
          onClick={() => onOpenChange(false)}
        >
          {src && pdf && (
            <PdfProofFrame url={src} title={alt} className="h-full w-full max-w-5xl" frameClassName="flex-1" />
          )}
          {src && !pdf && image.status === "loading" && (
            <p role="status" className="text-sm text-white/70">Loading…</p>
          )}
          {src && !pdf && image.status === "error" && (
            <p className="text-sm text-white/70">The image could not be shown. You may not have access to it.</p>
          )}
          {imageUrl && !pdf && (
            <img
              src={imageUrl}
              alt={alt}
              className="max-h-full max-w-full object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          )}
        </div>
        {imageUrl && !pdf && (
          <div className="flex shrink-0 justify-end border-t border-white/10 px-4 py-3">
            <a
              href={imageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-white hover:bg-white hover:text-black"
            >
              <ExternalLink className="h-4 w-4" /> Open original
            </a>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
