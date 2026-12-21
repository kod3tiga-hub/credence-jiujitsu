export function getClassPath(identifier: string): string {
  return `/classes/${encodeURIComponent(identifier)}`;
}

export function normalizeClassSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
