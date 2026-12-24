// Must stay the first import: it drops an unticked "Keep me signed in" session after the
// browser was closed, before the Supabase client module reads the saved tokens.
import "@/lib/keepSignedInBoot";
import * as Sentry from "@sentry/react";
import { createRoot } from "react-dom/client";
import { startTransition } from "react";
import { HelmetProvider } from "react-helmet-async";
import App from "./App.tsx";
import { AuthProvider } from "@/contexts/AuthContext";
import "./index.css";
import { reloadForChunkError } from "@/lib/appError";
import { idFreePath } from "@/lib/failureLog";
import { captureInstallPrompt } from "@/lib/installApp";
import { preloadLazies } from "@/lib/lazyWithRetry";
import { beginStaticHandover, readPrerenderBoot } from "@/lib/prerenderBoot";

// Error reporting. Only starts when VITE_SENTRY_DSN is set, so local builds stay silent.
// Sentry 11 collects cookies, headers, query strings and user info by default, so every
// category is switched off (dataCollection), and performance tracing and Session Replay stay
// off: the admin pages show medical notes and children's data. The app catches almost every
// error itself, so the catching places send them on (`src/lib/errorTracking.ts`).
const sentryDsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
if (sentryDsn) {
	Sentry.init({
		dsn: sentryDsn,
		environment: import.meta.env.MODE,
		tracesSampleRate: 0,
		dataCollection: {
			userInfo: false,
			cookies: false,
			httpHeaders: false,
			httpBodies: [],
			urlQueryParams: false,
			databaseQueryData: false,
			stackFrameVariables: false,
		},
		// Page addresses keep only their route pattern (`/admin/members/:id`), like the failure log:
		// no member id, query or hash leaves the browser.
		beforeSend(event) {
			if (event.request?.url) event.request.url = window.location.origin + idFreePath(event.request.url);
			return event;
		},
		beforeBreadcrumb(crumb) {
			if (crumb.category === "navigation" && crumb.data) {
				if (typeof crumb.data.from === "string") crumb.data.from = idFreePath(crumb.data.from);
				if (typeof crumb.data.to === "string") crumb.data.to = idFreePath(crumb.data.to);
			}
			return crumb;
		},
	});
}

// A tab opened before a deploy still asks for the previous build's chunk names. Vite fires this
// event when one of them (JS or CSS) cannot be loaded; reload once to pick up the new build
// instead of letting the error reach the screen (src/lib/appError.ts guards against a loop).
window.addEventListener("vite:preloadError", (event) => {
	if (reloadForChunkError()) event.preventDefault();
});

// Android shows its install prompt once, early; keep it for the "Install app" How button.
captureInstallPrompt();

// Deliberately createRoot, not hydrateRoot, even though scripts/prerender.mjs ships real markup in
// dist/*/index.html. That markup is a snapshot of a client render, not React's server output: it
// lacks the boundary markers hydration needs (every <Suspense> would fail to hydrate) and carries
// the client's useId values. React swaps the container's children in a single commit, so the
// prerendered paint is replaced without a blank frame in between.
//
// On a prerendered page the first render waits until it can draw the same page: the content
// comes with the page (seeded in App.tsx) and its code-split pieces load first, so no loading
// block replaces the finished HTML. Until then the HTML stays on screen; its links are real
// links. The wait is capped, so a slow chunk costs only its own loading block.
const BOOT_WAIT_MS = 5000;

// Over a prerendered page the first render is a transition: React draws it in small slices, giving
// the browser back the main thread between them, instead of one task the length of the whole page
// (the homepage's was the bulk of PageSpeed's Total Blocking Time). The HTML is on screen meanwhile,
// so there is nothing to hurry for; the swap itself is still one commit.
const container = document.getElementById("root")!;
const prerendered = container.dataset.prerendered === "1";
const mount = () => {
	const root = createRoot(container);
	const render = () =>
		root.render(
			<HelmetProvider>
				<AuthProvider>
					<App />
				</AuthProvider>
			</HelmetProvider>
		);
	if (prerendered) startTransition(render);
	else render();
};

if (prerendered) beginStaticHandover();
const lazies = prerendered ? readPrerenderBoot()?.lazies : undefined;
if (lazies?.length) {
	Promise.race([preloadLazies(lazies), new Promise((resolve) => setTimeout(resolve, BOOT_WAIT_MS))]).then(mount);
} else {
	mount();
}
