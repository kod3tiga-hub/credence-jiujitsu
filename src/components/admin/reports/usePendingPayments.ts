import { useQuery } from "@tanstack/react-query";
import { useAuthContext } from "@/contexts/AuthContext";
import { canAccessAdminPath } from "@/lib/adminAccess";
import { fetchPendingPayments } from "./revenue/paymentLedgerData";
import { fetchAdminInvoices } from "@/services/memberships/invoiceService";
import { fetchPackageRequests } from "@/services/memberships/packageRequestService";
import { PACKAGE_REQUESTS_KEY } from "@/hooks/usePackageRequests";

/** Admin → Memberships → Payments - invoices and payments on one page. */
export const PAYMENTS_PATH = "/admin/memberships/payments";
/** The Payments tab, filtered to the payments nobody has verified yet (also listed in TO REVIEW). */
export const PENDING_PAYMENTS_LINK = `${PAYMENTS_PATH}?status=waiting`;
/** One invoice, opened in its dialog on the Invoices tab. */
export const invoiceLink = (invoiceId: string) => `${PAYMENTS_PATH}?tab=invoices&invoice=${invoiceId}`;

/**
 * Payments waiting for verification, for the viewers who can act on them. A moderator without the
 * Payments grant gets `null` (the figure is hidden) rather than an RLS-filtered zero.
 */
export function usePendingPayments() {
  const { isModerator, managedAdminPermissions } = useAuthContext();
  const allowed = canAccessAdminPath(PAYMENTS_PATH, { isModerator, permissions: managedAdminPermissions });
  const query = useQuery({
    queryKey: ["admin", "pending-payments"],
    queryFn: fetchPendingPayments,
    enabled: allowed,
    staleTime: 60_000,
  });
  return { allowed, pending: allowed ? query.data ?? null : null, isLoading: allowed && query.isLoading };
}

/**
 * Invoices the member still has to pay (Unpaid, or Denied and waiting for a new proof), for the
 * viewers who can open the Payments page; `null` (hidden) for everyone else.
 */
export function useUnpaidInvoices() {
  const { isModerator, managedAdminPermissions } = useAuthContext();
  const allowed = canAccessAdminPath(PAYMENTS_PATH, { isModerator, permissions: managedAdminPermissions });
  const query = useQuery({
    queryKey: ["admin", "invoices"],
    queryFn: fetchAdminInvoices,
    enabled: allowed,
    staleTime: 60_000,
  });
  const unpaid = (query.data ?? []).filter((i) => i.status === "unpaid" || i.status === "denied");
  return { allowed, unpaid: allowed ? unpaid : null };
}

/** Payments, with its PACKAGE REQUESTS panel held open. */
export const PACKAGE_REQUESTS_LINK = `${PAYMENTS_PATH}?tab=invoices&requests=pending`;

/**
 * Package requests waiting for an invoice, oldest first, for the viewers who can open the Invoices
 * page; `null` (hidden) for everyone else. Shares the Invoices page's query key.
 */
export function usePackageRequestsWaiting() {
  const { isModerator, managedAdminPermissions } = useAuthContext();
  const allowed = canAccessAdminPath(PAYMENTS_PATH, { isModerator, permissions: managedAdminPermissions });
  const query = useQuery({
    queryKey: PACKAGE_REQUESTS_KEY,
    queryFn: () => fetchPackageRequests("pending"),
    enabled: allowed,
    staleTime: 30_000,
  });
  const requests = [...(query.data ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return { allowed, requests: allowed ? requests : null };
}
