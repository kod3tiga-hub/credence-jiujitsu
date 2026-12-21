import { useState } from "react";
import { isOffline, offlineMessage } from "@/lib/offline";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuthContext } from "@/contexts/AuthContext";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { useFriendshipWith, useInvalidateFriendships, type FriendProfile } from "@/hooks/useMemberFriendships";
import { useFriendTraining } from "@/hooks/usePortalProfile";
import { deriveStats, friendBookings } from "@/services/portal/memberTraining";
import { todayJakartaYmd } from "@/lib/format";
import { dayMonthYear, monthYear } from "@/lib/portalFormat";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { beltRingColor, beltSwatchStyle, firstNameOf, initialsOf, sharedBelt } from "@/components/portal/portalTheme";
import { PageTitle, BeltStrip, Kicker, PButton, PortalAvatar, PRIMARY_BTN, SECONDARY_BTN } from "@/components/portal/PortalUI";
import { PORTAL_PATHS } from "@/components/portal/portalRoutes";
import { ProfileCard, ProfileLayout } from "@/components/portal/ProfileLayout";
import { RemoveFriendDialog } from "@/components/portal/ProfileDialogs";
import { MonthBars } from "@/pages/user/Progress";

/**
 * Another member's profile - from Friends, member search, or "Who's booked" on the Book page. What
 * shows follows the member's privacy settings (`get_profile_visibility`): photo and belt, training
 * stats (classes per month, what they train) and recent classes each to friends, all members or
 * only them; training comes from `get_friend_training`, which applies the same rule. A member who
 * turned friend requests off cannot be sent one. A coach (flagged by the Book page, from
 * `get_class_bookers`) is shown as a coach and cannot be added as a friend.
 */

interface LinkState {
  backLabel?: string;
  backTo?: string;
  cls?: string;
  isCoach?: boolean;
}

function useMemberProfile(id: string | undefined) {
  return useQuery({
    queryKey: ["member-friendships", "profile", id],
    enabled: !!id,
    staleTime: 60_000,
    queryFn: async (): Promise<FriendProfile & { created_at: string | null } | null> => {
      const { data, error } = await supabase.rpc("get_public_profiles", { p_ids: [id!] });
      if (error) throw error;
      return ((data as any[])?.[0] ?? null) as (FriendProfile & { created_at: string | null }) | null;
    },
  });
}

interface Visibility {
  is_friend: boolean;
  photo: boolean;
  belt: boolean;
  stats: boolean;
  history: boolean;
  achievements: boolean;
  accepts_requests: boolean;
}

function useVisibility(id: string | undefined) {
  return useQuery({
    queryKey: ["member-friendships", "visibility", id],
    enabled: !!id,
    staleTime: 30_000,
    queryFn: async (): Promise<Visibility | null> => {
      const { data, error } = await supabase.rpc("get_profile_visibility", { p_user_id: id! });
      if (error) throw error;
      return ((data as Visibility[]) || [])[0] ?? null;
    },
  });
}

function useFriendActions(id: string, name: string) {
  const { user } = useAuthContext();
  const refresh = useInvalidateFriendships();
  const { data: link } = useFriendshipWith(id);
  const add = async () => {
    if (!user) return;
    if (isOffline()) return void toast({ title: "Error", description: offlineMessage("friend request"), variant: "destructive" });
    const { error } = await supabase.from("friendships").insert({ requester_id: user.id, addressee_id: id, status: "pending" });
    if (error && error.code !== "23505")
      return toast({
        title: "Error",
        description: /not accepting friend requests/i.test(error.message) ? `${firstNameOf(name)} isn’t accepting friend requests.` : "Unable to send friend request. Please try again.",
        variant: "destructive",
      });
    toast({ title: `Friend request sent to ${firstNameOf(name)}.` });
    void refresh();
  };
  const accept = async () => {
    if (!link) return;
    if (isOffline()) return void toast({ title: "Error", description: offlineMessage("reply"), variant: "destructive" });
    const { error } = await supabase.from("friendships").update({ status: "accepted", updated_at: new Date().toISOString() }).eq("id", link.id);
    if (error) return toast({ title: "Error", description: "Unable to accept the request.", variant: "destructive" });
    toast({ title: `${firstNameOf(name)} is now your friend.` });
    void refresh();
  };
  const remove = async () => {
    if (!link) return;
    if (isOffline()) return void toast({ title: "Error", description: offlineMessage("change"), variant: "destructive" });
    const { error } = await supabase.from("friendships").delete().eq("id", link.id);
    if (error) return toast({ title: "Error", description: "Unable to remove this friend.", variant: "destructive" });
    toast({ title: `${firstNameOf(name)} removed from friends.` });
    void refresh();
  };
  const isFriend = link?.status === "accepted";
  const sent = link?.status === "pending" && link.isRequester;
  const incoming = link?.status === "pending" && !link.isRequester;
  return { isFriend, sent, incoming, add, accept, remove };
}

