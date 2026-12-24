import { useState } from "react";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { useNavigate } from "react-router-dom";
import { useMemberContext } from "@/contexts/MemberContext";
import { useAuthContext } from "@/contexts/AuthContext";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { useChildConsents, useMyFamily, type ConsentRow, type FamilyRow } from "@/hooks/usePortalProfile";
import { CHILD_CONSENT_LABEL, CONSENT_TYPES } from "@/lib/familyPolicy";
import { getAgeFromDob } from "@/lib/agePolicy";
import { dayMonthYear, mediumDate } from "@/lib/portalFormat";
import { todayJakartaYmd, ymdInJakarta } from "@/lib/format";
import { whatsappLink } from "@/lib/whatsapp";
import { useAdminWhatsApp } from "@/hooks/useMembership";
import { cn } from "@/lib/utils";
import { beltName, beltRingColor, firstNameOf } from "@/components/portal/portalTheme";
import type { StatusTone } from "@/lib/statusTone";
import { Chip, PageTitle, PButton, PortalAvatar, SECONDARY_BTN } from "@/components/portal/PortalUI";
import { ProfileCard, ProfileLayout } from "@/components/portal/ProfileLayout";
import { AddChildDialog } from "@/components/portal/AddChildDialog";
import { FinishProfileCard } from "@/components/portal/FinishProfileCard";
import { SignedWaiversList } from "@/components/portal/SignedWaiversList";
import { PORTAL_PATHS } from "@/components/portal/portalRoutes";

/**
 * Family: everyone on the account from `get_my_family`, who is being shown, a switch per verified
 * member, each child's consents, and Add Child (`add_child_as_guardian` - the academy then verifies
 * the guardian). Only the academy can remove a family member. A rejected guardian link shows the
  * academy's reason and a WhatsApp the academy button - only an admin can undo a rejection.
 */

const CONSENT_LABEL = CHILD_CONSENT_LABEL;

function statusOf(m: FamilyRow): { label: string; tone: StatusTone; line: string } {
  if (isRejected(m)) {
    const day = m.decided_at ? ymdInJakarta(m.decided_at) : "";
    return { label: "Not verified", tone: "error", line: `The academy could not verify you as guardian${day ? ` on ${dayMonthYear(day)}` : ""}. Please contact the academy.` };
  }
  if (m.role === "child" && m.verification_status !== "verified")
    return { label: "Awaiting verification", tone: "warning", line: "The academy verifies you as guardian before you can book for this child. You can already ask for their package." };
  const ms = m.membership;
  if (!ms || !ms.plan) return { label: "No Membership", tone: "neutral", line: "No membership yet." };
  const end = ms.end_date?.slice(0, 10) ?? null;
  const expired = (ms.status || "").toLowerCase() !== "active" || (!!end && end < todayJakartaYmd());
  if (expired) return { label: "Expired", tone: "error", line: `${ms.plan}. ${end ? `Ended ${mediumDate(end)}.` : "Ended."}` };
  return { label: "Active", tone: "success", line: `${ms.plan}. ${end ? `Ends ${mediumDate(end)}.` : "Active."}` };
}

const isRejected = (m: FamilyRow) => m.role === "child" && m.verification_status === "rejected";

/** A child the guardian may fill in details for and see signed copies of (the academy has verified the link). */
const isVerifiedChild = (m: FamilyRow) => m.role === "child" && m.verification_status === "verified";

/** The academy's reason on a rejected link, without a trailing full stop (the line adds one). */
const reasonOf = (m: FamilyRow) => (isRejected(m) ? (m.rejection_reason || "").trim().replace(/\.+$/, "") : "");

/** The opening line of the WhatsApp chat about a rejected link (the parent can still edit it). */
const rejectedChatText = (guardian: string, m: FamilyRow) =>
  `Hi, this is ${guardian || "a parent"}. The academy could not verify me as ${firstNameOf(m.full_name)}'s guardian. Could you help me with this?`;

/** A child the parent may ask a package for (rejected links cannot). */
const canChoosePackage = (m: FamilyRow) => m.role === "child" && m.verification_status !== "rejected";
/** The plan list, with the child preselected in "Who is this for?". */
const packagesFor = (m: FamilyRow) => `${PORTAL_PATHS.membership}/plans?for=${m.id}`;

const relationOf = (m: FamilyRow) => {
  if (m.role === "self") return "You";
  const age = getAgeFromDob(m.date_of_birth);
  return age != null ? `Your child, age ${age}` : "Your child";
};

