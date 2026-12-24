import { useEffect, useMemo, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { useAuthContext } from "@/contexts/AuthContext";
import { useManagedMembers, type ManagedMember } from "@/hooks/useManagedMembers";
import {
  useInvalidatePortalNews, useMyCompetitionEntries, usePortalCompetition, usePortalCompetitions,
} from "@/hooks/usePortalNews";
import { loadFailed, refetchFailed } from "@/lib/recoveryHelp";
import { todayJakartaYmd } from "@/lib/format";
import { dayRangeLabel } from "@/lib/newsPublic";
import { COMPETITION_LEVELS, COMPETITION_LEVEL_LABEL, type CompetitionLevel } from "@/lib/newsItems";
import {
  COMPETITION_RESULTS, DIVISION_BELTS, DIVISION_FORMATS, DIVISION_FORMAT_LABEL, RESULT_LABEL, divisionBeltLabel, emptyDivisionForm,
  entryStatusMeta, isCompetitionResult, sortDivisions, type CompetitionResult, type DivisionForm,
} from "@/lib/competitions";
import {
  athleteBelt, athleteFit, canEnterResult, canWithdraw, claimProblem, divisionFits, emptyMemberCompetitionForm,
  memberCompetitionProblem, ownResultLine, resultsOpen, type MemberCompetitionForm, type MyCompetitionEntry,
} from "@/lib/competing";
import { addCompetition, claimCompetition, setOwnResult, withdrawEntry, type ResultClaim } from "@/services/portal/competingService";
import { RecoveryBox } from "@/components/shared/RecoveryBox";
import { LOAD_SAFETY } from "@/components/portal/PortalLoadState";
import { BottomSheet, useHeldValue } from "@/components/portal/PortalMotion";
import { DANGER_BTN } from "@/components/portal/BookingDialogs";
import {
  Chip, DateField, DESKTOP_FIELD, PButton, PHONE_FIELD, PortalDialog, PortalLoading, PortalSelect, PortalSheetDialog, PRIMARY_BTN,
  SECONDARY_BTN, Spinner, Tag,
} from "@/components/portal/PortalUI";

/**
 * The member side of competitions: *I'm
 * competing*, *Add a competition* (search first), the athlete's own result and withdrawing a
 * waiting entry, plus the *Your entries* list on a competition page. A centred dialog on desktop, a
 * `BottomSheet` on the phone. Every write waits for the academy; the database keeps the rules.
 */

/** A proof photo is kept as sent (the bucket's limit). */
const PROOF_MAX_BYTES = 10 * 1024 * 1024;
const PROOF_ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";

const LABEL = "text-[14px] font-bold text-white";
const fieldCls = (desktop: boolean) => (desktop ? DESKTOP_FIELD : cn(PHONE_FIELD, "min-h-[52px]"));

interface Failure {
  message: string;
  cause?: unknown;
  retry: () => unknown;
}

/** Desktop: a centred dialog with a pinned footer. Phone: a tall bottom sheet with the same parts. */
function Panel({ open, onClose, label, title, desktop, footer, children }: {
  open: boolean;
  onClose: () => void;
  label: string;
  title: ReactNode;
  desktop: boolean;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const close = (
    <button type="button" onClick={onClose} className="flex min-h-11 items-center gap-1.5 whitespace-nowrap border-0 bg-transparent px-1 text-[15px] font-semibold text-white">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M18 6 6 18M6 6l12 12" /></svg>Close
    </button>
  );
  if (desktop)
    return (
      <PortalDialog open={open} onOpenChange={(o) => !o && onClose()} width={600} label={label} className="gap-0 overflow-hidden p-0">
        <div className="flex flex-none items-center justify-between gap-3 border-b border-portal-line px-7 pb-4 pt-6">
          <span className="text-[24px] font-bold leading-[1.2]">{title}</span>
          {close}
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-7 py-5">{children}</div>
        {footer && <div className="flex flex-none flex-col gap-3 border-t border-portal-line px-7 py-4">{footer}</div>}
      </PortalDialog>
    );
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      label={label}
      className="h-[calc(100%-4rem)] overflow-hidden"
      header={
        <div className="cursor-grab px-4 pt-2">
          <div className="mx-auto h-1 w-10 rounded-full bg-portal-faint" />
          <div className="mt-1 flex items-center justify-between gap-3">
            <span className="min-w-0 truncate text-[20px] font-semibold">{title}</span>
            {close}
          </div>
        </div>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 pb-5 pt-2">{children}</div>
      {footer && <div className="flex flex-none flex-col gap-2.5 border-t border-portal-line px-5 pb-[calc(16px+env(safe-area-inset-bottom))] pt-3">{footer}</div>}
    </BottomSheet>
  );
}

function Tick({ on }: { on: boolean }) {
  return (
    <span className="flex h-[24px] w-[24px] flex-none items-center justify-center rounded-md border-2" style={{ borderColor: on ? "#8db097" : "#4d4d4d", background: on ? "#8db097" : "transparent" }}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0a0a0a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: on ? 1 : 0 }} aria-hidden><path d="M20 6 9 17l-5-5" /></svg>
    </span>
  );
}

