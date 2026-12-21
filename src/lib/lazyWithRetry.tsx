import {
  Component,
  createElement,
  lazy,
  useState,
  type ComponentProps,
  type ComponentType,
  type ErrorInfo,
  type ReactNode,
} from "react";

/**
 * A code-split section that survives its own chunk failing to load.
 *
 * A chunk can fail to load once: a crawler's renderer skipping a resource, a flaky connection, or a
 * deploy swapping the file between the HTML and the chunk request. Unguarded, one missing chunk
 * takes down the whole page - and Google grades the URL a Soft 404.
 *
 * Two guards, because they fail differently:
 *   - `lazyWithRetry` retries the import before giving up, which covers a dropped request.
 *   - `SectionBoundary` contains a chunk that is genuinely gone, so the rest of the page renders.
 */

/** Wait a little longer on each attempt; a redeploy or a blip is usually over within a second. */
const RETRY_DELAYS_MS = [350, 1200];

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function importWithRetry<T>(factory: () => Promise<T>): Promise<T> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      return await factory();
    } catch (error) {
      lastError = error;
      const delay = RETRY_DELAYS_MS[attempt];
      if (delay === undefined) break;
      await sleep(delay);
    }
  }

  throw lastError;
}

/**
 * Every piece made here, by id, so a prerendered page can load its pieces before the first render
 * (src/lib/prerenderBoot.ts). The id is the factory's source text, e.g.
 * `=>x(=>import("./Footer-B-vAWlLP.js"),…)`: it names the chunk and is identical in the build the
 * prerender captured and the copy a visitor runs. Two factories with the same text load the same
 * chunk, so they share an id.
 */
const registry = new Map<string, { load: () => Promise<unknown>; isLoaded: () => boolean }[]>();

/**
 * `React.lazy` that retries a failed import a couple of times instead of throwing on the first miss.
 *
 * A piece that has already loaded renders straight away instead of through `React.lazy`, which
 * suspends on its first render even when the module is in memory: that one render showed the
 * opening loader over a prerendered page. Each mount keeps the path it started on, so a piece that
 * finishes loading while mounted is never swapped (which would remount it).
 */
export function lazyWithRetry<T extends ComponentType<any>>(factory: () => Promise<{ default: T }>) {
  let loaded: T | null = null;
  let pending: Promise<{ default: T }> | null = null;
  const load = () => {
    pending ??= importWithRetry(factory).then(
      (module) => {
        loaded = module.default;
        return module;
      },
      (error) => {
        pending = null;
        throw error;
      },
    );
    return pending;
  };
  const Lazy = lazy(load);

  const id = String(factory);
  registry.set(id, [...(registry.get(id) ?? []), { load, isLoaded: () => loaded !== null }]);

  function LazyWithRetry(props: ComponentProps<T>) {
    const [ready] = useState(() => loaded);
    return ready ? createElement(ready, props) : createElement(Lazy, props);
  }
  return LazyWithRetry;
}

/** The pieces that have loaded on this page (read by the prerender capture). */
export function loadedLazyIds(): string[] {
  return [...registry].filter(([, entries]) => entries.some((entry) => entry.isLoaded())).map(([id]) => id);
}

/**
 * Load these pieces, as far as they are known. A piece that lives inside another piece's chunk is
 * known only once that chunk has run, so this repeats until nothing new turns up. Never rejects: a
 * piece that fails here gets its usual retries and `SectionBoundary` when it renders.
 */
export async function preloadLazies(ids: readonly string[]): Promise<void> {
  const started = new Set<string>();
  for (;;) {
    const next = ids.filter((id) => !started.has(id) && registry.has(id));
    if (next.length === 0) return;
    next.forEach((id) => started.add(id));
    await Promise.all(next.flatMap((id) => registry.get(id)!.map((entry) => entry.load().catch(() => {}))));
  }
}

type SectionBoundaryProps = { children: ReactNode; fallback?: ReactNode };

/**
 * Keeps one failed section from blanking the page.
 *
 * It renders nothing by default: a homepage section that cannot load is better absent than
 * replaced by an error panel, and the sections around it still carry the page's content - which is
 * also what stops a single chunk from turning the homepage into a Soft 404.
 */
export class SectionBoundary extends Component<SectionBoundaryProps, { failed: boolean }> {
  constructor(props: SectionBoundaryProps) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Section failed to render:", error, info);
  }

  render() {
    if (this.state.failed) return this.props.fallback ?? null;
    return this.props.children;
  }
}
