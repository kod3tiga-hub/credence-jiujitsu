import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Sparkles } from "lucide-react";
import { AdminLoadFailed } from "@/components/admin/AdminLoadState";
import { useConfirm } from "@/components/shared/ConfirmDialogProvider";
import { refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import { StatusChip } from "@/components/shared/StatusChip";
import { toast } from "@/hooks/use-toast";
import { failureOf } from "@/lib/failureMessage";
import { DRAFT_KIND_AUDIENCE, DRAFT_KIND_HINT, DRAFT_KIND_LABEL, draftCreatedMessage, type DraftSuggestion } from "@/lib/newsDrafts";
import { NEWS_AUDIENCE_LABEL } from "@/lib/newsItems";
import { loadFailed } from "@/lib/recoveryHelp";
import {
  NEWS_DRAFTS_MADE_KEY,
  NEWS_DRAFT_SUGGESTIONS_KEY,
  createDraft,
  dismissDraft,
  fetchDraftSuggestions,
} from "@/services/news/newsDraftService";

const SMALL_BTN = "flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold transition-colors hover:border-accent/50 disabled:pointer-events-none disabled:opacity-50";
const ACCENT_BTN = "flex items-center gap-1.5 rounded-lg bg-accent px-2.5 py-1.5 text-xs font-semibold text-background transition-colors hover:bg-accent/90 disabled:pointer-events-none disabled:opacity-50";

/**
 * The **Suggested drafts** strip: what the academy could write about
 * now - confirmed competition results, a promotion day, a class with published photos, a new coach, a
 * finished month - each offered once. *Create draft* makes a draft (never a published item) and opens
 * it; *Dismiss* hides the suggestion for good. Hidden while nothing is suggested.
 */
export default function SuggestedDraftsStrip({ onOpenItem }: { onOpenItem: (id: string) => void | Promise<unknown> }) {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const [busy, setBusy] = useState<string | null>(null);
  const query = useQuery({ queryKey: NEWS_DRAFT_SUGGESTIONS_KEY, queryFn: fetchDraftSuggestions, staleTime: 30_000 });

  /** The suggestions, what was already made, and the lists a new draft joins. */
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: NEWS_DRAFT_SUGGESTIONS_KEY }),
      queryClient.invalidateQueries({ queryKey: NEWS_DRAFTS_MADE_KEY }),
      queryClient.invalidateQueries({ queryKey: ["admin", "news-items"] }),
    ]);

  const create = async (row: DraftSuggestion) => {
    const title = "Couldn't make the draft";
    if (refusedOffline(title)) return;
    setBusy(row.source_key);
    try {
      const result = await createDraft(row.source_key);
      if (result.success === false) {
        showFailureToast({ title, error: result.cause ?? failureOf(result), unchanged: "Nothing was saved." });
        return;
      }
      toast({
        title: result.draft.existed ? "That draft was already made" : "Draft made — not published yet",
        description: result.draft.existed ? "Opening it." : draftCreatedMessage(result.draft),
        ...(result.draft.existed ? { tone: "info" as const } : {}),
      });
      await refresh();
      await onOpenItem(result.draft.item_id);
    } finally {
      setBusy(null);
    }
  };

  const dismiss = async (row: DraftSuggestion) => {
    const ok = await confirm({
      title: "DISMISS SUGGESTION",
      description: `“${row.title}” will not be suggested again. You can still make it from the competition's own page.`,
      confirmLabel: "Dismiss",
    });
    if (!ok) return;
    const title = "Couldn't dismiss the suggestion";
    if (refusedOffline(title)) return;
    setBusy(row.source_key);
    try {
      const result = await dismissDraft(row.source_key);
      if (result.success === false) {
        showFailureToast({ title, error: result.cause ?? failureOf(result), unchanged: "Nothing was saved." });
        return;
      }
      await refresh();
    } finally {
      setBusy(null);
    }
  };

  if (loadFailed(query)) return <AdminLoadFailed title="Couldn't load the suggested drafts" queries={[query]} />;
  const rows = query.data ?? [];
  if (rows.length === 0) return null;

  return (
    <div data-help="news-suggestions" className="rounded-xl border border-border bg-card p-4">
      <div className="mb-1 flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-muted-foreground" />
        <p className="text-sm font-semibold">Suggested drafts</p>
        <StatusChip tone="neutral">{rows.length}</StatusChip>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">
        Ready-made drafts from what happened lately. Nothing is published until you do it; people are tagged only when their photo consent allows.
      </p>
      <ul className="space-y-1.5">
        {rows.map((row) => {
          const working = busy === row.source_key;
          return (
            <li key={row.source_key} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg px-2.5 py-2 hover:bg-muted/30" data-help="news-suggestion">
              <StatusChip tone="neutral">{DRAFT_KIND_LABEL[row.draft_kind]}</StatusChip>
              <div className="min-w-[200px] flex-1">
                <p className="text-sm font-semibold">{row.title}</p>
                <p className="text-xs text-muted-foreground">
                  {row.detail} · {DRAFT_KIND_HINT[row.draft_kind]} Starts as {NEWS_AUDIENCE_LABEL[DRAFT_KIND_AUDIENCE[row.draft_kind]]}.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" data-help="news-suggestion-create" disabled={busy !== null} onClick={() => void create(row)} className={ACCENT_BTN}>
                  {working && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Create draft
                </button>
                <button type="button" data-help="news-suggestion-dismiss" disabled={busy !== null} onClick={() => void dismiss(row)} className={SMALL_BTN}>
                  Dismiss
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