function useTraining(id: string, enabled: boolean) {
  const trainingQ = useFriendTraining(enabled ? [id] : []);
  const { data } = trainingQ;
  const rows = data?.get(id) ?? [];
  const today = todayJakartaYmd();
  const stats = deriveStats(friendBookings(rows), today);
  const recent = rows.slice().sort((a, b) => (a.booking_date < b.booking_date ? 1 : -1)).slice(0, 4);
  // For `loadFailed()`: without it the page reads "No classes attended yet".
  return { stats, recent, queries: [trainingQ] };
}

const sinceLine = (created: string | null) => (created ? `Member since ${monthYear(created.slice(0, 10))}` : "Member");

export default function PublicProfile() {
  const { id } = useParams();
  const { user } = useAuthContext();
  const desktop = useIsPortalDesktop();
  const location = useLocation();
  const state = (location.state || {}) as LinkState;
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const profileQ = useMemberProfile(id);
  const { data: p, isPending } = profileQ;
  const name = p?.full_name ?? "Member";
  const actions = useFriendActions(id ?? "", name);
  const visibilityQ = useVisibility(id);
  const { data: vis } = visibilityQ;
  const canSeeTraining = !!vis && (vis.stats || vis.history);
  const training = useTraining(id ?? "", canSeeTraining);
  const [removeOpen, setRemoveOpen] = useState(false);

  if (id && id === user?.id) return <Navigate to={PORTAL_PATHS.profile} replace />;
  // Without these the page would say "This member's profile is private" - not what happened.
  const queries = [profileQ, visibilityQ, training.queries];
  if (loadFailed(queries))
    return <PortalLoadFailed title="Couldn't load this profile" safety={LOAD_SAFETY.friends} page="Member profile" queries={queries} />;
  if (isPending) return <PortalPageLoading />;
  if (!p)
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-portal-edge bg-portal-card p-6">
        <span className="text-[18px] font-bold text-white">Profile not available</span>
        <span className="text-[15px] text-portal-sub">This member’s profile is private.</span>
      </div>
    );

  const coach = !!state.isCoach;
  const shown: Visibility = vis ?? { is_friend: actions.isFriend, photo: true, belt: true, stats: false, history: false, achievements: false, accepts_requests: true };
  const props = { p, name, coach, cls: state.cls ?? "", actions, training, vis: shown, openRemove: () => setRemoveOpen(true) };
  const view = desktop
    ? <ProfileLayout section="friends"><DesktopView {...props} /></ProfileLayout>
    : params.get("view") === "progress" && canSeeTraining
      ? <FriendProgress p={p} name={name} training={training} vis={shown} />
      : <MobileView {...props} onProgress={() => navigate(`${location.pathname}?view=progress`, { state: { backLabel: "Profile", backTo: location.pathname } })} />;

  return (
    <>
      {view}
      <RemoveFriendDialog name={name} open={removeOpen} onOpenChange={setRemoveOpen} onConfirm={() => { void actions.remove(); setRemoveOpen(false); }} />
    </>
  );
}

type ViewProps = {
  p: FriendProfile & { created_at: string | null };
  name: string;
  coach: boolean;
  cls: string;
  actions: ReturnType<typeof useFriendActions>;
  training: ReturnType<typeof useTraining>;
  vis: Visibility;
  openRemove: () => void;
};