/** Two to five choices as pill buttons (Gi / No-Gi, the athlete). */
function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className="min-h-11 rounded-full border px-4 text-[15px] font-semibold"
            style={{ background: on ? "#8db097" : "transparent", borderColor: on ? "#8db097" : "#333333", color: on ? "#0a0a0a" : "#ffffff" }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Gi/No-Gi · belt · age group · weight class - a division that is not on the list yet. */
function DivisionFields({ value, onChange, desktop, idPrefix }: { value: DivisionForm; onChange: (d: DivisionForm) => void; desktop: boolean; idPrefix: string }) {
  const field = fieldCls(desktop);
  return (
    <div className="flex flex-col gap-3">
      <Choice label="Gi or No-Gi" value={value.format} options={DIVISION_FORMATS.map((f) => ({ value: f, label: DIVISION_FORMAT_LABEL[f] }))} onChange={(format) => onChange({ ...value, format })} />
      <div className="flex flex-col gap-1.5">
        <span className={LABEL}>Belt</span>
        <PortalSelect ariaLabel="Belt" value={value.belt} onChange={(belt) => onChange({ ...value, belt: belt as DivisionForm["belt"] })} className={field} phone={!desktop}
          options={DIVISION_BELTS.map((b) => ({ value: b, label: divisionBeltLabel(b) }))} />
      </div>
      <div className={cn("grid gap-3", desktop && "grid-cols-2")}>
        <div className="flex flex-col gap-1.5">
          <label className={LABEL} htmlFor={`${idPrefix}-age`}>Age group</label>
          <input id={`${idPrefix}-age`} type="text" maxLength={40} value={value.age_group} onChange={(e) => onChange({ ...value, age_group: e.target.value })} placeholder="e.g. Adult, Master 1, Kids 10–11" className={field} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className={LABEL} htmlFor={`${idPrefix}-weight`}>Weight class</label>
          <input id={`${idPrefix}-weight`} type="text" maxLength={40} value={value.weight_class} onChange={(e) => onChange({ ...value, weight_class: e.target.value })} placeholder="e.g. -76 kg, Absolute" className={field} />
        </div>
      </div>
    </div>
  );
}

/** Result picker + optional proof. The proof is asked for once a result is picked. */
function ResultFields({ result, onResult, proofFile, onProofFile, proofUrl, onProofUrl, desktop, idPrefix, showProof = true }: {
  result: CompetitionResult | "";
  onResult: (r: CompetitionResult | "") => void;
  proofFile: File | null;
  onProofFile: (f: File | null) => void;
  proofUrl: string;
  onProofUrl: (v: string) => void;
  desktop: boolean;
  idPrefix: string;
  showProof?: boolean;
}) {
  const field = fieldCls(desktop);
  return (
    <div className="flex flex-col gap-3">
      <PortalSelect ariaLabel="Result" value={result} onChange={(v) => onResult(isCompetitionResult(v) ? v : "")} className={field} phone={!desktop}
        options={[{ value: "", label: "No result yet" }, ...COMPETITION_RESULTS.map((r) => ({ value: r, label: RESULT_LABEL[r] }))]} />
      {showProof && result && (
        <ProofFields file={proofFile} onFile={onProofFile} url={proofUrl} onUrl={onProofUrl} desktop={desktop} idPrefix={idPrefix} />
      )}
    </div>
  );
}

function ProofFields({ file, onFile, url, onUrl, desktop, idPrefix }: { file: File | null; onFile: (f: File | null) => void; url: string; onUrl: (v: string) => void; desktop: boolean; idPrefix: string }) {
  const field = fieldCls(desktop);
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-portal-line bg-portal-raised px-4 py-3">
      <span className="text-[14px] leading-[1.5] text-portal-soft">Proof helps the academy confirm it (optional): a photo of the podium, medal or results sheet, or a link to the official results.</span>
      <div className="flex flex-col gap-1.5">
        <label className={LABEL} htmlFor={`${idPrefix}-photo`}>Photo</label>
        <input id={`${idPrefix}-photo`} type="file" accept={PROOF_ACCEPT} onChange={(e) => onFile(e.target.files?.[0] ?? null)} className="text-[14px] text-portal-soft file:mr-3 file:min-h-11 file:rounded-xl file:border file:border-portal-edge file:bg-transparent file:px-4 file:text-[14px] file:font-semibold file:text-white" />
        {file && <span className="text-[13px] text-portal-sub">{file.name}</span>}
      </div>
      <div className="flex flex-col gap-1.5">
        <label className={LABEL} htmlFor={`${idPrefix}-link`}>Link to the results</label>
        <input id={`${idPrefix}-link`} type="url" inputMode="url" value={url} onChange={(e) => onUrl(e.target.value)} placeholder="https://" className={field} />
      </div>
    </div>
  );
}

