/**
 * Browsers only accept an exact `Access-Control-Allow-Origin` match, and the site answers
 * on two hosts (the apex redirects to `www`), plus `localhost` while developing. So the
 * origin is an allowlist, and each response reflects the caller's origin when it is on it:
 *
 *   SITE_URL         the live site, e.g. https://www.credencejiujitsu.com
 *                    - its www/apex twin is allowed automatically
 *   ALLOWED_ORIGINS  optional, comma-separated extras, e.g. http://localhost:8080
 *
 * With SITE_URL unset every origin is allowed ("*"), which is how a fresh project behaves.
 *
 *   supabase secrets set SITE_URL="https://www.credencejiujitsu.com" ALLOWED_ORIGINS="http://localhost:8080"
 *
 * Secrets apply without a redeploy. A function needs `serve(withCors(handler))` to answer
 * the twin and the extras; without it, it answers SITE_URL only.
 */

const DEFAULT_ALLOWED_HEADERS =
  "authorization, x-client-info, apikey, content-type";

const toOrigin = (value: string | undefined | null): string | null => {
  if (!value?.trim()) return null;
  try {
    return new URL(value.trim()).origin;
  } catch {
    return null;
  }
};

/** `www.example.com` ↔ `example.com`. Nothing for localhost or an IP address. */
const twinOf = (origin: string): string | null => {
  const url = new URL(origin);
  if (!url.hostname.includes(".") || /^[\d.]+$/.test(url.hostname)) return null;
  url.hostname = url.hostname.startsWith("www.") ? url.hostname.slice(4) : `www.${url.hostname}`;
  return url.origin;
};

/** Every origin allowed to call the functions from a browser; empty = SITE_URL unset. */
export function getAllowedOrigins(): string[] {
  const site = toOrigin(Deno.env.get("SITE_URL"));
  if (!site) return [];
  const origins = new Set([site]);
  const twin = twinOf(site);
  if (twin) origins.add(twin);
  for (const extra of (Deno.env.get("ALLOWED_ORIGINS") ?? "").split(",")) {
    const origin = toOrigin(extra);
    if (origin) origins.add(origin);
  }
  return [...origins];
}

/** The primary origin - SITE_URL, or "*" when it is unset. */
export function getAllowedOrigin(): string {
  return getAllowedOrigins()[0] ?? "*";
}

/**
 * The `Access-Control-Allow-Origin` value for one request: the caller's origin when it is
 * allowed, otherwise SITE_URL (which the browser then refuses, as it should).
 */
export function resolveAllowedOrigin(requestOrigin: string | null): string {
  const allowed = getAllowedOrigins();
  if (allowed.length === 0) return "*";
  return requestOrigin && allowed.includes(requestOrigin) ? requestOrigin : allowed[0];
}

export function getCorsHeaders(
  methods?: string,
  allowedHeaders: string = DEFAULT_ALLOWED_HEADERS,
): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Origin": getAllowedOrigin(),
    "Access-Control-Allow-Headers": allowedHeaders,
  };
  if (methods) headers["Access-Control-Allow-Methods"] = methods;
  return headers;
}

/**
 * Wraps a `serve()` handler so every response - the preflight included - carries the
 * origin resolved for that request, plus `Vary: Origin` so a cache never hands one site's
 * answer to another. An uncaught error still returns a CORS-readable 500 instead of a bare
 * runtime error the browser reports as a CORS failure.
 */
export function withCors(
  handler: (req: Request) => Response | Promise<Response>,
): (req: Request) => Promise<Response> {
  return async (req: Request) => {
    let response: Response;
    try {
      response = await handler(req);
    } catch (error) {
      console.error("Unhandled edge function error:", error);
      response = new Response(JSON.stringify({ error: "Internal server error" }), {
        status: 500,
        headers: { ...getCorsHeaders(), "Content-Type": "application/json" },
      });
    }

    const headers = new Headers(response.headers);
    headers.set("Access-Control-Allow-Origin", resolveAllowedOrigin(req.headers.get("Origin")));
    if (getAllowedOrigins().length > 0) headers.append("Vary", "Origin");
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  };
}
