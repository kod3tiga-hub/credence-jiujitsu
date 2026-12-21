import { useSiteSettings } from "@/hooks/useContent";
import { toast } from "@/hooks/use-toast";
import { BANK_ACCOUNTS_KEY, copyableNumber, parseBankAccounts, type BankAccount } from "@/lib/bankAccounts";

/** The academy's bank accounts from Site Settings (empty until the admin adds one). */
export function useBankAccounts(): BankAccount[] {
  const { data } = useSiteSettings();
  return parseBankAccounts(data?.[BANK_ACCOUNTS_KEY]);
}

async function copy(a: BankAccount) {
  try {
    await navigator.clipboard.writeText(copyableNumber(a.number));
    toast({ title: `${a.bank} account number copied.` });
  } catch {
    toast({ title: "Copy failed", description: a.number, variant: "destructive" });
  }
}

/**
 * "Transfer to" rows - bank, number, account holder, Copy. Without an account in Site
 * Settings it falls back to: ask the front desk, with WhatsApp.
 */
export function BankAccountRows({ waLink, compact = false }: { waLink?: string; compact?: boolean }) {
  const accounts = useBankAccounts();
  if (!accounts.length)
    return (
      <div className="flex items-center gap-3 rounded-xl bg-portal-raised p-3.5">
        <span className="flex flex-1 flex-col gap-0.5">
          <span className="text-[13px] text-portal-sub">Bank account</span>
          <span className="text-[16px] font-semibold text-white">Ask the front desk for the account number</span>
        </span>
        {waLink && (
          <a href={waLink} target="_blank" rel="noopener noreferrer" className="min-h-10 whitespace-nowrap rounded-xl border border-portal-edge px-3.5 py-2.5 text-[14px] font-semibold text-white no-underline hover:text-white">
            WhatsApp
          </a>
        )}
      </div>
    );
  return (
    <div className="flex flex-col gap-2">
      {accounts.map((a) => (
        <div key={`${a.bank}-${a.number}`} className={compact ? "flex items-center gap-3 border-b border-portal-line py-3" : "flex items-center gap-3 rounded-xl bg-portal-raised p-3.5"}>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[13px] text-portal-sub">{a.bank}</span>
            <span className="text-[16px] font-semibold tabular-nums text-white">{a.number}</span>
            {a.holder && <span className="text-[13px] text-portal-sub">a.n. {a.holder}</span>}
          </span>
          <button
            type="button"
            onClick={() => copy(a)}
            aria-label={`Copy ${a.bank} account number`}
            className="min-h-10 whitespace-nowrap rounded-xl border border-portal-edge bg-transparent px-3.5 text-[14px] font-semibold text-white"
          >
            Copy
          </button>
        </div>
      ))}
    </div>
  );
}
