import { useQuery } from "@tanstack/react-query";
import { useChildConsents, useChildProfile, useOwnProfile } from "@/hooks/usePortalProfile";
import { fetchTrainingStatus } from "@/services/registration/waiverService";
import { profileChecklist, type ChecklistPerson } from "@/lib/profileChecklist";
import type { TrainingStatus } from "@/lib/trainingGate";

/**
 * Ready to train + Finish Your Profile for one person: the database's
 * `member_training_status` plus what the optional items read from the person's own row. The status key
 * sits under `["member-dashboard", …]`, so a booking, cancel or check-in (which refresh that family)
 * refresh it too - the attended count moves the belt grace. A form that saves an item invalidates it
 * through `useRefreshChecklist`.
 */

export const trainingStatusKey = (memberId: string | null | undefined) => ["member-dashboard", "training-status", memberId] as const;

export function useTrainingStatus(memberId: string | null | undefined) {
  return useQuery({
    queryKey: trainingStatusKey(memberId),
    enabled: !!memberId,
    staleTime: 0,
    queryFn: (): Promise<TrainingStatus> => fetchTrainingStatus(memberId!),
  });
}

/**
 * `memberId` is the person's members row (a child's, or the account holder's own); `isChild` picks where
 * the optional answers are read (`members` for a child, the account's `users` row for an adult).
 * `whose` is "your" or "Aisha's" for the copy.
 */
export function useProfileChecklist(memberId: string | null | undefined, isChild: boolean, whose = "your") {
  const statusQ = useTrainingStatus(memberId);
  const ownQ = useOwnProfile();
  const childQ = useChildProfile(isChild ? memberId ?? null : null);
  const consentsQ = useChildConsents(isChild && memberId ? [memberId] : []);

  const personQ = isChild ? childQ : ownQ;
  const queries = isChild ? [statusQ, childQ, consentsQ] : [statusQ, ownQ];
  const row = personQ.data as unknown as Record<string, unknown> | undefined;
  const ready = !!statusQ.data && !!row && (!isChild || consentsQ.isSuccess);

  const person: ChecklistPerson | null = row
    ? {
        isChild,
        weight_kg: (row.weight_kg as number | string | null) ?? null,
        height_cm: (row.height_cm as number | string | null) ?? null,
        institution: (row.institution as string | null) ?? null,
        residence_area: (row.residence_area as string | null) ?? null,
        previous_academy: (row.previous_academy as string | null) ?? null,
        referral_source: (row.referral_source as string | null) ?? null,
        experience_level: (row.experience_level as string | null) ?? null,
        first_time_bjj: (row.first_time_bjj as boolean | null) ?? null,
        support_notes: (row.support_notes as string | null) ?? null,
        consentsAnswered: isChild ? (consentsQ.data ?? []).some((c) => ["photo", "public_recognition", "marketing"].includes(c.consent_type)) : true,
      }
    : null;

  return {
    status: statusQ.data ?? null,
    person,
    /** Null until everything it needs has loaded - never a list built from half the data. */
    items: ready && person ? profileChecklist(statusQ.data!, person, whose) : null,
    isPending: queries.some((q) => q.isPending),
    failed: queries.some((q) => q.isError) && !ready,
    queries,
  };
}
