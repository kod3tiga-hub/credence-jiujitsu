import { useState } from "react";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { useNavigate } from "react-router-dom";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { useAuthContext } from "@/contexts/AuthContext";
import { useMemberNotifications, useSetNotificationRead, type MemberNotification } from "@/hooks/useMemberNotifications";
import { isImportantNotification, notificationTag } from "@/services/portal/notificationKind";
import { NOTIFICATION_RETENTION_DAYS, resolveNotificationLink } from "@/lib/notificationLinks";
import { notificationGroup, notificationTime } from "@/lib/portalFormat";
import { ExitFade } from "@/components/portal/PortalMotion";
import { RowChevron, PageTitle } from "@/components/portal/PortalUI";
import { NotificationIcon } from "@/components/portal/NotificationIcon";

/**
 * Notifications. Desktop filters All / Unread / Important; the phone filters by day (All / Today /
 * Yesterday / Earlier). Both group the list by day, mark a row read when it is opened and follow
 * its link. "Important" is the tagged updates - booking changes and payment results
 * (notificationKind.ts). Nothing is ever deleted here; the 14-day purge does that.
 */

const GROUPS = ["Today", "Yesterday", "Earlier"] as const;
type DeskTab = "all" | "unread" | "important";
type DayTab = "All" | (typeof GROUPS)[number];

function useOpen() {
  const navigate = useNavigate();
  const setRead = useSetNotificationRead();
  return (n: MemberNotification) => {
    if (!n.is_read) setRead.mutate({ id: n.id, isRead: true });
    navigate(resolveNotificationLink(n, "member"));
  };
}

