import { parseReferral, referralChannelOption } from "@/lib/memberProfileFields";
import type { StatusTone } from "@/lib/statusTone";
import type { ReportRangePreset } from "@/types/report";
import { addDays, formatYmd, parseYmd } from "@/lib/format";
import { normalizeBelt, beltCompactLabel, beltName, beltSortKey, BELT_HEX, isBeltColor, type BeltColor } from "@/lib/beltUtils";
import { ADULT_MIN_AGE, getAgeFromDob } from "@/lib/agePolicy";
import {
  isDateInRange,
  toDateOnly,
  formatStatusLabel,
  memberStatusTone,
  daysDiff,
} from "@/components/admin/reports/members/membersReportAnalytics";

export type MemberRow = {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  created_at: string | null;
  /** Real join date (member-since); falls back to created_at when unset. */
  joined_at: string | null;
  belt_rank: string | null;
  belt_stripes?: number | null;
  profile_photo_url?: string | null;
  date_of_birth?: string | null;
  /** "adult" (account holder) | "child" (member-only). */
  member_type?: string | null;
  /** A child's verified guardian - who staff actually contact. */
  guardian_name?: string | null;
  guardian_phone?: string | null;
  /** "How did you hear about us?" - `channel` or `channel: detail` (memberProfileFields.ts). */
  referral_source?: string | null;
  /** "Which class are you registering for?" - a class id, `drop_in` or `private`. */
  program_interest?: string | null;
  /** A listed area or the answer as typed (memberProfileFields.ts). */
  residence_area?: string | null;
  height_cm?: number | null;
  weight_kg?: number | null;
};

export type MembershipRow = {
  user_id: string;
  status: string | null;
  start_date: string | null;
  end_date: string | null;
  created_at: string | null;
  plan_id?: string | null;
  /** Sessions left on a daily pass / free trial (null for time-based plans). */
  bookings_remaining?: number | null;
};

export type Kpis = {
  allTimeMembers: number;
  newMembersFiltered: number;
  activeMembersNow: number;
  inactiveExpiredMembers: number;
};

export type NewMembersMode = "count" | "cumulative";

export type Bucket = {
  key: string;
  label: string;
  start: string;
  end: string;
};

/** Real join date (member-since), falling back to the record creation date. */
export const memberJoinDate = (member: MemberRow): string | null =>
  toDateOnly(member.joined_at) || toDateOnly(member.created_at);

const formatBeltForReport = (beltRank: string | null | undefined) => {
  const normalized = (beltRank || "").trim().toLowerCase();
  if (!normalized) return "No belt";
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
};

export const buildLatestMembershipByUser = (memberships: MembershipRow[]) => {
  const byUser = new Map<string, MembershipRow>();

  memberships.forEach((membership) => {
    const existing = byUser.get(membership.user_id);
    if (!existing) {
      byUser.set(membership.user_id, membership);
      return;
    }

    const existingSortKey = existing.start_date || toDateOnly(existing.created_at) || "";
    const currentSortKey = membership.start_date || toDateOnly(membership.created_at) || "";
    if (currentSortKey > existingSortKey) {
      byUser.set(membership.user_id, membership);
    }
  });

  return byUser;
};

export const buildActiveNowSet = (
  latestMembershipByUser: Map<string, MembershipRow>,
  todayYmd: string,
) => {
  const activeUsers = new Set<string>();
  latestMembershipByUser.forEach((membership, userId) => {
    const end = membership.end_date;
    if (membership.status === "active" && (!end || end >= todayYmd)) {
      activeUsers.add(userId);
    }
  });
  return activeUsers;
};

