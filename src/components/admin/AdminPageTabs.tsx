import { useCallback, useEffect, useLayoutEffect, useRef, type KeyboardEvent } from "react";
import type { LucideIcon } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { cn } from "@/lib/utils";

export type AdminPageTab<T extends string = string> = {
  value: T;
  label: string;
  icon?: LucideIcon;
  /** A count that means something on its own (entries in that tab) - muted beside the label. */
  count?: number | null;
  /** `data-help` anchor on the tab (help walkthroughs click it). */
  help?: string;
};

/**
 * Below this width the strip becomes a full-width dropdown (a strip that does not fit must not
 * scroll sideways - tabs behind a gesture nobody looks for). `none`: the tabs are short enough to
 * share a phone row as equal columns (Reports: five one-word tabs). Static strings so JIT keeps them.
 */
const VARIANTS = {
  sm: { list: "hidden sm:flex", select: "sm:hidden" },
  lg: { list: "hidden lg:flex", select: "lg:hidden" },
  none: { list: "grid sm:flex", select: "hidden" },
} as const;

interface AdminPageTabsProps<T extends string> {
  items: AdminPageTab<T>[];
  value: T;
  onValueChange: (value: T) => void;
  breakpoint?: keyof typeof VARIANTS;
  "aria-label"?: string;
  "data-help"?: string;
  className?: string;
}

/**
 * The tabs that split an admin page into its parts (Reports, Send Notification, Activity Log):
 * an underlined row of its own under the page header, never inside the header's action buttons,
 * where a tab bar would read as one more button. A segmented control stays the look for a view switch
 * (By Class / Full List) and for tabs inside a dialog.
 *
 * Motion (CSS in index.css, "Admin page tabs"): one accent indicator slides to the open tab;
 * a closed tab under the pointer brightens and shows a thin grey preview line. Every state keeps
 * the same font weight, so nothing shifts when a tab opens or a count changes.
 */
