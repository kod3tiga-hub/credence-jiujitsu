import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

// https://vitejs.dev/config/
// Strip <link rel="modulepreload"> for chunks that aren't needed for the public homepage's
// first paint. Vite speculatively preloads async chunks - admin pages, the whole user portal,
// and vendor libs that only lazy routes use (dnd-kit for the admin schedule, date-fns/forms for
// booking & auth, framer-motion for below-the-fold sections)
// - into index.html. Non-admin visitors (the vast majority) never need them eagerly, so we drop
// those high-priority hints. Each chunk still loads on demand via its own dynamic import when an
// admin/user navigates or the user scrolls a section into view.
// NOTE: keep vendor-react/auth/query/ui/misc-ui preloaded - those ARE used on first paint.
const STRIP_PRELOAD_PREFIXES = [
  "admin-",
  "user-pages",
  "vendor-dnd",
  "vendor-dates",
  "vendor-forms",
  "vendor-motion",
  "vendor-command",
];
const stripNonHomepagePreloads = () => ({
  name: "strip-non-homepage-preloads",
  enforce: "post" as const,
  transformIndexHtml(html: string) {
    const pattern = STRIP_PRELOAD_PREFIXES.join("|");
    const re = new RegExp(
      `<link rel="modulepreload"[^>]*\\/assets\\/(?:${pattern})[^"'>]*\\.[^>]*>\\n?`,
      "g",
    );
    return html.replace(re, "");
  },
});

export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [react(), stripNonHomepagePreloads()],
  // The production build ships no console output: the app's error logs print Supabase error
  // objects (table, column and constraint names) that a visitor has no use for. Dev keeps them.
  esbuild: {
    drop: mode === "production" ? ["console", "debugger"] : [],
  },
  build: {
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules")) {
            if (
              id.includes("/node_modules/react/") ||
              id.includes("/node_modules/react-dom/") ||
              id.includes("/node_modules/react-router/") ||
              id.includes("/node_modules/react-router-dom/") ||
              id.includes("/node_modules/scheduler/")
            ) {
              return "vendor-react";
            }
            if (id.includes("@tanstack/react-query")) {
              return "vendor-query";
            }
            if (id.includes("@supabase/supabase-js")) {
              return "vendor-auth";
            }
            if (id.includes("framer-motion")) {
              return "vendor-motion";
            }
            if (
              id.includes("@radix-ui") ||
              id.includes("lucide-react")
            ) {
              return "vendor-ui";
            }
            if (
              id.includes("react-hook-form") ||
              id.includes("@hookform/resolvers") ||
              id.includes("zod")
            ) {
              return "vendor-forms";
            }
            if (id.includes("date-fns") || id.includes("react-day-picker")) {
              return "vendor-dates";
            }
            if (id.includes("@dnd-kit/")) {
              return "vendor-dnd";
            }
            // cmdk (command palette) is only used by the admin content editor - split it out so it
            // can be stripped from the public homepage preload (see STRIP_PRELOAD_PREFIXES).
            if (id.includes("cmdk")) {
              return "vendor-command";
            }

            return undefined;
          }

          // Our own source is never grouped by hand: a manual chunk swallows the shared src/lib files it
          // imports and can make chunks import each other in a loop (a white screen). Rollup's split follows the lazy routes.
          return undefined;
        },
      },
    },
  },
  optimizeDeps: {
    // Pre-bundle up front. Everything here is reachable only through a lazy import
    // (homepage sections, admin chunks), so Vite would otherwise discover it mid-session,
    // re-optimize, and 504 every module URL it had already served with the old hash
    // ("Outdated Optimize Dep" + white screen).
    include: [
      "cmdk",
      "react-day-picker",
      "@dnd-kit/core",
      "framer-motion",
      "dompurify",
      "lucide-react",
    ],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
