import { useEffect, useState } from "react";
import { isOffline, offlineMessage } from "@/lib/offline";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { Navigate, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuthContext } from "@/contexts/AuthContext";
import { useMemberContext } from "@/contexts/MemberContext";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { useInvalidateFriendships, useMemberFriendships, type FriendProfile, type Friendship } from "@/hooks/useMemberFriendships";
import { useFriendTraining } from "@/hooks/usePortalProfile";
import { todayJakartaYmd } from "@/lib/format";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { beltRingColor, firstNameOf, sharedBelt } from "@/components/portal/portalTheme";
import { RowChevron, DESKTOP_FIELD, PageTitle, PButton, PHONE_FIELD, PortalAvatar, SectionLabel, SECONDARY_BTN } from "@/components/portal/PortalUI";
import { PORTAL_PATHS } from "@/components/portal/portalRoutes";
import { ProfileCard, ProfileLayout } from "@/components/portal/ProfileLayout";
import { RemoveFriendDialog } from "@/components/portal/ProfileDialogs";

/**
 * Friends: requests to answer, your friends with how often they trained this month
 * (`get_friend_training`, friends only), and member search (`get_public_profiles` with
 * `p_members_only` - adults only, never staff or coaches). Friendships belong to the account, so
 * the page is not shown while a child is selected.
 */

export const memberProfilePath = (id: string) => `${PORTAL_PATHS.profile}/${id}`;

/** `size` is the whole avatar, its 3px belt ring included. */
function Ring({ p, size = 40 }: { p: Pick<FriendProfile, "full_name" | "belt_rank" | "profile_photo_url"> | undefined; size?: number }) {
  return <PortalAvatar photo={p?.profile_photo_url} name={p?.full_name} size={size - 6} ring={beltRingColor(p?.belt_rank)} ringWidth={3} fontSize={size >= 44 ? 14 : 13} />;
}

