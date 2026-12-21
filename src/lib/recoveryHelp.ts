/**
 * The help actions of a recovery message (`RecoveryBox`).
 *
 * Members and coaches get **WhatsApp the academy**: the chat opens on the academy number with a
 * message that says what went wrong in the person's own words, plus the context the academy needs
 * (page, invoice number, class and date). The context has no field for an error - technical text
 * (a database message, "Failed to fetch") never goes into the chat; it means nothing to the person
 * sending it. Staff get **Copy details for the developer** instead (`errorReport` + `errorMessageOf`, `src/lib/appError.ts`).
 */
import type { Query, QueryClient, QueryKey } from "@tanstack/react-query";
import { whatsappLink } from "@/lib/whatsapp";

export interface AcademyHelpContext {
  /** What went wrong, as the person would say it: "I couldn't load my schedule in the app". */
  problem: string;
  /** The page's name as the person sees it ("My Schedule") - not its URL. */
  page?: string | null;
  invoice?: string | null;
  /** The BJJ class ("Adults Gi"). */
  classTitle?: string | null;
  /** Already formatted for people ("Mon, 20 Oct 2026"). */
  date?: string | null;
}

export function academyHelpMessage({ problem, page, invoice, classTitle, date }: AcademyHelpContext): string {
  const parts = [`Hi Credence Jiu Jitsu, ${problem}${page ? ` (page: ${page})` : ""}.`];
  if (invoice) parts.push(`Invoice: ${invoice}.`);
  if (classTitle) parts.push(`Class: ${classTitle}${date ? ` on ${date}` : ""}.`);
  else if (date) parts.push(`Date: ${date}.`);
  parts.push("Could you help?");
  return parts.join(" ");
}

/** The wa.me link on the academy number, or null when the number is unusable (the button hides). */
export function academyHelpLink(academyNumber: string | null | undefined, context: AcademyHelpContext): string | null {
  return whatsappLink(academyNumber, academyHelpMessage(context));
}

/**
 * The database answered - a refusal or any other Postgres error, so the write was rolled back -
 * or the answer was lost on the way back: a dropped connection has no code (supabase-js reports
 * `code: ""`), and that write may have landed. A lost answer is re-read before anything is said.
 */
export const answerLost = (error: { code?: string }) => !error.code;

/** Try again: re-runs only the queries that failed (a loaded one keeps its data) and settles when they have. */
export function refetchFailed(...queries: { isError: boolean; refetch: () => Promise<unknown> }[]): Promise<unknown> {
  return Promise.all(queries.filter((q) => q.isError).map((q) => q.refetch()));
}

/** A query result as a page holds it - some page hooks return a plain object, so every field is optional. */
export interface LoadQuery {
  isLoadingError?: boolean;
  isError?: boolean;
  error?: unknown;
  refetch?: () => Promise<unknown>;
}
/** One query, a page hook's `queries` list (lists may nest), or nothing (a mocked hook may not carry one). */
export type LoadSource = LoadQuery | readonly LoadSource[] | null | undefined;

const flatten = (sources: readonly LoadSource[]): LoadQuery[] =>
  sources.flatMap((s) => (s == null ? [] : Array.isArray(s) ? flatten(s as readonly LoadSource[]) : [s as LoadQuery]));

/**
 * A **load failure**: a query failed before it ever loaded, so the page has
 * nothing true to show - render `RecoveryBox`, never the empty list. A refetch that fails after
 * a load keeps its data on screen and is not one.
 */
export function loadFailed(...sources: LoadSource[]): boolean {
  return flatten(sources).some((q) => !!q.isLoadingError);
}

/** The first load failure's error - what an admin box copies for the developer. */
export function loadError(...sources: LoadSource[]): unknown {
  return flatten(sources).find((q) => q.isLoadingError)?.error ?? null;
}

/** `refetchFailed` over the same sources `loadFailed` takes. */
export function retryLoad(...sources: LoadSource[]): Promise<unknown> {
  return refetchFailed(
    ...flatten(sources).filter((q): q is { isError: boolean; refetch: () => Promise<unknown> } => !!q.isError && !!q.refetch),
  );
}

/** A page still loading after this long adds the slow-connection line (`SlowConnectionLine`). */
export const SLOW_AFTER_MS = 10_000;

/**
 * Try again on a slow page: for each key, cancels a first load that is still running and starts
 * it over. A plain `refetch()` would not - React Query attaches it to the request already in
 * flight when the query has no data yet, so a hung load stays hung. Loaded and disabled queries
 * are left alone.
 */
export async function restartLoading(queryClient: QueryClient, queryKeys: QueryKey[]): Promise<void> {
  const firstLoad = (q: Query) => q.state.data === undefined;
  await Promise.all(
    queryKeys.map(async (queryKey) => {
      await queryClient.cancelQueries({ queryKey, predicate: (q) => firstLoad(q) && q.state.fetchStatus === "fetching" });
      await queryClient.refetchQueries({ queryKey, type: "active", predicate: firstLoad });
    }),
  );
}
