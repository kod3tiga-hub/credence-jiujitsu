/**
 * The exact waiver text a person signs: the Membership Terms and
 * Conditions and the Privacy Policy as the site shows them (the CMS `terms` / `privacy` sections),
 * under the waiver version. `waiver_signatures.text_hash` stores the SHA-256 of this text, so the
 * signed copy can later show whether the text it prints is still the one that was signed.
 *
 * The text is normalised to plain lines (tags removed, entities decoded, spaces collapsed) so the same
 * wording always gives the same fingerprint, whatever HTML the editor saved around it.
 */

export interface WaiverDocumentSection {
  heading: string;
  /** Rich text (HTML) as the CMS stores it. */
  content: string;
}

export interface WaiverDocumentPart {
  title: string;
  sections: WaiverDocumentSection[];
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };

/** Rich text → plain lines: block ends become line breaks, list items keep a bullet. */
export function richTextToPlain(html: string): string {
  return String(html ?? "")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|li|h2|h3|blockquote|ul|ol)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#?[a-z0-9]+);/gi, (m, name: string) => ENTITIES[name.toLowerCase()] ?? m)
    .split("\n")
    .map((line) => line.replace(/[ \t\u00a0]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/** The signed text: the version line, then each part's title, headings and paragraphs. */
export function waiverPlainText(version: string, parts: readonly WaiverDocumentPart[]): string {
  const blocks = [`Waiver version ${version}`];
  for (const part of parts) {
    blocks.push(part.title.trim());
    for (const s of part.sections) {
      blocks.push([s.heading.trim(), richTextToPlain(s.content)].filter(Boolean).join("\n"));
    }
  }
  return blocks.filter(Boolean).join("\n\n");
}

/** Lower-case hex SHA-256 of the text (what `waiver_signatures.text_hash` holds). */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
