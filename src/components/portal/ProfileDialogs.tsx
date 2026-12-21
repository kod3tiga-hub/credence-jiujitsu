import { useEffect, useState } from "react";
import { failureText } from "@/lib/offline";
import { useAuthContext } from "@/contexts/AuthContext";
import { PASSWORD_RULES, isStrongPassword } from "@/lib/passwordPolicy";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { ImageUploadField, type ImageUploadFieldRenderProps } from "@/components/shared/ImageUploadField";
import { PButton, PortalDialog, PortalSheetDialog, PRIMARY_BTN, SECONDARY_BTN, PHONE_FIELD, DESKTOP_FIELD } from "@/components/portal/PortalUI";

/**
 * The Profile's dialogs in the portal design: Change Password (current password
 * checked by `changePassword`, the new one against the shared password rules), Change photo
 * (the shared cropper, round overlay), and Remove friend.
 */

// Change Password

export function PasswordDialog({ open, onOpenChange, desktop }: { open: boolean; onOpenChange: (o: boolean) => void; desktop: boolean }) {
  const { changePassword } = useAuthContext();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) { setCurrent(""); setNext(""); setConfirm(""); setError(""); }
  }, [open]);

  const submit = async () => {
    if (!current) return setError("Enter your current password.");
    if (!isStrongPassword(next)) return setError("The new password does not meet every rule above.");
    if (next !== confirm) return setError("Passwords do not match.");
    setBusy(true);
    const result = await changePassword(current, next);
    setBusy(false);
    if (!result.success) {
      setError(result.code === "wrong_password" ? "Current password is incorrect." : "Failed to change password. Please try again.");
      return;
    }
    toast({ title: "Password changed." });
    onOpenChange(false);
  };

  const field = desktop ? DESKTOP_FIELD : PHONE_FIELD;
  const body = (
    <div className="flex flex-col gap-3.5">
      <div className={cn("font-semibold leading-[1.2] text-white", desktop ? "text-[24px] font-bold" : "text-[24px]")}>Change Password</div>
      <div className="flex flex-col gap-1.5">
        <label className="text-[14px] font-bold text-white" htmlFor="pw-current">Current Password</label>
        <input id="pw-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={field} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label className="text-[14px] font-bold text-white" htmlFor="pw-new">New Password</label>
        <input id="pw-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className={field} />
      </div>
      <div className="-mt-1.5 flex flex-col gap-1">
        {PASSWORD_RULES.map((r) => {
          const ok = r.test(next);
          const c = ok ? "#4ade80" : "#a6a6a6";
          return (
            <span key={r.id} className="flex items-center gap-2 text-[13px]" style={{ color: c }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d={ok ? "M20 6 9 17l-5-5" : "M12 12h.01"} />
              </svg>
              {r.label}
            </span>
          );
        })}
      </div>
      <div className="flex flex-col gap-1.5">
        <label className="text-[14px] font-bold text-white" htmlFor="pw-confirm">Confirm New Password</label>
        <input id="pw-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={field} />
      </div>
      {error && <p role="alert" className="m-0 text-[14px] text-portal-danger">{error}</p>}
    </div>
  );

  if (desktop)
    return (
      <PortalDialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)} width={460} label="Change Password">
        {body}
        <div className="mt-1 flex justify-end gap-2.5">
          <PButton tier="secondary" disabled={busy} onClick={() => onOpenChange(false)} className={cn(SECONDARY_BTN, "min-h-12 px-5 text-[15px]")}>Cancel</PButton>
          <PButton tier="primary" disabled={busy} onClick={submit} className={cn(PRIMARY_BTN, "min-h-12 px-6 text-[15px]")}>{busy ? "Updating…" : "Update Password"}</PButton>
        </div>
      </PortalDialog>
    );
  return (
    <PortalSheetDialog
      open={open}
      onOpenChange={(o) => !busy && onOpenChange(o)}
      label="Change Password"
      actions={
        <>
          <PButton tier="secondary" disabled={busy} onClick={() => onOpenChange(false)} className="min-h-[52px] whitespace-nowrap rounded-xl border border-portal-edge bg-portal-card text-[16px] font-bold text-white">Cancel</PButton>
          <PButton tier="primary" disabled={busy} onClick={submit} className={cn(PRIMARY_BTN, "min-h-[52px] text-[16px]")}>{busy ? "Updating…" : "Update Password"}</PButton>
        </>
      }
    >
      {body}
    </PortalSheetDialog>
  );
}

