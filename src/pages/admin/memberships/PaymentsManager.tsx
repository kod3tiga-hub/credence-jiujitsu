import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminTabsBar } from "@/components/admin/AdminTabsBar";
import { StatBar } from "@/components/admin/StatBar";
import CreateInvoiceDialog from "@/components/admin/memberships/CreateInvoiceDialog";
import InvoiceDetailDialog from "@/components/admin/memberships/InvoiceDetailDialog";
import InvoicesTab from "@/components/admin/memberships/InvoicesTab";
import PackageRequestsPanel from "@/components/admin/memberships/PackageRequestsPanel";
import PaymentsLedgerTab from "@/components/admin/memberships/PaymentsLedgerTab";
import PendingPaymentSubmissions from "@/components/admin/memberships/PendingPaymentSubmissions";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useLivePaymentViews } from "@/hooks/useLivePayments";
import { usePendingPackageRequests } from "@/hooks/usePackageRequests";
import { formatIDR } from "@/lib/format";
import { invoiceStatusFilterFromUrl, invoicesWithStatus, type InvoiceStatus } from "@/lib/invoiceStatus";
import { cn } from "@/lib/utils";
import { fetchAdminInvoices } from "@/services/memberships/invoiceService";
import { PAYMENT_LEDGER_KEY, completedRevenue, fetchPaymentLedger } from "@/services/memberships/paymentLedger";
import { PAYMENT_VIEW_QUERY, invalidatePaymentViews } from "@/services/memberships/paymentViews";
import { fetchPackageRequests } from "@/services/memberships/packageRequestService";
import { AdminLoadFailed } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";

/**
  * Admin → Memberships → **Payments**: invoices and payments on one page, since every payment
  * answers an invoice:
 *
 * - **TO REVIEW** on top: proofs waiting for Verify / Deny and package requests.
 * - Tab **Invoices**: bill a member, cancel a wrong invoice, record a desk
 *   payment, download the PDF.
 * - Tab **Payments**: the ledger of every payment recorded.
 *
 * Deep links: `?tab=invoices|payments`, `?invoice=<id>` opens an invoice, `?member=<user id>`
 * filters the invoices, `?create=<user id>` opens Create Invoice, `?requests=pending` keeps the
 * package-request panel open, `?request=<id>` marks one request in it, `?status=waiting` opens the ledger on unverified payments,
 * `?tab=invoices&status=<invoice status>` opens the invoices on that status (Ask's Unpaid invoices). The
 * old `/admin/memberships/invoices` redirects here with `tab=invoices`.
 */

type PaymentsTab = "invoices" | "payments";

const NO_INVOICES: Awaited<ReturnType<typeof fetchAdminInvoices>> = [];
const NO_PAYMENTS: Awaited<ReturnType<typeof fetchPaymentLedger>> = [];
const NO_REQUESTS: Awaited<ReturnType<typeof fetchPackageRequests>> = [];

