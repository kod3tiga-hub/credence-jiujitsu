/**
 * Homepage sections render twice: the desktop layout (`hidden lg:contents`) and the mobile
 * one (`lg:hidden`). The desktop copy keeps the section's id (`classes`, `faq`, …) and the
 * mobile copy carries `<id>-mobile`, so ids stay unique. A `/#classes` link must land on
 * whichever copy is actually on screen - a `display:none` element has no box to scroll to.
 */
export function mobileSectionId(id: string) {
  return `${id}-mobile`;
}

export function findSectionElement(id: string): HTMLElement | null {
  for (const candidate of [id, mobileSectionId(id)]) {
    const el = document.getElementById(candidate);
    if (el && el.getClientRects().length > 0) return el;
  }
  return document.getElementById(id);
}

/**
 * Moving to a homepage section from the announcement bar, as a short "landing" instead of a long
 * scroll: the content fades out, the page is put a little above the section while nobody sees
 * it, then it fades back in while gliding the last stretch onto the section. The sections above
 * are never scrolled past, so their reveal animations never fire on the way, and the section's
 * own animations play as it glides into view, the way they do on a normal scroll.
 *
 * While `<html data-section-jump>` is set the homepage content is transparent (index.css).
 */
const JUMP_ATTR = "data-section-jump";
/** Matches the fade-out in index.css (`[data-homepage-main]`). */
const FADE_OUT_MS = 180;
/** The glide onto the section, started as the content fades back in. */
const GLIDE_MS = 900;

function hideForSectionJump() {
  document.documentElement.setAttribute(JUMP_ATTR, "");
}

function revealAfterSectionJump() {
  document.documentElement.removeAttribute(JUMP_ATTR);
}

/** `behavior: "instant"` also overrides the `scroll-behavior: smooth` set on `html`. */
function instantScrollTo(top: number) {
  window.scrollTo({ top, behavior: "instant" as ScrollBehavior });
}

function visibleSection(id: string): HTMLElement | null {
  const el = findSectionElement(id);
  return el && el.getClientRects().length > 0 ? el : null;
}

/** Where the page must stand for the section to sit under the fixed header (its scroll-margin). */
function sectionScrollTop(el: HTMLElement) {
  const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
  return Math.max(0, el.getBoundingClientRect().top + window.scrollY - margin);
}

/** How far above the section the glide starts. */
const leadIn = () => Math.min(window.innerHeight * 0.35, 320);

/** easeOutQuart: moves off at once, then settles gently - an arrival, not a lurch. */
const easeOut = (t: number) => 1 - Math.pow(1 - t, 4);

/**
 * Glide onto the section. The target is re-read every frame, so content still settling above it
 * cannot make the glide land short. Stops the moment the visitor scrolls on their own.
 */
function glideToSection(el: HTMLElement) {
  const from = window.scrollY;
  const started = performance.now();
  let stopped = false;
  const events = ["wheel", "touchstart", "keydown", "mousedown"] as const;
  const stop = () => { stopped = true; };
  const cleanup = () => events.forEach((e) => window.removeEventListener(e, stop));
  events.forEach((e) => window.addEventListener(e, stop, { passive: true }));

  const step = (now: number) => {
    if (stopped) return cleanup();
    const t = Math.min(1, (now - started) / GLIDE_MS);
    instantScrollTo(from + (sectionScrollTop(el) - from) * easeOut(t));
    if (t < 1) requestAnimationFrame(step);
    else cleanup();
  };
  requestAnimationFrame(step);
}

/** Fade back in and glide the last stretch onto the section. */
function arriveAt(el: HTMLElement) {
  revealAfterSectionJump();
  glideToSection(el);
}

/** On the homepage already: fade out, stand just above the section, then glide onto it. */
export function fadeJumpToSection(id: string) {
  const el = visibleSection(id);
  if (!el) return false;
  // Already close: a plain glide reads better than a fade.
  if (Math.abs(sectionScrollTop(el) - window.scrollY) < window.innerHeight) {
    glideToSection(el);
    return true;
  }
  hideForSectionJump();
  window.setTimeout(() => {
    instantScrollTo(Math.max(0, sectionScrollTop(el) - leadIn()));
    requestAnimationFrame(() => arriveAt(el));
  }, FADE_OUT_MS);
  return true;
}

/**
 * Arriving on the homepage for a section: keep the content hidden and stand just above the
 * section each tick until the sections above it stop growing (their chunks and images settle),
 * then fade in and glide onto it - so the visitor never sees the corrections. Arrives anyway
 * after 1.5 s. Returns a cleanup that always reveals the page.
 */
export function settleOnSection(id: string): () => void {
  hideForSectionJump();
  const started = performance.now();
  let lastTop: number | null = null;
  let stillTicks = 0;
  let done = false;

  const finish = (el: HTMLElement | null) => {
    if (done) return;
    done = true;
    window.clearInterval(timer);
    requestAnimationFrame(() => (el ? arriveAt(el) : revealAfterSectionJump()));
  };

  const tick = () => {
    const el = visibleSection(id);
    if (el) {
      const top = sectionScrollTop(el);
      stillTicks = lastTop !== null && Math.abs(top - lastTop) < 2 ? stillTicks + 1 : 0;
      lastTop = top;
      instantScrollTo(Math.max(0, top - leadIn()));
      if (stillTicks >= 2) return finish(el);
    }
    if (performance.now() - started > 1500) finish(el);
  };

  const timer = window.setInterval(tick, 80);
  tick();
  return () => finish(null);
}

/** Navigation state that asks the homepage to jump to a section, without a `#hash` in the URL. */
export type HomepageJumpState = { jumpTo?: string };

export function scrollToSection(id: string) {
  const el = findSectionElement(id);
  if (!el) return false;
  el.scrollIntoView({ behavior: "smooth" });
  return true;
}