export const buildInactiveExpiredNowSet = (
  members: MemberRow[],
  latestMembershipByUser: Map<string, MembershipRow>,
  todayYmd: string,
) => {
  const inactiveUsers = new Set<string>();

  latestMembershipByUser.forEach((membership, userId) => {
    const end = membership.end_date;
    const isExpiredActive = membership.status === "active" && Boolean(end) && end < todayYmd;
    const isInactiveOrExpired = membership.status === "inactive" || membership.status === "expired";

    if (isExpiredActive || isInactiveOrExpired) {
      inactiveUsers.add(userId);
    }
  });

  // Members with no plan should be treated as inactive for current-state reporting.
  members.forEach((member) => {
    if (!latestMembershipByUser.has(member.id)) {
      inactiveUsers.add(member.id);
    }
  });

  return inactiveUsers;
};

export const buildMemberById = (members: MemberRow[]) => {
  const map = new Map<string, MemberRow>();
  members.forEach((member) => {
    map.set(member.id, member);
  });
  return map;
};

export const buildKpis = (
  membersCount: number,
  filteredMembersCount: number,
  activeMembersNow: number,
  inactiveExpiredMembers: number,
): Kpis => ({
  allTimeMembers: membersCount,
  newMembersFiltered: filteredMembersCount,
  activeMembersNow,
  inactiveExpiredMembers,
});

export const resolveChartRangeFromMembers = (
  effectiveRangeFrom: string | null,
  effectiveRangeTo: string | null,
  members: MemberRow[],
  todayYmd: string,
) => {
  if (effectiveRangeFrom && effectiveRangeTo) {
    return { from: effectiveRangeFrom, to: effectiveRangeTo };
  }

  const memberDates = members
    .map((member) => memberJoinDate(member))
    .filter((value): value is string => Boolean(value))
    .sort();

  const from = memberDates[0] || todayYmd;
  return { from, to: todayYmd };
};

/** Members with a live package on `dateYmd`: the growth chart's ACTIVE line, shared with the dashboard's Active members measure. */
export const activeAtDate = (dateYmd: string, memberships: MembershipRow[]) => {
  const activeUsers = new Set<string>();

  memberships.forEach((membership) => {
    // Skip memberships that were never activated
    if (membership.status === "cancelled" || membership.status === "pending") return;
    const start = membership.start_date || toDateOnly(membership.created_at);
    const end = membership.end_date;
    if (start && start > dateYmd) return;
    if (end && end < dateYmd) return;
    activeUsers.add(membership.user_id);
  });

  return activeUsers.size;
};

export const buildGrowthData = (
  buckets: Bucket[],
  members: MemberRow[],
  memberships: MembershipRow[],
) =>
  buckets.map((bucket) => {
    const cumulativeAllTime = members.filter((member) => {
      const created = memberJoinDate(member);
      return Boolean(created) && created <= bucket.end;
    }).length;

    return {
      period: bucket.label,
      cumulativeAllTime,
      activeMembers: activeAtDate(bucket.end, memberships),
    };
  });

export const buildNewMembersData = (buckets: Bucket[], members: MemberRow[]) =>
  buckets.map((bucket) => ({
    period: bucket.label,
    newMembers: members.filter((member) =>
      isDateInRange(memberJoinDate(member), bucket.start, bucket.end),
    ).length,
  }));

export const buildPeriodSummary = (
  rangePreset: ReportRangePreset,
  effectiveRangeFrom: string | null,
  effectiveRangeTo: string | null,
) => {
  if (rangePreset === "all") return "All Time";
  if (rangePreset === "day") return "Today";
  if (rangePreset === "yesterday") return "Yesterday";
  if (rangePreset === "last_7_days") return "Last 7 Days";
  if (rangePreset === "week") return "This Week";
  if (rangePreset === "last_week") return "Last Week";
  if (rangePreset === "month") return "This Month";
  if (rangePreset === "last_month") return "Last Month";
  if (rangePreset === "year") return "This Year";

  if (effectiveRangeFrom && effectiveRangeTo) {
    return `${effectiveRangeFrom} to ${effectiveRangeTo}`;
  }

  return "Custom Date Range";
};

/** New members in the comparison period (see `comparisonPeriod()` in `src/lib/reportPeriod.ts`). */
export const buildPreviousPeriod = (
  comparison: { from: string; to: string } | null,
  members: MemberRow[],
) => {
  if (!comparison) return null;
  const count = members.filter((member) =>
    isDateInRange(memberJoinDate(member), comparison.from, comparison.to),
  ).length;
  return { from: comparison.from, to: comparison.to, count };
};

