import { useEffect, useMemo, useState } from "react";
import { AdminSlowLine } from "@/components/admin/AdminLoadState";
import { Download, Loader2, Receipt, Search } from "lucide-react";
import { InvoiceStatusBadge } from "@/components/admin/memberships/InvoiceDetailDialog";
import { useInvoiceDownload } from "@/hooks/useInvoiceDownload";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatIDR, parseYmd } from "@/lib/format";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { INVOICE_STATUS_FILTER_OPTIONS, invoicesWithStatus, type InvoiceStatus } from "@/lib/invoiceStatus";
import { cn } from "@/lib/utils";
import { RecordLink, dialogOpenerProps } from "@/components/admin/RecordLink";
import type { RecordTarget } from "@/lib/recordLinks";
import type { PaymentInvoice } from "@/services/memberships/invoiceService";

/**
 * Admin → Memberships → Payments → **Invoices** tab (the Invoices page): every invoice with search,
 * a status filter and the PDF download. Clicking a row opens the page's invoice dialog (Verify /
 * Deny / Cancel Invoice / Record Payment); the member, child and payer names open their Member
 * Detail.
 */

const formatDay = (value: string) =>
  parseYmd(value.slice(0, 10)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

const digits = (v?: string | null) => (v || "").replace(/\D/g, "");

/** Who the invoice is for: the child (by member id) when it bills one, else the account holder. */
const beneficiaryTarget = (i: PaymentInvoice): RecordTarget =>
  i.childName ? { type: "member", id: i.childMemberId } : { type: "member", id: i.userId };

interface InvoicesTabProps {
  invoices: PaymentInvoice[];
  loading: boolean;
  onOpen: (invoiceId: string) => void;
  /** `?member=<user id>` (Member Detail): only that member's invoices. */
  memberFilter: string | null;
  /** `?status=<invoice status>` (Ask's Unpaid invoices): the status filter it opens on. */
  initialStatus?: "all" | InvoiceStatus;
  onClearMember: () => void;
}

export default function InvoicesTab({ invoices, loading, onOpen, memberFilter, initialStatus = "all", onClearMember }: InvoicesTabProps) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | InvoiceStatus>(initialStatus);
  // A new `?status=` while the tab is open (Ask opened on Payments).
  useEffect(() => {
    if (initialStatus !== "all") setStatus(initialStatus);
  }, [initialStatus]);
  const { download, isBusy: isDownloading } = useInvoiceDownload();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qDigits = digits(search);
    return invoicesWithStatus(invoices, status).filter((i) => {
      if (memberFilter && i.userId !== memberFilter) return false;
      if (!q) return true;
      return (
        i.invoiceNumber.toLowerCase().includes(q) ||
        i.memberName.toLowerCase().includes(q) ||
        i.memberEmail.toLowerCase().includes(q) ||
        (i.childName || "").toLowerCase().includes(q) ||
        (qDigits.length > 0 && digits(i.memberPhone).includes(qDigits))
      );
    });
  }, [invoices, search, status, memberFilter]);

  const memberName = memberFilter ? invoices.find((i) => i.userId === memberFilter)?.memberName : null;

  return (
    <div className="space-y-6">
      <div data-help="invoices-filters" className="grid grid-cols-1 gap-4 rounded-xl bg-muted/30 p-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label className={FORM_LABEL_CLS}>Search</Label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Member, email, phone or invoice number"
              className={cn(FORM_INPUT_CLS, "pl-9")}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label className={FORM_LABEL_CLS}>Status</Label>
          <Select value={status} onValueChange={(v) => setStatus(v as "all" | InvoiceStatus)}>
            <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, status !== "all" && "border-accent bg-accent/5")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {INVOICE_STATUS_FILTER_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {memberFilter && (
          <div className="flex flex-wrap items-center gap-2 text-sm sm:col-span-2">
            <span className="text-muted-foreground">Showing invoices for</span>
            <span data-help-private className="font-semibold">{memberName || "this member"}</span>
            <button
              type="button"
              onClick={onClearMember}
              className="rounded-full border border-border px-3 py-0.5 text-xs font-semibold hover:border-accent/50"
            >
              Show all members
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded bg-muted/30" />)}
          <AdminSlowLine />
        </div>
      ) : (
        <>
          <div data-help="invoices-table" className="hidden overflow-hidden rounded-xl bg-muted/30 lg:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px]">
                <thead className="sticky top-0 z-10 bg-muted/50">
                  <tr className="border-b border-accent/20">
                    <th className="p-3 text-left text-xs font-black">Invoice</th>
                    <th className="p-3 text-left text-xs font-black">Member</th>
                    <th className="p-3 text-left text-xs font-black">Package</th>
                    <th className="p-3 text-left text-xs font-black">Amount</th>
                    <th className="p-3 text-left text-xs font-black">Start Date</th>
                    <th className="p-3 text-left text-xs font-black">Status</th>
                    <th className="p-3 text-left text-xs font-black">Created</th>
                    <th className="p-3 text-right text-xs font-black">PDF</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((i) => (
                    <tr
                      key={i.id}
                      data-help="invoices-row"
                      onClick={() => onOpen(i.id)}
                      className="cursor-pointer border-b border-accent/10 hover:bg-accent/5"
                    >
                      <td className="whitespace-nowrap p-3 text-sm font-semibold">{i.invoiceNumber}</td>
                      <td className="p-3 text-sm">
                        <div data-help-private>
                          <p className="font-semibold"><RecordLink to={beneficiaryTarget(i)}>{i.childName || i.memberName}</RecordLink></p>
                          <p className="text-xs text-muted-foreground">
                            {i.childName ? <>paid by <RecordLink to={{ type: "member", id: i.userId }}>{i.memberName}</RecordLink></> : i.memberEmail}
                          </p>
                        </div>
                      </td>
                      <td className="p-3 text-sm">{i.planName}</td>
                      <td className="p-3 text-sm font-bold text-accent">{formatIDR(i.amount)}</td>
                      <td className="whitespace-nowrap p-3 text-sm text-muted-foreground">{formatDay(i.startDate)}</td>
                      <td className="p-3 text-sm"><InvoiceStatusBadge status={i.status} /></td>
                      <td className="whitespace-nowrap p-3 text-sm text-muted-foreground">{formatDay(i.createdAt)}</td>
                      <td className="p-3 text-right">
                        <Tooltip delayDuration={0}>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              data-help="invoices-row-download"
                              aria-label={`Download invoice ${i.invoiceNumber}`}
                              disabled={isDownloading(i.id)}
                              onClick={(e) => { e.stopPropagation(); void download(i); }}
                              className="h-8 w-8 hover:bg-accent/10 hover:text-foreground"
                            >
                              {isDownloading(i.id) ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent side="top">Download invoice PDF</TooltipContent>
                        </Tooltip>
                      </td>
                    </tr>
                  ))}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-muted-foreground">
                        <Receipt className="mx-auto mb-4 h-14 w-14 opacity-50" />
                        <p>No invoices match these filters</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div data-help="invoices-table" className="space-y-2 lg:hidden">
            {filtered.length === 0 ? (
              <div className="rounded-xl border border-border bg-card py-12 text-center text-muted-foreground">
                <Receipt className="mx-auto mb-4 h-12 w-12 opacity-50" />
                <p>No invoices match these filters</p>
              </div>
            ) : (
              filtered.map((i) => (
                <div
                  key={i.id}
                  data-help="invoices-row"
                  {...dialogOpenerProps(() => onOpen(i.id))}
                  className="flex w-full cursor-pointer items-start gap-3 rounded-xl border border-border bg-card p-3 text-left transition-colors hover:border-accent/50"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-muted-foreground">{i.invoiceNumber}</p>
                    <p data-help-private className="truncate text-sm font-semibold"><RecordLink to={beneficiaryTarget(i)}>{i.childName || i.memberName}</RecordLink></p>
                    <p className="truncate text-xs text-muted-foreground">{i.planName} · starts {formatDay(i.startDate)}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-sm font-bold text-accent">{formatIDR(i.amount)}</span>
                    <InvoiceStatusBadge status={i.status} />
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}
