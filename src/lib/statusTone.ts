/**
 * The one tone source for every status chip in the app - admin, member and coach portal, and
 * the public pages.
 *
 * **Colour = who has to act next.** A status module (`paymentStatus.ts`, `invoiceStatus.ts`,
 * `membershipStatus.ts`, the booking outcomes, …) owns the *words* and returns one of these
 * tone names; `StatusChip` (`src/components/shared/StatusChip.tsx`) turns the name into
 * colour.
 *
 * Sage (`accent`) is deliberately not a tone: it marks selection and actions, never a status.
 */

export const STATUS_TONES = ["success", "warning", "info", "error", "neutral"] as const;
export type StatusTone = (typeof STATUS_TONES)[number];

/** What each tone means - the rule a status module follows when it picks one. */
export const STATUS_TONE_MEANING: Record<StatusTone, string> = {
  success: "Went well, done",
  warning: "The academy has to act",
  info: "The member has to act",
  error: "Failed or stopped",
  neutral: "Closed, past, inactive",
};

/**
 * The CSS variables behind each tone (`--status-<tone>`, HSL triplets in `src/index.css`).
 * The dark values are the default; `.theme-light` swaps in the darker set so a chip on a
 * white public canvas keeps its contrast, and an opaque dark surface restores the dark set.
 */
export const STATUS_TONE_HSL: Record<"dark" | "light", Record<StatusTone, string>> = {
  dark: {
    success: "142 69% 58%", // #4ade80
    warning: "43 96% 56%", // #fbbf24
    info: "198 93% 60%", // #38bdf8
    error: "0 91% 71%", // #f87171
    neutral: "0 0% 65%", // #a6a6a6
  },
  light: {
    success: "142 72% 29%", // #15803d
    warning: "26 90% 37%", // #b45309
    info: "201 96% 32%", // #0369a1
    error: "0 74% 42%", // #b91c1c
    neutral: "0 0% 38%", // #616161
  },
};

/**
 * Chip colours: text + 10 % fill + 30 % border. Written out in full so Tailwind's scanner
 * keeps every class.
 */
export const STATUS_TONE_CLASS: Record<StatusTone, string> = {
  success: "text-status-success bg-status-success/10 border-status-success/30",
  warning: "text-status-warning bg-status-warning/10 border-status-warning/30",
  info: "text-status-info bg-status-info/10 border-status-info/30",
  error: "text-status-error bg-status-error/10 border-status-error/30",
  neutral: "text-status-neutral bg-status-neutral/10 border-status-neutral/30",
};

/** On a photo (`StatusChip size="overlay"`): tone text and border over dark glass. */
export const STATUS_TONE_OVERLAY_CLASS: Record<StatusTone, string> = {
  success: "text-status-success border-status-success/40",
  warning: "text-status-warning border-status-warning/40",
  info: "text-status-info border-status-info/40",
  error: "text-status-error border-status-error/40",
  neutral: "text-status-neutral border-status-neutral/40",
};

/**
 * A note inside a dialog or above a list that tells the reader something needs care - "3
 * upcoming bookings will be cancelled". Tinted like a chip, as a padded block of small text.
 */
export const STATUS_TONE_NOTE_CLASS: Record<StatusTone, string> = {
  success: "rounded-xl border border-status-success/30 bg-status-success/10 px-3 py-2 text-xs text-status-success",
  warning: "rounded-xl border border-status-warning/30 bg-status-warning/10 px-3 py-2 text-xs text-status-warning",
  info: "rounded-xl border border-status-info/30 bg-status-info/10 px-3 py-2 text-xs text-status-info",
  error: "rounded-xl border border-status-error/30 bg-status-error/10 px-3 py-2 text-xs text-status-error",
  neutral: "rounded-xl border border-status-neutral/30 bg-status-neutral/10 px-3 py-2 text-xs text-status-neutral",
};

/** A clickable chip (`StatusChip` with `onClick`): the fill deepens on hover. */
export const STATUS_TONE_HOVER_CLASS: Record<StatusTone, string> = {
  success: "hover:bg-status-success/20",
  warning: "hover:bg-status-warning/20",
  info: "hover:bg-status-info/20",
  error: "hover:bg-status-error/20",
  neutral: "hover:bg-status-neutral/20",
};

/** The tone's text colour alone - a status word or icon outside a chip. */
export const STATUS_TONE_TEXT: Record<StatusTone, string> = {
  success: "text-status-success",
  warning: "text-status-warning",
  info: "text-status-info",
  error: "text-status-error",
  neutral: "text-status-neutral",
};

/**
 * The tone as a CSS colour for an inline style or a chart (`alpha` 0–1). It reads the
 * variable, so it follows the canvas like the classes do.
 */
export function statusToneColor(tone: StatusTone, alpha = 1): string {
  return alpha === 1 ? `hsl(var(--status-${tone}))` : `hsl(var(--status-${tone}) / ${alpha})`;
}
