/**
 * Who staff should contact, and how well the academy keeps its members.
 *
 * Pure rules over the Members report data (`fetchMembersReportData` + `fetchLastCheckIns`), shared
 * by Reports → Overview (Follow up + the owner's scorecard) and the Members tab.
 *
 *  - Ending soon         an active membership whose end date falls in the next N days
 *  - Not training lately an active member with no check-in for N days (counted from the last check-in,
 *                        or from the membership start when they have not trained since)
 *  - Expired, not renewed the member's LATEST membership ended in the last N days (no newer one exists)
 *  - Pass to convert     a daily pass / free trial that is used up or has one session left
 *  - Not booked yet      joined in the last 30 days and has never booked a class
 *  - Renewal rate        of the time-based memberships that ended in a period, the share whose member
 *                        has a later membership
 */
import { addDays, formatYmd, parseYmd } from "@/lib/format";
import { daysDiff, toDateOnly } from "./membersReportAnalytics";
import type { MemberRow, MembershipRow } from "./membersReportSelectors";
import { isVisitPass } from "@/lib/membershipStatus";

const NOT_LIVE = new Set(["cancelled", "pending", "rejected", "denied"]);
const isLive = (m: MembershipRow) => !NOT_LIVE.has((m.status || "").toLowerCase());

export type FollowUpRow = {
  id: string;
  name: string;
  memberType: "adult" | "child";
  /** The number to call: the member's own, or a child's guardian's. */
  phone: string | null;
  /** Set for a child - the guardian the message is addressed to. */
  contactName: string | null;
  planName: string | null;
  /** The date the row is about (end date, last check-in, …). */
  date: string | null;
  /** Days left / days since, depending on the list. */
  days: number | null;
  detail: string;
};

type Ctx = {
  latest: Map<string, MembershipRow>;
  /** Every membership row - lets a member whose latest row is a queued renewal be read by the package running today. */
  memberships?: MembershipRow[];
  memberById: Map<string, MemberRow>;
  planById: Map<string, string>;
  planTypeById: Map<string, string>;
  today: string;
};

const planType = (m: MembershipRow | undefined, ctx: Pick<Ctx, "planTypeById">) =>
  (m?.plan_id && ctx.planTypeById.get(m.plan_id)) || null;

const isLimited = (m: MembershipRow | undefined, ctx: Pick<Ctx, "planTypeById">) => isVisitPass({ plan_type: planType(m, ctx) });

/** Active today by the same rule the member list uses: active, not past its end, pass not spent. */
export function isActiveToday(m: MembershipRow | undefined, ctx: Pick<Ctx, "planTypeById" | "today">) {
  if (!m || (m.status || "").toLowerCase() !== "active") return false;
  if (m.end_date && m.end_date < ctx.today) return false;
  if (isLimited(m, ctx) && (m.bookings_remaining ?? 0) <= 0) return false;
  return true;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function baseRow(id: string, m: MembershipRow | undefined, ctx: Ctx): Omit<FollowUpRow, "date" | "days" | "detail"> | null {
  const member = ctx.memberById.get(id);
  if (!member) return null;
  const child = member.member_type === "child";
  return {
    id,
    name: member.full_name || member.email || "Unknown member",
    memberType: child ? "child" : "adult",
    phone: member.phone || (child ? member.guardian_phone ?? null : null),
    contactName: child ? member.guardian_name ?? null : null,
    planName: (m?.plan_id && ctx.planById.get(m.plan_id)) || null,
  };
}

export function membershipsEndingSoon(ctx: Ctx, windowDays: number): FollowUpRow[] {
  const last = formatYmd(addDays(parseYmd(ctx.today), windowDays));
  const rows: FollowUpRow[] = [];
  ctx.latest.forEach((m, id) => {
    if (!isActiveToday(m, ctx) || !m.end_date || m.end_date > last) return;
    const base = baseRow(id, m, ctx);
    if (!base) return;
    const days = Math.max(0, daysDiff(ctx.today, m.end_date));
    rows.push({ ...base, date: m.end_date, days, detail: days === 0 ? "Ends today" : `${plural(days, "day")} left` });
  });
  return rows.sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.name.localeCompare(b.name));
}

