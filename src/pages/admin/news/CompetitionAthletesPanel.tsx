import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ExternalLink, Loader2, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AdminLoadFailed, AdminLoading } from "@/components/admin/AdminLoadState";
import { ProofMiniThumb } from "@/components/admin/memberships/ProofMiniThumb";
import { CoachChip } from "@/components/shared/CoachChip";
import { RecordLink } from "@/components/admin/RecordLink";
import { useCoachIdByAccount } from "@/hooks/useCoachIdLookup";
import { ImageLightbox } from "@/components/shared/ImageLightbox";
import { StatusChip } from "@/components/shared/StatusChip";
import { useConfirm } from "@/components/shared/ConfirmDialogProvider";
import { refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import { useAuthContext } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";
import {
  COMPETITION_RESULTS,
  DIVISION_BELTS,
  DIVISION_FORMATS,
  DIVISION_FORMAT_LABEL,
  RESULT_LABEL,
  approvalMeta,
  athleteRecordTarget,
  divisionBeltLabel,
  divisionFormProblem,
  divisionLabel,
  emptyDivisionForm,
  entryStatusMeta,
  groupEntriesByDivision,
  isCompetitionResult,
  resultMeta,
  type CompetitionDivision,
  type CompetitionEntryRow,
  type CompetitionResult,
  type DivisionBelt,
  type DivisionForm,
} from "@/lib/competitions";
import { failureOf } from "@/lib/failureMessage";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS, SEGMENTED_GROUP_CLS, SEGMENTED_ITEM_CLS } from "@/lib/formStyles";
import { proofPreviewKind } from "@/lib/paymentProof";
import { loadFailed } from "@/lib/recoveryHelp";
import { cn } from "@/lib/utils";
import {
  COMPETITIONS_KEY,
  addAthlete,
  competitionDivisionsKey,
  competitionEntriesKey,
  decideEntry,
  deleteDivision,
  fetchCompetitionDivisions,
  fetchCompetitionEntries,
  removeEntry,
  reviewDivision,
  saveDivision,
  setResult,
} from "@/services/news/competitionAdminService";
import { NEWS_ATTENTION_KEY, NEWS_TAG_CANDIDATES_KEY, fetchNewsTagCandidates } from "@/services/news/newsAdminService";
import ResultsArticleButton from "@/pages/admin/news/ResultsArticleButton";

const SMALL_BTN = "flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold transition-colors hover:border-accent/50 disabled:pointer-events-none disabled:opacity-50";
const ACCENT_BTN = "flex items-center gap-1.5 rounded-lg bg-accent px-2.5 py-1.5 text-xs font-semibold text-background transition-colors hover:bg-accent/90 disabled:pointer-events-none disabled:opacity-50";
const ICON_BTN = "rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive";

/**
 * A competition's **Athletes & results** tab: its divisions, and its
 * athletes grouped by division - confirm or decline a member's claim, add an athlete directly, enter
 * or confirm a result with its proof. A member-added division waits until it is approved or merged.
 * Removing an athlete or deleting a division is admin only (the database says so to anyone else).
 */