// Change photo

/** The portal avatar's output size and quality (smaller than `IMAGE_SPECS.avatar`'s 800, so storage stays small). */
const AVATAR_OUTPUT = 512;
const AVATAR_QUALITY = 0.9;

export function PhotoDialog({ open, onOpenChange, hasPhoto, onUpload, onRemove, desktop }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  hasPhoto: boolean;
  onUpload: (b: Blob) => Promise<void>;
  onRemove: () => Promise<void>;
  desktop: boolean;
}) {
  /** Rethrows after its toast so the cropper stays open to try again (ImageUploadField's contract). */
  const save = async (file: File) => {
    try {
      await onUpload(file);
      toast({ title: "Profile photo updated." });
    } catch (e) {
      toast({ title: "Error", description: failureText(e, "Failed to upload the photo. Please try again."), variant: "destructive" });
      throw e;
    }
  };
  const remove = async () => {
    try {
      await onRemove();
      toast({ title: "Profile photo removed." });
      onOpenChange(false);
    } catch (e) {
      toast({ title: "Error", description: failureText(e, "Failed to remove the photo."), variant: "destructive" });
    }
  };

  return (
    <ImageUploadField spec="avatar" camera surface="portal" maxOutputWidth={AVATAR_OUTPUT} quality={AVATAR_QUALITY} onChange={save}>
      {(field) => <PhotoMenu field={field} open={open} onOpenChange={onOpenChange} hasPhoto={hasPhoto} onRemove={remove} desktop={desktop} />}
    </ImageUploadField>
  );
}

/** Take a photo, choose one, or remove it. Closes as the cropper opens. */
function PhotoMenu({ field, open, onOpenChange, hasPhoto, onRemove, desktop }: {
  field: ImageUploadFieldRenderProps;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  hasPhoto: boolean;
  onRemove: () => void;
  desktop: boolean;
}) {
  useEffect(() => {
    if (field.busy) onOpenChange(false);
  }, [field.busy, onOpenChange]);

  const btn = "min-h-12 w-full whitespace-nowrap rounded-xl border border-portal-edge bg-portal-card text-[16px] font-bold text-white";
  return (
    <PortalDialog open={open} onOpenChange={onOpenChange} width={desktop ? 420 : 400} label="Change photo" className="gap-0 overflow-hidden p-0">
      <div className="px-5 pb-3 pt-[22px]">
        <div className="mb-1.5 text-[24px] font-semibold leading-[1.2] text-white">Change photo</div>
        <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">Your photo is shown to coaches and to your friends.</p>
      </div>
      <div className="flex flex-col gap-2.5 px-5 pb-5 pt-2">
        {!desktop && <PButton tier="secondary" onClick={field.openCamera} className={btn}>Take a photo</PButton>}
        <PButton tier="secondary" onClick={field.open} className={btn}>{desktop ? "Choose a photo" : "Choose from library"}</PButton>
        {hasPhoto && <PButton tier="ghost" onClick={onRemove} className="min-h-12 w-full whitespace-nowrap rounded-xl border-0 bg-transparent text-[16px] font-bold text-portal-danger">Remove photo</PButton>}
        <PButton tier="secondary" onClick={() => onOpenChange(false)} className={btn}>Cancel</PButton>
      </div>
    </PortalDialog>
  );
}

// Remove friend

export function RemoveFriendDialog({ name, open, onOpenChange, onConfirm }: { name: string; open: boolean; onOpenChange: (o: boolean) => void; onConfirm: () => void }) {
  const first = name.split(/\s+/)[0] || name;
  return (
    <PortalDialog open={open} onOpenChange={onOpenChange} label="Remove friend" className="gap-3 p-5">
      <span className="text-[24px] font-semibold leading-[1.2] text-white">Remove {name}?</span>
      <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">You’ll stop seeing each other’s training. {first} isn’t notified.</p>
      <div className="mt-1 grid grid-cols-2 gap-2">
        <PButton tier="secondary" onClick={() => onOpenChange(false)} className="min-h-[52px] rounded-xl border border-portal-edge bg-portal-card text-[16px] font-bold text-white">Keep</PButton>
        <PButton tier="primary" onClick={onConfirm} className="min-h-[52px] rounded-xl border-0 bg-portal-danger text-[16px] font-bold text-portal-bg">Remove</PButton>
      </div>
    </PortalDialog>
  );
}
