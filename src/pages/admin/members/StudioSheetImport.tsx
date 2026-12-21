import { StatusChip } from "@/components/shared/StatusChip";
import { STATUS_TONE_CLASS, STATUS_TONE_HOVER_CLASS } from "@/lib/statusTone";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Download, FileDown, FileSpreadsheet, Loader2, RotateCcw, Undo2, Upload, Users, XCircle } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import ThemedDatePicker from "@/components/ui/themed-date-picker";
import { Label } from "@/components/ui/label";
import { useClasses } from "@/hooks/useContent";
import { toast } from "@/hooks/use-toast";
import { failureOf } from "@/lib/failureMessage";
import { showFailureToast } from "@/components/shared/failureToast";
import { invokeEdgeFunction } from "@/lib/edgeFunctions";
import { CURRENT_TERMS_VERSION } from "@/lib/familyPolicy";
import { todayJakartaYmd } from "@/lib/format";
import { FORM_LABEL_CLS, SEGMENTED_GROUP_CLS, SEGMENTED_ITEM_CLS } from "@/lib/formStyles";
import {
  buildFamilies, columnForIssue, countLines, describeTotals, importTotals, rowsFromTable,
  type CellIssue, type ImportFamily, type SheetColumn, type SheetField, type SheetLineResult, type SheetRow,
} from "@/lib/memberImportSheet";
import { downloadImportReview } from "@/lib/memberImportReview";
import { downloadMemberImportTemplate } from "@/lib/memberImportTemplate";
import { readSheetFile } from "@/lib/readSheetFile";
import { cn } from "@/lib/utils";
import { fetchExistingMembers } from "@/services/members/existingMembers";
import type { ImportResult } from "./importResult";

/**
 * Import the studio's registration sheet: the Google Form export (.xlsx or .csv) with its own
 * headers. Rows are grouped into families (memberImportSheet.ts): accounts get a temporary password
 * each, kids under 18 become child members of the account with their email - a parent with no row
 * of their own is made from the "Parent/Guardian Name" column. Sent in batches so a long sheet
 * stays under the server's 500-row limit.
 *
 * The preview is the uploaded file itself, line by line, with every mistake marked on its cell: red
 * = the row is left out, amber = imported with that cell fixed (only changes that lose nothing),
 * grey = checked once the date of birth is fixed. Rows already in the system are recognised
 * (fetchExistingMembers) and skipped.
 */

const BATCH_ROWS = 150;

type View = "all" | "marked" | "left_out";

// Personal data is blurred in the help photos (data-help-private).
const PRIVATE_FIELDS = new Set<SheetField>([
  "full_name", "email", "phone", "date_of_birth", "emergency_contact_name", "emergency_contact_phone",
  "medical_notes", "support_notes", "guardian_name",
]);

