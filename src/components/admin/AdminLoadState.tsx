import { useQueryClient } from "@tanstack/react-query";
import { RecoveryBox } from "@/components/shared/RecoveryBox";
import { SlowConnectionLine } from "@/components/shared/SlowConnectionLine";
import { cn } from "@/lib/utils";
import { loadError, restartLoading, retryLoad, type LoadSource } from "@/lib/recoveryHelp";

/**
 * What a failed read leaves untouched. A page that fails to load has
 * only read, so nothing in the database changed - the sentence says that and no more.
 */
export const ADMIN_LOAD_SAFETY = "Nothing was changed — the data is still there; this page just couldn't read it.";
/** A report's version: the figures are not shown rather than shown as zeros. */
export const REPORT_LOAD_SAFETY = "Nothing was changed — this period just isn't shown until its figures load, so nothing reads as zero.";

/**
 * An admin page or section whose data failed to load (`loadFailed`): the recovery box in place
 * of its content - never an empty table or a row of zeros. Try again re-runs the
 * queries that failed; Copy details carries the first failure's error for the developer.
 * Render it after the page's header where the page has one (a page without a header returns it alone).
 */
export function AdminLoadFailed({ title, queries, safety = ADMIN_LOAD_SAFETY, className }: {
  /** "Couldn't load the members". */
  title: string;
  /** What `loadFailed()` was asked. */
  queries: LoadSource[];
  safety?: string;
  className?: string;
}) {
  return (
    <RecoveryBox
      surface="admin"
      title={title}
      safety={safety}
      error={loadError(...queries)}
      onRetry={() => retryLoad(...queries)}
      className={className}
    />
  );
}

/**
 * The shapes an admin loader takes: `rows` a table or list, `cards` a card grid,
 * `detail` a drawer or profile (a header block over rows), `lines` a small section inside one.
 */
export type AdminLoadingPreset = "rows" | "cards" | "detail" | "lines";

const PULSE = "animate-pulse bg-muted/30";

/**
 * Pulse blocks in the shape of what is coming - the admin's one loading style; a spinner belongs only in a button or on one item. `slow` adds the slow-connection
 * line under the blocks for a page's or a section's first load.
 */
export function AdminLoading({ preset = "rows", count, slow = false, className }: {
  preset?: AdminLoadingPreset;
  /** How many rows, cards or lines (each preset has its own default). */
  count?: number;
  slow?: boolean;
  className?: string;
}) {
  const blocks = (n: number) => Array.from({ length: count ?? n }, (_, i) => i);
  return (
    <div className={cn("space-y-3", className)}>
      <div aria-busy="true" aria-label="Loading">
        {preset === "rows" && (
          <div className="space-y-2">
            {blocks(5).map((i) => <div key={i} className={cn("h-12 rounded-xl", PULSE)} />)}
          </div>
        )}
        {preset === "cards" && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {blocks(3).map((i) => <div key={i} className={cn("h-32 rounded-xl", PULSE)} />)}
          </div>
        )}
        {preset === "detail" && (
          <div className="space-y-3 p-4 sm:p-6">
            <div className={cn("h-24 rounded-xl", PULSE)} />
            {blocks(4).map((i) => <div key={i} className={cn("h-10 rounded-xl", PULSE)} />)}
          </div>
        )}
        {preset === "lines" && (
          <div className="space-y-2">
            {blocks(2).map((i) => <div key={i} className={cn("h-3 rounded", PULSE, i % 2 ? "w-1/2" : "w-3/4")} />)}
          </div>
        )}
      </div>
      {slow && <AdminSlowLine />}
    </div>
  );
}

/** `restartLoading()` matches keys by prefix: the empty key is every query on the page. */
const EVERY_QUERY = [[]];

/**
 * The slow-connection line under an admin loader - render it beside the pulse
 * blocks, never instead of them (`AdminLoading slow` does both). Try again restarts every first
 * load still running.
 */
export function AdminSlowLine({ className }: { className?: string }) {
  const queryClient = useQueryClient();
  return <SlowConnectionLine surface="admin" onRetry={() => restartLoading(queryClient, EVERY_QUERY)} className={className} />;
}
