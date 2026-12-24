/**
 * The homepage section order Admin → Homepage shows, from the saved `page_content.order` values.
 *
 * A section added to the site after the order was saved has no number yet. The public homepage
 * (`Index.tsx`) puts such a section after every numbered one, so the editor does the same, just
 * before the locked footer. Do not fall back to the default order when one section is missing:
 * the next drag would save the default order over the owner's.
 */
export function mergeSectionOrder(
  rows: { section_key: string; order: number | null }[],
  sectionKeys: readonly string[],
  lockedLast = "footer",
): string[] {
  const numbered = rows
    .filter((row) => sectionKeys.includes(row.section_key) && typeof row.order === "number")
    .sort((a, b) => (a.order as number) - (b.order as number))
    .map((row) => row.section_key)
    .filter((key, index, keys) => keys.indexOf(key) === index);
  if (numbered.length === 0) return [...sectionKeys];

  const missing = sectionKeys.filter((key) => !numbered.includes(key));
  const head = numbered.filter((key) => key !== lockedLast);
  const tail = sectionKeys.includes(lockedLast) ? [lockedLast] : [];
  return [...head, ...missing.filter((key) => key !== lockedLast), ...tail];
}