export const buildNewMembersDelta = (
  newMembersTotal: number,
  previousPeriod: { count: number } | null,
) => {
  if (!previousPeriod) return null;
  const delta = newMembersTotal - previousPeriod.count;
  const percent = previousPeriod.count > 0 ? (delta / previousPeriod.count) * 100 : null;
  return { delta, percent };
};

export const buildNewMembersChartData = (
  newMembersData: Array<{ period: string; newMembers: number }>,
  newMembersMode: NewMembersMode,
) => {
  let running = 0;
  return newMembersData.map((item) => {
    running += item.newMembers;
    return {
      ...item,
      chartValue: newMembersMode === "count" ? item.newMembers : running,
    };
  });
};

export const buildDonutData = (
  kpis: Kpis,
  donutActiveColor: string,
  donutInactiveColor: string,
) => [
  { name: "Active", value: kpis.activeMembersNow, color: donutActiveColor },
  { name: "Inactive / Expired", value: kpis.inactiveExpiredMembers, color: donutInactiveColor },
];

export const sumDonutTotal = (donutData: Array<{ value: number }>) =>
  donutData.reduce((sum, item) => sum + item.value, 0);

export const buildActiveInactiveRows = (
  kpis: Kpis,
  activeRate: number,
  inactiveRate: number,
  donutActiveColor: string,
  donutInactiveColor: string,
) => [
  {
    name: "Active",
    value: kpis.activeMembersNow,
    rate: activeRate,
    color: donutActiveColor,
  },
  {
    name: "Inactive / Expired",
    value: kpis.inactiveExpiredMembers,
    rate: inactiveRate,
    color: donutInactiveColor,
  },
];

export type StatusSlice = {
  name: string;
  value: number;
  rate: number;
  color: string;
};

/**
 * Three-way membership snapshot for the Active/Inactive donut:
 * Active (healthy) → not expiring within the window · Expiring soon (< 7d) · Inactive / lapsed.
 * `expiringSoon` must be a subset of `activeNow`, so healthy active = activeNow − expiringSoon.
 */
export const buildStatusBreakdown = (
  activeNow: number,
  expiringSoon: number,
  inactiveExpired: number,
  colors: { active: string; expiring: string; inactive: string },
): { total: number; slices: StatusSlice[] } => {
  const activeHealthy = Math.max(0, activeNow - expiringSoon);
  const total = activeHealthy + expiringSoon + inactiveExpired;
  const rate = (value: number) => (total > 0 ? (value / total) * 100 : 0);

  return {
    total,
    slices: [
      { name: "Active", value: activeHealthy, rate: rate(activeHealthy), color: colors.active },
      { name: "Expiring < 7d", value: expiringSoon, rate: rate(expiringSoon), color: colors.expiring },
      { name: "Inactive / lapsed", value: inactiveExpired, rate: rate(inactiveExpired), color: colors.inactive },
    ],
  };
};

export const buildBeltDistributionData = (
  filteredMembers: MemberRow[],
  beltOrder: string[],
  beltColors: Record<string, string>,
) => {
  const counts: Record<string, number> = {};

  filteredMembers.forEach((member) => {
    // Normalize to base color so "white 2 stripes" counts with "white"
    const belt = member.belt_rank ? normalizeBelt(member.belt_rank) : "no_belt";
    counts[belt] = (counts[belt] || 0) + 1;
  });

  const knownBelts = beltOrder.map((belt) => ({
    name: belt,
    value: counts[belt] || 0,
    color: beltColors[belt],
  }));

  const extraBelts = Object.keys(counts)
    .filter((belt) => !beltOrder.includes(belt))
    .sort((a, b) => a.localeCompare(b))
    .map((belt, index) => ({
      name: belt,
      value: counts[belt] || 0,
      color: ["#14b8a6", "#f59e0b", "#ec4899", "#22c55e"][index % 4],
    }));

  return [...knownBelts, ...extraBelts];
};

