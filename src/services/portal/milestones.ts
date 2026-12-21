import type { Achievement, BeltPromotion } from "@/services/portal/memberTraining";
import { addDaysYmd } from "@/lib/portalFormat";

/**
 * Which milestone to celebrate on this device (portal motion). Read-only: it only compares the
 * member's records with what this device has already celebrated.
 *
 * - A new stripe or belt promotion gets the full celebration (particles). Belt promotions must feel
 *   special, so nothing else uses particles.
 * - A newly earned achievement (class counts, weeks in a row) gets a small medal pop.
 * - Belt and stripe achievements are the promotion itself - they never pop separately.
 * - On a device that has never recorded anything, only something from the last `RECENT_DAYS` is
 *   celebrated; older records are taken as already seen (otherwise every member would be
 *   congratulated on years of history the first time they open the app).
 */

export const RECENT_DAYS = 14;

export interface MilestoneMemory {
  /** The latest promotion this device has celebrated (or taken as seen). */
  promotion: string | null;
  /** Achievement names this device has seen earned. */
  achievements: string[];
}

export type Celebration =
  | { kind: "promotion"; promotion: BeltPromotion; beltChanged: boolean }
  | { kind: "achievement"; name: string };

export const promotionKey = (p: Pick<BeltPromotion, "promotion_date" | "to_belt" | "to_stripes">) =>
  `${p.promotion_date}|${p.to_belt}|${p.to_stripes}`;

/** A belt or stripe achievement is the promotion itself. */
const isPromotionAchievement = (name: string) => name === "First Stripe" || / Belt$/.test(name);

export function latestPromotion(promotions: BeltPromotion[]): BeltPromotion | null {
  return [...promotions].sort((a, b) => a.promotion_date.localeCompare(b.promotion_date)).at(-1) ?? null;
}

export function nextCelebration(input: {
  promotions: BeltPromotion[];
  achievements: Achievement[];
  memory: MilestoneMemory | null;
  today: string;
}): { celebrate: Celebration | null; memory: MilestoneMemory } {
  const { promotions, achievements, memory, today } = input;
  const recentFrom = addDaysYmd(today, -RECENT_DAYS);
  const latest = latestPromotion(promotions);
  const latestKey = latest ? promotionKey(latest) : null;
  const earned = achievements.filter((a) => a.earned && !isPromotionAchievement(a.name));
  const next: MilestoneMemory = { promotion: latestKey, achievements: earned.map((a) => a.name) };

  const promotionIsNew = !!latest && latestKey !== memory?.promotion && (memory ? true : latest.promotion_date >= recentFrom);
  if (promotionIsNew && latest) {
    const beltChanged = !latest.from_belt || latest.from_belt.toLowerCase() !== latest.to_belt.toLowerCase();
    // Anything else earned at the same time is recorded, not popped - the promotion owns the moment.
    return { celebrate: { kind: "promotion", promotion: latest, beltChanged }, memory: next };
  }

  const seen = new Set(memory?.achievements ?? []);
  const fresh = earned
    .filter((a) => !seen.has(a.name) && (memory ? true : !!a.date && a.date >= recentFrom))
    .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
  const pop = fresh.at(-1);
  return { celebrate: pop ? { kind: "achievement", name: pop.name } : null, memory: next };
}

// Device memory (localStorage)

const memoryKey = (scope: string) => `credence-milestones:${scope}`;

/**
 * `undefined` = storage unusable (private mode, blocked, corrupt): the caller celebrates
 * nothing, so a broken store can never repeat a celebration on every visit.
 * `null` = this device has never recorded anything for this member.
 */
export function readMilestoneMemory(scope: string): MilestoneMemory | null | undefined {
  try {
    const raw = window.localStorage.getItem(memoryKey(scope));
    if (raw === null) return null;
    const v = JSON.parse(raw) as MilestoneMemory;
    if (!v || !Array.isArray(v.achievements)) return undefined;
    return { promotion: typeof v.promotion === "string" ? v.promotion : null, achievements: v.achievements.filter((x) => typeof x === "string") };
  } catch {
    return undefined;
  }
}

/** True when the memory was saved. A celebration is shown only after a successful save. */
export function writeMilestoneMemory(scope: string, memory: MilestoneMemory): boolean {
  try {
    window.localStorage.setItem(memoryKey(scope), JSON.stringify(memory));
    return true;
  } catch {
    return false;
  }
}

const firstBookingKey = (memberId: string) => `credence-first-booking:${memberId}`;

/** Mark a member's first booking as celebrated; false when storage is unusable or it already was. */
export function claimFirstBookingPop(memberId: string): boolean {
  try {
    if (window.localStorage.getItem(firstBookingKey(memberId))) return false;
    window.localStorage.setItem(firstBookingKey(memberId), "1");
    return true;
  } catch {
    return false;
  }
}
