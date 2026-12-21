import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { Loader2, Save, Search, Trash2, X } from "lucide-react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import ThemedDatePicker from "@/components/ui/themed-date-picker";
import ThemedTimePicker from "@/components/ui/themed-time-picker";
import PageImageUpload from "@/components/admin/content/PageImageUpload";
import CompetitionAthletesPanel from "@/pages/admin/news/CompetitionAthletesPanel";
import { AdminLoadFailed } from "@/components/admin/AdminLoadState";
import { CoachChip } from "@/components/shared/CoachChip";
import { useConfirm } from "@/components/shared/ConfirmDialogProvider";
import { FAILURE_NEXT_FORM_KEPT, refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import { useAuthContext } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";
import { failureOf } from "@/lib/failureMessage";
import { todayJakartaYmd } from "@/lib/format";
import {
  FORM_INPUT_CLS,
  FORM_LABEL_CLS,
  FORM_SELECT_TRIGGER_CLS,
  FORM_TEXTAREA_CLS,
  SEGMENTED_GROUP_CLS,
  SEGMENTED_ITEM_CLS,
} from "@/lib/formStyles";
import {
  COMPETITION_LEVELS,
  COMPETITION_LEVEL_LABEL,
  NEWS_AUDIENCES,
  NEWS_AUDIENCE_HINT,
  NEWS_AUDIENCE_LABEL,
  NEWS_KINDS,
  NEWS_KIND_HINT,
  NEWS_KIND_LABEL,
  emptyNewsForm,
  formFromItem,
  kindHasPage,
  kindNotifies,
  newsFormProblem,
  newsStatusMeta,
  type CompetitionForm,
  type NewsForm,
  type NewsItem,
  type NewsTagCandidate,
  type PublishChoice,
} from "@/lib/newsItems";
import { loadFailed } from "@/lib/recoveryHelp";
import { cn } from "@/lib/utils";
import {
  NEWS_TAG_CANDIDATES_KEY,
  deleteNewsItem,
  fetchNewsTagCandidates,
  saveNewsItem,
} from "@/services/news/newsAdminService";

const RichTextEditor = lazy(() => import("@/components/admin/content/RichTextEditor"));

const PUBLISH_LABEL: Record<PublishChoice, string> = {
  draft: "Draft",
  published: "Publish now",
  scheduled: "Schedule",
  hidden: "Hidden",
};

/**
 * The News & Events editor: one form for the four kinds. A competition's fields are its
 * `competitions` record, saved with the item in one call; its divisions and athletes come after
 * saving. A special class's own announcement is written by the special class - only whether it
 * shows can be changed here.
 */
export default function NewsItemDialog({
  open,
  item,
  initialTab = "details",
  onClose,
  onSaved,
  onDeleted,
}: {
  open: boolean;
  /** null = a new item. */
  item: NewsItem | null;
  /** A saved competition opens on its Athletes & results tab from Needs attention and the staff alert. */
  initialTab?: CompetitionTab;
  onClose: () => void;
  onSaved: (id: string) => Promise<unknown>;
  onDeleted: () => Promise<unknown>;
}) {
  const confirm = useConfirm();
  const { isAdmin } = useAuthContext();
  const [form, setForm] = useState<NewsForm>(() => emptyNewsForm());
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<CompetitionTab>("details");

  useEffect(() => {
    if (!open) return;
    setForm(item ? formFromItem(item) : emptyNewsForm());
  }, [open, item]);

  // Only a saved competition has athletes.
  const competitionId = item?.kind === "competition" ? item.competition_id : null;
  useEffect(() => {
    if (open) setTab(competitionId ? initialTab : "details");
  }, [open, competitionId, initialTab]);
  const onAthletes = !!competitionId && tab === "athletes";

  const candidatesQuery = useQuery({
    queryKey: NEWS_TAG_CANDIDATES_KEY,
    queryFn: fetchNewsTagCandidates,
    staleTime: 60_000,
    enabled: open && kindHasPage(form.kind) && !item?.special_class_id,
  });

  const set = <K extends keyof NewsForm>(key: K, value: NewsForm[K]) => setForm((f) => ({ ...f, [key]: value }));
  const setCompetition = <K extends keyof CompetitionForm>(key: K, value: CompetitionForm[K]) =>
    setForm((f) => ({ ...f, competition: { ...f.competition, [key]: value } }));

  const special = !!item?.special_class_id;
  const hasPage = kindHasPage(form.kind);
  // Members are told once, when the item is first published (notification_dispatch_log).
  const alreadyPublished = !!item && newsStatusMeta(item.status, item.publish_at).label === "Published";
  const candidatesById = useMemo(
    () => new Map((candidatesQuery.data ?? []).map((c) => [c.member_id, c])),
    [candidatesQuery.data],
  );
  const blockedTag = form.tags.map((t) => candidatesById.get(t.member_id)).find((c) => c?.refusal);

  const save = async () => {
    if (refusedOffline("Couldn't save the item")) return;
    const problem = special ? null : newsFormProblem(form);
    if (problem) {
      toast({ title: "Check the form", description: problem, variant: "destructive" });
      return;
    }
    if (blockedTag && (form.publish === "published" || form.publish === "scheduled")) {
      toast({ title: "Not published", description: `${blockedTag.refusal} Remove them first, or save it as a draft.`, variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const result = await saveNewsItem(item?.id ?? null, form, { specialClass: special });
      if (result.success === false) {
        showFailureToast({ title: "Couldn't save the item", error: result.cause ?? failureOf(result), unchanged: "Nothing was saved.", next: FAILURE_NEXT_FORM_KEPT });
        return;
      }
      toast({ title: item ? "Saved" : `${NEWS_KIND_LABEL[form.kind]} saved` });
      await onSaved(result.id);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!item) return;
    if (

      !(await confirm({
        title: `DELETE ${NEWS_KIND_LABEL[item.kind].toUpperCase()}`,
        description:
          item.kind === "competition"
            ? `Delete “${item.title}”? It leaves the website and the portal. The competition's record and its athletes are kept. This cannot be undone — choose Hidden to only take it down.`
            : `Delete “${item.title}”? This cannot be undone — choose Hidden to only take it down.`,
        confirmLabel: "Delete",
        destructive: true,
      }))
    )
      return;
    // After the question: the connection may have dropped while it was open.
    if (refusedOffline("Couldn't delete the item")) return;
    const result = await deleteNewsItem(item.id);
    if (result.success === false) {
      showFailureToast({ title: "Couldn't delete the item", error: result.cause ?? failureOf(result), unchanged: "Nothing was deleted." });
      return;
    }
    toast({ title: "Deleted" });
    await onDeleted();
  };

  const publishChoices: PublishChoice[] = item ? ["draft", "published", "scheduled", "hidden"] : ["draft", "published", "scheduled"];

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="flex max-h-[90vh] w-full max-w-3xl flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:rounded-3xl">
        <DialogHeader className="shrink-0 px-6 pb-4 pt-6">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">{item ? "EDIT" : "NEW"}</span>{" "}
            <span className="text-foreground">{NEWS_KIND_LABEL[form.kind].toUpperCase()}</span>
          </DialogTitle>
          {competitionId && <CompetitionTabs value={tab} onChange={setTab} />}
        </DialogHeader>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {onAthletes ? (
            <CompetitionAthletesPanel competitionId={competitionId} competitionApproval={item?.competition?.approval ?? "approved"} />
          ) : special ? (
            <div className="space-y-2 rounded-xl border border-border bg-card px-4 py-3" data-help="news-auto">
              <p className="text-sm font-semibold">{item?.title}</p>
              {item?.summary && <p className="text-sm text-muted-foreground">{item.summary}</p>}
              <p className="text-xs text-muted-foreground">
                Automatic — this announcement follows its special class in Schedule and leaves the bar when the class ends. Change its
                text in Schedule; here you can only hide it.
              </p>
            </div>
          ) : (
            <>
              <Field label="Kind" data-help="news-form-kind" hint={NEWS_KIND_HINT[form.kind]}>
                <div className={cn(SEGMENTED_GROUP_CLS, "h-auto min-h-10 w-full flex-wrap py-1")} role="group" aria-label="Kind">
                  {NEWS_KINDS.map((k) => (
                    <button
                      key={k}
                      type="button"
                      disabled={!!item && item.kind !== k}
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          kind: k,
                          in_bar: k === "announcement" ? true : f.in_bar,
                          send_notification: kindNotifies(k) ? f.send_notification : false,
                          is_important: kindNotifies(k) ? f.is_important : false,
                        }))
                      }
                      className={cn(
                        SEGMENTED_ITEM_CLS,
                        "flex-1 disabled:pointer-events-none disabled:opacity-40",
                        form.kind === k ? "bg-accent text-background" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {NEWS_KIND_LABEL[k]}
                    </button>
                  ))}
                </div>
              </Field>

              <Field
                label={form.kind === "announcement" ? "Text in the bar *" : "Title *"}
                data-help="news-form-title"
                hint={form.kind === "announcement" ? "Keep it short: the bar is one line." : undefined}
              >
                <Input value={form.title} maxLength={200} onChange={(e) => set("title", e.target.value)} className={FORM_INPUT_CLS} />
              </Field>

              <Field
                label={form.kind === "announcement" ? "Details" : "Summary"}
                data-help="news-form-summary"
                hint={
                  form.kind === "announcement"
                    ? "The message members get when you send it as a notification."
                    : "One or two sentences for the card and the notification."
                }
              >
                <Textarea value={form.summary} rows={3} maxLength={500} onChange={(e) => set("summary", e.target.value)} className={FORM_TEXTAREA_CLS} />
              </Field>

              {hasPage && (
                <div data-help="news-form-cover">
                  <PageImageUpload
                    label="Cover photo"
                    value={form.cover_image_url}
                    onChange={(url) => set("cover_image_url", url)}
                    spec="poster"
                    folder="news"
                    keepFileOnRemove
                  />
                </div>
              )}

              {form.kind === "event" && <EventFields form={form} set={set} />}
              {form.kind === "competition" && <CompetitionFields value={form.competition} titlePlaceholder={form.title} setCompetition={setCompetition} />}

              {hasPage && (
                <div className="space-y-1.5" data-help="news-form-body">
                  <Label className={cn(FORM_LABEL_CLS, "block")}>{form.kind === "competition" ? "Description" : "Text"}</Label>
                  <Suspense fallback={<div className="h-56 animate-pulse rounded-xl bg-muted/40" />}>
                    <RichTextEditor
                      value={form.body}
                      onChange={(html) => set("body", html)}
                      label={`${NEWS_KIND_LABEL[form.kind]} text`}
                      imageFolder="news"
                    />
                  </Suspense>
                </div>
              )}

              <Field label="Who is it for" data-help="news-form-audience" hint={NEWS_AUDIENCE_HINT[form.audience]}>
                <div className={cn(SEGMENTED_GROUP_CLS, "w-full sm:w-auto")} role="group" aria-label="Who is it for">
                  {NEWS_AUDIENCES.map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => set("audience", a)}
                      className={cn(
                        SEGMENTED_ITEM_CLS,
                        "flex-1 sm:flex-none",
                        form.audience === a ? "bg-accent text-background" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {NEWS_AUDIENCE_LABEL[a]}
                    </button>
                  ))}
                </div>
              </Field>

              {hasPage && (
                <PeoplePicker
                  form={form}
                  setTags={(tags) => set("tags", tags)}
                  query={candidatesQuery}
                  candidatesById={candidatesById}
                />
              )}

              <BarFields form={form} set={set} />

              {kindNotifies(form.kind) && (
                <div className="space-y-2.5" data-help="news-form-notify">
                  <Label className={cn(FORM_LABEL_CLS, "block")}>Notifications</Label>
                  <CheckRow
                    checked={form.send_notification || form.is_important}
                    disabled={alreadyPublished || form.is_important}
                    onChange={(v) => set("send_notification", v)}
                    title={form.kind === "announcement" ? "Send as notification" : "Send to members"}
                    hint="Bell, Notifications page and push, under News & events (members can switch that off)."
                  />
                  <CheckRow
                    checked={form.is_important}
                    disabled={alreadyPublished}
                    onChange={(v) => set("is_important", v)}
                    title="Important"
                    hint="Also opens the important-update pop-up, and reaches members who switched News & events off."
                  />
                  <p className="text-xs text-muted-foreground">
                    {alreadyPublished
                      ? "Already published: members were told then, if these were ticked. They are told once."
                      : "Sent once, when it is published (a scheduled one at its time)."}
                  </p>
                </div>
              )}
            </>
          )}

          {!onAthletes && (
            <>
              <Field label="Publishing" data-help="news-form-publish" hint={publishHint(form.publish)}>
                <div className={cn(SEGMENTED_GROUP_CLS, "h-auto min-h-10 w-full flex-wrap py-1 sm:w-auto")} role="group" aria-label="Publishing">
                  {(special ? (["published", "hidden"] as PublishChoice[]) : publishChoices).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => set("publish", p)}
                      className={cn(
                        SEGMENTED_ITEM_CLS,
                        "flex-1 sm:flex-none",
                        form.publish === p ? "bg-accent text-background" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {special && p === "published" ? "Shown" : PUBLISH_LABEL[p]}
                    </button>
                  ))}
                </div>
                {form.publish === "scheduled" && (
                  <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <ThemedDatePicker
                      value={form.publish_date}
                      onChange={(v) => set("publish_date", v)}
                      minDate={todayJakartaYmd()}
                      placeholder="Publish on"
                      ariaLabel="Publish on"
                      className="h-10"
                    />
                    <ThemedTimePicker value={form.publish_time} onChange={(v) => set("publish_time", v)} placeholder="Time" />
                  </div>
                )}
              </Field>
    
              {!special && blockedTag && (
                <p className="rounded-xl border border-border bg-card px-4 py-3 text-sm" data-help-private>
                  <span className="font-semibold">Cannot be published yet: </span>
                  {blockedTag.refusal} Remove them from Featured people first.
                </p>
              )}
            </>
          )}
        </div>

        <DialogFooter className="flex shrink-0 flex-row items-center justify-between gap-2 border-t border-border/60 px-6 py-4">
          {onAthletes ? (
            <>
              <span className="text-xs text-muted-foreground">Every change here is saved at once.</span>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-accent/50"
              >
                Close
              </button>
            </>
          ) : (
            <>
              {item && isAdmin ? (
                <button
                  type="button"
                  data-help="news-delete"
                  onClick={() => void remove()}
                  className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-destructive transition-colors hover:bg-destructive/10"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-accent/50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-help="news-save"
                  onClick={() => void save()}
                  disabled={saving}
                  className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90 disabled:pointer-events-none disabled:opacity-50"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Save
                </button>
              </div>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export type CompetitionTab = "details" | "athletes";

/** A saved competition's two tabs - a segmented control, as tabs inside a dialog are. */
export function CompetitionTabs({ value, onChange }: { value: CompetitionTab; onChange: (tab: CompetitionTab) => void }) {
  const tabs: { value: CompetitionTab; label: string; help: string }[] = [
    { value: "details", label: "Details", help: "competition-tab-details" },
    { value: "athletes", label: "Athletes & results", help: "competition-tab-athletes" },
  ];
  return (
    <div className={cn(SEGMENTED_GROUP_CLS, "mt-3 w-full sm:w-auto")} role="tablist" aria-label="Competition" data-help="competition-tabs">
      {tabs.map(({ value: t, label, help }) => (
        <button
          key={t}
          type="button"
          role="tab"
          aria-selected={value === t}
          data-help={help}
          onClick={() => onChange(t)}
          className={cn(SEGMENTED_ITEM_CLS, "flex-1 sm:flex-none", value === t ? "bg-accent text-background" : "text-muted-foreground hover:text-foreground")}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function publishHint(p: PublishChoice): string {
  if (p === "draft") return "Only staff see a draft.";
  if (p === "published") return "Live as soon as you save.";
  if (p === "scheduled") return "Goes live by itself at this time (WIB).";
  return "Taken off the website and the portal; kept here.";
}

function Field({ label, hint, children, ...rest }: { label: string; hint?: string; children: ReactNode; "data-help"?: string }) {
  return (
    <div className="space-y-1.5" data-help={rest["data-help"]}>
      <Label className={cn(FORM_LABEL_CLS, "block")}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function CheckRow({
  checked,
  disabled,
  onChange,
  title,
  hint,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
  title: string;
  hint: string;
}) {
  return (
    <label className={cn("flex items-start gap-3 rounded-xl border border-border bg-card px-4 py-3", disabled ? "opacity-60" : "cursor-pointer")}>
      <Checkbox checked={checked} disabled={disabled} onCheckedChange={(v) => onChange(v === true)} className="mt-0.5" />
      <span>
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
    </label>
  );
}

type SetField = <K extends keyof NewsForm>(key: K, value: NewsForm[K]) => void;

function EventFields({ form, set }: { form: NewsForm; set: SetField }) {
  return (
    <div className="space-y-4 rounded-xl border border-border/60 p-4" data-help="news-form-event">
      <p className={FORM_LABEL_CLS}>Event</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Date *">
          <ThemedDatePicker value={form.starts_date} onChange={(v) => set("starts_date", v)} placeholder="Pick a date" ariaLabel="Event date" className="h-10" />
        </Field>
        <Field label="Starts at">
          <ThemedTimePicker value={form.starts_time} onChange={(v) => set("starts_time", v)} placeholder="Time" />
        </Field>
        <Field label="Ends on" hint="Leave empty for a one-day event.">
          <ThemedDatePicker
            value={form.ends_date}
            onChange={(v) => set("ends_date", v)}
            minDate={form.starts_date || undefined}
            placeholder="Same day"
            ariaLabel="Event end date"
            className="h-10"
          />
        </Field>
        <Field label="Ends at">
          <ThemedTimePicker value={form.ends_time} onChange={(v) => set("ends_time", v)} placeholder="Time" />
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Venue">
          <Input value={form.venue} maxLength={200} onChange={(e) => set("venue", e.target.value)} className={FORM_INPUT_CLS} />
        </Field>
        <Field label="Link (optional)" hint="e.g. a sign-up form or a ticket page.">
          <Input value={form.external_url} placeholder="https://" onChange={(e) => set("external_url", e.target.value)} className={FORM_INPUT_CLS} />
        </Field>
      </div>
    </div>
  );
}

/** The competition record's fields - in the item editor, and alone for a competition with no item. */
export function CompetitionFields({
  value: c,
  titlePlaceholder,
  setCompetition,
}: {
  value: CompetitionForm;
  /** In the item editor: the item's title, used when the name is left empty. */
  titlePlaceholder?: string;
  setCompetition: <K extends keyof CompetitionForm>(key: K, value: CompetitionForm[K]) => void;
}) {
  const inEditor = titlePlaceholder !== undefined;
  return (
    <div className="space-y-4 rounded-xl border border-border/60 p-4" data-help="news-form-competition">
      <p className={FORM_LABEL_CLS}>Competition</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={inEditor ? "Competition name" : "Competition name *"} hint={inEditor ? "Leave empty to use the title." : undefined}>
          <Input value={c.name} maxLength={160} placeholder={titlePlaceholder} onChange={(e) => setCompetition("name", e.target.value)} className={FORM_INPUT_CLS} />
        </Field>
        <Field label="Organiser" hint="IBJJF, JJIF, PJJI, a local league…">
          <Input value={c.organiser} maxLength={120} onChange={(e) => setCompetition("organiser", e.target.value)} className={FORM_INPUT_CLS} />
        </Field>
        <Field label="Level">
          <Select value={c.level || "none"} onValueChange={(v) => setCompetition("level", v === "none" ? "" : (v as CompetitionForm["level"]))}>
            <SelectTrigger className={FORM_SELECT_TRIGGER_CLS} aria-label="Level">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Not set</SelectItem>
              {COMPETITION_LEVELS.map((l) => (
                <SelectItem key={l} value={l}>
                  {COMPETITION_LEVEL_LABEL[l]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Fee" hint="As the organiser writes it, e.g. “Rp 450.000 per division”.">
          <Input value={c.fee_text} maxLength={200} onChange={(e) => setCompetition("fee_text", e.target.value)} className={FORM_INPUT_CLS} />
        </Field>
        <Field label="First day *">
          <ThemedDatePicker value={c.starts_on} onChange={(v) => setCompetition("starts_on", v)} placeholder="Pick a date" ariaLabel="First day" className="h-10" />
        </Field>
        <Field label="Last day" hint="Leave empty for a one-day competition.">
          <ThemedDatePicker
            value={c.ends_on}
            onChange={(v) => setCompetition("ends_on", v)}
            minDate={c.starts_on || undefined}
            placeholder="Same day"
            ariaLabel="Last day"
            className="h-10"
          />
        </Field>
        <Field label="Venue">
          <Input value={c.venue} maxLength={200} onChange={(e) => setCompetition("venue", e.target.value)} className={FORM_INPUT_CLS} />
        </Field>
        <Field label="City">
          <Input value={c.city} maxLength={120} onChange={(e) => setCompetition("city", e.target.value)} className={FORM_INPUT_CLS} />
        </Field>
        <Field label="Registration link" hint="Members register and pay on the organiser's site.">
          <Input value={c.registration_url} placeholder="https://" onChange={(e) => setCompetition("registration_url", e.target.value)} className={FORM_INPUT_CLS} />
        </Field>
        <Field label="Registration deadline">
          <ThemedDatePicker
            value={c.registration_deadline}
            onChange={(v) => setCompetition("registration_deadline", v)}
            placeholder="Pick a date"
            ariaLabel="Registration deadline"
            className="h-10"
          />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Rules / info link">
            <Input value={c.rules_url} placeholder="https://" onChange={(e) => setCompetition("rules_url", e.target.value)} className={FORM_INPUT_CLS} />
          </Field>
        </div>
      </div>
    </div>
  );
}

function BarFields({ form, set }: { form: NewsForm; set: SetField }) {
  const always = form.kind === "announcement";
  return (
    <div className="space-y-3" data-help="news-form-bar">
      {always ? (
        <Label className={cn(FORM_LABEL_CLS, "block")}>Announcement bar</Label>
      ) : (
        <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-border bg-card px-4 py-3">
          <Switch checked={form.in_bar} onCheckedChange={(v) => set("in_bar", v)} />
          <span>
            <span className="block text-sm font-semibold">Show in the announcement bar</span>
            <span className="block text-xs text-muted-foreground">The bar at the top of the website and the portal; a click opens this item.</span>
          </span>
        </label>
      )}
      {(always || form.in_bar) && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="From" hint="Empty = from when it is published.">
            <ThemedDatePicker value={form.bar_from} onChange={(v) => set("bar_from", v)} placeholder="Published" ariaLabel="Bar from" className="h-10" />
          </Field>
          <Field label="Until (that whole day)" hint="Empty = until you take it down.">
            <ThemedDatePicker
              value={form.bar_until}
              onChange={(v) => set("bar_until", v)}
              minDate={form.bar_from || undefined}
              placeholder="No end"
              ariaLabel="Bar until"
              className="h-10"
            />
          </Field>
          <Field label="Label" hint="Optional, e.g. Info. “Urgent” makes the bar red, as Important does.">
            <Input value={form.bar_label} maxLength={40} onChange={(e) => set("bar_label", e.target.value)} className={FORM_INPUT_CLS} />
          </Field>
          <Field label="Order" hint="With several in the bar, the highest number shows first.">
            <Input
              type="number"
              value={form.bar_order}
              onChange={(e) => set("bar_order", Number(e.target.value))}
              className={FORM_INPUT_CLS}
            />
          </Field>
        </div>
      )}
    </div>
  );
}

function PeoplePicker({
  form,
  setTags,
  query,
  candidatesById,
}: {
  form: NewsForm;
  setTags: (tags: NewsForm["tags"]) => void;
  query: UseQueryResult<NewsTagCandidate[]>;
  candidatesById: Map<string, NewsTagCandidate>;
}) {
  const [search, setSearch] = useState("");
  const chosen = new Set(form.tags.map((t) => t.member_id));
  const q = search.trim().toLowerCase();
  const matches = q
    ? (query.data ?? []).filter((c) => !chosen.has(c.member_id) && c.full_name.toLowerCase().includes(q)).slice(0, 8)
    : [];

  return (
    <div className="space-y-2" data-help="news-form-people">
      <Label className={cn(FORM_LABEL_CLS, "block")}>Featured people</Label>
      <p className="text-xs text-muted-foreground">
        Tag the people in the photos or the text. Someone who switched off photo consent cannot be tagged. On a Public item an adult
        is named “Budi S.” and a child is never named; untick Name to leave someone unnamed.
      </p>
      {loadFailed(query) ? (
        <AdminLoadFailed title="Couldn't load the people to tag" queries={[query]} />
      ) : (
        <>
          {form.tags.length > 0 && (
            <ul className="space-y-1.5">
              {form.tags.map((t) => {
                const c = candidatesById.get(t.member_id);
                return (
                  <li key={t.member_id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card px-3 py-2">
                    <span className="text-sm font-semibold" data-help-private>
                      {c?.full_name ?? "…"}
                    </span>
                    {c?.is_coach && <CoachChip />}
                    {c?.is_child && <span className="text-xs text-muted-foreground">Child</span>}
                    {c?.refusal && (
                      <span className="w-full text-xs text-destructive" data-help-private>
                        {c.refusal}
                      </span>
                    )}
                    <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
                      <Checkbox
                        checked={t.show_name}
                        onCheckedChange={(v) =>
                          setTags(form.tags.map((x) => (x.member_id === t.member_id ? { ...x, show_name: v === true } : x)))
                        }
                      />
                      Name
                    </label>
                    <button
                      type="button"
                      onClick={() => setTags(form.tags.filter((x) => x.member_id !== t.member_id))}
                      className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                      aria-label="Remove"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder={query.isPending ? "Loading people…" : "Search a member, child or coach…"}
              value={search}
              disabled={query.isPending}
              onChange={(e) => setSearch(e.target.value)}
              className={cn(FORM_INPUT_CLS, "pl-9")}
            />
          </div>
          {q && (
            <ul className="space-y-1">
              {matches.length === 0 && <li className="px-3 py-2 text-xs text-muted-foreground">No one matches.</li>}
              {matches.map((c) => (
                <li key={c.member_id}>
                  <button
                    type="button"
                    disabled={!!c.refusal}
                    onClick={() => {
                      setTags([...form.tags, { member_id: c.member_id, show_name: true }]);
                      setSearch("");
                    }}
                    className="flex w-full flex-wrap items-center gap-x-3 gap-y-0.5 rounded-xl border border-transparent px-3 py-2 text-left transition-colors hover:bg-muted/30 disabled:cursor-default disabled:opacity-60 disabled:hover:bg-transparent"
                  >
                    <span className="text-sm font-semibold" data-help-private>
                      {c.full_name}
                    </span>
                    {c.is_coach && <CoachChip />}
                    {c.is_child && <span className="text-xs text-muted-foreground">Child</span>}
                    {c.refusal && (
                      <span className="w-full text-xs text-muted-foreground" data-help-private>
                        {c.refusal}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
