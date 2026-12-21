import { HELP_PARAM, HELP_PART_KEY, HELP_REQUEST_KEY } from "@/components/admin/help/adminHelpTypes";

/**
 * The address that opens `path` and starts the walkthrough of `topicId` there (the help panel
 * reads `?help=`). The same request is left in sessionStorage, because some pages rewrite their
 * own query string on load (Schedule, Reports, Payments) and would drop `?help=`.
 * Used by the User Manual's **Try it on the page** and Ask's **Show me how**.
 */
export function helpWalkthroughUrl(path: string, topicId: string): string {
  try {
    sessionStorage.setItem(HELP_REQUEST_KEY, JSON.stringify({ path, topic: topicId, at: Date.now() }));
  } catch {
    // storage unavailable: the URL parameter alone still works
  }
  return `${path}?${HELP_PARAM}=${encodeURIComponent(topicId)}`;
}

/**
 * Returns `url` unchanged, after asking the page it opens to scroll to `[data-help="<target>"]`
 * and flash the red box once (`HelpPartFlash`) - the walkthrough does not start. `url` may
 * carry its own query (a filter); only its path has to match the page that opens.
 * Used when Ask opens a Guide.
 */
export function helpPartUrl(url: string, target: string): string {
  try {
    sessionStorage.setItem(HELP_PART_KEY, JSON.stringify({ path: url.split(/[?#]/)[0], target, at: Date.now() }));
  } catch {
    // storage unavailable: the page still opens, without the flash
  }
  return url;
}
