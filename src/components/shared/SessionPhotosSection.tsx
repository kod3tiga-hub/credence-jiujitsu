import { useMemo, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Camera, Check, Download, Images, Plus, Trash2, Upload, X } from "lucide-react";
import { useAuthContext } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";
import { useInvalidateSessionPhotos, useNoPhotoCount, useSessionPhotos, useSessionPhotoUrls } from "@/hooks/useSessionPhotos";
import { todayJakartaYmd } from "@/lib/format";
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from "@/lib/formStyles";
import { nowJakartaMinutes } from "@/lib/portalFormat";
import {
  canRemoveSessionPhoto,
  DEFAULT_GALLERY_CATEGORY,
  defaultGalleryTitle,
  GALLERY_CATEGORIES,
  photosLeft,
  sessionPhotoUploadState,
  sessionPhotoViewerTitle,
  type GalleryCategory,
} from "@/lib/sessionPhotoRules";
import { STATUS_TONE_NOTE_CLASS } from "@/lib/statusTone";
import { cn } from "@/lib/utils";
import {
  publishSessionPhotos,
  removeSessionPhoto,
  uploadSessionPhotos,
  type PhotoToSend,
  type SessionPhoto,
} from "@/services/sessionPhotos/sessionPhotos";
import { PhotoLightbox, type LightboxPhoto } from "@/components/shared/PhotoLightbox";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PButton, PortalDialog, PRIMARY_BTN, SECONDARY_BTN } from "@/components/portal/PortalUI";
import { LOAD_SAFETY, PortalLoadFailed } from "@/components/portal/PortalLoadState";
import { RecoveryBox } from "@/components/shared/RecoveryBox";
import { PhotoUploadFailureBox, type PendingUpload } from "@/components/shared/SessionPhotoRecovery";
import { loadFailed, retryLoad } from "@/lib/recoveryHelp";

/**
 * Session photos, filed by session. Add several at once (camera or files), view them, and copy
 * them into the public Gallery in one step. Used by the coach class page / drawer
 * (`variant="portal"`) and the Bookings session panel (`variant="admin"`).
 */

export interface SessionPhotosTarget {
  /** NULL for a deleted slot - its photos are still shown, nothing can be added. */
  scheduleId: string | null;
  date: string;
  start: string;
  classId?: string | null;
  className: string;
}

type Variant = "portal" | "admin";

const STYLES: Record<Variant, {
  sub: string; title: string; tile: string; empty: string; primary: string; secondary: string; danger: string; field: string; label: string; chip: string; chipOn: string;
}> = {
  portal: {
    sub: "text-[14px] text-portal-sub",
    title: "text-[13px] font-bold uppercase tracking-[.06em] text-portal-sage",
    tile: "border border-portal-edge bg-portal-raised",
    empty: "rounded-xl border border-dashed border-portal-faint bg-portal-raised px-4 py-5 text-center text-[15px] text-portal-sub",
    primary: cn(PRIMARY_BTN, "min-h-11 px-4 text-[15px]"),
    secondary: cn(SECONDARY_BTN, "min-h-11 px-4 text-[15px]"),
    danger: "flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[rgba(248,113,113,.4)] bg-transparent px-4 text-[15px] font-semibold text-portal-red",
    field: "min-h-12 w-full rounded-xl border border-portal-edge bg-portal-bg px-3.5 text-[16px] text-white outline-none [color-scheme:dark] focus:border-portal-sage",
    label: "text-[13px] font-semibold text-portal-sub",
    chip: "min-h-10 rounded-full border border-portal-edge px-3.5 text-[14px] font-semibold capitalize text-portal-soft",
    chipOn: "border-portal-sage bg-[rgba(141,176,151,.12)] text-white",
  },
  admin: {
    sub: "text-xs text-muted-foreground",
    title: "text-xs font-black uppercase tracking-wider text-foreground",
    tile: "border border-border bg-muted/30",
    empty: "rounded-xl border border-dashed border-border px-4 py-5 text-center text-sm text-muted-foreground",
    primary: "flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90 disabled:pointer-events-none disabled:opacity-50",
    secondary: "flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-accent/50 disabled:pointer-events-none disabled:opacity-50",
    danger: "flex items-center gap-2 rounded-xl border border-destructive/50 bg-card px-4 py-2 text-sm font-semibold text-destructive transition-colors hover:border-destructive hover:bg-destructive hover:text-destructive-foreground disabled:pointer-events-none disabled:opacity-50",
    field: FORM_INPUT_CLS + " h-10 w-full px-3 text-sm",
    label: FORM_LABEL_CLS,
    chip: "rounded-full border border-border px-3 py-1.5 text-xs font-semibold capitalize text-muted-foreground transition-colors hover:border-accent/50",
    chipOn: "border-accent/60 bg-accent/10 text-foreground",
  },
};

