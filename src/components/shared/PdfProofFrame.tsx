import { useEffect, useState } from "react";
import { Download, ExternalLink, FileText, FileWarning, Loader2, RotateCcw } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { pdfViewerUrl, proofFileName } from "@/lib/paymentProof";
import { useProofUrl } from "@/hooks/useProofUrl";
import { cn } from "@/lib/utils";

type PdfState = { status: "loading" } | { status: "error" } | { status: "ready"; objectUrl: string };

/**
 * Downloads the PDF and hands back a `blob:` address for it, revoked on unmount. The frame then
 * never shows the storage URL. Needs `blob:` in the CSP's `frame-src` (vercel.json).
 */
function usePdfObjectUrl(url: string | null, attempt: number): PdfState {
  const [state, setState] = useState<PdfState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | null = null;
    setState({ status: "loading" });
    if (!url) return () => controller.abort();

    fetch(url, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.blob();
      })
      .then((blob) => {
        // Storage may answer application/octet-stream; typed as a PDF, the browser shows it instead of downloading it.
        objectUrl = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
        setState({ status: "ready", objectUrl });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setState({ status: "error" });
        toast({
          title: "Error",
          description: "The PDF proof could not be loaded. Check your connection and try again.",
          variant: "destructive",
        });
      });

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url, attempt]);

  return state;
}

const ACTION_CLS =
  "flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-white hover:bg-white hover:text-black";
const ACTION_DISABLED_CLS = "pointer-events-none opacity-50";

interface PdfProofFrameProps {
  url: string;
  title: string;
  className?: string;
  /** The viewer's height, e.g. `h-[420px]` (`h-full` inside a full-screen box). */
  frameClassName?: string;
}

/**
 * A PDF payment proof shown inside the page, with **Open in new tab** and **Download** as a
 * fallback (iPhone shows only the first page of a PDF inside a page).
 */
export function PdfProofFrame({ url, title, className, frameClassName = "h-[420px]" }: PdfProofFrameProps) {
  const [attempt, setAttempt] = useState(0);
  // `url` is the stored value; the file is fetched through a 5-minute link.
  const link = useProofUrl(url);
  const fetched = usePdfObjectUrl(link.status === "ready" ? link.url : null, attempt);
  const state: PdfState = link.status === "error" ? { status: "error" } : fetched;
  const objectUrl = state.status === "ready" ? state.objectUrl : undefined;

  return (
    <div
      className={cn("flex flex-col overflow-hidden rounded-xl border border-border bg-card", className)}
      onClick={(e) => e.stopPropagation()}
    >
      <div className={cn("relative min-h-0 bg-black/40", frameClassName)}>
        {state.status === "loading" && (
          <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin text-accent" />
            Loading PDF…
          </div>
        )}
        {state.status === "error" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center">
            <FileWarning className="h-6 w-6 text-destructive" />
            <p className="text-sm text-foreground/80">The PDF could not be loaded.</p>
            <button type="button" onClick={() => { link.retry(); setAttempt((n) => n + 1); }} className={ACTION_CLS}>
              <RotateCcw className="h-3.5 w-3.5" /> Try Again
            </button>
          </div>
        )}
        {objectUrl && <iframe src={pdfViewerUrl(objectUrl)} title={title} className="h-full w-full border-0" />}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
          <FileText className="h-3.5 w-3.5 text-accent" /> PDF
        </span>
        <div className="flex items-center gap-2 whitespace-nowrap">
          <a
            href={objectUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-disabled={!objectUrl}
            className={cn(ACTION_CLS, !objectUrl && ACTION_DISABLED_CLS)}
          >
            <ExternalLink className="h-3.5 w-3.5" /> Open in new tab
          </a>
          <a
            href={objectUrl}
            download={proofFileName(url)}
            aria-disabled={!objectUrl}
            className={cn(ACTION_CLS, !objectUrl && ACTION_DISABLED_CLS)}
          >
            <Download className="h-3.5 w-3.5" /> Download
          </a>
        </div>
      </div>
    </div>
  );
}
