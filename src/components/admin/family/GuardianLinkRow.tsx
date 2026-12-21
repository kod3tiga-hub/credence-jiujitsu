import { useState, type ComponentType, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, XCircle } from "lucide-react";
import BeltAvatar from "@/components/shared/BeltAvatar";
import { StatusChip } from "@/components/shared/StatusChip";
import { useConfirm } from "@/components/shared/ConfirmDialogProvider";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { RejectGuardianLinkDialog } from "@/components/admin/family/RejectGuardianLinkDialog";
import { useDecideGuardianLink } from "@/hooks/useMemberAttention";
import { bookingDateLabel, ymdInJakarta } from "@/lib/format";
import {
  canRejectGuardianLink,
  canVerifyGuardianLink,
  guardianLinkAddedByLabel,
  guardianLinkStatusMeta,
  guardianRelationshipLabel,
  guardianLinkAgeLabel,
  verifyGuardianConfirm,
} from "@/lib/guardianLinkStatus";
import { NAME_LINK_CLS } from "@/lib/formStyles";
import { membershipStatusMeta } from "@/lib/membershipStatus";
import { STATUS_TONE_NOTE_CLASS } from "@/lib/statusTone";
import { cn } from "@/lib/utils";
import type { GuardianLinkView } from "@/services/members/guardianLinks";
import type { PackageRequest } from "@/services/memberships/packageRequestService";

/**
 * Member Detail → Family as rows: one full-width row per guardian link,
 * like a Members List row - avatar, name and the link's `StatusChip`, one grey line, the
 * rejection line when rejected, and every action as an icon button with a tooltip. An action
 * that does not apply stays **visible and disabled**, its reason in the tooltip, so the
 * admin always sees what is possible and why not.
 */

const dateLabel = (timestamp: string | null) => {
  const ymd = ymdInJakarta(timestamp);
  return ymd ? bookingDateLabel(ymd) : "—";
};

const ROW_ACTION_CLS = "h-8 w-8 hover:bg-accent/10 hover:text-foreground disabled:opacity-35";

/**
 * A row action: ghost icon button + tooltip. With a
 * `disabledReason` the button is disabled and the tooltip says why; the span keeps the tooltip
 * reachable, since a disabled button gets no pointer events.
 */
export function FamilyIconAction({
  icon: Icon,
  label,
  onClick,
  disabledReason,
  busy,
  destructive,
  iconClassName,
  "data-help": dataHelp,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  onClick: () => void;
  disabledReason?: string | null;
  busy?: boolean;
  destructive?: boolean;
  iconClassName?: string;
  "data-help"?: string;
}) {
  const disabled = !!disabledReason || !!busy;
  return (
    <Tooltip delayDuration={0}>
      <TooltipTrigger asChild>
        <span className="inline-flex">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            data-help={dataHelp}
            disabled={disabled}
            aria-label={disabledReason ? `${label}: ${disabledReason}` : label}
            onClick={onClick}
            className={cn(ROW_ACTION_CLS, destructive && "hover:bg-destructive/10")}
          >
            <Icon className={cn("h-4 w-4", iconClassName)} />
          </Button>
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-[240px]">
        {disabledReason ? (
          <>
            <span className="font-semibold">{label}</span>
            <span className="block text-muted-foreground">{disabledReason}</span>
          </>
        ) : (
          label
        )}
      </TooltipContent>
    </Tooltip>
  );
}

