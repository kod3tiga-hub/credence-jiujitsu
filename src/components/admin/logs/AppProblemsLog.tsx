import { useState } from "react";
import { Check, Copy, ShieldCheck } from "lucide-react";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { RecordLink } from "@/components/admin/RecordLink";
import { StatusChip } from "@/components/shared/StatusChip";
import { CoachChip } from "@/components/shared/CoachChip";
import DataPaginationControls from "@/components/shared/DataPaginationControls";
import { loadFailed } from "@/lib/recoveryHelp";
import { formatDateTimeJakarta } from "@/lib/format";
import {
  APP_PROBLEMS_LIST_DAYS,
  appProblemLabel,
  appProblemReport,
  problemRecoveryMeta,
  staffRoleLabel,
} from "@/lib/appProblems";
import { useAppProblemsList, type AppProblemListRow } from "@/hooks/useAppProblems";
import { useAccountRecordTarget } from "@/hooks/useAccountRecordTarget";

/**
 * Who ran into it, linked to their page: a member to Member Detail, a coach to Coach
 * Detail (marked), a sub-admin to their staff page; staff show their role, a full admin is plain text.
 */
function Who({ row }: { row: AppProblemListRow }) {
  const targetOf = useAccountRecordTarget();
  const name = row.user?.full_name || "Unknown account";
  const staff = staffRoleLabel(row.role);
  return (
    <span className="inline-flex items-center gap-1.5">
      <RecordLink to={targetOf(row.user_id)} className="font-semibold">{name}</RecordLink>
      {row.role === "coach" ? (
        <CoachChip />
      ) : (
        staff && (
          <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-foreground">
            {staff}
          </span>
        )
      )}
    </span>
  );
}

/** Copies the row's developer text (`appProblemReport()`) and says so in place. */
function CopyRowDetails({ row }: { row: AppProblemListRow }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(appProblemReport(row));
      setState("copied");
    } catch {
      setState("failed");
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      data-help="logs-problems-copy"
      className="inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-foreground/60 hover:text-foreground"
    >
      {state === "copied" ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
      {state === "copied" ? "Copied" : state === "failed" ? "Couldn't copy" : "Copy details"}
    </button>
  );
}

/**
 * System Logs → **App Problems**: every failure the log keeps (30
 * days), newest first - when, who, which page, what, whether they got past it, and *Copy details*
 * for the developer. Admins only; the page does not offer the tab to a moderator.
 */
export default function AppProblemsLog() {
  const query = useAppProblemsList();
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [page, setPage] = useState(1);

  if (loadFailed(query)) return <AdminLoadFailed title="Couldn't load the app problems" queries={[query]} />;
  if (query.isPending)
    return (
      <div className="space-y-2">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-16 animate-pulse rounded-xl bg-muted/30" />
        ))}
        <AdminSlowLine />
      </div>
    );

  const rows = query.data;
  const totalPages = Math.max(1, Math.ceil(rows.length / rowsPerPage));
  const current = Math.min(page, totalPages);
  const shown = rows.slice((current - 1) * rowsPerPage, current * rowsPerPage);

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Failures people ran into in the app over the last {APP_PROBLEMS_LIST_DAYS} days, newest first. Only admins see this.
      </p>
      <div data-help="logs-problems-table" className="overflow-hidden rounded-xl bg-muted/30">
        {rows.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground">
            <ShieldCheck className="mx-auto mb-4 h-16 w-16 opacity-50" aria-hidden />
            <p>No problems recorded in the last {APP_PROBLEMS_LIST_DAYS} days.</p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px]">
                <thead className="bg-muted/50">
                  <tr className="border-b border-accent/20">
                    <th className="p-3 text-left text-xs font-black">When</th>
                    <th className="p-3 text-left text-xs font-black">Who</th>
                    <th className="p-3 text-left text-xs font-black">Page</th>
                    <th className="p-3 text-left text-xs font-black">What</th>
                    <th className="p-3 text-left text-xs font-black">Recovered</th>
                    <th className="p-3 text-left text-xs font-black">
                      <span className="sr-only">Details</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((row) => {
                    const recovery = problemRecoveryMeta(row.recovered_at);
                    return (
                      <tr key={row.id} data-help="logs-problems-row" data-help-private className="border-b border-accent/10 text-sm">
                        <td className="whitespace-nowrap p-3 text-muted-foreground">{formatDateTimeJakarta(row.occurred_at)}</td>
                        <td className="p-3">
                          <Who row={row} />
                        </td>
                        <td className="p-3 font-mono text-xs text-muted-foreground">{row.path || "—"}</td>
                        <td className="p-3">{appProblemLabel(row.what, row.kind)}</td>
                        <td className="p-3">
                          <StatusChip tone={recovery.tone}>{recovery.label}</StatusChip>
                        </td>
                        <td className="p-3 text-right">
                          <CopyRowDetails row={row} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="border-t border-accent/10 px-4 py-3">
              <DataPaginationControls
                totalItems={rows.length}
                currentPage={current}
                totalPages={totalPages}
                rowsPerPage={rowsPerPage}
                onRowsPerPageChange={(n) => {
                  setRowsPerPage(n);
                  setPage(1);
                }}
                onPageChange={setPage}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
