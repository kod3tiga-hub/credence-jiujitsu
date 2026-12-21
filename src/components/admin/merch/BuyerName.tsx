import type { ReactNode } from "react";
import { RecordLink } from "@/components/admin/RecordLink";
import { useCoachIdByAccount } from "@/hooks/useCoachIdLookup";
import type { RecordTarget } from "@/lib/recordLinks";
import type { AdminShopOrder } from "@/services/shop/shopOrderAdminData";

/**
 * Whose page a merch order's buyer opens: a coach's Coach Detail, a member's Member
 * Detail, nothing for a walk-in buyer without an account (plain text).
 */
export function buyerTarget(
  order: Pick<AdminShopOrder, "userId" | "isWalkIn" | "isCoach">,
  coachIdOf: (userId: string | null | undefined) => string | null,
): RecordTarget | null {
  if (order.isWalkIn || !order.userId) return null;
  return order.isCoach ? { type: "coach", id: coachIdOf(order.userId) } : { type: "member", id: order.userId };
}

/** The buyer's name, linked to their page when they have one. */
export function BuyerName({ order, children }: { order: AdminShopOrder; children?: ReactNode }) {
  const coachIdOf = useCoachIdByAccount();
  return <RecordLink to={buyerTarget(order, coachIdOf)}>{children ?? order.buyerName}</RecordLink>;
}
