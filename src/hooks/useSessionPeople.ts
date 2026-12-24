import { useMemo } from "react";
import { isOffline, offlineMessage } from "@/lib/offline";
import { useQueries } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuthContext } from "@/contexts/AuthContext";
import { useInvalidateFriendships, useMemberFriendships } from "@/hooks/useMemberFriendships";
import { toast } from "@/hooks/use-toast";
import { beltRingColor, firstNameOf, initialsOf, sharedBelt } from "@/components/portal/portalTheme";

/**
 * Who has booked a session, for the Book page's "Who's booked" and "Friends going". Read through
 * `get_session_bookers` - per session (schedule row + date), `is_coach` resolved server-side - and
 * marked against the viewer's own friendships.
 *
 * Children: the function decides who sees one. A child member appears only in a kids class, with
 * the first name only (no photo, no belt), and only to a guardian booked in that session; everyone
 * else never receives the row. A child row has no account, so it can never be a friend, be sent a
 * request or open a profile.
 */

export interface SessionPerson {
  id: string;
  name: string;
  first: string;
  initials: string;
  belt: string;
  ring: string;
  photo: string | null;
  isCoach: boolean;
  /** A child member (first name only, no account): no profile, no friend request. */
  isChild: boolean;
  isYou: boolean;
  isFriend: boolean;
  requested: boolean;
}

export const peopleKey = (scheduleId: string | null, date: string) => `${scheduleId}|${date}`;

export interface SessionBookerRow {
  user_id: string | null;
  user_full_name: string | null;
  profile_photo_url: string | null;
  belt_rank: string | null;
  belt_stripes: number | null;
  is_coach: boolean | null;
  member_id?: string | null;
  is_child?: boolean | null;
}

/** One `get_session_bookers` row as the Book page shows it (pure). */
export function toSessionPerson(
  r: SessionBookerRow,
  viewer: { userId: string | null | undefined; friendIds: ReadonlySet<string>; requestedIds: ReadonlySet<string> },
): SessionPerson {
  if (r.is_child) {
    const first = firstNameOf(r.user_full_name) || "Child";
    return {
      id: `child:${r.member_id ?? first}`,
      name: first,
      first,
      initials: initialsOf(first),
      belt: "Child",
      ring: beltRingColor(null),
      photo: null,
      isCoach: false,
      isChild: true,
      isYou: false,
      isFriend: false,
      requested: false,
    };
  }
  const id = r.user_id ?? "";
  return {
    id,
    name: r.user_full_name || "Member",
    first: firstNameOf(r.user_full_name),
    initials: initialsOf(r.user_full_name),
    belt: sharedBelt(r.belt_rank, r.belt_stripes),
    ring: beltRingColor(r.belt_rank),
    photo: r.profile_photo_url || null,
    isCoach: !!r.is_coach,
    isChild: false,
    isYou: !!viewer.userId && id === viewer.userId,
    isFriend: viewer.friendIds.has(id),
    requested: viewer.requestedIds.has(id),
  };
}

export function useSessionPeople(sessions: { scheduleId: string | null; date: string }[]) {
  const { user } = useAuthContext();
  const { data: friendships } = useMemberFriendships();
  const unique = Array.from(new Map(sessions.filter((s) => s.scheduleId).map((s) => [peopleKey(s.scheduleId, s.date), s])).values());

  const results = useQueries({
    queries: unique.map((s) => ({
      queryKey: ["member-book-schedule", "bookers", s.scheduleId, s.date],
      enabled: !!user,
      staleTime: 30_000,
      queryFn: async () => {
        const { data, error } = await supabase.rpc("get_session_bookers", { p_schedule_id: s.scheduleId!, p_booking_date: s.date });
        if (error) throw error;
        return data || [];
      },
    })),
  });

  const friendIds = useMemo(() => {
    const ids = new Set<string>();
    (friendships?.friends ?? []).forEach((f) => ids.add(f.requester_id === user?.id ? f.addressee_id : f.requester_id));
    return ids;
  }, [friendships, user?.id]);
  const requestedIds = useMemo(
    () => new Set([...(friendships?.pendingSent ?? []), ...(friendships?.pendingReceived ?? [])].map((f) => (f.requester_id === user?.id ? f.addressee_id : f.requester_id))),
    [friendships, user?.id],
  );

  return useMemo(() => {
    const map = new Map<string, SessionPerson[]>();
    unique.forEach((s, i) => {
      const rows = (results[i]?.data as SessionBookerRow[] | undefined) || [];
      map.set(
        peopleKey(s.scheduleId, s.date),
        rows.map((r) => toSessionPerson(r, { userId: user?.id, friendIds, requestedIds })),
      );
    });
    return map;
    // results is a fresh array each render; its data identities are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results.map((r) => r.dataUpdatedAt).join(","), friendIds, requestedIds, user?.id, unique.map((s) => peopleKey(s.scheduleId, s.date)).join(",")]);
}

/** Send a friend request, as the Friends page does. */
export function useSendFriendRequest() {
  const { user } = useAuthContext();
  const refresh = useInvalidateFriendships();
  return async (person: Pick<SessionPerson, "id" | "first">) => {
    if (!user) return;
    if (isOffline()) return void toast({ title: "Error", description: offlineMessage("friend request"), variant: "destructive" });
    const { error } = await supabase.from("friendships").insert({ requester_id: user.id, addressee_id: person.id, status: "pending" });
    if (error && error.code !== "23505") {
      toast({ title: "Error", description: "Unable to send friend request. Please try again.", variant: "destructive" });
      return;
    }
    toast({ title: `Friend request sent to ${person.first}.` });
    void refresh();
  };
}

/** "Andi going" · "Andi & Sari going" · "Andi +2 going". */
export function friendsGoingLine(friends: { first: string }[]): string {
  if (friends.length === 1) return `${friends[0].first} going`;
  if (friends.length === 2) return `${friends[0].first} & ${friends[1].first} going`;
  return `${friends[0].first} +${friends.length - 1} going`;
}
