import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageCircle, RefreshCw, Save, Search, Trash2 } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminLoadFailed, AdminLoading } from "@/components/admin/AdminLoadState";
import { StatusChip } from "@/components/shared/StatusChip";
import { useConfirm } from "@/components/shared/ConfirmDialogProvider";
import { FAILURE_NEXT_FORM_KEPT, refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAuthContext } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";
import { toastNotDeleted } from "@/lib/adminDelete";
import { failureOf } from "@/lib/failureMessage";
import { formatDateTimeJakarta } from "@/lib/format";
import {
  FORM_INPUT_CLS,
  FORM_LABEL_CLS,
  FORM_SELECT_TRIGGER_CLS,
  FORM_TEXTAREA_CLS,
  SEGMENTED_GROUP_CLS,
  SEGMENTED_ITEM_CLS,
} from "@/lib/formStyles";
import {
  PARTNERSHIP_STATUSES,
  partnershipReplyText,
  partnershipStatusMeta,
  type PartnershipInquiry,
  type PartnershipStatus,
} from "@/lib/partnershipInquiry";
import { loadFailed } from "@/lib/recoveryHelp";
import { cn } from "@/lib/utils";
import { whatsappLink } from "@/lib/whatsapp";
import {
  PARTNERSHIP_INQUIRIES_KEY,
  deletePartnershipInquiry,
  fetchPartnershipInquiries,
  updatePartnershipInquiry,
} from "@/services/partnership/partnershipService";

type Filter = "all" | PartnershipStatus;

/**
 * Admin → Content → Partnership: the inquiries
 * sent from the form on /work-with-us. Staff reply on WhatsApp, then move the status along -
 * New (amber, the academy replies) → Contacted (sky) → Partnered (green) or Closed (grey). A
 * moderator granted this page reads and updates; only a full admin deletes. The staff alert
 * "Partnership to Review" links here with `?inquiry=<id>`, which opens that inquiry.
 */
