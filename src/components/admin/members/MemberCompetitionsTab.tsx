import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AdminLoadFailed, AdminLoading } from "@/components/admin/AdminLoadState";
import { StatusChip } from "@/components/shared/StatusChip";
import { useAuthContext } from "@/contexts/AuthContext";
import { canAccessAdminPath } from "@/lib/adminAccess";
import { entryStatusMeta, recordSummary, resultMeta } from "@/lib/competitions";
import { formatDate } from "@/lib/format";
import { loadFailed } from "@/lib/recoveryHelp";
import { fetchCompetitionEntries, memberCompetitionsKey } from "@/services/news/competitionAdminService";

/**
 * A person's competition history on their admin profile: every competition,
 * division and result - confirmed ones counted, a waiting claim or result marked as such, a declined
 * claim shown greyed. `memberId` is the `members.id` (an adult's own row, or the child). With the
 * News & Events grant, a competition opens on its athletes.
 */
export function MemberCompetitionsTab({ memberId }: { memberId: string | null }) {
  const { isModerator, managedAdminPermissions } = useAuthContext();
  const canOpenNews = canAccessAdminPath("/admin/news", { isModerator, permissions: managedAdminPermissions });
  const query = useQuery({
    queryKey: memberCompetitionsKey(memberId ?? ""),
    queryFn: () => fetchCompetitionEntries(null, memberId),
    enabled: !!memberId,
    staleTime: 0,
  });

  if (!memberId) return <p className="py-12 text-center text-muted-foreground">No competitions yet</p>;
  if (loadFailed(query)) return <AdminLoadFailed title="Couldn't load the competitions" queries={[query]} />;
  if (query.isPending) return <AdminLoading preset="rows" slow />;

  const rows = query.data ?? [];
  if (rows.length === 0) return <p className="py-12 text-center text-muted-foreground">No competitions yet</p>;
  const s = recordSummary(rows.filter((r) => r.status === "confirmed"));

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {s.competitions} {s.competitions === 1 ? "competition" : "competitions"} · {s.gold} gold · {s.silver} silver · {s.bronze} bronze
      </p>
      <div className="overflow-hidden rounded-xl bg-muted/30">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px]">
            <thead className="bg-muted/50">
              <tr className="border-b border-accent/20">
                <th className="p-3 text-left text-xs font-black">Date</th>
                <th className="p-3 text-left text-xs font-black">Competition</th>
                <th className="p-3 text-left text-xs font-black">Division</th>
                <th className="p-3 text-left text-xs font-black">Result</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const status = entryStatusMeta(r.status);
                const result = resultMeta(r.result, r.result_status);
                return (
                  <tr key={r.entry_id} className={r.status === "declined" ? "border-b border-border/40 opacity-60 last:border-0" : "border-b border-border/40 last:border-0"}>
                    <td className="whitespace-nowrap p-3 text-sm text-muted-foreground">{formatDate(r.starts_on)}</td>
                    <td className="max-w-[260px] p-3">
                      {canOpenNews ? (
                        <Link to={`/admin/news?competition=${r.competition_id}`} className="line-clamp-2 text-sm font-semibold hover:text-accent">
                          {r.competition_name}
                        </Link>
                      ) : (
                        <span className="line-clamp-2 text-sm font-semibold">{r.competition_name}</span>
                      )}
                      {r.city && <p className="text-[11px] text-muted-foreground">{r.city}</p>}
                    </td>
                    <td className="p-3 text-sm text-muted-foreground">{r.division_label}</td>
                    <td className="p-3">
                      <StatusChip tone={r.status === "confirmed" ? result.tone : status.tone}>
                        {r.status === "confirmed" ? result.label : status.label}
                      </StatusChip>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