function DesktopView({ p, name, coach, cls, actions, training, vis, openRemove }: ViewProps) {
  const navigate = useNavigate();
  const s = training.stats;
  const max = Math.max(1, ...s.months.map((m) => m.count));
  const mixTotal = Math.max(1, s.mix.reduce((a, b) => a + b.count, 0));
  return (
    <div className="flex flex-col gap-5">
      <button type="button" onClick={() => navigate(PORTAL_PATHS.friends)} className="flex min-h-9 items-center gap-1 self-start border-0 bg-transparent p-0 text-[15px] font-bold text-portal-sage">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m15 18-6-6 6-6" /></svg>Friends
      </button>
      <div className="flex items-center gap-[18px]">
        <PortalAvatar photo={p.profile_photo_url} name={name} size={64} ring={beltRingColor(p.belt_rank)} ringWidth={4} fontSize={22} />
        <span className="flex flex-col gap-1">
          <span className="text-[30px] font-bold">{name}</span>
          <span className="text-[15px] text-portal-sub">{[coach ? "Coach" : "", sharedBelt(p.belt_rank, p.belt_stripes), sinceLine(p.created_at)].filter(Boolean).join(" · ")}</span>
        </span>
      </div>
      {cls && <p className="m-0 text-[15px] text-portal-soft">{coach ? "Teaching" : "Booked in"} {cls}</p>}
      {(vis.stats || vis.history) && (
        <div className="grid gap-5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))]">
          {vis.stats && (
            <ProfileCard className="gap-3">
              <span className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-sub">Classes per month</span>
              <div className="grid h-[180px] grid-cols-6 items-end gap-3">
                {s.months.map((m, i) => (
                  <div key={m.ym} className="flex h-full flex-col justify-end gap-1.5">
                    <span className="text-center text-[13px] font-semibold">{m.count}</span>
                    <span className="min-h-1 rounded-[6px_6px_2px_2px]" style={{ height: `${Math.round((m.count / max) * 100)}%`, background: i === 5 ? "#8db097" : "rgba(141,176,151,.35)" }} />
                    <span className="text-center text-[12px] text-portal-sub">{m.label}</span>
                  </div>
                ))}
              </div>
            </ProfileCard>
          )}
          {vis.stats && (
            <ProfileCard className="gap-3">
              <span className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-sub">What they train</span>
              {s.mix.slice(0, 4).map((x) => {
                const pct = `${Math.round((x.count / mixTotal) * 100)}%`;
                return (
                  <div key={x.name} className="flex flex-col gap-1.5">
                    <div className="flex justify-between text-[15px]"><span>{x.name}</span><span className="text-portal-sub">{pct}</span></div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-portal-line"><div className="h-full bg-portal-sage" style={{ width: pct }} /></div>
                  </div>
                );
              })}
              {s.mix.length === 0 && <span className="text-[15px] text-portal-sub">No classes attended yet.</span>}
              <span className="mt-1 text-[15px] text-portal-soft">{s.total} {s.total === 1 ? "class" : "classes"} all time</span>
            </ProfileCard>
          )}
          {vis.history && (
            <ProfileCard className="gap-1">
              <span className="mb-2 text-[13px] font-bold uppercase tracking-[.06em] text-portal-sub">Recent training</span>
              {training.recent.map((r, i) => (
                <div key={i} className="flex items-center justify-between gap-3 border-t border-portal-line py-3">
                  <span className="text-[15px] font-semibold">{r.class_name}</span>
                  <span className="whitespace-nowrap text-[14px] text-portal-sub">{dayMonthYear(r.booking_date)}</span>
                </div>
              ))}
              {training.recent.length === 0 && <span className="text-[15px] text-portal-sub">No classes attended yet.</span>}
            </ProfileCard>
          )}
        </div>
      )}
      {actions.isFriend ? (
        <PButton tier="ghost" onClick={openRemove} className="min-h-10 self-start border-0 bg-transparent p-0 text-[15px] font-semibold text-portal-red">Remove friend</PButton>
      ) : (
        <FriendButtons coach={coach} name={name} actions={actions} accepts={vis.accepts_requests} desktop />
      )}
    </div>
  );
}

