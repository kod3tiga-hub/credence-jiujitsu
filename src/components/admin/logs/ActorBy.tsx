import { RecordLink } from "@/components/admin/RecordLink";
import { CoachChip } from "@/components/shared/CoachChip";
import { useAccountRecordTarget } from "@/hooks/useAccountRecordTarget";
import { staffRoleLabel } from "@/lib/appProblems";
import type { ActivityActor } from "@/lib/activityLog";

/**
 * The **By** column of the Activity Log: the person who did it - a coach
 * marked with `CoachChip`, staff with their role - or **System**, or *Not recorded* for history
 * written before the actor was kept. The name opens that person's page (`accountRecordTarget`): a coach's Coach Detail, a sub-admin's staff page, a member's Member
 * Detail; a full admin's name stays plain text.
 */
export function ActorBy({ actor }: { actor: ActivityActor }) {
  const targetOf = useAccountRecordTarget();
  if (actor.kind === "system") return <span className="text-muted-foreground">System</span>;
  if (actor.kind === "not_recorded") return <span className="italic text-muted-foreground">Not recorded</span>;
  const staff = staffRoleLabel(actor.role);
  return (
    <span className="inline-flex items-center gap-1.5">
      <RecordLink to={targetOf(actor.id)} className="font-semibold" data-help-private>{actor.name}</RecordLink>
      {actor.role === "coach" ? (
        <CoachChip />
      ) : (
        staff && (
          <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-foreground">
            {staff}
          </span>
        )
      )}
    </span>
  );
}
