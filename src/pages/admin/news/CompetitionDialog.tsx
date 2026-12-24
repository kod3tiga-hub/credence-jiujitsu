import { useEffect, useState } from "react";
import { Check, Loader2, Save, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusChip } from "@/components/shared/StatusChip";
import { useConfirm } from "@/components/shared/ConfirmDialogProvider";
import { FAILURE_NEXT_FORM_KEPT, refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import { useAuthContext } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";
import { approvalMeta, originLabel } from "@/lib/competitions";
import { failureOf } from "@/lib/failureMessage";
import { formatDate } from "@/lib/format";
import { FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { COMPETITION_LEVELS, type CompetitionForm, type CompetitionLevel } from "@/lib/newsItems";
import { cn } from "@/lib/utils";
import {
  deleteCompetition,
  reviewCompetition,
  saveCompetition,
  type CompetitionListRow,
} from "@/services/news/competitionAdminService";
import CompetitionAthletesPanel from "@/pages/admin/news/CompetitionAthletesPanel";
import { CompetitionFields, CompetitionTabs, type CompetitionTab } from "@/pages/admin/news/NewsItemDialog";

const LINK = /^https?:\/\/\S+$/i;

function formFrom(c: CompetitionListRow): CompetitionForm {
  return {
    name: c.name,
    organiser: c.organiser ?? "",
    level: (COMPETITION_LEVELS as readonly string[]).includes(c.level ?? "") ? (c.level as CompetitionLevel) : "",
    starts_on: c.starts_on ?? "",
    ends_on: c.ends_on ?? "",
    venue: c.venue ?? "",
    city: c.city ?? "",
    registration_url: c.registration_url ?? "",
    registration_deadline: c.registration_deadline ?? "",
    fee_text: c.fee_text ?? "",
    rules_url: c.rules_url ?? "",
  };
}

function problemWith(f: CompetitionForm): string | null {
  if (f.name.trim().length < 2) return "Type the competition's name";
  if (!f.starts_on) return "Pick the competition's first day";
  if (f.ends_on && f.ends_on < f.starts_on) return "The competition ends before it starts";
  if ([f.registration_url, f.rules_url].some((v) => v.trim() && !LINK.test(v.trim()))) return "A link must start with http:// or https://";
  return null;
}

const orNull = (v: string) => (v.trim() ? v.trim() : null);

/**
 * A competition with no News & Events item - one a member added, waiting for
 * approval or approved as competition data only. The admin approves it, or merges it into the same
 * tournament already on the list (its divisions and athletes move over); then its details and athletes
 * are kept like any other competition's. Delete is admin only, and only while nobody is entered.
 */
export default function CompetitionDialog({
  open,
  competition,
  mergeTargets,
  initialTab = "details",
  onClose,
  onChanged,
}: {
  open: boolean;
  competition: CompetitionListRow | null;
  /** Approved competitions it may be merged into. */
  mergeTargets: CompetitionListRow[];
  initialTab?: CompetitionTab;
  onClose: () => void;
  onChanged: () => Promise<unknown>;
}) {
  const confirm = useConfirm();
  const { isAdmin } = useAuthContext();
  const [form, setForm] = useState<CompetitionForm | null>(null);
  const [tab, setTab] = useState<CompetitionTab>("details");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !competition) return;
    setForm(formFrom(competition));
    setTab(initialTab);
  }, [open, competition, initialTab]);

  if (!competition || !form) return null;
  const pending = competition.approval === "pending";
  const approval = approvalMeta(competition.approval);
  const athletes = competition.entries[0]?.count ?? 0;
  const targets = mergeTargets.filter((t) => t.id !== competition.id && t.approval === "approved");

  const run = async (title: string, action: () => Promise<{ success: boolean; error?: string; cause?: unknown }>, done: string, opts: { close?: boolean; formKept?: boolean } = {}) => {
    if (refusedOffline(title)) return;
    setBusy(true);
    try {
      const r = await action();
      if (r.success === false) {
        showFailureToast({
          title,
          error: r.cause ?? failureOf(r as { success: false; error: string }),
          unchanged: "Nothing was saved.",
          ...(opts.formKept ? { next: FAILURE_NEXT_FORM_KEPT } : {}),
        });
        return;
      }
      toast({ title: done });
      await onChanged();
      if (opts.close) onClose();
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    const problem = problemWith(form);
    if (problem) {
      toast({ title: "Check the form", description: problem, variant: "destructive" });
      return;
    }
    void run(
      "Couldn't save the competition",
      () =>
        saveCompetition(competition.id, {
          name: form.name.trim(),
          organiser: orNull(form.organiser),
          level: form.level || null,
          starts_on: form.starts_on,
          ends_on: form.ends_on || null,
          venue: orNull(form.venue),
          city: orNull(form.city),
          registration_url: orNull(form.registration_url),
          registration_deadline: form.registration_deadline || null,
          fee_text: orNull(form.fee_text),
          rules_url: orNull(form.rules_url),
        }),
      "Competition saved",
      { formKept: true },
    );
  };

  const merge = async (targetId: string) => {
    const target = targets.find((t) => t.id === targetId);
    if (!target) return;
    if (
      !(await confirm({
        title: "MERGE COMPETITION",
        description: `Merge “${competition.name}” into “${target.name}” (${formatDate(target.starts_on)})? Its divisions and athletes move over; this one is kept only as history. This cannot be undone.`,
        confirmLabel: "Merge",
      }))
    )
      return;
    await run("Couldn't merge the competition", () => reviewCompetition(competition.id, "merge", target.id), "Merged — its athletes moved over", { close: true });
  };

  const remove = async () => {
    if (
      !(await confirm({
        title: "DELETE COMPETITION",
        description: `Delete “${competition.name}” and its divisions? This cannot be undone.`,
        confirmLabel: "Delete",
        destructive: true,
      }))
    )
      return;
    await run("Couldn't delete the competition", () => deleteCompetition(competition.id), "Competition deleted", { close: true });
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="flex max-h-[90vh] w-full max-w-3xl flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:rounded-3xl">
        <DialogHeader className="shrink-0 px-6 pb-4 pt-6">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">COMPETITION</span> <span className="text-foreground">RECORD</span>
          </DialogTitle>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <StatusChip tone={approval.tone}>{approval.label}</StatusChip>
            <span>{originLabel(competition.origin)}</span>
            <span>· No page on the website — competition data only.</span>
          </div>
          <CompetitionTabs value={tab} onChange={setTab} />
        </DialogHeader>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {pending && (
            <div className="space-y-3 rounded-xl border border-border bg-card p-4" data-help="competition-review">
              <p className="text-sm">
                <span className="font-semibold">A member added this competition.</span>{" "}
                <span className="text-muted-foreground">
                  If the same tournament is already on the list, merge it there so its athletes join one record. Otherwise check the
                  details and approve it.
                </span>
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-help="competition-approve"
                  disabled={busy}
                  onClick={() => void run("Couldn't approve the competition", () => reviewCompetition(competition.id, "approve"), "Competition approved")}
                  className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90 disabled:pointer-events-none disabled:opacity-50"
                >
                  <Check className="h-4 w-4" />
                  Approve
                </button>
                <div className="w-full sm:w-72" data-help="competition-merge">
                  <Select value="" onValueChange={(v) => void merge(v)} disabled={busy || targets.length === 0}>
                    <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "h-10")} aria-label="Merge into">
                      <SelectValue placeholder={targets.length ? "Merge into…" : "Nothing to merge into"} />
                    </SelectTrigger>
                    <SelectContent>
                      {targets.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.name} · {formatDate(t.starts_on)}
                          {t.city ? ` · ${t.city}` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          )}

          {tab === "athletes" ? (
            <CompetitionAthletesPanel competitionId={competition.id} competitionApproval={competition.approval} />
          ) : (
            <CompetitionFields value={form} setCompetition={(k, v) => setForm((f) => (f ? { ...f, [k]: v } : f))} />
          )}
        </div>

        <DialogFooter className="flex shrink-0 flex-row items-center justify-between gap-2 border-t border-border/60 px-6 py-4">
          {isAdmin && tab === "details" && athletes === 0 ? (
            <button
              type="button"
              data-help="competition-delete"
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
              {tab === "details" ? "Cancel" : "Close"}
            </button>
            {tab === "details" && (
              <button
                type="button"
                data-help="competition-save"
                onClick={save}
                disabled={busy}
                className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90 disabled:pointer-events-none disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save
              </button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