export default function CompetitionAthletesPanel({ competitionId, competitionApproval }: { competitionId: string; competitionApproval: string }) {
  const queryClient = useQueryClient();
  const { isAdmin } = useAuthContext();
  const divisionsQuery = useQuery({
    queryKey: competitionDivisionsKey(competitionId),
    queryFn: () => fetchCompetitionDivisions(competitionId),
    staleTime: 0,
  });
  const entriesQuery = useQuery({
    queryKey: competitionEntriesKey(competitionId),
    queryFn: () => fetchCompetitionEntries(competitionId),
    staleTime: 0,
  });
  const divisions = useMemo(() => divisionsQuery.data ?? [], [divisionsQuery.data]);
  const entries = useMemo(() => entriesQuery.data ?? [], [entriesQuery.data]);
  const { groups, stray } = useMemo(() => groupEntriesByDivision(divisions, entries), [divisions, entries]);
  const approvedDivisions = groups.map((g) => g.division).filter((d) => d.approval === "approved");
  const pendingCompetition = competitionApproval === "pending";

  /** Everything that shows these athletes: this tab, the lists, Needs attention, the record, profiles. */
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: competitionDivisionsKey(competitionId) }),
      queryClient.invalidateQueries({ queryKey: ["admin", "competition-entries"] }),
      queryClient.invalidateQueries({ queryKey: ["admin", "member-competitions"] }),
      queryClient.invalidateQueries({ queryKey: COMPETITIONS_KEY }),
      queryClient.invalidateQueries({ queryKey: NEWS_ATTENTION_KEY }),
    ]);

  if (loadFailed(divisionsQuery, entriesQuery)) {
    return <AdminLoadFailed title="Couldn't load the athletes" queries={[divisionsQuery, entriesQuery]} />;
  }
  if (divisionsQuery.isPending || entriesQuery.isPending) return <AdminLoading preset="rows" slow />;

  return (
    <div className="space-y-6">
      {pendingCompetition && (
        <p className="rounded-xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
          A member added this competition. Approve it, or merge it into the one already on the list, before confirming its athletes.
        </p>
      )}

      <DivisionsSection competitionId={competitionId} groups={groups} approved={approvedDivisions} isAdmin={isAdmin} onChanged={refresh} />

      <section className="space-y-3" data-help="competition-athletes">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className={FORM_LABEL_CLS}>Athletes</p>
          <div className="flex flex-wrap items-center gap-2">
            <ResultsArticleButton competitionId={competitionId} entries={entries} />
            <AddAthlete
              competitionId={competitionId}
              divisions={approvedDivisions}
              entries={entries}
              disabled={pendingCompetition || approvedDivisions.length === 0}
              onChanged={refresh}
            />
          </div>
        </div>
        {approvedDivisions.length === 0 && !pendingCompetition && (
          <p className="text-xs text-muted-foreground">Add a division first: every athlete is entered in one.</p>
        )}
        {entries.length === 0 ? (
          <p className="rounded-xl bg-muted/30 p-6 text-center text-sm text-muted-foreground">
            No athletes yet. Members say they compete from the portal; you can also add them here.
          </p>
        ) : (
          <div className="space-y-4">
            {groups
              .filter((g) => g.entries.length > 0)
              .map((g) => (
                <DivisionGroup key={g.division.id} title={divisionLabel(g.division)} entries={g.entries} isAdmin={isAdmin} onChanged={refresh} />
              ))}
            {stray.length > 0 && <DivisionGroup title="Division no longer listed" entries={stray} isAdmin={isAdmin} onChanged={refresh} />}
          </div>
        )}
      </section>
    </div>
  );
}

// Divisions

