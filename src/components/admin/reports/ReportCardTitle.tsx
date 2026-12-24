import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props {
  /** The card title, e.g. "PER SESSION REPORT". */
  children: string;
  /** The heading's own type classes. */
  className: string;
  /** Opens the card's full-list page. Leave it unset on the full-list page itself, where the title is plain text. */
  onShowMore?: () => void;
  /** Anchor for the admin help walkthroughs. */
  "data-help"?: string;
}

/**
 * Report preview-card title, which opens the card's full list. Hover changes the colour of the
 * title and its arrow only (no background, underline or movement); the arrow stays visible
 * because a phone has no hover.
 */
export default function ReportCardTitle({ children, className, onShowMore, "data-help": dataHelp }: Props) {
  if (!onShowMore) return <h2 className={className}>{children}</h2>;

  // Keep the arrow on the last word's line when the title wraps on a phone.
  const cut = children.lastIndexOf(" ") + 1;
  const head = children.slice(0, cut);
  const tail = children.slice(cut);
  // The title itself must visibly change on hover: a white title turns accent,
  // an accent title (Class, Coach, Revenue tabs) turns white.
  const hoverColor = /\btext-accent\b/.test(className) ? "hover:text-foreground" : "hover:text-accent";

  return (
    <h2 className={className}>
      <button
        type="button"
        onClick={onShowMore}
        data-help={dataHelp}
        aria-label={`Show more: ${children}`}
        className={cn(
          "group rounded-sm text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          hoverColor,
        )}
      >
        {head}
        <span className="whitespace-nowrap">
          {tail}
          <ArrowRight
            aria-hidden="true"
            className="ml-1.5 inline-block h-4 w-4 -translate-y-px align-middle text-muted-foreground transition-colors group-hover:text-inherit"
          />
        </span>
      </button>
    </h2>
  );
}
