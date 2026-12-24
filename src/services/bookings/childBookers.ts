import { supabase } from "@/integrations/supabase/client";
import { fetchByIdChunks } from "@/lib/supabasePaging";
import { toGuardianLinkStatus, type GuardianLinkStatus } from "@/lib/guardianLinkStatus";

/**
 * The child members behind admin booking rows. A child has
 * no login, so a child's booking carries `member_id` only (`user_id` NULL) and a join on `users`
 * finds nobody; these reads name the child in Bookings, the dashboard and the activity feed.
 *
 * Staff see the child's full name, a Child chip and the guardian. The reads go through the
 * tables' own RLS: an admin, or a moderator holding the Members grant, may read `members` and
 * `guardian_relationships`; anyone else gets no rows, and the row says "Child member" - never
 * "Unknown", and never a guess.
 */

export interface ChildBooker {
  memberId: string;
  /** The child's full name; "Child member" when the reader may not see it. */
  fullName: string;
  /** The guardian shown beside the child: a verified link first, then a waiting one, then a rejected one. */
  guardianName: string | null;
  guardianAccountId: string | null;
  guardianLinkStatus: GuardianLinkStatus | null;
  guardianEmail: string | null;
  guardianPhone: string | null;
}

/** What a child row says when the name cannot be read. */
export const CHILD_NAME_FALLBACK = "Child member";

/** The child member ids among bookings: a child's booking carries `member_id` and no `user_id`. */
export function childBookingMemberIds(rows: ReadonlyArray<{ user_id: string | null; member_id?: string | null }>): string[] {
  return [...new Set(rows.filter((r) => !r.user_id && r.member_id).map((r) => r.member_id as string))];
}

/**
 * The person a booking is for, as a feed names them: the account's name from `accountNames`, or
 * the child's full name with the Child flag. "Unknown" stays only for an account whose name could
 * not be read; a child is never "Unknown".
 */
export function bookingPersonName(
  booking: { user_id: string | null; member_id?: string | null } | undefined,
  accountNames: ReadonlyMap<string, string> | Record<string, string>,
  children: ReadonlyMap<string, ChildBooker>,
): { name: string; isChild: boolean; guardianName: string | null } {
  if (!booking) return { name: "—", isChild: false, guardianName: null };
  if (booking.user_id) {
    const name = accountNames instanceof Map ? accountNames.get(booking.user_id) : (accountNames as Record<string, string>)[booking.user_id];
    return { name: name ?? "Unknown", isChild: false, guardianName: null };
  }
  if (booking.member_id) {
    const child = children.get(booking.member_id);
    return { name: child?.fullName ?? CHILD_NAME_FALLBACK, isChild: true, guardianName: child?.guardianName ?? null };
  }
  return { name: "—", isChild: false, guardianName: null };
}

export interface ChildMemberRow { id: string; full_name: string | null }
export interface GuardianLinkRow { member_id: string; guardian_account_id: string; verification_status: string | null; is_primary?: boolean | null }
export interface GuardianAccountRow { id: string; full_name: string | null; email?: string | null; phone?: string | null }

const LINK_ORDER: Record<GuardianLinkStatus, number> = { verified: 0, pending: 1, rejected: 2 };

/** The guardian to show for a child: verified before waiting before rejected, the primary link first among equals. */
export function pickGuardianLink<L extends GuardianLinkRow>(links: L[]): L | null {
  if (links.length === 0) return null;
  return [...links].sort((a, b) => {
    const byStatus = LINK_ORDER[toGuardianLinkStatus(a.verification_status)] - LINK_ORDER[toGuardianLinkStatus(b.verification_status)];
    if (byStatus !== 0) return byStatus;
    return Number(!!b.is_primary) - Number(!!a.is_primary);
  })[0];
}

/** Pure: one `ChildBooker` per asked member id, from what the reads returned. */
export function buildChildBookers(
  memberIds: ReadonlyArray<string>,
  members: ChildMemberRow[],
  links: GuardianLinkRow[],
  guardians: GuardianAccountRow[],
): Map<string, ChildBooker> {
  const memberById = new Map(members.map((m) => [m.id, m]));
  const guardianById = new Map(guardians.map((g) => [g.id, g]));
  const linksByMember = new Map<string, GuardianLinkRow[]>();
  links.forEach((l) => linksByMember.set(l.member_id, [...(linksByMember.get(l.member_id) ?? []), l]));

  const out = new Map<string, ChildBooker>();
  for (const id of new Set(memberIds)) {
    const link = pickGuardianLink(linksByMember.get(id) ?? []);
    const guardian = link ? guardianById.get(link.guardian_account_id) : undefined;
    out.set(id, {
      memberId: id,
      fullName: memberById.get(id)?.full_name?.trim() || CHILD_NAME_FALLBACK,
      guardianName: guardian?.full_name?.trim() || null,
      guardianAccountId: link?.guardian_account_id ?? null,
      guardianLinkStatus: link ? toGuardianLinkStatus(link.verification_status) : null,
      guardianEmail: guardian?.email ?? null,
      guardianPhone: guardian?.phone ?? null,
    });
  }
  return out;
}

/** Reads the children and their guardians for `memberIds` (chunked; any count). Throws on a failed read. */
export async function fetchChildBookers(memberIds: ReadonlyArray<string>): Promise<Map<string, ChildBooker>> {
  const ids = [...new Set(memberIds.filter(Boolean))];
  if (ids.length === 0) return new Map();
  const [members, links] = await Promise.all([
    fetchByIdChunks<ChildMemberRow>(ids, (chunk) =>
      supabase.from("members").select("id, full_name").in("id", chunk).order("id"),
    ),
    fetchByIdChunks<GuardianLinkRow>(ids, (chunk) =>
      supabase
        .from("guardian_relationships")
        .select("member_id, guardian_account_id, verification_status, is_primary")
        .in("member_id", chunk)
        .order("id"),
    ),
  ]);
  const guardianIds = [...new Set(links.map((l) => l.guardian_account_id).filter(Boolean))];
  const guardians = guardianIds.length
    ? await fetchByIdChunks<GuardianAccountRow>(guardianIds, (chunk) =>
        supabase.from("users").select("id, full_name, email, phone").in("id", chunk).order("id"),
      )
    : [];
  return buildChildBookers(ids, members, links, guardians);
}