/** The first problem with a proof, in words, or null. */
function proofProblem(file: File | null, url: string): string | null {
  if (file && file.size > PROOF_MAX_BYTES) return "The photo is too large (at most 10 MB).";
  if (url.trim() && !/^https?:\/\/\S+$/i.test(url.trim())) return "A link must start with http:// or https://.";
  return null;
}

const athleteLabel = (m: Pick<ManagedMember, "relation" | "full_name">) =>
  m.relation === "self" ? "Me" : (m.full_name ?? "").trim().split(/\s+/)[0] || "Child";

function FailureBox({ failure, page }: { failure: Failure; page: string }) {
  return (
    <RecoveryBox
      surface="portal"
      kind="action"
      title={failure.message}
      safety="Check Your entries on the competition page before sending it again."
      error={failure.cause}
      help={{ problem: "I couldn't send my competition entry in the app", page }}
      onRetry={failure.retry}
    />
  );
}

// I'm competing

export function ImCompetingDialog({ competitionId, open, onOpenChange, desktop }: {
  competitionId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  desktop: boolean;
}) {
  const compQ = usePortalCompetition(open ? competitionId : null);
  const membersQ = useManagedMembers();
  const entriesQ = useMyCompetitionEntries();
  const invalidate = useInvalidatePortalNews();
  const { profile } = useAuthContext();
  const competition = compQ.data ?? null;
  const members = useMemo(() => membersQ.data ?? [], [membersQ.data]);
  const today = todayJakartaYmd();

  const [memberId, setMemberId] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [newDivision, setNewDivision] = useState<DivisionForm | null>(null);
  const [results, setResults] = useState<Record<string, CompetitionResult | "">>({});
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofUrl, setProofUrl] = useState("");
  const [error, setError] = useState("");
  const [failure, setFailure] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false);

  // A fresh dialog each time it opens, on the first athlete (self first).
  useEffect(() => {
    if (!open) return;
    setPicked([]); setShowAll(false); setNewDivision(null); setResults({}); setProofFile(null); setProofUrl(""); setError(""); setFailure(null);
  }, [open, competitionId]);
  useEffect(() => {
    if (open && members.length && !members.some((m) => m.id === memberId)) setMemberId(members[0].id);
  }, [open, members, memberId]);

  const athlete = members.find((m) => m.id === memberId) ?? null;
  const entered = useMemo(
    () => new Map((entriesQ.data ?? []).filter((e) => e.competition_id === competitionId && e.member_id === memberId).map((e) => [e.division_id, e])),
    [entriesQ.data, competitionId, memberId],
  );
  const divisions = useMemo(() => sortDivisions((competition?.divisions ?? []).map((d) => ({ ...d, format: d.format ?? "gi", belt: d.belt ?? "any", age_group: d.age_group ?? "", weight_class: d.weight_class ?? "" }))), [competition]);
  // An adult's academy belt and birth date live on their account (as usePortalMember reads them).
  const own = profile as { belt_rank?: string | null; date_of_birth?: string | null } | null;
  const athleteFacts = athlete?.relation === "self" && own
    ? { ...athlete, belt_rank: own.belt_rank || athlete.belt_rank, date_of_birth: own.date_of_birth || athlete.date_of_birth }
    : athlete;
  const fit = athleteFacts && competition ? athleteFit(athleteFacts, competition.starts_on) : { belt: null, age: null };
  const fitting = divisions.filter((d) => divisionFits(d, fit));
  const shown = showAll ? divisions : fitting;
  const hiddenCount = divisions.length - fitting.length;
  const askResults = !!competition && resultsOpen(competition.starts_on, today);
  const anyResult = Object.entries(results).some(([k, r]) => r && (k === "new" ? !!newDivision : picked.includes(k)));

  const close = () => { if (!busy) onOpenChange(false); };
  const pickAthlete = (id: string) => { setMemberId(id); setPicked([]); setResults({}); setNewDivision(null); setError(""); };
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const startNew = () => setNewDivision({ ...emptyDivisionForm(), belt: athleteFacts ? athleteBelt(athleteFacts) ?? "any" : "any" });

  const submit = async () => {
    if (!competition || !athlete) return;
    const problem = claimProblem(picked, newDivision) ?? (anyResult ? proofProblem(proofFile, proofUrl) : null);
    if (problem) return setError(problem);
    setError(""); setFailure(null); setBusy(true);
    const claims: Record<string, ResultClaim> = {};
    for (const key of [...picked, ...(newDivision ? ["new"] : [])]) {
      const r = results[key];
      if (r) claims[key] = { result: r, proofFile, proofUrl };
    }
    const res = await claimCompetition({ competitionId: competition.id, memberId: athlete.id, divisionIds: picked, newDivision, results: claims });
    setBusy(false);
    void invalidate();
    if (!res.success) return setFailure({ message: res.error, cause: res.cause, retry: submit });
    toast({ title: "Sent to the academy", description: "Your entry shows as Waiting for confirmation until the academy confirms it." });
    onOpenChange(false);
  };

  const queries = [compQ, membersQ, entriesQ];
  let body: ReactNode;
  if (loadFailed(queries)) {
    body = (
      <RecoveryBox surface="portal" title="Couldn't load this competition" safety={LOAD_SAFETY.competitions}
        help={{ problem: "I couldn't open I'm competing in the app", page: "I'm competing" }} onRetry={() => refetchFailed(...queries)} />
    );
  } else if (compQ.isPending || membersQ.isPending || entriesQ.isPending) {
    body = <PortalLoading />;
  } else if (!competition) {
    body = <p className="m-0 text-[16px] text-portal-sub">This competition isn't available any more.</p>;
  } else if (members.length === 0) {
    body = <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">Your account has no athlete profile yet. Contact the academy to add your competition.</p>;
  } else {
    body = (
      <>
        <div className="flex flex-col gap-1">
          <span className="text-[17px] font-semibold text-white">{competition.name}</span>
          <span className="text-[14px] text-portal-sub">{[dayRangeLabel(competition.starts_on, competition.ends_on), competition.city].filter(Boolean).join(" · ")}</span>
        </div>
        <p className="m-0 text-[15px] leading-[1.5] text-portal-soft">
          Registered on the organiser's site? Tell the academy which division you entered. It shows as <b className="text-white">Waiting for confirmation</b> until the academy confirms it.
        </p>
        {members.length > 1 && (
          <div className="flex flex-col gap-2">
            <span className={LABEL}>Who is competing?</span>
            <Choice label="Who is competing?" value={memberId ?? ""} options={members.map((m) => ({ value: m.id, label: athleteLabel(m) }))} onChange={pickAthlete} />
          </div>
        )}
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className={LABEL}>Division</span>
            {hiddenCount > 0 && (
              <button type="button" onClick={() => setShowAll((s) => !s)} className="min-h-11 border-0 bg-transparent px-1 text-[14px] font-semibold text-portal-sage">
                {showAll ? "Show divisions that fit" : `Show all divisions (${divisions.length})`}
              </button>
            )}
          </div>
          {!showAll && hiddenCount > 0 && (
            <span className="text-[13px] leading-[1.5] text-portal-sub">Showing divisions for {athlete?.relation === "self" ? "your" : `${athleteLabel(athlete!)}'s`} belt and age.</span>
          )}
          {shown.length === 0 && !newDivision && (
            <p className="m-0 text-[15px] leading-[1.5] text-portal-sub">
              {divisions.length === 0 ? "The academy hasn't listed the divisions yet." : "No listed division fits this belt and age."}
            </p>
          )}
          <div role="group" aria-label="Divisions" className="flex flex-col">
            {shown.map((d) => {
              const entry = entered.get(d.id);
              const on = picked.includes(d.id);
              const status = entry ? entryStatusMeta(entry.status) : null;
              return (
                <div key={d.id} className="flex flex-col border-b border-portal-line last:border-b-0">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on || !!entry}
                    disabled={!!entry}
                    onClick={() => toggle(d.id)}
                    className="flex min-h-[56px] w-full items-center gap-3 border-0 bg-transparent py-2 text-left disabled:cursor-default"
                  >
                    <Tick on={on || !!entry} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-[16px] text-white">{d.label}</span>
                      {d.approval === "pending" && <span className="text-[13px] text-portal-sub">Added by you · waiting for the academy</span>}
                    </span>
                    {status && <Chip tone={status.tone} shape="md">{status.label}</Chip>}
                  </button>
                  {on && askResults && (
                    <div className="pb-3 pl-9">
                      <ResultFields result={results[d.id] ?? ""} onResult={(r) => setResults((x) => ({ ...x, [d.id]: r }))} proofFile={proofFile} onProofFile={setProofFile}
                        proofUrl={proofUrl} onProofUrl={setProofUrl} desktop={desktop} idPrefix={`res-${d.id}`} showProof={false} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {newDivision ? (
            <div className="flex flex-col gap-3 rounded-xl border border-portal-line px-4 py-4">
              <div className="flex items-center justify-between gap-2">
                <span className={LABEL}>My division</span>
                <button type="button" onClick={() => setNewDivision(null)} className="min-h-11 border-0 bg-transparent px-1 text-[14px] font-semibold text-portal-sub">Remove</button>
              </div>
              <DivisionFields value={newDivision} onChange={setNewDivision} desktop={desktop} idPrefix="imc-new" />
              {askResults && (
                <div className="flex flex-col gap-1.5">
                  <span className={LABEL}>Result</span>
                  <ResultFields result={results.new ?? ""} onResult={(r) => setResults((x) => ({ ...x, new: r }))} proofFile={proofFile} onProofFile={setProofFile}
                    proofUrl={proofUrl} onProofUrl={setProofUrl} desktop={desktop} idPrefix="res-new" showProof={false} />
                </div>
              )}
              <span className="text-[13px] leading-[1.5] text-portal-sub">The academy adds it to the list, or matches it to one already there.</span>
            </div>
          ) : (
            <button type="button" onClick={startNew} className={cn(SECONDARY_BTN, "min-h-12 self-start px-5 text-[15px]")}>My division is not listed</button>
          )}
        </div>
        {anyResult && <ProofFields file={proofFile} onFile={setProofFile} url={proofUrl} onUrl={setProofUrl} desktop={desktop} idPrefix="imc-proof" />}
        {!askResults && <span className="text-[13px] leading-[1.5] text-portal-sub">After the competition, come back here to add your result.</span>}
      </>
    );
  }

  const ready = !!competition && !!athlete && !loadFailed(queries);
  const footer = ready ? (
    <>
      {failure && <FailureBox failure={failure} page="I'm competing" />}
      {error && <p role="alert" className="m-0 text-[14px] leading-[1.5] text-portal-danger">{error}</p>}
      <PButton tier="primary" disabled={busy} aria-busy={busy} onClick={submit} className={cn(PRIMARY_BTN, desktop ? "min-h-12 self-end px-6 text-[16px]" : "min-h-[52px] w-full text-[17px]")}>
        {busy && <Spinner />}Send to the academy
      </PButton>
    </>
  ) : undefined;

  return (
    <Panel open={open} onClose={close} label="I'm competing" title="I'm competing" desktop={desktop} footer={footer}>
      {body}
    </Panel>
  );
}

// Add a competition

/** Search first; pick one to say you compete, or add one that isn't listed - then I'm competing for it. */
export function AddCompetitionFlow({ open, onOpenChange, desktop }: { open: boolean; onOpenChange: (open: boolean) => void; desktop: boolean }) {
  const [competingFor, setCompetingFor] = useState<string | null>(null);
  const heldCompetition = useHeldValue(competingFor);
  return (
    <>
      <AddCompetitionDialog
        open={open}
        onOpenChange={onOpenChange}
        desktop={desktop}
        onChosen={(id) => { onOpenChange(false); setCompetingFor(id); }}
      />
      <ImCompetingDialog competitionId={heldCompetition ?? null} open={!!competingFor} onOpenChange={(o) => !o && setCompetingFor(null)} desktop={desktop} />
    </>
  );
}

function AddCompetitionDialog({ open, onOpenChange, desktop, onChosen }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  desktop: boolean;
  onChosen: (competitionId: string) => void;
}) {
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<MemberCompetitionForm | null>(null);
  const [error, setError] = useState("");
  const [failure, setFailure] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false);
  const invalidate = useInvalidatePortalNews();
  const listQ = usePortalCompetitions(search, open && !form);
  const field = fieldCls(desktop);

  useEffect(() => {
    const t = setTimeout(() => setSearch(typed), 250);
    return () => clearTimeout(t);
  }, [typed]);
  useEffect(() => {
    if (!open) return;
    setTyped(""); setSearch(""); setForm(null); setError(""); setFailure(null);
  }, [open]);

  const close = () => { if (!busy) onOpenChange(false); };
  const setF = <K extends keyof MemberCompetitionForm>(k: K, v: MemberCompetitionForm[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  const submit = async () => {
    if (!form) return;
    const problem = memberCompetitionProblem(form);
    if (problem) return setError(problem);
    setError(""); setFailure(null); setBusy(true);
    const res = await addCompetition(form);
    setBusy(false);
    void invalidate();
    if (!res.success) return setFailure({ message: res.error, cause: res.cause, retry: submit });
    toast({ title: "Competition added", description: "The academy will approve it. Now say who competed." });
    onChosen(res.id);
  };

  let body: ReactNode;
  let footer: ReactNode;
  if (!form) {
    const rows = listQ.data ?? [];
    body = (
      <>
        <p className="m-0 text-[15px] leading-[1.5] text-portal-soft">Find the competition first — someone may have added it already.</p>
        <div className="flex flex-col gap-1.5">
          <label className={LABEL} htmlFor="addc-search">Search</label>
          <input id="addc-search" type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Name, organiser, city or year" className={field} autoComplete="off" />
        </div>
        {loadFailed(listQ) ? (
          <RecoveryBox surface="portal" title="Couldn't load the competitions" safety={LOAD_SAFETY.competitions}
            help={{ problem: "I couldn't search competitions in the app", page: "Add a competition" }} onRetry={() => refetchFailed(listQ)} />
        ) : listQ.isPending ? (
          <PortalLoading />
        ) : rows.length === 0 ? (
          <p className="m-0 text-[15px] text-portal-sub">{search.trim() ? "Nothing matches that." : "No competitions yet."}</p>
        ) : (
          <div className="flex flex-col">
            {rows.map((c) => (
              <button key={c.id} type="button" onClick={() => onChosen(c.id)} className="flex min-h-[64px] w-full items-center gap-3 border-0 border-b border-portal-line bg-transparent py-2.5 text-left last:border-b-0">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[16px] font-semibold text-white">{c.name}</span>
                  <span className="text-[14px] text-portal-sub">{[dayRangeLabel(c.starts_on, c.ends_on), c.city, c.organiser].filter(Boolean).join(" · ")}</span>
                </span>
                {c.approval === "pending" ? <Chip tone="warning" shape="md">Waiting for approval</Chip> : c.my_entries > 0 ? <Tag tone="accent" shape="md">Entered</Tag> : null}
              </button>
            ))}
          </div>
        )}
      </>
    );
    footer = (
      <button type="button" onClick={() => setForm(emptyMemberCompetitionForm(typed.trim()))} className={cn(SECONDARY_BTN, desktop ? "min-h-12 self-end px-6 text-[16px]" : "min-h-[52px] w-full text-[16px]")}>
        Not on the list? Add it
      </button>
    );
  } else {
    body = (
      <>
        <p className="m-0 text-[15px] leading-[1.5] text-portal-soft">The academy approves a new competition before others see it.</p>
        <div className="flex flex-col gap-1.5">
          <label className={LABEL} htmlFor="addc-name">Competition name</label>
          <input id="addc-name" type="text" maxLength={160} value={form.name} onChange={(e) => setF("name", e.target.value)} placeholder="e.g. Jakarta Open BJJ 2026" className={field} />
        </div>
        <div className={cn("grid gap-3", desktop && "grid-cols-2")}>
          <div className="flex flex-col gap-1.5">
            <label className={LABEL} htmlFor="addc-org">Organiser</label>
            <input id="addc-org" type="text" maxLength={120} value={form.organiser} onChange={(e) => setF("organiser", e.target.value)} placeholder="e.g. IBJJF, PJJI" className={field} />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className={LABEL}>Level</span>
            <PortalSelect ariaLabel="Level" value={form.level} onChange={(v) => setF("level", (COMPETITION_LEVELS as readonly string[]).includes(v) ? (v as CompetitionLevel) : "")} className={field} phone={!desktop}
              options={[{ value: "", label: "Not sure" }, ...COMPETITION_LEVELS.map((l) => ({ value: l, label: COMPETITION_LEVEL_LABEL[l] }))]} />
          </div>
          <DateField label="First day" value={form.starts_on} onChange={(v) => setF("starts_on", v)} allowClear={false} field={field} labelClassName={LABEL} fromYear={2000} />
          <DateField label="Last day (if more than one)" value={form.ends_on} onChange={(v) => setF("ends_on", v)} field={field} labelClassName={LABEL} fromYear={2000} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className={LABEL} htmlFor="addc-city">City</label>
          <input id="addc-city" type="text" maxLength={120} value={form.city} onChange={(e) => setF("city", e.target.value)} placeholder="e.g. Jakarta" className={field} />
        </div>
        <div className="flex flex-col gap-3">
          <span className={LABEL}>Divisions</span>
          <span className="-mt-2 text-[13px] leading-[1.5] text-portal-sub">The ones you know of — you pick yours in the next step.</span>
          {form.divisions.map((d, i) => (
            <div key={i} className="flex flex-col gap-3 rounded-xl border border-portal-line px-4 py-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[14px] font-semibold text-portal-soft">Division {i + 1}</span>
                <button type="button" onClick={() => setF("divisions", form.divisions.filter((_, j) => j !== i))} className="min-h-11 border-0 bg-transparent px-1 text-[14px] font-semibold text-portal-sub">Remove</button>
              </div>
              <DivisionFields value={d} onChange={(next) => setF("divisions", form.divisions.map((x, j) => (j === i ? next : x)))} desktop={desktop} idPrefix={`addc-div-${i}`} />
            </div>
          ))}
          <button type="button" onClick={() => setF("divisions", [...form.divisions, emptyDivisionForm()])} className={cn(SECONDARY_BTN, "min-h-12 self-start px-5 text-[15px]")}>Add a division</button>
        </div>
      </>
    );
    footer = (
      <>
        {failure && <FailureBox failure={failure} page="Add a competition" />}
        {error && <p role="alert" className="m-0 text-[14px] leading-[1.5] text-portal-danger">{error}</p>}
        <div className={cn("flex gap-2.5", desktop ? "justify-end" : "flex-col-reverse")}>
          <PButton tier="secondary" disabled={busy} onClick={() => { setForm(null); setError(""); setFailure(null); }} className={cn(SECONDARY_BTN, desktop ? "min-h-12 px-5 text-[15px]" : "min-h-[52px] w-full text-[16px]")}>Back to search</PButton>
          <PButton tier="primary" disabled={busy} aria-busy={busy} onClick={submit} className={cn(PRIMARY_BTN, desktop ? "min-h-12 px-6 text-[16px]" : "min-h-[52px] w-full text-[17px]")}>
            {busy && <Spinner />}Add competition
          </PButton>
        </div>
      </>
    );
  }

  return (
    <Panel open={open} onClose={close} label="Add a competition" title="Add a competition" desktop={desktop} footer={footer}>
      {body}
    </Panel>
  );
}

// The athlete's own result

export function OwnResultDialog({ entry, open, onOpenChange, desktop }: {
  entry: MyCompetitionEntry | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  desktop: boolean;
}) {
  const invalidate = useInvalidatePortalNews();
  const [result, setResult] = useState<CompetitionResult | "">("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofUrl, setProofUrl] = useState("");
  const [error, setError] = useState("");
  const [failure, setFailure] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !entry) return;
    setResult(isCompetitionResult(entry.result) ? entry.result : ""); setProofFile(null); setProofUrl(entry.proof_url ?? ""); setError(""); setFailure(null);
  }, [open, entry]);

  const close = () => { if (!busy) onOpenChange(false); };
  const submit = async () => {
    if (!entry) return;
    if (!result && !entry.result) return setError("Pick a result.");
    const problem = result ? proofProblem(proofFile, proofUrl) : null;
    if (problem) return setError(problem);
    setError(""); setFailure(null); setBusy(true);
    const res = await setOwnResult(entry.entry_id, { result: result || null, proofFile, proofUrl });
    setBusy(false);
    void invalidate();
    if (!res.success) return setFailure({ message: res.error, cause: res.cause, retry: submit });
    toast({ title: result ? "Result sent to the academy" : "Result removed", description: result ? "It counts once the academy confirms it." : undefined });
    onOpenChange(false);
  };

  return (
    <Panel
      open={open}
      onClose={close}
      label="Your result"
      title="Your result"
      desktop={desktop}
      footer={
        <>
          {failure && <FailureBox failure={failure} page="Your result" />}
          {error && <p role="alert" className="m-0 text-[14px] leading-[1.5] text-portal-danger">{error}</p>}
          <PButton tier="primary" disabled={busy} aria-busy={busy} onClick={submit} className={cn(PRIMARY_BTN, desktop ? "min-h-12 self-end px-6 text-[16px]" : "min-h-[52px] w-full text-[17px]")}>
            {busy && <Spinner />}{result || !entry?.result ? "Send result" : "Remove result"}
          </PButton>
        </>
      }
    >
      {entry && (
        <>
          <div className="flex flex-col gap-1">
            <span className="text-[17px] font-semibold text-white">{entry.competition_name}</span>
            <span className="text-[14px] text-portal-sub">{entry.athlete_name} · {entry.division_label}</span>
          </div>
          <ResultFields result={result} onResult={setResult} proofFile={proofFile} onProofFile={setProofFile} proofUrl={proofUrl} onProofUrl={setProofUrl} desktop={desktop} idPrefix="own-res" />
          <span className="text-[13px] leading-[1.5] text-portal-sub">The academy may correct it before confirming. It counts on Achievements once confirmed.</span>
        </>
      )}
    </Panel>
  );
}

// Withdraw a waiting entry

export function WithdrawEntryDialog({ entry, open, onOpenChange, desktop }: {
  entry: MyCompetitionEntry | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  desktop: boolean;
}) {
  const invalidate = useInvalidatePortalNews();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  useEffect(() => { if (open) setFailure(null); }, [open]);
  const close = (o: boolean) => !busy && onOpenChange(o);
  const confirm = async () => {
    if (!entry) return;
    setFailure(null); setBusy(true);
    const res = await withdrawEntry(entry.entry_id);
    setBusy(false);
    void invalidate();
    if (!res.success) return setFailure({ message: res.error, cause: res.cause, retry: confirm });
    toast({ title: "Entry withdrawn." });
    onOpenChange(false);
  };
  const what = entry ? `${entry.athlete_name} · ${entry.division_label}` : "";
  const note = "The academy hasn't confirmed it yet, so it is removed straight away.";
  const failureBox = failure && <FailureBox failure={failure} page="Withdraw entry" />;
  if (desktop)
    return (
      <PortalDialog open={open} onOpenChange={close} width={440} label="Withdraw entry">
        <span className="text-[24px] font-bold">Withdraw this entry?</span>
        <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">{what}. {note}</p>
        {failureBox}
        <div className="mt-1 flex justify-end gap-2.5">
          <PButton tier="secondary" disabled={busy} onClick={() => onOpenChange(false)} className={cn(SECONDARY_BTN, "min-h-12 px-5 text-[15px]")}>Keep entry</PButton>
          <PButton tier="secondary" disabled={busy} aria-busy={busy} onClick={confirm} className={DANGER_BTN}>{busy ? "Withdrawing…" : "Withdraw"}</PButton>
        </div>
      </PortalDialog>
    );
  return (
    <PortalSheetDialog
      open={open}
      onOpenChange={close}
      label="Withdraw entry"
      actions={
        <>
          <PButton tier="secondary" disabled={busy} onClick={() => onOpenChange(false)} className="min-h-[52px] whitespace-nowrap rounded-xl border border-portal-edge bg-portal-card text-[16px] font-bold text-white">Keep Entry</PButton>
          <PButton tier="primary" disabled={busy} aria-busy={busy} onClick={confirm} className="flex min-h-[52px] items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-portal-danger text-[16px] font-bold text-portal-bg disabled:opacity-50">
            {busy && <Spinner />}Withdraw
          </PButton>
        </>
      }
    >
      <div className="mb-2.5 text-[24px] font-semibold leading-[1.2]">Withdraw Entry</div>
      <p className="m-0 mb-2.5 text-[16px] font-semibold leading-[1.5] text-white">{what}</p>
      <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">{note}</p>
      {failureBox}
    </PortalSheetDialog>
  );
}

// Your entries on a competition page

/**
 * *Your entries*: the entries of everyone this account manages in one competition, each
 * with its status; a waiting one can be withdrawn, a result added until the academy confirms it.
 */
export function MyCompetitionEntries({ competitionId, startsOn, desktop }: { competitionId: string; startsOn: string; desktop: boolean }) {
  const entriesQ = useMyCompetitionEntries();
  const [resultFor, setResultFor] = useState<MyCompetitionEntry | null>(null);
  const [withdrawFor, setWithdrawFor] = useState<MyCompetitionEntry | null>(null);
  // The dialog keeps showing its entry while it closes.
  const heldResult = useHeldValue(resultFor);
  const heldWithdraw = useHeldValue(withdrawFor);
  const today = todayJakartaYmd();
  const mine = (entriesQ.data ?? []).filter((e) => e.competition_id === competitionId);
  if (mine.length === 0) return null;
  const several = new Set(mine.map((e) => e.member_id)).size > 1;
  const results = resultsOpen(startsOn, today);

  return (
    <section className="flex flex-col gap-3" data-news-my-entries="">
      <h2 className={cn("m-0 font-bold", desktop ? "text-[22px]" : "text-[20px]")}>Your entries</h2>
      <div className="flex flex-col rounded-xl border border-portal-line bg-portal-card px-4 py-1">
        {mine.map((e) => {
          const status = entryStatusMeta(e.status);
          const line = ownResultLine(e);
          return (
            <div key={e.entry_id} className="flex flex-col gap-2 border-b border-portal-line py-3 last:border-b-0">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[16px] text-white">{several ? `${e.athlete_name} · ` : ""}{e.division_label}</span>
                  {line && <span className="text-[14px] text-portal-sub">{line}</span>}
                </span>
                <Chip tone={status.tone} shape="md">{status.label}</Chip>
              </div>
              {((results && canEnterResult(e)) || canWithdraw(e)) && (
                <div className="flex flex-wrap gap-2">
                  {results && canEnterResult(e) && (
                    <button type="button" onClick={() => setResultFor(e)} className={cn(SECONDARY_BTN, "min-h-11 px-4 text-[14px]")}>
                      {e.result ? "Change result" : "Add result"}
                    </button>
                  )}
                  {canWithdraw(e) && (
                    <button type="button" onClick={() => setWithdrawFor(e)} className="min-h-11 border-0 bg-transparent px-2 text-[14px] font-semibold text-portal-red">Withdraw</button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <OwnResultDialog entry={heldResult ?? null} open={!!resultFor} onOpenChange={(o) => !o && setResultFor(null)} desktop={desktop} />
      <WithdrawEntryDialog entry={heldWithdraw ?? null} open={!!withdrawFor} onOpenChange={(o) => !o && setWithdrawFor(null)} desktop={desktop} />
    </section>
  );
}
