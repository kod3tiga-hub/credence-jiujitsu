/**
 * Prerenders every public route into static HTML inside dist/.
 *
 * WHY: the app is a client-rendered Vite SPA, so the HTML the server sends is head-only - a crawler
 * that does not execute JavaScript sees a title and nothing else. The homepage also hangs its
 * below-the-fold sections on an IntersectionObserver (Index.tsx `DeferredSection`), so even a
 * crawler that DOES render JS never mounts them unless something scrolls the page.
 *
 * HOW: serve the real build, drive it with headless Chrome, scroll each page to the bottom so every
 * deferred section mounts, then write the resulting DOM to dist/<route>/index.html. Nothing is
 * hand-authored, so the static copy cannot drift from what a visitor sees.
 *
 * SPA FALLBACK: the untouched shell is kept as dist/app.html and vercel.json rewrites unmatched
 * paths there. Vercel checks the filesystem before rewrites, so a prerendered route wins and
 * everything else (guarded portal routes, 404s) still gets the neutral empty shell.
 *
 * CONTENT FRESHNESS: the CMS content is captured at build time. The app refetches it on load, but
 * a homepage edit does not reach the static copy until the next deploy.
 *
 * The script never fails the build: if Chrome cannot launch, it warns and leaves dist/ as the plain
 * SPA output.
 */
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFile, writeFile, mkdir, copyFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { allRoutes } from "./seo-routes.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
const SHELL_NAME = "app.html";

/** How many pages headless Chrome renders at once. Kept modest so a small build machine does not
 *  starve a page mid-render - a starved page is how a section silently fails to mount. */
const CONCURRENCY = 3;
/** Give lazy chunks, Supabase and the reveal animations time to settle after the scroll pass. */
const SETTLE_MS = 1200;
/** One step of the scroll pass. Long enough for a lazy chunk to arrive and render. */
const SCROLL_TICK_MS = 260;
/** Breather at the end of each sweep, so React has committed before the height is measured. */
const PASS_SETTLE_MS = 700;
/** Never conclude a page is finished in fewer sweeps than this. */
const MIN_PASSES = 3;
/** Below this, a page almost certainly failed to finish rendering rather than being genuinely short. */
const THIN_PAGE_WORDS = 120;

/**
 * Replaces the app's <script type="module"> and its modulepreload links in a prerendered page: the
 * app starts once the page has loaded and painted, or earlier at the visitor's first tap, key or
 * scroll. `__ENTRY__` / `__PRELOADS__` are filled in per page.
 *
 * WHY: the page is already finished HTML, so the app's JavaScript only has to arrive before someone
 * uses a button. Requested in the <head>, it would share the phone's bandwidth with the stylesheet,
 * the fonts and the hero photo and hold the first paint. Links work as plain links meanwhile; a
 * button tapped before the app runs starts it, and the next tap works.
 *
 * Chrome fires `beforeinstallprompt` once and early, possibly before the app is there to keep it;
 * it is held on `window` for src/lib/installApp.ts.
 */
const APP_START_SCRIPT = `(function () {
  var started = false;
  function start() {
    if (started) return;
    started = true;
    __PRELOADS__.forEach(function (href) {
      var link = document.createElement("link");
      link.rel = "modulepreload";
      link.crossOrigin = "";
      link.href = href;
      document.head.appendChild(link);
    });
    var app = document.createElement("script");
    app.type = "module";
    app.crossOrigin = "";
    app.src = __ENTRY__;
    document.head.appendChild(app);
  }
  addEventListener("beforeinstallprompt", function (event) {
    event.preventDefault();
    window.__credenceInstallPrompt = event;
  }, { once: true });
  ["pointerdown", "keydown", "touchstart", "scroll"].forEach(function (name) {
    addEventListener(name, start, { once: true, passive: true });
  });
  // Two frames after load: a quick page can fire load before its first paint. A tab opened in the
  // background draws no frames, so the timer starts it anyway.
  function afterPaint() {
    setTimeout(start, 3000);
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        setTimeout(start, 0);
      });
    });
  }
  if (document.readyState === "complete") afterPaint();
  else addEventListener("load", afterPaint, { once: true });
})();`;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

