import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { DASHBOARD_CARD_CLS } from "@/components/admin/dashboard/NumberCard";
import { loadFailed } from "@/lib/recoveryHelp";
import { APP_PROBLEMS_EMPTY_LINE, type AppProblemCount } from "@/lib/appProblems";
import { useAppProblemsSummary } from "@/hooks/useAppProblems";

/** Where the card's title goes: the full list, a tab on System Logs. */
export const APP_PROBLEMS_LIST_URL = "/admin/settings/logs?tab=problems";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const recovered = (week: AppProblemCount) => `${week.recovered} recovered`;

/**
 * **App problems this week**: how many failures signed-in people ran
 * into this week (Monday to Sunday, Jakarta), how many they got past, last week beside it, and the
 * most frequent ones in plain words. Admins only - the dashboard does not offer it to a moderator.
 * The title opens the full list on System Logs.
 */
export default function AppProblemsCard() {
  const query = useAppProblemsSummary();
  const { data, isPending } = query;

  return (
    <div data-help="dashboard-app-problems" className={cn(DASHBOARD_CARD_CLS, "p-4")}>
      <div className="mb-3 flex items-center justify-between">
        <Link
          to={APP_PROBLEMS_LIST_URL}
          data-help="dashboard-app-problems-all"
          className="group inline-flex items-center gap-1.5 text-sm font-black tracking-wide text-accent sm:text-base"
        >
          <h2>APP PROBLEMS THIS WEEK</h2>
          <ArrowRight className="h-3.5 w-3.5 opacity-60 transition-opacity group-hover:opacity-100" aria-hidden />
        </Link>
      </div>

      {loadFailed(query) ? (
        <AdminLoadFailed title="Couldn't load the app problems" queries={[query]} className="p-4" />
      ) : isPending ? (
        <div className="space-y-2 animate-pulse" aria-label="Loading app problems">
          <div className="h-10 w-24 rounded bg-muted/40" />
          <div className="h-3 w-40 rounded bg-muted/25" />
          <div className="h-3 w-56 rounded bg-muted/25" />
          <AdminSlowLine />
        </div>
      ) : (
        <>
          <div data-help="dashboard-app-problems-headline">
            <p className="flex items-baseline gap-2">
              <span className="text-3xl font-black text-foreground">{data.thisWeek.count}</span>
              <span className="text-sm text-muted-foreground">
                {data.thisWeek.count === 1 ? "problem" : "problems"}
                {data.thisWeek.count > 0 && ` · ${recovered(data.thisWeek)}`}
              </span>
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Last week: {plural(data.lastWeek.count, "problem", "problems")}
              {data.lastWeek.count > 0 && ` · ${recovered(data.lastWeek)}`}
            </p>
          </div>

          {data.top.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{APP_PROBLEMS_EMPTY_LINE}</p>
          ) : (
            <ul data-help="dashboard-app-problems-top" className="mt-3 space-y-0.5">
              {data.top.map((problem) => (
                <li
                  key={`${problem.kind} ${problem.what}`}
                  data-help="dashboard-app-problems-row"
                  className="flex min-h-[40px] items-center gap-3 rounded-lg px-1"
                >
                  <p className="min-w-0 flex-1 truncate text-sm font-semibold">{problem.label}</p>
                  <p className="shrink-0 whitespace-nowrap text-[11px] text-muted-foreground">
                    {plural(problem.count, "time", "times")} · {plural(problem.accounts, "person", "people")}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
