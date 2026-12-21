import type { PortalMembership } from "@/hooks/useMemberPortal";
import { heldOf, heldPackageLine } from "@/lib/visitPassMember";
import { Kicker } from "@/components/portal/PortalUI";
import { cn } from "@/lib/utils";

/**
 * The other packages a person holds today, beside the one the card shows: a monthly
 * member who bought an Open Mat Pass sees both. Each line is worded for members - "Visit Pass · 2 visits
 * left · valid until 2 Dec". Renders nothing when there is only one package.
 */
export function HeldPackages({ held, className }: { held: PortalMembership[] | undefined; className?: string }) {
  if (!held || held.length === 0) return null;
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <Kicker>Also on your account</Kicker>
      {held.map((m) => (
        <div key={m.id} className="flex flex-col gap-0.5 border-t border-portal-line py-2.5">
          <span className="text-[16px] font-semibold text-white">{m.plan?.name || "Package"}</span>
          <span className="text-[14px] text-portal-sub">{heldPackageLine(heldOf(m))}</span>
        </div>
      ))}
    </div>
  );
}
