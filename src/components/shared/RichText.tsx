import { useMemo, type MouseEvent } from "react";
import { useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";
import { sanitizeRichText } from "@/lib/sanitize";
import { SITE_LINK_RE } from "@/lib/richText";

/**
 * Renders HTML from the shared rich-text editor: the policy pages'
 * clauses, the sign-up agreement dialog, the portal's legal screens, and news articles.
 * Sanitised again here; styled by `.rich-text` (index.css) from the theme tokens, so it reads
 * on a dark page and on a `.theme-light` one. Body size and colour come from the caller's
 * `className`, as `LEGAL_BODY_CLS` gives them.
 *
 * A link to this site opens in the app (no reload); any other web link opens in a new tab.
 * Pass old plain text through `richBodyHtml` first.
 */
export function RichText({ html, className }: { html: string; className?: string }) {
  const navigate = useNavigate();
  const clean = useMemo(() => sanitizeRichText(html), [html]);

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = (e.target as HTMLElement).closest("a");
    const href = link?.getAttribute("href") ?? "";
    const path = href.startsWith("/") ? href : href.match(SITE_LINK_RE)?.[1] ?? (SITE_LINK_RE.test(href) ? "/" : null);
    if (!path) return;
    e.preventDefault();
    navigate(path);
  };

  if (!clean) return null;
  // The click handler only catches the links inside, which keep their own keyboard behaviour.
  return <div className={cn("rich-text", className)} onClick={onClick} dangerouslySetInnerHTML={{ __html: clean }} />;
}
