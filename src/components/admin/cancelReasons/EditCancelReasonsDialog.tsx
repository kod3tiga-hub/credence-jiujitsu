import { useEffect, useState } from "react";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Eye, EyeOff, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "@/hooks/use-toast";
import { FAILURE_NEXT_FORM_KEPT, refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import { failureOf } from "@/lib/failureMessage";
import { cn } from "@/lib/utils";
import { FORM_INPUT_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import {
  CANCEL_KINDS,
  CANCEL_KIND_LABEL,
  CANCEL_REASON_MAX,
  cancelReasonsFormSchemaFor,
  type CancelReason,
  type CancelReasonContext,
  type CancelReasonsForm,
} from "@/lib/cancelReasons";
import { cancelReasonsQueryKey, saveCancelReasons, type CancelReasonDraft } from "@/services/bookings/cancelReasonsService";

const ICON_BTN = "h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-lg text-muted-foreground hover:bg-accent/10 hover:text-foreground transition-colors disabled:opacity-30 disabled:pointer-events-none";

/**
 * Edit reasons - admins only: add, rename, reorder and
 * hide the reasons of one list - the booking list with each reason's kind, the session and slot lists
 * without. A reason is never deleted, only hidden; a cancelled record keeps its own copy of the
 * text, so nothing here changes history. One save = one Activity Log entry under Staff.
 */
export default function EditCancelReasonsDialog({
  open,
  onClose,
  reasons,
  context = "booking",
}: {
  open: boolean;
  onClose: () => void;
  reasons: readonly CancelReason[];
  context?: CancelReasonContext;
}) {
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const withKind = context === "booking";
  const { control, register, handleSubmit, reset, formState: { errors } } = useForm<CancelReasonsForm>({
    resolver: zodResolver(cancelReasonsFormSchemaFor(context)),
    defaultValues: { reasons: [] },
  });
  const { fields, append, move } = useFieldArray({ control, name: "reasons", keyName: "key" });

  useEffect(() => {
    if (!open) return;
    reset({
      reasons: [...reasons]
        .sort((a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label))
        .map((r) => ({ id: r.id, label: r.label, kind: r.kind, is_hidden: r.is_hidden })),
    });
  }, [open, reasons, reset]);

  const save = handleSubmit(async (values) => {
    if (refusedOffline("Couldn't save the reasons")) return;
    setSaving(true);
    const result = await saveCancelReasons(values.reasons as CancelReasonDraft[], context);
    setSaving(false);
    if ("error" in result) {
      showFailureToast({ title: "Couldn't save the reasons", error: failureOf(result), unchanged: "Nothing was saved.", next: FAILURE_NEXT_FORM_KEPT });
      return;
    }
    await queryClient.invalidateQueries({ queryKey: cancelReasonsQueryKey(context) });
    toast({ title: "Reasons saved" });
    onClose();
  });

  const listError = (errors.reasons as { message?: string } | undefined)?.message;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !saving) onClose(); }}>
      <DialogContent className="sm:max-w-xl w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0 text-left">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">EDIT</span>{" "}<span className="text-foreground">REASONS</span>
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            Members read these reasons. Hide one you no longer use — bookings cancelled with it keep their reason.
          </DialogDescription>
        </DialogHeader>

        <form id="edit-cancel-reasons" onSubmit={save} className="flex-1 overflow-y-auto px-6 pb-5 space-y-2">
          {fields.map((field, i) => (
            <Controller
              key={field.key}
              control={control}
              name={`reasons.${i}.is_hidden`}
              render={({ field: hidden }) => (
                <div className={cn("rounded-xl border border-border/60 p-2 space-y-1", hidden.value && "opacity-60")}>
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <Input
                      aria-label={`Reason ${i + 1}`}
                      maxLength={CANCEL_REASON_MAX}
                      {...register(`reasons.${i}.label`)}
                      className={cn(FORM_INPUT_CLS, "h-9 sm:flex-1")}
                    />
                    <div className="flex items-center gap-1">
                      {withKind && <Controller
                        control={control}
                        name={`reasons.${i}.kind`}
                        render={({ field: kind }) => (
                          <Select value={kind.value} onValueChange={kind.onChange}>
                            <SelectTrigger aria-label={`Kind of reason ${i + 1}`} className={cn(FORM_SELECT_TRIGGER_CLS, "h-9 w-[170px] text-xs")}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {CANCEL_KINDS.map((k) => <SelectItem key={k} value={k}>{CANCEL_KIND_LABEL[k]}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        )}
                      />}
                      <Tooltip delayDuration={0}>
                        <TooltipTrigger asChild>
                          <button type="button" className={ICON_BTN} disabled={i === 0} onClick={() => move(i, i - 1)} aria-label="Move up">
                            <ArrowUp className="h-4 w-4" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent side="top">Move up</TooltipContent>
                      </Tooltip>
                      <Tooltip delayDuration={0}>
                        <TooltipTrigger asChild>
                          <button type="button" className={ICON_BTN} disabled={i === fields.length - 1} onClick={() => move(i, i + 1)} aria-label="Move down">
                            <ArrowDown className="h-4 w-4" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent side="top">Move down</TooltipContent>
                      </Tooltip>
                      <Tooltip delayDuration={0}>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            className={ICON_BTN}
                            aria-pressed={hidden.value}
                            aria-label={hidden.value ? "Show this reason" : "Hide this reason"}
                            onClick={() => hidden.onChange(!hidden.value)}
                          >
                            {hidden.value ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </TooltipTrigger>
                        <TooltipContent side="top">{hidden.value ? "Hidden — click to show" : "Hide"}</TooltipContent>
                      </Tooltip>
                    </div>
                  </div>
                  {errors.reasons?.[i]?.label && (
                    <p className="px-1 text-xs text-destructive">{errors.reasons[i]?.label?.message}</p>
                  )}
                </div>
              )}
            />
          ))}
          {listError && <p className="text-xs text-destructive">{listError}</p>}
          <button
            type="button"
            onClick={() => append({ label: "", kind: withKind ? "academy" : null, is_hidden: false })}
            className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors"
          >
            + Add reason
          </button>
        </form>

        <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="edit-cancel-reasons"
            disabled={saving}
            className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
