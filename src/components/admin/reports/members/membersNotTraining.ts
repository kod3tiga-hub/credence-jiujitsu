import { addDays, formatYmd, parseYmd } from "@/lib/format";
import { notTrainingLately } from "@/components/admin/reports/members/memberFollowUp";
import { fetchLastCheckIns, type MembersData } from "@/components/admin/reports/members/membersReportData";
import { buildLatestMembershipByUser, buildMemberById } from "@/components/admin/reports/members/membersReportSelectors";

/**
 * Reports → Overview → **Not training lately**: its window, its data and its rule in one place, so
 * the list and Ask's "members not training" Quick answer count the same members. Ask builds the URL with `notTrainingUrl`, the Overview reads it back with
 * `noCheckInDaysFromSearch`, and both count with `membersNotTraining`.
 */
export const NOT_TRAINING_FOLLOW_UP = "not-training";

/** How far back the last check-ins are read: 120 days, or the window when it is longer. */
const CHECK_IN_LOOKBACK_DAYS = 120;

export const lastCheckInsSince = (todayYmd: string, minDays: number) =>
  formatYmd(addDays(parseYmd(todayYmd), -Math.max(CHECK_IN_LOOKBACK_DAYS, minDays)));

/** Each member's latest check-in since `sinceYmd`, as React Query options (the Overview's own query). */
export const lastCheckInsQuery = (sinceYmd: string) => ({
  queryKey: ["admin", "members-engagement", "last-check-in", sinceYmd] as const,
  queryFn: () => fetchLastCheckIns(sinceYmd),
  staleTime: 60_000,
});

/** The follow-up lists' view of the Members report data on `todayYmd` (memberFollowUp.ts). */
export const followUpContext = (data: Omit<MembersData, "lastPaymentByUser" | "paidByMember">, todayYmd: string) => ({
  latest: buildLatestMembershipByUser(data.memberships),
  memberships: data.memberships,
  memberById: buildMemberById(data.members),
  planById: data.planById,
  planTypeById: data.planTypeById,
  today: todayYmd,
});

/** Members with a package running today and no check-in for `minDays` days or more. */
export const membersNotTraining = (
  data: Omit<MembersData, "lastPaymentByUser" | "paidByMember">,
  lastCheckIns: Map<string, string>,
  minDays: number,
  todayYmd: string,
) => notTrainingLately(followUpContext(data, todayYmd), lastCheckIns, minDays);

/** The Overview opened on the Not training lately list, with its window set to `minDays`. */
export const notTrainingUrl = (minDays: number) =>
  `/admin/reports?tab=overview&followUp=${NOT_TRAINING_FOLLOW_UP}&noCheckIn=${minDays}`;

/** `?noCheckIn=` as a number of days (any whole number from 1); null when it is missing or not one. */
export function noCheckInDaysFromSearch(params: URLSearchParams): number | null {
  const raw = params.get("noCheckIn") ?? "";
  if (!/^\d{1,4}$/.test(raw)) return null;
  const days = Number(raw);
  return days >= 1 ? days : null;
}
