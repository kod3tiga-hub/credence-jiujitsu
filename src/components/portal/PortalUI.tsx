import { forwardRef, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as SelectPrimitive from "@radix-ui/react-select";
import { cn } from "@/lib/utils";
import { SlowConnectionLine } from "@/components/shared/SlowConnectionLine";
import { beltLook, beltRingShadow, initialsOf, TAG_TONE } from "@/components/portal/portalTheme";
import { StatusChip } from "@/components/shared/StatusChip";
import type { StatusTone } from "@/lib/statusTone";
import { getImageFallbackUrl, getOptimizedImageUrl } from "@/lib/imageDelivery";
import { localPhoneDigits, PHONE_COUNTRY_CODE, phoneFromLocalInput } from "@/lib/phoneNumber";
import { haptic, prefersReducedMotion } from "@/lib/portalMotion";
import ThemedDatePicker from "@/components/ui/themed-date-picker";
import emblemMark from "@/assets/IMG_3134-160.webp";

/**
 * Shared building blocks of the member + coach portal. Buttons come in three tiers; the
 * `.portal` CSS in index.css gives each tier its hover, press and focus feedback.
 */

const reduceMotion = prefersReducedMotion;
const buzz = haptic;

/** Primary press: a ripple from the finger plus a light haptic. */
function ripple(e: React.PointerEvent<HTMLElement>) {
  const b = e.currentTarget;
  if ((b as HTMLButtonElement).disabled) return;
  buzz(8);
  if (reduceMotion()) return;
  const r = b.getBoundingClientRect();
  const d = Math.max(r.width, r.height) * 2.2;
  const s = document.createElement("span");
  s.style.cssText =
    `position:absolute;left:${e.clientX - r.left}px;top:${e.clientY - r.top}px;width:${d}px;height:${d}px;` +
    "border-radius:50%;background:currentColor;pointer-events:none;animation:portalRipple 450ms cubic-bezier(.2,0,0,1) forwards";
  b.appendChild(s);
  window.setTimeout(() => s.remove(), 470);
}

type Tier = "primary" | "secondary" | "ghost";

export const PButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { tier?: Tier }>(
  function PButton({ tier = "secondary", className, onPointerDown, type = "button", ...props }, ref) {
    return (
      <button
        ref={ref}
        type={type}
        data-tier={tier}
        className={cn(tier === "primary" && "relative overflow-hidden", className)}
        onPointerDown={(e) => {
          if (tier === "primary") ripple(e);
          else if (tier === "ghost") buzz(5);
          onPointerDown?.(e);
        }}
        {...props}
      />
    );
  },
);

/** The sage filled action - the design's `min-height:52px … #8db097` button. */
export const PRIMARY_BTN =
  "flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-portal-sage font-bold text-portal-bg disabled:cursor-not-allowed";
/** Outlined secondary - transparent with the #333 edge. */
export const SECONDARY_BTN =
  "flex items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-portal-edge bg-transparent font-semibold text-white";

// Shared tokens

/**
 * Anything laid over a photo - a chip, an icon button. The fill alone vanished on a dark photo
 * and the edge on a light one; blur + a thin light outline keep it readable on both.
 */
export const PHOTO_OVERLAY = "border border-white/15 bg-[rgba(10,10,10,.55)] backdrop-blur-sm";

/**
 * The portal type scale. Pick a step instead of typing a size. Times lead a session (members
 * scan a timetable by time) but sit one step above the class name, not three.
 */
export const TYPE = {
  /** Page title on the phone (`PageTitle` renders it). */
  title: "text-[26px] font-semibold leading-[1.2]",
  /** A heading inside a page, a sheet title. */
  section: "text-[20px] font-semibold leading-[1.25]",
  /** The start time that leads a session card or row. */
  time: "text-[24px] font-semibold leading-[1.1] tracking-[-.01em] tabular-nums",
  /** A class, plan or person name on a card. */
  cardTitle: "text-[18px] font-semibold leading-[1.25]",
  body: "text-[16px] leading-[1.5]",
  secondary: "text-[14px] leading-[1.5]",
  caption: "text-[13px] leading-[1.5]",
} as const;

/** Content hairline between rows; `portal-edge` is for the borders of controls. */
export const DIVIDER = "#262626";

/** One icon set: Lucide paths, stroke 2. Sizes: 20 in list rows, 16 inline, 22–24 in navigation. */
export const ICON_PATH = {
  chevronRight: ["m9 18 6-6-6-6"],
  chevronLeft: ["m15 18-6-6 6-6"],
  chevronDown: ["m6 9 6 6 6-6"],
  check: ["M20 6 9 17l-5-5"],
  lock: ["M6 11h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z", "M8 11V7a4 4 0 0 1 8 0v4"],
  close: ["M18 6 6 18", "M6 6l12 12"],
} as const;

export function PortalIcon({ name, size = 20, color = "currentColor", className }: { name: keyof typeof ICON_PATH; size?: number; color?: string; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={cn("flex-none", className)} aria-hidden>
      {ICON_PATH[name].map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

/**
 * The belt drawn as a bar with its stripe tab (profile pages, Progress). `bleed` runs it edge to
 * edge on the phone. Black gets a light outline and the red tab; no belt is a dashed outline.
 */
export function BeltStrip({ belt, stripes, label, maxStripes = 4, bleed, className }: {
  belt: string | null | undefined;
  stripes: number;
  label: string;
  maxStripes?: number;
  bleed?: boolean;
  className?: string;
}) {
  const l = beltLook(belt);
  const edge = `1px ${l.dashed ? "dashed" : "solid"} ${l.edge}`;
  return (
    <div
      role="img"
      aria-label={label}
      className={cn("relative h-[30px] overflow-hidden", bleed ? "-mx-6 shadow-[inset_0_-3px_0_rgba(0,0,0,.18)]" : "rounded-md", className)}
      style={bleed ? { background: l.background, borderTop: edge, borderBottom: edge } : { background: l.background, border: edge }}
    >
      {belt && (
        <div className="absolute bottom-0 top-0 flex w-24 items-center gap-2 px-3" style={{ right: bleed ? 48 : 40, background: l.tab }}>
          {Array.from({ length: Math.min(maxStripes, stripes) }).map((_, i) => <span key={i} className="h-full w-1.5 bg-[#f2f2f2]" />)}
        </div>
      )}
    </div>
  );
}

/**
 * The phone's pinned action: the screen's main button (and anything that belongs to it) stays
 * on screen above the tab bar while the page scrolls. A spacer of the same height keeps the end
 * of the page reachable. Phone layouts only - the shells' tab bars are 72px + the safe area.
 */
export function StickyActionBar({ children, className }: { children: ReactNode; className?: string }) {
  // The bar goes into <body>: inside the page, a page transition's transform would make it
  // position against the sliding page instead of the screen for the length of the slide.
  const bar = (
    <div
      className={cn(
        "portal fixed inset-x-0 bottom-[calc(73px+env(safe-area-inset-bottom))] z-30 flex flex-col gap-2 border-t border-portal-line bg-[rgba(10,10,10,.94)] px-6 py-3 font-sans text-white backdrop-blur-sm",
        className,
      )}
    >
      {children}
    </div>
  );
  return (
    <>
      <div aria-hidden className="h-[84px] flex-none" />
      {typeof document === "undefined" ? bar : createPortal(bar, document.body)}
    </>
  );
}

/** The phone's filter button: opens the filter fields; a dot while a filter is set. */
export function FilterToggle({ open, active, onClick, label = "Filter" }: { open: boolean; active: boolean; onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-expanded={open}
      onClick={onClick}
      className="relative flex h-11 w-11 flex-none items-center justify-center rounded-xl border"
      style={{ background: open ? "rgba(141,176,151,.10)" : "#121212", borderColor: open ? "#8db097" : "#333333" }}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={open ? "#8db097" : "#ffffff"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 6h18M7 12h10M10 18h4" /></svg>
      {active && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-portal-sage" />}
    </button>
  );
}

/** One-tap choices for a common value (period, date). The full control stays available beside them. */
export function PresetChips({ options, value, onChange, label }: { options: PickerOption[]; value: string; onChange: (v: string) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="portal-noscroll flex gap-2 overflow-x-auto">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className="min-h-11 flex-none whitespace-nowrap rounded-full border px-3.5 text-[14px] font-semibold"
            style={{ background: on ? "#8db097" : "transparent", borderColor: on ? "#8db097" : "#333333", color: on ? "#0a0a0a" : "#ffffff" }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** The chevron at the end of a tappable list row - always 20px grey. */
export const RowChevron = ({ className }: { className?: string }) => <PortalIcon name="chevronRight" color="#a6a6a6" className={className} />;

/**
 * A person's round avatar: the photo, else initials (also when the photo fails to load). The
 * belt ring is a box-shadow outside the circle (`beltRingShadow`): a light hairline around a
 * black belt, no ring without a belt.
 */
export function PortalAvatar({ photo, name, size, ring, ringWidth = 2, selected, className, fontSize }: {
  photo?: string | null;
  name: string | null | undefined;
  size: number;
  /** A belt ring colour (`beltRingColor`); omit for no ring. */
  ring?: string | null;
  ringWidth?: number;
  /** A selection ring instead of a belt ring (the tab bar's Profile avatar). */
  selected?: string;
  className?: string;
  fontSize?: number;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  const show = !!photo && broken !== photo;
  return (
    <span
      aria-hidden
      className={cn("flex flex-none items-center justify-center rounded-full bg-portal-line font-bold text-white", className)}
      style={{
        width: size,
        height: size,
        fontSize: fontSize ?? Math.max(9, Math.round(size / 3)),
        boxShadow: selected ? `0 0 0 ${ringWidth}px ${selected}` : beltRingShadow(ring, ringWidth),
      }}
    >
      {show ? (
        <img src={photo!} alt="" loading="lazy" decoding="async" onError={() => setBroken(photo!)} className="h-full w-full rounded-full object-cover" />
      ) : (
        initialsOf(name)
      )}
    </span>
  );
}

/**
 * A number that counts up once when it scrolls into view (900 ms, ease-out cubic,
 * Indonesian digit grouping) - the design's `data-countup`.
 */
export function CountUp({ value, className }: { value: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(value);
  const done = useRef(false);

  useEffect(() => {
    setShown(value);
    const el = ref.current;
    if (!el || done.current || reduceMotion() || !("IntersectionObserver" in window)) return;
    const m = value.match(/(\d[\d.,]*)/);
    if (!m) return;
    const raw = m[1];
    const n = parseFloat(raw.replace(/[.,](?=\d{3}\b)/g, "").replace(",", "."));
    if (!Number.isFinite(n) || n === 0) return;
    let frame = 0;
    let settle = 0;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting || done.current) return;
        done.current = true;
        io.disconnect();
        const t0 = performance.now();
        const step = (now: number) => {
          // A frame's timestamp can precede t0; clamp so the first frame never shows "-0".
          const k = Math.min(1, Math.max(0, (now - t0) / 900));
          const v = n * (1 - Math.pow(1 - k, 3));
          setShown(k < 1 ? value.replace(raw, Math.round(v).toLocaleString("id-ID")) : value);
          if (k < 1) frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
        // Settle on the real number even when frames are throttled (background tab).
        settle = window.setTimeout(() => setShown(value), 950);
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(frame);
      window.clearTimeout(settle);
    };
  }, [value]);

  return (
    <span ref={ref} className={className}>
      {shown}
    </span>
  );
}

/**
 * A status pill in the portal: `StatusChip` at row size (`12px 500`), the tone from the status
 * module - colour = who acts next. `shape="md"` is the 6px-radius tag.
 */
export function Chip({
  tone,
  children,
  shape = "full",
  className,
}: {
  tone: StatusTone;
  children: ReactNode;
  shape?: "full" | "md";
  className?: string;
}) {
  return (
    <StatusChip tone={tone} size="row" className={cn(shape === "md" && "rounded-md", className)}>
      {children}
    </StatusChip>
  );
}

/**
 * A pill that is not a status - a class format ("Gi"), an audience ("Kids only"), a count
 * ("3 upcoming"), "You teach". Grey, or sage for the coach's own marker. Same shape as `Chip`.
 */
export function Tag({
  tone = "plain",
  children,
  shape = "full",
  className,
}: {
  tone?: keyof typeof TAG_TONE;
  children: ReactNode;
  shape?: "full" | "md";
  className?: string;
}) {
  const t = TAG_TONE[tone];
  return (
    <span
      className={cn(
        "whitespace-nowrap border px-2 py-0.5 text-[12px] font-medium",
        shape === "full" ? "rounded-full" : "rounded-md",
        className,
      )}
      style={{ background: t.bg, borderColor: t.bd, color: t.c }}
    >
      {children}
    </span>
  );
}

/**
 * The class's real photo - the image uploaded in the Class Manager (a special class's poster
 * when it has one), the same picture the website shows - `object-cover` at the given vertical
 * focus. No stock fallback: without a photo the card shows the faint academy mark.
 */
export function ClassPhotoImg({ src, position = "center", className }: { src: string | null | undefined; position?: string; className?: string }) {
  // No photo: the academy mark, faint, so an empty card reads as a placeholder, not a gap.
  if (!src)
    return (
      <span aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <img src={emblemMark} alt="" className="h-14 w-14 object-contain opacity-[.12]" />
      </span>
    );
  return (
    <img
      src={getOptimizedImageUrl(src, { width: 960, quality: 75, format: "webp" })}
      alt=""
      loading="lazy"
      decoding="async"
      onError={(e) => {
        const img = e.currentTarget;
        const original = getImageFallbackUrl(src);
        if (img.src !== original) img.src = original;
      }}
      className={cn("pointer-events-none absolute inset-0 h-full w-full object-cover", className)}
      style={{ objectPosition: position }}
    />
  );
}

/** The 13px uppercase sage kicker. */
export function Kicker({ children, className, color }: { children: ReactNode; className?: string; color?: string }) {
  return (
    <span
      className={cn("text-[13px] font-bold uppercase tracking-[.06em] text-portal-sage", className)}
      style={color ? { color } : undefined}
    >
      {children}
    </span>
  );
}

/** A spinner inside a sage button while a request runs (the design's booking spinner). */
export function Spinner() {
  return (
    <span
      aria-label="Loading"
      className="h-5 w-5 animate-spin rounded-full border-[2.5px] border-[rgba(10,10,10,.25)] border-t-portal-bg"
    />
  );
}

/**
 * The design's centred modal: black 72% backdrop, `#121212` panel, 24px radius, 24px
 * padding. Radix supplies focus trapping and Escape.
 */
export function PortalDialog({
  open,
  onOpenChange,
  width = 440,
  label,
  children,
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  width?: number;
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="portal portal-overlay fixed inset-0 z-[90] bg-black/[.72]" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className={cn(
            // Centred by inset + auto margins, not a translate: the open/close keyframes own transform.
            "portal portal-dialog fixed inset-0 z-[90] m-auto flex h-fit max-h-[90vh] flex-col gap-3 overflow-y-auto",
            "rounded-[24px] border border-portal-edge bg-portal-card p-6 font-sans text-white outline-none",
            className,
          )}
          style={{ width: `min(${width}px, calc(100% - 40px))` }}
        >
          <DialogPrimitive.Title className="sr-only">{label}</DialogPrimitive.Title>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/**
 * The phone variant of the same dialog: full width minus 20px each side, a 22/20px body
 * and a two-column button row pinned below it.
 */
export function PortalSheetDialog({
  open,
  onOpenChange,
  label,
  children,
  actions,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label: string;
  children: ReactNode;
  actions: ReactNode;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="portal portal-overlay fixed inset-0 z-[80] bg-black/[.72]" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="portal portal-dialog fixed inset-x-5 inset-y-0 z-[80] my-auto h-fit overflow-hidden rounded-[24px] border border-portal-edge bg-portal-card font-sans text-white outline-none"
        >
          <DialogPrimitive.Title className="sr-only">{label}</DialogPrimitive.Title>
          <div className="px-5 pb-5 pt-[22px]">{children}</div>
          <div className="grid grid-cols-2 gap-2.5 px-5 pb-5">{actions}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/**
 * A full-screen sheet on the phone for a long form (Add Child): a fixed header, the form
 * scrolling under it, and the action pinned at the bottom with the safe area respected.
 */
export function PortalFullSheet({ open, onOpenChange, label, header, footer, children }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label: string;
  header: ReactNode;
  footer: ReactNode;
  children: ReactNode;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="portal portal-fullsheet fixed inset-0 z-[85] flex flex-col bg-portal-bg font-sans text-white outline-none"
        >
          <DialogPrimitive.Title className="sr-only">{label}</DialogPrimitive.Title>
          <div className="flex-none border-b border-portal-line px-6 pb-3 pt-[calc(12px+env(safe-area-inset-top))]">{header}</div>
          {/* `[&>*]:flex-none`: a row with its own min-h (the agree box) would otherwise shrink to that
              height once the form outgrows the screen, and its text would spill over the next row. */}
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5 [&>*]:flex-none">{children}</div>
          <div className="flex flex-none flex-col gap-2 border-t border-portal-line bg-[rgba(10,10,10,.94)] px-6 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]">{footer}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

// Phone pickers

/** The phone's select: a labelled `PortalSelect` in the phone field style (same list as desktop). */
export function SelectField({
  label,
  value,
  options,
  onChange,
  placeholder,
  disabled,
}: {
  label: string;
  value: string;
  options: PickerOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-[14px] font-bold text-white">{label}</label>
      <PortalSelect
        id={id}
        phone
        value={value}
        onChange={onChange}
        options={options}
        placeholder={placeholder}
        disabled={disabled}
        className="min-h-12 w-full rounded-xl border border-portal-edge bg-portal-card px-3 text-[16px] text-white outline-none"
      />
    </div>
  );
}

export interface PickerOption {
  value: string;
  label: string;
  /** A small picture before the label, in the list and in the closed field (e.g. a belt). */
  lead?: ReactNode;
}

/** The desktop select trigger in the design's dark field style (render it through `PortalSelect`). */
export const DESKTOP_SELECT =
  "min-h-11 rounded-xl border border-portal-edge bg-portal-card px-3 text-[15px] text-white outline-none [color-scheme:dark]";

/** Radix Select refuses an empty item value, and the portal's "All …" / "Not set" options are "". */
const EMPTY_VALUE = "__portal_empty__";
const fromRadix = (v: string) => (v === EMPTY_VALUE ? "" : v);

/**
 * The portal's one dropdown. Never a native `<select>`: the browser draws that list itself
 * (white/blue OS highlight), so it cannot follow the design. `className` styles the trigger
 * (`DESKTOP_SELECT`, `DESKTOP_FIELD`, …); the list is the same dark panel everywhere.
 */
export function PortalSelect({
  value,
  onChange,
  options,
  className,
  id,
  ariaLabel,
  disabled,
  placeholder,
  phone,
}: {
  value: string;
  onChange: (value: string) => void;
  options: PickerOption[];
  className?: string;
  id?: string;
  ariaLabel?: string;
  disabled?: boolean;
  /** Shown while the value matches no option (e.g. "Not set" when "" is not offered). */
  placeholder?: string;
  /** Taller, 16px rows for a finger. */
  phone?: boolean;
}) {
  // "" is an option only when the list offers it; otherwise it means "nothing chosen" → placeholder.
  const hasEmpty = options.some((o) => o.value === "");
  const toRadix = (v: string) => (v === "" && hasEmpty ? EMPTY_VALUE : v);
  return (
    <SelectPrimitive.Root value={toRadix(value ?? "")} onValueChange={(v) => onChange(fromRadix(v))} disabled={disabled}>
      <SelectPrimitive.Trigger
        id={id}
        aria-label={ariaLabel}
        className={cn(
          className,
          "group inline-flex items-center justify-between gap-2.5 text-left transition-colors",
          "hover:border-portal-edge-hi focus-visible:border-portal-sage data-[state=open]:border-portal-sage",
          "disabled:cursor-not-allowed disabled:opacity-50",
        )}
      >
        <span className="min-w-0 truncate data-[placeholder]:text-portal-dim"><SelectPrimitive.Value placeholder={placeholder} /></span>
        <SelectPrimitive.Icon asChild>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#a6a6a6" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="flex-none transition-transform duration-200 group-data-[state=open]:rotate-180" aria-hidden>
            <path d="m6 9 6 6 6-6" />
          </svg>
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        {/* Above every portal layer (sheets 80–85, dialogs 90–95): a list opened inside one must not open behind it. */}
        <SelectPrimitive.Content
          position="popper"
          sideOffset={6}
          className="z-[100] max-h-[min(var(--radix-select-content-available-height),320px)] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-xl border border-portal-edge bg-portal-card p-1 text-white shadow-[0_12px_32px_rgba(0,0,0,.55)] data-[state=open]:animate-portal-up"
        >
          <SelectPrimitive.Viewport className="flex flex-col gap-0.5">
            {options.map((o) => (
              <SelectPrimitive.Item
                key={o.value}
                value={toRadix(o.value)}
                className={cn(
                  "relative flex cursor-pointer select-none items-center gap-3 rounded-lg py-2 pl-3 pr-9 text-portal-soft",
                  phone ? "min-h-12 text-[16px]" : "min-h-10 text-[15px]",
                  "outline-none transition-colors data-[highlighted]:bg-portal-raised data-[highlighted]:text-white data-[state=checked]:font-semibold data-[state=checked]:text-white data-[disabled]:pointer-events-none data-[disabled]:opacity-40",
                )}
              >
                <SelectPrimitive.ItemText>
                  {o.lead ? <span className="inline-flex items-center gap-2.5">{o.lead}{o.label}</span> : o.label}
                </SelectPrimitive.ItemText>
                <SelectPrimitive.ItemIndicator className="absolute right-3 flex items-center">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                </SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

/**
 * The design's loading state: pulsing #1a1a1a blocks in the page's rhythm. With `onRetry` (the
 * page's `restartLoading(queryClient, keys)`) a load still running after ~10 s adds `SlowConnectionLine` under
 * the blocks; the blocks themselves never change.
 */
export function PortalLoading({ onRetry }: { onRetry?: () => unknown } = {}) {
  const blocks: [number, string][] = [[14, "40%"], [28, "65%"], [160, "100%"], [72, "100%"], [72, "100%"], [72, "100%"]];
  const loader = (
    <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-4">
      {blocks.map(([h, w], i) => (
        <div key={i} className="flex-none animate-portal-pulse rounded-xl bg-portal-raised" style={{ height: h, width: w }} />
      ))}
    </div>
  );
  if (!onRetry) return loader;
  return (
    <div className="flex flex-col gap-4">
      {loader}
      <SlowConnectionLine surface="portal" onRetry={onRetry} />
    </div>
  );
}

// Date field

/**
 * A labelled date: the app's one date picker (`ThemedDatePicker`)
 * in the portal's field box. Forms read "DD/MM/YYYY" while empty; a filter passes
 * `placeholder="Any date"`. `field` is the box (default: the phone field); a birth date spreads
 * `birthDatePickerProps` and a To date passes the From as `minDate`.
 */
export function DateField({ label, value, onChange, field, labelClassName, ...picker }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  field?: string;
  labelClassName?: string;
  placeholder?: string;
  allowClear?: boolean;
  minDate?: string;
  maxDate?: string;
  fromYear?: number;
  openTo?: string;
  align?: "start" | "center" | "end";
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className={labelClassName ?? "text-[14px] font-bold text-white"}>{label}</label>
      <ThemedDatePicker id={id} value={value} onChange={onChange} className={field ?? DATE_FIELD} {...picker} />
    </div>
  );
}

/** The portal's text fields (not the admin FORM_INPUT_CLS spec): desktop on #0a0a0a, phone on #121212. */
export const DESKTOP_FIELD =
  "min-h-12 w-full rounded-xl border border-portal-edge bg-portal-bg px-3.5 text-[16px] text-white outline-none [color-scheme:dark] focus:border-portal-sage";
export const PHONE_FIELD =
  "min-h-12 w-full rounded-xl border border-portal-edge bg-portal-card px-4 text-[16px] text-white outline-none [color-scheme:dark] focus:border-portal-sage focus:bg-[rgba(141,176,151,.05)]";
/** A date field on a phone page: the phone field's box (`DateField`'s default). */
export const DATE_FIELD = cn(PHONE_FIELD, "h-auto px-3.5 text-[15px] focus:bg-portal-card");
/** Added after DESKTOP_FIELD / PHONE_FIELD on a read-only field: greyed like Account's email box, no focus glow. */
export const READ_ONLY_FIELD =
  "bg-portal-chip text-portal-sub focus:border-portal-edge focus:bg-portal-chip focus-within:border-portal-edge";

/**
 * A phone number field with a fixed "+62" in front (src/lib/phoneNumber.ts): the person
 * types only the number after it, and the value saved is "+62…". `className` is the
 * field style (DESKTOP_FIELD / PHONE_FIELD); the box, not the inner input, carries it.
 */
export function PortalPhoneInput({ id, value, onChange, className, placeholder = "812 3456 7890", invalid, readOnly }: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  className: string;
  placeholder?: string;
  invalid?: boolean;
  /** Shown, not typed - e.g. the guardian's number copied by "I'm the emergency contact". */
  readOnly?: boolean;
}) {
  return (
    <div className={cn(className, "flex items-stretch overflow-hidden p-0 focus-within:border-portal-sage", invalid && "border-portal-danger", readOnly && READ_ONLY_FIELD)}>
      <span aria-hidden className="flex flex-none items-center border-r border-portal-edge px-3.5 text-[16px] font-semibold text-portal-sub">
        {PHONE_COUNTRY_CODE}
      </span>
      <input
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        aria-label={id ? undefined : "Phone number after +62"}
        value={localPhoneDigits(value)}
        placeholder={placeholder}
        onChange={(e) => onChange(phoneFromLocalInput(e.target.value))}
        readOnly={readOnly}
        className={cn("min-w-0 flex-1 bg-transparent px-3.5 text-[16px] text-white outline-none", readOnly && "text-portal-sub")}
      />
    </div>
  );
}

/** A page title: 34px bold on desktop, 26px semibold on the phone (the design's two h1s). */
export function PageTitle({ desktop, children, className, topBar }: { desktop: boolean; children: ReactNode; className?: string; topBar?: boolean }) {
  return desktop
    ? <h1 className={cn("m-0 text-[34px] font-bold leading-[1.1]", className)}>{children}</h1>
    : <h1 data-portal-title={topBar ? "" : undefined} className={cn("m-0 text-[26px] font-semibold leading-[1.2] text-white [text-wrap:balance]", className)}>{children}</h1>;
}

/** The design's section label: 13px bold uppercase, sage on the phone, grey on desktop. */
export function SectionLabel({ children, color = "#8db097", className }: { children: ReactNode; color?: string; className?: string }) {
  return <div className={cn("text-[13px] font-bold uppercase tracking-[.06em]", className)} style={{ color }}>{children}</div>;
}

/** A chevron row on the phone: label + optional value, bottom hairline. */
export function ChevronRow({ label, value, onClick, divider = "#262626" }: { label: string; value?: string; onClick: () => void; divider?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-14 w-full items-center gap-3 rounded-none border-0 border-b bg-transparent px-0.5 py-3 text-left"
      style={{ borderBottomColor: divider }}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[16px] font-semibold text-white">{label}</span>
        {value && <span className="text-[14px] text-portal-sub">{value}</span>}
      </div>
      <RowChevron />
    </button>
  );
}

/** The design's on/off switch (desktop 46×28, knob slides). */
export function Switch({ on, label, onToggle, disabled }: { on: boolean; label: string; onToggle: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className="relative h-7 w-[46px] flex-none rounded-full border-0 p-0 disabled:opacity-50"
      style={{ background: on ? "#8db097" : "#333333" }}
    >
      {/* The knob moves by transform (no layout) and settles with a small overshoot. */}
      <span className="absolute left-1 top-1 h-5 w-5 rounded-full bg-white transition-transform duration-220 ease-portal-settle" style={{ transform: on ? "translateX(18px)" : "none" }} />
    </button>
  );
}
