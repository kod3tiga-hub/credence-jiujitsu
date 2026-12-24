/**
 * Form-field styling for the admin panel and the member/coach portal.
 *
 * The portal reuses the same styles, so the strings live here once - do not copy them into a
 * file-local `inputCls` / `labelCls` constant, or the styles drift apart.
 *
 * Append extras with `cn`:
 *   <Input className={cn(FORM_INPUT_CLS, "pl-9")} />
 */

/** Input: rounded-xl card surface, accent border + tint on focus, no default ring. */
export const FORM_INPUT_CLS =
  "rounded-xl bg-card border-border focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:border-accent focus-visible:bg-accent/5 transition-colors";

/** Textarea: the input styles plus a fixed size (the app never uses the drag handle). */
export const FORM_TEXTAREA_CLS = `${FORM_INPUT_CLS} resize-none`;

/** SelectTrigger: same surface, but Radix reports focus as `data-[state=open]`. */
export const FORM_SELECT_TRIGGER_CLS =
  "rounded-xl bg-card border-border focus:ring-0 focus:ring-offset-0 data-[state=open]:border-accent data-[state=open]:bg-accent/5 transition-colors";

/** Field label sitting above an input, inside a `space-y-1.5` group. */
export const FORM_LABEL_CLS = "text-xs font-semibold text-muted-foreground uppercase tracking-wide";

/**
 * Segmented control (the "By Class / Full List / Coaches" style view switcher and the
 * in-dialog TabsList). Below `sm` the labels shrink and padding tightens so a 3-way
 * switcher stops wrapping its label onto a second line on a phone.
 *
 * A group with three or more items should also carry `w-full sm:w-auto` and give each
 * item `flex-1 sm:flex-none`, so on mobile it takes its own full-width row.
 */
export const SEGMENTED_GROUP_CLS =
  "inline-flex items-center rounded-xl border border-border bg-muted/30 h-10 px-1 gap-0.5";

/** One button inside a `SEGMENTED_GROUP_CLS` (native button - add the active state). */
export const SEGMENTED_ITEM_CLS =
  "inline-flex items-center justify-center gap-1.5 sm:gap-2 rounded-[10px] px-2.5 sm:px-4 h-8 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors";

/** A shadcn `TabsTrigger` styled as a segmented item (carries the active state). */
export const SEGMENTED_TAB_CLS =
  "rounded-[10px] px-2.5 sm:px-4 h-8 text-xs sm:text-sm font-semibold whitespace-nowrap data-[state=active]:bg-accent data-[state=active]:text-background";

/**
 * A name in a row that opens its own page (a `RecordLink`): underlined on hover, the
 * accent colour, no new motion. Plain text (no access, no id) carries none of it.
 */
export const NAME_LINK_CLS = "hover:text-accent hover:underline underline-offset-2 transition-colors";
