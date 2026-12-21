import { useQuery } from "@tanstack/react-query";
import { fetchPackageRequests, fetchPackageRequestsToUpdate } from "@/services/memberships/packageRequestService";

/**
 * Admin: the package requests waiting for an invoice (Invoices page, its stat and badge, and
 * Member Detail → Family's **Verify & create invoice**). `enabled` is false without the
 * Payments grant - RLS would return no rows anyway.
 */
export const PACKAGE_REQUESTS_KEY = ["admin", "package-requests", "pending"] as const;

export function usePendingPackageRequests(enabled = true) {
  return useQuery({ queryKey: PACKAGE_REQUESTS_KEY, queryFn: () => fetchPackageRequests("pending"), staleTime: 30_000, enabled });
}

/**
 * Admin, Payments → Package Requests: the Pending requests plus the
 * Approved ones whose invoice is still Unpaid or Declined - every row **Update Status** can act on.
 * Under the `["admin", "package-requests"]` root, so `invalidatePaymentViews` refreshes it.
 */
export const PACKAGE_REQUESTS_TO_UPDATE_KEY = ["admin", "package-requests", "to-update"] as const;

export function usePackageRequestsToUpdate(enabled = true) {
  return useQuery({ queryKey: PACKAGE_REQUESTS_TO_UPDATE_KEY, queryFn: fetchPackageRequestsToUpdate, staleTime: 30_000, enabled });
}
