import { STATUS_TONE_NOTE_CLASS } from "@/lib/statusTone";
import { useEffect, useMemo, useState } from "react";
import { Plus, Save, Trash2, X } from "lucide-react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import ThemedDatePicker from "@/components/ui/themed-date-picker";
import ThemedTimePicker from "@/components/ui/themed-time-picker";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS, FORM_TEXTAREA_CLS } from "@/lib/formStyles";
import { cn } from "@/lib/utils";
import { formatDate, todayJakartaYmd } from "@/lib/format";
import PageImageUpload from "@/components/admin/content/PageImageUpload";
import {
  LABEL_SUGGESTIONS, SPECIAL_CLASS_LABEL, jakartaNowHHMM,
} from "@/lib/specialClasses";
import { makeSpecialClassSchema } from "./specialClassFormSchema";
import { SPECIAL_AGE_GROUPS, parseSpecialAgeGroup, type SpecialAgeGroup } from "@/lib/classEligibility";
import type { ClassOption, CoachOption, SpecialClassFormContext } from "./scheduleTypes";
import type { SaveSpecialClassInput } from "@/services/specialClasses/specialClassAdmin";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  context: SpecialClassFormContext | null;
  classes: ClassOption[];
  coaches: CoachOption[];
  /** Bookings already on this session; a booked session cannot change date or class. */
  bookingCount: number | null;
  saving: boolean;
  /** Remove is admin-only, as every delete in this app is. */
  canRemove: boolean;
  onSave: (input: SaveSpecialClassInput) => void;
  onRemove: () => void;
  /** Takeover only: open the normal override form to change that session's time or coach. */
  onEditSession?: () => void;
}

type Errors = Record<string, string>;

/** Select value for "no class" - Radix Select cannot hold an empty string. */
const OPEN_TO_ALL = "__open__";

const emptyDetails = {
  label: SPECIAL_CLASS_LABEL,
  title: "",
  coach_display: "",
  description: "",
  highlights: [] as string[],
  price_label: "",
  price_note: "",
  poster_url: "",
  age_group: "any" as SpecialAgeGroup,
};

