import { LazyMotion, domAnimation, m, useReducedMotion } from "framer-motion";
import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useIsCmsPreview } from "@/contexts/CmsPreviewContext";

/**
 * Welcoming section-title motion primitives: when a heading scrolls into view its eyebrow ticks
 * draw outward, the heading rises word-by-word from behind a clip mask, and the subtitle fades up
 * last. Compose them inside a section so each keeps its own typography + CMS anchors.
 *
 * Default = visible: under reduced motion (or if the in-view trigger never fires) nothing is
 * hidden behind a JS-only state. Replays each time the block re-enters view (`once` defaults to false).
 */

const RISE_EASE = [0.19, 1, 0.22, 1] as const; // masked word rise
const SOFT_EASE = [0.22, 1, 0.36, 1] as const; // eyebrow draw / subtitle fade
const IN_VIEW_AMOUNT = 0.35;

interface MaskedWordsProps {
  text: string;
  /** Applied to each rising word (color/spacing). */
  className?: string;
  /** Word-index offset so stagger stays continuous across multiple spans (e.g. heading + accent). */
  startIndex?: number;
  baseDelay?: number;
  stagger?: number;
  duration?: number;
  once?: boolean;
  /** CMS inline-edit anchor. Only rendered inside a CMS preview, where the text
   *  collapses to a single editable node (see CmsPreviewContext). */
  cmsField?: string;
}

/**
 * Signature "masked word rise": splits `text` into words at render time and rises each from
 * behind an `overflow:hidden` mask, staggered. The small padding / negative margin on the mask
 * keeps descenders (g, y, Q) from being clipped. Words are joined by real space text nodes so
 * `textContent` stays clean for inline editing.
 *
 * The in-view trigger lives on the *unclipped* parent span: on a word, the mask clips it to ~0
 * visible area, so the `amount` threshold would never fire and the heading would stay blank.
 */
export function MaskedWords({
  text,
  className,
  startIndex = 0,
  baseDelay = 0.06,
  stagger = 0.11,
  duration = 0.85,
  once = false,
  cmsField,
}: MaskedWordsProps) {
  const reduce = useReducedMotion();
  const isCmsPreview = useIsCmsPreview();
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;

  // CMS preview: render ONE plain text node. Inline editing makes the anchored
  // element contenteditable, and that only behaves with a single text node -
  // the per-word spans below would scramble the caret as soon as you type.
  if (isCmsPreview) {
    return (
      <span className={cn("inline-block", className)} data-cms-field={cmsField}>
        {words.join(" ")}
      </span>
    );
  }

  // Reduced motion: render plain, fully-visible words - never hide behind state.
  if (reduce) {
    return (
      <>
        {words.map((word, i) => (
          <Fragment key={`${word}-${i}`}>
            <span className={cn("inline-block", className)}>{word}</span>
            {i < words.length - 1 ? " " : null}
          </Fragment>
        ))}
      </>
    );
  }

  return (
    <LazyMotion features={domAnimation}>
      <m.span
        className="inline"
        initial="hidden"
        whileInView="in"
        viewport={{ once, amount: IN_VIEW_AMOUNT }}
      >
        {words.map((word, i) => (
          <Fragment key={`${word}-${i}`}>
            <span
              className="inline-block overflow-hidden align-top"
              style={{ padding: ".12em .06em", margin: "-.12em -.06em" }}
            >
              <m.span
                className={cn("inline-block", className)}
                variants={{ hidden: { y: "118%" }, in: { y: 0 } }}
                transition={{ duration, ease: RISE_EASE, delay: baseDelay + (startIndex + i) * stagger }}
              >
                {word}
              </m.span>
            </span>
            {i < words.length - 1 ? " " : null}
          </Fragment>
        ))}
      </m.span>
    </LazyMotion>
  );
}

interface RevealLineProps {
  className?: string;
  delay?: number;
  duration?: number;
  /** transform-origin for the scaleX draw (e.g. "center", "left"). */
  origin?: string;
  once?: boolean;
}

/** Eyebrow tick / divider that draws outward via `scaleX(0 → 1)`. */
export function RevealLine({
  className,
  delay = 0,
  duration = 0.6,
  origin = "center",
  once = false,
}: RevealLineProps) {
  const reduce = useReducedMotion();
  return (
    <LazyMotion features={domAnimation}>
      <m.span
        aria-hidden="true"
        className={cn("block", className)}
        style={{ transformOrigin: origin }}
        initial={reduce ? false : { scaleX: 0 }}
        whileInView={reduce ? undefined : { scaleX: 1 }}
        viewport={{ once, amount: IN_VIEW_AMOUNT }}
        transition={{ duration, ease: SOFT_EASE, delay }}
      />
    </LazyMotion>
  );
}

interface RevealTextProps {
  children: ReactNode;
  as?: "span" | "p" | "div";
  className?: string;
  delay?: number;
  duration?: number;
  /** Travel distance (px). 0 = opacity-only (eyebrow label). */
  y?: number;
  once?: boolean;
  /** Pass-through, e.g. `data-cms-field` for inline editing. */
  [key: string]: unknown;
}

/** Fade-up reveal for eyebrow labels (`y={0}`) and subtitles. */
export function RevealText({
  children,
  as = "span",
  className,
  delay = 0,
  duration = 0.7,
  y = 14,
  once = false,
  ...rest
}: RevealTextProps) {
  const reduce = useReducedMotion();
  const Tag = as === "p" ? m.p : as === "div" ? m.div : m.span;
  return (
    <LazyMotion features={domAnimation}>
      <Tag
        className={className}
        initial={reduce ? false : { opacity: 0, y }}
        whileInView={reduce ? undefined : { opacity: 1, y: 0 }}
        viewport={{ once, amount: IN_VIEW_AMOUNT }}
        transition={{ duration, ease: SOFT_EASE, delay }}
        {...rest}
      >
        {children}
      </Tag>
    </LazyMotion>
  );
}
