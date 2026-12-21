/**
 * Rich text: the HTML the shared editor (`RichTextEditor`) writes and
 * `RichText` renders. Pure string functions - no DOM - so the page defaults can be built
 * with them at module load.
 *
 * Older policy rows are plain text, written for the `LegalText` rules. `legalTextToHtml`
 * keeps those rules - blank line = new paragraph, `- ` lines = a bullet list, a short
 * standalone line = a subheading, URLs and emails = links - so a saved row that is still
 * plain text is converted on read, and stored as HTML the next time the admin saves it.
 */

// Site URLs, other web URLs, and email addresses inside plain text.
const TOKEN_RE = /(https?:\/\/[^\s]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g;
/** A link to this site: `RichText` opens it in the app instead of a new tab. */
export const SITE_LINK_RE = /^https?:\/\/(?:www\.)?credencejiujitsu\.com(\/[^\s]*)?$/i;

/** Tags the editor's toolbar can make - the sanitiser's allow-list (`sanitizeRichText`). */
export const RICH_TEXT_TAGS = ["p", "br", "strong", "em", "u", "h2", "h3", "ul", "ol", "li", "a", "blockquote", "img"] as const;

const RICH_START_RE = new RegExp(`^\\s*<(?:${RICH_TEXT_TAGS.join("|")})[\\s>/]`, "i");

export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** True when the value is already editor HTML, not the old plain text. */
export function isRichHtml(value: string): boolean {
  return RICH_START_RE.test(value);
}

/** Splits a trailing sentence mark off a URL so "…/privacy." links to /privacy. */
function splitTrailing(token: string): [string, string] {
  const match = token.match(/[.,;:)]+$/);
  return match ? [token.slice(0, -match[0].length), match[0]] : [token, ""];
}

/** One line of plain text, escaped, with its URLs and email addresses turned into links. */
function linkify(text: string): string {
  return text
    .split(TOKEN_RE)
    .map((part, i) => {
      if (i % 2 === 0) return escapeHtml(part);
      const [token, trailing] = splitTrailing(part);
      const href = token.includes("@") && !token.startsWith("http") ? `mailto:${token}` : token;
      return `<a href="${escapeHtml(href)}">${escapeHtml(token)}</a>${escapeHtml(trailing)}`;
    })
    .join("");
}

/** A short line on its own with no closing punctuation reads as a subheading. */
function isSubheading(line: string): boolean {
  return line.length <= 60 && !/[.,;:!?)]$/.test(line) && !line.startsWith("- ");
}

/** The old plain policy text as editor HTML, by the rules `LegalText` rendered it with. */
export function legalTextToHtml(text: string): string {
  if (!text) return "";
  const blocks = text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  return blocks
    .map((block) => {
      const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
      if (lines.length === 1 && isSubheading(lines[0]) && blocks.length > 1) {
        return `<h3>${linkify(lines[0])}</h3>`;
      }
      // Runs of plain lines (one paragraph, lines kept) and runs of bullets.
      const runs: { list: boolean; lines: string[] }[] = [];
      for (const line of lines) {
        const list = line.startsWith("- ");
        const last = runs[runs.length - 1];
        if (last && last.list === list) last.lines.push(list ? line.slice(2) : line);
        else runs.push({ list, lines: [list ? line.slice(2) : line] });
      }
      return runs
        .map((run) =>
          run.list
            ? `<ul>${run.lines.map((l) => `<li><p>${linkify(l)}</p></li>`).join("")}</ul>`
            : `<p>${run.lines.map(linkify).join("<br>")}</p>`,
        )
        .join("");
    })
    .join("");
}

/** A list of plain bullet strings as editor HTML. */
export function bulletsToHtml(bullets: unknown): string {
  const items = Array.isArray(bullets) ? bullets.filter((b): b is string => typeof b === "string" && b.trim() !== "") : [];
  return items.length ? `<ul>${items.map((b) => `<li><p>${linkify(b.trim())}</p></li>`).join("")}</ul>` : "";
}

/** One clause's body as HTML: its text (HTML already, or old plain text) followed by any old bullets. */
export function richBodyHtml(row: { content?: unknown; bullets?: unknown }): string {
  const text = typeof row.content === "string" ? row.content : "";
  return (isRichHtml(text) ? text : legalTextToHtml(text)) + bulletsToHtml(row.bullets);
}

/** A policy list's rows with their body as one HTML `content` field (`bullets` folded into it). */
export function richBodyRows<T extends object = Record<string, unknown>>(rows: unknown): (Omit<T, "bullets"> & { content: string })[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((row: Record<string, unknown> | null) => {
    const { bullets: _bullets, ...rest } = row ?? {};
    return { ...rest, content: richBodyHtml(row ?? {}) } as Omit<T, "bullets"> & { content: string };
  });
}

/**
 * The page sections whose list rows carry a rich-text body, and the list that holds them.
 *Admin → Pages edits that body in the side-panel editor, never
 * by typing on the preview.
 */
export const RICH_BODY_LISTS: Record<string, string> = {
  "terms.terms_content": "sections",
  "privacy.privacy_content": "sections",
  "cookie-policy.content": "sections",
  "refund-policy.content": "sections",
  "community-guidelines.content": "sections",
  "member-policy.policies": "items",
};

/** A section's content with its rich list's rows converted (a no-op for any other section). */
export function withRichBodies(slug: string, sectionKey: string, content: Record<string, unknown>): Record<string, unknown> {
  const list = RICH_BODY_LISTS[`${slug}.${sectionKey}`];
  if (!list || !Array.isArray(content[list])) return content;
  return { ...content, [list]: richBodyRows(content[list]) };
}

/** True when the editor holds nothing a reader would see. */
export function isRichTextEmpty(html: string): boolean {
  return !/<img\s/i.test(html) && html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim() === "";
}
