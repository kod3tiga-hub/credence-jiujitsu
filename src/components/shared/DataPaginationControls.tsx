import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChevronLeft, ChevronRight } from "lucide-react";

type DataPaginationControlsProps = {
  totalItems: number;
  currentPage: number;
  totalPages: number;
  rowsPerPage: number;
  onRowsPerPageChange: (rows: number) => void;
  onPageChange: (page: number) => void;
  itemLabel?: string;
};

export default function DataPaginationControls({
  totalItems,
  currentPage,
  totalPages,
  rowsPerPage,
  onRowsPerPageChange,
  onPageChange,
  itemLabel = "data",
}: DataPaginationControlsProps) {
  const start = totalItems === 0 ? 0 : (currentPage - 1) * rowsPerPage + 1;
  const end = totalItems === 0 ? 0 : Math.min(currentPage * rowsPerPage, totalItems);

  return (
    <div className="flex items-center justify-center gap-x-3 gap-y-2 pt-3 text-sm text-muted-foreground flex-wrap">
      <div className="flex items-center gap-2">
        <span>Show</span>
        <Select value={String(rowsPerPage)} onValueChange={(v) => { onRowsPerPageChange(Number(v)); onPageChange(1); }}>
          <SelectTrigger className="h-8 w-[68px] rounded-xl bg-card border-border text-sm focus:ring-0 focus:ring-offset-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="5">5</SelectItem>
            <SelectItem value="10">10</SelectItem>
            <SelectItem value="20">20</SelectItem>
            <SelectItem value="50">50</SelectItem>
          </SelectContent>
        </Select>
        <span>{itemLabel}</span>
      </div>

      <div className="hidden sm:block w-px h-5 bg-border" aria-hidden />

      <span className="text-xs">Showing {start}–{end} of {totalItems}</span>

      <div className="hidden sm:block w-px h-5 bg-border" aria-hidden />

      <span className="text-xs">Page {currentPage} of {totalPages}</span>

      <div className="hidden sm:block w-px h-5 bg-border" aria-hidden />

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, currentPage - 1))}
          disabled={currentPage <= 1}
          aria-label="Previous page"
          className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors disabled:opacity-30 disabled:pointer-events-none"
        >
          <ChevronLeft className="w-4 h-4 text-foreground" />
        </button>
        <button
          type="button"
          onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
          disabled={currentPage >= totalPages}
          aria-label="Next page"
          className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors disabled:opacity-30 disabled:pointer-events-none"
        >
          <ChevronRight className="w-4 h-4 text-foreground" />
        </button>
      </div>
    </div>
  );
}