/**
 * The latest row is a queued renewal when it starts after today; the member is then read by
 * the package running now (its start date, its plan) - otherwise a renewed member who stopped
 * training would count from the future start and never be listed.
 */
function runningToday(id: string, latest: MembershipRow, ctx: Ctx): MembershipRow {
  if (!latest.start_date || latest.start_date <= ctx.today || !ctx.memberships) return latest;
  const running = ctx.memberships
    .filter((r) => r.user_id === id && r !== latest && isActiveToday(r, ctx) && (!r.start_date || r.start_date <= ctx.today))
    .sort((a, b) => (a.end_date ?? "9999-12-31").localeCompare(b.end_date ?? "9999-12-31"));
  return running[0] ?? latest;
}

export function notTrainingLately(ctx: Ctx, lastCheckIn: Map<string, string>, minDays = 14): FollowUpRow[] {
  const rows: FollowUpRow[] = [];
  ctx.latest.forEach((latest, id) => {
    const m = runningToday(id, latest, ctx);
    if (!isActiveToday(m, ctx)) return;
    const checkIn = lastCheckIn.get(id) ?? null;
    const start = m.start_date || toDateOnly(m.created_at);
    const since = checkIn && (!start || checkIn >= start) ? checkIn : start;
    if (!since) return;
    const days = daysDiff(since, ctx.today);
    if (days < minDays) return;
    const base = baseRow(id, m, ctx);
    if (!base) return;
    rows.push({
      ...base,
      date: checkIn,
      days,
      detail: checkIn && checkIn === since
        ? `Last check-in ${plural(days, "day")} ago`
        : `No check-in since the membership started ${plural(days, "day")} ago`,
    });
  });
  return rows.sort((a, b) => (b.days ?? 0) - (a.days ?? 0) || a.name.localeCompare(b.name));
}

export function expiredNotRenewed(ctx: Ctx, withinDays = 30): FollowUpRow[] {
  const first = formatYmd(addDays(parseYmd(ctx.today), -withinDays));
  const rows: FollowUpRow[] = [];
  ctx.latest.forEach((m, id) => {
    if (!isLive(m) || isLimited(m, ctx) || isActiveToday(m, ctx)) return;
    if (!m.end_date || m.end_date >= ctx.today || m.end_date < first) return;
    const base = baseRow(id, m, ctx);
    if (!base) return;
    const days = daysDiff(m.end_date, ctx.today);
    rows.push({ ...base, date: m.end_date, days, detail: `Ended ${plural(days, "day")} ago` });
  });
  return rows.sort((a, b) => (a.days ?? 0) - (b.days ?? 0) || a.name.localeCompare(b.name));
}

export function passesToConvert(ctx: Ctx, withinDays = 60): FollowUpRow[] {
  const first = formatYmd(addDays(parseYmd(ctx.today), -withinDays));
  const rows: FollowUpRow[] = [];
  ctx.latest.forEach((m, id) => {
    if (!isLive(m) || !isLimited(m, ctx)) return;
    const start = m.start_date || toDateOnly(m.created_at);
    if (start && start < first) return;
    const left = m.bookings_remaining ?? 0;
    if (left > 1) return;
    const base = baseRow(id, m, ctx);
    if (!base) return;
    const kind = planType(m, ctx) === "trial" ? "Free trial" : "Visit pass";
    rows.push({ ...base, date: start, days: left, detail: left <= 0 ? `${kind} used up` : `${kind} · 1 session left` });
  });
  return rows.sort((a, b) => (a.days ?? 0) - (b.days ?? 0) || (b.date ?? "").localeCompare(a.date ?? ""));
}