/** Static file server over dist/, falling back to the SPA shell the way Vercel does. */
function serveDist(shellHtml) {
  const server = createServer(async (req, res) => {
    const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
    // Files only, never a route's index.html: a page this run (or an earlier one) already saved
    // would be captured again over itself, its start script and boot data doubled.
    const candidates = [path.join(DIST, urlPath)];

    for (const candidate of candidates) {
      // Never serve outside dist/ - a crafted path must not escape the build directory.
      if (!candidate.startsWith(DIST)) break;
      try {
        const info = await stat(candidate);
        if (!info.isFile()) continue;
        const type = MIME[path.extname(candidate).toLowerCase()] || "application/octet-stream";
        res.writeHead(200, { "Content-Type": type });
        res.end(await readFile(candidate));
        return;
      } catch {
        /* try the next candidate */
      }
    }

    res.writeHead(200, { "Content-Type": MIME[".html"] });
    res.end(shellHtml);
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Count in-flight requests so a pass can wait for the lazy chunks it just triggered. */
function trackNetwork(page) {
  const state = { inFlight: 0, lastChange: Date.now() };
  const settle = () => {
    state.inFlight = Math.max(0, state.inFlight - 1);
    state.lastChange = Date.now();
  };
  page.on("request", () => {
    state.inFlight += 1;
    state.lastChange = Date.now();
  });
  page.on("requestfinished", settle);
  page.on("requestfailed", settle);
  return state;
}

/** Resolve once nothing has been requested for `quietMs`, or give up after `timeoutMs`. */
async function waitForQuietNetwork(state, quietMs = 600, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (state.inFlight === 0 && Date.now() - state.lastChange >= quietMs) return;
    await sleep(100);
  }
}

/** One top-to-bottom sweep, re-checking the height as the page grows underneath. */
async function scrollToBottom(page) {
  await page.evaluate(async (tick) => {
    const step = Math.max(320, Math.floor(window.innerHeight * 0.8));
    for (let guard = 0; guard < 200; guard += 1) {
      const height = document.body.scrollHeight;
      if (window.scrollY + window.innerHeight >= height - 4) break;
      window.scrollBy(0, step);
      await new Promise((resolve) => setTimeout(resolve, tick));
    }
  }, SCROLL_TICK_MS);
}

/**
 * Mount every deferred section, then return to the top.
 *
 * Two separate things hold homepage content back, and both have to clear:
 *
 * 1. `Index.tsx` renders only ["hero", "community"] while the homepage CMS row is still loading, so
 *    a page captured too early has two sections no matter how far it is scrolled.
 * 2. The rest sit behind a DeferredSection IntersectionObserver AND React.lazy, so mounting one
 *    downloads a chunk, which grows the page and brings the next observer into range.
 *
 * That makes "scroll until the height stops changing" unreliable. So: sweep to the bottom, wait for
 * the network that sweep triggered to go quiet, settle, and only then compare heights - and require
 * the height to repeat TWICE after a minimum number of passes, because one stable reading is exactly
 * what a slow CMS response looks like.
 */
async function revealDeferredSections(page, network) {
  let lastHeight = -1;
  let repeats = 0;

  for (let pass = 0; pass < 10; pass += 1) {
    await scrollToBottom(page);
    await waitForQuietNetwork(network);
    await sleep(PASS_SETTLE_MS);

    const height = await page.evaluate(() => document.body.scrollHeight);
    repeats = height === lastHeight ? repeats + 1 : 0;
    lastHeight = height;

    if (pass >= MIN_PASSES - 1 && repeats >= 2) break;
  }

  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(SCROLL_TICK_MS);
}

/** Where a route's HTML file lives: "/" -> dist/index.html, "/about" -> dist/about/index.html. */
function outputPathFor(route) {
  if (route === "/") return path.join(DIST, "index.html");
  return path.join(DIST, ...route.replace(/^\/+|\/+$/g, "").split("/"), "index.html");
}

/** Rough count of the words a crawler would actually read, used only for the build log. */
function visibleWordCount(html) {
  const text = html
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<style[\s\S]*?<\/style>/g, " ")
    .replace(/<[^>]+>/g, " ");
  return text.split(/\s+/).filter(Boolean).length;
}

async function prerenderRoute(browser, port, route) {
  const page = await browser.newPage();
  try {
    const network = trackNetwork(page);
    await page.setViewport({ width: 1440, height: 1200 });
    // The "#prerender" fragment is load-bearing: Index.tsx's `isEagerSection` treats ANY hash as
    // "the visitor is heading somewhere down the page" and mounts every section up front, which
    // takes the IntersectionObserver race out of the homepage capture entirely. A fragment is never
    // sent to a server and never reaches the saved file, so the output is still the plain route.
    // If that behaviour is ever removed from Index.tsx, the scroll sweeps below still do the job -
    // more slowly, and the "thin" marker in the build log is what would flag a regression.
    const url = `http://127.0.0.1:${port}${route}#prerender`;
    await page.goto(url, { waitUntil: "networkidle2", timeout: 45000 });
    // The shell is served for every path, so "rendered" means React actually mounted something.
    await page.waitForFunction(() => document.getElementById("root")?.childElementCount > 0, {
      timeout: 20000,
    });

    await revealDeferredSections(page, network);
    await sleep(SETTLE_MS);

    // The header is captured at 1440px, so the static copy is the desktop bar. The mark lets index.css
    // lay the static copy out like the mobile bar below `lg` until the bundle swaps in the real one
    // (otherwise the logo jumps); React's own header never carries it.
    //
    // The map iframe is dropped from the saved copy: the file is served to phones and desktops alike,
    // and the frame of the other layout would sit in a display:none wrapper, which Chrome loads at once
    // despite loading="lazy" (~460 KiB of Maps). React mounts the right one on start.
    //
    // What the page used goes in with it (src/lib/prerenderBoot.ts): its public content and its
    // code-split pieces, so the app's first render can draw this page instead of loading blocks.
    // `<` is escaped so no text can close the tag.
    //
    // The modulepreload links Vite added while the capture ran (`as="script"`; the build's own entry
    // preloads carry no `as`) are dropped: they would request every chunk the page had loaded at high
    // priority before the first paint. main.tsx loads exactly those chunks itself.
    //
    // The app itself starts once the page has loaded (APP_START_SCRIPT). Off the homepage, the image
    // preloads are dropped: they are for the homepage hero, and the page's own images are in its HTML.
    const html = await page.evaluate((isHome, startScript) => {
      document.querySelector("header[data-shape]")?.setAttribute("data-static-header", "");
      document.querySelectorAll("iframe[data-map-embed]").forEach((frame) => frame.remove());
      document.querySelectorAll('link[rel="modulepreload"][as="script"]').forEach((link) => link.remove());
      if (!isHome) document.querySelectorAll('link[rel="preload"][as="image"]').forEach((link) => link.remove());
      const entry = document.querySelector('script[type="module"][src]');
      if (entry) {
        const preloads = [...document.querySelectorAll('link[rel="modulepreload"]')].map((link) => {
          link.remove();
          return link.getAttribute("href");
        });
        // Inert while the capture page is open (an inserted script runs at once); the saved file
        // gets a plain <script> below.
        const start = document.createElement("script");
        start.type = "x-app-start";
        start.textContent = startScript
          .replace("__ENTRY__", JSON.stringify(entry.getAttribute("src")))
          .replace("__PRELOADS__", JSON.stringify(preloads));
        entry.replaceWith(start);
      }
      const boot = window.__credencePrerenderBoot?.();
      if (boot) {
        const data = document.createElement("script");
        data.type = "application/json";
        data.id = "prerender-boot";
        data.textContent = JSON.stringify(boot).replace(/</g, "\\u003c");
        document.body.appendChild(data);
      }
      return "<!doctype html>\n" + document.documentElement.outerHTML;
    }, route === "/", APP_START_SCRIPT);

    // Mark the page as prerendered: Index.tsx then mounts every section up front, and main.tsx reads
    // the boot data above before its first render.
    const marked = html
      .replace(/<div id="root"/, '<div id="root" data-prerendered="1"')
      .replace('<script type="x-app-start">', "<script>");
    if (!marked.includes('<div id="root" data-prerendered="1"')) throw new Error("could not mark #root as prerendered");

    const out = outputPathFor(route);
    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, marked, "utf8");

    return { route, bytes: Buffer.byteLength(marked), words: visibleWordCount(marked) };
  } finally {
    await page.close();
  }
}