export default function StudioSheetImport({ onResult, onLoadedChange }: {
  onResult: (r: ImportResult) => void;
  /** Whether a sheet is loaded - the dialog widens for the preview table. */
  onLoadedChange?: (loaded: boolean) => void;
}) {
  const { data: classes = [] } = useClasses();
  const [fileName, setFileName] = useState("");
  const [table, setTable] = useState<unknown[][] | null>(null);
  const [defaultJoinedAt, setDefaultJoinedAt] = useState(todayJakartaYmd());
  const [acceptTerms, setAcceptTerms] = useState(false);
  // Sheet lines the admin chose not to import.
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  const [view, setView] = useState<View>("all");
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [preparingReview, setPreparingReview] = useState(false);
  // Bumped on every upload, so a sheet is checked against the members in the system now.
  const [uploadId, setUploadId] = useState(0);

  const downloadTemplate = async () => {
    setDownloading(true);
    try {
      await downloadMemberImportTemplate(classes);
    } catch (error) {
      showFailureToast({ title: "Couldn't build the template", error });
    } finally {
      setDownloading(false);
    }
  };

  const sheet = useMemo(() => (table ? rowsFromTable(table) : null), [table]);

  // Tell the dialog when a sheet is on screen, and that it is gone when this tab unmounts.
  const onLoadedChangeRef = useRef(onLoadedChange);
  onLoadedChangeRef.current = onLoadedChange;
  useEffect(() => { onLoadedChangeRef.current?.(!!table); }, [table]);
  useEffect(() => () => onLoadedChangeRef.current?.(false), []);

  // The members already in the system: a row imported before is skipped, and an email or
  // phone that belongs to someone else is marked. Read fresh for every upload.
  const existingQuery = useQuery({
    queryKey: ["member-import-existing", uploadId],
    queryFn: fetchExistingMembers,
    enabled: !!table,
    staleTime: 0,
    gcTime: 0,
    retry: 1,
  });
  const checkingExisting = !!table && existingQuery.isPending;
  const existingFailed = existingQuery.isError;

  const parsed = useMemo(() => {
    if (!sheet) return null;
    const rows = sheet.rows.filter((r) => !skipped.has(r.line));
    const { families, lines } = buildFamilies(rows, {
      today: todayJakartaYmd(), defaultJoinedAt, classes, existing: existingQuery.data ?? null,
    });
    return { families, byLine: new Map(lines.map((l) => [l.line, l])) };
  }, [sheet, skipped, defaultJoinedAt, classes, existingQuery.data]);

  const families = parsed?.families ?? [];
  const totals = importTotals(families);
  const counts = useMemo(() => countLines(parsed?.byLine.values() ?? [], skipped.size), [parsed, skipped]);

  const visibleRows = useMemo(() => {
    if (!sheet || !parsed) return [];
    return sheet.rows.filter((r) => {
      const result = parsed.byLine.get(r.line);
      if (view === "left_out") return result?.status === "left_out";
      if (view === "marked") return !!result?.issues.length;
      return true;
    });
  }, [sheet, parsed, view]);

  const onFile = async (file: File | null) => {
    if (!file) return;
    try {
      const cells = await readSheetFile(file);
      if (cells.length < 2) throw new Error("The sheet has no rows under its header.");
      setTable(cells);
      setFileName(file.name);
      setSkipped(new Set());
      setView("all");
      setUploadId((n) => n + 1);
    } catch (e) {
      showFailureToast({ title: "Couldn't read the file", error: e, next: "Check it is the studio sheet (.xlsx or .csv) and choose it again." });
    }
  };

  // The marked copy of the upload is built only now, in the browser, and handed straight
  // to the download - it is never uploaded or kept.
  const downloadReview = async () => {
    if (!sheet || !parsed || preparingReview) return;
    setPreparingReview(true);
    try {
      // Let the spinner paint before the workbook is built.
      await new Promise((resolve) => setTimeout(resolve, 0));
      await downloadImportReview({
        fileName,
        header: sheet.header,
        columns: sheet.columns,
        rows: sheet.rows,
        results: parsed.byLine,
        totals,
        classes,
        checkedExisting: !!existingQuery.data,
        checkedAt: new Date(),
      }, todayJakartaYmd());
      toast({ title: "Marked file downloaded", description: "Open it in Excel — red cells are mistakes, amber cells were fixed automatically." });
    } catch (error) {
      showFailureToast({ title: "Couldn't build the marked file", error, next: "Nothing was imported. Try again in a moment; if it keeps happening, tap Copy details and send them to the developer." });
    } finally {
      setPreparingReview(false);
    }
  };

  const toggleSkip = (line: number) =>
    setSkipped((s) => {
      const next = new Set(s);
      if (next.has(line)) next.delete(line);
      else next.add(line);
      return next;
    });

  const run = async () => {
    if (families.length === 0) return;
    setImporting(true);
    // Families stay whole inside a batch, so a parent and their kids go together.
    const batches: ImportFamily[][] = [];
    let current: ImportFamily[] = [];
    let size = 0;
    for (const f of families) {
      const n = 1 + f.children.length;
      if (size + n > BATCH_ROWS && current.length) { batches.push(current); current = []; size = 0; }
      current.push(f);
      size += n;
    }
    if (current.length) batches.push(current);

    const total: ImportResult = { created: 0, children_created: 0, duplicates: [], errors: [], accounts: [], children: [], existing: [] };
    try {
      for (let b = 0; b < batches.length; b++) {
        setProgress(batches.length > 1 ? `Batch ${b + 1} of ${batches.length}…` : "");
        const result = await invokeEdgeFunction<ImportResult>(
          "bulk-import-members",
          {
            body: {
              mode: "import",
              families: batches[b].map((f) => ({ account: f.account, children: f.children })),
              accept_terms: acceptTerms,
              terms_version: CURRENT_TERMS_VERSION,
            },
          },
        );
        if (result.success === false) throw failureOf(result);
        const r = result.data;
        total.created += r.created;
        total.children_created = (total.children_created ?? 0) + (r.children_created ?? 0);
        total.duplicates.push(...r.duplicates);
        total.errors.push(...r.errors);
        total.accounts!.push(...(r.accounts ?? []));
        total.children!.push(...(r.children ?? []));
        total.existing!.push(...(r.existing ?? []));
      }
      onResult(total);
    } catch (e) {
      // Batches already sent stay imported - show what got through.
      if (total.created || total.children_created) onResult(total);
      showFailureToast({
        title: total.created || total.children_created ? "The import stopped part-way" : "Couldn't import the sheet",
        error: e,
        // Never "nothing was imported": a lost answer may have imported the last batch. Re-importing is safe either way.
        also: `${total.created || total.children_created ? "The people listed below were imported. " : ""}Importing the sheet again is safe — anyone already imported is skipped as a duplicate.`,
      });
    } finally {
      setImporting(false);
      setProgress("");
    }
  };

  // Every line with a mark - including a note on a row already in the system.
  const marked = [...(parsed?.byLine.values() ?? [])].filter((l) => l.issues.length > 0).length;
  const VIEWS: { value: View; label: string; count: number }[] = [
    { value: "all", label: "All rows", count: sheet?.rows.length ?? 0 },
    { value: "marked", label: "Marked", count: marked },
    { value: "left_out", label: "Left out", count: counts.leftOut },
  ];

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        Upload the registration sheet exported from the studio’s Google Form (.xlsx or .csv). Kids under 18 are
        added under the account with the same email; a parent without a row of their own is created from the
        “Parent/Guardian Name” column. Each account gets a temporary password, shown once after the import.
        No form export? Download the template, fill in its Members sheet and upload it here.
      </p>

      <div className="flex flex-wrap items-end gap-3">
        <label data-help="members-import-sheet-upload" className="rounded-xl bg-card border border-border px-3 py-2 text-xs font-semibold text-foreground hover:border-accent/50 transition-colors flex items-center gap-1.5 cursor-pointer">
          <Upload className="w-3.5 h-3.5" /> {fileName ? "Choose another file" : "Upload .xlsx / .csv"}
          <input type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden"
            onChange={(e) => { void onFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
        </label>
        <button type="button" data-help="members-import-sheet-template" onClick={() => void downloadTemplate()} disabled={downloading}
          className="rounded-xl bg-card border border-border px-3 py-2 text-xs font-semibold text-foreground hover:border-accent/50 transition-colors flex items-center gap-1.5 disabled:opacity-50 disabled:pointer-events-none">
          {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />} Template (.xlsx)
        </button>
        {fileName && <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><FileSpreadsheet className="w-3.5 h-3.5" />{fileName}</span>}
        <div className="space-y-1">
          <Label className={FORM_LABEL_CLS}>Joined date if a row has no timestamp</Label>
          <ThemedDatePicker value={defaultJoinedAt} onChange={setDefaultJoinedAt} allowClear={false} fromYear={2000} maxDate={todayJakartaYmd()} className="h-8 w-44" />
        </div>
      </div>

      {sheet && parsed && (
        <>
          <div className="text-[11px] text-muted-foreground space-y-0.5">
            <p><span className="font-semibold text-foreground">Read:</span> {sheet.recognized.join(" · ") || "—"}</p>
            {sheet.ignored.length > 0 && <p><span className="font-semibold text-foreground">Ignored:</span> {sheet.ignored.join(" · ")}</p>}
          </div>

          {checkingExisting && (
            <p className="text-xs text-muted-foreground flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Checking against the members already in the system…
            </p>
          )}
          {existingFailed && (
            <p className="text-xs text-amber-600 flex items-start gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Could not check the members already in the system, so a row imported before may show as Ready — the import
                itself still refuses it.{" "}
                <button type="button" onClick={() => void existingQuery.refetch()} className="font-semibold underline inline-flex items-center gap-1">
                  <RotateCcw className="w-3 h-3" />Try again
                </button>
              </span>
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className={cn(SEGMENTED_GROUP_CLS, "w-full sm:w-auto")}>
                {VIEWS.map((v) => (
                  <button key={v.value} type="button" onClick={() => setView(v.value)}
                    className={cn(SEGMENTED_ITEM_CLS, "flex-1 sm:flex-none", view === v.value ? "bg-accent text-background" : "text-muted-foreground hover:text-foreground")}>
                    {v.label} <span className="tabular-nums opacity-70">{v.count}</span>
                  </button>
                ))}
              </div>
              {/* Beside the Marked tab and tinted like the marks, so it is found at a glance. */}
              {marked > 0 && (
                <button type="button" data-help="members-import-sheet-review" onClick={() => void downloadReview()} disabled={preparingReview}
                  aria-busy={preparingReview}
                  className={cn(
                    "h-10 rounded-xl border px-4 text-sm font-semibold transition-colors flex items-center gap-2 w-full sm:w-auto justify-center",
                    "disabled:opacity-70 disabled:pointer-events-none",
                    // Red while a line is left out, amber while the marked file only needs a look.
                    STATUS_TONE_CLASS[counts.leftOut > 0 ? "error" : "warning"],
                    STATUS_TONE_HOVER_CLASS[counts.leftOut > 0 ? "error" : "warning"],
                  )}>
                  {preparingReview
                    ? <><Loader2 className="w-4 h-4 animate-spin" /> Preparing marked file…</>
                    : <>
                      <FileDown className="w-4 h-4" /> Download marked file (.xlsx)
                      <span className="rounded-full bg-background/40 px-2 py-0.5 text-[11px] tabular-nums leading-none">
                        {marked} {marked === 1 ? "row" : "rows"}
                      </span>
                    </>}
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-destructive/15 ring-1 ring-inset ring-destructive/70" />Mistake — row left out</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-amber-500/15 ring-1 ring-inset ring-amber-500/70" />Fixed automatically — row imported</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-muted ring-1 ring-inset ring-border" />Note — check it</span>
            </div>
          </div>

          <div data-help="members-import-sheet-preview" className="rounded-xl bg-muted/30 border border-border overflow-hidden">
            <div className="overflow-auto max-h-[60vh]">
              <table className="w-max min-w-full border-separate border-spacing-0">
                <thead className="sticky top-0 z-20">
                  <tr className="text-left">
                    <th className="sticky left-0 z-10 bg-muted p-2 font-black text-[10px] uppercase tracking-wide border-b border-r border-accent/20 min-w-[230px]">
                      Line · Imported as
                    </th>
                    {sheet.columns.map((c) => (
                      <th key={c.index} title={c.label}
                        className="bg-muted p-2 font-black text-[10px] uppercase tracking-wide border-b border-accent/20 max-w-[220px] truncate">
                        {c.label}
                      </th>
                    ))}
                    <th className="bg-muted p-2 border-b border-accent/20 w-16" />
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((row) => (
                    <SheetLine key={row.line} row={row} columns={sheet.columns}
                      result={parsed.byLine.get(row.line) ?? null} onToggleSkip={() => toggleSkip(row.line)} />
                  ))}
                  {visibleRows.length === 0 && (
                    <tr>
                      <td colSpan={sheet.columns.length + 2} className="p-6 text-center text-xs text-muted-foreground">
                        {view === "all" ? "No rows under the header." : "Nothing marked — every row can be imported as it is."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {counts.leftOut > 0 && (
            <p className="text-xs text-destructive flex items-start gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {counts.leftOut} {counts.leftOut === 1 ? "row is" : "rows are"} left out. Fix the red cells in the file and upload it again,
              skip the {counts.leftOut === 1 ? "row" : "rows"}, or add {counts.leftOut === 1 ? "that member" : "those members"} by hand.
              {" "}<span className="text-muted-foreground">Tip: <span className="font-semibold">Download marked file</span> gives you this file
              with every mistake coloured and explained — fix it there and upload it again.</span>
            </p>
          )}

          <label className="flex items-start gap-3 rounded-xl bg-card border border-border px-4 py-3 text-xs cursor-pointer">
            <Checkbox checked={acceptTerms} onCheckedChange={(v) => setAcceptTerms(v === true)} className="mt-0.5" />
            <span>
              These members (and the parents, for the kids) agreed to the Membership Terms and Conditions and the
              Waiver &amp; Release of Liability on the registration form. Leave it unticked and each member is asked to
              sign when they first open the app.
            </span>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1"><Users className="w-3.5 h-3.5 text-accent" />{describeTotals(totals)}</span>
              <span className="inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-green-600" />{counts.ready} ready</span>
              {counts.fixed > 0 && <span className="inline-flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5 text-amber-600" />{counts.fixed} fixed automatically</span>}
              {counts.leftOut > 0 && <span className="inline-flex items-center gap-1"><XCircle className="w-3.5 h-3.5 text-destructive" />{counts.leftOut} left out</span>}
              {counts.already > 0 && <span>{counts.already} already imported</span>}
              {counts.skipped > 0 && <span>{counts.skipped} skipped by you</span>}
            </div>
            <button type="button" data-help="members-import-sheet-submit" onClick={run} disabled={importing || checkingExisting || families.length === 0}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none">
              {importing || checkingExisting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              {importing ? progress || "Importing…" : checkingExisting ? "Checking…" : `Import ${describeTotals(totals)}`}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

const ISSUE_CELL_CLS: Record<CellIssue["level"], string> = {
  error: "bg-destructive/10 ring-1 ring-inset ring-destructive/70",
  warning: "bg-amber-500/10 ring-1 ring-inset ring-amber-500/70",
  note: "bg-muted/60 ring-1 ring-inset ring-border",
};
const ISSUE_TEXT_CLS: Record<CellIssue["level"], string> = {
  error: "text-destructive",
  warning: "text-amber-600",
  note: "text-muted-foreground",
};
const LEVEL_RANK: Record<CellIssue["level"], number> = { error: 0, warning: 1, note: 2 };

/** One line of the uploaded file, as written, with its mistakes marked on their cells. */
function SheetLine({ row, columns, result, onToggleSkip }: {
  row: SheetRow;
  columns: SheetColumn[];
  result: SheetLineResult | null;
  onToggleSkip: () => void;
}) {
  const skipped = result === null;
  // Each mark on the column its value came from; a mark with no column goes beside the line.
  const byColumn = new Map<number, CellIssue[]>();
  const unplaced: CellIssue[] = [];
  for (const issue of result?.issues ?? []) {
    const col = columnForIssue(row, columns, issue.field);
    if (col === null) unplaced.push(issue);
    else byColumn.set(col, [...(byColumn.get(col) ?? []), issue]);
  }
  const leftOut = result?.status === "left_out";

  return (
    <tr className={cn("align-top", skipped && "opacity-40", leftOut && "bg-destructive/[0.04]")}>
      <td className="sticky left-0 z-10 bg-card p-2 border-b border-r border-accent/10 min-w-[230px] max-w-[260px]">
        <div className="flex items-start gap-2">
          <span className="text-[10px] font-semibold tabular-nums text-muted-foreground pt-0.5 w-7 shrink-0">{row.line}</span>
          <div className="min-w-0 space-y-1">
            <ResultBadge result={result} />
            {unplaced.map((issue, i) => (
              <p key={i} className={cn("text-[10px] leading-snug", ISSUE_TEXT_CLS[issue.level])}>{issue.message}</p>
            ))}
          </div>
        </div>
      </td>
      {columns.map((c) => {
        const issues = byColumn.get(c.index) ?? [];
        // The worst mark on the cell sets its colour.
        const level = issues.length ? [...issues].sort((a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level])[0].level : null;
        const value = row.cells[c.index] ?? "";
        return (
          <td key={c.index} className={cn("p-2 border-b border-accent/10 text-xs min-w-[110px] max-w-[220px]", level && ISSUE_CELL_CLS[level])}>
            <span {...(PRIVATE_FIELDS.has(c.field) ? { "data-help-private": true } : {})}
              className={cn("block whitespace-pre-wrap break-words line-clamp-3", value ? "text-foreground" : "text-muted-foreground/50")}
              title={value || undefined}>
              {value || "—"}
            </span>
            {issues.map((issue, i) => (
              <p key={i} className={cn("mt-1 text-[10px] font-medium leading-snug", ISSUE_TEXT_CLS[issue.level])}>{issue.message}</p>
            ))}
          </td>
        );
      })}
      <td className="p-2 border-b border-accent/10 text-right">
        <button type="button" onClick={onToggleSkip}
          className={cn("text-[10px] font-semibold hover:underline inline-flex items-center gap-1", skipped ? "text-foreground" : "text-destructive")}>
          {skipped ? <><Undo2 className="w-3 h-3" />Undo</> : "Skip"}
        </button>
      </td>
    </tr>
  );
}

function ResultBadge({ result }: { result: SheetLineResult | null }) {
  const pill = "px-2 text-[10px]";
  if (!result) return <StatusChip tone="neutral" className={pill}>Skipped</StatusChip>;
  const warnings = result.issues.filter((i) => i.level === "warning").length;
  return (
    <div className="space-y-0.5">
      {result.status === "left_out" ? (
        <StatusChip tone="error" className={pill}>Left out</StatusChip>
      ) : result.status === "already" ? (
        <StatusChip tone="neutral" className={pill}>Already imported — skipped</StatusChip>
      ) : result.status === "child" ? (
        <StatusChip tone="success" className={pill}>Child</StatusChip>
      ) : (
        <StatusChip tone="success" className={pill}>Account</StatusChip>
      )}
      {result.parent && (
        <p className="text-[10px] text-muted-foreground leading-snug">
          of <span data-help-private className="font-medium text-foreground">{result.parent.name}</span>
          {result.parent.line !== null ? ` (line ${result.parent.line})` : result.parent.existing ? " — already in the system" : " — new account from the guardian column"}
        </p>
      )}
      {warnings > 0 && result.status !== "left_out" && (
        <p className="text-[10px] text-amber-600 leading-snug">{warnings} {warnings === 1 ? "cell" : "cells"} fixed automatically</p>
      )}
    </div>
  );
}