/** A "Not booked yet" row: whether they can book decides what staff offer. */
export type NotBookedRow = FollowUpRow & {
  /** A usable membership today - without one the member cannot book at all. */
  hasMembership: boolean;
  /** "Which class are you registering for?" (`program_interest`), as stored. */
  program: string | null;
};

/**
 * Members who joined (member-since date) between `minDays` and `withinDays` days ago and have
 * no booking at all (`bookedIds` = every member with a non-cancelled booking). Newest first.
 * The first days are left out so a sign-up is not chased the morning after.
 */
export function signedUpNotBooked(
  ctx: Ctx,
  bookedIds: ReadonlySet<string>,
  opts: { withinDays?: number; minDays?: number; programLabel?: (program: string) => string } = {},
): NotBookedRow[] {
  const { withinDays = 30, minDays = 2, programLabel } = opts;
  const rows: NotBookedRow[] = [];
  ctx.memberById.forEach((member, id) => {
    if (bookedIds.has(id)) return;
    const joined = toDateOnly(member.joined_at) || toDateOnly(member.created_at);
    if (!joined || joined > ctx.today) return;
    const days = daysDiff(joined, ctx.today);
    if (days < minDays || days > withinDays) return;
    const m = ctx.latest.get(id);
    const base = baseRow(id, m, ctx);
    if (!base) return;
    const hasMembership = isActiveToday(m, ctx);
    const program = member.program_interest || null;
    const wants = program && programLabel ? programLabel(program) : null;
    rows.push({
      ...base,
      planName: hasMembership ? base.planName : "No membership yet",
      date: joined,
      days,
      detail: `Joined ${plural(days, "day")} ago${wants && wants !== "—" ? ` · registered for ${wants}` : ""}`,
      hasMembership,
      program,
    });
  });
  return rows.sort((a, b) => (a.days ?? 0) - (b.days ?? 0) || a.name.localeCompare(b.name));
}

// Retention

export type RenewalStats = {
  /** members whose time-based membership ended in the period */
  ended: number;
  renewed: number;
  /** ended and no later membership */
  lost: number;
  /** renewed ÷ ended, 0–100 (null when nothing ended) */
  rate: number | null;
};

export function renewalStats(
  memberships: MembershipRow[],
  planTypeById: Map<string, string>,
  period: { from: string; to: string },
): RenewalStats {
  const byMember = new Map<string, MembershipRow[]>();
  for (const m of memberships) {
    if (!isLive(m)) continue;
    const list = byMember.get(m.user_id) ?? [];
    list.push(m);
    byMember.set(m.user_id, list);
  }
  let ended = 0;
  let renewed = 0;
  byMember.forEach((rows) => {
    const endedHere = rows
      .filter((m) => !isVisitPass({ plan_type: (m.plan_id && planTypeById.get(m.plan_id)) || "" }) && m.end_date && m.end_date >= period.from && m.end_date <= period.to)
      .sort((a, b) => (b.end_date ?? "").localeCompare(a.end_date ?? ""))[0];
    if (!endedHere) return;
    ended += 1;
    const startKey = endedHere.start_date || toDateOnly(endedHere.created_at) || "";
    const hasLater = rows.some((m) => m !== endedHere && (m.start_date || toDateOnly(m.created_at) || "") > startKey);
    if (hasLater) renewed += 1;
  });
  return { ended, renewed, lost: ended - renewed, rate: ended > 0 ? (renewed / ended) * 100 : null };
}

/** Members holding a running membership on `date` (time-based by its dates; a pass from its start). */
export function activeMembersOn(memberships: MembershipRow[], date: string): number {
  const ids = new Set<string>();
  for (const m of memberships) {
    if (!isLive(m)) continue;
    const start = m.start_date || toDateOnly(m.created_at);
    if (!start || start > date) continue;
    if (m.end_date && m.end_date < date) continue;
    if (!m.end_date && (m.status || "").toLowerCase() !== "active") continue;
    ids.add(m.user_id);
  }
  return ids.size;
}
