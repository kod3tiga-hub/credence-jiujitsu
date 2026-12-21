import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Download, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { showFailureToast } from "@/components/shared/failureToast";

export type ExportFormat = "xlsx" | "csv" | "pdf";

const FORMAT_LABELS: Record<ExportFormat, string> = {
  xlsx: "Download as Excel",
  csv: "Download as CSV",
  pdf: "Download as PDF",
};

interface ExportButtonProps<F extends ExportFormat> {
  /** May return a promise - the button shows a spinner until it settles and reports a failure. */
  onExport: (format: F) => void | Promise<void>;
  /** The menu items, in order. Reports use Excel + PDF; older pages still offer CSV + PDF. */
  formats?: readonly F[];
  disabled?: boolean;
  align?: "start" | "center" | "end";
  className?: string;
  ariaLabel?: string;
}

/**
 * Universal export action button.
 * Icon-only trigger; on press, shows a small popover menu to pick a file format.
 * Use everywhere a page exposes an "Export" action so styling stays consistent.
 */
export default function ExportButton<F extends ExportFormat = "csv" | "pdf">({
  onExport,
  formats = ["csv", "pdf"] as unknown as readonly F[],
  disabled,
  align = "end",
  className,
  ariaLabel = "Export",
}: ExportButtonProps<F>) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleSelect = async (format: F) => {
    setOpen(false);
    setBusy(true);
    try {
      await onExport(format);
    } catch (error) {
      // Only the admin panel uses this button, so Copy details is the help.
      showFailureToast({ title: "Couldn't create the file", error });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled || busy}
          aria-label={ariaLabel}
          aria-busy={busy || undefined}
          className={cn(
            "rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors",
            "disabled:opacity-50 disabled:pointer-events-none",
            className,
          )}
        >
          {busy
            ? <Loader2 className="w-4 h-4 text-foreground animate-spin" />
            : <Download className="w-4 h-4 text-foreground" />}
        </button>
      </PopoverTrigger>
      <PopoverContent align={align} className="w-52 p-1 rounded-xl">
        {formats.map((format) => {
          const Icon = format === "pdf" ? FileText : FileSpreadsheet;
          return (
            <button
              key={format}
              type="button"
              onClick={() => void handleSelect(format)}
              className={cn(
                "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm outline-none",
                "text-foreground hover:bg-muted active:text-accent",
              )}
            >
              <Icon className="w-4 h-4 text-muted-foreground" />
              {FORMAT_LABELS[format]}
            </button>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}
