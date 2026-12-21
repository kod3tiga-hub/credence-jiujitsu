import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuthContext } from "@/contexts/AuthContext";
import { useMemberContext } from "@/contexts/MemberContext";
import type { MembershipWithPlan } from "@/hooks/useMembership";
import { fetchPortalBookings, mapPortalBookings, useCoachMap } from "@/hooks/useMemberPortal";
import { todayJakartaYmd } from "@/lib/format";
import { displayMembership } from "@/lib/membershipStatus";
import { firstNameOf } from "@/components/portal/portalTheme";
import { isAttendedStatus, type PortalBooking } from "@/services/portal/memberTraining";
import type { FamilyMember } from "@/services/portal/bookingStanding";

/**
 * A person's packages, newest first: the one that describes them today (a queued renewal is not
 * it, even though it is the newest row) plus every row, so each session is checked against its
 * own date.
 */
function packagesOf(rows: MembershipWithPlan[], today: string): Pick<FamilyMember, "membership" | "memberships"> {
  return { membership: displayMembership(rows, today), memberships: rows };
}

/**
 * The family the signed-in account books for (Book + My Bookings): the account's own member row and
 * its verified children, each with their own membership, and every booking of theirs. A guardian
 * acting as themselves books for anyone in it; a selected child acts alone.
 *
 * Keys sit under `["member-schedule", …]` and `["member-dashboard", …]`, which every booking,
 * cancel and check-in already invalidates.
 */
export function useFamilyBooking() {
  const { user, profile, loading: authLoading } = useAuthContext();
  const { members, activeMember } = useMemberContext();
  const uid = user?.id;
  const today = todayJakartaYmd();
  const coachMap = useCoachMap();
  const ids = members.map((m) => m.id);
  const kidIds = members.filter((m) => m.relation === "child").map((m) => m.id);
  const selfMember = members.find((m) => m.relation === "self") ?? null;

  const membershipsQ = useQuery({
    queryKey: ["member-dashboard", "family-memberships", uid, ids.join(",")],
    enabled: !authLoading && !!uid,
    staleTime: 0,
    queryFn: async () => {
      const filter = kidIds.length ? `user_id.eq.${uid},member_id.in.(${kidIds.join(",")})` : `user_id.eq.${uid}`;
      const { data, error } = await supabase
        .from("user_memberships")
        .select("*, plan:membership_plans(name, plan_type, target_audience, price, duration_months, class_access)")
        .or(filter)
        .in("status", ["active", "pending"])
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data as unknown as (MembershipWithPlan & { member_id: string | null })[]) || [];
    },
  });

  const bookingsQ = useQuery({
    queryKey: ["member-schedule", "family", uid, ids.join(","), today],
    enabled: !authLoading && !!uid,
    staleTime: 0,
    queryFn: () =>
      fetchPortalBookings(
        (q) => q.or(ids.length ? `member_id.in.(${ids.join(",")}),user_id.eq.${uid}` : `user_id.eq.${uid}`),
        today,
      ),
  });

  const family = useMemo<FamilyMember[]>(() => {
    const rows = membershipsQ.data ?? [];
    const p = profile as any;
    const self: FamilyMember = {
      id: selfMember?.id ?? uid ?? "self",
      name: p?.full_name || selfMember?.full_name || "Member",
      first: firstNameOf(p?.full_name || selfMember?.full_name),
      isSelf: true,
      isKid: false,
      dateOfBirth: p?.date_of_birth ?? selfMember?.date_of_birth ?? null,
      gender: p?.gender ?? selfMember?.gender ?? null,
      photo: p?.profile_photo_url || selfMember?.profile_photo_url || null,
      belt: p?.belt_rank ?? selfMember?.belt_rank ?? null,
      stripes: p?.belt_stripes ?? selfMember?.belt_stripes ?? 0,
      ...packagesOf(rows.filter((m) => m.user_id === uid), today),
    };
    const kids: FamilyMember[] = members
      .filter((m) => m.relation === "child")
      .map((m) => ({
        id: m.id,
        name: m.full_name || "Member",
        first: firstNameOf(m.full_name),
        isSelf: false,
        isKid: true,
        dateOfBirth: m.date_of_birth ?? null,
        gender: m.gender ?? null,
        photo: m.profile_photo_url,
        belt: m.belt_rank,
        stripes: m.belt_stripes ?? 0,
        ...packagesOf(rows.filter((r) => r.member_id === m.id), today),
      }));
    return [self, ...kids];
  }, [membershipsQ.data, members, profile, selfMember, uid, today]);

  const bookings = useMemo<PortalBooking[]>(() => {
    if (!bookingsQ.data) return [];
    const selfId = family[0]?.id ?? null;
    // A booking written before member ids existed belongs to the account's own member.
    return mapPortalBookings(bookingsQ.data, today, coachMap).map((b) => (b.memberId ? b : { ...b, memberId: selfId }));
  }, [bookingsQ.data, today, coachMap, family]);

  /** `${memberId}|${scheduleId}|${date}` → booking id (confirmed or checked in). */
  const bookedIndex = useMemo(() => {
    const idx = new Map<string, string>();
    for (const b of bookings) {
      if (b.status === "confirmed" || isAttendedStatus(b.status)) idx.set(`${b.memberId}|${b.scheduleId}|${b.date}`, b.id);
    }
    return idx;
  }, [bookings]);

  const activeIsChild = activeMember?.relation === "child";
  const acting = activeIsChild ? family.filter((m) => m.id === activeMember!.id) : family;
  const guardian = !activeIsChild && family.some((m) => m.isKid);

  const queryClient = useQueryClient();
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["member-schedule"] });
    void queryClient.invalidateQueries({ queryKey: ["member-dashboard"] });
    void queryClient.invalidateQueries({ queryKey: ["member-book-schedule"] });
    void queryClient.invalidateQueries({ queryKey: ["user-membership"] });
    void queryClient.invalidateQueries({ queryKey: ["public-schedule"] });
  };

  return {
    family,
    acting,
    guardian,
    activeIsChild,
    activeId: activeMember?.id ?? family[0]?.id ?? null,
    bookings,
    bookedIndex,
    today,
    isPending: bookingsQ.isPending || membershipsQ.isPending,
    /** For `loadFailed()` / `PortalLoadFailed` - the family's packages and bookings. */
    queries: [membershipsQ, bookingsQ],
    invalidate,
  };
}

export type FamilyBooking = ReturnType<typeof useFamilyBooking>;