/**
 * The empty SPA shell that unmatched paths fall back to.
 *
 * dist/index.html is the shell on a fresh build, but this script overwrites it with the rendered
 * homepage - so running the script twice without rebuilding would otherwise copy an already
 * prerendered homepage into app.html and serve it for every guarded route and every 404.
 * When that has happened, fall back to the app.html a previous run saved, and refuse outright
 * rather than publish a poisoned fallback.
 */
async function resolveShell() {
  const indexPath = path.join(DIST, "index.html");
  const shellPath = path.join(DIST, SHELL_NAME);

  let indexHtml;
  try {
    indexHtml = await readFile(indexPath, "utf8");
  } catch {
    console.warn("[prerender] dist/index.html is missing — run `vite build` first. Skipping.");
    return null;
  }

  if (!indexHtml.includes("data-prerendered")) {
    await copyFile(indexPath, shellPath);
    return indexHtml;
  }

  try {
    const saved = await readFile(shellPath, "utf8");
    if (!saved.includes("data-prerendered")) {
      console.log("[prerender] dist/index.html is already rendered — reusing the saved dist/app.html shell.");
      return saved;
    }
  } catch {
    /* fall through to the refusal below */
  }

  console.warn("[prerender] dist/ holds no clean SPA shell — re-run `vite build` before prerendering.");
  return null;
}

