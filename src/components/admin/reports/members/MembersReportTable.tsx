import { StatusChip } from "@/components/shared/StatusChip";
import { AUDIENCE_TAG_CLASS } from "@/lib/tagStyles";
import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { formatIDR } from "@/lib/format";
import { BELT_COLOR_ORDER, beltDotBackground, beltName, isBeltColor, type BeltColor } from "@/lib/beltUtils";
import BeltAvatar from "@/components/shared/BeltAvatar";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import DataPaginationControls from "@/components/shared/DataPaginationControls";
import { Search } from "lucide-react";
import { SortIcon } from "@/components/shared/SortIcon";
import ReportViewAllButton from "@/components/admin/reports/ReportViewAllButton";
import ReportCardTitle from "@/components/admin/reports/ReportCardTitle";
import { selectMemberTableData, type MemberTableRow } from "./membersReportSelectors";
import { FORM_INPUT_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { RECORD_ROW_CLS, RecordRowLink, useRecordPathResolver } from "@/components/admin/RecordLink";
import { FROM_REPORT_STATE } from "@/lib/recordLinks";

type SortDir = "asc" | "desc";
type SortCol =
  | "name" | "contact" | "belt" | "status" | "plan"
  | "joined" | "until" | "attended" | "payment";

interface Props {
  rows: MemberTableRow[];
  formatDate: (value: string | null) => string;
  /** Changing this string resets the local filters (e.g. when the period changes). */
  resetSignal?: string;
  /** Preview mode: hide filters + pagination, show only the first few rows; the title opens the full list. */
  preview?: boolean;
  /** Rows shown in preview mode. */
  previewLimit?: number;
  /** Called when the preview title is clicked. */
  onShowMore?: () => void;
  /**
   * Opens the Member Attendance report: this link is its way in from the Member tab.
   */
  onOpenAttendance?: () => void;
}

const DEFAULT_ROWS_PER_PAGE = 50;

const STATUS_ORDER = ["active", "trial", "expired", "inactive", "none"];
const STATUS_LABELS: Record<string, string> = {
  active: "Active",
  trial: "Trial",
  expired: "Expired",
  inactive: "Inactive",
  none: "No Membership",
};

const beltOptionLabel = (belt: string): string =>
  belt === "no_belt" ? "No Belt" : isBeltColor(belt) ? beltName(belt) : belt.charAt(0).toUpperCase() + belt.slice(1);

export default function MembersReportTable({ rows, formatDate, resetSignal, preview = false, previewLimit = 5, onShowMore, onOpenAttendance }: Props) {
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterBelt, setFilterBelt]     = useState("all");
  const [search, setSearch]             = useState("");
  const [sortCol, setSortCol]           = useState<SortCol>("attended");
  const [sortDir, setSortDir]           = useState<SortDir>("desc");
  const [page, setPage]                 = useState(1);
  const [rowsPerPage, setRowsPerPage]   = useState(DEFAULT_ROWS_PER_PAGE);
  const pathOf = useRecordPathResolver();

  useEffect(() => {
    setFilterStatus("all");
    setFilterBelt("all");
    setSearch("");
    setPage(1);
  }, [resetSignal]);

  useEffect(() => { setPage(1); }, [filterStatus, filterBelt, search, sortCol, sortDir]);

  // Filter option lists (derived from loaded rows)

  const statusOptions = useMemo(() => {
    const present = new Set(rows.map((r) => r.statusKey));
    const ordered = STATUS_ORDER.filter((s) => present.has(s));
    const extras = [...present].filter((s) => !STATUS_ORDER.includes(s)).sort();
    return [...ordered, ...extras];
  }, [rows]);

  const beltOptions = useMemo(() => {
    const present = new Set(rows.map((r) => r.beltRank));
    const ordered = BELT_COLOR_ORDER.filter((b) => present.has(b)) as string[];
    if (present.has("no_belt")) ordered.push("no_belt");
    const extras = [...present].filter((b) => b !== "no_belt" && !BELT_COLOR_ORDER.includes(b as BeltColor)).sort();
    return [...ordered, ...extras];
  }, [rows]);

  const filteredRows = useMemo(() => {
    const filtered = selectMemberTableData(rows, { status: filterStatus, belt: filterBelt, search });
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortCol) {
        case "name":     cmp = a.name.localeCompare(b.name); break;
        case "contact":  cmp = (a.email ?? "").localeCompare(b.email ?? ""); break;
        case "belt":     cmp = a.beltSort - b.beltSort; break;
        case "status":   cmp = a.statusLabel.localeCompare(b.statusLabel); break;
        case "plan":     cmp = (a.planName ?? "").localeCompare(b.planName ?? ""); break;
        case "joined":   cmp = (a.joinedDate ?? "").localeCompare(b.joinedDate ?? ""); break;
        case "until":    cmp = (a.endDate ?? "").localeCompare(b.endDate ?? ""); break;
        case "attended": cmp = a.attendance - b.attendance; break;
        case "payment":  cmp = (a.lastPaymentDate ?? "").localeCompare(b.lastPaymentDate ?? ""); break;
      }
      // Stable tiebreak by name so equal values keep a deterministic order.
      if (cmp === 0) cmp = a.name.localeCompare(b.name);
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [rows, filterStatus, filterBelt, search, sortCol, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / rowsPerPage));
  const safePage   = Math.min(page, totalPages);
  const pagedRows  = preview
    ? filteredRows.slice(0, previewLimit)
    : filteredRows.slice((safePage - 1) * rowsPerPage, safePage * rowsPerPage);

  const handleSort = (col: SortCol) => {
    if (sortCol === col) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortCol(col); setSortDir(col === "name" || col === "contact" ? "asc" : "desc"); }
  };

  const hasFilters = filterStatus !== "all" || filterBelt !== "all" || search.trim() !== "";

  return (
    <div className="space-y-4">
      {/*  Filters  */}
      <div data-help="report-all-members-filters" className={cn("flex items-center gap-2 overflow-x-auto", preview && "hidden")}>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, phone…"
            className={cn(FORM_INPUT_CLS, "h-9 w-[240px] pl-9 text-xs")}
          />
        </div>

        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger className={cn(
            FORM_SELECT_TRIGGER_CLS, "h-9 min-w-[150px] text-xs",
            filterStatus !== "all" && "border-accent bg-accent/5",
          )}>
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {statusOptions.map((s) => (
              <SelectItem key={s} value={s}>{STATUS_LABELS[s] ?? s}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={filterBelt} onValueChange={setFilterBelt}>
          <SelectTrigger className={cn(
            FORM_SELECT_TRIGGER_CLS, "h-9 min-w-[140px] text-xs",
            filterBelt !== "all" && "border-accent bg-accent/5",
          )}>
            <SelectValue placeholder="All belts" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All belts</SelectItem>
            {beltOptions.map((b) => (
              <SelectItem key={b} value={b}>
                <span className="inline-flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full border border-white/20 shrink-0" style={{ background: beltDotBackground(b) }} />
                  {beltOptionLabel(b)}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {hasFilters && (
          <button
            type="button"
            onClick={() => { setFilterStatus("all"); setFilterBelt("all"); setSearch(""); }}
            className="rounded-xl bg-card border border-border px-3 py-2 text-xs font-semibold text-muted-foreground hover:border-accent/50 hover:text-foreground transition-colors shrink-0"
          >
            Clear
          </button>
        )}

        {hasFilters && (
          <span className="text-xs text-muted-foreground/50 shrink-0">
            {filteredRows.length} of {rows.length} members
          </span>
        )}
      </div>

      {/*  Member directory table  */}
      <div data-help="report-all-members-table" className="bg-card rounded-xl overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-white/[0.06]">
          <ReportCardTitle className="text-base font-black tracking-wide text-foreground" data-help="report-all-members-more" onShowMore={preview ? onShowMore : undefined}>ALL MEMBERS</ReportCardTitle>
          <div className="flex items-center gap-3">
            <span className="text-xs text-muted-foreground">{filteredRows.length} members</span>
            {onOpenAttendance && (
              <ReportViewAllButton data-help="report-all-members-attendance" label="Attendance report" onClick={onOpenAttendance} />
            )}
          </div>
        </div>

        {filteredRows.length === 0 ? (
          <p className="text-sm text-muted-foreground px-5 py-8">
            No members found for the selected filters.
          </p>
        ) : (
          <>
            <div
              className="overflow-x-auto
                [&::-webkit-scrollbar]:h-1.5
                [&::-webkit-scrollbar-track]:bg-transparent
                [&::-webkit-scrollbar-thumb]:bg-sage/40
                [&::-webkit-scrollbar-thumb]:rounded-full
                [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
              style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}
            >
              <table className="w-full min-w-[980px]">
                <thead className="bg-muted/50 sticky top-0 z-10">
                  <tr className="border-b border-accent/20">
                    {(
                      [
                        { col: "name",     label: "Member",       right: false },
                        { col: "contact",  label: "Contact",      right: false },
                        { col: "belt",     label: "Belt",         right: false },
                        { col: "status",   label: "Status",       right: false },
                        { col: "plan",     label: "Plan",         right: false },
                        { col: "joined",   label: "Joined",       right: false },
                        { col: "until",    label: "Active until", right: false },
                        { col: "attended", label: "Attended",     right: true  },
                        { col: "payment",  label: "Last payment", right: true  },
                      ] as { col: SortCol; label: string; right: boolean }[]
                    ).map(({ col, label, right }) => (
                      <th
                        key={col}
                        onClick={() => handleSort(col)}
                        className={cn(
                          "p-3 font-black text-xs cursor-pointer select-none hover:text-foreground whitespace-nowrap transition-colors",
                          right ? "text-right" : "text-left",
                        )}
                      >
                        <span className="inline-flex items-center">
                          {label}
                          <SortIcon col={col} sortCol={sortCol} sortDir={sortDir} />
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pagedRows.map((row) => (
                    <Tooltip key={row.id} delayDuration={400}>
                      <TooltipTrigger asChild>
                        <tr
                          data-help="report-all-members-row"
                          className={cn("border-b border-accent/10", pathOf({ type: "member", id: row.id }) && RECORD_ROW_CLS)}
                        >
                          {/* Member - avatar + name */}
                          <td data-help-private className="p-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <BeltAvatar
                                imageUrl={row.avatarUrl || undefined}
                                beltRank={row.beltRank === "no_belt" ? "white" : row.beltRank}
                                stripes={row.beltStripes}
                                size="xs"
                                name={row.name}
                                division={row.memberType === "child" ? "kids" : "adult"}
                              />
                              <div className="min-w-0">
                                <p className="text-sm font-bold truncate max-w-[180px] flex items-center gap-1.5">
                                  {/* A child row carries its members.id, which Member Detail opens like an account id. */}
                                  <RecordRowLink to={{ type: "member", id: row.id }} state={FROM_REPORT_STATE} className="truncate">{row.name}</RecordRowLink>
                                  {row.memberType === "child" && (
                                    <span className={cn("shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold", AUDIENCE_TAG_CLASS.kids)}>Kids</span>
                                  )}
                                </p>
                                <p className="text-[11px] text-muted-foreground/50 font-mono">{row.id.slice(0, 8)}</p>
                              </div>
                            </div>
                          </td>

                          {/* Contact */}
                          <td data-help-private className="p-3">
                            <div className="text-xs leading-5">
                              <p className="truncate max-w-[200px]">{row.email || "—"}</p>
                              <p className="text-muted-foreground">{row.phone || "—"}</p>
                            </div>
                          </td>

                          {/* Belt */}
                          <td className="p-3 whitespace-nowrap">
                            <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                              <span
                                className="w-2.5 h-2.5 rounded-full border border-white/20 shrink-0"
                                style={{ background: beltDotBackground(row.beltRank) }}
                              />
                              {row.beltLabel}
                            </span>
                          </td>

                          {/* Status */}
                          <td className="p-3 whitespace-nowrap">
                            <StatusChip tone={row.statusTone} className="px-2 text-[10px] font-bold tracking-wide">
                              {row.statusLabel}
                            </StatusChip>
                          </td>

                          {/* Plan */}
                          <td className="p-3 text-sm text-muted-foreground whitespace-nowrap">
                            <span className="truncate inline-block max-w-[160px] align-bottom">{row.planName || "—"}</span>
                          </td>

                          {/* Joined */}
                          <td className="p-3 text-sm text-muted-foreground whitespace-nowrap tabular-nums">
                            {formatDate(row.joinedDate)}
                          </td>

                          {/* Active until */}
                          <td className="p-3 text-sm text-muted-foreground whitespace-nowrap tabular-nums">
                            {formatDate(row.endDate)}
                          </td>

                          {/* Attended (period) */}
                          <td className={cn(
                            "p-3 text-sm text-right font-bold tabular-nums",
                            row.attendance === 0 ? "text-muted-foreground/40" : "text-accent",
                          )}>
                            {row.attendance.toLocaleString("id-ID")}
                          </td>

                          {/* Last payment */}
                          <td className="p-3 text-right whitespace-nowrap">
                            {row.lastPaymentAmount != null ? (
                              <div className="text-xs leading-5">
                                <p className="text-sm font-bold tabular-nums">{formatIDR(row.lastPaymentAmount)}</p>
                                <p className="text-muted-foreground tabular-nums">{formatDate(row.lastPaymentDate)}</p>
                              </div>
                            ) : (
                              <span className="text-sm text-muted-foreground/40">—</span>
                            )}
                          </td>
                        </tr>
                      </TooltipTrigger>
                      <TooltipContent side="bottom">Click to open member detail</TooltipContent>
                    </Tooltip>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination (full mode only - preview opens the full list from its title) */}
            {!preview && (
              <div className="px-5 pb-4 border-t border-white/[0.06] pt-2">
                <DataPaginationControls
                  totalItems={filteredRows.length}
                  currentPage={safePage}
                  totalPages={totalPages}
                  rowsPerPage={rowsPerPage}
                  onRowsPerPageChange={(r) => { setRowsPerPage(r); setPage(1); }}
                  onPageChange={setPage}
                  itemLabel="members"
                />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