export default function SpecialClassDialog({
  open, onOpenChange, context, classes, coaches, bookingCount, saving,
  canRemove, onSave, onRemove, onEditSession,
}: Props) {
  const [details, setDetails] = useState(emptyDetails);
  const [session, setSession] = useState({
    session_date: "",
    start_time: "",
    end_time: "",
    class_id: "",
    coach_ids: [] as string[],
    room: "",
    training_format: null as string | null,
  });
  const [highlightDraft, setHighlightDraft] = useState("");
  const [errors, setErrors] = useState<Errors>({});

  // Seeds the working copy once per opening - a background refetch must never
  // overwrite what the admin is typing.
  useEffect(() => {
    if (!open || !context) return;
    setErrors({});
    setHighlightDraft("");
    setDetails({
      ...emptyDetails,
      ...context.details,
      highlights: context.details?.highlights ?? [],
      // A new session of its own is for adults unless the admin opens it up; a takeover adds no limit of its own.
      age_group: context.details?.age_group
        ? parseSpecialAgeGroup(context.details.age_group)
        : context.id ? "any" : context.kind === "session" ? "adults" : "any",
    });
    setSession({
      session_date: context.sessionDate,
      start_time: context.session?.start_time?.slice(0, 5) || "",
      end_time: context.session?.end_time?.slice(0, 5) || "",
      class_id: context.session?.class_id || "",
      coach_ids: context.session?.coach_ids || [],
      room: context.session?.room || "",
      training_format: context.session?.training_format ?? null,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, context?.id, context?.kind, context?.sessionDate, context?.scheduleId]);

  const isEditing = !!context?.id;
  const readOnly = !!context?.isPast;
  const isSession = context?.kind === "session";
  const locked = isSession && isEditing && (bookingCount ?? 0) > 0;

  const schema = useMemo(
    () => makeSpecialClassSchema({ todayYmd: todayJakartaYmd(), nowHHMM: jakartaNowHHMM(), isEditing }),
    [isEditing],
  );

  if (!context) return null;

  const err = (key: string) => errors[key];

  const handleSubmit = () => {
    const payload = isSession
      ? { kind: "session" as const, session, details }
      : { kind: "takeover" as const, session_date: session.session_date, details };

    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues) {
        next[issue.path.join(".")] = issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});

    onSave({
      id: context.id ?? null,
      scheduleId: isSession ? null : context.scheduleId ?? null,
      sessionDate: session.session_date,
      session: isSession
        ? {
            class_id: session.class_id || null,
            start_time: session.start_time,
            end_time: session.end_time,
            coach_ids: session.coach_ids,
            room: session.room.trim() || null,
            training_format: session.training_format,
          }
        : null,
      details: {
        label: details.label.trim() || SPECIAL_CLASS_LABEL,
        title: details.title.trim(),
        coach_display: details.coach_display.trim() || null,
        description: details.description.trim() || null,
        highlights: details.highlights,
        price_label: details.price_label.trim() || null,
        price_note: details.price_note.trim() || null,
        poster_url: details.poster_url || null,
        age_group: details.age_group,
      },
    });
  };

  const addHighlight = () => {
    const value = highlightDraft.trim();
    if (!value || details.highlights.length >= 5) return;
    setDetails((prev) => ({ ...prev, highlights: [...prev.highlights, value] }));
    setHighlightDraft("");
  };

  const toggleCoach = (coachId: string) => {
    setSession((prev) => ({
      ...prev,
      coach_ids: prev.coach_ids.includes(coachId)
        ? prev.coach_ids.filter((id) => id !== coachId)
        : [...prev.coach_ids, coachId],
    }));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">{isEditing ? "EDIT" : "ADD"}</span>{" "}
            <span className="text-foreground">SPECIAL CLASS</span>
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* What is being made, in one line */}
          {isSession ? (
            <p data-help="schedule-special-summary" className="text-xs text-muted-foreground bg-muted/50 border border-border/40 rounded-xl px-3 py-2">
              A session of its own on {formatDate(session.session_date || context.sessionDate)}.
              {context.fromTemplate && " It runs once, so it shows in This Week view — not in Every Week."}
            </p>
          ) : (
            <div data-help="schedule-special-summary" className="text-xs text-muted-foreground bg-muted/50 border border-border/40 rounded-xl px-3 py-2 space-y-1">
              <p>
                Takes over <span className="font-semibold text-foreground">{context.takeoverInfo?.className}</span>
                {" "}on {formatDate(context.sessionDate)}
                {context.takeoverInfo?.startTime && ` · ${context.takeoverInfo.startTime}–${context.takeoverInfo.endTime}`}
                {context.takeoverInfo?.coachName && ` · ${context.takeoverInfo.coachName}`}.
                Members keep booking this session as usual.
              </p>
              {onEditSession && !readOnly && (
                <button
                  type="button"
                  data-help="schedule-special-edit-session"
                  onClick={onEditSession}
                  className="text-[11px] font-semibold text-accent hover:text-accent/80 transition-colors"
                >
                  Edit this session
                </button>
              )}
            </div>
          )}

          {readOnly && (
            <p className="text-xs text-muted-foreground bg-muted/50 border border-border/40 rounded-xl px-3 py-2">
              Past special class — read-only.
            </p>
          )}

          {locked && (
            <p data-help="schedule-special-locked" className={STATUS_TONE_NOTE_CLASS.warning}>
              ⚠️ {bookingCount} booking{bookingCount === 1 ? "" : "s"} on this session — its date and who can book can no longer change. Remove it instead.
            </p>
          )}

          {/*  The special class itself  */}
          <div data-help="schedule-special-details" className="rounded-xl bg-card border border-border p-4 space-y-4">
            <p className={FORM_LABEL_CLS}>Special Class</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div data-help="schedule-special-label" className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Label *</Label>
                <Input
                  value={details.label}
                  onChange={(e) => setDetails((prev) => ({ ...prev, label: e.target.value }))}
                  list="special-class-labels"
                  placeholder={SPECIAL_CLASS_LABEL}
                  disabled={readOnly}
                  className={FORM_INPUT_CLS}
                />
                <datalist id="special-class-labels">
                  {LABEL_SUGGESTIONS.map((suggestion) => (
                    <option key={suggestion} value={suggestion} />
                  ))}
                </datalist>
                <p className="text-xs text-muted-foreground">What members see this called — the name is yours to pick.</p>
                {err("details.label") && <p className="text-xs text-destructive">{err("details.label")}</p>}
              </div>

              <div data-help="schedule-special-title" className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Title *</Label>
                <Input
                  value={details.title}
                  onChange={(e) => setDetails((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder="e.g. Leg Lock Intensive"
                  disabled={readOnly}
                  className={FORM_INPUT_CLS}
                />
                {err("details.title") && <p className="text-xs text-destructive">{err("details.title")}</p>}
              </div>
            </div>

            <div data-help="schedule-special-guest-coach" className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>Guest coach</Label>
              <Input
                value={details.coach_display}
                onChange={(e) => setDetails((prev) => ({ ...prev, coach_display: e.target.value }))}
                placeholder="Leave empty to show the assigned coaches"
                disabled={readOnly}
                className={FORM_INPUT_CLS}
              />
            </div>

            <div className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>Description</Label>
              <Textarea
                value={details.description}
                onChange={(e) => setDetails((prev) => ({ ...prev, description: e.target.value }))}
                rows={3}
                disabled={readOnly}
                className={FORM_TEXTAREA_CLS}
              />
              {err("details.description") && <p className="text-xs text-destructive">{err("details.description")}</p>}
            </div>

            <div className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>Highlights</Label>
              {details.highlights.map((item, index) => (
                <div key={`${item}-${index}`} className="flex items-center gap-2 bg-card border border-border/60 rounded-xl px-3 py-2">
                  <span className="flex-1 text-sm">{item}</span>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => setDetails((prev) => ({ ...prev, highlights: prev.highlights.filter((_, i) => i !== index) }))}
                      className="rounded-lg p-1 text-destructive hover:bg-destructive/10 transition-colors shrink-0"
                      aria-label="Remove highlight"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
              {!readOnly && details.highlights.length < 5 && (
                <div className="flex gap-2">
                  <Input
                    value={highlightDraft}
                    onChange={(e) => setHighlightDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addHighlight();
                      }
                    }}
                    placeholder="e.g. Heel hook entries"
                    className={FORM_INPUT_CLS}
                  />
                  <button
                    type="button"
                    onClick={addHighlight}
                    className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors shrink-0"
                    aria-label="Add highlight"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            <div data-help="schedule-special-age-group" className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>Age group</Label>
              <Select
                value={details.age_group}
                onValueChange={(value) => setDetails((prev) => ({ ...prev, age_group: parseSpecialAgeGroup(value) }))}
                disabled={readOnly}
              >
                <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SPECIAL_AGE_GROUPS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.value === "any" && !isSession ? "Same as the class" : option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {details.age_group === "any"
                  ? isSession && !session.class_id
                    ? "Anyone of any age can book, children included."
                    : "Only the class's own age rule applies."
                  : details.age_group === "adults"
                    ? "Only people aged 16 and over can book."
                    : "Only children aged 4–15 can book."}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Price</Label>
                <Input
                  value={details.price_label}
                  onChange={(e) => setDetails((prev) => ({ ...prev, price_label: e.target.value }))}
                  placeholder="e.g. IDR 250.000"
                  disabled={readOnly}
                  className={FORM_INPUT_CLS}
                />
              </div>
              <div className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Price note</Label>
                <Input
                  value={details.price_note}
                  onChange={(e) => setDetails((prev) => ({ ...prev, price_note: e.target.value }))}
                  placeholder="e.g. Free for members"
                  disabled={readOnly}
                  className={FORM_INPUT_CLS}
                />
              </div>
            </div>

            {!readOnly && (
              <PageImageUpload
                label="Poster"
                value={details.poster_url}
                onChange={(url) => setDetails((prev) => ({ ...prev, poster_url: url }))}
                folder="special-classes"
                spec="poster"
              />
            )}
          </div>

          {/*  The session, for a special class that owns one  */}
          {isSession && (
            <div data-help="schedule-special-session" className="rounded-xl bg-card border border-border p-4 space-y-4">
              <p className={FORM_LABEL_CLS}>Session</p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Date *</Label>
                  <ThemedDatePicker
                    value={session.session_date}
                    minDate={todayJakartaYmd()}
                    onChange={(session_date) => setSession((prev) => ({ ...prev, session_date }))}
                    disabled={readOnly || locked}
                    allowClear={false}
                    className="h-10"
                  />
                  {err("session.session_date") && <p className="text-xs text-destructive">{err("session.session_date")}</p>}
                </div>

                <div data-help="schedule-special-who-can-book" className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Who can book</Label>
                  <Select
                    value={session.class_id || OPEN_TO_ALL}
                    onValueChange={(value) =>
                      setSession((prev) => ({ ...prev, class_id: value === OPEN_TO_ALL ? "" : value }))
                    }
                    disabled={readOnly || locked}
                  >
                    <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={OPEN_TO_ALL}>Everyone</SelectItem>
                      {classes.map((option) => (
                        <SelectItem key={option.id} value={option.id}>Same rules as {option.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    {session.class_id
                      ? "Members book under that class's rules — membership, age group, class access and capacity."
                      : "Any signed-in account can book — no membership needed, no age group, no capacity."}
                  </p>
                  {err("session.class_id") && <p className="text-xs text-destructive">{err("session.class_id")}</p>}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Start *</Label>
                  <ThemedTimePicker
                    value={session.start_time}
                    onChange={(start_time) => setSession((prev) => ({ ...prev, start_time }))}
                    aria-label="Start time"
                    disabled={readOnly}
                  />
                  {err("session.start_time") && <p className="text-xs text-destructive">{err("session.start_time")}</p>}
                </div>
                <div className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>End *</Label>
                  <ThemedTimePicker
                    value={session.end_time}
                    onChange={(end_time) => setSession((prev) => ({ ...prev, end_time }))}
                    aria-label="End time"
                    disabled={readOnly}
                  />
                  {err("session.end_time") && <p className="text-xs text-destructive">{err("session.end_time")}</p>}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Format</Label>
                <Select
                  value={session.training_format ?? "none"}
                  onValueChange={(value) =>
                    setSession((prev) => ({ ...prev, training_format: value === "none" ? null : value }))
                  }
                  disabled={readOnly}
                >
                  <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Not set</SelectItem>
                    <SelectItem value="gi">Gi</SelectItem>
                    <SelectItem value="nogi">No-Gi</SelectItem>
                    <SelectItem value="mixed">Gi &amp; No-Gi</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Coaches</Label>
                <div className="rounded-xl border border-border bg-card divide-y divide-border/60 max-h-40 overflow-y-auto">
                  {coaches.map((coach) => {
                    const checked = session.coach_ids.includes(coach.id);
                    const isPrimary = session.coach_ids[0] === coach.id;
                    return (
                      <label key={coach.id} className={cn("flex items-center gap-2 px-3 py-2 cursor-pointer", readOnly && "pointer-events-none opacity-60")}>
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() => toggleCoach(coach.id)}
                        />
                        <span className="text-sm flex-1">{coach.full_name}</span>
                        {isPrimary && <span className="text-[10px] uppercase tracking-wide text-accent">primary</span>}
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Room</Label>
                <Input
                  value={session.room}
                  onChange={(e) => setSession((prev) => ({ ...prev, room: e.target.value }))}
                  placeholder="e.g. Mat Area 1"
                  disabled={readOnly}
                  className={FORM_INPUT_CLS}
                />
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
          {isEditing && canRemove && !readOnly && (
            <button
              type="button"
              onClick={onRemove}
              data-help="schedule-special-remove"
              className="mr-auto rounded-xl bg-card border border-destructive/50 px-4 py-2 text-sm font-semibold text-destructive hover:bg-destructive hover:text-destructive-foreground hover:border-destructive transition-colors flex items-center gap-2"
            >
              <Trash2 className="w-4 h-4" /> Remove
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors"
          >
            {readOnly ? "Close" : "Cancel"}
          </button>
          {!readOnly && (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={saving}
              data-help="schedule-special-save"
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
            >
              <Save className="w-4 h-4" />
              {isEditing ? "Update" : "Create"} Special Class
            </button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