function consentsFor(rows: ConsentRow[], memberId: string) {
  return CONSENT_TYPES.map((t) => {
    const r = rows.find((c) => c.member_id === memberId && c.consent_type === t && !c.withdrawn_at);
    return { label: CONSENT_LABEL[t][0], on: !!r, when: r ? dayMonthYear(r.granted_at.slice(0, 10)) : "Not given" };
  });
}

export default function Family() {
  const desktop = useIsPortalDesktop();
  const { profile } = useAuthContext();
  const navigate = useNavigate();
  const { activeMemberId, setActiveMemberId } = useMemberContext();
  const familyQ = useMyFamily();
  const { data: family = [], isPending } = familyQ;
  const failed = loadFailed(familyQ);
  const failure = <PortalLoadFailed title="Couldn't load your family" safety={LOAD_SAFETY.family} page="My Family" queries={[familyQ]} />;
  const childIds = family.filter((m) => m.role === "child").map((m) => m.id);
  const { data: consents = [] } = useChildConsents(childIds);
  const [addOpen, setAddOpen] = useState(false);
  const guardian = firstNameOf((profile as any)?.full_name);
  const { data: whatsapp } = useAdminWhatsApp();
  const canSwitch = (m: FamilyRow) => m.role === "self" || m.verification_status === "verified";
  /** wa.me link for a rejected link's chat, or null when the academy has no usable number. */
  const chatFor = (m: FamilyRow) => (isRejected(m) ? whatsappLink(whatsapp as string | null, rejectedChatText(guardian, m)) : null);
  const openChat = (url: string) => window.open(url, "_blank", "noopener,noreferrer");

  if (desktop)
    return (
      <ProfileLayout section="family">
        <ProfileCard title="Family" className="gap-3">
          <p className="m-0 text-[15px] leading-[1.5] text-portal-sub">{guardian} manages bookings, payments and friends for the children on this account.</p>
          {failed ? failure : isPending ? <PortalPageLoading /> : family.map((m) => {
            const st = statusOf(m);
            const on = m.id === activeMemberId;
            const reason = reasonOf(m);
            const chat = chatFor(m);
            return (
              <div key={m.id} className="flex items-center gap-3.5 border-t border-portal-line py-3.5">
                <PortalAvatar photo={m.profile_photo_url} name={m.full_name} size={48} ring={beltRingColor(m.belt_rank)} ringWidth={3} fontSize={15} />
                <span className="flex flex-1 flex-col gap-0.5">
                  <span className="text-[16px] font-semibold">{m.full_name}</span>
                  <span className="text-[14px] text-portal-sub">{relationOf(m)} · {beltName(m.belt_rank)} · {st.line}</span>
                  {reason && <span className="text-[14px] text-portal-sub">Reason: {reason}.</span>}
                </span>
                {on && <span className="rounded-full border border-[rgba(141,176,151,.3)] bg-[rgba(141,176,151,.10)] px-2 py-0.5 text-[12px] text-portal-sage">Viewing</span>}
                {!canSwitch(m) && <Chip tone={st.tone} className="font-normal">{st.label}</Chip>}
                {canChoosePackage(m) && (
                  <PButton tier="secondary" onClick={() => navigate(packagesFor(m))} className={cn(SECONDARY_BTN, "min-h-10 whitespace-nowrap px-3.5 text-[14px]")}>Choose a package</PButton>
                )}
                {canSwitch(m) && !on && (
                  <PButton tier="secondary" onClick={() => setActiveMemberId(m.id)} className={cn(SECONDARY_BTN, "min-h-10 px-3.5 text-[14px]")}>Switch to</PButton>
                )}
                {chat && (
                  <PButton tier="secondary" onClick={() => openChat(chat)} className={cn(SECONDARY_BTN, "min-h-10 whitespace-nowrap px-3.5 text-[14px]")}>WhatsApp the academy</PButton>
                )}
              </div>
            );
          })}
          {family.filter(isVerifiedChild).map((m) => (
            <div key={`ready-${m.id}`} className="flex flex-col gap-3 border-t border-portal-line pt-4">
              <FinishProfileCard memberId={m.id} isChild name={m.full_name} />
              <SignedWaiversList members={[{ id: m.id, name: m.full_name ?? "Your child", isChild: true }]} />
            </div>
          ))}
          <PButton tier="secondary" onClick={() => setAddOpen(true)} className={cn(SECONDARY_BTN, "min-h-12 self-start px-5 text-[15px]")}>Add a family member</PButton>
          <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">For members under 18. Only the academy can remove a family member.</p>
        </ProfileCard>
        <AddChildDialog open={addOpen} onOpenChange={setAddOpen} desktop />
      </ProfileLayout>
    );

  return (
    <div className="flex flex-col gap-5 animate-portal-in">
      <PageTitle desktop={false}>My Family</PageTitle>
      <p className="-mt-2 m-0 text-[16px] leading-[1.5] text-portal-sub">Everyone on your account. Choose whose classes and membership the app shows.</p>
      {failed ? failure : isPending ? <PortalPageLoading /> : (
        <div className="flex flex-col gap-3">
          {family.map((m) => {
            const st = statusOf(m);
            const on = m.id === activeMemberId;
            const c = m.role === "child" ? consentsFor(consents, m.id) : [];
            const reason = reasonOf(m);
            const chat = chatFor(m);
            return (
              <div key={m.id} className="flex flex-col gap-3.5 border-t border-portal-line px-0.5 pt-4">
                <div className="flex items-center gap-3">
                  <PortalAvatar photo={m.profile_photo_url} name={m.full_name} size={42} ring={beltRingColor(m.belt_rank)} ringWidth={3} fontSize={16} />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="line-clamp-2 text-[18px] font-extrabold text-white">{m.full_name}</span>
                    <span className="truncate text-[14px] text-portal-sub">{relationOf(m)} · {beltName(m.belt_rank)}</span>
                  </div>
                  <Chip tone={st.tone} shape="md" className="flex-none">{st.label}</Chip>
                </div>
                <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">{st.line}</p>
                {reason && <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">Reason: {reason}.</p>}
                {c.length > 0 && (
                  <div className="flex flex-col gap-2 border-t border-portal-line pt-3">
                    <span className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-sub">Consents</span>
                    {c.map((x) => (
                      <div key={x.label} className="flex items-center gap-2">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={x.on ? "#4ade80" : "#6b6b6b"} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="flex-none" aria-hidden>
                          <path d={x.on ? "M20 6 9 17l-5-5" : "M18 6 6 18M6 6l12 12"} />
                        </svg>
                        <span className="flex-1 text-[14px] text-white">{x.label}</span>
                        <span className="whitespace-nowrap text-[13px] text-portal-sub">{x.when}</span>
                      </div>
                    ))}
                  </div>
                )}
                {on && (
                  <div className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-[rgba(141,176,151,.3)] bg-[rgba(141,176,151,.1)]">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M20 6 9 17l-5-5" /></svg>
                    <span className="text-[15px] font-bold uppercase tracking-[.06em] text-portal-sage">Showing now</span>
                  </div>
                )}
                {!on && canSwitch(m) && (
                  <PButton tier="secondary" onClick={() => setActiveMemberId(m.id)} className="min-h-12 w-full whitespace-nowrap rounded-xl border border-portal-edge bg-portal-card text-[16px] font-bold text-white">
                    Show {m.role === "self" ? "your" : `${firstNameOf(m.full_name)}’s`} classes
                  </PButton>
                )}
                {canChoosePackage(m) && (
                  <PButton tier="secondary" onClick={() => navigate(packagesFor(m))} className="min-h-12 w-full whitespace-nowrap rounded-xl border border-portal-edge bg-portal-card text-[16px] font-bold text-white">
                    Choose a package for {firstNameOf(m.full_name)}
                  </PButton>
                )}
                {chat && (
                  <PButton tier="secondary" onClick={() => openChat(chat)} className="min-h-12 w-full whitespace-nowrap rounded-xl border border-portal-edge bg-portal-card text-[16px] font-bold text-white">
                    WhatsApp the academy
                  </PButton>
                )}
                {isVerifiedChild(m) && <FinishProfileCard memberId={m.id} isChild name={m.full_name} />}
                {isVerifiedChild(m) && <SignedWaiversList members={[{ id: m.id, name: m.full_name ?? "Your child", isChild: true }]} />}
              </div>
            );
          })}
        </div>
      )}
      <button type="button" onClick={() => setAddOpen(true)} className="flex min-h-14 w-full items-center gap-3 rounded-xl border-2 border-dashed border-portal-faint bg-transparent px-4 py-2 text-left">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
        <span className="text-[16px] font-bold text-portal-sage">Add Child</span>
      </button>
      <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">For members under 18. Only the academy can remove a family member.</p>
      <AddChildDialog open={addOpen} onOpenChange={setAddOpen} desktop={false} />
    </div>
  );
}