export const getDominantBelt = (beltDonutData: Array<{ name: string; value: number; color: string }>) => {
  if (beltDonutData.length === 0) return null;
  return beltDonutData.reduce((top, item) => (item.value > top.value ? item : top), beltDonutData[0]);
};

export const buildDominantBeltAccentStyle = (dominantBelt: { color: string } | null) => {
  if (!dominantBelt) return undefined;
  return {
    borderColor: dominantBelt.color,
    boxShadow: `inset 0 0 0 1px ${dominantBelt.color}33, 0 0 28px ${dominantBelt.color}1a`,
  };
};

// Belt × stripe distribution
// Real per-belt breakdown split across 0–4 stripes, plus adult/kids (by age)
// and an avg-stripes (blue belt and up) readout.

const NO_BELT_COLOR = "#6b7280";
const BLUE_PLUS = new Set(["blue", "purple", "brown", "black"]);

export type BeltStripeRow = {
  key: string;          // base color or "no_belt"
  label: string;        // "White", "No belt"
  color: string;        // hex
  total: number;
  pct: number;          // share of total ranked
  stripes: number[];    // counts at [0,1,2,3,4] stripes
  avgStripes: number;
};

export type BeltStripeDistribution = {
  totalRanked: number;
  adults: number;
  kids: number;
  avgStripesBluePlus: number;
  dominant: BeltStripeRow | null;
  maxTotal: number;
  rows: BeltStripeRow[];
};

export const buildBeltStripeDistribution = (
  members: MemberRow[],
  beltOrder: string[],
): BeltStripeDistribution => {
  const data: Record<string, { total: number; stripes: number[] }> = {};
  const ensure = (key: string) => {
    if (!data[key]) data[key] = { total: 0, stripes: [0, 0, 0, 0, 0] };
    return data[key];
  };
  beltOrder.forEach(ensure);

  let adults = 0;
  let kids = 0;
  let bluePlusStripeSum = 0;
  let bluePlusCount = 0;

  members.forEach((member) => {
    const belt = member.belt_rank ? normalizeBelt(member.belt_rank) : "no_belt";
    const rawStripes = belt === "no_belt" ? 0 : member.belt_stripes ?? 0;
    const bucket = Math.min(4, Math.max(0, rawStripes));
    const entry = ensure(belt);
    entry.total += 1;
    entry.stripes[bucket] += 1;

    const age = getAgeFromDob(member.date_of_birth);
    if (age != null) {
      if (age >= ADULT_MIN_AGE) adults += 1;
      else kids += 1;
    }

    if (BLUE_PLUS.has(belt)) {
      bluePlusStripeSum += rawStripes;
      bluePlusCount += 1;
    }
  });

  const totalRanked = members.length;

  // Keep declared order first, then any unexpected belt keys that appeared.
  const orderedKeys = [
    ...beltOrder,
    ...Object.keys(data).filter((key) => !beltOrder.includes(key)),
  ];

  const rows: BeltStripeRow[] = orderedKeys.map((key) => {
    const entry = data[key];
    const stripeSum = entry.stripes.reduce((sum, count, idx) => sum + count * idx, 0);
    return {
      key,
      label: key === "no_belt" ? "No belt" : isBeltColor(key) ? beltName(key) : key.charAt(0).toUpperCase() + key.slice(1),
      color: key === "no_belt" ? NO_BELT_COLOR : BELT_HEX[key as BeltColor] ?? NO_BELT_COLOR,
      total: entry.total,
      pct: totalRanked > 0 ? (entry.total / totalRanked) * 100 : 0,
      stripes: entry.stripes,
      avgStripes: entry.total > 0 ? stripeSum / entry.total : 0,
    };
  });

  const dominant = rows
    .filter((row) => row.key !== "no_belt")
    .reduce<BeltStripeRow | null>((top, row) => (row.total > (top?.total ?? -1) ? row : top), null);

  const maxTotal = Math.max(1, ...rows.map((row) => row.total));

  return {
    totalRanked,
    adults,
    kids,
    avgStripesBluePlus: bluePlusCount > 0 ? bluePlusStripeSum / bluePlusCount : 0,
    dominant,
    maxTotal,
    rows,
  };
};