export function AdminPageTabs<T extends string>({
  items,
  value,
  onValueChange,
  breakpoint = "sm",
  "aria-label": ariaLabel,
  "data-help": dataHelp,
  className,
}: AdminPageTabsProps<T>) {
  const variant = VARIANTS[breakpoint];
  const listRef = useRef<HTMLDivElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const tabRefs = useRef(new Map<T, HTMLButtonElement>());

  /**
   * Puts the indicator under the open tab: width = the tab's offsetWidth, and a translate to its
   * offsetLeft and to its bottom edge (offsetTop + offsetHeight − the indicator's own height), so it
   * follows the tab onto a second line when the row wraps. While the row is hidden (dropdown width) it has no size, so the indicator
   * is marked not-ready and the next real placement jumps instead of sliding in from 0.
   */
  const placeIndicator = useCallback(() => {
    const indicator = indicatorRef.current;
    const tab = tabRefs.current.get(value);
    if (!indicator) return;
    if (!tab || tab.offsetWidth === 0) {
      indicator.dataset.ready = "false";
      indicator.style.opacity = "0";
      return;
    }
    const wasReady = indicator.dataset.ready === "true";
    indicator.style.width = `${tab.offsetWidth}px`;
    const y = tab.offsetTop + tab.offsetHeight - indicator.offsetHeight;
    indicator.style.transform = `translate3d(${tab.offsetLeft}px, ${y}px, 0)`;
    indicator.style.opacity = "1";
    if (!wasReady) {
      // Apply the jump first, then switch transitions on for the next move.
      void indicator.offsetWidth;
      indicator.dataset.ready = "true";
    }
  }, [value]);

  // Labels and counts change a tab's width; a key of them re-places the indicator when they do.
  const tabsKey = items.map((item) => `${item.value}:${item.label}:${item.count ?? ""}`).join("|");

  // Before paint, so a tab switch never shows the indicator under the old tab for a frame.
  useLayoutEffect(() => { placeIndicator(); }, [placeIndicator, tabsKey]);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    // The row itself (hidden ↔ shown at the breakpoint, wrapping) and each tab (a count gaining a digit).
    const observer = new ResizeObserver(() => placeIndicator());
    observer.observe(list);
    tabRefs.current.forEach((tab) => observer.observe(tab));
    window.addEventListener("resize", placeIndicator);
    let alive = true;
    // A web font that finishes loading after the first placement changes every tab's width.
    document.fonts?.ready.then(() => { if (alive) placeIndicator(); });
    return () => {
      alive = false;
      observer.disconnect();
      window.removeEventListener("resize", placeIndicator);
    };
  }, [placeIndicator, tabsKey]);

  // Arrow keys move between tabs (and open them), Home/End jump to the ends - the WAI-ARIA tabs pattern.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
    if (!keys.includes(e.key) || items.length === 0) return;
    e.preventDefault();
    const at = Math.max(0, items.findIndex((item) => item.value === value));
    const next =
      e.key === "Home" ? 0
      : e.key === "End" ? items.length - 1
      : (at + (e.key === "ArrowRight" ? 1 : -1) + items.length) % items.length;
    const target = items[next].value;
    onValueChange(target);
    tabRefs.current.get(target)?.focus();
  };

  return (
    <div data-help={dataHelp} className={className}>
      <Select value={value} onValueChange={(v) => onValueChange(v as T)}>
        <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "h-10 w-full font-semibold", variant.select)} aria-label={ariaLabel ?? "Select tab"}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}{item.count != null ? ` (${item.count.toLocaleString("id-ID")})` : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <div
        ref={listRef}
        role="tablist"
        aria-label={ariaLabel}
        onKeyDown={onKeyDown}
        className={cn(variant.list, "relative sm:flex-wrap sm:gap-x-7 border-b border-border")}
        // Only read while the row is a grid (breakpoint "none" below sm); flex ignores it.
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
      >
        {items.map(({ value: v, label, icon: Icon, count, help }) => {
          const active = v === value;
          return (
            <button
              key={v}
              ref={(el) => { if (el) tabRefs.current.set(v, el); else tabRefs.current.delete(v); }}
              type="button"
              role="tab"
              aria-selected={active}
              // Roving focus: Tab lands on the open tab, the arrow keys move from there.
              tabIndex={active ? 0 : -1}
              data-help={help}
              data-help-current={active ? "" : undefined}
              onClick={() => onValueChange(v)}
              className={cn(
                // Same weight in every state: only colour changes, so no tab ever changes width.
                // The 3 px bottom padding is where the indicator and the preview line sit.
                "admin-tab group relative -mb-px inline-flex items-center justify-center gap-2 rounded-md px-0.5 pb-[13px] pt-1",
                "text-[13px] sm:text-sm font-semibold whitespace-nowrap",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              )}
            >
              <span
                className={cn(
                  "admin-tab-label inline-flex items-center gap-2",
                  active ? "text-foreground" : "text-muted-foreground group-hover:text-foreground/80",
                )}
              >
                {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
                {label}
              </span>
              {count != null && (
                <span
                  className={cn(
                    "admin-tab-count text-xs font-medium tabular-nums",
                    active ? "text-accent" : "text-muted-foreground/60 group-hover:text-muted-foreground",
                  )}
                >
                  {count.toLocaleString("id-ID")}
                </span>
              )}
              {/* Hover preview: thin and grey, so a hovered tab never reads as the open one. */}
              {!active && (
                <span aria-hidden className="admin-tab-preview pointer-events-none absolute inset-x-0 bottom-0 h-[2px] origin-center rounded-full bg-muted-foreground" />
              )}
            </button>
          );
        })}

        {/* The one indicator for the open tab; placed by placeIndicator(). */}
        <span
          ref={indicatorRef}
          aria-hidden
          data-ready="false"
          className="admin-tab-indicator pointer-events-none absolute left-0 top-0 h-[3px] w-0 rounded-full bg-accent opacity-0"
        />
      </div>
    </div>
  );
}
