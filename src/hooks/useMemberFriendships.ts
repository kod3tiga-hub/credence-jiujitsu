import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuthContext } from "@/contexts/AuthContext";

/**
 * The signed-in member's friendships. The Friends page and a
 * member's public profile both read the `["member-friendships", userId, …]` family,
 * so accepting, sending, or removing a request on one page refreshes the other.
 * Per-user - never add this key to PERSISTED_PUBLIC_KEYS.
 */
export interface FriendProfile {
  id: string;
  full_name: string | null;
  profile_photo_url: string | null;
  belt_rank: string | null;
  belt_stripes: number | null;
  bio: string | null;
}

export interface Friendship {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: string;
  created_at: string;
  requester?: FriendProfile;
  addressee?: FriendProfile;
}

export interface MemberFriendships {
  friends: Friendship[];
  pendingReceived: Friendship[];
  pendingSent: Friendship[];
}

export const memberFriendshipsKey = (userId: string | undefined) => ["member-friendships", userId] as const;

const EMPTY: MemberFriendships = { friends: [], pendingReceived: [], pendingSent: [] };

async function fetchMemberFriendships(userId: string): Promise<MemberFriendships> {
  const { data: friendships, error } = await supabase
    .from("friendships")
    .select("*")
    .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`);
  if (error) throw error;
  if (!friendships) return EMPTY;

  const otherIds = new Set<string>();
  friendships.forEach((f) => {
    otherIds.add(f.requester_id);
    otherIds.add(f.addressee_id);
  });
  otherIds.delete(userId);

  // The definer function exposes only the safe public columns of adults.
  const { data: profiles } = await supabase.rpc("get_public_profiles", { p_ids: Array.from(otherIds) });
  const profileMap = new Map<string, FriendProfile>(
    ((profiles as FriendProfile[] | null) || []).map((p) => [p.id, p]),
  );

  const result: MemberFriendships = { friends: [], pendingReceived: [], pendingSent: [] };
  friendships.forEach((f) => {
    const enriched: Friendship = {
      ...f,
      requester: profileMap.get(f.requester_id),
      addressee: profileMap.get(f.addressee_id),
    };
    if (f.status === "accepted") result.friends.push(enriched);
    else if (f.status === "pending") {
      (f.addressee_id === userId ? result.pendingReceived : result.pendingSent).push(enriched);
    }
  });
  return result;
}

/** Every friendship of the signed-in member, sorted into friends / received / sent - the Friends page. */
export function useMemberFriendships() {
  const { user } = useAuthContext();
  return useQuery({
    queryKey: [...memberFriendshipsKey(user?.id), "all"],
    queryFn: () => fetchMemberFriendships(user!.id),
    enabled: !!user?.id,
    staleTime: 0,
  });
}

export interface FriendshipWith {
  id: string;
  status: string;
  /** The signed-in member sent the request (so it reads "Request Pending", not "Accept"). */
  isRequester: boolean;
}

/** The one friendship between the signed-in member and `otherId`, or null - a public profile's button. */
export function useFriendshipWith(otherId: string | undefined) {
  const { user } = useAuthContext();
  return useQuery({
    queryKey: [...memberFriendshipsKey(user?.id), "with", otherId],
    queryFn: async (): Promise<FriendshipWith | null> => {
      const { data } = await supabase
        .from("friendships")
        .select("id, status, requester_id")
        .or(
          `and(requester_id.eq.${user!.id},addressee_id.eq.${otherId}),and(requester_id.eq.${otherId},addressee_id.eq.${user!.id})`,
        )
        .maybeSingle();
      return data ? { id: data.id, status: data.status, isRequester: data.requester_id === user!.id } : null;
    },
    enabled: !!user?.id && !!otherId && otherId !== user?.id,
    staleTime: 0,
  });
}

/** Refresh every friendship view after a request is sent, answered, or removed. */
export function useInvalidateFriendships() {
  const { user } = useAuthContext();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: memberFriendshipsKey(user?.id) });
}
