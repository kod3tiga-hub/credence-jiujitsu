/**
 * The bank accounts members transfer to - `site_settings.bank_accounts`, a JSON list edited
 * in Admin → Site Settings. Read it through `parseBankAccounts()`: the value is text in the
 * database and an admin may leave it empty or half-filled.
 */

export interface BankAccount {
  bank: string;
  number: string;
  holder: string;
}

export const BANK_ACCOUNTS_KEY = "bank_accounts";

export function parseBankAccounts(value: unknown): BankAccount[] {
  let list: unknown = value;
  if (typeof value === "string") {
    try {
      list = JSON.parse(value || "[]");
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list
    .map((r) => ({
      bank: String((r as any)?.bank ?? "").trim(),
      number: String((r as any)?.number ?? "").trim(),
      holder: String((r as any)?.holder ?? "").trim(),
    }))
    .filter((r) => r.bank && r.number);
}

/** "BCA 123 456 7890 or Mandiri 137 000 456 7890 (a.n. Credence Jiu Jitsu)". */
export function bankAccountsSentence(accounts: BankAccount[]): string {
  if (!accounts.length) return "";
  const list = accounts.map((a) => `${a.bank} ${a.number}`).join(" or ");
  const holders = Array.from(new Set(accounts.map((a) => a.holder).filter(Boolean)));
  return holders.length === 1 ? `${list} (a.n. ${holders[0]})` : list;
}

/** The number without spaces or dashes, for the clipboard. */
export const copyableNumber = (n: string) => n.replace(/[\s-]/g, "");