/**
 * Members who joined in a period (member-since date, else the account's), both ends included: the
 * Recent New Members page's rule, and Ask's "new members" count.
 */
export const membersJoinedIn = (members: MemberRow[], range: { from: string | null; to: string | null }) =>
  members.filter((member) => isDateInRange(memberJoinDate(member), range.from, range.to));

/** A member's referral channel (`parseReferral()`), or `none` when they did not answer. */
export const NO_REFERRAL = "none";
export const referralChannelOf = (member: Pick<MemberRow, "referral_source">): string =>
  parseReferral(member.referral_source).channel || NO_REFERRAL;

/** "How they found us" as a filter's label: the channel's name, or "Not answered". */
export const referralChannelLabel = (channel: string): string =>
  channel === NO_REFERRAL ? "Not answered" : (referralChannelOption(channel)?.label ?? channel);

/**
 * Recent New Members' **How they found us** filter (`?referral=`): the
 * members whose answer is that channel; "all" keeps everyone. Shared with the dashboard's New members
 * measure and its bars by channel.
 */
export const membersFromChannel = (members: MemberRow[], channel: string | null | undefined) =>
  !channel || channel === "all" ? members : members.filter((member) => referralChannelOf(member) === channel);

export const buildRecentNewMembersRows = (
  filteredMembers: MemberRow[],
  latestMembershipByUser: Map<string, MembershipRow>,
  todayYmd: string,
  limit = Number.MAX_SAFE_INTEGER,
) => {
  return [...filteredMembers]
    .sort((a, b) => {
      const aDate = memberJoinDate(a) || "";
      const bDate = memberJoinDate(b) || "";
      return bDate.localeCompare(aDate);
    })
    .slice(0, limit)
    .map((member) => {
      const joinedDate = memberJoinDate(member);
      const latestMembership = latestMembershipByUser.get(member.id);
      const latestStatus = latestMembership?.status || null;
      const endDate = latestMembership?.end_date || null;
      const isOverdueActive = latestStatus === "active" && Boolean(endDate) && endDate < todayYmd;

      return {
        id: member.id,
        name: member.full_name || member.email || "Unknown Member",
        email: member.email,
        phone: member.phone,
        joinedDate,
        belt: formatBeltForReport(member.belt_rank),
        latestStatus: formatStatusLabel(latestStatus, isOverdueActive),
        latestStatusTone: memberStatusTone(latestStatus, isOverdueActive),
        endDate,
        daysSinceJoined: joinedDate ? Math.max(0, daysDiff(joinedDate, todayYmd)) : null,
      };
    });
};

export const buildExpiringSoonRows = (
  latestMembershipByUser: Map<string, MembershipRow>,
  filteredMemberIds: Set<string>,
  memberById: Map<string, MemberRow>,
  todayYmd: string,
  limit = Number.MAX_SAFE_INTEGER,
  windowDays = 7,
) =>
  buildEndingRows(
    latestMembershipByUser,
    filteredMemberIds,
    memberById,
    todayYmd,
    { from: todayYmd, to: formatYmd(addDays(parseYmd(todayYmd), windowDays)) },
    limit,
  );

/**
 * Members whose **latest** package ends between `range.from` and `range.to` (both included) - the
 * Expiring Soon page's rule, and Ask's "packages ending" count. From today
 * on, an active package. Before today, one that has ended: active with its end date passed (not yet
 * marked) or expired. A cancelled or inactive package, or one already followed by a renewal (a newer
 * latest package), is not counted.
 */
