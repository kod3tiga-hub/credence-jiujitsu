import { Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMemberContext } from "@/contexts/MemberContext";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { checklistTitle, firstNameOf, isChecklistKey, whoseOf } from "@/lib/profileChecklist";
import { PageTitle, PButton, PRIMARY_BTN } from "@/components/portal/PortalUI";
import { PortalPageLoading } from "@/components/portal/PortalLoadState";
import { PORTAL_PATHS } from "@/components/portal/portalRoutes";
import { CompleteItemForm } from "@/components/portal/CompleteForms";
import { cn } from "@/lib/utils";

/**
 * `/user/complete/:item`: one checklist item as its own page - the
 * emergency contact and medical info (`safety`), belt and experience (`bjj`), signing the waiver
 * (`waiver`), or one optional field. A notification, the Home card and Family open it; a child's
 * carries `?for=<member id>`, and no `for` always means the account holder (never whoever the switcher
 * has selected, so a reminder opens the right person's form).
 */
export default function CompleteProfile() {
  const { item } = useParams();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const desktop = useIsPortalDesktop();
  const { members, isLoading } = useMemberContext();

  if (!isChecklistKey(item)) return <Navigate to={PORTAL_PATHS.home} replace />;
  if (isLoading) return <PortalPageLoading />;

  const forId = search.get("for");
  const person = members.find((m) => (forId ? m.id === forId : m.relation === "self"));
  if (!person) {
    return (
      <div className="mx-auto flex w-full max-w-[560px] flex-col gap-4 animate-portal-in">
        <PageTitle desktop={desktop}>Finish Your Profile</PageTitle>
        <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">
          We couldn't find this person on your account. The academy verifies a guardian before you can fill in a child's details.
        </p>
        <PButton tier="primary" onClick={() => navigate(PORTAL_PATHS.home)} className={cn(PRIMARY_BTN, "min-h-12 self-start px-6 text-[15px]")}>Back to Home</PButton>
      </div>
    );
  }

  const isChild = person.relation === "child";
  const first = firstNameOf(person.full_name);
  const done = () => navigate(isChild ? PORTAL_PATHS.family : PORTAL_PATHS.home, { replace: true });

  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-col gap-5 animate-portal-in">
      <div className="flex flex-col gap-1.5">
        <PageTitle desktop={desktop}>{checklistTitle(item, isChild)}</PageTitle>
        {isChild && <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">For {person.full_name}</p>}
      </div>
      <CompleteItemForm
        key={`${item}-${person.id}`}
        item={item}
        memberId={person.id}
        isChild={isChild}
        whose={whoseOf(isChild ? first : null)}
        memberName={person.full_name ?? undefined}
        onDone={done}
      />
    </div>
  );
}