/** Download the Chrome build puppeteer expects. Returns false if the download itself fails. */
function installChrome() {
  return new Promise((resolve) => {
    console.log("[prerender] no Chrome found — downloading it (npx puppeteer browsers install chrome)…");
    const child = spawn("npx", ["--yes", "puppeteer", "browsers", "install", "chrome"], {
      cwd: ROOT,
      stdio: "inherit",
      shell: process.platform === "win32",
    });
    child.on("error", (error) => {
      console.warn(`[prerender] could not run the installer: ${error.message}`);
      resolve(false);
    });
    child.on("close", (code) => resolve(code === 0));
  });
}

/**
 * Chromium packaged for Amazon Linux, which is what Vercel builds on.
 *
 * Vercel's build image has no `libnspr4` / `libnss3`, so puppeteer's own Chrome download starts and
 * dies with `code 127: error while loading shared libraries: libnspr4.so`. @sparticuz/chromium
 * carries its own copy of those libraries, so it starts where the stock build cannot. Linux only -
 * on a developer's machine the stock Chrome above has already worked and this is never reached.
 */
async function launchPackagedChromium(puppeteer) {
  if (process.platform !== "linux") return null;

  const chromium = (await import("@sparticuz/chromium")).default;
  const executablePath = await chromium.executablePath();
  if (!executablePath) return null;

  return puppeteer.launch({
    executablePath,
    headless: true,
    args: [...chromium.args, "--no-sandbox", "--disable-dev-shm-usage"],
  });
}

/**
 * Launch headless Chrome, trying three sources in order of how ordinary they are:
 *   1. puppeteer's bundled Chrome - what a developer machine uses.
 *   2. download it - a build image may not have fetched it (`Could not find Chrome`).
 *   3. @sparticuz/chromium - for a build image without the system libraries Chrome needs.
 *
 * Still returns null rather than throwing at every step: a browser that will not run must never
 * fail a deploy, it may only cost the static HTML.
 */
async function launchBrowser() {
  const puppeteer = (await import("puppeteer")).default;
  const options = { headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] };

  const standDown = (reason) => {
    console.warn(`[prerender] ${reason}`);
    console.warn("[prerender] dist/ is left as the plain SPA build — the site works, without static HTML.");
    return null;
  };

  try {
    return await puppeteer.launch(options);
  } catch (first) {
    console.warn(`[prerender] Chrome did not launch: ${first.message.split("\n")[0]}`);
  }

  if (await installChrome()) {
    try {
      const browser = await puppeteer.launch(options);
      console.log("[prerender] Chrome installed — continuing.");
      return browser;
    } catch (second) {
      // Printed in full on purpose: when Chrome is present but dies on start, only the real
      // message names the missing library.
      console.warn(`[prerender] Chrome still will not start:\n${second.message}`);
    }
  }

  try {
    const browser = await launchPackagedChromium(puppeteer);
    if (browser) {
      console.log("[prerender] using @sparticuz/chromium — continuing.");
      return browser;
    }
  } catch (third) {
    console.warn(`[prerender] @sparticuz/chromium would not start either:\n${third.message}`);
  }

  return standDown("no usable browser.");
}

async function main() {
  const shellHtml = await resolveShell();
  if (!shellHtml) return;

  const browser = await launchBrowser();
  if (!browser) return;

  const { server, port } = await serveDist(shellHtml);
  const routes = (await allRoutes(ROOT)).map((entry) => entry.path);
  const results = [];
  const failures = [];

  try {
    const queue = [...routes];
    const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
      while (queue.length) {
        const route = queue.shift();
        try {
          results.push(await prerenderRoute(browser, port, route));
        } catch (error) {
          failures.push({ route, message: error.message.split("\n")[0] });
        }
      }
    });
    await Promise.all(workers);
  } finally {
    await browser.close();
    server.close();
  }

  results.sort((a, b) => a.route.localeCompare(b.route));
  for (const { route, words, bytes } of results) {
    const size = (bytes / 1024).toFixed(0);
    const thin = words < THIN_PAGE_WORDS ? "  <-- thin, check this page rendered" : "";
    console.log(`[prerender] ${route.padEnd(32)} ${String(words).padStart(5)} words  ${size} KB${thin}`);
  }
  for (const { route, message } of failures) {
    console.warn(`[prerender] FAILED ${route}: ${message} (falls back to the SPA shell)`);
  }
  console.log(`[prerender] ${results.length}/${routes.length} routes written to dist/.`);
}

await main();
