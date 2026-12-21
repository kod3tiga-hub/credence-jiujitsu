import { useMemo, useState, type ReactNode } from "react";
import { RecordRowLink, useRecordPathResolver } from "@/components/admin/RecordLink";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { CalendarPlus, CreditCard, Pencil, UserCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import BeltAvatar from "@/components/shared/BeltAvatar";
import { StatusChip } from "@/components/shared/StatusChip";
import { FamilyIconAction, FamilyRow, GuardianLinkRow } from "@/components/admin/family/GuardianLinkRow";
import AddChildDialog from "@/components/admin/family/AddChildDialog";
import AdminBookingDialog from "@/components/admin/bookings/AdminBookingDialog";
import ConvertToAccountDialog from "@/components/admin/family/ConvertToAccountDialog";
import EditMemberDialog from "@/components/admin/family/EditMemberDialog";
import GrantMembershipDialog from "@/components/admin/family/GrantMembershipDialog";
import PackageRequestInvoiceDialog from "@/components/admin/memberships/PackageRequestInvoiceDialog";
import { usePendingPackageRequests } from "@/hooks/usePackageRequests";
import { ADMIN_BOOKING_REFUSAL_LABEL } from "@/lib/adminBookingEligibility";
import { getAgeFromDob, getMemberAudience } from "@/lib/agePolicy";
import { usablePackages, type PackageRow } from "@/lib/classAccess";
import { canRegisterIndependently, CHILD_CONSENT_LABEL, INDEPENDENT_ACCOUNT_AGE, isEligibleForOwnAccount, type ConsentType } from "@/lib/familyPolicy";
import { FORM_LABEL_CLS } from "@/lib/formStyles";
import { todayJakartaYmd } from "@/lib/format";
import { guardianLinkAgeLabel, VERIFY_LINK_FIRST } from "@/lib/guardianLinkStatus";
import { displayMembership } from "@/lib/membershipStatus";
import {
  linksFromChildren,
  linksFromGuardians,
  type FamilySubject,
  type GuardianLinkView,
} from "@/services/members/guardianLinks";
import type { PackageRequest } from "@/services/memberships/packageRequestService";

/**
 * Member Detail → Family: every guardian link as a `GuardianLinkRow` (on a child its guardians, on
 * a guardian its children), verified or rejected right here, plus the per-child actions. Until the
 * child has a **verified** guardian link, Grant / Change membership and Book class are disabled
 * with the reason - the database refuses them too (`admin_booking_refusal`,
 * `admin_grant_member_membership`). With a waiting package request and the Payments grant
 * (`canInvoice`), Verify becomes **Verify & create invoice**.
 */

type FamilyEntry = Record<string, unknown>;
export interface MemberFamily {
  guardians: FamilyEntry[];
  children: FamilyEntry[];
  siblings: FamilyEntry[];
}

interface ChildFacts {
  membershipLabel: string | null;
  /** A package the child can book with, today or once a queued one starts. */
  hasUsablePackage: boolean;
  /** At least one of the child's guardian links - with any guardian - is Verified. */
  hasVerifiedGuardian: boolean;
  consents: { id: string; type: string; withdrawn: boolean }[];
}

const SECONDARY_BTN_CLS =
  "rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors flex items-center gap-2";

const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const shortDate = (ymd: string) =>
  new Date(`${ymd.slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

const consentLabel = (type: string) =>
  CHILD_CONSENT_LABEL[type as ConsentType]?.[0] ?? type.charAt(0).toUpperCase() + type.slice(1).replace(/_/g, " ");

/** The kids program is decided by age, not `member_type`; unknown age falls back to the type. */
const inKidsProgram = (dob: string | null, memberType: string | null) =>
  dob ? getMemberAudience(dob) === "kids" : memberType !== "adult";

/** Each child's running package, guardian links and consents, for the rows and their locks. */
async function fetchChildFacts(ids: string[]): Promise<Record<string, ChildFacts>> {
  const [memberships, links, consents] = await Promise.all([
    supabase
      .from("user_memberships")
      .select("member_id, status, start_date, end_date, bookings_remaining, plan:membership_plans!user_memberships_plan_id_fkey(name, plan_type)")
      .in("member_id", ids)
      .in("status", ["active", "pending"])
      .order("created_at", { ascending: false }),
    supabase
      .from("guardian_relationships")
      .select("member_id, verification_status")
      .in("member_id", ids),
    supabase
      .from("consent_records")
      .select("id, member_id, consent_type, withdrawn_at")
      .in("member_id", ids)
      .order("granted_at", { ascending: true }),
  ]);
  if (memberships.error) throw memberships.error;
  if (links.error) throw links.error;
  if (consents.error) throw consents.error;

  const facts: Record<string, ChildFacts> = Object.fromEntries(
    ids.map((id) => [id, { membershipLabel: null, hasUsablePackage: false, hasVerifiedGuardian: false, consents: [] }]),
  );
  type Row = PackageRow & { member_id: string | null; plan: (PackageRow["plan"] & { name: string | null }) | null };
  const today = todayJakartaYmd();
  for (const id of ids) {
    const rows = ((memberships.data ?? []) as Row[]).filter((m) => m.member_id === id);
    // The package running today - a renewal paid ahead is the newest row, not the current one.
    const shown = displayMembership(rows) ?? rows[0];
    if (shown) {
      const status = shown.status === "active" ? "" : ` (${shown.status})`;
      const exp = shown.end_date ? ` · exp ${shortDate(shown.end_date)}` : "";
      facts[id].membershipLabel = `${shown.plan?.name || "Membership"}${status}${exp}`;
    }
    // Any session date: a package queued to start later still makes the child bookable then.
    facts[id].hasUsablePackage = usablePackages(rows, today, "9999-12-31").length > 0;
  }
  for (const l of links.data ?? []) {
    if (l.verification_status === "verified" && facts[l.member_id]) facts[l.member_id].hasVerifiedGuardian = true;
  }
  for (const c of consents.data ?? []) {
    facts[c.member_id]?.consents.push({ id: c.id, type: c.consent_type, withdrawn: !!c.withdrawn_at });
  }
  return facts;
}

/** The child's consents, for the status chip's tooltip ("Consents: Training, Photo (withdrawn)"). */
function consentFactLines(facts: ChildFacts | undefined): string[] {
  if (!facts?.consents.length) return [];
  return [`Consents: ${facts.consents.map((c) => `${consentLabel(c.type)}${c.withdrawn ? " (withdrawn)" : ""}`).join(", ")}`];
}

function membershipMeta(facts: ChildFacts | undefined): ReactNode {
  return facts?.membershipLabel ? <span className="font-medium text-foreground">{facts.membershipLabel}</span> : "No package";
}

export function MemberFamilyTab({
  subject,
  isChild,
  family,
  canDecide,
  canInvoice = false,
}: {
  /** The member the page is about. */
  subject: FamilySubject;
  /** The page is a child member (no login of its own). */
  isChild: boolean;
  family: MemberFamily;
  /** May verify / reject guardian links (admin, or a moderator with the Members grant). */
  canDecide: boolean;
  /** May read package requests and create their invoice (the Payments grant). */
  canInvoice?: boolean;
}) {
  const resolveRecord = useRecordPathResolver();
  const [addOpen, setAddOpen] = useState(false);
  const [grantTarget, setGrantTarget] = useState<{ id: string; name: string; kids: boolean } | null>(null);
  const [bookTarget, setBookTarget] = useState<{ id: string; name: string } | null>(null);
  const [editTargetId, setEditTargetId] = useState<string | null>(null);
  const [convertTarget, setConvertTarget] = useState<{ id: string; name: string } | null>(null);
  const [invoiceTarget, setInvoiceTarget] = useState<{ request: PackageRequest; dob: string | null } | null>(null);
  const { data: pendingRequests = [] } = usePendingPackageRequests(canInvoice && canDecide);
  /** The oldest request this guardian sent for this child that still waits for an invoice. */
  const waitingRequestFor = (link: GuardianLinkView) =>
    [...pendingRequests]
      .reverse()
      .find((r) => r.beneficiaryMemberId === link.childMemberId && r.userId === link.guardianDetailId) ?? null;

  const guardianLinks = useMemo(() => linksFromGuardians(family.guardians ?? [], subject), [family.guardians, subject]);
  const childLinks = useMemo(() => linksFromChildren(family.children ?? [], subject), [family.children, subject]);
  const siblings = family.siblings ?? [];

  // Child ids whose facts the rows show: the guardian's children, and the page itself on a child.
  const childIds = useMemo(() => {
    const ids = childLinks.map((l) => l.childMemberId).filter((id): id is string => !!id);
    if (isChild && subject.memberId) ids.unshift(subject.memberId);
    return [...new Set(ids)].sort();
  }, [childLinks, isChild, subject.memberId]);
  const { data: facts = {} } = useQuery({
    // Under "member-detail", so every family write (invalidateFamilyViews) refreshes it.
    queryKey: ["admin", "member-detail", "family-child-facts", childIds.join(",")],
    enabled: childIds.length > 0,
    staleTime: 0,
    queryFn: () => fetchChildFacts(childIds),
  });

  const childTypeById = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const c of family.children ?? []) if (str(c.member_id)) map.set(String(c.member_id), str(c.member_type));
    return map;
  }, [family.children]);

  // Add child: on an account that may be a guardian - an adult account, never a child member.
  const canAddChild = !isChild && !!subject.accountId && canRegisterIndependently(subject.dateOfBirth);

  /**
   * The child's buttons, always all four. `verifiedFallback` stands in for the facts
   * until they load: the links the page already has.
   */
  const childActions = (
    child: { id: string; name: string; dob: string | null; memberType: string | null },
    verifiedFallback: boolean,
  ): ReactNode => {
    const kids = inKidsProgram(child.dob, child.memberType);
    const childFacts = facts[child.id];
    const verified = childFacts ? childFacts.hasVerifiedGuardian : verifiedFallback;
    const hasMembership = !!childFacts?.membershipLabel;
    const lockReason = verified ? null : VERIFY_LINK_FIRST;
    const bookReason =
      lockReason ??
      (childFacts && !childFacts.hasUsablePackage ? `${ADMIN_BOOKING_REFUSAL_LABEL.no_package}. Grant a membership first.` : null);
    const age = getAgeFromDob(child.dob);
    const convertReason = isEligibleForOwnAccount(child.dob)
      ? null
      : age !== null
        ? `Opens at ${INDEPENDENT_ACCOUNT_AGE}. ${child.name} is ${age}.`
        : "Add the birth date first (Edit profile).";
    return (
      <>
        <FamilyIconAction
          data-help="family-grant"
          icon={CreditCard}
          label={hasMembership ? "Change membership" : "Grant membership"}
          disabledReason={lockReason}
          onClick={() => setGrantTarget({ id: child.id, name: child.name, kids })}
        />
        <FamilyIconAction
          data-help="family-book"
          icon={CalendarPlus}
          label="Book class"
          disabledReason={bookReason}
          onClick={() => setBookTarget({ id: child.id, name: child.name })}
        />
        <FamilyIconAction
          data-help="family-menu-edit"
          icon={Pencil}
          label="Edit profile"
          onClick={() => setEditTargetId(child.id)}
        />
        <FamilyIconAction
          data-help="family-menu-convert"
          icon={UserCheck}
          label="Convert to own account"
          disabledReason={convertReason}
          onClick={() => setConvertTarget({ id: child.id, name: child.name })}
        />
      </>
    );
  };

  const section = (title: string, count: number | null, body: ReactNode, action?: ReactNode) => (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className={FORM_LABEL_CLS}>
          {title}
          {count !== null && <span className="text-muted-foreground/60"> ({count})</span>}
        </p>
        {action}
      </div>
      {body}
    </div>
  );

  const linkRows = (links: GuardianLinkView[], side: "child" | "guardian") => (
    <div className="space-y-2">
      {links.map((link) => {
        const childId = link.childMemberId;
        // On a guardian's page each child row carries that child's actions; on a child's page
        // they are in the Child member row, once, however many guardians the child has.
        const perChild = side === "guardian" && childId;
        return (
          <GuardianLinkRow
            key={link.relationshipId}
            link={link}
            subject={side}
            canDecide={canDecide}
            meta={perChild ? membershipMeta(facts[childId]) : undefined}
            facts={perChild ? consentFactLines(facts[childId]) : []}
            waitingRequest={canInvoice ? waitingRequestFor(link) : null}
            onInvoice={(request) => setInvoiceTarget({ request, dob: link.childDateOfBirth })}
            actions={
              perChild
                ? childActions(
                    { id: childId, name: link.childName, dob: link.childDateOfBirth, memberType: childTypeById.get(childId) ?? null },
                    link.status === "verified",
                  )
                : undefined
            }
          />
        );
      })}
    </div>
  );

  const addChildButton = canAddChild ? (
    <button type="button" data-help="member-detail-add-child" onClick={() => setAddOpen(true)} className={SECONDARY_BTN_CLS}>
      <span className="text-xl leading-none">+</span>Add child
    </button>
  ) : null;

  const nothing = guardianLinks.length === 0 && childLinks.length === 0 && siblings.length === 0;
  const subjectFacts = subject.memberId ? facts[subject.memberId] : undefined;
  const subjectAge = guardianLinkAgeLabel(subject.dateOfBirth);

  return (
    <div className="space-y-6">
      {isChild && subject.memberId &&
        section(
          "Child member",
          null,
          <FamilyRow
            data-help="member-detail-child-actions"
            avatar={
              <BeltAvatar
                imageUrl={subject.photoUrl || ""}
                beltRank={(subject.beltRank || undefined) as never}
                stripes={subject.beltStripes ?? 0}
                division="kids"
                size="sm"
                name={subject.name}
              />
            }
            title={subject.name}
            chip={
              subjectFacts && !subjectFacts.hasVerifiedGuardian ? (
                <StatusChip tone="warning" className="px-2 text-[11px]">No verified guardian</StatusChip>
              ) : undefined
            }
            meta={<>{subjectAge ?? "Age not recorded"} · {membershipMeta(subjectFacts)}</>}
            actions={childActions(
              { id: subject.memberId, name: subject.name, dob: subject.dateOfBirth, memberType: "child" },
              guardianLinks.some((l) => l.status === "verified"),
            )}
          />,
        )}

      {guardianLinks.length > 0 && section("Guardians", guardianLinks.length, linkRows(guardianLinks, "child"))}

      {(childLinks.length > 0 || canAddChild) &&
        section(
          "Children",
          childLinks.length,
          childLinks.length > 0 ? (
            linkRows(childLinks, "guardian")
          ) : (
            <p className="rounded-xl bg-muted/30 p-6 text-center text-sm text-muted-foreground">
              No children linked. Use <span className="font-semibold text-foreground">Add child</span> to create a child member with this guardian.
            </p>
          ),
          addChildButton,
        )}

      {siblings.length > 0 &&
        section(
          "Siblings",
          siblings.length,
          <div className="space-y-2">
            {siblings.map((s) => {
              const memberId = str(s.member_id);
              const name = str(s.full_name) ?? "Sibling";
              const kids = s.member_type === "child";
              return (
                // The whole card is a real link to the sibling's page; plain without a member id.
                <div
                  key={memberId ?? name}
                  data-help="member-detail-family-card"
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl bg-card border border-border px-3 py-2.5 text-left",
                    resolveRecord({ type: "member", id: memberId }) && "relative cursor-pointer hover:border-accent/50 transition-colors",
                  )}
                >
                  <BeltAvatar
                    imageUrl={str(s.profile_photo_url) ?? ""}
                    beltRank={(str(s.belt_rank) ?? undefined) as never}
                    stripes={typeof s.belt_stripes === "number" ? s.belt_stripes : 0}
                    division={kids ? "kids" : "adult"}
                    size="sm"
                    name={name}
                  />
                  <div className="min-w-0">
                    <p data-help-private className="text-sm font-semibold truncate">
                      <RecordRowLink to={{ type: "member", id: memberId }}>{name}</RecordRowLink>
                    </p>
                    <p className="text-xs text-muted-foreground truncate">{kids ? "Kids" : "Adults"}</p>
                  </div>
                </div>
              );
            })}
          </div>,
        )}

      {nothing && !canAddChild && !isChild && (
        <p className="text-center py-12 text-muted-foreground">No family relationships recorded.</p>
      )}
      {isChild && guardianLinks.length === 0 && (
        <p className="text-center py-6 text-sm text-muted-foreground">No guardian is linked to this child.</p>
      )}

      {canAddChild && subject.accountId && (
        <AddChildDialog
          open={addOpen}
          onOpenChange={setAddOpen}
          fixedGuardian={{ accountId: subject.accountId, name: subject.name }}
        />
      )}
      <GrantMembershipDialog
        open={grantTarget != null}
        onOpenChange={(v) => { if (!v) setGrantTarget(null); }}
        memberId={grantTarget?.id || null}
        memberName={grantTarget?.name || ""}
        preferKids={grantTarget?.kids ?? true}
      />
      <AdminBookingDialog
        open={bookTarget != null}
        onOpenChange={(v) => { if (!v) setBookTarget(null); }}
        initialMember={bookTarget ? { kind: "child", id: bookTarget.id } : undefined}
      />
      <EditMemberDialog
        open={editTargetId != null}
        onOpenChange={(v) => { if (!v) setEditTargetId(null); }}
        memberId={editTargetId}
      />
      <PackageRequestInvoiceDialog
        request={invoiceTarget?.request ?? null}
        beneficiaryDob={invoiceTarget?.dob}
        onClose={() => setInvoiceTarget(null)}
      />
      <ConvertToAccountDialog
        open={convertTarget != null}
        onOpenChange={(v) => { if (!v) setConvertTarget(null); }}
        memberId={convertTarget?.id || null}
        memberName={convertTarget?.name || ""}
      />
    </div>
  );
}
