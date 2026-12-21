import { useMemo } from "react";
import { AlertTriangle, ImageOff, Loader2, Save, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { diffWords, summarizeChanges, type ContentChange, type WordToken } from "@/lib/contentDiff";
import { cn } from "@/lib/utils";

/**
 * Blocks navigation away from an unsaved CMS section and shows exactly what
 * would be lost.
 *
 * The point is the diff, not the warning: "you have unsaved changes" tells an
 * admin nothing they can act on, whereas seeing `clases` struck through next to
 * `classes` lets them decide in one glance. Text diffs are word-level and
 * rendered inline; images are shown as before/after thumbnails; booleans and
 * lists get their own compact treatments.
 */

interface UnsavedChangesDialogProps {
  open: boolean;
  /** Human name of the section holding the edits, e.g. "Hero". */
  sectionName: string;
  /** Optional page name, shown when the editor spans several pages. */
  pageName?: string;
  changes: ContentChange[];
  saving?: boolean;
  /** Save, then continue to wherever the admin was heading. */
  onSave: () => void;
  /** Throw the edits away and continue. */
  onDiscard: () => void;
  /** Stay put. */
  onCancel: () => void;
}

// Per-type change visuals

/**
 * Before / after shown as two labelled rows rather than one merged run.
 *
 * A single interleaved line reads fine for a long paragraph but is unreadable
 * for a short heading - "Our" struck through next to a lone "r" tells the admin
 * nothing. Repeating the full string twice, with only the differing words
 * highlighted, makes the edit obvious at a glance.
 */
function DiffRow({
  tokens,
  side,
}: {
  tokens: WordToken[];
  side: "before" | "after";
}) {
  const isBefore = side === "before";
  // Each side renders the whole string, dropping the other side's tokens.
  const visible = tokens.filter((t) => t.state === "same" || t.state === (isBefore ? "removed" : "added"));
  const changed = isBefore ? "removed" : "added";
  const isEmpty = visible.every((t) => t.text.trim() === "");

  return (
    <div
      className={cn(
        "rounded-lg border-l-[3px] px-3 py-2.5",
        isBefore ? "border-l-destructive bg-destructive/[0.07]" : "border-l-accent bg-accent/[0.09]",
      )}
    >
      <p
        className={cn(
          "mb-1 text-[9px] font-bold uppercase tracking-[0.14em]",
          isBefore ? "text-destructive/80" : "text-accent/90",
        )}
      >
        {isBefore ? "Before" : "After"}
      </p>

      {isEmpty ? (
        <p className="text-sm italic text-muted-foreground/60">(empty)</p>
      ) : (
        <p className={cn("text-[15px] leading-relaxed break-words", isBefore && "text-foreground/50")}>
          {visible.map((t, i) =>
            t.state === changed ? (
              <mark
                key={i}
                className={cn(
                  "rounded-[3px] px-1 font-semibold",
                  isBefore
                    ? "bg-destructive/25 text-destructive line-through decoration-destructive decoration-2"
                    : "bg-accent/30 text-accent",
                )}
              >
                {t.text}
              </mark>
            ) : (
              <span key={i} className={isBefore ? "" : "text-foreground/85"}>
                {t.text}
              </span>
            ),
          )}
        </p>
      )}
    </div>
  );
}

function WordDiff({ tokens, kind }: { tokens: WordToken[]; kind: ContentChange["kind"] }) {
  // A brand-new field has no meaningful "before", and a cleared one has no
  // "after" - showing an empty row there is noise, not information.
  return (
    <div className="space-y-1.5">
      {kind !== "added" && <DiffRow tokens={tokens} side="before" />}
      {kind !== "removed" && <DiffRow tokens={tokens} side="after" />}
    </div>
  );
}

function Thumb({ url, tone }: { url: unknown; tone: "before" | "after" }) {
  const src = typeof url === "string" && url.trim() ? url : "";
  return (
    <div className="flex-1 min-w-0">
      <p
        className={cn(
          "mb-1.5 text-[10px] font-bold uppercase tracking-wider",
          tone === "before" ? "text-destructive" : "text-accent",
        )}
      >
        {tone === "before" ? "Before" : "After"}
      </p>
      <div
        className={cn(
          "relative aspect-video overflow-hidden rounded-lg border bg-muted/30",
          tone === "before" ? "border-destructive/30" : "border-accent/40",
        )}
      >
        {src ? (
          <img src={src} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-muted-foreground/50">
            <ImageOff className="h-5 w-5" />
            <span className="text-[10px] font-medium">None</span>
          </div>
        )}
      </div>
    </div>
  );
}

function BoolPill({ value, tone }: { value: unknown; tone: "before" | "after" }) {
  const on = value === true;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider",
        tone === "before"
          ? "border-destructive/40 bg-destructive/10 text-destructive line-through"
          : "border-accent/50 bg-accent/15 text-accent",
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", on ? "bg-current" : "bg-current opacity-30")} />
      {on ? "On" : "Off"}
    </span>
  );
}