function DivisionsSection({
  competitionId,
  groups,
  approved,
  isAdmin,
  onChanged,
}: {
  competitionId: string;
  groups: { division: CompetitionDivision; entries: CompetitionEntryRow[] }[];
  approved: CompetitionDivision[];
  isAdmin: boolean;
  onChanged: () => Promise<unknown>;
}) {
  const confirm = useConfirm();
  const [editing, setEditing] = useState<string | "new" | null>(null);

  const remove = async (d: CompetitionDivision) => {
    if (!(await confirm({ title: "DELETE DIVISION", description: `Delete “${divisionLabel(d)}”?`, confirmLabel: "Delete", destructive: true }))) return;
    if (refusedOffline("Couldn't delete the division")) return;
    const result = await deleteDivision(d.id);
    if (result.success === false) {
      showFailureToast({ title: "Couldn't delete the division", error: result.cause ?? failureOf(result), unchanged: "Nothing was deleted." });
      return;
    }
    toast({ title: "Division deleted" });
    await onChanged();
  };

  const review = async (d: CompetitionDivision, action: "approve" | "merge", mergeInto?: string) => {
    const title = action === "merge" ? "Couldn't merge the division" : "Couldn't approve the division";
    if (refusedOffline(title)) return;
    const result = await reviewDivision(d.id, action, mergeInto);
    if (result.success === false) {
      showFailureToast({ title, error: result.cause ?? failureOf(result), unchanged: "Nothing was saved." });
      return;
    }
    toast({ title: action === "merge" ? "Division merged — its athletes moved over" : "Division approved" });
    await onChanged();
  };

  return (
    <section className="space-y-3" data-help="competition-divisions">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={FORM_LABEL_CLS}>Divisions</p>
        {editing !== "new" && (
          <button type="button" data-help="competition-division-add" onClick={() => setEditing("new")} className={SMALL_BTN}>
            <Plus className="h-3.5 w-3.5" />
            Add division
          </button>
        )}
      </div>
      {editing === "new" && (
        <DivisionEditor competitionId={competitionId} division={null} onDone={() => setEditing(null)} onChanged={onChanged} />
      )}
      {groups.length === 0 && editing !== "new" ? (
        <p className="text-xs text-muted-foreground">
          No divisions yet. Add them as the organiser lists them: Gi or No-Gi, belt, age group and weight class (Absolute is a weight class).
        </p>
      ) : (
        <ul className="space-y-1.5">
          {groups.map(({ division: d, entries }) =>
            editing === d.id ? (
              <li key={d.id}>
                <DivisionEditor competitionId={competitionId} division={d} onDone={() => setEditing(null)} onChanged={onChanged} />
              </li>
            ) : (
              <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-card px-3 py-2">
                <span className="text-sm font-semibold">{divisionLabel(d)}</span>
                <span className="text-xs text-muted-foreground">
                  {entries.length} {entries.length === 1 ? "athlete" : "athletes"}
                </span>
                {d.approval === "pending" && <StatusChip tone={approvalMeta(d.approval).tone}>Added by a member</StatusChip>}
                <div className="ml-auto flex flex-wrap items-center gap-1.5">
                  {d.approval === "pending" && (
                    <DivisionReview division={d} targets={approved.filter((t) => t.id !== d.id)} onReview={review} />
                  )}
                  <button type="button" onClick={() => setEditing(d.id)} className={SMALL_BTN} aria-label="Edit division">
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  {isAdmin && (
                    <button type="button" onClick={() => void remove(d)} className={ICON_BTN} aria-label="Delete division">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  );
}

function DivisionReview({
  division,
  targets,
  onReview,
}: {
  division: CompetitionDivision;
  targets: CompetitionDivision[];
  onReview: (d: CompetitionDivision, action: "approve" | "merge", mergeInto?: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const run = async (action: "approve" | "merge", mergeInto?: string) => {
    setBusy(true);
    try {
      await onReview(division, action, mergeInto);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" data-help="competition-division-approve" disabled={busy} onClick={() => void run("approve")} className={ACCENT_BTN}>
        <Check className="h-3.5 w-3.5" />
        Approve
      </button>
      {targets.length > 0 && (
        <div className="w-44" data-help="competition-division-merge">
          <Select value="" onValueChange={(v) => void run("merge", v)} disabled={busy}>
            <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "h-8 text-xs")} aria-label="Merge into">
              <SelectValue placeholder="Merge into…" />
            </SelectTrigger>
            <SelectContent>
              {targets.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {divisionLabel(t)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </>
  );
}

function DivisionEditor({
  competitionId,
  division,
  onDone,
  onChanged,
}: {
  competitionId: string;
  division: CompetitionDivision | null;
  onDone: () => void;
  onChanged: () => Promise<unknown>;
}) {
  const [form, setForm] = useState<DivisionForm>(() =>
    division
      ? {
          format: division.format === "nogi" ? "nogi" : "gi",
          belt: (DIVISION_BELTS as string[]).includes(division.belt) ? (division.belt as DivisionBelt) : "any",
          age_group: division.age_group,
          weight_class: division.weight_class,
        }
      : emptyDivisionForm(),
  );
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof DivisionForm>(k: K, v: DivisionForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    if (refusedOffline("Couldn't save the division")) return;
    const problem = divisionFormProblem(form);
    if (problem) {
      toast({ title: "Check the division", description: problem, variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const result = await saveDivision(division?.id ?? null, competitionId, form);
      if (result.success === false) {
        showFailureToast({ title: "Couldn't save the division", error: result.cause ?? failureOf(result), unchanged: "Nothing was saved." });
        return;
      }
      toast({ title: division ? "Division saved" : "Division added" });
      await onChanged();
      if (division) onDone();
      else setForm((f) => ({ ...f, weight_class: "" }));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-accent/40 bg-card p-3" data-help="competition-division-form">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label className={cn(FORM_LABEL_CLS, "block")}>Gi / No-Gi</Label>
          <div className={cn(SEGMENTED_GROUP_CLS, "w-full")} role="group" aria-label="Gi or No-Gi">
            {DIVISION_FORMATS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => set("format", f)}
                className={cn(SEGMENTED_ITEM_CLS, "flex-1", form.format === f ? "bg-accent text-background" : "text-muted-foreground hover:text-foreground")}
              >
                {DIVISION_FORMAT_LABEL[f]}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-1.5">
          <Label className={cn(FORM_LABEL_CLS, "block")}>Belt</Label>
          <Select value={form.belt} onValueChange={(v) => set("belt", v as DivisionBelt)}>
            <SelectTrigger className={FORM_SELECT_TRIGGER_CLS} aria-label="Belt">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DIVISION_BELTS.map((b) => (
                <SelectItem key={b} value={b}>
                  {divisionBeltLabel(b)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label className={cn(FORM_LABEL_CLS, "block")}>Age group *</Label>
          <Input value={form.age_group} maxLength={40} placeholder="Adult, Master 1, Juvenile…" onChange={(e) => set("age_group", e.target.value)} className={FORM_INPUT_CLS} />
        </div>
        <div className="space-y-1.5">
          <Label className={cn(FORM_LABEL_CLS, "block")}>Weight class *</Label>
          <Input value={form.weight_class} maxLength={40} placeholder="-76 kg, Absolute…" onChange={(e) => set("weight_class", e.target.value)} className={FORM_INPUT_CLS} />
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onDone} className={SMALL_BTN}>
          {division ? "Cancel" : "Done"}
        </button>
        <button type="button" data-help="competition-division-save" onClick={() => void save()} disabled={saving} className={ACCENT_BTN}>
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
          {division ? "Save" : "Add"}
        </button>
      </div>
    </div>
  );
}

// Adding an athlete

function AddAthlete({
  competitionId,
  divisions,
  entries,
  disabled,
  onChanged,
}: {
  competitionId: string;
  divisions: CompetitionDivision[];
  entries: CompetitionEntryRow[];
  disabled: boolean;
  onChanged: () => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [person, setPerson] = useState<{ member_id: string; full_name: string } | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  // Members, children and active coaches - never staff (the database refuses staff too).
  const candidatesQuery = useQuery({ queryKey: NEWS_TAG_CANDIDATES_KEY, queryFn: fetchNewsTagCandidates, staleTime: 60_000, enabled: open });

  const q = search.trim().toLowerCase();
  const matches = q ? (candidatesQuery.data ?? []).filter((c) => c.full_name.toLowerCase().includes(q)).slice(0, 8) : [];
  const enteredIn = new Set(entries.filter((e) => e.member_id === person?.member_id).map((e) => e.division_id));

  const close = () => {
    setOpen(false);
    setSearch("");
    setPerson(null);
    setPicked([]);
  };

  const save = async () => {
    if (!person || picked.length === 0) return;
    if (refusedOffline("Couldn't add the athlete")) return;
    setSaving(true);
    try {
      const result = await addAthlete(competitionId, picked, person.member_id);
      if (result.success === false) {
        // Divisions are added one by one: an earlier one may already be saved.
        showFailureToast({ title: "Couldn't add the athlete", error: result.cause ?? failureOf(result) });
        await onChanged();
        return;
      }
      toast({ title: `${person.full_name} added` });
      await onChanged();
      close();
    } finally {
      setSaving(false);
    }
  };

  if (!open) {
    return (
      <button type="button" data-help="competition-athlete-add" disabled={disabled} onClick={() => setOpen(true)} className={SMALL_BTN}>
        <Plus className="h-3.5 w-3.5" />
        Add athlete
      </button>
    );
  }

  return (
    <div className="w-full space-y-3 rounded-xl border border-accent/40 bg-card p-3" data-help="competition-athlete-form">
      {loadFailed(candidatesQuery) ? (
        <AdminLoadFailed title="Couldn't load the people" queries={[candidatesQuery]} />
      ) : person ? (
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold" data-help-private>
            {person.full_name}
          </span>
          <button type="button" onClick={() => setPerson(null)} className={ICON_BTN} aria-label="Pick someone else">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              autoFocus
              placeholder={candidatesQuery.isPending ? "Loading people…" : "Search a member, child or coach…"}
              value={search}
              disabled={candidatesQuery.isPending}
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
                    onClick={() => setPerson({ member_id: c.member_id, full_name: c.full_name })}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-muted/30"
                  >
                    <span className="text-sm font-semibold" data-help-private>
                      {c.full_name}
                    </span>
                    {c.is_coach && <CoachChip />}
                    {c.is_child && <span className="text-xs text-muted-foreground">Child</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {person && (
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground">Tick every division they enter — each gets its own result.</p>
          {divisions.map((d) => {
            const already = enteredIn.has(d.id);
            return (
              <label key={d.id} className={cn("flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm", already ? "opacity-60" : "cursor-pointer hover:bg-muted/30")}>
                <Checkbox
                  checked={already || picked.includes(d.id)}
                  disabled={already}
                  onCheckedChange={(v) => setPicked((p) => (v === true ? [...p, d.id] : p.filter((x) => x !== d.id)))}
                />
                {divisionLabel(d)}
                {already && <span className="text-xs text-muted-foreground">Already entered</span>}
              </label>
            );
          })}
        </div>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={close} className={SMALL_BTN}>
          Cancel
        </button>
        <button type="button" data-help="competition-athlete-save" disabled={!person || picked.length === 0 || saving} onClick={() => void save()} className={ACCENT_BTN}>
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
          Add
        </button>
      </div>
    </div>
  );
}

// Athletes in a division

function DivisionGroup({
  title,
  entries,
  isAdmin,
  onChanged,
}: {
  title: string;
  entries: CompetitionEntryRow[];
  isAdmin: boolean;
  onChanged: () => Promise<unknown>;
}) {
  return (
    <div className="overflow-hidden rounded-xl bg-muted/30" data-help="competition-division-group">
      <p className="border-b border-accent/20 bg-muted/50 px-3 py-2 text-xs font-black">{title}</p>
      <ul>
        {entries.map((e) => (
          <EntryRow key={e.entry_id} entry={e} isAdmin={isAdmin} onChanged={onChanged} />
        ))}
      </ul>
    </div>
  );
}

function EntryRow({ entry, isAdmin, onChanged }: { entry: CompetitionEntryRow; isAdmin: boolean; onChanged: () => Promise<unknown> }) {
  const confirm = useConfirm();
  const coachIdOf = useCoachIdByAccount();
  const [mode, setMode] = useState<"none" | "decline" | "result">("none");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [lightbox, setLightbox] = useState(false);
  const status = entryStatusMeta(entry.status);
  const result = resultMeta(entry.result, entry.result_status);

  const run = async (title: string, action: () => Promise<{ success: boolean; error?: string; cause?: unknown }>, done: string) => {
    if (refusedOffline(title)) return;
    setBusy(true);
    try {
      const r = await action();
      if (r.success === false) {
        showFailureToast({ title, error: r.cause ?? failureOf(r as { success: false; error: string }), unchanged: "Nothing was saved." });
        return;
      }
      toast({ title: done });
      setMode("none");
      await onChanged();
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (
      !(await confirm({
        title: "REMOVE ATHLETE",
        description: `Remove ${entry.full_name} from ${entry.division_label}? Their result in this division goes too.`,
        confirmLabel: "Remove",
        destructive: true,
      }))
    )
      return;
    await run("Couldn't remove the athlete", () => removeEntry(entry.entry_id), "Athlete removed");
  };

  return (
    <li className="border-b border-border/40 px-3 py-2.5 last:border-0" data-help="competition-entry">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-sm font-semibold" data-help-private>
          <RecordLink to={athleteRecordTarget(entry, coachIdOf)}>{entry.full_name}</RecordLink>
        </span>
        {entry.is_coach && <CoachChip />}
        {entry.is_child && <span className="text-xs text-muted-foreground">Child</span>}
        <StatusChip tone={status.tone}>{status.label}</StatusChip>
        {entry.status === "confirmed" && <StatusChip tone={result.tone}>{result.label}</StatusChip>}
        {entry.proof_path && (
          <button
            type="button"
            onClick={() => proofPreviewKind(entry.proof_path) === "image" && setLightbox(true)}
            aria-label="Open the proof"
            data-help="competition-entry-proof"
          >
            <ProofMiniThumb value={entry.proof_path} />
          </button>
        )}
        {entry.proof_url && (
          <a href={entry.proof_url} target="_blank" rel="noreferrer noopener" className="flex items-center gap-1 text-xs font-semibold text-accent hover:underline">
            <ExternalLink className="h-3.5 w-3.5" />
            Results link
          </a>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {entry.status === "waiting" && (
            <>
              <button
                type="button"
                data-help="competition-entry-confirm"
                disabled={busy}
                onClick={() => void run("Couldn't confirm the athlete", () => decideEntry(entry.entry_id, "confirmed"), `${entry.full_name} confirmed`)}
                className={ACCENT_BTN}
              >
                <Check className="h-3.5 w-3.5" />
                Confirm
              </button>
              <button type="button" data-help="competition-entry-decline" disabled={busy} onClick={() => setMode(mode === "decline" ? "none" : "decline")} className={SMALL_BTN}>
                Decline
              </button>
            </>
          )}
          {entry.status === "confirmed" && (
            <button type="button" data-help="competition-entry-result" disabled={busy} onClick={() => setMode(mode === "result" ? "none" : "result")} className={SMALL_BTN}>
              {entry.result_status === "waiting" ? "Check result" : entry.result ? "Change result" : "Enter result"}
            </button>
          )}
          {isAdmin && (
            <button type="button" onClick={() => void remove()} disabled={busy} className={ICON_BTN} aria-label="Remove athlete">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
      {entry.status === "declined" && entry.decline_reason && <p className="mt-1 text-xs text-muted-foreground">Reason: {entry.decline_reason}</p>}

      {mode === "decline" && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Input
            value={reason}
            maxLength={300}
            placeholder="Reason (optional), e.g. not registered with the organiser"
            onChange={(e) => setReason(e.target.value)}
            className={cn(FORM_INPUT_CLS, "h-8 flex-1 text-xs")}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void run("Couldn't decline the claim", () => decideEntry(entry.entry_id, "declined", reason), "Claim declined")}
            className={cn(SMALL_BTN, "text-destructive")}
          >
            Decline
          </button>
        </div>
      )}
      {mode === "result" && (
        <ResultEditor
          entry={entry}
          busy={busy}
          onSave={(value, proof) =>
            void run("Couldn't save the result", () => setResult(entry.entry_id, value, proof), value ? `Result confirmed: ${RESULT_LABEL[value]}` : "Result cleared")
          }
        />
      )}
      <ImageLightbox src={entry.proof_path} alt={`Proof for ${entry.full_name}`} open={lightbox} onOpenChange={setLightbox} />
    </li>
  );
}

/** Enter, correct or confirm a result - a member's claim is pre-filled; Save confirms it. */
function ResultEditor({
  entry,
  busy,
  onSave,
}: {
  entry: CompetitionEntryRow;
  busy: boolean;
  onSave: (value: CompetitionResult | null, proof: { file?: File | null; url?: string }) => void;
}) {
  const [value, setValue] = useState<CompetitionResult | "none">(isCompetitionResult(entry.result) ? entry.result : "none");
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState(entry.proof_url ?? "");
  const badUrl = !!url.trim() && !/^https?:\/\/\S+$/i.test(url.trim());

  return (
    <div className="mt-2 grid grid-cols-1 gap-3 rounded-xl border border-accent/40 bg-card p-3 sm:grid-cols-2" data-help="competition-result-form">
      <div className="space-y-1.5">
        <Label className={cn(FORM_LABEL_CLS, "block")}>Result</Label>
        <Select value={value} onValueChange={(v) => setValue(v as CompetitionResult | "none")}>
          <SelectTrigger className={FORM_SELECT_TRIGGER_CLS} aria-label="Result">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">No result yet</SelectItem>
            {COMPETITION_RESULTS.map((r) => (
              <SelectItem key={r} value={r}>
                {RESULT_LABEL[r]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label className={cn(FORM_LABEL_CLS, "block")}>Results link (optional)</Label>
        <Input value={url} placeholder="https://" onChange={(e) => setUrl(e.target.value)} className={FORM_INPUT_CLS} />
        {badUrl && <p className="text-xs text-destructive">A link must start with http:// or https://</p>}
      </div>
      <div className="space-y-1.5 sm:col-span-2">
        <Label className={cn(FORM_LABEL_CLS, "block")}>Proof photo (optional)</Label>
        <Input
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className={cn(FORM_INPUT_CLS, "file:mr-3 file:border-0 file:bg-transparent file:text-sm file:font-semibold")}
        />
        <p className="text-xs text-muted-foreground">
          {entry.proof_path ? "A new photo replaces the one attached. " : ""}A medal photo or a screenshot of the official results, up to 10 MB.
        </p>
      </div>
      <div className="flex justify-end sm:col-span-2">
        <button
          type="button"
          data-help="competition-result-save"
          disabled={busy || badUrl || (file?.size ?? 0) > 10 * 1024 * 1024}
          onClick={() => onSave(value === "none" ? null : value, { file, url })}
          className={ACCENT_BTN}
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
          {value === "none" ? "Save" : "Confirm result"}
        </button>
      </div>
    </div>
  );
}
