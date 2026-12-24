import DOMPurify from "dompurify";
import { RICH_TEXT_TAGS, SITE_LINK_RE } from "@/lib/richText";

export function sanitizeText(value: string): string {
  return DOMPurify.sanitize(value, { ALLOWED_TAGS: [], ALLOWED_ATTR: [] })
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Links: another site opens in a new tab, this site and mailto stay in place.
 * Photos: only an uploaded https image - a pasted data: or http: picture is dropped.
 */
function finishRichElement(node: Element) {
  if (node.tagName === "A") {
    const href = node.getAttribute("href") ?? "";
    if (/^https?:\/\//i.test(href) && !SITE_LINK_RE.test(href)) {
      node.setAttribute("target", "_blank");
      node.setAttribute("rel", "noopener noreferrer");
    } else {
      node.removeAttribute("target");
      node.removeAttribute("rel");
    }
  }
  if (node.tagName === "IMG") {
    if (!/^https:\/\//i.test(node.getAttribute("src") ?? "")) {
      node.remove();
      return;
    }
    node.setAttribute("loading", "lazy");
    node.setAttribute("decoding", "async");
  }
}

/**
 * Rich text from the shared editor: only what its toolbar makes -
 * paragraphs, bold / italic / underline, H2 / H3, lists, links, quotes and photos. Styles,
 * classes, colours, font sizes and scripts are stripped (their text is kept). Run on save
 * and again on render (`RichText`).
 */
export function sanitizeRichText(value: string): string {
  DOMPurify.addHook("afterSanitizeAttributes", finishRichElement);
  try {
    return DOMPurify.sanitize(value ?? "", {
      ALLOWED_TAGS: [...RICH_TEXT_TAGS],
      ALLOWED_ATTR: ["href", "src", "alt"],
    });
  } finally {
    DOMPurify.removeHook("afterSanitizeAttributes", finishRichElement);
  }
}