function asText(v: unknown): string {
  if (v === undefined || v === null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return JSON.stringify(v);
}

function ChangeRow({ change }: { change: ContentChange }) {
  const { valueKind, kind, before, after, label } = change;

  const body = (() => {
    if (valueKind === "image") {
      return (
        <div className="flex items-start gap-3">
          <Thumb url={before} tone="before" />
          <Thumb url={after} tone="after" />
        </div>
      );
    }

    if (valueKind === "boolean") {
      return (
        <div className="flex items-center gap-2">
          <BoolPill value={before} tone="before" />
          <span className="text-muted-foreground/40">→</span>
          <BoolPill value={after} tone="after" />
        </div>
      );
    }

    if (valueKind === "list") {
      const b = Array.isArray(before) ? before.length : 0;
      const a = Array.isArray(after) ? after.length : 0;
      return (
        <p className="text-sm text-foreground/70">
          <span className="font-semibold text-foreground">{b}</span> item{b === 1 ? "" : "s"}
          <span className="mx-2 text-muted-foreground/40">→</span>
          <span className="font-semibold text-accent">{a}</span> item{a === 1 ? "" : "s"}
        </p>
      );
    }

    // Text / number / everything else → word-level diff, shown before/after.
    return <WordDiff tokens={diffWords(asText(before), asText(after))} kind={kind} />;
  })();

  return (
    <li className="rounded-xl border border-border bg-card p-3.5">
      <div className="mb-2 flex items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-foreground">{label}</span>
        <span
          className={cn(
            "rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider",
            kind === "added" && "bg-accent/15 text-accent",
            kind === "removed" && "bg-destructive/15 text-destructive",
            kind === "changed" && "bg-muted text-muted-foreground",
          )}
        >
          {kind}
        </span>
      </div>
      {body}
    </li>
  );
}

export default function UnsavedChangesDialog({
  open,
  sectionName,
  pageName,
  changes,
  saving = false,
  onSave,
  onDiscard,
  onCancel,
}: UnsavedChangesDialogProps) {
  // A single edited paragraph can produce dozens of leaf changes; cap the list so
  // the dialog stays scannable and never grows taller than its scroll area.
  const MAX = 12;
  const shown = useMemo(() => changes.slice(0, MAX), [changes]);
  const overflow = changes.length - shown.length;

  const where = pageName ? `${pageName} · ${sectionName}` : sectionName;

  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!next && !saving) onCancel(); }}>
      <AlertDialogContent className="flex max-h-[85vh] max-w-2xl flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:rounded-3xl">
        <AlertDialogHeader className="shrink-0 px-6 pb-4 pt-6">
          <AlertDialogTitle className="flex items-center gap-2 text-xl font-black tracking-wider">
            <AlertTriangle className="h-5 w-5 shrink-0 text-gym-amber" />
            <span>
              <span className="text-muted-foreground/50">UNSAVED</span>{" "}
              <span className="text-foreground">CHANGES</span>
            </span>
          </AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="text-sm text-muted-foreground">
              You have unsaved changes in{" "}
              <span className="font-semibold text-foreground">{where}</span>.{" "}
              {summarizeChanges(changes)} — leaving now discards them.
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div
          className="min-h-0 flex-1 overflow-y-auto px-6 pb-2
            [&::-webkit-scrollbar]:w-1.5
            [&::-webkit-scrollbar-track]:bg-transparent
            [&::-webkit-scrollbar-thumb]:rounded-full
            [&::-webkit-scrollbar-thumb]:bg-sage/40
            [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
          style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}
        >
          <ul className="space-y-2.5">
            {shown.map((change) => (
              <ChangeRow key={change.path} change={change} />
            ))}
          </ul>
          {overflow > 0 && (
            <p className="py-3 text-center text-xs text-muted-foreground">
              + {overflow} more change{overflow === 1 ? "" : "s"} not shown
            </p>
          )}
        </div>

        <AlertDialogFooter className="shrink-0 flex-row items-center justify-end gap-2 border-t border-border/60 px-6 py-4">
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="h-auto rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-accent/50 disabled:pointer-events-none disabled:opacity-50"
          >
            Keep editing
          </button>
          <button
            type="button"
            onClick={onDiscard}
            disabled={saving}
            className="flex h-auto items-center gap-2 rounded-xl border border-destructive/50 bg-card px-4 py-2 text-sm font-semibold text-destructive transition-colors hover:border-destructive hover:bg-destructive hover:text-destructive-foreground disabled:pointer-events-none disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" /> Discard
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            className="flex h-auto items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90 disabled:pointer-events-none disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? "Saving…" : "Save & continue"}
          </button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
