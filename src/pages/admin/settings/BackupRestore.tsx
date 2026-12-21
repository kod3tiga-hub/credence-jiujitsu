import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Database, Download, Upload, AlertTriangle, CheckCircle2 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { useAuthContext } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { errorMessageOf } from "@/lib/appError";
import { answerLost } from "@/lib/recoveryHelp";
import { ownWords } from "@/lib/failureMessage";
import { CopyDetailsButton } from "@/components/shared/RecoveryBox";
import { showFailureToast } from "@/components/shared/failureToast";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from "@/lib/formStyles";
import { fetchAllPages } from "@/lib/supabasePaging";
import {
  BACKUP_TABLES,
  type BackupRow,
  type BackupTableName,
  type RestorePlan,
  type RestoreResult,
  RESTORE_CONFIRM_WORD,
  backupTableLabel,
  checkRestoreLinks,
  describeBackupRow,
  isRestorableTable,
  parseBackupFile,
  planRestore,
  restoreSkipLabel,
} from "@/lib/backupRestore";

const DEFAULT_SELECTED: BackupTableName[] = [
  "users", "classes", "class_schedule", "bookings",
  "payment_history", "membership_plans", "user_memberships",
];

// Backup reads every table alike; the typed client cannot express "one of these tables" for a
// generic select, so this is the one untyped spot. Restore never writes from the browser.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = (name: BackupTableName) => supabase.from(name as any);

type PendingRestore = RestorePlan & {
  fileName: string;
  createdAt: string | null;
  existing: { classIds: Set<string>; coachIds: Set<string> };
  classNames: Map<string, string>;
};

type LastRestore = {
  fileName: string;
  result: RestoreResult;
  /** File rows by table and primary key, to name the skipped ones. */
  rowsById: Map<string, Map<string, BackupRow>>;
  classNames: Map<string, string>;
};

const primaryKey = (name: string) =>
  name === "site_settings" ? "setting_key" : name === "automation_settings" ? "key" : "id";

/**
 * What the Restore dialog says when the restore failed. A refusal is our own wording and nothing
 * changed (one transaction); a lost answer may have restored all the same, so it says so.
 */
function restoreFailureText(error: { code?: string } | null): string {
  if (!error) return "The restore gave no answer. Reload the page and check the tables before trying again.";
  const own = ownWords(error);
  if (own) return `Nothing was changed. ${own}`;
  if (answerLost(error)) return "We didn't hear back from the restore, so it may have run. Reload the page and check the tables before trying again.";
  return "Nothing was changed — the database refused the restore. Tap Copy details and send them to the developer.";
}