export default function Notifications() {
  const desktop = useIsPortalDesktop();
  const { isCoach } = useAuthContext();
  const notificationsQ = useMemberNotifications();
  const { data: all = [], isPending } = notificationsQ;
  const setRead = useSetNotificationRead();
  const open = useOpen();
  const [tab, setTab] = useState<DeskTab>("all");
  const [day, setDay] = useState<DayTab>("All");
  const unread = all.filter((n) => !n.is_read).length;
  const markAll = () => setRead.mutate({ id: "all", isRead: true });

  if (loadFailed(notificationsQ))
    return <PortalLoadFailed title="Couldn't load your notifications" safety={LOAD_SAFETY.notifications} page="Notifications" queries={[notificationsQ]} />;
  if (isPending) return <PortalPageLoading />;

  // The coach app lists notifications plainly: no tabs, no tags.
  if (isCoach && !desktop)
    return (
      <div className="flex flex-col animate-portal-in">
        <PageTitle desktop={false} className="mb-3">Notifications</PageTitle>
        {all.map((n) => (
          <button key={n.id} type="button" onClick={() => open(n)} className="flex w-full items-start gap-2.5 border-0 border-b border-portal-line bg-transparent py-4 text-left">
            <ExitFade>{!n.is_read && <span className="mt-[7px] h-2.5 w-2.5 flex-none rounded-full bg-portal-sage" />}</ExitFade>
            <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
              <span className="text-[16px] font-semibold text-white">{n.title}</span>
              <span className="text-[14px] leading-[1.5] text-portal-sub">{n.message}</span>
              <span className="whitespace-nowrap text-[13px] text-portal-dim">{notificationTime(n.created_at)}</span>
            </div>
            <RowChevron className="mt-1" />
          </button>
        ))}
        {all.length === 0 && <p className="m-0 py-4 text-[16px] text-portal-sub">Nothing to read.</p>}
      </div>
    );

  if (desktop) {
    const list = all.filter((n) => (tab === "unread" ? !n.is_read : tab === "important" ? isImportantNotification(n) : true));
    const groups = GROUPS.map((g) => ({ title: g, items: list.filter((n) => notificationGroup(n.created_at) === g) })).filter((g) => g.items.length);
    return (
      <div className="flex max-w-[860px] flex-col gap-6 animate-portal-in">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <PageTitle desktop>Notifications</PageTitle>
          <div className="flex items-center gap-2.5">
            <div role="tablist" className="flex rounded-xl border border-portal-line bg-portal-card p-1">
              {([["all", "All"], ["unread", "Unread"], ["important", "Important"]] as const).map(([k, label]) => {
                const on = tab === k;
                return (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => setTab(k)}
                    className="min-h-9 whitespace-nowrap rounded-[10px] border-0 px-4 text-[14px] font-semibold"
                    style={{ background: on ? "#8db097" : "transparent", color: on ? "#0a0a0a" : "#d9d9d9" }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={markAll} disabled={unread === 0} className="min-h-11 whitespace-nowrap border-0 bg-transparent px-3.5 text-[14px] font-bold text-portal-sage disabled:opacity-50">
              Mark all read
            </button>
          </div>
        </div>
        {groups.map((g) => (
          <section key={g.title} className="flex flex-col">
            <h2 className="m-0 mb-2 text-[13px] font-bold uppercase tracking-[.06em] text-portal-sub">{g.title}</h2>
            <div className="overflow-hidden rounded-xl border border-portal-line bg-portal-card">
              {g.items.map((n, i) => {
                const tag = notificationTag(n);
                return (
                  <button
                    key={n.id}
                    type="button"
                    data-tier="ghost"
                    onClick={() => open(n)}
                    className="flex w-full items-start gap-3.5 border-0 px-5 py-4 text-left text-white hover:bg-portal-hover"
                    style={{ background: n.is_read ? "transparent" : "rgba(141,176,151,.04)", borderTop: `1px solid ${i ? "#262626" : "transparent"}` }}
                  >
                    <span className="mt-2 h-2 w-2 flex-none rounded-full" style={{ background: n.is_read ? "transparent" : "#8db097" }} />
                    <NotificationIcon tag={tag} />
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      {tag && <span className="text-[12px] font-bold uppercase tracking-[.06em]" style={{ color: tag.color }}>{tag.tag}</span>}
                      <span className="text-[16px] font-semibold">{n.title}</span>
                      <span className="text-[15px] leading-[1.5] text-portal-sub">{n.message}</span>
                    </span>
                    <span className="flex-none whitespace-nowrap text-[13px] text-portal-dim">{notificationTime(n.created_at)}</span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
        {list.length === 0 && <p className="m-0 rounded-xl border border-portal-line p-6 text-[16px] text-portal-sub">You’re all caught up.</p>}
      </div>
    );
  }

  const groups = GROUPS.filter((g) => day === "All" || day === g)
    .map((g) => ({ label: g, rows: all.filter((n) => notificationGroup(n.created_at) === g) }))
    .filter((g) => g.rows.length);
  const filterEmpty = all.length > 0 && day !== "All" && groups.length === 0;

  return (
    <div className="flex flex-col gap-5 animate-portal-in">
      <div className="flex items-end justify-between gap-3">
        {/* The count changes, so it sits under the title, not inside it. */}
        <div className="flex flex-col gap-1">
          <PageTitle desktop={false}>Notifications</PageTitle>
          <span className="text-[14px] text-portal-sub">{unread > 0 ? `${unread} unread` : "All read"}</span>
        </div>
        {unread > 0 && (
          <button type="button" onClick={markAll} className="min-h-11 flex-none whitespace-nowrap border-0 bg-transparent p-0 text-[15px] font-semibold text-portal-sage">Mark all read</button>
        )}
      </div>

      {all.length > 0 ? (
        <>
          <div role="tablist" className="-mt-3 flex gap-5 border-b border-portal-line">
            {(["All", ...GROUPS] as DayTab[]).map((f) => {
              const on = day === f;
              return (
                <button
                  key={f}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setDay(f)}
                  className="-mb-px min-h-10 flex-none whitespace-nowrap border-0 border-b-2 bg-transparent p-0 text-[15px] font-medium"
                  style={{ borderBottomColor: on ? "#8db097" : "transparent", color: on ? "#ffffff" : "#a6a6a6" }}
                >
                  {f}
                </button>
              );
            })}
          </div>
          {filterEmpty && (
            <div className="flex flex-col items-start gap-3 rounded-xl border border-portal-edge bg-portal-card px-4 py-6">
              <span className="text-[16px] text-portal-sub">No notifications from {day.toLowerCase()}.</span>
              <button type="button" onClick={() => setDay("All")} className="min-h-11 whitespace-nowrap rounded-xl border border-portal-edge bg-transparent px-4 text-[15px] font-bold text-white">Show all</button>
            </div>
          )}
          <div className="flex flex-col gap-5">
            {groups.map((g) => (
              <div key={g.label}>
                <div className="mb-2.5 text-[13px] font-bold uppercase tracking-[.06em] text-portal-sage">{g.label}</div>
                <div className="flex flex-col border-t border-portal-line">
                  {g.rows.map((n) => {
                    const tag = notificationTag(n);
                    return (
                      <div key={n.id} className="flex flex-col gap-2.5 border-b border-portal-line px-0.5 py-3.5">
                        <button type="button" onClick={() => open(n)} className="flex w-full items-start gap-2.5 border-0 bg-transparent p-0 text-left">
                          <ExitFade>{!n.is_read && <span className="mt-[7px] h-2.5 w-2.5 flex-none rounded-full bg-portal-sage" />}</ExitFade>
                          <NotificationIcon tag={tag} />
                          <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
                            {tag && (
                              <span className="mb-[3px] self-start whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-medium" style={{ background: tag.bg, color: tag.color }}>{tag.tag}</span>
                            )}
                            <span className="line-clamp-2 text-[16px] font-semibold text-white">{n.title}</span>
                            <span className="text-[14px] leading-[1.5] text-portal-sub">{n.message}</span>
                            <span className="whitespace-nowrap text-[13px] text-portal-dim">{notificationTime(n.created_at)}</span>
                          </div>
                          <RowChevron className="mt-1" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">Notifications are removed automatically {NOTIFICATION_RETENTION_DAYS} days after they arrive.</p>
        </>
      ) : (
        <div className="flex flex-col items-center gap-3 px-4 py-8">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#a6a6a6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></svg>
          <p className="m-0 text-[16px] font-bold text-white">Nothing to read</p>
          <p className="m-0 text-center text-[14px] leading-[1.5] text-portal-sub">Booking reminders and academy news will appear here.</p>
        </div>
      )}
    </div>
  );
}