export const buildEndingRows = (
  latestMembershipByUser: Map<string, MembershipRow>,
  filteredMemberIds: Set<string>,
  memberById: Map<string, MemberRow>,
  todayYmd: string,
  range: { from: string; to: string },
  limit = Number.MAX_SAFE_INTEGER,
) => {
  const rows: Array<{
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    guardianName: string | null;
    belt: string;
    endDate: string;
    daysLeft: number;
    statusLabel: string;
    statusTone: StatusTone;
  }> = [];

  latestMembershipByUser.forEach((membership, userId) => {
    if (!filteredMemberIds.has(userId)) return;
    const endDate = membership.end_date;
    if (!endDate) return;
    if (endDate < range.from || endDate > range.to) return;
    const ended = endDate < todayYmd;
    if (ended ? membership.status !== "active" && membership.status !== "expired" : membership.status !== "active") return;

    const member = memberById.get(userId);
    if (!member) return;

    const isOverdueActive = ended && membership.status === "active";
    rows.push({
      id: userId,
      name: member.full_name || member.email || "Unknown Member",
      email: member.email,
      phone: member.phone || member.guardian_phone || null,
      guardianName: member.member_type === "child" ? member.guardian_name ?? null : null,
      belt: formatBeltForReport(member.belt_rank),
      endDate,
      daysLeft: Math.max(0, daysDiff(todayYmd, endDate)),
      statusLabel: formatStatusLabel(membership.status, isOverdueActive),
      statusTone: memberStatusTone(membership.status, isOverdueActive),
    });
  });

  return rows.sort((a, b) => a.endDate.localeCompare(b.endDate)).slice(0, limit);
};

export const buildRecentlyInactiveRows = (
  members: MemberRow[],
  latestMembershipByUser: Map<string, MembershipRow>,
  filteredMemberIds: Set<string>,
  memberById: Map<string, MemberRow>,
  todayYmd: string,
  limit = Number.MAX_SAFE_INTEGER,
) => {
  const rows: Array<{
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    guardianName: string | null;
    belt: string;
    endDate: string | null;
    statusLabel: string;
    statusTone: StatusTone;
    inactiveSinceDays: number | null;
  }> = [];

  latestMembershipByUser.forEach((membership, userId) => {
    if (!filteredMemberIds.has(userId)) return;

    const status = membership.status || null;
    const endDate = membership.end_date || null;
    const isOverdueActive = status === "active" && Boolean(endDate) && endDate < todayYmd;
    const isInactiveOrExpired = status === "inactive" || status === "expired" || isOverdueActive;
    if (!isInactiveOrExpired) return;

    const member = memberById.get(userId);
    if (!member) return;

    rows.push({
      id: userId,
      name: member.full_name || member.email || "Unknown Member",
      email: member.email,
      phone: member.phone || member.guardian_phone || null,
      guardianName: member.member_type === "child" ? member.guardian_name ?? null : null,
      belt: formatBeltForReport(member.belt_rank),
      endDate,
      statusLabel: formatStatusLabel(status, isOverdueActive),
      statusTone: memberStatusTone(status, isOverdueActive),
      inactiveSinceDays: endDate ? Math.max(0, daysDiff(endDate, todayYmd)) : null,
    });
  });

  // Include filtered members that have no membership row at all.
  members.forEach((member) => {
    if (!filteredMemberIds.has(member.id)) return;
    if (latestMembershipByUser.has(member.id)) return;

    rows.push({
      id: member.id,
      name: member.full_name || member.email || "Unknown Member",
      email: member.email,
      phone: member.phone || member.guardian_phone || null,
      guardianName: member.member_type === "child" ? member.guardian_name ?? null : null,
      belt: formatBeltForReport(member.belt_rank),
      endDate: null,
      statusLabel: "No Membership",
      statusTone: memberStatusTone("inactive", false),
      inactiveSinceDays: null,
    });
  });

  return rows
    .sort((a, b) => {
      const aDate = a.endDate || "";
      const bDate = b.endDate || "";
      return bDate.localeCompare(aDate);
    })
    .slice(0, limit);
};

// Member directory table
// Builds one fully-resolved row per member for the comprehensive report table,
// then exposes the period-scoped "most active" highlight and the client-side
// filter selector. Mirrors the Class report's allSessions → filtered pattern.

