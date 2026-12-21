/**
 * The compact single-row image control used by the content editors, the Special Class
 * form, the sign-up welcome photo and testimonials: an 80px thumbnail, a slim upload bar
 * (drag-drop or click) and an icon-only remove button. Every photo is cropped to its
 * kind in the shared cropper (`ImageUploadField`); uploads land in the `page-images` bucket.
 */

import { useState } from "react";
import { Loader2, Upload, X } from "lucide-react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { FORM_LABEL_CLS } from "@/lib/formStyles";
import { supabase } from "@/integrations/supabase/client";
import { ImageUploadField } from "@/components/shared/ImageUploadField";
import { FAILURE_NEXT_SAME_FILE, showFailureToast } from "@/components/shared/failureToast";
import { refuseWhileOffline } from "@/lib/offline";
import type { PhotoKind } from "@/lib/imageSpecs";
import { NEW_PATH_UPLOAD } from "@/lib/storageUpload";

const BUCKET = "page-images";

/**
 * The name carries a timestamp, so nothing is ever overwritten: never upsert (a sub-admin's
 * storage policy grants INSERT only, and an upsert would also need UPDATE), and the file can
 * be cached for a year (`NEW_PATH_UPLOAD`).
 */
export async function uploadPageImage(file: File, folder: string): Promise<string> {
  const ext = file.name.split(".").pop();
  const path = `${folder}/${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, NEW_PATH_UPLOAD);
  if (error) throw error;
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

export async function deletePageImageByPublicUrl(url: string) {
  if (!url) return;
  const marker = `/${BUCKET}/`;
  const idx = url.indexOf(marker);
  if (idx < 0) return;
  const path = url.slice(idx + marker.length);
  if (!path) return;
  await supabase.storage.from(BUCKET).remove([path]);
}

interface Props {
  value: string;
  onChange: (url: string) => void;
  label: string;
  /** The photo kind (`IMAGE_SPECS`): the cropper's locked frame, or the ratio picker for a kind with none. */
  spec: PhotoKind;
  /** Storage folder inside the bucket, e.g. "homepage" or "special-classes". */
  folder?: string;
  /**
   * Remove only clears the value. For editors whose change is saved later: deleting the file
   * at once would break the published page if the change is never saved.
   */
  keepFileOnRemove?: boolean;
}

export default function PageImageUpload({
  value,
  onChange,
  label,
  spec,
  folder = "homepage",
  keepFileOnRemove = false,
}: Props) {
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);

  /** Throws after its toast, so the cropper stays open on the photo (ImageUploadField's contract). */
  const upload = async (file: File) => {
    setUploading(true);
    try {
      refuseWhileOffline("photo");
      onChange(await uploadPageImage(file, folder));
    } catch (error) {
      showFailureToast({ title: "Couldn't upload the photo", error, next: FAILURE_NEXT_SAME_FILE });
      throw error;
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async () => {
    if (!value) return;
    setDeleting(true);
    if (!keepFileOnRemove) {
      try {
        await deletePageImageByPublicUrl(value);
      } catch {
        // no-op: clear the editor value even if the storage delete fails
      }
    }
    onChange("");
    setDeleting(false);
  };

  return (
    <div className="space-y-2">
      <Label className={FORM_LABEL_CLS}>{label}</Label>
      <ImageUploadField spec={spec} value={value} onChange={upload} disabled={deleting}>
        {({ open, dragProps, dragging, busy }) => (
          <div className="flex items-center gap-2">
            {value && (
              <div className="w-20 shrink-0 overflow-hidden rounded-lg border border-border bg-muted/30 aspect-video">
                <img src={value} alt="" className="w-full h-full object-cover" />
              </div>
            )}
            <button
              type="button"
              onClick={open}
              disabled={busy || deleting}
              {...dragProps}
              className={cn(
                "flex-1 flex items-center justify-center gap-2 h-9 px-3 rounded-lg border border-dashed border-border bg-card hover:border-accent/50 hover:bg-accent/5 transition-colors cursor-pointer disabled:cursor-default",
                dragging && "border-accent bg-accent/5"
              )}
            >
              {uploading ? (
                <Loader2 className="w-4 h-4 text-accent animate-spin shrink-0" />
              ) : (
                <Upload className="w-4 h-4 text-muted-foreground shrink-0" />
              )}
              <span className="font-mono text-xs uppercase tracking-wide text-muted-foreground truncate">
                {uploading ? "Uploading…" : value ? "Replace" : "Upload image"}
              </span>
            </button>
            {value && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={busy || deleting}
                className="shrink-0 rounded-lg p-2 text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-50 disabled:pointer-events-none"
                aria-label="Remove image"
              >
                {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <X className="w-4 h-4" />}
              </button>
            )}
          </div>
        )}
      </ImageUploadField>
    </div>
  );
}
