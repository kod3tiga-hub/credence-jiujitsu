/**
 * The document twin of `PageImageUpload`: one row with the current
 * file's name (opens it), a slim upload bar and an icon-only remove button. Used for the
 * Work With Us media kit. PDFs only, up to 20 MB, in the public `page-files` bucket - the
 * `page-images` bucket takes images only.
 *
 * Remove only clears the value: Admin → Pages saves the change later, and the published page
 * still links the file until then.
 */

import { useRef, useState } from "react";
import { FileText, Loader2, Upload, X } from "lucide-react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { FORM_LABEL_CLS } from "@/lib/formStyles";
import { supabase } from "@/integrations/supabase/client";
import { NEW_PATH_UPLOAD } from "@/lib/storageUpload";
import { FAILURE_NEXT_SAME_FILE, showFailureToast } from "@/components/shared/failureToast";
import { FailureWithCause } from "@/lib/failureMessage";
import { refuseWhileOffline } from "@/lib/offline";

const BUCKET = "page-files";
/** The bucket's own limit (migration 20261028180000); checked here first so the message is ours. */
export const PAGE_FILE_MAX_BYTES = 20 * 1024 * 1024;

/** Why a file cannot be uploaded, or null when it can. */
export function pageFileRefusal(file: Pick<File, "name" | "type" | "size">): string | null {
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  if (!isPdf) return "Only a PDF can be uploaded here.";
  if (file.size > PAGE_FILE_MAX_BYTES) return "The PDF is larger than 20 MB. Make it smaller and upload it again.";
  return null;
}

/** A storage path that keeps the file's readable name, after a timestamp so nothing is overwritten. */
export function pageFilePath(folder: string, fileName: string, now = Date.now()): string {
  const base = fileName.replace(/\.pdf$/i, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "file";
  return `${folder}/${now}-${base}.pdf`;
}

/** The name shown for a stored file: its path's last part without the timestamp. */
export function pageFileName(url: string): string {
  const last = decodeURIComponent(url.split("?")[0].split("/").pop() || "");
  return last.replace(/^\d+-/, "") || "file.pdf";
}

export async function uploadPageFile(file: File, folder: string): Promise<string> {
  const path = pageFilePath(folder, file.name);
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { ...NEW_PATH_UPLOAD, contentType: "application/pdf" });
  if (error) throw error;
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

export default function PageFileUpload({
  value,
  onChange,
  label,
  folder,
}: {
  value: string;
  onChange: (url: string) => void;
  label: string;
  /** Storage folder inside the bucket, e.g. "work-with-us". */
  folder: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    const refusal = pageFileRefusal(file);
    if (refusal) {
      showFailureToast({ title: "Couldn't upload the file", error: new FailureWithCause(refusal, null), next: "Pick a PDF of 20 MB or less." });
      return;
    }
    setUploading(true);
    try {
      refuseWhileOffline("file");
      onChange(await uploadPageFile(file, folder));
    } catch (error) {
      showFailureToast({ title: "Couldn't upload the file", error, next: FAILURE_NEXT_SAME_FILE });
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-2">
      <Label className={FORM_LABEL_CLS}>{label}</Label>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => upload(e.target.files?.[0])}
      />
      <div className="flex items-center gap-2">
        {value && (
          <a
            href={value}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-w-0 max-w-[45%] shrink items-center gap-1.5 rounded-lg border border-border bg-muted/30 px-2.5 h-9 text-xs text-foreground hover:border-accent/50"
          >
            <FileText className="h-4 w-4 shrink-0 text-accent" />
            <span className="truncate">{pageFileName(value)}</span>
          </a>
        )}
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            upload(e.dataTransfer.files?.[0]);
          }}
          className={cn(
            "flex-1 flex items-center justify-center gap-2 h-9 px-3 rounded-lg border border-dashed border-border bg-card hover:border-accent/50 hover:bg-accent/5 transition-colors cursor-pointer disabled:cursor-default",
            dragging && "border-accent bg-accent/5",
          )}
        >
          {uploading ? (
            <Loader2 className="w-4 h-4 text-accent animate-spin shrink-0" />
          ) : (
            <Upload className="w-4 h-4 text-muted-foreground shrink-0" />
          )}
          <span className="font-mono text-xs uppercase tracking-wide text-muted-foreground truncate">
            {uploading ? "Uploading…" : value ? "Replace PDF" : "Upload PDF"}
          </span>
        </button>
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            disabled={uploading}
            className="shrink-0 rounded-lg p-2 text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-50 disabled:pointer-events-none"
            aria-label="Remove file"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}
