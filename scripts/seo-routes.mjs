/**
 * The public route list, shared by the sitemap generator and the prerenderer so the two can never
 * disagree about what a crawler is supposed to see.
 *
 * Only PUBLIC, indexable routes belong here. The member portal, the admin panel, the auth screens
 * and the /*\/success confirmations are all either behind a guard or explicitly disallowed in
 * public/robots.txt - listing one here would advertise a page that answers with a redirect.
 */

/** The one live origin. */
export const SITE_ORIGIN = "https://www.credencejiujitsu.com";

/** Static public routes, in the order they are written to the sitemap. */
export const STATIC_ROUTES = [
  { path: "/", changefreq: "weekly", priority: "1.0" },
  { path: "/about", changefreq: "monthly", priority: "0.8" },
  { path: "/pricing", changefreq: "weekly", priority: "0.9" },
  { path: "/locations", changefreq: "monthly", priority: "0.7" },
  { path: "/schedule", changefreq: "weekly", priority: "0.8" },
  { path: "/coaches", changefreq: "monthly", priority: "0.8" },
  { path: "/gallery", changefreq: "weekly", priority: "0.6" },
  { path: "/testimonials", changefreq: "weekly", priority: "0.6" },
  { path: "/core-values", changefreq: "monthly", priority: "0.6" },
  { path: "/member-policy", changefreq: "monthly", priority: "0.6" },
  { path: "/merch", changefreq: "weekly", priority: "0.5" },
  { path: "/work-with-us", changefreq: "monthly", priority: "0.5" },
  { path: "/news", changefreq: "weekly", priority: "0.7" },
  { path: "/terms", changefreq: "yearly", priority: "0.3" },
  { path: "/privacy", changefreq: "yearly", priority: "0.3" },
  { path: "/refund-policy", changefreq: "yearly", priority: "0.3" },
  { path: "/cookie-policy", changefreq: "yearly", priority: "0.3" },
  { path: "/community-guidelines", changefreq: "yearly", priority: "0.3" },
];

/** Mirror of src/lib/coachPath.ts `toCoachSlug` - kept in plain JS so build scripts need no TS step. */
const toCoachSlug = (value) =>
  (value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");

/** Mirror of src/lib/coachPath.ts `getCoachPathSegment`. */
const coachSegment = (coach) =>
  toCoachSlug(coach.full_name) || toCoachSlug(coach.slug) || toCoachSlug(coach.name) || coach.id || "";

/** Read VITE_* credentials from the environment, falling back to a local .env file. */
export async function readSupabaseEnv(rootDir) {
  let url = process.env.VITE_SUPABASE_URL;
  let key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (url && key) return { url, key };

  const { readFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  try {
    const env = await readFile(join(rootDir, ".env"), "utf8");
    for (const line of env.split(/\r?\n/)) {
      const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (!match) continue;
      const value = match[2].replace(/^["']|["']$/g, "");
      if (match[1] === "VITE_SUPABASE_URL") url ||= value;
      if (match[1] === "VITE_SUPABASE_PUBLISHABLE_KEY") key ||= value;
    }
  } catch {
    /* no .env - fall through to the static-only result below */
  }
  return { url, key };
}

/** How many News & Events items one `get_public_news` call returns at most (its own cap). */
const NEWS_PAGE = 200;

/**
 * Every live Public News & Events item's slug, through the same
 * read the site uses, so a draft, a scheduled item not yet due or a Members-only one never
 * reaches the sitemap. Announcements have no page and are not listed by it.
 */
async function fetchNewsSlugs(url, key) {
  const slugs = [];
  for (let offset = 0; offset < 10_000; offset += NEWS_PAGE) {
    const response = await fetch(`${url.replace(/\/$/, "")}/rest/v1/rpc/get_public_news`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_when: "all", p_limit: NEWS_PAGE, p_offset: offset }),
    });
    if (!response.ok) throw new Error(`get_public_news: ${response.status} ${await response.text()}`);
    const page = await response.json();
    if (!Array.isArray(page)) break;
    slugs.push(...page.map((item) => item?.slug).filter(Boolean));
    if (page.length < NEWS_PAGE) break;
  }
  return slugs;
}

/**
 * Class-, coach- and news-detail routes, read straight from the database.
 *
 * Returns [] (never throws) when the credentials or the network are missing: a sitemap listing the
 * 17 static pages is a correct sitemap, while a failed build over a detail page is not an
 * acceptable trade for one.
 */
export async function fetchDynamicRoutes(rootDir) {
  const { url, key } = await readSupabaseEnv(rootDir);
  if (!url || !key) {
    console.warn("[seo] VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY unset — static routes only.");
    return [];
  }

  const get = async (table, select) => {
    const endpoint = `${url.replace(/\/$/, "")}/rest/v1/${table}?select=${select}&is_active=eq.true`;
    const response = await fetch(endpoint, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
    if (!response.ok) throw new Error(`${table}: ${response.status} ${await response.text()}`);
    return response.json();
  };

  try {
    const [classes, coaches, newsSlugs] = await Promise.all([
      get("classes", "id,slug,name,updated_at"),
      get("coaches", "id,slug,name,full_name,updated_at"),
      // A database without the News & Events functions still builds.
      fetchNewsSlugs(url, key).catch((error) => {
        console.warn(`[seo] could not read news pages (${error.message}) — left out.`);
        return [];
      }),
    ]);

    return [
      ...classes
        .map((row) => row.slug || row.id)
        .filter(Boolean)
        .map((segment) => ({
          path: `/classes/${encodeURIComponent(segment)}`,
          changefreq: "monthly",
          priority: "0.7",
        })),
      ...coaches
        .map(coachSegment)
        .filter(Boolean)
        .map((segment) => ({
          path: `/coaches/${encodeURIComponent(segment)}`,
          changefreq: "monthly",
          priority: "0.6",
        })),
      ...newsSlugs.map((slug) => ({
        path: `/news/${encodeURIComponent(slug)}`,
        changefreq: "monthly",
        priority: "0.6",
      })),
    ];
  } catch (error) {
    console.warn(`[seo] could not read detail pages (${error.message}) — static routes only.`);
    return [];
  }
}

/** Every public route: the static pages first, then the detail pages. */
export async function allRoutes(rootDir) {
  return [...STATIC_ROUTES, ...(await fetchDynamicRoutes(rootDir))];
}