export default function PartnershipInquiries() {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const { isAdmin } = useAuthContext();
  const [searchParams, setSearchParams] = useSearchParams();
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");

  const inquiriesQuery = useQuery({
    queryKey: PARTNERSHIP_INQUIRIES_KEY,
    queryFn: fetchPartnershipInquiries,
    staleTime: 30_000,
  });
  const inquiries = useMemo(() => inquiriesQuery.data ?? [], [inquiriesQuery.data]);

  const openId = searchParams.get("inquiry");
  const open = openId ? inquiries.find((i) => i.id === openId) ?? null : null;
  const setOpen = (id: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (id) next.set("inquiry", id);
    else next.delete("inquiry");
    setSearchParams(next, { replace: true });
  };

  const counts = useMemo(() => {
    const byStatus: Record<Filter, number> = { all: inquiries.length, new: 0, contacted: 0, partnered: 0, closed: 0 };
    for (const i of inquiries) byStatus[i.status] = (byStatus[i.status] ?? 0) + 1;
    return byStatus;
  }, [inquiries]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inquiries.filter(
      (i) =>
        (filter === "all" || i.status === filter) &&
        (!q || [i.name, i.brand, i.partnership_type, i.phone, i.email, i.message].some((v) => v?.toLowerCase().includes(q))),
    );
  }, [inquiries, filter, search]);

  /** The list and the sidebar's amber count. */
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["sidebar-badges"] });
    return queryClient.invalidateQueries({ queryKey: PARTNERSHIP_INQUIRIES_KEY });
  };

  const handleDelete = async (inquiry: PartnershipInquiry) => {
    if (refusedOffline("Couldn't delete the inquiry")) return;
    if (
      !(await confirm({
        title: "DELETE INQUIRY",
        description: `Delete the inquiry from ${inquiry.name}? This cannot be undone.`,
        confirmLabel: "Delete",
        destructive: true,
      }))
    )
      return;
    const result = await deletePartnershipInquiry(inquiry.id);
    if (result.success === false && result.notDeleted) {
      toastNotDeleted();
      return;
    }
    if (!result.success) {
      showFailureToast({ title: "Couldn't delete the inquiry", error: failureOf(result), unchanged: "Nothing was deleted." });
      return;
    }
    setOpen(null);
    toast({ title: "Inquiry deleted" });
    await refresh();
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="PARTNERSHIP"
        subtitle="Sponsors and partners who filled in the form on Work With Us. Reply on WhatsApp, then update the status."
        actions={
          <Tooltip delayDuration={0}>
            <TooltipTrigger asChild>
              <button
                type="button"
                data-help="partnership-refresh"
                onClick={() => void refresh()}
                className="rounded-xl border border-border bg-card p-2 transition-colors hover:border-accent/50"
                aria-label="Refresh"
              >
                <RefreshCw className="h-4 w-4 text-foreground" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Refresh</TooltipContent>
          </Tooltip>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <div data-help="partnership-status-filter" className={cn(SEGMENTED_GROUP_CLS, "w-full sm:w-auto")} role="group" aria-label="Status">
          {(["all", ...PARTNERSHIP_STATUSES] as Filter[]).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              className={cn(
                SEGMENTED_ITEM_CLS,
                "flex-1 sm:flex-none",
                filter === value ? "bg-accent text-background" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {value === "all" ? "All" : partnershipStatusMeta(value).label} ({counts[value]})
            </button>
          ))}
        </div>
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            data-help="partnership-search"
            placeholder="Search by name, brand, type or message..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={cn(FORM_INPUT_CLS, "pl-9")}
          />
        </div>
      </div>

      {loadFailed(inquiriesQuery) ? (
        <AdminLoadFailed title="Couldn't load the partnership inquiries" queries={[inquiriesQuery]} />
      ) : inquiriesQuery.isPending ? (
        <AdminLoading preset="rows" slow />
      ) : (
        <div data-help="partnership-table" className="overflow-hidden rounded-xl bg-muted/30">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead className="bg-muted/50">
                <tr className="border-b border-accent/20">
                  <th className="p-3 text-left text-xs font-black">Received</th>
                  <th className="p-3 text-left text-xs font-black">Name</th>
                  <th className="p-3 text-left text-xs font-black">Brand</th>
                  <th className="p-3 text-left text-xs font-black">Type</th>
                  <th className="p-3 text-left text-xs font-black">Status</th>
                </tr>
              </thead>
              <tbody>
                {shown.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-sm text-muted-foreground">
                      {inquiries.length === 0
                        ? "No inquiries yet. They appear here when someone sends the form on Work With Us."
                        : "No inquiries match the filter."}
                    </td>
                  </tr>
                ) : (
                  shown.map((inquiry) => {
                    const meta = partnershipStatusMeta(inquiry.status);
                    return (
                      <tr
                        key={inquiry.id}
                        data-help="partnership-row"
                        onClick={() => setOpen(inquiry.id)}
                        className="cursor-pointer border-b border-border/40 transition-colors last:border-0 hover:bg-accent/5"
                      >
                        <td className="whitespace-nowrap p-3 text-sm text-muted-foreground">{formatDateTimeJakarta(inquiry.created_at)}</td>
                        <td className="p-3 text-sm font-semibold" data-help-private>
                          <button type="button" className="text-left hover:text-accent" onClick={(e) => { e.stopPropagation(); setOpen(inquiry.id); }}>
                            {inquiry.name}
                          </button>
                        </td>
                        <td className="p-3 text-sm" data-help-private>{inquiry.brand || <span className="text-muted-foreground">—</span>}</td>
                        <td className="p-3 text-sm">{inquiry.partnership_type}</td>
                        <td className="p-3">
                          <StatusChip tone={meta.tone}>{meta.label}</StatusChip>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <InquiryDialog
        inquiry={open}
        canDelete={isAdmin}
        onClose={() => setOpen(null)}
        onSaved={refresh}
        onDelete={handleDelete}
      />
    </div>
  );
}

function InquiryDialog({
  inquiry,
  canDelete,
  onClose,
  onSaved,
  onDelete,
}: {
  inquiry: PartnershipInquiry | null;
  canDelete: boolean;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
  onDelete: (inquiry: PartnershipInquiry) => void;
}) {
  const [status, setStatus] = useState<PartnershipStatus>("new");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!inquiry) return;
    setStatus(inquiry.status);
    setNote(inquiry.admin_note ?? "");
  }, [inquiry]);

  if (!inquiry) return <Dialog open={false} />;

  const chatUrl = whatsappLink(inquiry.phone, partnershipReplyText(inquiry));
  const dirty = status !== inquiry.status || note.trim() !== (inquiry.admin_note ?? "").trim();

  const save = async () => {
    if (refusedOffline("Couldn't save the inquiry")) return;
    if (note.trim().length > 2000) {
      toast({ title: "Note too long", description: "Keep the note under 2000 characters.", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const result = await updatePartnershipInquiry(inquiry.id, { status, admin_note: note.trim() || null });
      if (!result.success) {
        showFailureToast({ title: "Couldn't save the inquiry", error: failureOf(result), unchanged: "Nothing was saved.", next: FAILURE_NEXT_FORM_KEPT });
        return;
      }
      toast({ title: "Inquiry saved" });
      await onSaved();
    } finally {
      setSaving(false);
    }
  };

  const detail = (label: string, value: string | null) => (
    <div className="space-y-1">
      <p className={FORM_LABEL_CLS}>{label}</p>
      <p className="whitespace-pre-wrap break-words text-sm" data-help-private>
        {value || <span className="text-muted-foreground">—</span>}
      </p>
    </div>
  );

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="flex max-h-[90vh] w-full max-w-2xl flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:rounded-3xl">
        <DialogHeader className="shrink-0 px-6 pb-4 pt-6">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">PARTNERSHIP</span> <span className="text-foreground">INQUIRY</span>
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip tone={partnershipStatusMeta(inquiry.status).tone}>{partnershipStatusMeta(inquiry.status).label}</StatusChip>
            <span className="text-xs text-muted-foreground">Received {formatDateTimeJakarta(inquiry.created_at)}</span>
          </div>

          <div data-help="partnership-detail" className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {detail("Name", inquiry.name)}
            {detail("Brand / organisation", inquiry.brand)}
            {detail("Type", inquiry.partnership_type)}
            {detail("WhatsApp number", inquiry.phone)}
            {detail("Email", inquiry.email)}
            <div className="sm:col-span-2">{detail("Message", inquiry.message)}</div>
          </div>

          {chatUrl && (
            <a
              href={chatUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-help="partnership-chat"
              className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90"
            >
              <MessageCircle className="h-4 w-4" />
              Chat on WhatsApp
            </a>
          )}

          <div className="space-y-1.5" data-help="partnership-status">
            <Label className={FORM_LABEL_CLS}>Status</Label>
            <Select value={status} onValueChange={(value) => setStatus(value as PartnershipStatus)}>
              <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PARTNERSHIP_STATUSES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {partnershipStatusMeta(value).label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{partnershipStatusMeta(status).hint}</p>
          </div>

          <div className="space-y-1.5" data-help="partnership-note">
            <Label className={FORM_LABEL_CLS}>Note for the team</Label>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={4}
              maxLength={2000}
              placeholder="What was agreed, who follows up, next date…"
              className={FORM_TEXTAREA_CLS}
            />
            <p className="text-xs text-muted-foreground">Only staff see this note.</p>
          </div>
        </div>

        <DialogFooter className="flex shrink-0 flex-row items-center justify-between gap-2 border-t border-border/60 px-6 py-4">
          {canDelete ? (
            <button
              type="button"
              data-help="partnership-delete"
              onClick={() => onDelete(inquiry)}
              className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-destructive transition-colors hover:bg-destructive/10"
            >
              <Trash2 className="h-4 w-4" />
              Delete
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-accent/50"
            >
              Close
            </button>
            <button
              type="button"
              data-help="partnership-save"
              onClick={() => void save()}
              disabled={!dirty || saving}
              className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90 disabled:pointer-events-none disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              Save
            </button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
