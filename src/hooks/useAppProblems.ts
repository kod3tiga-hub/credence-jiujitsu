import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuthContext } from "@/contexts/AuthContext";
import { fetchAllPages } from "@/lib/supabasePaging";
import { todayJakartaYmd } from "@/lib/format";
import { APP_PROBLEMS_LIST_DAYS, problemWeeks, summarizeAppProblems, type AppProblemRow } from "@/lib/appProblems";

/**
 * The failure log for the admin card and the System Logs tab. Only an
 * admin reads it: a moderator's query never runs (the table's policy would answer nothing anyway),
 * and the card and the tab are not drawn for them.
 */
export function useCanSeeAppProblems(): boolean {
  const { isAdmin, isModerator } = useAuthContext();
  return !!isAdmin && !isModerator;
}

/** This week's and last week's problems, summed up for the dashboard card. */
export function useAppProblemsSummary() {
  const enabled = useCanSeeAppProblems();
  const today = todayJakartaYmd();
  return useQuery({
    queryKey: ["admin", "app-problems", "weeks", today],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const { since } = problemWeeks(today);
      // A fresh query per page: a builder keeps every filter added to it.
      const rows = await fetchAllPages<AppProblemRow>((from, to) =>
        supabase
          .from("app_failures")
          .select("id, occurred_at, user_id, kind, what, recovered_at")
          .gte("occurred_at", since)
          .order("occurred_at", { ascending: false })
          .order("id")
          .range(from, to),
      );
      return summarizeAppProblems(rows, today);
    },
  });
}

/** One row of the full list, with the account's name. */
export interface AppProblemListRow extends AppProblemRow {
  role: string;
  surface: string;
  path: string | null;
  reason: string;
  detail: string | null;
  user: { full_name: string | null } | null;
}

/** Every problem the log keeps (30 days), newest first. */
export function useAppProblemsList() {
  const enabled = useCanSeeAppProblems();
  return useQuery({
    queryKey: ["admin", "app-problems", "list"],
    enabled,
    staleTime: 60_000,
    queryFn: () => {
      const since = new Date(Date.now() - APP_PROBLEMS_LIST_DAYS * 86_400_000).toISOString();
      return fetchAllPages<AppProblemListRow>((from, to) =>
        supabase
          .from("app_failures")
          .select("id, occurred_at, user_id, role, surface, kind, what, path, reason, detail, recovered_at, user:users!app_failures_user_id_fkey(full_name)")
          .gte("occurred_at", since)
          .order("occurred_at", { ascending: false })
          .order("id")
          .range(from, to) as unknown as PromiseLike<{ data: AppProblemListRow[] | null; error: unknown }>,
      );
    },
  });
}
