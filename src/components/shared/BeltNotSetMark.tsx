import { useMemo } from "react";
import { StatusChip } from "@/components/shared/StatusChip";
import { beltMissingIds, isBeltNotSet, useTrainingOverview } from "@/services/registration/trainingOverview";

/**
 * **Belt not set**: a small mark beside a person whose belt and experience
 * are not known yet, so the coach and the front desk know to ask. It reads the staff overview of
 * `training_gaps` (admins, moderators and active coaches only) - one shared query, so a mark on every row
 * of a table costs one read. A failed read draws no marks: the mark is a hint, never a reason to hide a row.
 */
export function useBeltNotSet(who: { memberId?: string | null; userId?: string | null }): boolean {
  const { data } = useTrainingOverview();
  const ids = useMemo(() => beltMissingIds(data), [data]);
  return isBeltNotSet(ids, who);
}

/** For an admin table or picker row. */
export function BeltNotSetMark({ memberId, userId }: { memberId?: string | null; userId?: string | null }) {
  const missing = useBeltNotSet({ memberId, userId });
  if (!missing) return null;
  return <StatusChip tone="info" className="px-1.5 py-0.5 text-[10px]" data-help="belt-not-set">Belt not set</StatusChip>;
}