export type LastPayment = {
  amount: number | null;
  paidAt: string | null;
};

export type MemberTableRow = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  avatarUrl: string | null;
  beltRank: string;        // normalized base color, or "no_belt"
  beltStripes: number;
  beltLabel: string;       // compact "White · 2"
  beltSort: number;        // numeric rank for sorting
  statusKey: string;       // "active" | "expired" | "inactive" | "trial" | "none" | …
  statusLabel: string;
  statusTone: StatusTone;
  planName: string | null;
  joinedDate: string | null;   // users.created_at (date only)
  endDate: string | null;      // latest membership end_date
  attendance: number;          // attended bookings within the selected period
  lastPaymentAmount: number | null;
  lastPaymentDate: string | null;
  memberType: string;          // "adult" | "child"
};

export type MemberTableFilters = {
  status: string;   // "all" or a statusKey
  belt: string;     // "all" or a normalized belt color / "no_belt"
  search: string;   // matches name / email / phone
};

export const buildMemberTableRows = ({
  members,
  latestMembershipByUser,
  planById,
  attendanceByUser,
  lastPaymentByUser,
  todayYmd,
}: {
  members: MemberRow[];
  latestMembershipByUser: Map<string, MembershipRow>;
  planById: Map<string, string>;
  attendanceByUser: Map<string, number>;
  lastPaymentByUser: Map<string, LastPayment>;
  todayYmd: string;
}): MemberTableRow[] => {
  return members.map((member) => {
    const membership = latestMembershipByUser.get(member.id) || null;
    const status = membership?.status ?? null;
    const endDate = membership?.end_date ?? null;
    const isOverdueActive = status === "active" && Boolean(endDate) && endDate! < todayYmd;
    const statusKey = !membership ? "none" : isOverdueActive ? "expired" : status ?? "none";
    const planName = membership?.plan_id ? planById.get(membership.plan_id) ?? null : null;
    const payment = lastPaymentByUser.get(member.id) ?? null;
    const beltBase = member.belt_rank ? normalizeBelt(member.belt_rank) : "no_belt";

    return {
      id: member.id,
      name: member.full_name || member.email || "Unknown Member",
      email: member.email,
      phone: member.phone,
      avatarUrl: member.profile_photo_url ?? null,
      beltRank: beltBase,
      beltStripes: member.belt_stripes ?? 0,
      beltLabel: member.belt_rank ? beltCompactLabel(member.belt_rank, member.belt_stripes) : "No belt",
      beltSort: member.belt_rank ? beltSortKey(member.belt_rank, member.belt_stripes) : -1,
      statusKey,
      statusLabel: membership ? formatStatusLabel(status, isOverdueActive) : "No Membership",
      statusTone: memberStatusTone(membership ? status : "inactive", isOverdueActive),
      planName,
      joinedDate: memberJoinDate(member),
      endDate,
      attendance: attendanceByUser.get(member.id) ?? 0,
      lastPaymentAmount: payment?.amount ?? null,
      lastPaymentDate: payment?.paidAt ?? null,
      memberType: member.member_type === "child" ? "child" : "adult",
    };
  });
};

/** Period-scoped most active member (highest attended count), or null when none attended. */
export const selectMostActiveMember = (rows: MemberTableRow[]): MemberTableRow | null => {
  let top: MemberTableRow | null = null;
  for (const row of rows) {
    if (row.attendance <= 0) continue;
    if (!top || row.attendance > top.attendance) top = row;
  }
  return top;
};

export const selectMemberTableData = (
  rows: MemberTableRow[],
  filters: MemberTableFilters,
): MemberTableRow[] => {
  const query = filters.search.trim().toLowerCase();
  return rows.filter((row) => {
    if (filters.status !== "all" && row.statusKey !== filters.status) return false;
    if (filters.belt !== "all" && row.beltRank !== filters.belt) return false;
    if (query) {
      const haystack = `${row.name} ${row.email ?? ""} ${row.phone ?? ""}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
};