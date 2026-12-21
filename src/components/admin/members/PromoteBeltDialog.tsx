import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import ThemedDatePicker from "@/components/ui/themed-date-picker";
import {
  BELT_STRIPE_OPTIONS,
  beltChangeKind,
  beltColorsForPerson,
  beltDisplayLabel,
  beltOptions,
  getNextBeltRankInDivision,
  normalizeBelt,
  type BeltDivision,
} from "@/lib/beltUtils";
import { getAgeFromDob } from "@/lib/agePolicy";
import { todayJakartaYmd } from "@/lib/format";
import { VERIFY_BELT_LABEL } from "@/lib/beltVerification";
import { FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { cn } from "@/lib/utils";

const CANCEL_CLS =
  "rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors";
const SAVE_CLS =
  "rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors disabled:opacity-50 disabled:pointer-events-none";

const dialogTitle = (verb: string, noun: string) => (
  <DialogTitle className="text-2xl font-black tracking-wider">
    <span className="text-muted-foreground/50">{verb}</span> <span className="text-foreground">{noun}</span>
  </DialogTitle>
);

/**
 * Promote Belt for one person: pick the colour and stripes of their own
 * division - prefilled with the next step - and the date. A higher belt is a promotion, a
 * lower one a correction (no notification), the same belt cannot be saved.
 *
 * `waiting`: the person's belt waits for the academy to verify it. The dialog is then
 * Verify belt - prefilled with the belt they hold now (the declared belt at 0 stripes, unless an
 * admin set another), and saving that same belt only verifies it. Choosing another belt promotes
 * or corrects as usual; every save verifies.
 *
 * Only the belts that fit the person are offered: no adult belt under 16 and the
 * IBJJF minimum age of each kids belt; from 16 the list is adult belts only, so the next
 * promotion of a child who turned 16 leaves the kids system (default Blue, White allowed).
 */
export function PromoteBeltDialog({
  open,
  onOpenChange,
  name,
  division,
  dateOfBirth = null,
  current,
  saving,
  waiting = false,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  division: BeltDivision;
  /** Their date of birth: decides which belts fit. A child without one can only be given White. */
  dateOfBirth?: string | null;
  current: { belt_rank: string | null; belt_stripes: number | null };
  saving: boolean;
  waiting?: boolean;
  onSave: (value: { belt_rank: string; belt_stripes: number; date: string }) => void;
}) {
  const age = getAgeFromDob(dateOfBirth);
  const colors = useMemo(
    () => beltOptions(beltColorsForPerson({ dateOfBirth, memberType: division === "kids" ? "child" : "adult" }, current.belt_rank)),
    [dateOfBirth, division, current.belt_rank],
  );
  const [rank, setRank] = useState("white");
  const [stripes, setStripes] = useState(0);
  const [date, setDate] = useState(todayJakartaYmd());

  // Reopened for someone else: prefill the next step (the top belt keeps the current one). A belt
  // waiting for verification is prefilled with the belt they hold now, so Save verifies it.
  useEffect(() => {
    if (!open) return;
    const next = waiting ? null : getNextBeltRankInDivision(current.belt_rank, current.belt_stripes, division, age);
    setRank(next?.belt_rank ?? normalizeBelt(current.belt_rank));
    setStripes(next?.belt_stripes ?? current.belt_stripes ?? 0);
    setDate(todayJakartaYmd());
  }, [open, name, current.belt_rank, current.belt_stripes, division, waiting, age]);

  const kind = beltChangeKind(current, { belt_rank: rank, belt_stripes: stripes });
  const fromLabel = beltDisplayLabel(current.belt_rank || "white", current.belt_stripes);
  const toLabel = beltDisplayLabel(rank, stripes);

  return (
    <Dialog open={open} onOpenChange={(next) => (saving ? undefined : onOpenChange(next))}>
      <DialogContent className="max-w-md w-full rounded-3xl sm:rounded-3xl gap-0">
        <DialogHeader className="pb-4">
          {dialogTitle(waiting ? "VERIFY" : "PROMOTE", "BELT")}
          <DialogDescription data-help-private>{name}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div data-help="members-promote-colour">
              <Label>Belt colour</Label>
              <Select value={rank} onValueChange={setRank}>
                <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "mt-2")}><SelectValue /></SelectTrigger>
                <SelectContent>
                  {colors.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div data-help="members-promote-stripes">
              <Label>Stripes</Label>
              <Select value={String(stripes)} onValueChange={(v) => setStripes(Number(v))}>
                <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "mt-2")}><SelectValue /></SelectTrigger>
                <SelectContent>
                  {BELT_STRIPE_OPTIONS.map((o) => <SelectItem key={o.value} value={String(o.value)}>{o.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div data-help="members-promote-date">
            <Label>Promotion date</Label>
            <ThemedDatePicker
              className="mt-2"
              value={date}
              onChange={setDate}
              maxDate={todayJakartaYmd()}
              allowClear={false}
              disabled={kind === "correction" || kind === "same"}
            />
          </div>

          <p data-help-private className="text-sm text-muted-foreground">
            {kind === "same" && !waiting && <>{name} already holds <span className="text-foreground font-semibold">{fromLabel}</span>. Pick another belt.</>}
            {kind === "same" && waiting && <>{name} said they hold <span className="text-foreground font-semibold">{fromLabel}</span>. Saving confirms it: no notification and no promotion in their history. Pick another belt to change it.</>}
            {kind === "promotion" && <><span className="text-foreground font-semibold">{fromLabel}</span> → <span className="text-foreground font-semibold">{toLabel}</span>. The member gets one congratulations notification.</>}
            {kind === "correction" && <><span className="text-foreground font-semibold">{fromLabel}</span> → <span className="text-foreground font-semibold">{toLabel}</span> is a lower belt, saved as a correction: no notification and no promotion in their history.</>}
          </p>
        </div>

        <div className="pt-6 flex flex-row items-center justify-end gap-2">
          <button type="button" className={CANCEL_CLS} onClick={() => onOpenChange(false)} disabled={saving}>Cancel</button>
          <button
            type="button"
            data-help="members-promote-save"
            className={SAVE_CLS}
            disabled={saving || (kind === "same" && !waiting) || !date}
            onClick={() => onSave({ belt_rank: rank, belt_stripes: stripes, date })}
          >
            {saving ? "Processing..." : kind === "same" ? VERIFY_BELT_LABEL : kind === "correction" ? "Save correction" : "Promote"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Bulk Promote: every ticked member moves one step; the only choice is the date. */
export function BulkPromoteDialog({
  open,
  onOpenChange,
  count,
  saving,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  count: number;
  saving: boolean;
  onConfirm: (date: string) => void;
}) {
  const [date, setDate] = useState(todayJakartaYmd());
  useEffect(() => {
    if (open) setDate(todayJakartaYmd());
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={(next) => (saving ? undefined : onOpenChange(next))}>
      <DialogContent className="max-w-md w-full rounded-3xl sm:rounded-3xl gap-0">
        <DialogHeader className="pb-4">
          {dialogTitle("BULK", "PROMOTION")}
          <DialogDescription>
            Promote {count} selected {count === 1 ? "member" : "members"} to their next belt.
          </DialogDescription>
        </DialogHeader>
        <div data-help="members-promote-date">
          <Label>Promotion date</Label>
          <ThemedDatePicker className="mt-2" value={date} onChange={setDate} maxDate={todayJakartaYmd()} allowClear={false} />
        </div>
        <div className="pt-6 flex flex-row items-center justify-end gap-2">
          <button type="button" className={CANCEL_CLS} onClick={() => onOpenChange(false)} disabled={saving}>Cancel</button>
          <button
            type="button"
            data-help="members-confirm"
            className={SAVE_CLS}
            disabled={saving || !date}
            onClick={() => onConfirm(date)}
          >
            {saving ? "Processing..." : "Bulk Promote"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