function useFriendsPage() {
  const { user } = useAuthContext();
  const friendshipsQ = useMemberFriendships();
  const { data, isPending } = friendshipsQ;
  const refresh = useInvalidateFriendships();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<FriendProfile[]>([]);
  const [sentNow, setSentNow] = useState<Set<string>>(new Set());

  const other = (f: Friendship) => (f.requester_id === user?.id ? f.addressee : f.requester);
  const otherId = (f: Friendship) => (f.requester_id === user?.id ? f.addressee_id : f.requester_id);
  const friends = data?.friends ?? [];
  const received = data?.pendingReceived ?? [];
  const sentIds = new Set([...(data?.pendingSent ?? []).map(otherId), ...sentNow]);
  const friendIds = friends.map(otherId);
  const { data: training } = useFriendTraining(friendIds);
  const month = todayJakartaYmd().slice(0, 7);
  const monthCount = (id: string) => (training?.get(id) || []).filter((r) => r.booking_date.startsWith(month)).length;

  const q = query.trim();
  useEffect(() => {
    if (q.length < 2 || !user) { setFound([]); return; }
    let live = true;
    const t = window.setTimeout(async () => {
      const { data: rows } = await supabase.rpc("get_public_profiles", { p_search: q, p_exclude: user.id, p_limit: 8, p_members_only: true });
      if (live) setFound(((rows as FriendProfile[]) || []).filter((r) => !friendIds.includes(r.id)));
    }, 250);
    return () => { live = false; window.clearTimeout(t); };
    // friendIds is derived each render; the search only needs to rerun when the text changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, user?.id]);

  const shown = friends.filter((f) => !q || (other(f)?.full_name || "").toLowerCase().includes(q.toLowerCase()));

  const add = async (p: FriendProfile) => {
    if (!user) return;
    if (isOffline()) return void toast({ title: "Error", description: offlineMessage("friend request"), variant: "destructive" });
    const { error } = await supabase.from("friendships").insert({ requester_id: user.id, addressee_id: p.id, status: "pending" });
    if (error && error.code !== "23505") {
      toast({
        title: "Error",
        description: /not accepting friend requests/i.test(error.message) ? `${firstNameOf(p.full_name)} isn’t accepting friend requests.` : "Unable to send friend request. Please try again.",
        variant: "destructive",
      });
      return;
    }
    setSentNow((s) => new Set(s).add(p.id));
    toast({ title: `Friend request sent to ${firstNameOf(p.full_name)}.` });
    void refresh();
  };
  const respond = async (f: Friendship, accept: boolean) => {
    if (isOffline()) return void toast({ title: "Error", description: offlineMessage("reply"), variant: "destructive" });
    const { error } = accept
      ? await supabase.from("friendships").update({ status: "accepted", updated_at: new Date().toISOString() }).eq("id", f.id)
      : await supabase.from("friendships").delete().eq("id", f.id);
    if (error) {
      toast({ title: "Error", description: "Unable to respond to the request. Please try again.", variant: "destructive" });
      return;
    }
    const name = firstNameOf(other(f)?.full_name);
    toast({ title: accept ? `${name} is now your friend.` : "Request declined." });
    void refresh();
  };
  const remove = async (f: Friendship) => {
    if (isOffline()) return void toast({ title: "Error", description: offlineMessage("change"), variant: "destructive" });
    const { error } = await supabase.from("friendships").delete().eq("id", f.id);
    if (error) {
      toast({ title: "Error", description: "Unable to remove this friend. Please try again.", variant: "destructive" });
      return;
    }
    toast({ title: `${firstNameOf(other(f)?.full_name)} removed from friends.` });
    void refresh();
  };
  return { isPending, queries: [friendshipsQ], friends, received, shown, found, query, setQuery, q, sentIds, other, otherId, monthCount, add, respond, remove };
}

type FP = ReturnType<typeof useFriendsPage>;

function DesktopFriends({ f }: { f: FP }) {
  const navigate = useNavigate();
  return (
    <ProfileLayout section="friends">
      <div className="flex flex-col gap-5">
        {f.received.length > 0 && (
          <ProfileCard title="Friend requests" className="gap-2" style={{ borderColor: "rgba(251,191,36,.35)" }}>
            {f.received.map((r) => {
              const p = f.other(r);
              return (
                <div key={r.id} className="flex items-center gap-3 border-t border-portal-line py-2.5">
                  <Ring p={p} />
                  <span className="flex flex-1 flex-col gap-0.5">
                    <span className="text-[16px] font-semibold">{p?.full_name ?? "Member"}</span>
                    <span className="text-[13px] text-portal-sub">{sharedBelt(p?.belt_rank, p?.belt_stripes)} · wants to be your friend</span>
                  </span>
                  <PButton tier="secondary" onClick={() => f.respond(r, false)} className={cn(SECONDARY_BTN, "min-h-10 px-3.5 text-[14px]")}>Decline</PButton>
                  <PButton tier="primary" onClick={() => f.respond(r, true)} className="min-h-10 whitespace-nowrap rounded-xl border-0 bg-portal-sage px-4 text-[14px] font-bold text-portal-bg">Accept</PButton>
                </div>
              );
            })}
          </ProfileCard>
        )}
        <ProfileCard className="gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[20px] font-bold">Friends · {f.friends.length}</span>
            <input type="search" placeholder="Search members" value={f.query} onChange={(e) => f.setQuery(e.target.value)} className={cn(DESKTOP_FIELD, "min-h-[42px] w-[260px]")} />
          </div>
          {f.isPending ? <PortalPageLoading /> : f.shown.map((fr) => {
            const p = f.other(fr);
            const id = f.otherId(fr);
            const n = f.monthCount(id);
            return (
              <button key={fr.id} type="button" data-tier="ghost" onClick={() => navigate(memberProfilePath(id))} className="flex w-full items-center gap-3 border-0 border-t border-portal-line bg-transparent py-3 text-left text-white hover:bg-portal-hover">
                <Ring p={p} />
                <span className="flex flex-1 flex-col gap-0.5">
                  <span className="text-[16px] font-semibold">{p?.full_name ?? "Member"}</span>
                  <span className="text-[13px] text-portal-sub">{sharedBelt(p?.belt_rank, p?.belt_stripes)}</span>
                </span>
                <span className="whitespace-nowrap text-[14px] text-portal-soft">{n} {n === 1 ? "class" : "classes"} this month</span>
                <RowChevron />
              </button>
            );
          })}
          {!f.isPending && f.friends.length === 0 && !f.q && <p className="m-0 border-t border-portal-line pt-3 text-[15px] text-portal-sub">No friends yet. Search for members you train with.</p>}
          {f.q.length >= 2 && (
            <>
              <span className="mt-2 text-[13px] font-bold uppercase tracking-[.06em] text-portal-sub">Other members</span>
              {f.found.map((p) => {
                const req = f.sentIds.has(p.id);
                return (
                  <div key={p.id} className="flex items-center gap-3 border-t border-portal-line py-2.5">
                    <Ring p={p} size={36} />
                    <button type="button" onClick={() => navigate(memberProfilePath(p.id))} className="flex flex-1 flex-col border-0 bg-transparent p-0 text-left text-white">
                      <span className="text-[15px] font-semibold">{p.full_name}</span>
                      <span className="text-[13px] text-portal-sub">{sharedBelt(p.belt_rank, p.belt_stripes)}</span>
                    </button>
                    {req ? <span className="text-[13px] text-portal-sub">Requested</span> : (
                      <PButton tier="secondary" onClick={() => f.add(p)} className={cn(SECONDARY_BTN, "min-h-9 px-3 text-[14px]")}>Add friend</PButton>
                    )}
                  </div>
                );
              })}
              {f.found.length === 0 && <p className="m-0 border-t border-portal-line pt-2.5 text-[14px] text-portal-sub">No other members match that name.</p>}
            </>
          )}
        </ProfileCard>
      </div>
    </ProfileLayout>
  );
}

function MobileFriends({ f }: { f: FP }) {
  const navigate = useNavigate();
  const [removing, setRemoving] = useState<Friendship | null>(null);
  const removingName = removing ? f.other(removing)?.full_name ?? "this friend" : "";
  return (
    <div className="flex flex-col gap-5 animate-portal-in">
      <PageTitle desktop={false}>My Friends</PageTitle>
      {f.received.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <SectionLabel color="#fbbf24">Needs your answer</SectionLabel>
          {f.received.map((r) => {
            const p = f.other(r);
            return (
              <div key={r.id} className="flex flex-col gap-3 border-t border-portal-line px-0.5 pt-4">
                <div className="flex items-center gap-3">
                  <Ring p={p} size={44} />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-[16px] font-semibold text-white">{p?.full_name ?? "Member"}</span>
                    <span className="truncate text-[14px] text-portal-sub">{sharedBelt(p?.belt_rank, p?.belt_stripes)} · wants to be your friend</span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <PButton tier="secondary" onClick={() => f.respond(r, false)} className="min-h-11 whitespace-nowrap rounded-xl border border-portal-edge bg-transparent text-[15px] font-semibold text-white">Decline</PButton>
                  <PButton tier="primary" onClick={() => f.respond(r, true)} className="min-h-11 whitespace-nowrap rounded-xl border-0 bg-portal-sage text-[15px] font-bold text-portal-bg">Accept</PButton>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <label className="text-[14px] font-bold text-white" htmlFor="friend-q">Search members</label>
        <input id="friend-q" type="text" value={f.query} onChange={(e) => f.setQuery(e.target.value)} placeholder="Type a name" className={PHONE_FIELD} />
        <span className="text-[13px] leading-[1.5] text-portal-sub">Only adult members (18+) appear. Children, coaches and academy staff are not shown.</span>
      </div>
      <div className="flex flex-col gap-2.5">
        <SectionLabel>Your friends</SectionLabel>
        {f.isPending ? <PortalPageLoading /> : f.shown.map((fr) => {
          const p = f.other(fr);
          const id = f.otherId(fr);
          const n = f.monthCount(id);
          return (
            <div key={fr.id} className="flex items-center border-b border-portal-line">
              <button type="button" onClick={() => navigate(memberProfilePath(id))} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 border-0 bg-transparent py-3 pl-0.5 text-left">
                <Ring p={p} size={44} />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="line-clamp-2 text-[16px] font-bold text-white">{p?.full_name ?? "Member"}</span>
                  <span className="text-[14px] text-white">{sharedBelt(p?.belt_rank, p?.belt_stripes)}</span>
                  <span className="text-[14px] text-portal-sub">{n} {n === 1 ? "class" : "classes"} this month</span>
                </div>
              </button>
              <button type="button" aria-label={`Remove ${firstNameOf(p?.full_name)} from friends`} onClick={() => setRemoving(fr)} className="flex h-16 w-12 flex-none items-center justify-center border-0 bg-transparent">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#a6a6a6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 11h-6" /></svg>
              </button>
            </div>
          );
        })}
        {!f.isPending && f.shown.length === 0 && (
          <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">{f.q ? "No friends match that name." : "No friends yet. Search for members you train with."}</p>
        )}
      </div>
      {f.q.length >= 2 && (
        <div className="flex flex-col gap-2.5">
          <SectionLabel>Other members</SectionLabel>
          {f.found.map((p) => {
            const req = f.sentIds.has(p.id);
            return (
              <div key={p.id} className="flex items-center gap-3 border-b border-portal-line py-2.5">
                <Ring p={p} size={40} />
                <button type="button" onClick={() => navigate(memberProfilePath(p.id))} className="flex min-w-0 flex-1 flex-col border-0 bg-transparent p-0 text-left">
                  <span className="truncate text-[16px] font-semibold text-white">{p.full_name}</span>
                  <span className="text-[13px] text-portal-sub">{sharedBelt(p.belt_rank, p.belt_stripes)}</span>
                </button>
                {req ? <span className="text-[14px] text-portal-sub">Requested</span> : (
                  <PButton tier="secondary" onClick={() => f.add(p)} className="min-h-10 whitespace-nowrap rounded-xl border border-portal-edge bg-transparent px-3 text-[14px] font-semibold text-white">Add friend</PButton>
                )}
              </div>
            );
          })}
          {f.found.length === 0 && <p className="m-0 text-[14px] text-portal-sub">No other members match that name.</p>}
        </div>
      )}
      <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">Friends can see each other’s belt and how often they train.</p>
      <RemoveFriendDialog
        name={removingName}
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        onConfirm={() => { if (removing) void f.remove(removing); setRemoving(null); }}
      />
    </div>
  );
}

export default function Friends() {
  const desktop = useIsPortalDesktop();
  const { activeMember } = useMemberContext();
  const f = useFriendsPage();
  const isChild = activeMember?.relation === "child";
  if (isChild) return <Navigate to={PORTAL_PATHS.profile} replace />;
  if (loadFailed(f.queries))
    return <PortalLoadFailed title="Couldn't load your friends" safety={LOAD_SAFETY.friends} page="Friends" queries={f.queries} />;
  return desktop ? <DesktopFriends f={f} /> : <MobileFriends f={f} />;
}
