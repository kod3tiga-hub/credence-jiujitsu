import { useCallback, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useAuthContext } from "@/contexts/AuthContext";
import { NAME_LINK_CLS } from "@/lib/formStyles";
import { openableRecordPath, type RecordTarget } from "@/lib/recordLinks";
import { cn } from "@/lib/utils";

/**
 * The link to a record's own page (the address and access rules are `src/lib/recordLinks.ts`).
 * Always a real `<Link>`, so Ctrl-click and "Open in new tab" work and Back returns to the same
 * place; the same tab otherwise. When the viewer cannot open the target - a moderator without the
 * page, a missing id (a guest, a deleted record) - it renders the label as **plain text**, never a
 * link that ends in a refusal or an empty page.
 */

/** The page `target` opens for the signed-in staff account, or null (plain text). Call once per table. */
export function useRecordPathResolver(): (target: RecordTarget | null | undefined) => string | null {
  const { isModerator, managedAdminPermissions } = useAuthContext();
  return useCallback(
    (target) => (target ? openableRecordPath(target, { isModerator, permissions: managedAdminPermissions }) : null),
    [isModerator, managedAdminPermissions],
  );
}

/**
 * A name (or any label) in a row that opens the record. Sits above a `RecordRowLink`'s stretched
 * area (`z-[1]`, under the sticky table header) so each name keeps its own target.
 */
export function RecordLink({
  to,
  children,
  className,
  title,
  onNavigate,
  state,
  "data-help": dataHelp,
}: {
  to: RecordTarget | null | undefined;
  children: ReactNode;
  className?: string;
  title?: string;
  /** Runs when the link is followed - e.g. to close a drawer that sits over the page. */
  onNavigate?: () => void;
  /** History state for the page it opens, e.g. `FROM_REPORT_STATE` (Member Detail's Back to Report). */
  state?: unknown;
  "data-help"?: string;
}) {
  const path = useRecordPathResolver()(to);
  if (!path) return <span className={className} title={title} data-help={dataHelp}>{children}</span>;
  return (
    // stopPropagation: inside a row that also reacts to a click (expand, open a drawer) the name only navigates.
    <Link to={path} state={state} title={title} data-help={dataHelp} onClick={(e) => { e.stopPropagation(); onNavigate?.(); }} className={cn("relative z-[1]", NAME_LINK_CLS, className)}>
      {children}
    </Link>
  );
}

/** The classes of a `<tr>` / row whose whole area opens one record (see `RecordRowLink`). Add only while the row is openable. */
export const RECORD_ROW_CLS = "relative cursor-pointer hover:bg-muted/20 transition-colors";

/**
 * Makes a whole row clickable while staying a real anchor: put it on the row's
 * main cell and give the `<tr>` `RECORD_ROW_CLS`. Its `:after` stretches over the row, so a click
 * anywhere on the row follows the link; names (`RecordLink`) and buttons inside the row
 * (`relative z-[1]`) stay above it and keep their own action. A row with several targets has no
 * row link - each name links on its own.
 */
export function RecordRowLink({
  to,
  children,
  className,
  onNavigate,
  state,
}: {
  to: RecordTarget | null | undefined;
  children: ReactNode;
  className?: string;
  /** Runs when the link is followed - e.g. to close a drawer that sits over the page. */
  onNavigate?: () => void;
  /** History state for the page it opens (see `RecordLink`). */
  state?: unknown;
}) {
  const path = useRecordPathResolver()(to);
  if (!path) return <span className={className}>{children}</span>;
  return (
    <Link to={path} state={state} onClick={onNavigate} className={cn("after:absolute after:inset-0 after:content-['']", className)}>
      {children}
    </Link>
  );
}

/**
 * A plain left click, which a `<Link>` follows in this tab. Ctrl / Cmd / Shift / Alt or a middle click
 * opens a new tab or window instead, so a dialog holding the link (Search, Ask) stays open then.
 */
export function isSameTabClick(e: MouseEvent): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

/**
 * A card or row that opens a dialog and holds record links: a `<button>` cannot contain links, so it
 * is a `div` with these props - a button to the keyboard and to screen readers (Enter / Space open it).
 */
export function dialogOpenerProps(open: () => void) {
  return {
    role: "button" as const,
    tabIndex: 0,
    onClick: open,
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
      e.preventDefault();
      open();
    },
  };
}