export default function PaymentsManager() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const startOnWaiting = searchParams.get("status") === "waiting";
  const tab: PaymentsTab =
    searchParams.get("tab") === "payments" || (startOnWaiting && searchParams.get("tab") !== "invoices") ? "payments" : "invoices";
  const memberFilter = searchParams.get("member");
  const invoiceStatus = tab === "invoices" ? invoiceStatusFilterFromUrl(searchParams.get("status")) : "all";
  // `?requests=pending` (the New Package Request notification) keeps the panel open even when empty.
  const requestsLinked = searchParams.get("requests") === "pending";
  // `?request=<id>` (Member Detail → Needs attention) marks that request in the panel.
  const focusRequestId = searchParams.get("request");

  const [createOpen, setCreateOpen] = useState(false);
  const [createFor, setCreateFor] = useState<string | null>(null);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);

  const invoicesQuery = useQuery({
    queryKey: ["admin", "invoices"],
    queryFn: fetchAdminInvoices,
    ...PAYMENT_VIEW_QUERY,
  });
  const paymentsQuery = useQuery({
    queryKey: [...PAYMENT_LEDGER_KEY],
    queryFn: fetchPaymentLedger,
    ...PAYMENT_VIEW_QUERY,
  });
  const requestsQuery = usePendingPackageRequests();
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data: invoices = NO_INVOICES, isPending: invoicesLoading, isFetching: invoicesFetching } = invoicesQuery;
  const { data: payments = NO_PAYMENTS, isPending: paymentsLoading, isFetching: paymentsFetching } = paymentsQuery;
  const { data: pendingRequests = NO_REQUESTS } = requestsQuery;
  // A failed first load is the recovery box in place of the counts and the lists - never "0 unpaid"
  // and an empty ledger.
  const pageQueries = [invoicesQuery, paymentsQuery, requestsQuery];
  const pageFailed = loadFailed(pageQueries);
  // A member's upload or another admin's decision refreshes the queue, the stats and both tabs at once.
  useLivePaymentViews();

  const setParam = (mutate: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(searchParams);
    mutate(next);
    setSearchParams(next, { replace: true });
  };
  const changeTab = (value: string) => setParam((next) => next.set("tab", value));

  // Deep links from Member Detail, the notifications and the old Invoices URL.
  useEffect(() => {
    const invoice = searchParams.get("invoice");
    const create = searchParams.get("create");
    const reportParams = ["reportRange", "reportFrom", "reportTo"].filter((k) => searchParams.has(k));
    if (!invoice && !create && reportParams.length === 0) return;
    if (invoice) setSelectedInvoiceId(invoice);
    if (create) { setCreateFor(create); setCreateOpen(true); }
    const next = new URLSearchParams(searchParams);
    for (const k of ["invoice", "create", ...reportParams]) next.delete(k);
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const count = (s: InvoiceStatus) => invoicesWithStatus(invoices, s).length;
  const outstanding = invoices
    .filter((i) => i.status === "unpaid" || i.status === "denied" || i.status === "waiting_verification")
    .reduce((sum, i) => sum + i.amount, 0);

  const selectedInvoice = invoices.find((i) => i.id === selectedInvoiceId) ?? null;
  const refreshing = invoicesFetching || paymentsFetching;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="PAYMENTS"
        subtitle="Bill members, check the payment proofs they upload, and look up every payment."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => invalidatePaymentViews(queryClient)}
              disabled={refreshing}
              className="rounded-xl border border-border bg-card p-2 transition-colors hover:border-accent/50 disabled:pointer-events-none disabled:opacity-50"
              aria-label="Refresh"
            >
              <RefreshCw className={cn("h-4 w-4 text-foreground", refreshing && "animate-spin")} />
            </button>
            <button
              type="button"
              data-help="invoices-create"
              onClick={() => { setCreateFor(memberFilter); setCreateOpen(true); }}
              className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90"
            >
              <span className="text-xl leading-none">+</span>Create Invoice
            </button>
          </div>
        }
      />

      {pageFailed ? (
        <AdminLoadFailed title="Couldn't load the payments" queries={pageQueries} />
      ) : (<>
      <div data-help="payments-stats">
        <StatBar
          stats={[
            { label: "REQUESTS", value: pendingRequests.length, tone: "warning" },
            { label: "UNPAID", value: count("unpaid"), tone: "info" },
            { label: "WAITING FOR VERIFICATION", value: count("waiting_verification"), tone: "warning" },
            { label: "PAID", value: count("paid"), tone: "success" },
            { label: "OUTSTANDING", value: formatIDR(outstanding), tone: "info", valueClass: "!text-xl" },
            { label: "REVENUE", value: formatIDR(completedRevenue(payments)), valueClass: "!text-xl" },
          ]}
        />
      </div>

      {/* TO REVIEW - what needs an admin now. */}
      <PendingPaymentSubmissions />
      <PackageRequestsPanel highlight={requestsLinked} focusId={focusRequestId} />

      <Tabs value={tab} onValueChange={changeTab} className="space-y-4">
        <div data-help="payments-tabs">
          <AdminTabsBar
            breakpoint="sm"
            value={tab}
            onValueChange={changeTab}
            items={[
              { value: "invoices", label: `Invoices (${invoices.length})`, help: "payments-tab-invoices" },
              { value: "payments", label: `Payments (${payments.length})`, help: "payments-tab-payments" },
            ]}
          />
        </div>
        <TabsContent value="invoices" className="mt-0">
          <InvoicesTab
            invoices={invoices}
            loading={invoicesLoading}
            onOpen={setSelectedInvoiceId}
            memberFilter={memberFilter}
            initialStatus={invoiceStatus}
            onClearMember={() => setParam((next) => next.delete("member"))}
          />
        </TabsContent>
        <TabsContent value="payments" className="mt-0">
          <PaymentsLedgerTab
            payments={payments}
            loading={paymentsLoading}
            startOnWaiting={startOnWaiting}
            onOpenInvoice={setSelectedInvoiceId}
          />
        </TabsContent>
      </Tabs>
      </>)}

      <CreateInvoiceDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        initialUserId={createFor}
        onCreated={(id) => { changeTab("invoices"); setSelectedInvoiceId(id); }}
      />
      <InvoiceDetailDialog invoice={selectedInvoice} onOpenChange={(o) => { if (!o) setSelectedInvoiceId(null); }} />
    </div>
  );
}
