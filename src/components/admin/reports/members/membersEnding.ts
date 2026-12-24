import { addDays, formatYmd, parseYmd } from "@/lib/format";
import {
  buildEndingRows,
  buildLatestMembershipByUser,
  buildMemberById,
  type MemberRow,
  type MembershipRow,
} from "@/components/admin/reports/members/membersReportSelectors";

/**
 * The **Expiring Soon** page's period and rule, in one place so the page and Ask's "packages ending"
 * Quick answer count the same members: Ask builds the URL with
 * `expiringSoonUrl`, the page reads it back with `endingRangeFromSearch`, and both count with
 * `membersEndingRows`.
 */
export const EXPIRING_SOON_PATH = "/admin/reports/members/expiring-soon";

/** The page's quick windows: today through 7 / 14 / 30 days ahead. */
export const ENDING_WINDOWS = [7, 14, 30] as const;

export interface EndingRange {
  from: string;
  to: string;
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;

export const endingWindowRange = (todayYmd: string, days: number): EndingRange => ({
  from: todayYmd,
  to: formatYmd(addDays(parseYmd(todayYmd), days)),
});

/**
 * The period in the page's URL: `?from=…&to=…` (any range, from Ask), else `?window=14` (from the
 * Members tab), else the next 7 days. `windowDays` names the quick window the range equals, if any.
 */
export function endingRangeFromSearch(params: URLSearchParams, todayYmd: string): { range: EndingRange; windowDays: number | null } {
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const asWindow = (range: EndingRange) => ({
    range,
    windowDays: ENDING_WINDOWS.find((d) => {
      const w = endingWindowRange(todayYmd, d);
      return w.from === range.from && w.to === range.to;
    }) ?? null,
  });
  if (YMD.test(from) && YMD.test(to) && from <= to && formatYmd(parseYmd(from)) === from && formatYmd(parseYmd(to)) === to) {
    return asWindow({ from, to });
  }
  const w = Number(params.get("window"));
  const days = (ENDING_WINDOWS as readonly number[]).includes(w) ? w : 7;
  return { range: endingWindowRange(todayYmd, days), windowDays: days };
}

/** The page opened on one period. */
export const expiringSoonUrl = (range: EndingRange) => `${EXPIRING_SOON_PATH}?from=${range.from}&to=${range.to}`;

/** The members the page lists for a period, from the Members report data (staff already left out). */
export function membersEndingRows(
  data: { members: MemberRow[]; memberships: MembershipRow[] },
  range: EndingRange,
  todayYmd: string,
) {
  return buildEndingRows(
    buildLatestMembershipByUser(data.memberships),
    new Set(data.members.map((m) => m.id)),
    buildMemberById(data.members),
    todayYmd,
    range,
  );
}
