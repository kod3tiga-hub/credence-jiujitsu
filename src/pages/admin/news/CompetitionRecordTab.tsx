import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { AdminLoadFailed, AdminLoading } from "@/components/admin/AdminLoadState";
import { StatBar } from "@/components/admin/StatBar";
import ExportButton from "@/components/shared/ExportButton";
import { CoachChip } from "@/components/shared/CoachChip";
import { StatusChip } from "@/components/shared/StatusChip";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuthContext } from "@/contexts/AuthContext";
import { canAccessAdminPath } from "@/lib/adminAccess";
import {
  COMPETITION_RESULTS,
  DIVISION_FORMATS,
  DIVISION_FORMAT_LABEL,
  EMPTY_RECORD_FILTERS,
  RESULT_LABEL,
  athleteProfilePath,
  competitionRecordDocument,
  filterRecord,
  recordEntries,
  recordSummary,
  recordYears,
  resultMeta,
  type RecordFilters,
  type RecordResultFilter,
} from "@/lib/competitions";
import { formatDate } from "@/lib/format";
import { FORM_INPUT_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { loadFailed } from "@/lib/recoveryHelp";
import { REPORT_FILE_FORMATS, downloadReport, reportFileName } from "@/lib/reportExport";
import { cn } from "@/lib/utils";
import { competitionEntriesKey, fetchCompetitionEntries } from "@/services/news/competitionAdminService";

/**
 * The **Competition record**: every confirmed Credence athlete × competition ×
 * division × result, filtered and downloaded as Excel or PDF. A result counts once staff confirm it.
 * A competition name opens it; an athlete's name opens their member profile (with the Members grant).
 */
export default function CompetitionRecordTab({ onOpenCompetition }: { onOpenCompetition: (competitionId: string) => void }) {
  const { isModerator, managedAdminPermissions } = useAuthContext();
  const canOpenProfiles = canAccessAdminPath("/admin/members", { isModerator, permissions: managedAdminPermissions });
  const [filters, setFilters] = useState<RecordFilters>(EMPTY_RECORD_FILTERS);
  const query = useQuery({ queryKey: competitionEntriesKey(null), queryFn: () => fetchCompetitionEntries(null), staleTime: 0 });
  const all = useMemo(() => recordEntries(query.data ?? []), [query.data]);
  const rows = useMemo(() => filterRecord(all, filters), [all, filters]);
  const summary = recordSummary(rows);
  const years = recordYears(all);
  const set = <K extends keyof RecordFilters>(k: K, v: RecordFilters[K]) => setFilters((f) => ({ ...f, [k]: v }));

  const download = (format: (typeof REPORT_FILE_FORMATS)[number]) => {
    const doc = competitionRecordDocument(rows, filters);
    return downloadReport(doc, format, reportFileName("competition-record", doc.period, format));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl bg-muted/30 px-3 py-2.5" data-help="record-filters">
        <div className="w-full sm:w-32">
          <Select value={filters.year} onValueChange={(v) => set("year", v)}>
            <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "h-8 text-xs")} aria-label="Year">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Every year</SelectItem>
              {years.map((y) => (
                <SelectItem key={y} value={y}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-full sm:w-40">
          <Select value={filters.result} onValueChange={(v) => set("result", v as RecordResultFilter)}>
            <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "h-8 text-xs")} aria-label="Result">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Every result</SelectItem>
              <SelectItem value="medals">Medals only</SelectItem>
              {COMPETITION_RESULTS.map((r) => (
                <SelectItem key={r} value={r}>
                  {RESULT_LABEL[r]}
                </SelectItem>
              ))}
              <SelectItem value="none">No result yet</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="w-full sm:w-36">
          <Select value={filters.format} onValueChange={(v) => set("format", v as RecordFilters["format"])}>
            <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "h-8 text-xs")} aria-label="Gi or No-Gi">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Gi and No-Gi</SelectItem>
              {DIVISION_FORMATS.map((f) => (
                <SelectItem key={f} value={f}>
                  {DIVISION_FORMAT_LABEL[f]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search an athlete, competition or city..."
            value={filters.search}
            onChange={(e) => set("search", e.target.value)}
            className={cn(FORM_INPUT_CLS, "h-8 pl-9 text-xs")}
          />
        </div>
        <div data-help="record-export">
          <ExportButton formats={REPORT_FILE_FORMATS} onExport={download} disabled={!query.isSuccess} ariaLabel="Download the Competition record" />
        </div>
      </div>

      {loadFailed(query) ? (
        <AdminLoadFailed title="Couldn't load the Competition record" queries={[query]} />
      ) : query.isPending ? (
        <AdminLoading preset="rows" slow />
      ) : (
        <>
          <div data-help="record-summary">
            <StatBar
              stats={[
                { label: "Athletes", value: summary.athletes },
                { label: "Competitions", value: summary.competitions },
                { label: "Gold", value: summary.gold },
                { label: "Silver", value: summary.silver },
                { label: "Bronze", value: summary.bronze },
              ]}
            />
          </div>
          <div data-help="record-table" className="overflow-hidden rounded-xl bg-muted/30">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px]">
                <thead className="bg-muted/50">
                  <tr className="border-b border-accent/20">
                    <th className="p-3 text-left text-xs font-black">Date</th>
                    <th className="p-3 text-left text-xs font-black">Competition</th>
                    <th className="p-3 text-left text-xs font-black">Athlete</th>
                    <th className="p-3 text-left text-xs font-black">Division</th>
                    <th className="p-3 text-left text-xs font-black">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-sm text-muted-foreground">
                        {all.length === 0 ? "No confirmed athletes yet. Confirm them on a competition's Athletes & results tab." : "Nothing matches the filters."}
                      </td>
                    </tr>
                  ) : (
                    rows.map((r) => {
                      const result = resultMeta(r.result, r.result_status);
                      const profile = canOpenProfiles ? athleteProfilePath(r) : null;
                      return (
                        <tr key={r.entry_id} className="border-b border-border/40 last:border-0">
                          <td className="whitespace-nowrap p-3 text-sm text-muted-foreground">{formatDate(r.starts_on)}</td>
                          <td className="max-w-[260px] p-3">
                            <button type="button" onClick={() => onOpenCompetition(r.competition_id)} className="line-clamp-2 text-left text-sm font-semibold hover:text-accent">
                              {r.competition_name}
                            </button>
                            {r.city && <p className="text-[11px] text-muted-foreground">{r.city}</p>}
                          </td>
                          <td className="p-3">
                            <span className="flex flex-wrap items-center gap-2">
                              {profile ? (
                                <Link to={profile} className="text-sm font-semibold hover:text-accent" data-help-private>
                                  {r.full_name}
                                </Link>
                              ) : (
                                <span className="text-sm font-semibold" data-help-private>
                                  {r.full_name}
                                </span>
                              )}
                              {r.is_coach && <CoachChip />}
                              {r.is_child && <span className="text-xs text-muted-foreground">Child</span>}
                            </span>
                          </td>
                          <td className="p-3 text-sm text-muted-foreground">{r.division_label}</td>
                          <td className="p-3">
                            <StatusChip tone={result.tone}>{result.label}</StatusChip>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