function FriendButtons({ coach, name, actions, accepts, desktop }: { coach: boolean; name: string; actions: ViewProps["actions"]; accepts: boolean; desktop: boolean }) {
  const first = firstNameOf(name);
  const wide = desktop ? "self-start px-6" : "w-full";
  if (coach) return <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">Coaches award belts and stripes. Ask at the front desk to book a private lesson.</p>;
  if (actions.incoming)
    return (
      <div className="flex flex-col gap-2">
        <PButton tier="primary" onClick={actions.accept} className={cn(PRIMARY_BTN, "min-h-[52px] text-[17px]", wide)}>Accept friend request</PButton>
        <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">{first} wants to be your friend.</p>
      </div>
    );
  if (actions.sent)
    return (
      <div className="flex flex-col gap-2">
        <button type="button" disabled className={cn("min-h-[52px] cursor-default whitespace-nowrap rounded-xl border border-portal-edge bg-portal-card text-[16px] font-bold text-white opacity-50", wide)}>Request sent</button>
        <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">{first} needs to accept before you can see their training progress.</p>
      </div>
    );
  if (!accepts) return <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">{first} isn’t accepting friend requests.</p>;
  return (
    <div className="flex flex-col gap-2">
      <PButton tier="primary" onClick={actions.add} className={cn(PRIMARY_BTN, "min-h-[52px] text-[17px]", wide)}>Add Friend</PButton>
      <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">Training progress is visible to friends only.</p>
    </div>
  );
}