export default function BackupRestore() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { user, confirmPassword } = useAuthContext();
  const [selectedTables, setSelectedTables] = useState<BackupTableName[]>(DEFAULT_SELECTED);
  const [backingUp, setBackingUp] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<PendingRestore | null>(null);
  const [ticked, setTicked] = useState<BackupTableName[]>([]);
  const [confirmText, setConfirmText] = useState("");
  const [restorePassword, setRestorePassword] = useState("");
  const [restoreError, setRestoreError] = useState<string | null>(null);
  /** The raw failure behind `restoreError`, for Copy details - never on screen. */
  const [restoreErrorCause, setRestoreErrorCause] = useState<unknown>(null);
  const [lastRestore, setLastRestore] = useState<LastRestore | null>(null);

  const toggleTable = (name: BackupTableName) => {
    setSelectedTables((prev) =>
      prev.includes(name) ? prev.filter((t) => t !== name) : [...prev, name]
    );
  };

  const toggleTicked = (name: BackupTableName) => {
    setTicked((prev) => (prev.includes(name) ? prev.filter((t) => t !== name) : [...prev, name]));
  };

  // Every backup and restore leaves an Activity Log row: who, which tables, how many rows.
  const writeLog = (action: string, details: Record<string, unknown>) =>
    supabase.from("activity_logs").insert({
      user_id: user?.id ?? null,
      action,
      entity_type: "database",
      details: { ...details, happened_at: new Date().toISOString() },
    });

  const handleBackup = async () => {
    if (selectedTables.length === 0) {
      toast({ variant: "destructive", title: "No tables selected", description: "Please select at least one table to backup." });
      return;
    }

    setBackingUp(true);
    try {
      const backupData: { timestamp: string; version: string; tables: Record<string, unknown[]> } = {
        timestamp: new Date().toISOString(),
        version: "1.0",
        tables: {},
      };

      const failedTables: string[] = [];
      const rowCounts: Record<string, number> = {};

      for (const tableName of selectedTables) {
        // Every row, page by page: the API returns at most `max_rows` rows per request, so a
        // plain select("*") would back up only the first thousand.
        let data: unknown[];
        try {
          data = await fetchAllPages<unknown>((from, to) =>
            table(tableName).select("*").order(primaryKey(tableName)).range(from, to),
          );
        } catch (error) {
          console.error(`Error fetching ${tableName}:`, error);
          failedTables.push(tableName);
          continue;
        }
        backupData.tables[tableName] = data;
        rowCounts[tableName] = data.length;
      }

      const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const timestamp = new Date().toISOString().replace(/[:.]/g, "-").split("T").join("-").substring(0, 19);
      a.download = `credence-mat-backup-${timestamp}.json`;
      a.click();
      URL.revokeObjectURL(url);

      const { error: logError } = await writeLog("database_backup", {
        message: `Admin downloaded a backup of ${Object.keys(rowCounts).length} tables`,
        tables: rowCounts,
        failed: failedTables,
      });
      if (logError) console.error("Error logging the backup:", logError);

      if (failedTables.length > 0) {
        toast({
          variant: "destructive",
          title: "Backup completed with errors",
          description: `Could not export: ${failedTables.join(", ")}`,
        });
      } else {
        toast({ title: "Backup complete", description: `${selectedTables.length} tables exported successfully.` });
      }
    } catch (err) {
      showFailureToast({ title: "Couldn't make the backup", error: err, next: "No file was downloaded. Try again in a moment; if it keeps happening, tap Copy details and send them to the developer." });
    } finally {
      setBackingUp(false);
    }
  };

  const closeRestoreDialog = () => {
    setPendingRestore(null);
    setTicked([]);
    setConfirmText("");
    setRestorePassword("");
    setRestoreError(null);
    setRestoreErrorCause(null);
  };

  // Read the file and compare it with the database BEFORE asking for confirmation, so the
  // dialog shows what is in the file, what the database has now, and what cannot be put back.
  const prepareRestore = async (file: File) => {
    setPreparing(true);
    try {
      const parsed = parseBackupFile(await file.text());
      if (!parsed.success) {
        toast({ variant: "destructive", title: "Restore failed", description: parsed.error });
        return;
      }

      const names = Object.keys(parsed.backup.tables).filter(isRestorableTable);
      const [counts, classes, coaches] = await Promise.all([
        Promise.all(
          names.map(async (name) => {
            const { count, error } = await table(name).select("*", { count: "exact", head: true });
            return [name, error ? null : count ?? 0] as const;
          }),
        ),
        supabase.from("classes").select("id, name"),
        supabase.from("coaches").select("id"),
      ]);
      if (classes.error || coaches.error) {
        // Read before the confirmation dialog, so nothing has been put back yet.
        showFailureToast({
          title: "Couldn't check the backup against the database",
          error: classes.error ?? coaches.error,
          next: "Nothing was restored. Try again in a moment; if it keeps happening, tap Copy details and send them to the developer.",
        });
        return;
      }

      const plan = planRestore(parsed.backup.tables, Object.fromEntries(counts));
      if (plan.tables.length === 0) {
        toast({
          variant: "destructive",
          title: "Nothing to restore",
          description: plan.backupOnly.length > 0
            ? "This file holds only tables that come back from a database snapshot, not from this page."
            : "This file holds no table this page restores.",
        });
        return;
      }

      const classNames = new Map(classes.data.map((c) => [c.id, c.name]));
      for (const row of parsed.backup.tables.classes ?? []) {
        if (typeof row.id === "string" && typeof row.name === "string" && !classNames.has(row.id)) {
          classNames.set(row.id, row.name);
        }
      }

      setTicked([]);
      setPendingRestore({
        ...plan,
        fileName: file.name,
        createdAt: parsed.backup.createdAt,
        existing: { classIds: new Set(classes.data.map((c) => c.id)), coachIds: new Set(coaches.data.map((c) => c.id)) },
        classNames,
      });
    } catch (err) {
      showFailureToast({ title: "Couldn't read the backup file", error: err, next: "Nothing was restored. Check it is a backup downloaded from this page and choose it again." });
    } finally {
      setPreparing(false);
    }
  };

  const openRestorePicker = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json";
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) void prepareRestore(file);
    };
    input.click();
  };

  const tablesToRestore = useMemo(
    () => pendingRestore?.tables.filter((t) => ticked.includes(t.name)) ?? [],
    [pendingRestore, ticked],
  );
  const linkProblems = useMemo(
    () => pendingRestore
      ? checkRestoreLinks(tablesToRestore, pendingRestore.existing, pendingRestore.tables.some((t) => t.name === "classes"))
      : [],
    [pendingRestore, tablesToRestore],
  );
  const canConfirmRestore =
    tablesToRestore.length > 0 &&
    linkProblems.length === 0 &&
    confirmText === RESTORE_CONFIRM_WORD &&
    restorePassword.length > 0 &&
    !restoring;

  const handleRestore = async () => {
    if (!pendingRestore || !canConfirmRestore) return;
    setRestoring(true);
    setRestoreError(null);

    const verified = await confirmPassword(restorePassword);
    if (!verified.success) {
      setRestoreError(verified.error);
      setRestorePassword("");
      setRestoring(false);
      return;
    }

    const restore = pendingRestore;
    const chosen = tablesToRestore;

    // Logged before anything changes: if this row cannot be written, nothing is touched.
    const { error: startLogError } = await writeLog("database_restore_started", {
      message: `Admin started a restore of ${chosen.length} tables from ${restore.fileName}`,
      file_name: restore.fileName,
      backup_created_at: restore.createdAt,
      tables: Object.fromEntries(chosen.map((t) => [t.name, { rows_in_file: t.fileCount, rows_before: t.currentCount }])),
      not_restorable: restore.backupOnly,
      ignored: restore.ignored,
    });
    if (startLogError) {
      console.error("Error logging the restore:", startLogError);
      setRestoreError("Could not write the activity log, so nothing was restored. Please try again.");
      setRestoring(false);
      return;
    }

    // One server call, one transaction: every ticked table is put back, or none is.
    const { data, error } = await supabase.rpc("admin_restore_tables", {
      // The rows are the backup file's own JSON, sent back unchanged.
      p_tables: Object.fromEntries(chosen.map((t) => [t.name, t.rows])) as Json,
    });

    const result = (data ?? null) as RestoreResult | null;
    const { error: endLogError } = await writeLog("database_restore", {
      message: error
        ? `Admin's restore from ${restore.fileName} was refused: nothing changed`
        : `Admin restored ${chosen.length} tables from ${restore.fileName}`,
      file_name: restore.fileName,
      result: error ? null : result,
      error: error ? errorMessageOf(error) : null, // the log is for staff and the developer
    });
    if (endLogError) console.error("Error logging the restore result:", endLogError);

    setRestoring(false);
    if (error || !result) {
      setRestoreError(restoreFailureText(error));
      setRestoreErrorCause(error);
      return;
    }

    closeRestoreDialog();
    await queryClient.invalidateQueries();

    const rowsById = new Map<string, Map<string, BackupRow>>();
    for (const t of chosen) {
      const pk = primaryKey(t.name);
      rowsById.set(t.name, new Map(t.rows.map((r) => [String(r[pk]), r])));
    }
    setLastRestore({ fileName: restore.fileName, result, rowsById, classNames: restore.classNames });

    const skipped = Object.values(result).reduce((n, r) => n + r.skipped.length, 0);
    toast({
      title: "Restore complete",
      description: skipped > 0
        ? `${chosen.length} tables put back. ${skipped} rows were left as they are — see the list below.`
        : `${chosen.length} tables put back. No member was notified.`,
    });
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <AdminPageHeader
        title="BACKUP & RESTORE"
        subtitle="Backup and restore your academy database"
      />

      <div data-help="backup-warning" className="rounded-xl border border-orange-500/30 bg-orange-500/10 p-4 flex gap-3">
        <AlertTriangle className="w-5 h-5 text-orange-500 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold text-orange-500 text-sm">Important</p>
          <p className="text-sm text-muted-foreground mt-0.5">
            Always create a backup before making major changes. Restore puts settings and content back
            the way they were in a backup file; members, bookings and payments are never changed from this page.
          </p>
        </div>
      </div>

      <div data-help="backup-tables" className="bg-muted/30 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-accent" />
            <p className="font-semibold text-sm">Select Tables</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-help="backup-select-all"
              onClick={() => setSelectedTables(BACKUP_TABLES.map((t) => t.name))}
              className="rounded-xl bg-card border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:border-accent/50 transition-colors"
            >
              Select All
            </button>
            <button
              type="button"
              data-help="backup-deselect-all"
              onClick={() => setSelectedTables([])}
              className="rounded-xl bg-card border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:border-accent/50 transition-colors"
            >
              Deselect All
            </button>
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-2">
          {BACKUP_TABLES.map((t) => (
            <div
              key={t.name}
              data-help="backup-table-item"
              onClick={() => toggleTable(t.name)}
              className={cn(
                "flex items-center gap-3 px-4 py-3 rounded-xl cursor-pointer border transition-colors",
                selectedTables.includes(t.name)
                  ? "border-accent/40 bg-accent/5"
                  : "border-border bg-card hover:border-accent/30"
              )}
            >
              <Checkbox
                checked={selectedTables.includes(t.name)}
                onCheckedChange={() => toggleTable(t.name)}
                className="pointer-events-none"
              />
              <Label className="cursor-pointer text-sm flex-1">{t.label}</Label>
              {t.group === "backup_only" && (
                <span className="text-[11px] text-muted-foreground">Backup only</span>
              )}
            </div>
          ))}
        </div>

        <div data-help="backup-selected-count" className="mt-4 px-4 py-3 rounded-xl bg-accent/10 border border-accent/20">
          <p className="text-sm">
            <span className="font-bold text-accent">{selectedTables.length}</span>
            <span className="text-muted-foreground"> of {BACKUP_TABLES.length} tables selected</span>
          </p>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-muted/30 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-2">
            <Download className="w-4 h-4 text-accent" />
            <p className="font-semibold text-sm">Create Backup</p>
          </div>
          <p className="text-xs text-muted-foreground mb-4">
            Download a JSON backup of your selected tables. Store it in a safe place.
          </p>
          <button
            type="button"
            data-help="backup-download"
            onClick={handleBackup}
            disabled={backingUp || selectedTables.length === 0}
            className="w-full rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
          >
            <Download className="w-4 h-4" />
            {backingUp ? "Creating backup…" : "Download Backup"}
          </button>
          <p data-help="backup-personal-data" className="text-xs text-muted-foreground mt-3">
            This file holds members' personal data — keep it private and delete old copies.
          </p>
        </div>

        <div className="bg-muted/30 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-2">
            <Upload className="w-4 h-4 text-destructive" />
            <p className="font-semibold text-sm text-destructive">Restore Settings &amp; Content</p>
          </div>
          <p className="text-xs text-muted-foreground mb-4">
            Put chosen settings and content back the way they were in a backup file. Nothing added
            since is deleted, and no member is notified.
          </p>
          <button
            type="button"
            data-help="backup-restore"
            onClick={openRestorePicker}
            disabled={restoring || preparing}
            className="w-full rounded-xl bg-card border border-destructive/40 px-4 py-2.5 text-sm font-semibold text-destructive hover:bg-destructive/10 hover:border-destructive transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
          >
            <Upload className="w-4 h-4" />
            {restoring ? "Restoring…" : preparing ? "Reading file…" : "Restore from File"}
          </button>
        </div>
      </div>

      {/* Result of the last restore */}
      {lastRestore && (
        <div data-help="backup-restore-result" className="bg-muted/30 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-accent" />
            <p className="font-semibold text-sm">Last restore — {lastRestore.fileName}</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-xs">
              <thead className="bg-muted/50">
                <tr className="border-b border-accent/20">
                  <th className="text-left p-2 font-black">Table</th>
                  <th className="text-right p-2 font-black">Put back</th>
                  <th className="text-right p-2 font-black">Reset</th>
                  <th className="text-right p-2 font-black">Unchanged</th>
                  <th className="text-right p-2 font-black">Left as is</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(lastRestore.result).map(([name, r]) => (
                  <tr key={name} className="border-b border-accent/10">
                    <td className="p-2">{backupTableLabel(name)}</td>
                    <td className="p-2 text-right tabular-nums">{r.inserted}</td>
                    <td className="p-2 text-right tabular-nums">{r.updated}</td>
                    <td className="p-2 text-right tabular-nums text-muted-foreground">{r.unchanged}</td>
                    <td className="p-2 text-right tabular-nums">{r.skipped.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {Object.entries(lastRestore.result).some(([, r]) => r.skipped.length > 0) && (
            <div data-help="backup-restore-skipped" className="space-y-2">
              <p className="text-xs font-semibold">Left as they are</p>
              <ul className="space-y-1.5">
                {Object.entries(lastRestore.result).flatMap(([name, r]) =>
                  r.skipped.map((s) => (
                    <li key={`${name}-${s.id}`} className="text-xs">
                      <span className="text-foreground">
                        {backupTableLabel(name)}:{" "}
                        {describeBackupRow(name, lastRestore.rowsById.get(name)?.get(String(s.id)), lastRestore.classNames)}
                      </span>
                      <span className="block text-muted-foreground">{restoreSkipLabel(s.reason)}</span>
                    </li>
                  )),
                )}
              </ul>
            </div>
          )}
        </div>
      )}

      <AlertDialog open={!!pendingRestore} onOpenChange={(open) => { if (!open && !restoring) closeRestoreDialog(); }}>
        <AlertDialogContent className="rounded-3xl sm:rounded-3xl max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-xl font-black tracking-wider">
              <AlertTriangle className="w-5 h-5 text-destructive shrink-0" />
              <span>
                <span className="text-muted-foreground/50">RESTORE</span>{" "}
                <span className="text-foreground">FROM BACKUP</span>
              </span>
            </AlertDialogTitle>
            <AlertDialogDescription>
              Tick the tables to put back the way they were in this file. Anything added since the backup
              is kept, nothing is deleted, and no member is notified. A class members are booked on is left as it is.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {pendingRestore && (
            <div className="space-y-4 text-sm">
              <p data-help="backup-restore-file" className="text-foreground font-medium">
                File: {pendingRestore.fileName}
                {pendingRestore.createdAt && (
                  <span className="block text-xs text-muted-foreground font-normal">
                    Backup taken {new Date(pendingRestore.createdAt).toLocaleString()}
                  </span>
                )}
              </p>

              <div data-help="backup-restore-table" className="bg-muted/30 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                <table className="w-full min-w-[480px]">
                  <thead className="bg-muted/50">
                    <tr className="border-b border-accent/20">
                      <th className="text-left p-2 font-black text-xs">Table</th>
                      <th className="text-right p-2 font-black text-xs">In file</th>
                      <th className="text-right p-2 font-black text-xs">Now</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pendingRestore.tables.map((t) => (
                      <tr
                        key={t.name}
                        onClick={() => toggleTicked(t.name)}
                        className="border-b border-accent/10 align-top cursor-pointer"
                      >
                        <td className="p-2 text-xs">
                          <span className="flex items-center gap-2">
                            <Checkbox
                              checked={ticked.includes(t.name)}
                              onCheckedChange={() => toggleTicked(t.name)}
                              className="pointer-events-none"
                            />
                            <span className="text-foreground">{t.label}</span>
                          </span>
                        </td>
                        <td className="p-2 text-xs text-right tabular-nums text-muted-foreground">{t.fileCount}</td>
                        <td className="p-2 text-xs text-right tabular-nums text-muted-foreground">{t.currentCount ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </div>

              {pendingRestore.backupOnly.length > 0 && (
                <p data-help="backup-restore-backup-only" className="text-xs text-muted-foreground">
                  In the file but not restorable from this page (they come back only from a database snapshot):{" "}
                  {pendingRestore.backupOnly.map(backupTableLabel).join(", ")}
                </p>
              )}
              {pendingRestore.ignored.length > 0 && (
                <p data-help="backup-restore-ignored" className="text-xs text-muted-foreground">
                  Ignored (not a backup table): {pendingRestore.ignored.join(", ")}
                </p>
              )}

              {linkProblems.length > 0 && (
                <ul data-help="backup-restore-links" className="space-y-1 text-xs text-destructive">
                  {linkProblems.map((p) => <li key={p}>{p}</li>)}
                </ul>
              )}

              <div data-help="backup-confirm-word" className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Type {RESTORE_CONFIRM_WORD} to confirm</Label>
                <Input
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder={RESTORE_CONFIRM_WORD}
                  autoComplete="off"
                  className={FORM_INPUT_CLS}
                />
              </div>
              <div data-help="backup-password" className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Your password</Label>
                <Input
                  type="password"
                  value={restorePassword}
                  onChange={(e) => setRestorePassword(e.target.value)}
                  autoComplete="current-password"
                  className={FORM_INPUT_CLS}
                />
              </div>

              {restoreError && (
                <div role="alert" className="space-y-1">
                  <p className="text-xs text-destructive">{restoreError}</p>
                  {restoreErrorCause != null && <CopyDetailsButton error={restoreErrorCause} />}
                </div>
              )}
            </div>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel
              data-help="backup-restore-cancel"
              disabled={restoring}
              className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors h-auto"
            >
              Cancel
            </AlertDialogCancel>
            <button
              type="button"
              data-help="backup-restore-confirm"
              onClick={handleRestore}
              disabled={!canConfirmRestore}
              className="rounded-xl bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90 transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
            >
              <AlertTriangle className="w-4 h-4" />
              {restoring
                ? "Restoring…"
                : tablesToRestore.length === 0
                  ? "Tick a table to restore"
                  : `Yes, Restore ${tablesToRestore.length} ${tablesToRestore.length === 1 ? "Table" : "Tables"}`}
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
