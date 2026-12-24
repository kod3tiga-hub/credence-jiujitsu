import { forwardRef, useEffect, useId, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from "react";
import { Pencil } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { FORM_INPUT_CLS } from "@/lib/formStyles";
import { searchPeople } from "@/lib/personSearch";

export interface PickablePerson {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  /** Shown beside the name, e.g. `<CoachChip />`. */
  badge?: ReactNode;
}

/** How many matches show at first, and how many each **Show more** adds. */
export const PICKER_PAGE_SIZE = 6;

export interface MemberSearchPickerHandle {
  focus: () => void;
}

interface Props<T extends PickablePerson> {
  people: readonly T[];
  selected: T | null;
  onSelect: (person: T | null) => void;
  /** Why nobody matched - each form says who it lists (e.g. "A guardian must be 18 or older…"). */
  noMatchText: string;
  /** Shown instead of the box's hint when there is nobody to pick at all. */
  emptyText?: string;
  loading?: boolean;
  placeholder?: string;
  className?: string;
  "data-help"?: string;
}

/**
 * The admin "find a member" box: type a name, email or phone, pick from
 * the matches, and the box turns into a card with a ✏️ to change it. Nothing is listed before you
 * type - a full list does not work for a large roster - and every row carries email · phone, so
 * same-named people can be told apart. Up to `PICKER_PAGE_SIZE` matches show; **Show more**
 * adds as many again. Arrow keys move through the matches and Enter picks one.
 *
 * Who may be picked is the caller's rule: pass only those people in `people`.
 */
function MemberSearchPickerInner<T extends PickablePerson>(
  {
    people, selected, onSelect, noMatchText, emptyText, loading = false,
    placeholder = "Type a name, email or phone…", className, "data-help": dataHelp,
  }: Props<T>,
  ref: React.ForwardedRef<MemberSearchPickerHandle>,
) {
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PICKER_PAGE_SIZE);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  useImperativeHandle(ref, () => ({ focus: () => inputRef.current?.focus() }), []);

  const matches = useMemo(() => searchPeople(people, query), [people, query]);
  const visible = matches.slice(0, shown);
  const hasMore = matches.length > shown;

  // A new search starts at the top with the first page.
  useEffect(() => {
    setShown(PICKER_PAGE_SIZE);
    setActive(0);
  }, [query]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const pick = (person: T) => {
    onSelect(person);
    setQuery("");
  };

  const change = () => {
    onSelect(null);
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (visible.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      // Moving past the last row opens the next page, as **Show more** would.
      if (active < visible.length - 1) setActive(active + 1);
      else if (hasMore) {
        setShown((n) => n + PICKER_PAGE_SIZE);
        setActive(active + 1);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const person = visible[active];
      if (person) pick(person);
    }
  };

  if (selected) {
    return (
      <div data-help={dataHelp} className={cn("flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-accent/10 border border-accent/20", className)}>
        <div data-help-private className="min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <p className="text-sm font-semibold truncate">{selected.name}</p>
            {selected.badge}
          </div>
          {selected.email && <p className="text-xs text-muted-foreground truncate">{selected.email}</p>}
        </div>
        <button
          type="button"
          onClick={change}
          className="shrink-0 p-1.5 rounded-lg hover:bg-accent/10 transition-colors"
          aria-label={`Change ${selected.name}`}
        >
          <Pencil className="w-3.5 h-3.5 text-muted-foreground" />
        </button>
      </div>
    );
  }

  const typed = query.trim() !== "";
  const showList = typed && !loading && visible.length > 0;

  return (
    <div data-help={dataHelp} className={className}>
      <Input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList ? `${listId}-${active}` : undefined}
        placeholder={placeholder}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={onKeyDown}
        className={FORM_INPUT_CLS}
        autoComplete="off"
      />
      {loading && <p className="text-xs text-muted-foreground px-1 mt-2">Loading…</p>}
      {!loading && people.length === 0 && emptyText && (
        <p className="text-xs text-muted-foreground px-1 mt-2">{emptyText}</p>
      )}
      {!loading && typed && people.length > 0 && matches.length === 0 && (
        <p className="text-xs text-muted-foreground px-1 mt-2">{noMatchText}</p>
      )}
      {showList && (
        <div className="mt-1 rounded-xl border border-border bg-card overflow-hidden">
          <div ref={listRef} id={listId} role="listbox" className="max-h-72 overflow-y-auto">
            {visible.map((p, i) => (
              <button
                key={p.id}
                id={`${listId}-${i}`}
                data-index={i}
                type="button"
                role="option"
                aria-selected={i === active}
                onClick={() => pick(p)}
                onMouseMove={() => setActive(i)}
                className={cn(
                  "w-full text-left px-3 py-2 border-b border-border/40 last:border-b-0 transition-colors",
                  i === active ? "bg-accent/10" : "hover:bg-accent/5",
                )}
              >
                <div data-help-private className="flex items-center gap-1.5">
                  <p className="text-sm font-semibold">{p.name}</p>
                  {p.badge}
                </div>
                <p data-help-private className="text-xs text-muted-foreground">
                  {[p.email, p.phone].filter(Boolean).join(" · ") || "—"}
                </p>
              </button>
            ))}
          </div>
          {hasMore && (
            <button
              type="button"
              onClick={() => setShown((n) => n + PICKER_PAGE_SIZE)}
              className="w-full px-3 py-2 border-t border-border/60 text-xs font-semibold text-accent hover:bg-accent/5 transition-colors"
            >
              Show more ({matches.length - shown} left)
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export const MemberSearchPicker = forwardRef(MemberSearchPickerInner) as <T extends PickablePerson>(
  props: Props<T> & { ref?: React.ForwardedRef<MemberSearchPickerHandle> },
) => ReturnType<typeof MemberSearchPickerInner>;
