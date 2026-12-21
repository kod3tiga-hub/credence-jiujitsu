import { useState } from "react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { useMemberTraining } from "@/hooks/useMemberPortal";
import { useFeaturedNews, useMyCompetitionEntries } from "@/hooks/usePortalNews";
import { useMemberContext } from "@/contexts/MemberContext";
import type { Achievement } from "@/services/portal/memberTraining";
import { RESULT_COLOR } from "@/services/portal/portalNews";
import { PageTitle, PButton, PortalLoading, RowChevron, SECONDARY_BTN } from "@/components/portal/PortalUI";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import { PortalNewsCard, type NewsBackState } from "@/components/portal/NewsParts";
import { AddCompetitionFlow } from "@/components/portal/CompetingDialogs";
import { RecoveryBox } from "@/components/shared/RecoveryBox";
import { loadFailed, refetchFailed } from "@/lib/recoveryHelp";
import { todayJakartaYmd } from "@/lib/format";
import { dayRangeLabel, itemCard, portalNewsPath } from "@/lib/newsPublic";
import { competitionHistory, medalTally, medalTallyLine, ownResultLine } from "@/lib/competing";

/**
 * Achievements: milestones derived from checked-in classes, weekly streaks and recorded belt
 * promotions - see `deriveAchievements`. Below them: the selected person's confirmed competition
 * history and the news that features them - a guardian switched to a child sees the child's.
 */

const TickIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M20 6 9 17l-5-5" /></svg>
);
const LockIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#a6a6a6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
);

function DesktopCard({ a, total }: { a: Achievement; total: number }) {
  const hasBar = !a.earned && !!a.target && a.target > 1;
  return (
    <div
      className="flex flex-col gap-2.5 rounded-xl border p-5"
      style={{ borderColor: a.earned ? "rgba(141,176,151,.3)" : "#262626", background: a.earned ? "rgba(141,176,151,.05)" : "#0f0f0f" }}
    >
      <span className="text-[17px] font-semibold" style={{ color: a.earned ? "#ffffff" : "#d9d9d9" }}>{a.name}</span>
      <span className="text-[14px] leading-[1.5] text-portal-sub">{a.sub}</span>
      {hasBar && (
        <div className="flex flex-col gap-1.5">
          <div className="h-1.5 overflow-hidden rounded-full bg-portal-line">
            <div className="h-full bg-portal-sage" style={{ width: `${Math.min(100, Math.round((total / a.target!) * 100))}%` }} />
          </div>
          <span className="text-[13px] text-portal-soft">{total} of {a.target} classes</span>
        </div>
      )}
    </div>
  );
}

function MobileRow({ a }: { a: Achievement }) {
  return (
    <div className="flex items-center gap-3 border-b border-portal-line px-0.5 py-3">
      <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-portal-chip">{a.earned ? <TickIcon /> : <LockIcon />}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[16px] font-bold" style={{ color: a.earned ? "#ffffff" : "#a6a6a6" }}>{a.name}</span>
        <span className="truncate text-[14px] text-portal-sub">{a.sub}</span>
      </div>
    </div>
  );
}

const BACK: NewsBackState = { backLabel: "Achievements", backTo: "/user/progress/achievements" };

