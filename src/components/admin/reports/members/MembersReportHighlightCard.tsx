import { StatusChip } from "@/components/shared/StatusChip";
import type { StatusTone } from "@/lib/statusTone";
import { Flame } from "lucide-react";
import { Link } from "react-router-dom";
import BeltAvatar from "@/components/shared/BeltAvatar";
import { useRecordPathResolver } from "@/components/admin/RecordLink";
import { FROM_REPORT_STATE } from "@/lib/recordLinks";

export type HighlightMember = {
  id: string;
  name: string;
  attendance: number;
  beltRank: string;
  beltStripes: number;
  beltLabel: string;
  avatarUrl: string | null;
  planName: string | null;
  statusLabel: string;
  statusTone: StatusTone;
};

type MembersReportHighlightCardProps = {
  mostActive: HighlightMember | null;
  periodLabel: string;
};

export default function MembersReportHighlightCard({
  mostActive,
  periodLabel,
}: MembersReportHighlightCardProps) {
  // The member's page (a real link); a viewer who cannot open it sees the same card, not clickable.
  const path = useRecordPathResolver()(mostActive ? { type: "member", id: mostActive.id } : null);
  return (
    <div data-help="reports-members-highlight" className="bg-card rounded-xl overflow-hidden px-5 py-4">
      <p className="text-[10px] font-semibold tracking-[2.2px] uppercase text-muted-foreground/60 mb-3 flex items-center gap-1.5">
        <Flame className="w-3 h-3 text-red-500 shrink-0" />
        Most Active Member
        <span className="text-muted-foreground/40">· {periodLabel}</span>
      </p>

      {mostActive ? (
        path ? (
          <Link to={path} state={FROM_REPORT_STATE} data-help-private className={CARD_CLS}>
            <HighlightBody member={mostActive} />
          </Link>
        ) : (
          <div data-help-private className={CARD_CLS}>
            <HighlightBody member={mostActive} />
          </div>
        )
      ) : (
        <div className="flex items-center gap-4 py-1">
          <div className="w-[72px] h-[72px] rounded-full bg-white/[0.04] flex items-center justify-center shrink-0">
            <Flame className="w-6 h-6 text-muted-foreground/30" />
          </div>
          <div>
            <p className="text-base font-black text-muted-foreground/70">No attendance yet</p>
            <p className="text-xs text-muted-foreground/50 mt-0.5">
              No members attended a class in this period.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

const CARD_CLS = "group flex items-center gap-4 text-left w-full rounded-lg -mx-1 px-1 py-1 hover:bg-white/[0.03] transition-colors";

/** The most active member: photo, name, attended count, belt, package and status. */
function HighlightBody({ member }: { member: HighlightMember }) {
  return (
    <>
      <BeltAvatar
        imageUrl={member.avatarUrl || undefined}
        beltRank={member.beltRank === "no_belt" ? "white" : member.beltRank}
        stripes={member.beltStripes}
        size="md"
        name={member.name}
        animated
      />
      <div className="min-w-0">
        <p className="text-base font-black truncate group-hover:text-accent transition-colors">
          {member.name}
        </p>
        <div className="flex items-baseline gap-1.5 mt-0.5">
          <span className="text-[31px] font-display font-black tabular-nums leading-none tracking-[-0.015em]">
            {member.attendance.toLocaleString("id-ID")}
          </span>
          <span className="text-[11px] font-bold tracking-[0.18em] uppercase text-muted-foreground/50">
            Attended
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 mt-2">
          <span className="text-[11px] font-semibold text-muted-foreground/80">{member.beltLabel}</span>
          {member.planName && (
            <>
              <span className="text-muted-foreground/30">·</span>
              <span className="text-[11px] font-semibold text-muted-foreground/80 truncate max-w-[160px]">
                {member.planName}
              </span>
            </>
          )}
          <StatusChip tone={member.statusTone} className="px-2 text-[10px] font-bold tracking-wide">
            {member.statusLabel}
          </StatusChip>
        </div>
      </div>
    </>
  );
}
