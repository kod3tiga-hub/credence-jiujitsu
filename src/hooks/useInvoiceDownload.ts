import { useCallback, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import type { PaymentInvoice } from "@/services/memberships/invoiceService";
import {
  INVOICE_SIGNER_KEY,
  INVOICE_WEBSITE,
  buildInvoiceDocument,
  parseInvoiceSigner,
  shortAddress,
  type AcademyFooter,
  type InvoiceSigner,
} from "@/lib/invoiceDocument";
import { BANK_ACCOUNTS_KEY, parseBankAccounts, type BankAccount } from "@/lib/bankAccounts";

/**
 * The signer, the bank accounts and the footer, read fresh at the moment of the download - the persisted
 * `["site-settings"]` cache can be a day old, and a download is rare enough for two small reads.
 */
async function fetchInvoiceContext(): Promise<{ signer: InvoiceSigner; footer: AcademyFooter; bankAccounts: BankAccount[] }> {
  const [settings, location] = await Promise.all([
    supabase.from("site_settings").select("setting_key, setting_value").in("setting_key", [INVOICE_SIGNER_KEY, BANK_ACCOUNTS_KEY, "contact_phone"]),
    supabase
      .from("locations")
      .select("address, city, phone")
      .eq("is_active", true)
      .order("is_main_location", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (settings.error) throw settings.error;
  const map = new Map((settings.data ?? []).map((r) => [r.setting_key, r.setting_value]));
  const loc = location.data;
  return {
    signer: parseInvoiceSigner(map.get(INVOICE_SIGNER_KEY)),
    bankAccounts: parseBankAccounts(map.get(BANK_ACCOUNTS_KEY)),
    footer: {
      phone: (loc?.phone || String(map.get("contact_phone") ?? "")).replace(/"/g, "").trim(),
      website: INVOICE_WEBSITE,
      address: shortAddress(loc?.address, loc?.city),
    },
  };
}

/**
 * Download an invoice as a PDF (admin Invoices, member Membership → Invoices). The PDF code is
 * loaded on the first click only; nothing is generated ahead of time or stored.
 */
export function useInvoiceDownload() {
  const [busyId, setBusyId] = useState<string | null>(null);

  const download = useCallback(async (invoice: PaymentInvoice) => {
    setBusyId(invoice.id);
    try {
      const [context, pdf] = await Promise.all([fetchInvoiceContext(), import("@/lib/invoicePdf")]);
      await pdf.downloadInvoicePdf(buildInvoiceDocument(invoice, context));
    } catch {
      toast({ title: "Error", description: "The invoice could not be downloaded. Please try again.", variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  }, []);

  return { download, busyId, isBusy: (id: string) => busyId === id };
}
