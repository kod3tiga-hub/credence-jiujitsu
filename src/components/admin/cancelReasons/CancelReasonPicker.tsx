import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Eye, Pencil } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AdminLoadFailed, AdminLoading } from "@/components/admin/AdminLoadState";
import { cn } from "@/lib/utils";
import { loadFailed } from "@/lib/recoveryHelp";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_TEXTAREA_CLS, SEGMENTED_GROUP_CLS, SEGMENTED_ITEM_CLS } from "@/lib/formStyles";
import { KICKER_CLS } from "@/lib/typeStyles";
import {
  CANCEL_KINDS,
  CANCEL_KIND_LABEL,
  CANCEL_NOTE_MAX,
  CANCEL_REASON_MAX,
  otherReasonMin,
  reasonGroups,
  shownReasons,
  type CancelChoice,
  type CancelKind,
  type CancelReason,
  type CancelReasonContext,
} from "@/lib/cancelReasons";
import { cancelReasonsQueryKey, fetchCancelReasons } from "@/services/bookings/cancelReasonsService";
import EditCancelReasonsDialog from "./EditCancelReasonsDialog";

/** The picked choice, Other's text and kind, and the note - what a reason picker holds. */
export interface ReasonPick {
  picked: string | null;
  otherText: string;
  otherKind: CancelKind | null;
  note: string;
}

export const OTHER_REASON = "__other__";

export const emptyPick = (picked: string | null = null): ReasonPick => ({ picked, otherText: "", otherKind: null, note: "" });

/** The choice a pick makes, or null while nothing is picked. */
export function pickChoice(pick: ReasonPick): CancelChoice | null {
  if (pick.picked === OTHER_REASON) return { other: pick.otherText, ...(pick.otherKind ? { kind: pick.otherKind } : {}) };
  return pick.picked ? { reasonId: pick.picked } : null;
}

/** One reason list (deduplicated with every other reader of the same list). */
export const useCancelReasons = (context: CancelReasonContext, enabled = true) =>
  useQuery({ queryKey: cancelReasonsQueryKey(context), queryFn: () => fetchCancelReasons(context), enabled });

/** A reason button: a flat chip, sage when picked. */
const reasonBtnCls = (picked: boolean) =>
  cn(
    "rounded-xl border px-3 py-1.5 text-sm font-medium transition-colors text-left",
    picked ? "border-accent/60 bg-accent/10 text-foreground" : "border-border bg-card text-muted-foreground hover:border-accent/50 hover:text-foreground",
  );

/**
 * The reason picker every staff cancel shares: the
 * list's reasons - grouped Member asked / Academy decision on the booking list, one row elsewhere -
 * **Other** (typed text; plus a kind on the booking list), an optional note, the line saying who reads
 * the reason, and **Edit reasons** for admins. On the payment lists Other says its 5-character minimum. `presetLabel` picks a reason by its text once the list
 * has loaded (REPLACE SLOT → *Schedule change*). `helpPrefix` names its `data-help` targets.
 */