/** The row frame shared by guardian links, the *Child member* row and siblings. */
export function FamilyRow({
  avatar,
  title,
  chip,
  meta,
  note,
  actions,
  className,
  ...rest
}: {
  avatar: ReactNode;
  title: ReactNode;
  chip?: ReactNode;
  meta?: ReactNode;
  note?: ReactNode;
  actions?: ReactNode;
  className?: string;
  [data: `data-${string}`]: string | undefined;
}) {
  return (
    <div {...rest} className={cn("rounded-xl bg-card border border-border px-3 py-2.5 scroll-mt-24", className)}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex flex-1 min-w-0 items-center gap-3">
          {avatar}
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <p data-help-private className="text-sm font-semibold text-foreground truncate">{title}</p>
              {chip}
            </div>
            {meta && <p className="text-xs text-muted-foreground">{meta}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-0.5 sm:shrink-0 sm:justify-end">{actions}</div>}
      </div>
      {note}
    </div>
  );
}

/** The link's facts that do not fit the grey line: in the status chip's tooltip. */
function linkFactLines(link: GuardianLinkView, extra: readonly string[]): string[] {
  const lines = [`Added by ${guardianLinkAddedByLabel(link.addedBy)} · Requested ${dateLabel(link.requestedAt)}`];
  if (link.status === "verified" && link.decidedAt) lines.push(`Verified ${dateLabel(link.decidedAt)}`);
  if (link.childDateOfBirth) lines.push(`Born ${bookingDateLabel(link.childDateOfBirth)}`);
  lines.push(`Guardian's membership: ${membershipStatusMeta(link.guardianMembershipStatus).label}`);
  return [...lines, ...extra];
}

/**
 * One guardian link. The **same row** sits on the guardian's and on the child's
 * Family tab; `subject` says which of the two the page is about, so that name is not a link
 * back to the page itself. Verify asks first; with `waitingRequest` (a package request
 * from this guardian for this child) and `onInvoice` it is **Verify & create invoice**:
 * the confirmation names the package and, once verified, `onInvoice` opens Create Invoice.
 * Reject opens the reason dialog, which says how many upcoming bookings it cancels.
 * `meta` adds to the grey line (the child's package), `facts` to the chip's tooltip
 * (consents), `actions` the per-child buttons.
 */
export function GuardianLinkRow({
  link,
  subject,
  canDecide = true,
  meta,
  facts = [],
  actions,
  waitingRequest,
  onInvoice,
}: {
  link: GuardianLinkView;
  subject: "child" | "guardian";
  /** False disables Verify / Reject (no write grant); the server refuses them anyway. */
  canDecide?: boolean;
  meta?: ReactNode;
  facts?: readonly string[];
  actions?: ReactNode;
  waitingRequest?: PackageRequest | null;
  onInvoice?: (request: PackageRequest) => void;
}) {
  const confirm = useConfirm();
  const [rejecting, setRejecting] = useState(false);
  const decide = useDecideGuardianLink((decision) => {
    if (decision.status === "rejected") setRejecting(false);
  });

  const status = guardianLinkStatusMeta(link.status);
  const age = guardianLinkAgeLabel(link.childDateOfBirth);

  const childName =
    subject !== "child" && link.childMemberId ? (
      <Link to={`/admin/members/${link.childMemberId}`} className={NAME_LINK_CLS}>{link.childName}</Link>
    ) : (
      link.childName
    );
  const guardianName =
    subject !== "guardian" && link.guardianDetailId ? (
      <Link to={`/admin/members/${link.guardianDetailId}`} className={NAME_LINK_CLS}>{link.guardianName}</Link>
    ) : (
      link.guardianName
    );

  const noGrant = "You need access to Members to decide a guardian link.";
  const verifyReason = !canDecide ? noGrant : !canVerifyGuardianLink(link.status) ? "Already verified." : null;
  const rejectReason = !canDecide
    ? noGrant
    : !canRejectGuardianLink(link.status)
      ? "Already rejected. Verify undoes it."
      : null;

  const invoiceRequest = waitingRequest && onInvoice ? waitingRequest : null;
  const verify = async () => {
    const yes = await confirm(verifyGuardianConfirm(link.guardianName, link.childName, invoiceRequest));
    if (!yes) return;
    decide.mutate(
      { relationshipId: link.relationshipId, status: "verified" },
      { onSuccess: () => { if (invoiceRequest) onInvoice?.(invoiceRequest); } },
    );
  };

  return (
    // `data-relationship-id`: the Needs attention strip scrolls to this row.
    <FamilyRow
      data-help="guardian-link-row"
      data-relationship-id={link.relationshipId}
      avatar={
        <BeltAvatar
          imageUrl={link.childPhotoUrl || ""}
          beltRank={(link.childBeltRank || undefined) as never}
          stripes={link.childBeltStripes ?? 0}
          division="kids"
          size="sm"
          name={link.childName}
        />
      }
      title={childName}
      chip={
        <Tooltip delayDuration={0}>
          <TooltipTrigger asChild>
            <span tabIndex={0} className="inline-flex rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60">
              <StatusChip tone={status.tone} data-help="guardian-link-status" className="px-2 text-[11px]">{status.label}</StatusChip>
            </span>
          </TooltipTrigger>
          <TooltipContent side="top" className="max-w-[280px]">
            {linkFactLines(link, facts).map((line) => (
              <span key={line} className="block">{line}</span>
            ))}
          </TooltipContent>
        </Tooltip>
      }
      meta={
        <>
          {age ?? "Age not recorded"} · {guardianRelationshipLabel(link.relationshipType)}:{" "}
          <span data-help-private className="font-medium text-foreground">{guardianName}</span>
          {meta && <> · {meta}</>}
        </>
      }
      note={
        link.status === "rejected" && (
          <p data-help="guardian-link-rejection" className={cn("mt-2", STATUS_TONE_NOTE_CLASS.error)}>
            Rejected {dateLabel(link.decidedAt)}
            {link.rejectionReason && <> — <span data-help-private>{link.rejectionReason}</span></>}
          </p>
        )
      }
      actions={
        <>
          <FamilyIconAction
            data-help="guardian-link-verify"
            icon={CheckCircle2}
            iconClassName="text-accent"
            label={invoiceRequest ? "Verify & create invoice" : "Verify guardian"}
            disabledReason={verifyReason}
            busy={decide.isPending}
            onClick={verify}
          />
          <FamilyIconAction
            data-help="guardian-link-reject"
            icon={XCircle}
            iconClassName="text-destructive"
            destructive
            label="Reject guardian"
            disabledReason={rejectReason}
            busy={decide.isPending}
            onClick={() => setRejecting(true)}
          />
          {actions}
          <RejectGuardianLinkDialog
            open={rejecting}
            onOpenChange={setRejecting}
            relationshipId={link.relationshipId}
            childName={link.childName}
            guardianName={link.guardianName}
            saving={decide.isPending}
            onReject={(reason) => decide.mutate({ relationshipId: link.relationshipId, status: "rejected", reason })}
          />
        </>
      }
    />
  );
}
