import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { TRAINING_GAP_ITEMS, type TrainingGapItem } from "@/lib/trainingGate";

/**
 * Who is not ready to train, and who has no belt yet: the staff view of
 * the database's `training_gaps`, one row per person who still has something missing (`staff_training_overview`,
 * admins, moderators and active coaches only; staff and coach accounts are never listed). A person with no
 * row has nothing missing. It feeds Members → **Not ready to train**, Member Detail's missing list and the
 * **Belt not set** mark on the coach roster, Bookings and Book Members.
 */

export interface TrainingOverviewRow {
  memberId: string;
  /** The account behind an adult's row; null for a child. */
  accountId: string | null;
  /** False when something refuses a check-in now (belt alone never does). */
  ready: boolean;
  beltMissing: boolean;
  items: TrainingGapItem[];
}

export type TrainingOverview = ReadonlyMap<string, TrainingOverviewRow>;

export const TRAINING_OVERVIEW_KEY = ["admin", "training-overview"] as const;

const isItem = (v: unknown): v is TrainingGapItem => (TRAINING_GAP_ITEMS as readonly unknown[]).includes(v);

export function parseTrainingOverview(raw: unknown): TrainingOverview {
  const rows = Array.isArray(raw) ? (raw as Record<string, unknown>[]) : [];
  const map = new Map<string, TrainingOverviewRow>();
  for (const r of rows) {
    if (typeof r.member_id !== "string") continue;
    map.set(r.member_id, {
      memberId: r.member_id,
      accountId: typeof r.account_id === "string" ? r.account_id : null,
      ready: r.ready === true,
      beltMissing: r.belt_missing === true,
      items: (Array.isArray(r.items) ? r.items : []).filter(isItem),
    });
  }
  return map;
}

/** Throws when it cannot be read: a list built on a failed read would call everyone ready. */
export async function fetchTrainingOverview(): Promise<TrainingOverview> {
  const { data, error } = await supabase.rpc("staff_training_overview");
  if (error) throw error;
  return parseTrainingOverview(data);
}

export function useTrainingOverview(enabled = true) {
  return useQuery({ queryKey: TRAINING_OVERVIEW_KEY, enabled, staleTime: 30_000, queryFn: fetchTrainingOverview });
}

/** A Members row (`users.id` for an adult, `members.id` for a child) that is not ready to train. */
export function notReadyKeys(overview: TrainingOverview): Set<string> {
  const keys = new Set<string>();
  for (const row of overview.values()) if (!row.ready) keys.add(row.accountId ?? row.memberId);
  return keys;
}

/**
 * Everyone with no belt and experience yet, by member id **and** account id - a booking row carries one
 * or the other, so the caller asks `set.has(row.member_id ?? row.user_id)`-style.
 */
export function beltMissingIds(overview: TrainingOverview | undefined): ReadonlySet<string> {
  const ids = new Set<string>();
  if (!overview) return ids;
  for (const row of overview.values()) {
    if (!row.beltMissing) continue;
    ids.add(row.memberId);
    if (row.accountId) ids.add(row.accountId);
  }
  return ids;
}

/** Whether a booking's person (a member id and/or an account id) has no belt yet. */
export const isBeltNotSet = (ids: ReadonlySet<string>, who: { memberId?: string | null; userId?: string | null }): boolean =>
  (!!who.memberId && ids.has(who.memberId)) || (!!who.userId && ids.has(who.userId));
