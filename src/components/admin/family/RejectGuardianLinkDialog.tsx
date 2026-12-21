import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { X } from "lucide-react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FORM_LABEL_CLS, FORM_TEXTAREA_CLS } from "@/lib/formStyles";
import {
  GUARDIAN_REJECT_REASON_MAX,
  rejectGuardianLinkSchema,
  rejectImpactLine,
  type RejectGuardianLinkValues,
} from "@/lib/guardianLinkStatus";
import { STATUS_TONE_NOTE_CLASS } from "@/lib/statusTone";
import { cn } from "@/lib/utils";
import { fetchGuardianLinkRejectImpact } from "@/services/members/guardianLinks";

/**
 * Reject a guardian link: the reason is required, 5–300
 * characters, and reaches the parent through the *Guardian not verified* notice. When the
 * child is left without a verified guardian, the dialog says how many upcoming bookings the
 * database will cancel (`guardian_link_reject_impact`).
 */
export function RejectGuardianLinkDialog({
  open,
  onOpenChange,
  relationshipId,
  childName,
  guardianName,
  saving,
  onReject,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  relationshipId: string;
  childName: string;
  guardianName: string;
  saving: boolean;
  onReject: (reason: string) => void;
}) {
  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<RejectGuardianLinkValues>({
    resolver: zodResolver(rejectGuardianLinkSchema),
    defaultValues: { reason: "" },
  });

  useEffect(() => {
    if (open) reset({ reason: "" });
  }, [open, reset]);

  const length = (watch("reason") ?? "").trim().length;

  const { data: cancelCount = 0 } = useQuery({
    // Under "member-detail", so a booking or family write refreshes it.
    queryKey: ["admin", "member-detail", "guardian-reject-impact", relationshipId],
    enabled: open && !!relationshipId,
    staleTime: 0,
    queryFn: () => fetchGuardianLinkRejectImpact(relationshipId),
  });

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="max-w-md w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">REJECT</span>{" "}
            <span className="text-foreground">GUARDIAN</span>
          </DialogTitle>
          <p className="text-xs text-muted-foreground">
            <span data-help-private className="text-foreground">{guardianName}</span> will not be the verified guardian of{" "}
            <span data-help-private className="text-foreground">{childName}</span>. They get your reason in a notice.
          </p>
        </DialogHeader>

        <form
          id="reject-guardian-link"
          onSubmit={handleSubmit((values) => onReject(values.reason))}
          className="flex-1 overflow-y-auto px-6 py-5 space-y-1.5"
        >
          {cancelCount > 0 && (
            <p data-help="guardian-reject-impact" className={cn("mb-3", STATUS_TONE_NOTE_CLASS.error)}>
              {rejectImpactLine(cancelCount, childName)}
            </p>
          )}
          <Label htmlFor="reject-guardian-reason" className={FORM_LABEL_CLS}>
            Reason (shown to the guardian)
          </Label>
          <Textarea
            id="reject-guardian-reason"
            data-help="guardian-reject-reason"
            rows={4}
            maxLength={GUARDIAN_REJECT_REASON_MAX}
            className={FORM_TEXTAREA_CLS}
            placeholder="e.g. We could not confirm you are the child's parent. Please visit the front desk."
            {...register("reason")}
          />
          <div className="flex items-start justify-between gap-3">
            <p className="text-xs text-destructive min-h-4">{errors.reason?.message}</p>
            <p className="text-[11px] text-muted-foreground shrink-0">
              {length}/{GUARDIAN_REJECT_REASON_MAX}
            </p>
          </div>
        </form>

        <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => onOpenChange(false)}
            className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="reject-guardian-link"
            disabled={saving}
            data-help="guardian-reject-confirm"
            className="rounded-xl bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
          >
            <X className="w-4 h-4" />
            {saving ? "Rejecting..." : "Reject"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
