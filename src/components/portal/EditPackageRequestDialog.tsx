import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuthContext } from "@/contexts/AuthContext";
import { useMembershipPlans } from "@/hooks/useContent";
import { useMyFamily } from "@/hooks/usePortalProfile";
import { toast } from "@/hooks/use-toast";
import { formatIDR } from "@/lib/format";
import { isVisitPass } from "@/lib/membershipStatus";
import { audienceForDob, plansForAudience, type AudienceFilter } from "@/lib/packageAudience";
import { statusToneColor } from "@/lib/statusTone";
import { cn } from "@/lib/utils";
import { BottomSheet } from "@/components/portal/PortalMotion";
import { firstNameOf } from "@/components/portal/portalTheme";
import { PButton, PortalDialog, PRIMARY_BTN, SECONDARY_BTN } from "@/components/portal/PortalUI";
import { updatePackageRequest, type PackageRequest } from "@/services/memberships/packageRequestService";

/** The member's own requests (the plan page, My Membership, the live notifications refresh it). */
export const memberPackageRequestsKey = (userId: string | null | undefined) => ["member-package-requests", userId] as const;

type PlanChoice = { id: string; name: string; price: number | null; plan_type: string | null; target_audience: string | null };

/**
 * The packages a request may change to: the public ones that fit the person it is for. A Visit Pass is
 * bought, not requested (Buy this pass), so only the monthly packages - plus the one the request names
 * now, whatever it is, so it always shows as the current choice.
 */
export function editablePackages<P extends PlanChoice>(plans: readonly P[], audience: AudienceFilter, currentId: string | null): P[] {
  return plansForAudience(plans, audience).filter((p) => !isVisitPass(p) || p.id === currentId);
}

/**
 * **Edit Package Request**: the member - or a guardian for a child - changes the package of a
 * request that is still Pending and has no invoice (`update_package_request`). There is no way to
 * call the request off here (the academy cancels it).
 */
export function EditPackageRequestDialog({ request, desktop, onClose }: {
  request: PackageRequest | null;
  desktop: boolean;
  onClose: () => void;
}) {
  const { user, profile } = useAuthContext();
  const queryClient = useQueryClient();
  const { data: plans = [] } = useMembershipPlans();
  const { data: family = [] } = useMyFamily();
  const [planId, setPlanId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (request) { setPlanId(request.planId); setError(""); }
  }, [request]);

  const open = !!request;
  const dob = request?.beneficiaryMemberId
    ? family.find((f) => f.id === request.beneficiaryMemberId)?.date_of_birth ?? null
    : profile?.date_of_birth ?? null;
  const choices = request ? editablePackages(plans as unknown as PlanChoice[], audienceForDob(dob).audience, request.planId) : [];
  const changed = !!planId && planId !== request?.planId;

  const save = async () => {
    if (!request || !planId || !changed) return;
    setSaving(true);
    const result = await updatePackageRequest(request.id, planId);
    setSaving(false);
    if (result.success === false) {
      setError(result.error);
      return;
    }
    toast({ title: "Request updated.", description: "The academy will confirm it and send your invoice." });
    void queryClient.invalidateQueries({ queryKey: memberPackageRequestsKey(user?.id) });
    onClose();
  };

  const close = () => { if (!saving) onClose(); };

  const body = request && (
    <>
      <div className="flex flex-col gap-1">
        <span className="text-[22px] font-bold text-white">Edit Package Request</span>
        <span className="text-[15px] leading-[1.5] text-portal-sub">
          {request.childName ? `For ${firstNameOf(request.childName)}` : "For you"} · You can change the package until the academy sends your invoice.
        </span>
      </div>
      <div className="flex flex-col gap-2" role="radiogroup" aria-label="Package">
        <span className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-sage">Package</span>
        {choices.map((p) => {
          const picked = p.id === planId;
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={picked}
              disabled={saving}
              onClick={() => { setPlanId(p.id); setError(""); }}
              className={cn(
                "flex min-h-14 w-full items-center gap-3 rounded-xl border bg-portal-bg px-4 py-3 text-left",
                picked ? "border-portal-sage" : "border-portal-edge hover:border-portal-edge-hi",
              )}
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[16px] font-bold text-white">{p.name}</span>
                {p.price != null && <span className="text-[14px] text-portal-sub">{formatIDR(Number(p.price))}</span>}
              </span>
              <span
                aria-hidden
                className={cn("h-5 w-5 flex-none rounded-full border-2", picked ? "border-portal-sage bg-portal-sage" : "border-portal-faint")}
              />
            </button>
          );
        })}
        {choices.length === 0 && <p className="m-0 text-[15px] text-portal-sub">No other package fits right now.</p>}
      </div>
      {error && <p role="alert" className="m-0 text-[15px] leading-[1.5]" style={{ color: statusToneColor("error") }}>{error}</p>}
      <div className={cn("flex gap-2.5", desktop ? "justify-end" : "flex-col-reverse")}>
        <PButton tier="secondary" disabled={saving} onClick={close} className={cn(SECONDARY_BTN, desktop ? "min-h-12 px-5 text-[15px]" : "min-h-[52px] w-full text-[16px]")}>
          Close
        </PButton>
        <PButton tier="primary" disabled={saving || !changed} onClick={save} className={cn(PRIMARY_BTN, "disabled:opacity-50", desktop ? "min-h-12 px-6 text-[16px]" : "min-h-[52px] w-full text-[17px]")}>
          {saving ? "Saving…" : "Save Changes"}
        </PButton>
      </div>
    </>
  );

  return desktop ? (
    <PortalDialog open={open} onOpenChange={(o) => !o && close()} width={480} label="Edit Package Request" className="gap-4">
      {body}
    </PortalDialog>
  ) : (
    <BottomSheet open={open} onClose={close} label="Edit Package Request" className="gap-4 px-4 pt-2.5 pb-[calc(34px+env(safe-area-inset-bottom))]">
      <div className="h-1 w-10 cursor-grab self-center rounded-full bg-portal-faint" />
      {body}
    </BottomSheet>
  );
}
