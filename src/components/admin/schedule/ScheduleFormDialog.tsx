import { STATUS_TONE_NOTE_CLASS } from "@/lib/statusTone";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import ThemedTimePicker from "@/components/ui/themed-time-picker";
import {
  Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Save } from "lucide-react";
import { DAYS_CONFIG, OVERRIDE_DURATION_OPTIONS, type TrainingFormat } from "./schedule-utils";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { format } from "date-fns";
import { parseYmd } from "@/lib/format";
import ScheduleScopeToggle from "./ScheduleScopeToggle";
import { guestCoachKey, useGuestCoaches } from "@/services/schedule/guestCoaches";
import type { ScheduleMode } from "./scheduleTypes";

export interface ScheduleFormData {
  id?: string;
  class_id: string;
  /** Ordered list of selected coach IDs - first is the primary coach */
  coach_ids: string[];
  day_of_week: number;
  start_time: string;
  end_time: string;
  room: string;
  is_cancelled: boolean;
  /** Slot-level Gi/No-Gi format. `null` = not applicable (open mat, private, etc.) */
  training_format: TrainingFormat;
  /** Set when editing a class that runs on this one date only (a one-time slot). */
  specific_date?: string | null;
  /**
   * This Week only: a guest coach for this date. Filled = a Class Takeover
   * (announced); cleared = the takeover is removed. `initial_guest_coach` is what the form opened with.
   */
  guest_coach?: string;
  initial_guest_coach?: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  formData: ScheduleFormData | null;
  setFormData: (data: ScheduleFormData | null) => void;
  classes: { id: string; name: string }[];
  coaches: { id: string; full_name: string }[];
  onSave: () => void;
  /** If true, show the "Apply for X weeks" selector */
  isWeekMode?: boolean;
  overrideDurationWeeks?: number;
  onOverrideDurationChange?: (weeks: number) => void;
  /** If true, day and time fields are read-only (past schedule) */
  isPastDate?: boolean;
  /** Number of upcoming bookings for this slot - shown as a warning when > 0 */
  bookingCount?: number | null;
  /**
   * Offered as an extra option in the class list. Picking it hands the cell over to
   * the Special Class form; nothing else about this form changes.
   */
  onChooseSpecial?: () => void;
  /**
   * Asked inside the form when the change starts from one session (Bookings page):
   * "This date only" or "Every week". Omitted on the Schedule page, whose mode
   * toggle already decides it.
   */
  scope?: ScheduleMode;
  onScopeChange?: (next: ScheduleMode) => void;
  /** The session's date, for the scope wording ("Only Mon, Oct 12 changes"). */
  scopeDate?: string;
  /** The session has no weekly schedule (a one-date class or an added override). */
  scopeWeeklyDisabled?: boolean;
}

/** The class-list value that opens the Special Class form instead of picking a class. */
const SPECIAL_OPTION = "__special__";