/** A portal button (press motion) or a plain admin button, styled by the caller. */
function Btn({ variant, tier, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant: Variant; tier: "primary" | "secondary"; "data-help"?: string }) {
  return variant === "portal" ? <PButton tier={tier} {...props} /> : <button {...props} />;
}

function SectionDialog({ variant, open, onOpenChange, title, children, footer, desktop }: {
  variant: Variant; open: boolean; onOpenChange: (o: boolean) => void; title: string; children: ReactNode; footer: ReactNode; desktop?: boolean;
}) {
  if (variant === "portal") {
    return (
      <PortalDialog open={open} onOpenChange={onOpenChange} width={460} label={title} className={cn("gap-4", !desktop && "p-5")}>
        <span className={cn("text-white", desktop ? "text-[26px] font-bold" : "text-[24px] font-semibold leading-[1.2]")}>{title}</span>
        {children}
        <div className="flex justify-end gap-2.5">{footer}</div>
      </PortalDialog>
    );
  }
  const [verb, ...rest] = title.toUpperCase().split(" ");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-w-md flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:rounded-3xl">
        <DialogHeader className="shrink-0 px-6 pb-4 pt-6">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">{verb}</span> <span className="text-foreground">{rest.join(" ")}</span>
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4 px-6 pb-5">{children}</div>
        <DialogFooter className="flex shrink-0 flex-row items-center justify-end gap-2 border-t border-border/60 px-6 py-4">{footer}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SessionPhotosSection({ target, variant, desktop = true, canAdd, noPhotosCount, collapsedTitle }: {
  target: SessionPhotosTarget;
  variant: Variant;
  desktop?: boolean;
  /** The viewer may add photos to this session (coach teaching it, or staff). */
  canAdd: boolean;
  /** Members in this class who asked for no photos; looked up when not given. */
  noPhotosCount?: number;
  /** Hide the section title (the admin panel draws its own header). */
  collapsedTitle?: boolean;
}) {
  const s = STYLES[variant];
  const { user, isAdmin, isCoach } = useAuthContext();
  const invalidate = useInvalidateSessionPhotos();
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);

  const photosQ = useSessionPhotos({ scheduleId: target.scheduleId, date: target.date, classId: target.classId, className: target.className });
  const { data: photos = [], isPending } = photosQ;
  const visible = useMemo(() => photos.filter((p) => !p.storage_removed_at), [photos]);
  const { data: urls = {} } = useSessionPhotoUrls(visible.map((p) => p.storage_path));
  const lookedUp = useNoPhotoCount(target.scheduleId, target.date, noPhotosCount === undefined);
  const noPhotos = noPhotosCount ?? lookedUp.data ?? 0;

  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  // An upload that failed keeps its photos here with Try again - never a fading toast.
  const [pending, setPending] = useState<PendingUpload | null>(null);
  // Picking photos for the Gallery, started by the Add to Gallery button.
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Index into `viewable` (the photos whose link is ready) shown in the viewer.
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<GalleryCategory>(DEFAULT_GALLERY_CATEGORY);
  // The photo whose hover Remove was pressed (asked to confirm).
  const [removing, setRemoving] = useState<SessionPhoto | null>(null);
  const [busy, setBusy] = useState(false);

  // Staff (the Bookings panel) have no day limit; a coach has 7 days after the session.
  const staff = variant === "admin";
  const state = target.scheduleId
    ? sessionPhotoUploadState({ staff, sessionDate: target.date, start: target.start, today: todayJakartaYmd(), nowMin: nowJakartaMinutes(), count: visible.length })
    : { ok: false as const, reason: "This class is no longer on the schedule." };
  const viewer = { userId: user?.id ?? null, isAdmin, isCoach };

  const viewerTitle = sessionPhotoViewerTitle(target.className, target.date, target.start);
  const viewable = useMemo<(LightboxPhoto & { id: string })[]>(
    () => visible
      .filter((p) => urls[p.storage_path])
      .map((p) => ({ id: p.id, key: p.id, src: urls[p.storage_path], alt: `${target.className} session photo`, title: viewerTitle, description: p.caption })),
    [visible, urls, target.className, viewerTitle],
  );
  const openPhoto = (photo: SessionPhoto) => {
    const i = viewable.findIndex((v) => v.id === photo.id);
    if (i >= 0) setLightbox(i);
  };

  const chosen = visible.filter((p) => selected.has(p.id));
  const toPublish = chosen.filter((p) => !p.gallery_id);
  const notInGallery = visible.filter((p) => !p.gallery_id).length;
  const canUpload = canAdd && state.ok;

  /** Sends photos; `added` / `total` carry over from the earlier tries of the same pick. */
  const send = async (photos: PhotoToSend[], added: number, total: number) => {
    if (!user?.id || !target.scheduleId) return;
    setProgress({ done: 0, total: photos.length });
    const result = await uploadSessionPhotos(user.id, { scheduleId: target.scheduleId, date: target.date }, photos, null, (done, all) => setProgress({ done, total: all }));
    setProgress(null);
    invalidate();
    if (result.success === false) {
      if (!result.left.length) {
        setPending(null);
        toast({ title: "Error", description: result.error, variant: "destructive" });
        return;
      }
      setPending({ left: result.left, added: added + result.added, total, error: result.error, unclear: !!result.unclear });
      return;
    }
    setPending(null);
    const count = added + result.added;
    toast({ title: `${count} photo${count === 1 ? "" : "s"} added to the session.` });
  };

  const add = async (list: FileList | null) => {
    if (!list?.length || !user?.id || !target.scheduleId) return;
    const picked = Array.from(list);
    const room = photosLeft(visible.length);
    if (picked.length > room) {
      toast({ title: "Too many photos", description: `This session can take ${room} more photo${room === 1 ? "" : "s"}.`, tone: "info" });
      return;
    }
    // A new pick replaces photos kept from a failed one.
    await send(picked.map((file) => ({ file })), 0, picked.length);
  };

  const retryUpload = () => pending && send(pending.left, pending.added, pending.total);

  const toggle = (id: string) => setSelected((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const stopSelecting = () => { setSelecting(false); setSelected(new Set()); };

  const openPublish = () => {
    setTitle(defaultGalleryTitle(target.className, target.date));
    setCategory(DEFAULT_GALLERY_CATEGORY);
    setPublishOpen(true);
  };

  const publish = async () => {
    setBusy(true);
    const result = await publishSessionPhotos(toPublish, title, category);
    setBusy(false);
    invalidate(true);
    if (result.success === false) {
      toast({ title: "Error", description: result.error, variant: "destructive" });
      return;
    }
    setPublishOpen(false);
    stopSelecting();
    toast({ title: `${result.data} photo${result.data === 1 ? "" : "s"} added to the Gallery.` });
  };

  const downloadPhoto = async (photo: SessionPhoto, url: string) => {
    try {
      const blob = await (await fetch(url)).blob();
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      const ext = photo.storage_path.split(".").pop() || "jpg";
      a.download = `${target.className} ${target.date} ${visible.indexOf(photo) + 1}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(href);
    } catch {
      toast({ title: "Error", description: "The photo could not be downloaded. Try again.", variant: "destructive" });
    }
  };

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    const result = await removeSessionPhoto(removing.id);
    setBusy(false);
    invalidate();
    setRemoving(null);
    if (result.success === false) {
      toast({ title: "Error", description: result.error, variant: "destructive" });
      return;
    }
    toast({ title: "Photo removed from the session." });
  };

  return (
    <div className="flex flex-col gap-3" data-help="session-photos">
      {!collapsedTitle && <span className={s.title}>Session photos · {visible.length}</span>}

      {!selecting && (canUpload || notInGallery > 0) && (
        <div className="flex flex-wrap gap-2">
          {canUpload && (
            <div className={cn("flex flex-wrap gap-2", !desktop && "w-full")} data-help="session-photos-add">
              <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void add(e.target.files); e.target.value = ""; }} />
              <input ref={files} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { void add(e.target.files); e.target.value = ""; }} />
              {!desktop && (
                <Btn variant={variant} tier="primary" type="button" disabled={!!progress} onClick={() => camera.current?.click()} className={cn(s.primary, "flex-1")}>
                  <Camera className="h-4 w-4" /> Take photo
                </Btn>
              )}
              <Btn variant={variant} tier={desktop ? "primary" : "secondary"} type="button" disabled={!!progress} onClick={() => files.current?.click()} className={cn(desktop ? s.primary : s.secondary, !desktop && "flex-1")}>
                <Upload className="h-4 w-4" /> {progress ? `Uploading ${progress.done} of ${progress.total}…` : "Add photos"}
              </Btn>
            </div>
          )}
          {notInGallery > 0 && (
            <Btn variant={variant} tier="secondary" type="button" disabled={!!progress} onClick={() => setSelecting(true)} className={cn(s.secondary, !desktop && "w-full")} data-help="session-photos-to-gallery">
              <span className="flex items-center gap-1">
                <Plus className="h-4 w-4" />
                <Images className="h-4 w-4" />
              </span>
              Add to Gallery
            </Btn>
          )}
        </div>
      )}
      {canAdd && !selecting && !state.ok && <p className={cn(s.sub, "m-0")}>{state.reason}</p>}

      {pending && !progress && (
        <PhotoUploadFailureBox variant={variant} pending={pending} target={target} sub={s.sub} tile={s.tile} onRetry={retryUpload} />
      )}

      {selecting && (
        <p className={cn(s.sub, "m-0")}>Tap the photos you want on the public Gallery, then press Add to Gallery below.</p>
      )}

      {loadFailed(photosQ) ? (
        // Never "No photos yet" when the list did not load.
        variant === "portal" ? (
          <PortalLoadFailed title="Couldn't load the session photos" safety={LOAD_SAFETY.photos} page="Class details" queries={[photosQ]} />
        ) : (
          <RecoveryBox surface="admin" title="Couldn't load the session photos" safety={LOAD_SAFETY.photos} error={photosQ.error} onRetry={() => retryLoad(photosQ)} />
        )
      ) : isPending ? (
        <div className={cn("grid gap-2", desktop ? "grid-cols-4" : "grid-cols-3")}>
          {[0, 1, 2].map((i) => <div key={i} className={cn("aspect-square animate-pulse rounded-xl", s.tile)} />)}
        </div>
      ) : visible.length === 0 ? (
        <p className={cn(s.empty, "m-0")}>
          {canAdd ? "No photos yet. Add the photos you would post to the group." : "No photos for this session."}
        </p>
      ) : (
        <div className={cn("grid gap-2", desktop ? "grid-cols-4 lg:grid-cols-5" : "grid-cols-3")}>
          {visible.map((photo) => {
            const on = selected.has(photo.id);
            const url = urls[photo.storage_path];
            return (
              <div key={photo.id} className="group relative aspect-square">
                <button
                  type="button"
                  onClick={() => (selecting ? toggle(photo.id) : openPhoto(photo))}
                  disabled={selecting && !!photo.gallery_id}
                  aria-pressed={selecting ? on : undefined}
                  aria-label={selecting ? `Select photo` : "Open photo"}
                  className={cn("relative h-full w-full overflow-hidden rounded-xl p-0 disabled:cursor-default", s.tile, on && "ring-2 ring-[#8db097]")}
                >
                  {url && <img src={url} alt="" loading="lazy" className={cn("h-full w-full object-cover", selecting && !on && "opacity-70")} />}
                  {photo.gallery_id && (
                    <span className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded-full bg-black/70 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                      <Images className="h-3 w-3" /> In Gallery
                    </span>
                  )}
                  {selecting && !photo.gallery_id && (
                    <span className={cn("absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white", on ? "bg-[#8db097]" : "bg-black/40")}>
                      {on && <Check className="h-3.5 w-3.5 text-black" strokeWidth={3} />}
                    </span>
                  )}
                </button>
                {/* Hover actions, the same layer and buttons as Admin -> Gallery. A phone has no
                    hover, so there the buttons stay in the corner. The layer lets clicks through
                    to the photo (it still opens large). */}
                {!selecting && url && (
                  <div className={cn(
                    "pointer-events-none absolute inset-0 flex gap-1 rounded-xl",
                    desktop
                      ? "items-center justify-center bg-black/60 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
                      : "items-start justify-end p-1.5",
                  )}>
                    {[
                      { icon: Download, label: "Download", help: "session-photos-download", action: () => void downloadPhoto(photo, url), show: true },
                      { icon: Trash2, label: "Remove", help: "session-photos-remove", action: () => setRemoving(photo), danger: true, show: canRemoveSessionPhoto(photo, viewer) },
                    ].filter((a) => a.show).map(({ icon: Icon, label, help, action, danger }) => (
                      <Tooltip key={label} delayDuration={0}>
                        <TooltipTrigger asChild>
                          <Button type="button" variant="ghost" size="icon" data-help={help} aria-label={`${label} photo`}
                            className={cn("pointer-events-auto h-7 w-7 bg-white/10 text-white hover:text-white", !desktop && "bg-black/60", danger ? "hover:bg-destructive/80" : "hover:bg-white/20")}
                            onClick={action}>
                            <Icon className="h-3.5 w-3.5" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="top">{label}</TooltipContent>
                      </Tooltip>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {selecting && (
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn(s.sub, "mr-auto")}>{chosen.length} selected</span>
          <Btn variant={variant} tier="secondary" type="button" onClick={stopSelecting} className={s.secondary}>Cancel</Btn>
          <Btn variant={variant} tier="primary" type="button" disabled={toPublish.length === 0} onClick={openPublish} className={s.primary} data-help="session-photos-gallery">
            <Images className="h-4 w-4" /> Add to Gallery{toPublish.length ? ` (${toPublish.length})` : ""}
          </Btn>
        </div>
      )}

      <p className={cn(s.sub, "m-0")}>Photos in the Gallery are shown on the public website. Other photos are only seen by the coaches and staff.</p>

      <SectionDialog
        variant={variant}
        desktop={desktop}
        open={publishOpen}
        onOpenChange={(o) => !busy && setPublishOpen(o)}
        title="Add to Gallery"
        footer={
          <>
            <Btn variant={variant} tier="secondary" type="button" disabled={busy} onClick={() => setPublishOpen(false)} className={s.secondary}>Cancel</Btn>
            <Btn variant={variant} tier="primary" type="button" disabled={busy || !title.trim()} onClick={publish} className={s.primary}>
              <Images className="h-4 w-4" /> {busy ? "Adding…" : `Add ${toPublish.length} photo${toPublish.length === 1 ? "" : "s"}`}
            </Btn>
          </>
        }
      >
        <p className={cn(s.sub, "m-0")}>The photos go straight to the public Gallery. You can edit or hide them later in Admin → Gallery.</p>
        {noPhotos > 0 && (
          <p className={cn(STATUS_TONE_NOTE_CLASS.warning, "m-0 py-2.5 text-sm")}>
            {noPhotos} member{noPhotos === 1 ? "" : "s"} in this class asked for no photos. Make sure they are not in these photos.
          </p>
        )}
        <label className="flex flex-col gap-1.5">
          <span className={s.label}>Title</span>
          <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} className={s.field} />
        </label>
        <div className="flex flex-col gap-1.5">
          <span className={s.label}>Category</span>
          <div className="flex flex-wrap gap-2">
            {GALLERY_CATEGORIES.map((c) => (
              <button key={c} type="button" onClick={() => setCategory(c)} aria-pressed={category === c} className={cn(s.chip, category === c && s.chipOn)}>{c}</button>
            ))}
          </div>
        </div>
      </SectionDialog>

      <SectionDialog
        variant={variant}
        desktop={desktop}
        open={!!removing}
        onOpenChange={(o) => !busy && !o && setRemoving(null)}
        title="Remove photo"
        footer={
          <>
            <Btn variant={variant} tier="secondary" type="button" disabled={busy} onClick={() => setRemoving(null)} className={s.secondary}>Cancel</Btn>
            <button type="button" disabled={busy} onClick={remove} className={s.danger}>
              <X className="h-4 w-4" /> {busy ? "Removing…" : "Remove"}
            </button>
          </>
        }
      >
        <p className={cn(s.sub, "m-0")}>
          Remove this photo from the session?{removing?.gallery_id ? " It stays in the Gallery." : ""}
        </p>
      </SectionDialog>

      <PhotoLightbox photos={viewable} index={lightbox} onChange={setLightbox} />
    </div>
  );
}