export default function CancelReasonPicker({
  context,
  value,
  onChange,
  isAdmin,
  memberLine,
  presetLabel,
  helpPrefix,
  noteId,
}: {
  context: CancelReasonContext;
  value: ReasonPick;
  onChange: (next: ReasonPick) => void;
  isAdmin: boolean;
  /** Who reads the reason; left out when nobody will (a slot with no bookings). */
  memberLine?: string | null;
  presetLabel?: string;
  helpPrefix: string;
  noteId: string;
}) {
  const reasonsQuery = useCancelReasons(context);
  const [editing, setEditing] = useState(false);
  const reasons = useMemo<CancelReason[]>(() => reasonsQuery.data ?? [], [reasonsQuery.data]);
  const groups = useMemo(() => (context === "booking" ? reasonGroups(reasons) : null), [context, reasons]);
  const flat = useMemo(() => shownReasons(reasons), [reasons]);
  const set = (patch: Partial<ReasonPick>) => onChange({ ...value, ...patch });

  // A reason hidden while the dialog was open is no longer a choice.
  useEffect(() => {
    if (value.picked && value.picked !== OTHER_REASON && reasonsQuery.data && !reasons.some((r) => r.id === value.picked && !r.is_hidden)) {
      onChange({ ...value, picked: null });
    }
  }, [value, reasons, reasonsQuery.data, onChange]);

  // The preset is picked once the list is in, if nothing was picked yet.
  useEffect(() => {
    if (!presetLabel || value.picked || !reasonsQuery.data) return;
    const preset = flat.find((r) => r.label.toLowerCase() === presetLabel.toLowerCase());
    if (preset) onChange({ ...value, picked: preset.id });
  }, [presetLabel, value, flat, reasonsQuery.data, onChange]);

  const reasonButton = (r: CancelReason) => (
    <button
      key={r.id}
      type="button"
      aria-pressed={value.picked === r.id}
      onClick={() => set({ picked: r.id })}
      className={reasonBtnCls(value.picked === r.id)}
    >
      {r.label}
    </button>
  );

  return (
    <>
      {loadFailed(reasonsQuery) ? (
        <AdminLoadFailed title="Couldn't load the reasons" queries={[reasonsQuery]} />
      ) : reasonsQuery.isPending ? (
        <AdminLoading preset="rows" count={3} />
      ) : (
        <div className="space-y-4" data-help={`${helpPrefix}-reason`}>
          <div className="flex items-center justify-between gap-3">
            <p className={FORM_LABEL_CLS}>Reason</p>
            {isAdmin && (
              <button
                type="button"
                data-help={`${helpPrefix}-edit-reasons`}
                onClick={() => setEditing(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-accent transition-colors"
              >
                <Pencil className="h-3.5 w-3.5" />Edit reasons
              </button>
            )}
          </div>
          {groups
            ? groups.map((g) =>
                g.reasons.length ? (
                  <div key={g.kind} className="space-y-2">
                    <p className={cn(KICKER_CLS, "text-muted-foreground")}>{g.label}</p>
                    <div className="flex flex-wrap gap-2">{g.reasons.map(reasonButton)}</div>
                  </div>
                ) : null,
              )
            : flat.length > 0 && <div className="flex flex-wrap gap-2">{flat.map(reasonButton)}</div>}
          <div className="space-y-2">
            <button
              type="button"
              aria-pressed={value.picked === OTHER_REASON}
              onClick={() => set({ picked: OTHER_REASON })}
              className={reasonBtnCls(value.picked === OTHER_REASON)}
            >
              Other
            </button>
            {value.picked === OTHER_REASON && (
              <div className="space-y-2">
                <Input
                  autoFocus
                  aria-label="Other reason"
                  placeholder="Type the reason"
                  value={value.otherText}
                  maxLength={CANCEL_REASON_MAX}
                  onChange={(e) => set({ otherText: e.target.value })}
                  className={FORM_INPUT_CLS}
                />
                {otherReasonMin(context) > 1 && (
                  <p className="text-[11px] text-muted-foreground">At least {otherReasonMin(context)} characters.</p>
                )}
                {context === "booking" && (
                  <div className={cn(SEGMENTED_GROUP_CLS, "w-full sm:w-auto")} role="group" aria-label="Who decided">
                    {CANCEL_KINDS.map((k) => (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={value.otherKind === k}
                        onClick={() => set({ otherKind: k })}
                        className={cn(SEGMENTED_ITEM_CLS, "flex-1 sm:flex-none",
                          value.otherKind === k ? "bg-accent text-background" : "text-muted-foreground hover:text-foreground")}
                      >
                        {CANCEL_KIND_LABEL[k]}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor={noteId} className={FORM_LABEL_CLS}>Extra note (optional)</label>
        <Textarea
          id={noteId}
          data-help={`${helpPrefix}-note`}
          value={value.note}
          maxLength={CANCEL_NOTE_MAX}
          onChange={(e) => set({ note: e.target.value })}
          rows={2}
          className={FORM_TEXTAREA_CLS}
        />
      </div>

      {memberLine && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Eye className="h-3.5 w-3.5 shrink-0" />
          {memberLine}
        </p>
      )}

      {isAdmin && <EditCancelReasonsDialog open={editing} onClose={() => setEditing(false)} reasons={reasons} context={context} />}
    </>
  );
}
