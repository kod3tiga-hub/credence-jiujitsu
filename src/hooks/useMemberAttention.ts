import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/hooks/use-toast";
import { showFailureToast } from "@/components/shared/failureToast";
import { fetchMemberAttention, MEMBER_ATTENTION_KEY } from "@/services/members/attention";
import { invalidateFamilyViews } from "@/services/members/familyViews";
import { decideGuardianLink, type GuardianLinkDecision } from "@/services/members/guardianLinks";
import { invalidatePaymentViews } from "@/services/memberships/paymentViews";

/**
 * Admin: every Needs attention item (Members List, Member Detail). Always fresh on mount and
 * focus - the same items move as payments and requests are decided on other pages.
 */
export function useMemberAttention(enabled = true) {
  return useQuery({
    queryKey: MEMBER_ATTENTION_KEY,
    queryFn: fetchMemberAttention,
    enabled,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
}

/**
 * Admin: verify or reject a guardian link (`admin_decide_guardian_link`). Refreshes everything
 * that shows the link - the family views (Member Detail of both people, Members List, Needs
 * attention) and the package requests whose Create Invoice waits on the
 * guardian.
 */
export function useDecideGuardianLink(onDecided?: (decision: GuardianLinkDecision) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (decision: GuardianLinkDecision) => {
      const result = await decideGuardianLink(decision);
      if (result.success === false) throw new Error(result.error);
      return decision;
    },
    onSuccess: (decision) => {
      toast({
        title: decision.status === "verified" ? "Guardian verified" : "Guardian link rejected",
        description: decision.status === "rejected" ? "The guardian has been told why." : undefined,
      });
      invalidateFamilyViews(queryClient);
      invalidatePaymentViews(queryClient);
      // A rejection may cancel the child's upcoming bookings.
      if (decision.status === "rejected") void queryClient.invalidateQueries({ queryKey: ["admin", "bookings"] });
      onDecided?.(decision);
    },
    onError: (error: unknown) => {
      // `guardianLinkErrorMessage()` already put the refusal into words.
      showFailureToast({ title: "Couldn't save the decision", error });
    },
  });
}
