import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Loader2 } from "lucide-react";
import { refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import { toast } from "@/hooks/use-toast";
import { countedResult, type CompetitionEntryRow } from "@/lib/competitions";
import { failureOf } from "@/lib/failureMessage";
import { DRAFT_KEYS, draftCreatedMessage } from "@/lib/newsDrafts";
import { NEWS_ITEMS_KEY } from "@/services/news/newsAdminService";
import {
  NEWS_DRAFTS_MADE_KEY,
  NEWS_DRAFT_SUGGESTIONS_KEY,
  createDraft,
  fetchDraftsMade,
} from "@/services/news/newsDraftService";

const SMALL_BTN = "flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold transition-colors hover:border-accent/50 disabled:pointer-events-none disabled:opacity-50";

/**
 * **Create results article** on a competition: once a result is
 * confirmed, one click writes a Public draft - the medals and the medals per division, athletes tagged by
 * their photo consent - and opens it in the editor. A competition that already has its draft shows
 * **Open results draft** instead. Hidden while no result is confirmed.
 */
export default function ResultsArticleButton({ competitionId, entries }: { competitionId: string; entries: CompetitionEntryRow[] }) {
  const queryClient = useQueryClient();
  const [, setSearchParams] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const madeQuery = useQuery({ queryKey: NEWS_DRAFTS_MADE_KEY, queryFn: fetchDraftsMade, staleTime: 30_000 });

  const key = DRAFT_KEYS.results(competitionId);
  const made = madeQuery.data?.find((d) => d.source_key === key && d.status === "drafted" && d.item_id) ?? null;
  const hasResults = entries.some((e) => countedResult(e) !== null);
  if (!made && !hasResults) return null;

  /** The editor opens on `?item=`; the list is refreshed first so the new draft is in it. */
  const openItem = async (id: string) => {
    await queryClient.invalidateQueries({ queryKey: NEWS_ITEMS_KEY });
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete("competition");
        next.delete("tab");
        next.set("item", id);
        return next;
      },
      { replace: true },
    );
  };

  const create = async () => {
    const title = "Couldn't make the results article";
    if (refusedOffline(title)) return;
    setBusy(true);
    try {
      const result = await createDraft(key);
      if (result.success === false) {
        showFailureToast({ title, error: result.cause ?? failureOf(result), unchanged: "Nothing was saved." });
        return;
      }
      toast({
        title: result.draft.existed ? "That draft was already made" : "Draft made — not published yet",
        description: result.draft.existed ? "Opening it." : draftCreatedMessage(result.draft),
        ...(result.draft.existed ? { tone: "info" as const } : {}),
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: NEWS_DRAFTS_MADE_KEY }),
        queryClient.invalidateQueries({ queryKey: NEWS_DRAFT_SUGGESTIONS_KEY }),
      ]);
      await openItem(result.draft.item_id);
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      data-help="competition-results-article"
      disabled={busy}
      onClick={() => void (made?.item_id ? openItem(made.item_id) : create())}
      className={SMALL_BTN}
    >
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
      {made ? "Open results draft" : "Create results article"}
    </button>
  );
}
