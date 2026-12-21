import { CircleAlert } from "lucide-react";
import { Link } from "react-router-dom";
import { STATUS_TONE_NOTE_CLASS } from "@/lib/statusTone";
import { cn } from "@/lib/utils";
import {
  ATTENTION_ACTION_LABEL,
  attentionLine,
  distinctAttentionItems,
  type AttentionItem,
} from "@/services/members/attention";

const OPEN_CLS =
  "w-fit shrink-0 rounded-xl bg-card border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:border-accent/50 transition-colors whitespace-nowrap";

/**
 * Needs attention on Member Detail: between the profile card and the tabs, one line per item that
 * waits on the academy, each with a button that opens where it is decided. Nothing is decided here
 * - Verify / Reject stay on the Family tab, a payment on the Payments tab, a package request on the
 * Payments page. An item decided on another page is a real link there (`linkFor`), so it also opens
 * in a new tab.
 */
export function MemberAttentionStrip({
  items,
  onOpen,
  linkFor = () => null,
  canOpen = () => true,
}: {
  items: readonly AttentionItem[];
  /** Opens an item decided on this page (a tab, a dialog). */
  onOpen: (item: AttentionItem) => void;
  /** The address of an item decided on another page; it then renders as a link instead of calling `onOpen`. */
  linkFor?: (item: AttentionItem) => string | null;
  /** False when the viewer cannot reach the place it is decided (a moderator without Payments). */
  canOpen?: (item: AttentionItem) => boolean;
}) {
  const lines = distinctAttentionItems(items);
  if (lines.length === 0) return null;

  return (
    <section
      data-help="member-detail-attention"
      aria-label="Needs attention"
      className={cn(STATUS_TONE_NOTE_CLASS.warning, "px-4 py-3 space-y-2")}
    >
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        <CircleAlert className="h-4 w-4 shrink-0" />
        Needs attention ({lines.length})
      </p>
      <ul className="space-y-1.5">
        {lines.map((item) => (
          <li key={`${item.kind}:${item.itemId}`} className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
            <span data-help-private className="text-foreground">{attentionLine(item)}</span>
            {canOpen(item) ? (
              linkFor(item) ? (
                <Link to={linkFor(item)!} data-help="member-detail-attention-open" className={OPEN_CLS}>
                  {ATTENTION_ACTION_LABEL[item.kind]}
                </Link>
              ) : (
                <button type="button" data-help="member-detail-attention-open" onClick={() => onOpen(item)} className={OPEN_CLS}>
                  {ATTENTION_ACTION_LABEL[item.kind]}
                </button>
              )
            ) : (
              <span className="shrink-0 text-muted-foreground">Ask an admin with Payments access</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