/** Competitions (confirmed entries; a result once the academy confirms it) and the items tagging this person. */
function CompetitionAchievements({ desktop, isChild, firstName }: { desktop: boolean; isChild: boolean; firstName: string }) {
  const { activeMemberId } = useMemberContext();
  const entriesQ = useMyCompetitionEntries();
  const featuredQ = useFeaturedNews(activeMemberId);
  const [adding, setAdding] = useState(false);
  const all = entriesQ.data ?? [];
  const history = competitionHistory(all, activeMemberId);
  const waiting = all.filter((e) => e.member_id === activeMemberId && e.status === "waiting").length;
  const tally = medalTallyLine(medalTally(history));
  const today = todayJakartaYmd();
  const featured = (featuredQ.data ?? []).map((item) => itemCard(item, today, portalNewsPath));
  const heading = cn("m-0 text-[13px] font-bold uppercase tracking-[.06em]", desktop ? "text-portal-sub" : "text-portal-sage");
  const queries = [entriesQ, featuredQ];

  if (loadFailed(queries))
    return (
      <RecoveryBox surface="portal" title="Couldn't load competitions" safety={LOAD_SAFETY.competitions}
        help={{ problem: "I couldn't load my competitions in the app", page: "Achievements" }} onRetry={() => refetchFailed(...queries)} />
    );
  if (entriesQ.isPending || (!!activeMemberId && featuredQ.isPending)) return <PortalLoading />;

  return (
    <>
      <section className="flex flex-col gap-3" data-achievements-competitions="">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className={heading}>Competitions{history.length ? ` · ${history.length}` : ""}</h2>
          {tally && <span className="text-[14px] text-portal-soft">{tally}</span>}
        </div>
        {history.length === 0 ? (
          <p className="m-0 text-[15px] leading-[1.5] text-portal-sub">
            {isChild ? `No competitions confirmed for ${firstName} yet.` : "No competitions confirmed yet."} Competed somewhere? Add it and the academy confirms it.
          </p>
        ) : (
          <div className="flex flex-col rounded-xl border border-portal-line bg-portal-card px-4">
            {history.map((e) => {
              const line = ownResultLine(e);
              const medal = e.result && e.result_status === "confirmed" ? RESULT_COLOR[e.result] : undefined;
              return (
                <Link key={e.entry_id} to={`/user/news/competition/${e.competition_id}`} state={BACK} className="flex min-h-[64px] items-center gap-3 border-b border-portal-line py-2.5 text-white no-underline last:border-b-0 hover:text-white">
                  <span aria-hidden className={cn("h-3 w-3 flex-none rounded-full", !medal && "border border-portal-edge")} style={medal ? { background: medal } : undefined} />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-[16px] font-semibold">{e.competition_name}</span>
                    <span className="text-[14px] text-portal-sub">{[dayRangeLabel(e.starts_on, e.ends_on), e.division_label].filter(Boolean).join(" · ")}</span>
                    {line && <span className="text-[14px] text-portal-soft">{line}</span>}
                  </span>
                  <RowChevron />
                </Link>
              );
            })}
          </div>
        )}
        {waiting > 0 && <span className="text-[14px] text-portal-sub">{waiting} {waiting === 1 ? "entry is" : "entries are"} waiting for the academy to confirm.</span>}
        <PButton tier="secondary" onClick={() => setAdding(true)} className={cn(SECONDARY_BTN, "min-h-12 px-5 text-[15px]", desktop ? "self-start" : "w-full")}>Add a competition</PButton>
      </section>
      {featured.length > 0 && (
        <section className="flex flex-col gap-3" data-achievements-featured="">
          <h2 className={heading}>Featured in · {featured.length}</h2>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:[grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]">
            {featured.map((c) => <PortalNewsCard key={c.key} card={c} back={BACK} />)}
          </div>
        </section>
      )}
      <AddCompetitionFlow open={adding} onOpenChange={setAdding} desktop={desktop} />
    </>
  );
}

export default function Achievements() {
  const desktop = useIsPortalDesktop();
  const t = useMemberTraining();
  if (loadFailed(t.queries))
    return <PortalLoadFailed title="Couldn't load your achievements" safety={LOAD_SAFETY.training} page="Achievements" queries={t.queries} />;
  if (t.isPending) return <PortalPageLoading />;
  const earned = t.achievements.filter((a) => a.earned);
  const locked = t.achievements.filter((a) => !a.earned);
  const total = t.stats?.total ?? 0;

  if (desktop)
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-1.5">
          <PageTitle desktop>Achievements</PageTitle>
          <span className="text-[15px] text-portal-sub">{earned.length} of {t.achievements.length} earned</span>
        </div>
        {[["Earned", earned], ["Up next", locked]].map(([title, items]) => (
          (items as Achievement[]).length > 0 && (
            <section key={title as string} className="flex flex-col gap-3.5">
              <h2 className="m-0 text-[13px] font-bold uppercase tracking-[.06em] text-portal-sub">{title as string} · {(items as Achievement[]).length}</h2>
              <div className="grid gap-3.5" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(240px,1fr))" }}>
                {(items as Achievement[]).map((a) => <DesktopCard key={a.name} a={a} total={total} />)}
              </div>
            </section>
          )
        ))}
        <CompetitionAchievements desktop isChild={t.member.isChild} firstName={t.member.firstName} />
      </div>
    );

  return (
    <div className="flex flex-col gap-5">
      <PageTitle desktop={false}>{t.member.isChild ? `${t.member.firstName}’s Achievements` : "My Achievements"}</PageTitle>
      <div className="flex flex-col gap-2.5">
        <div className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-sage">Earned</div>
        {earned.slice().reverse().map((a) => <MobileRow key={a.name} a={a} />)}
        {earned.length === 0 && <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">Nothing earned yet. Your first class unlocks the first one.</p>}
      </div>
      <div className="flex flex-col gap-2.5">
        <div className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-sage">Locked</div>
        {locked.map((a) => <MobileRow key={a.name} a={a} />)}
      </div>
      <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">Achievements count only classes you checked in to.</p>
      <CompetitionAchievements desktop={false} isChild={t.member.isChild} firstName={t.member.firstName} />
    </div>
  );
}
