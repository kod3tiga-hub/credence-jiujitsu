import { ReactNode } from "react";
import { StatBar } from "@/components/admin/StatBar";
import type { StatItem } from "@/components/admin/StatBar";

type MembersKpi = {
  allTimeMembers: number;
  newMembersFiltered: number;
  activeMembersNow: number;
  inactiveExpiredMembers: number;
};

type MembersKpiTrends = {
  newMembersTrend?: ReactNode;
  activeTrend?: ReactNode;
};

export default function MembersKpiCards({
  kpis,
  trends,
  expiringSoon,
  expiringWindow = 7,
  extraStats = [],
}: {
  kpis: MembersKpi;
  trends?: MembersKpiTrends;
  expiringSoon?: number;
  expiringWindow?: number;
  extraStats?: StatItem[];
}) {
  const stats: StatItem[] = [
    { label: "ALL-TIME MEMBERS",   value: kpis.allTimeMembers.toLocaleString("id-ID")         },
    { label: "NEW THIS PERIOD",    value: kpis.newMembersFiltered.toLocaleString("id-ID"), trend: trends?.newMembersTrend },
    { label: "ACTIVE NOW",         value: kpis.activeMembersNow.toLocaleString("id-ID"),       tone: "success", trend: trends?.activeTrend },
    { label: "INACTIVE / EXPIRED", value: kpis.inactiveExpiredMembers.toLocaleString("id-ID"), tone: "error" },
  ];

  if (expiringSoon !== undefined) {
    stats.push({
      label: "EXPIRING SOON",
      value: expiringSoon.toLocaleString("id-ID"),
      tone: "warning",
      sublabel: `${expiringWindow}d`,
    });
  }
  stats.push(...extraStats);

  return <StatBar stats={stats} />;
}
