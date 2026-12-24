import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { formatDate, todayJakartaYmd } from "@/lib/format";
import { FORM_LABEL_CLS } from "@/lib/formStyles";
import { StatusChip } from "@/components/shared/StatusChip";
import {
  displayMembership,
  getMembershipLifecycleStatus,
  isVisitPass,
  membershipStatusMeta,
  runningMemberships,
  upcomingMemberships,
  type MembershipLifecycleInput,
} from "@/lib/membershipStatus";
import { heldPackageDetail } from "@/lib/visitPass";
import { membershipRowChip } from "@/lib/visitPassMember";
import {
  awaitingPaymentLabel,
  fetchAwaitingPayments,
  fetchOpenBillingFor,
} from "@/services/memberships/awaitingPayment";

type MembershipRow = MembershipLifecycleInput & {
  plan_name?: string | null;
  plan_type?: string | null;
  start_date?: string | null;
  created_at?: string | null;
};

/**
 * Member Detail → the member's membership status, the way the Members list shows it:
 * the current membership's own status (Active · Expired · No Membership) and, beside
 * it, **Pending** for every invoice or package request still waiting on a payment.
 * Each Pending tag opens the invoice (Verify / Deny) or the Package Requests panel.
 */
export function MembershipStatusLine({
  memberKey,
  isChild,
  memberships,
}: {
  /** users.id for an adult, members.id for a child (the Member Detail route id). */
  memberKey: string;
  isChild: boolean;
  memberships: MembershipRow[];
}) {

  // The package running today wins; otherwise the newest one decides (Expired), else No
  // Membership. A package paid in advance waits for the running one and is shown as "Next".
  const newestFirst = [...memberships].sort((a, b) =>
    ((b.start_date || b.created_at || "") > (a.start_date || a.created_at || "") ? 1 : -1));
  // A person may hold several packages at once: the one counted by time leads, the other
  // running ones (a Visit Pass with its credits left) are listed beside it.
  const running = runningMemberships(newestFirst);
  const current = running[0] ?? displayMembership(newestFirst);
  const otherRunning = running.slice(1);
  const next = upcomingMemberships(memberships)[0] ?? null;
  // A Visit Pass with every visit used but its date still running reads "All visits used", not Expired.
  const meta = membershipRowChip(current);
  const lifecycle = getMembershipLifecycleStatus(current);
  // "ended" only once the date has passed: a spent pass still in its dates (or a running package) reads "until".
  const endYmd = current?.end_date?.slice(0, 10) ?? "";
  const ended = lifecycle !== "active" && !(isVisitPass(current?.plan) && current?.status === "active" && endYmd >= todayJakartaYmd());

  // Linked items need the Invoices grant (or admin); the RPC still tells a moderator
  // with only the Members grant that something is waiting.
  const { data: openItems = [] } = useQuery({
    queryKey: ["admin", "member-open-billing", memberKey, isChild],
    queryFn: () => fetchOpenBillingFor(memberKey, isChild),
    staleTime: 0,
  });
  const { data: awaitingRows = [] } = useQuery({
    queryKey: ["admin", "members-awaiting-payment"],
    queryFn: fetchAwaitingPayments,
    staleTime: 0,
    enabled: openItems.length === 0,
  });
  const unlinkedPending = openItems.length === 0
    && awaitingRows.some((r) => (isChild ? r.member_id === memberKey : r.user_id === memberKey));

  return (
    <div data-help="member-detail-membership-status" className="flex flex-wrap items-center gap-2 mb-4">
      <span className={FORM_LABEL_CLS}>Membership</span>
      <StatusChip tone={meta.tone}>{meta.label}</StatusChip>
      {current?.plan_name && (
        <span className="text-xs text-muted-foreground">
          {current.plan_name}
          {lifecycle === "active" && isVisitPass(current.plan)
            ? ` · ${heldPackageDetail({ ...current, plan_type: current.plan?.plan_type })}`
            : current.end_date ? ` · ${ended ? "ended" : "until"} ${formatDate(current.end_date)}` : ""}
        </span>
      )}
      {otherRunning.map((other, index) => (
        <span key={index} data-help="member-detail-also-running" className="text-xs text-muted-foreground" title="Also running">
          + {other.plan_name || "Package"} · {heldPackageDetail({ ...other, plan_type: other.plan?.plan_type })}
        </span>
      ))}
      {next && (
        <StatusChip
          tone="success"
          data-help="member-detail-next-package"
          title="Already paid. It starts the day after the current package ends."
        >
          Next · {next.plan_name || "Package"} · from {formatDate(next.start_date)}
        </StatusChip>
      )}
      {openItems.map((item) => (
        <StatusChip
          key={item.id}
          tone={membershipStatusMeta("pending").tone}
          data-help="member-detail-pending-payment"
          to={item.link}
          title={item.source === "invoice" ? "Open the invoice to verify or decline the payment" : "Open the package request to create its invoice"}
          className="gap-1.5"
        >
          Pending · {item.plan_name} · {awaitingPaymentLabel(item)}
          {item.number ? ` (${item.number})` : ""}
          <ArrowRight className="w-3 h-3" />
        </StatusChip>
      ))}
      {unlinkedPending && (
        <StatusChip
          tone={membershipStatusMeta("pending").tone}
          title="Waiting on a payment. Opening the invoice needs access to Invoices."
        >
          Pending
        </StatusChip>
      )}
    </div>
  );
}
