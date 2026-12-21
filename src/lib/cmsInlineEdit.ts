export type CmsContent = Record<string, unknown>;

type Container = CmsContent | unknown[];

const isIndex = (part: string) => /^\d+$/.test(part);

const clone = (node: Container): Container =>
  Array.isArray(node) ? [...node] : { ...node };

function readChild(node: Container, key: string | number): unknown {
  return Array.isArray(node) ? node[key as number] : node[key as string];
}

function writeChild(node: Container, key: string | number, value: unknown): void {
  if (Array.isArray(node)) node[key as number] = value;
  else node[key as string] = value;
}

/**
 * Applies one inline-edit commit (dispatched from a CMS preview on blur) to a
 * section's content object.
 *
 * Besides flat scalar keys ("heading"), it understands the dotted list paths the
 * public components anchor:
 *
 *   items.2.title          array of objects
 *   paragraphs.0           array of plain strings
 *   items.1.bullets.0      nested list
 *   nav_links.3.label      header nav (homepage)
 *
 * List rows are real page copy - values, steps, policy clauses, legal sections -
 * so they must be inline-editable, not form-only. Every level is copied on the
 * way down so React sees new references; an unknown path is ignored rather than
 * creating stray keys.
 */
export function applyInlineEdit(content: CmsContent, field: string, value: string): CmsContent {
  const parts = field.split(".");
  if (parts.length === 1) return { ...content, [field]: value };

  const root = clone(content) as CmsContent;
  let cursor: Container = root;

  for (let i = 0; i < parts.length - 1; i++) {
    const key = isIndex(parts[i]) ? Number(parts[i]) : parts[i];
    const child = readChild(cursor, key);
    if (child == null || typeof child !== "object") return content;
    const copied = clone(child as Container);
    writeChild(cursor, key, copied);
    cursor = copied;
  }

  const lastPart = parts[parts.length - 1];
  const last = isIndex(lastPart) ? Number(lastPart) : lastPart;
  if (Array.isArray(cursor) && (typeof last !== "number" || last >= cursor.length)) return content;
  writeChild(cursor, last, value);
  return root;
}
