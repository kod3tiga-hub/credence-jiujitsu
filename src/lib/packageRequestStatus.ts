import type { StatusTone } from "@/lib/statusTone";

/**
 * Package Request vocabulary - the words and tone of every Package Request chip (admin Payments →
 * Package Requests, the member's My Membership). The database decides each step
 * (`request_package`, `update_package_request`, `approve_package_request`, `decline_package_request`,
 * `cancel_package_request`, and the invoice trigger that records a request - migration 20261124160000).
 *
 *   pending Create Invoice► approved (with its invoice)
 *     │ Update Status            │ Update Status (invoice Unpaid / Declined → cancelled too)
 *     ├► declined              ▼
 *     └► cancelled
 *
 */
export const PACKAGE_REQUEST_STATUSES = ["pending", "approved", "declined", "cancelled", "withdrawn"] as const;
export type PackageRequestStatusName = (typeof PACKAGE_REQUEST_STATUSES)[number];

export interface PackageRequestStatusMeta {
  label: string;
  /** Colour = who acts next (`src/lib/statusTone.ts`), rendered by `StatusChip`. */
  tone: StatusTone;
}

const META: Record<PackageRequestStatusName, PackageRequestStatusMeta> = {
  pending: { label: "Pending", tone: "warning" }, // the academy invoices, declines or cancels it
  approved: { label: "Approved", tone: "info" }, // the member pays its invoice
  declined: { label: "Declined", tone: "error" },
  cancelled: { label: "Cancelled", tone: "error" }, // as a cancelled invoice
  withdrawn: { label: "Withdrawn", tone: "neutral" },
};

export function packageRequestStatusMeta(status: string | null | undefined): PackageRequestStatusMeta {
  return META[(PACKAGE_REQUEST_STATUSES as readonly string[]).includes(status ?? "") ? (status as PackageRequestStatusName) : "pending"];
}

/** The two statuses the admin's Update Status sets (Update Request Status dialog). */
export const PACKAGE_REQUEST_UPDATE_STATUSES = ["declined", "cancelled"] as const;
export type PackageRequestUpdateStatus = (typeof PACKAGE_REQUEST_UPDATE_STATUSES)[number];