export default function ScheduleFormDialog({
  open, onOpenChange, formData, setFormData, classes, coaches, onSave,
  isWeekMode, overrideDurationWeeks = 1, onOverrideDurationChange, isPastDate, bookingCount,
  onChooseSpecial, scope, onScopeChange, scopeDate, scopeWeeklyDisabled,
}: Props) {
  // The guest list is read here so every place that opens the form (Schedule, Bookings, a phone) has it.
  const guestsQuery = useGuestCoaches(!!isWeekMode);
  if (!formData) return null;

  const update = (patch: Partial<ScheduleFormData>) =>
    setFormData({ ...formData, ...patch });

  const verb = formData.id ? "EDIT" : "ADD";
  const isOneTime = !!formData.specific_date;
  const noun = isOneTime || (isWeekMode && !formData.id) ? "CLASS" : isWeekMode ? "OVERRIDE" : "SCHEDULE";
  const dateLabel = (ymd: string | undefined | null) => (ymd ? format(parseYmd(ymd), "EEE, MMM d") : "");
  // A guest is for one date of a weekly class, or a new class on one date - never Every Week.
  const showGuestCoach = !!isWeekMode && !isOneTime;
  const guestKey = guestCoachKey(formData.guest_coach);
  const guestOptions = (guestsQuery.data ?? []).filter((guest) => guestCoachKey(guest.name) !== guestKey);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">{verb}</span>{" "}
            <span className="text-foreground">{noun}</span>
          </DialogTitle>
        </DialogHeader>

        <div
          className="flex-1 overflow-y-auto px-6 py-5 space-y-4
            [&::-webkit-scrollbar]:w-1.5
            [&::-webkit-scrollbar-track]:bg-transparent
            [&::-webkit-scrollbar-thumb]:bg-sage/40
            [&::-webkit-scrollbar-thumb]:rounded-full
            [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
          style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}
        >
          {onScopeChange && scope && (
            <div data-help="schedule-form-scope">
              <ScheduleScopeToggle
                value={scope}
                onChange={onScopeChange}
                dateLabel={dateLabel(scopeDate) || "this date"}
                weeklyDisabled={scopeWeeklyDisabled}
              />
            </div>
          )}

          {isWeekMode && !formData.id && !isOneTime && (
            <p data-help="schedule-form-one-date-note" className="text-xs text-muted-foreground bg-muted/50 border border-border/40 rounded-xl px-3 py-2">
              This class is added for {scopeDate ? dateLabel(scopeDate) : "this date"} only. Members can book it like any other class.
            </p>
          )}

          {isPastDate && (
            <p data-help="schedule-form-past-note" className="text-xs text-muted-foreground bg-muted/50 border border-border/40 rounded-xl px-3 py-2">
              Past schedule — day and time are read-only.
            </p>
          )}
          {!isPastDate && bookingCount !== null && bookingCount > 0 && (
            <p data-help="schedule-form-booking-warning" className={STATUS_TONE_NOTE_CLASS.warning}>
              ⚠️ {bookingCount} upcoming booking{bookingCount === 1 ? "" : "s"} — time or day changes will affect members who have already booked.
            </p>
          )}

          <div data-help="schedule-form-class" className="space-y-1.5">
            <Label className={FORM_LABEL_CLS}>
              Class *
            </Label>
            <Select
              value={formData.class_id}
              onValueChange={(v) => (v === SPECIAL_OPTION ? onChooseSpecial?.() : update({ class_id: v }))}
            >
              <SelectTrigger data-help="schedule-form-class-select" className={FORM_SELECT_TRIGGER_CLS}>
                <SelectValue placeholder="Select class" />
              </SelectTrigger>
              <SelectContent>
                {classes.map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
                {onChooseSpecial && (
                  <>
                    <SelectSeparator />
                    <SelectItem data-help="schedule-form-special-option" value={SPECIAL_OPTION}>Special Class</SelectItem>
                  </>
                )}
              </SelectContent>
            </Select>
          </div>

          <div data-help="schedule-form-format" className="space-y-1.5">
            <Label className={FORM_LABEL_CLS}>
              Format
            </Label>
            <Select
              value={formData.training_format ?? "none"}
              onValueChange={(v) =>
                update({ training_format: v === "none" ? null : (v as TrainingFormat) })
              }
            >
              <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="gi">Gi</SelectItem>
                <SelectItem value="nogi">No-Gi</SelectItem>
                <SelectItem value="mixed">Mixed</SelectItem>
                <SelectItem value="none">Not applicable</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div data-help="schedule-form-coaches" className="space-y-1.5">
            <Label className={FORM_LABEL_CLS}>
              Coaches
            </Label>
            <div className="border border-border/60 rounded-xl p-2 max-h-40 overflow-y-auto space-y-0.5">
              {coaches.map((c) => (
                <label key={c.id} className="flex items-center gap-2 cursor-pointer hover:bg-muted/50 rounded-lg px-1 py-1">
                  <Checkbox
                    checked={formData.coach_ids.includes(c.id)}
                    onCheckedChange={(on) => {
                      const ids = on === true
                        ? [...formData.coach_ids, c.id]
                        : formData.coach_ids.filter((id) => id !== c.id);
                      update({ coach_ids: ids });
                    }}
                  />
                  <span className="text-sm">{c.full_name}</span>
                  {formData.coach_ids[0] === c.id && (
                    <span className="ml-auto text-[10px] text-accent font-medium">primary</span>
                  )}
                </label>
              ))}
            </div>
            {formData.coach_ids.length > 0 && (
              <p className="text-xs text-muted-foreground">
                {formData.coach_ids.length} coach{formData.coach_ids.length > 1 ? "es" : ""} selected
              </p>
            )}
          </div>

          {showGuestCoach && (
            <div data-help="schedule-form-guest-coach" className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>
                Guest coach
              </Label>
              <Input
                value={formData.guest_coach ?? ""}
                maxLength={80}
                onChange={(e) => update({ guest_coach: e.target.value })}
                placeholder="None — or type a name, e.g. Prof. Rafael"
                aria-label="Guest coach"
                className={FORM_INPUT_CLS}
              />
              {guestOptions.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {guestOptions.map((guest) => (
                    <button
                      key={guest.id}
                      type="button"
                      onClick={() => update({ guest_coach: guest.name })}
                      className="inline-flex h-7 items-center rounded-full border border-dashed border-accent/60 px-2.5 text-xs font-semibold text-foreground hover:bg-accent/10"
                    >
                      {guest.name}
                    </button>
                  ))}
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                {guestKey
                  ? `${dateLabel(scopeDate) || "This date"} becomes a Class Takeover, announced to every member. A new name joins the guest list.`
                  : formData.initial_guest_coach
                    ? "Empty: the takeover is removed when you save."
                    : `For ${dateLabel(scopeDate) || "this date"} only. Leave empty for no guest.`}
              </p>
            </div>
          )}

          {isOneTime ? (
            <div data-help="schedule-form-day" className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>
                Date
              </Label>
              <p className="rounded-xl bg-muted/40 border border-border px-3 py-2 text-sm">
                {format(parseYmd(formData.specific_date!), "EEEE, MMMM d, yyyy")}
                <span className="ml-2 text-xs text-muted-foreground">· one date only</span>
              </p>
            </div>
          ) : (
          <div data-help="schedule-form-day" className="space-y-1.5">
            <Label className={FORM_LABEL_CLS}>
              Day *
            </Label>
            <Select
              value={String(formData.day_of_week)}
              onValueChange={(v) => !isPastDate && update({ day_of_week: parseInt(v) })}
              disabled={isPastDate}
            >
              <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DAYS_CONFIG.map((d) => (
                  <SelectItem key={d.dow} value={String(d.dow)}>{d.full}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          )}

          <div data-help="schedule-form-times" className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>
                Start Time *
              </Label>
              <ThemedTimePicker
                value={formData.start_time}
                onChange={(start_time) => update({ start_time })}
                aria-label="Start time"
                disabled={isPastDate}
              />
            </div>
            <div className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>
                End Time *
              </Label>
              <ThemedTimePicker
                value={formData.end_time}
                onChange={(end_time) => update({ end_time })}
                aria-label="End time"
                disabled={isPastDate}
              />
            </div>
          </div>

          <div data-help="schedule-form-room" className="space-y-1.5">
            <Label className={FORM_LABEL_CLS}>
              Room
            </Label>
            <Input
              value={formData.room}
              onChange={(e) => update({ room: e.target.value })}
              placeholder="e.g. Mat Area 1"
              className={FORM_INPUT_CLS}
            />
          </div>

          <label data-help="schedule-form-active" className="flex items-center gap-2 cursor-pointer">
            <Checkbox
              checked={!formData.is_cancelled}
              onCheckedChange={(on) => update({ is_cancelled: on !== true })}
            />
            <span className="text-sm font-medium">Active</span>
          </label>

          {isWeekMode && onOverrideDurationChange && !!formData.id && !isOneTime && (
            <div data-help="schedule-form-apply-for" className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>
                Apply for
              </Label>
              <Select
                value={String(overrideDurationWeeks)}
                onValueChange={(v) => onOverrideDurationChange(parseInt(v))}
              >
                <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {OVERRIDE_DURATION_OPTIONS.map((opt) => (
                    <SelectItem key={opt.weeks} value={String(opt.weeks)}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Changes will apply to {overrideDurationWeeks === 1 ? "this week only" : `the next ${overrideDurationWeeks} weeks`}
              </p>
            </div>
          )}
        </div>

        <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            data-help="schedule-form-save"
            onClick={onSave}
            className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2"
          >
            <Save className="w-4 h-4" />
            {formData.id ? "Update" : "Create"} {isOneTime || (isWeekMode && !formData.id) ? "Class" : isWeekMode ? "Override" : "Schedule"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