function MobileView({ p, name, coach, cls, actions, vis, openRemove, onProgress }: ViewProps & { onProgress: () => void }) {
  const first = firstNameOf(name);
  const belt = <BeltStrip belt={p.belt_rank} stripes={p.belt_stripes ?? 0} label={sharedBelt(p.belt_rank, p.belt_stripes)} bleed />;
  const cover = (h: number) => (
    <div className="relative -mx-6 -mt-6 overflow-hidden bg-[linear-gradient(160deg,#2a2a2a_0%,#141414_55%,#0a0a0a_100%)]" style={{ height: h }}>
      {p.profile_photo_url && <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${p.profile_photo_url})` }} />}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(10,10,10,0)_30%,rgba(10,10,10,.78)_72%,#0a0a0a_100%)]" />
      {!p.profile_photo_url && <span className="pointer-events-none absolute left-1/2 top-[38%] -translate-x-1/2 -translate-y-1/2 text-[64px] font-extrabold text-portal-edge">{initialsOf(name)}</span>}
      {coach ? (
        <div className="absolute bottom-[18px] left-6 right-6 flex flex-col gap-1.5">
          <span className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-sage">Coach · Credence Jiu Jitsu</span>
          <span data-portal-title="" className="text-[40px] font-extrabold leading-none text-white [text-wrap:balance]">{first}</span>
          <span className="text-[15px] text-portal-soft">{sharedBelt(p.belt_rank, p.belt_stripes)}</span>
        </div>
      ) : (
        <div className="absolute bottom-4 left-6 right-6 flex flex-col gap-2">
          <span data-portal-title="" className="text-[34px] font-bold leading-[1.05] text-white [text-wrap:balance]">{name}</span>
          <div className="flex flex-wrap gap-1.5">
            {actions.isFriend ? (
              <span className="flex flex-none items-center gap-1 whitespace-nowrap rounded-md border border-white/35 bg-white/[.08] px-2 py-0.5 text-[12px] font-medium text-white">Friend</span>
            ) : (
              <span className="flex-none whitespace-nowrap rounded-md border border-portal-edge bg-portal-chip px-2 py-0.5 text-[12px] font-medium text-portal-sub">Member</span>
            )}
          </div>
        </div>
      )}
    </div>
  );

  if (coach)
    return (
      <div className="flex flex-col gap-6 animate-portal-in">
        {cover(420)}
        <div className="-mt-3">{belt}</div>
        {cls && (
          <div className="flex flex-col gap-0.5 border-y border-portal-line px-0.5 py-3.5">
            <span className="text-[16px] text-portal-sub">Teaching your class</span>
            <span className="text-[16px] font-bold text-white">{cls}</span>
          </div>
        )}
        <FriendButtons coach name={name} actions={actions} accepts desktop={false} />
      </div>
    );

  return (
    <div className="flex flex-col gap-6 animate-portal-in">
      {cover(300)}
      {vis.belt && p.belt_rank ? (
        <div className="-mt-2 flex flex-col gap-2.5">
          {belt}
          <span className="text-[16px] font-semibold text-white">{sharedBelt(p.belt_rank, p.belt_stripes)}</span>
        </div>
      ) : (
        <span className="-mt-2 text-[15px] text-portal-sub">Belt hidden</span>
      )}
      <div className="flex flex-col border-y border-portal-line">
        <div className="flex items-center justify-between gap-3 px-0.5 py-3.5">
          <span className="text-[16px] text-portal-sub">At the academy</span>
          <span className="text-right text-[16px] font-bold text-white">{p.created_at ? `Since ${monthYear(p.created_at.slice(0, 10))}` : "—"}</span>
        </div>
        {cls && (
          <div className="flex flex-col gap-0.5 border-t border-portal-line px-0.5 py-3.5">
            <span className="text-[16px] text-portal-sub">Booked in the same class</span>
            <span className="text-[16px] font-bold text-white">{cls}</span>
          </div>
        )}
      </div>
      {(vis.stats || vis.history) && (
        <div className="flex flex-col gap-2">
          <PButton tier="primary" onClick={onProgress} className={cn(PRIMARY_BTN, "min-h-[52px] w-full text-[17px]")}>View training progress</PButton>
          <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">{actions.isFriend ? `You are friends, so you can see what ${first} shares.` : `${first} shares their training with all members.`}</p>
        </div>
      )}
      {actions.isFriend ? (
        <PButton tier="secondary" onClick={openRemove} className={cn(SECONDARY_BTN, "min-h-12 w-full text-[16px] text-portal-red")}>Remove friend</PButton>
      ) : (
        <FriendButtons coach={false} name={name} actions={actions} accepts={vis.accepts_requests} desktop={false} />
      )}
    </div>
  );
}

function FriendProgress({ p, name, training, vis }: { p: FriendProfile; name: string; training: ViewProps["training"]; vis: Visibility }) {
  const first = firstNameOf(name);
  const s = training.stats;
  const maxMix = Math.max(1, s.mix[0]?.count ?? 1);
  const stripes = Math.min(4, p.belt_stripes ?? 0);
  return (
    <div className="flex flex-col gap-6 animate-portal-in">
      <div>
        <PageTitle desktop={false}>{first}’s Progress</PageTitle>
        <p className="m-0 mt-1.5 text-[16px] leading-[1.5] text-portal-sub">You are viewing {first}’s training. This page is read-only.</p>
      </div>
      {vis.belt && p.belt_rank && <div className="flex flex-col gap-3 rounded-xl border border-portal-edge bg-portal-card p-4">
        <Kicker>Belt progress</Kicker>
        <div className="flex items-center gap-3">
          <span className="h-4 w-10 flex-none rounded-full" style={beltSwatchStyle(p.belt_rank)} />
          <span className="text-[20px] font-bold text-white">{sharedBelt(p.belt_rank, p.belt_stripes)}</span>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-3 rounded border border-portal-edge" style={{ background: i < stripes ? "#ffffff" : "#262626" }} />)}
        </div>
        <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">{stripes} of 4 stripes. Stripes and belts are awarded by the coaches.</p>
      </div>}
      {vis.stats && <div className="flex flex-col gap-3 border-t border-portal-line px-0.5 pt-4">
        <Kicker>Last six months</Kicker>
        <MonthBars months={s.months} />
        <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">{s.total} {s.total === 1 ? "class" : "classes"} all time.</p>
      </div>}
      {vis.stats && <div className="flex flex-col gap-3 border-t border-portal-line px-0.5 pt-4">
        <Kicker>What {first} trains</Kicker>
        {s.mix.map((c) => (
          <div key={c.name} className="flex flex-col gap-1.5">
            <div className="flex justify-between gap-3"><span className="text-[16px] font-semibold text-white">{c.name}</span><span className="text-[14px] text-portal-sub">{c.count} {c.count === 1 ? "class" : "classes"}</span></div>
            <div className="h-1.5 overflow-hidden rounded-full bg-portal-line"><div className="h-full rounded-full bg-portal-sage" style={{ width: `${(c.count / maxMix) * 100}%` }} /></div>
          </div>
        ))}
        {s.mix.length === 0 && <p className="m-0 text-[15px] text-portal-sub">No classes attended yet.</p>}
      </div>}
      {vis.history && training.recent.length > 0 && (
        <div className="flex flex-col gap-1 border-t border-portal-line px-0.5 pt-4">
          <Kicker>Recent training</Kicker>
          {training.recent.map((r, i) => (
            <div key={i} className="flex items-center justify-between gap-3 border-b border-portal-line py-3">
              <span className="text-[16px] font-semibold text-white">{r.class_name}</span>
              <span className="whitespace-nowrap text-[14px] text-portal-sub">{dayMonthYear(r.booking_date)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
