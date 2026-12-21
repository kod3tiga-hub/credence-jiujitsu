/**
 * Content diffing for the CMS editors.
 *
 * When an admin edits a section and then navigates away, the unsaved-changes
 * dialog has to show *what* actually changed - not just that something did.
 * A bare "before → after" line is unreadable for a long paragraph where one
 * word moved, so text is diffed at word level and rendered inline.
 *
 * Pure functions only: no React, no DOM.
 */

export type ChangeKind = "changed" | "added" | "removed";
export type ValueKind = "text" | "image" | "boolean" | "number" | "list" | "other";

export interface ContentChange {
  /** Dotted path into the content object, e.g. `heading` or `items.2.title`. */
  path: string;
  /** Human label for the path, e.g. `Items · #3 · Title`. */
  label: string;
  kind: ChangeKind;
  valueKind: ValueKind;
  before: unknown;
  after: unknown;
}

export type WordState = "same" | "added" | "removed";
export interface WordToken {
  text: string;
  state: WordState;
}

/** Keys whose value is an image URL - rendered as thumbnails rather than text. */
const IMAGE_KEY = /(image_url|image|photo|logo|icon|background_image_url|thumbnail)$/i;

/** Internal bookkeeping keys that should never surface as a "change" to the admin. */
const IGNORED_KEYS = new Set(["updated_at", "created_at", "id"]);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Title-cases a snake_case / camelCase key: `heading_accent` → `Heading Accent`. */
export function humanizeKey(key: string): string {
  if (/^\d+$/.test(key)) return `#${Number(key) + 1}`;
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function humanizePath(path: string): string {
  return path.split(".").map(humanizeKey).join(" · ");
}

function classify(key: string, value: unknown): ValueKind {
  if (typeof value === "boolean") return "boolean";
  if (typeof value === "number") return "number";
  if (Array.isArray(value)) return "list";
  if (typeof value === "string") return IMAGE_KEY.test(key) ? "image" : "text";
  return "other";
}

/** True when a value carries nothing worth showing (undefined, null, empty string). */
function isEmpty(v: unknown): boolean {
  return v === undefined || v === null || (typeof v === "string" && v.trim() === "");
}

/**
 * Walks two content objects and reports every leaf that differs.
 *
 * Arrays of objects are walked index by index so a single edited item reads as
 * "Items · #3 · Title" rather than "the whole Items list changed".
 */
export function diffContent(before: unknown, after: unknown, basePath = ""): ContentChange[] {
  const changes: ContentChange[] = [];

  // Both plain objects → recurse per key.
  if (isPlainObject(before) && isPlainObject(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const key of [...keys].sort()) {
      if (IGNORED_KEYS.has(key)) continue;
      changes.push(...diffContent(before[key], after[key], basePath ? `${basePath}.${key}` : key));
    }
    return changes;
  }

  // Both arrays → pair up by index; report length changes as add/remove.
  if (Array.isArray(before) && Array.isArray(after)) {
    const max = Math.max(before.length, after.length);
    for (let i = 0; i < max; i++) {
      const b = before[i];
      const a = after[i];
      const path = basePath ? `${basePath}.${i}` : String(i);

      if (i >= before.length) {
        changes.push({ path, label: humanizePath(path), kind: "added", valueKind: classify(basePath, a), before: undefined, after: a });
        continue;
      }
      if (i >= after.length) {
        changes.push({ path, label: humanizePath(path), kind: "removed", valueKind: classify(basePath, b), before: b, after: undefined });
        continue;
      }
      changes.push(...diffContent(b, a, path));
    }
    return changes;
  }

  // Leaf comparison.
  if (JSON.stringify(before) === JSON.stringify(after)) return [];

  const key = basePath.split(".").pop() ?? basePath;
  const kind: ChangeKind = isEmpty(before) ? "added" : isEmpty(after) ? "removed" : "changed";
  const valueKind = classify(key, isEmpty(after) ? before : after);

  return [{ path: basePath, label: humanizePath(basePath), kind, valueKind, before, after }];
}

/**
 * Word-level diff via longest common subsequence.
 *
 * Splitting on whitespace keeps the output readable - a character-level diff of
 * a sentence produces confetti. Punctuation rides along with its word, so
 * `clases` → `classes` shows as one replaced token, which is what an admin
 * scanning the dialog actually wants to see.
 */
export function diffWords(before: string, after: string): WordToken[] {
  const a = before.length ? before.split(/(\s+)/).filter((t) => t !== "") : [];
  const b = after.length ? after.split(/(\s+)/).filter((t) => t !== "") : [];

  // LCS table. Content strings here are short (headings, subtitles), so the
  // O(n·m) table is fine; guard anyway so a pasted essay can't lock the UI.
  const LIMIT = 400;
  if (a.length > LIMIT || b.length > LIMIT) {
    return [
      ...(before ? [{ text: before, state: "removed" as const }] : []),
      ...(after ? [{ text: after, state: "added" as const }] : []),
    ];
  }

  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const out: WordToken[] = [];
  const push = (text: string, state: WordState) => {
    const last = out[out.length - 1];
    if (last && last.state === state) last.text += text;
    else out.push({ text, state });
  };

  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      push(a[i], "same");
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      push(a[i], "removed");
      i++;
    } else {
      push(b[j], "added");
      j++;
    }
  }
  while (i < a.length) push(a[i++], "removed");
  while (j < b.length) push(b[j++], "added");

  return out;
}

/** One-line summary for the dialog subtitle: "3 fields changed". */
export function summarizeChanges(changes: ContentChange[]): string {
  if (changes.length === 0) return "No changes";
  if (changes.length === 1) return "1 field changed";
  return `${changes.length} fields changed`;
}
