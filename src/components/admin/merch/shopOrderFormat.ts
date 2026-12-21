import { parseYmd, todayJakartaYmd } from "@/lib/format";
import { shopDeadlineLeftLabel, shopOrderDeadline, type ShopOrderRuleInput } from "@/lib/shopOrderStatus";

/** Dates of the merch order inbox, in the academy's time zone. */

export const formatShopDay = (ymd: string) =>
  parseYmd(ymd.slice(0, 10)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export const formatShopStamp = (value: string | null) =>
  value
    ? `${new Date(value).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Jakarta" })} WIB`
    : "—";

/** "Pay by Oct 17, 2026 · 2 days left" / "Collect by …". */
export function deadlineText(order: ShopOrderRuleInput, today = todayJakartaYmd()): string | null {
  const deadline = shopOrderDeadline(order, today);
  if (!deadline) return null;
  return `${deadline.kind === "pay" ? "Pay by" : "Collect by"} ${formatShopDay(deadline.date)} · ${shopDeadlineLeftLabel(deadline.daysLeft)}`;
}

