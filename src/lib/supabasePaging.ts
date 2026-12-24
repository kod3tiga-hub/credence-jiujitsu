/**
 * Read every row of a query, page by page. The API answers at most `max_rows` rows per request
 * (1 000 on Supabase unless changed), so a plain `.limit(20000)` silently stops at the first
 * thousand. `page(from, to)` must return the query with `.range(from, to)` applied and a stable
 * `.order(...)`, so no row is skipped or repeated between pages.
 */
export async function fetchAllPages<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  opts: { pageSize?: number; maxRows?: number } = {},
): Promise<T[]> {
  const { pageSize = 1000, maxRows = 100_000 } = opts;
  const rows: T[] = [];
  for (let from = 0; from < maxRows; from += pageSize) {
    const { data, error } = await page(from, from + pageSize - 1);
    if (error) throw error;
    const chunk = data ?? [];
    rows.push(...chunk);
    if (chunk.length < pageSize) break;
  }
  return rows;
}

/**
 * Rows for a long id list, `chunkSize` ids per request. A filter like `.in("id", ids)` travels in
 * the URL, so a few thousand ids make a request the server refuses. Each chunk is also read page
 * by page, in case one id matches many rows. `query(chunk)` builds a fresh query for one chunk,
 * with a stable `.order(...)`; `.range()` is added here.
 */
export async function fetchByIdChunks<T>(
  ids: ReadonlyArray<string>,
  query: (chunk: string[]) => { range: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }> },
  opts: { chunkSize?: number } = {},
): Promise<T[]> {
  const { chunkSize = 200 } = opts;
  const unique = [...new Set(ids)];
  const rows: T[] = [];
  for (let i = 0; i < unique.length; i += chunkSize) {
    const chunk = unique.slice(i, i + chunkSize);
    rows.push(...(await fetchAllPages<T>((from, to) => query(chunk).range(from, to))));
  }
  return rows;
}

/**
 * {@link fetchAllPages} in the `{ data, error }` shape a plain query resolves to, so a query inside
 * an existing `Promise.all([...])` can be made complete without touching the code that reads it.
 * A failed page rejects (like a thrown error); it is not returned as `error`.
 */
export async function fetchAllPagesResult<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<{ data: T[]; error: null }> {
  return { data: await fetchAllPages(page), error: null };
}
