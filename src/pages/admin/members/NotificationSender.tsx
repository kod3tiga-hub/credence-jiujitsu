import { Fragment, useEffect, useRef, useState, type ComponentType } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { RecordLink } from "@/components/admin/RecordLink";
import { useAccountRecordTarget } from "@/hooks/useAccountRecordTarget";
import { fetchNonMemberAccountIds } from "@/lib/staffAccounts";
import { supabase } from "@/integrations/supabase/client";
import { useAuthContext } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { AdminPageTabs } from "@/components/admin/AdminPageTabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Send, Search, Users, User, Bell, CheckCircle2, Clock, FileText, Trash2, Zap, UserPlus, UserCheck, CalendarCheck, CalendarX, CalendarOff, CreditCard, Award, AlertTriangle, RefreshCw, Plus, Pencil, Dumbbell, Flame, Sparkles, BadgeCheck, XCircle, Receipt, Ban, Ticket, UserX, RotateCcw, Medal, ShoppingBag, PackageCheck, PackageX, Store, BellRing, Tag, ClipboardCheck, Handshake, Newspaper, Megaphone, Trophy } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { FAILURE_NEXT_FORM_KEPT, refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import { refuseWhileOffline } from "@/lib/offline";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS, FORM_TEXTAREA_CLS } from "@/lib/formStyles";
import { deletedNothing, toastNotDeleted } from "@/lib/adminDelete";
import {
  TEMPLATE_FIELDS,
  fromFriendlyTemplate,
  previewTemplate,
  toFriendlyTemplate,
  unknownTemplateFields,
  type AutomationKey,
} from "@/lib/automationTemplates";
import { fetchAllPagesResult } from "@/lib/supabasePaging";

interface MemberOption {
  id: string;
  full_name: string | null;
  email: string;
}

interface NotificationLog {
  id: string;
  title: string;
  message: string;
  user_id: string;
  is_read: boolean | null;
  created_at: string | null;
  user_name?: string;
  user_email?: string;
  sent_by: string | null;
  /** The admin who sent it by hand; null when sent_by is empty (automatic, or sent before it was recorded). */
  sent_by_name: string | null;
}

type RecipientMode = "all" | "selected";

interface Template {
  id: string;
  label: string;
  title: string;
  message: string;
  category: string;
}

interface AutomationRow {
  key: string;
  enabled: boolean;
  title: string;
  message: string;
}

type AutomationGroup = "Account" | "Bookings" | "Progress" | "Reminders & events" | "Payments & membership" | "Friends" | "Shop" | "Staff alerts";
const AUTOMATION_GROUPS: AutomationGroup[] = ["Account", "Bookings", "Progress", "Reminders & events", "Payments & membership", "Friends", "Shop", "Staff alerts"];

const AUTOMATION_META: { key: AutomationKey; group: AutomationGroup; icon: ComponentType<{ className?: string }>; title: string; trigger: string; vars: string[]; color: string }[] = [
  { key: "welcome_member",       group: "Account",  icon: UserPlus,      title: "Welcome New Member",       trigger: "When a new user signs up",                        vars: [],                            color: "text-green-500" },
  // Sent by trg_notify_guardian_link_requested when a parent adds their own child.
  { key: "guardian_link_requested", group: "Account", icon: Clock,      title: "Waiting for Verification", trigger: "When a parent adds their child and the guardian link waits for the academy", vars: ["child"], color: "text-amber-500" },
  // Sent by trg_notify_guardian_link_decided when Family → Verify / Reject changes a parent's
  // guardian link.
  { key: "guardian_verified",    group: "Account",  icon: UserCheck,     title: "Guardian Verified",        trigger: "When the academy verifies a parent as their child’s guardian", vars: ["child"], color: "text-green-500" },
  { key: "guardian_rejected",    group: "Account",  icon: UserX,         title: "Guardian Not Verified",    trigger: "When the academy rejects a parent as their child’s guardian",  vars: ["child", "reason"], color: "text-red-500" },
  { key: "booking_confirmed",    group: "Bookings", icon: CalendarCheck, title: "Booking Confirmed",        trigger: "When a member books a class themselves",          vars: ["class", "date"],     color: "text-blue-500" },
  // Sent instead of "Booking Confirmed" when an admin books the member (bookings.is_manual).
  { key: "booking_by_admin",     group: "Bookings", icon: CalendarCheck, title: "Booked by the Academy",    trigger: "When an admin books a member into a class",       vars: ["member", "class", "date"], color: "text-sky-500" },
  { key: "booking_cancelled",    group: "Bookings", icon: CalendarX,     title: "Booking Cancelled",        trigger: "When a member cancels their own booking",          vars: ["class", "date"],     color: "text-red-500" },
  // Sent instead of "Booking Cancelled" when staff cancel a booking from Bookings: by the reason's kind.
  { key: "booking_cancelled_by_academy", group: "Bookings", icon: CalendarX, title: "Booking Cancelled by the Academy", trigger: "When staff cancel a booking for an academy reason (shows as a pop-up; for a child it goes to the guardian)", vars: ["whose", "class", "date", "reason"], color: "text-red-500" },
  { key: "booking_cancelled_on_request", group: "Bookings", icon: CalendarX, title: "Booking Cancelled at the Member's Request", trigger: "When staff cancel a booking because the member asked (for a child it goes to the guardian)", vars: ["whose", "class", "date"], color: "text-red-500" },
  // Sent by trg_cancel_bookings_on_schedule_delete instead of "Booking Cancelled".
  { key: "booking_schedule_removed", group: "Bookings", icon: CalendarOff, title: "Class Removed from Schedule", trigger: "When a deleted schedule slot cancels upcoming bookings, with the reason picked (shows as a pop-up; always sent)", vars: ["class", "date", "reason"], color: "text-rose-500" },
  { key: "booking_session_cancelled", group: "Bookings", icon: CalendarOff, title: "Class Cancelled for a Date", trigger: "When a class is cancelled for one date and its bookings are cancelled, with the reason picked (shows as a pop-up; always sent)", vars: ["class", "date", "reason"], color: "text-rose-500" },
  { key: "booking_checked_in",   group: "Bookings", icon: CheckCircle2,  title: "Checked In",               trigger: "When an admin checks members in from Bookings",   vars: ["class", "date"],     color: "text-emerald-500" },
  { key: "booking_marked_absent", group: "Bookings", icon: UserX,      title: "Marked Absent",            trigger: "When an admin marks a member absent in Bookings", vars: ["class", "date"],     color: "text-red-500" },
  { key: "booking_restored",     group: "Bookings", icon: RotateCcw,     title: "Booking Restored",         trigger: "When an admin undoes a check-in or absence in Bookings", vars: ["class", "date"], color: "text-sky-500" },
  // Sent by trg_notify_belt_promotion for every promotion path; a child's goes to the guardians.
  { key: "belt_promoted",        group: "Progress", icon: Medal,         title: "New Belt",                 trigger: "When an admin promotes a member to a higher belt (for a child it goes to the guardian)", vars: ["belt", "stripes", "for_member"], color: "text-amber-500" },
  { key: "stripe_awarded",       group: "Progress", icon: Award,         title: "New Stripe",               trigger: "When an admin gives a member a new stripe on the same belt (for a child it goes to the guardian)", vars: ["belt", "stripes", "for_member"], color: "text-amber-500" },
  // Sent by fn_competition_entry_after; for a child it goes to the guardians.
  { key: "competition_entry_confirmed", group: "Progress", icon: Trophy, title: "Competition Entry Confirmed", trigger: "When staff confirm an athlete in a competition division (not sent for a competition already over)", vars: ["whose", "competition", "division"], color: "text-amber-500" },
  { key: "competition_result_confirmed", group: "Progress", icon: Medal, title: "Competition Result", trigger: "When staff confirm an athlete’s result in a division", vars: ["whose", "competition", "division", "result"], color: "text-amber-500" },
  // The belt reminders: sent about an hour after an attended class while the belt and experience
  // are missing (once each; for a child it goes to the guardians and names the child).
  { key: "training_belt_first_class", group: "Progress", icon: Award, title: "Belt Reminder: First Class", trigger: "About an hour after a new member's first class, when their belt and experience are not added yet (for a child it goes to the guardian)", vars: ["whose_title", "whose"], color: "text-amber-500" },
  { key: "training_belt_second_class", group: "Progress", icon: Award, title: "Belt Reminder: Second Class", trigger: "About an hour after their second class, still without belt and experience", vars: ["whose"], color: "text-amber-500" },
  { key: "training_belt_needed", group: "Progress", icon: AlertTriangle, title: "Belt Needed to Book", trigger: "After the class that uses up the grace (3 classes, Site Settings): their next booking needs belt and experience", vars: ["whose_title", "whose"], color: "text-amber-500" },
  { key: "class_reminder",       group: "Reminders & events", icon: Clock, title: "Class Reminder",         trigger: "2 hours before each booked class (for a child it goes to the guardian, and Class reads “Aisyah’s BJJ Kids”)", vars: ["class", "time", "day"], color: "text-sky-500" },
  { key: "training_reminder",    group: "Reminders & events", icon: Dumbbell, title: "Time to Train",       trigger: "Thursday 17:00, members with a plan and no class this week", vars: [],              color: "text-teal-500" },
  { key: "streak_reminder",      group: "Reminders & events", icon: Flame, title: "Keep Your Streak",       trigger: "Saturday 09:00, 2+ weeks in a row and nothing booked this week", vars: ["weeks"], color: "text-orange-500" },
  { key: "special_class_announced", group: "Reminders & events", icon: Sparkles, title: "New Special Class", trigger: "When a special class is created in the Schedule (sent to every member)", vars: ["label", "title", "date", "time", "description"], color: "text-amber-500" },
  // Sent by news_dispatch_item when an event, competition or announcement is published with Send to members.
  { key: "news_published",       group: "Reminders & events", icon: Newspaper, title: "News & Events", trigger: "When an event, competition or announcement is published with Send to members (members can switch News & events off)", vars: ["kind", "title", "when"], color: "text-sky-500" },
  { key: "news_important",       group: "Reminders & events", icon: Megaphone, title: "Important Announcement", trigger: "When an item is published marked Important (always sent, even with News & events switched off)", vars: ["title", "summary"], color: "text-red-500" },
  // Sent by create_payment_invoice / cancel_payment_invoice; both are also emailed.
  { key: "invoice_created",      group: "Payments & membership", icon: Receipt,    title: "New Invoice",       trigger: "When an admin creates an invoice for the member (also emailed)", vars: ["invoice_number", "plan", "amount", "for_member"], color: "text-sky-500" },
  { key: "invoice_cancelled",    group: "Payments & membership", icon: Ban,        title: "Invoice Cancelled", trigger: "When an admin cancels an unpaid invoice (also emailed)", vars: ["invoice_number", "plan", "for_member", "reason"], color: "text-zinc-400" },
  // Sent by decline_package_request: a package the member asked for at sign-up or in the portal.
  { key: "package_request_declined", group: "Payments & membership", icon: Ban,    title: "Package Request Declined", trigger: "When an admin declines a package the member asked for", vars: ["plan", "for_member", "reason"], color: "text-zinc-400" },
  // Sent by cancel_package_request when the request had no invoice; one that had is told by Invoice Cancelled.
  { key: "package_request_cancelled", group: "Payments & membership", icon: Ban,   title: "Package Request Cancelled", trigger: "When an admin cancels a package request that has no invoice yet", vars: ["plan", "for_member", "reason"], color: "text-zinc-400" },
  { key: "payment_recorded",     group: "Payments & membership", icon: CreditCard, title: "Payment Recorded",  trigger: "When a payment is recorded",                   vars: ["amount"],                color: "text-yellow-500" },
  { key: "payment_approved",     group: "Payments & membership", icon: BadgeCheck, title: "Payment Approved",  trigger: "When an admin verifies an uploaded payment proof (also emailed)", vars: ["plan", "membership_status"], color: "text-green-500" },
  { key: "payment_denied",       group: "Payments & membership", icon: XCircle,    title: "Payment Proof Denied", trigger: "When an admin denies an uploaded payment proof (also emailed)", vars: ["reason", "for_member"], color: "text-red-500" },
  { key: "membership_activated", group: "Payments & membership", icon: Award,      title: "Membership Activated", trigger: "When a membership is assigned",              vars: ["plan", "end_date"],  color: "text-purple-500" },
  { key: "membership_scheduled", group: "Payments & membership", icon: Award,      title: "Membership Renewed", trigger: "When a package is paid while the current one still runs (it starts after it ends)", vars: ["plan", "start_date", "end_date"], color: "text-sky-500" },
  { key: "membership_expiring",  group: "Payments & membership", icon: AlertTriangle, title: "Membership Expiring Soon", trigger: "Daily 07:15, 7, 3 and 1 day before the plan ends", vars: ["plan", "end_date"], color: "text-orange-500" },
  { key: "membership_expired",   group: "Payments & membership", icon: CalendarX,  title: "Membership Expired", trigger: "Daily 07:05, the day after a plan ends (not sent if the member already renewed)", vars: ["plan", "for_member", "end_date"], color: "text-red-500" },
  { key: "pass_used_up",         group: "Payments & membership", icon: Ticket,     title: "Last Session Booked", trigger: "When a booking uses the last visit of a Visit Pass (a free trial or daily pass too)", vars: ["plan", "for_member"], color: "text-amber-500" },
  // Sent by fn_notify_expiring_visit_passes, a daily job beside the one for monthly packages.
  { key: "visit_pass_expiring",  group: "Payments & membership", icon: Ticket,     title: "Visit Pass Ending Soon", trigger: "Daily 07:20, 3 days before a Visit Pass ends, only while visits are left (once per pass)", vars: ["visits_left", "whose", "plan", "end_date"], color: "text-orange-500" },
  { key: "friend_request",       group: "Friends", icon: UserPlus,  title: "Friend Request",          trigger: "When a member sends a friend request",           vars: ["name"],                  color: "text-blue-500" },
  { key: "friend_request_accepted", group: "Friends", icon: UserCheck, title: "Friend Request Accepted", trigger: "When a friend request is accepted",           vars: ["name"],                  color: "text-green-500" },
  { key: "friend_booked_class",  group: "Friends", icon: Users,     title: "Friend Booked Your Class", trigger: "When a friend books a session you are booked on", vars: ["name", "class", "date"], color: "text-violet-500" },
  // Shop. Order updates are always sent; the last three are "Shop news", which a member can switch
  // off.
  { key: "shop_order_placed",    group: "Shop", icon: ShoppingBag,  title: "Order Placed",          trigger: "When a member orders and chooses bank transfer", vars: ["order_number", "amount", "deadline"], color: "text-sky-500" },
  { key: "shop_order_reserved",  group: "Shop", icon: ShoppingBag,  title: "Order Reserved",        trigger: "When a member orders and chooses to pay at the desk", vars: ["order_number", "amount", "deadline"], color: "text-sky-500" },
  { key: "shop_payment_verified", group: "Shop", icon: PackageCheck, title: "Order Paid",           trigger: "When an admin verifies an order’s transfer proof (the order is then ready for pickup)", vars: ["order_number"], color: "text-green-500" },
  { key: "shop_payment_denied",  group: "Shop", icon: XCircle,      title: "Order Payment Not Accepted", trigger: "When an admin denies an order’s transfer proof", vars: ["order_number", "reason", "deadline"], color: "text-red-500" },
  { key: "shop_order_ready",     group: "Shop", icon: PackageCheck, title: "Order Ready",           trigger: "When an admin marks a pay-at-desk order ready for pickup", vars: ["order_number", "deadline"], color: "text-sky-500" },
  { key: "shop_order_cancelled", group: "Shop", icon: PackageX,     title: "Order Cancelled",       trigger: "When an admin cancels a member’s order (not when the member cancels it)", vars: ["order_number", "reason"], color: "text-red-500" },
  { key: "shop_order_expired",   group: "Shop", icon: PackageX,     title: "Order Expired",         trigger: "Daily 00:10, an order not paid or collected by its deadline", vars: ["order_number"], color: "text-red-500" },
  { key: "shop_new_product",     group: "Shop", icon: Store,        title: "New in the Shop",       trigger: "When a product is shown in the shop for the first time (sent to every member)", vars: ["product"], color: "text-amber-500" },
  { key: "shop_back_in_stock",   group: "Shop", icon: BellRing,     title: "Back in Stock",         trigger: "When a size or colour a member asked about (Notify me) is back in stock", vars: ["product", "option"], color: "text-teal-500" },
  { key: "shop_sale_started",    group: "Shop", icon: Tag,          title: "Sale Started",          trigger: "When a sale starts on a product in the shop (sent to every member)", vars: ["product", "percent", "sale_until"], color: "text-orange-500" },
  // Staff alerts go to admins and to moderators who can open Bookings, never to members.
  { key: "checkins_pending",     group: "Staff alerts", icon: ClipboardCheck, title: "Check-ins Waiting", trigger: "Daily 07:00 to staff, when bookings of yesterday’s sessions are still not checked in or marked absent (not sent when there are none)", vars: ["date", "bookings"], color: "text-amber-500" },
  // To admins and moderators granted Content → Partnership.
  { key: "partnership_to_review", group: "Staff alerts", icon: Handshake, title: "Partnership to Review", trigger: "When someone sends the partnership form on Work With Us (one alert per inquiry)", vars: ["contact_name", "from_brand", "partnership_type"], color: "text-amber-500" },
  // To admins and moderators granted News & Events: a member's claim, competition, division or result waits.
  { key: "competition_claim_to_review", group: "Staff alerts", icon: Trophy, title: "Competition Claim to Review", trigger: "When a member says they compete, adds a competition or a division, or enters a result", vars: ["who", "claim", "competition"], color: "text-amber-500" },
];

const fieldsOf = (key: string | undefined): string[] => AUTOMATION_META.find((m) => m.key === key)?.vars ?? [];

/**
 * A stored template with each `{{field}}` shown as a small labelled chip, so an admin reads
 * "Your booking for [Class] on [Date]" instead of the placeholder syntax.
 */
function TemplateText({ text, fields }: { text: string; fields: string[] }) {
  const parts = text.split(/(\{\{[a-z_]+\}\})/g);
  return (
    <>
      {parts.map((part, i) => {
        const key = part.match(/^\{\{([a-z_]+)\}\}$/)?.[1];
        const field = key && fields.includes(key) ? TEMPLATE_FIELDS[key] : undefined;
        return field ? (
          <span key={i} className="mx-0.5 inline-block rounded-md bg-accent/15 px-1.5 text-[0.95em] font-semibold text-accent">
            {field.label}
          </span>
        ) : (
          <span key={i}>{part}</span>
        );
      })}
    </>
  );
}

const NOTIFICATION_TEMPLATE_CATEGORIES = [
  "Onboarding",
  "Billing",
  "Classes",
  "Achievement",
  "Events",
  "General",
];

const NOTIFY_TABS = ["compose", "templates", "automations", "history"] as const;

const EMPTY_TEMPLATE_FORM = { label: "", category: "General", title: "", message: "" };

const NO_RECIPIENTS: MemberOption[] = [];
const NO_HISTORY: NotificationLog[] = [];
const NO_TEMPLATES: Template[] = [];
const NO_AUTOMATIONS: AutomationRow[] = [];

export default function NotificationSender() {
  const queryClient = useQueryClient();
  const { user } = useAuthContext();
  // `?tab=automations` opens Auto Notifications (Ask's no-notifications Why check),
  // also when the page is already open.
  const [searchParams] = useSearchParams();
  const tabFromUrl = NOTIFY_TABS.find((t) => t === searchParams.get("tab"));
  const [tab, setTab] = useState<string>(tabFromUrl ?? "compose");
  useEffect(() => {
    if (tabFromUrl) setTab(tabFromUrl);
  }, [tabFromUrl]);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const [recipientMode, setRecipientMode] = useState<RecipientMode>("all");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState("");
  const [historySearch, setHistorySearch] = useState("");

  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");

  const [editingAutomation, setEditingAutomation] = useState<AutomationRow | null>(null);
  const [automationForm, setAutomationForm] = useState({ title: "", message: "" });
  const [automationSaving, setAutomationSaving] = useState(false);
  const [automationActiveField, setAutomationActiveField] = useState<"title" | "message">("message");
  const automationTitleRef = useRef<HTMLInputElement>(null);
  const automationMessageRef = useRef<HTMLTextAreaElement>(null);

  /** Put "[Label]" at the cursor of the field the admin was last typing in. */
  const insertAutomationField = (fieldKey: string) => {
    const token = `[${TEMPLATE_FIELDS[fieldKey]?.label ?? fieldKey}]`;
    const target = automationActiveField;
    const el = target === "title" ? automationTitleRef.current : automationMessageRef.current;
    const current = automationForm[target];
    const start = el?.selectionStart ?? current.length;
    const end = el?.selectionEnd ?? current.length;
    setAutomationForm((f) => ({ ...f, [target]: current.slice(0, start) + token + current.slice(end) }));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const [templateDialogOpen, setTemplateDialogOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<Template | null>(null);
  const [templateForm, setTemplateForm] = useState(EMPTY_TEMPLATE_FORM);
  const [templateSaving, setTemplateSaving] = useState(false);
  const [deleteTemplateId, setDeleteTemplateId] = useState<string | null>(null);

  const handleToggleAutomation = async (key: AutomationKey, enabled: boolean) => {
    const failTitle = `Couldn't ${enabled ? "switch on" : "switch off"} ${key.replace(/_/g, " ")}`;
    if (refusedOffline(failTitle)) return;
    queryClient.setQueryData<AutomationRow[]>(["admin", "automation-settings"], (prev) =>
      (prev ?? []).map((a) => (a.key === key ? { ...a, enabled } : a)),
    );
    const { error } = await supabase.from("automation_settings").update({ enabled } as any).eq("key", key);
    if (error) {
      showFailureToast({ title: failTitle, error, unchanged: "Nothing was changed." });
      queryClient.invalidateQueries({ queryKey: ["admin", "automation-settings"] });
    } else {
      toast({ title: `${key.replace(/_/g, " ")} ${enabled ? "enabled" : "disabled"}` });
    }
  };

  // The form holds the friendly text ("[Class]"); it is turned back into {{class}} on save.
  const openEditAutomation = (row: AutomationRow) => {
    const fields = fieldsOf(row.key);
    setEditingAutomation(row);
    setAutomationActiveField("message");
    setAutomationForm({ title: toFriendlyTemplate(row.title, fields), message: toFriendlyTemplate(row.message, fields) });
  };

  const handleSaveAutomation = async () => {
    if (!editingAutomation) return;
    const fields = fieldsOf(editingAutomation.key);
    const title = fromFriendlyTemplate(automationForm.title.trim(), fields);
    const message = fromFriendlyTemplate(automationForm.message.trim(), fields);
    if (!title || !message) { toast({ title: "Error", description: "Title and message are required", variant: "destructive" }); return; }
    if (refusedOffline("Couldn't save the auto notification")) return;
    setAutomationSaving(true);
    const { error } = await supabase.from("automation_settings").update({ title, message } as any).eq("key", editingAutomation.key);
    if (error) {
      showFailureToast({ title: "Couldn't save the auto notification", error, unchanged: "Nothing was saved.", next: FAILURE_NEXT_FORM_KEPT });
    } else {
      toast({ title: "Auto notification updated" });
      queryClient.invalidateQueries({ queryKey: ["admin", "automation-settings"] });
      setEditingAutomation(null);
    }
    setAutomationSaving(false);
  };

  const fetchMembers = async (): Promise<MemberOption[]> => {
    const [usersRes, nonMemberIds] = await Promise.all([
      // Paged past the API's 1 000-row cap, so a send to "all members" reaches everyone.
      fetchAllPagesResult((from, to) => supabase.from("users").select("id, full_name, email").order("full_name", { ascending: true }).order("id").range(from, to)),
      fetchNonMemberAccountIds(),
    ]);
    if (usersRes.error) throw usersRes.error;
    // Staff (admins + moderators/sub-admins) and coach accounts
    // aren't members, so they neither receive these nor count toward the recipient total.
    return ((usersRes.data || []) as MemberOption[]).filter((m) => !nonMemberIds.has(m.id));
  };

  const fetchHistory = async (): Promise<NotificationLog[]> => {
    // notifications has two keys to users (user_id, sent_by), so the recipient embed names its key.
    const { data, error } = await supabase.from("notifications").select("*, users!notifications_user_id_fkey!inner(full_name, email)").order("created_at", { ascending: false }).limit(200);
    if (error) throw error;
    const rows = (data || []) as any[];

    // The sending admins are looked up separately, like processed_by in Payment History.
    const senderIds = [...new Set(rows.map((n) => n.sent_by).filter(Boolean))] as string[];
    const senderNames = new Map<string, string>();
    if (senderIds.length > 0) {
      const { data: senders, error: sendersError } = await supabase.from("users").select("id, full_name, email").in("id", senderIds);
      if (sendersError) throw sendersError;
      for (const u of senders || []) senderNames.set(u.id, u.full_name || u.email);
    }

    return rows.map((n) => ({
      ...n,
      user_name: n.users?.full_name,
      user_email: n.users?.email,
      sent_by_name: n.sent_by ? senderNames.get(n.sent_by) ?? null : null,
    }));
  };

  const membersQuery = useQuery({ queryKey: ["admin", "notification-members"], queryFn: fetchMembers, staleTime: 60_000 });
  const historyQuery = useQuery({ queryKey: ["admin", "notification-history"], queryFn: fetchHistory, staleTime: 60_000 });
  // A recipient's page: a member's Member Detail, a coach's Coach Detail; a full admin stays plain text.
  const recipientTarget = useAccountRecordTarget();
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data: members = NO_RECIPIENTS, isPending: loading } = membersQuery;
  const { data: history = NO_HISTORY, isPending: historyLoading, refetch: refetchHistory } = historyQuery;

  const templatesQuery = useQuery({
    queryKey: ["admin", "notification-templates"],
    queryFn: async (): Promise<Template[]> => {
      const { data, error } = await supabase
        .from("notification_templates")
        .select("id, label, category, title, message")
        .order("order", { ascending: true });
      if (error) throw error;
      return (data || []) as unknown as Template[];
    },
    staleTime: 60_000,
  });
  const { data: templates = NO_TEMPLATES, isPending: templatesLoading } = templatesQuery;

  const automationsQuery = useQuery({
    queryKey: ["admin", "automation-settings"],
    queryFn: async (): Promise<AutomationRow[]> => {
      const { data, error } = await supabase.from("automation_settings").select("key, enabled, title, message");
      if (error) throw error;
      return (data || []) as unknown as AutomationRow[];
    },
    staleTime: 60_000,
  });
  const { data: automations = NO_AUTOMATIONS, isPending: automationsLoading } = automationsQuery;
  const automationByKey = new Map(automations.map((a) => [a.key, a]));

  const openCreateTemplate = () => {
    setEditingTemplate(null);
    setTemplateForm(EMPTY_TEMPLATE_FORM);
    setTemplateDialogOpen(true);
  };

  const openEditTemplate = (template: Template) => {
    setEditingTemplate(template);
    setTemplateForm({ label: template.label, category: template.category, title: template.title, message: template.message });
    setTemplateDialogOpen(true);
  };

  const handleSaveTemplate = async () => {
    const label = templateForm.label.trim();
    const category = templateForm.category.trim() || "General";
    const titleVal = templateForm.title.trim();
    const messageVal = templateForm.message.trim();
    if (!label || !titleVal || !messageVal) {
      toast({ title: "Error", description: "Label, title, and message are required", variant: "destructive" });
      return;
    }
    setTemplateSaving(true);
    try {
      refuseWhileOffline("change");
      if (editingTemplate) {
        const { error } = await supabase
          .from("notification_templates")
          .update({ label, category, title: titleVal, message: messageVal } as any)
          .eq("id", editingTemplate.id);
        if (error) throw error;
        toast({ title: "Template updated" });
      } else {
        const { error } = await supabase
          .from("notification_templates")
          .insert({ label, category, title: titleVal, message: messageVal, order: templates.length } as any);
        if (error) throw error;
        toast({ title: "Template created" });
      }
      queryClient.invalidateQueries({ queryKey: ["admin", "notification-templates"] });
      setTemplateDialogOpen(false);
    } catch (err) {
      console.error("Error saving template:", err);
      showFailureToast({ title: "Couldn't save the template", error: err, unchanged: "Nothing was saved.", next: FAILURE_NEXT_FORM_KEPT });
    } finally {
      setTemplateSaving(false);
    }
  };

  const confirmDeleteTemplate = async () => {
    if (!deleteTemplateId) return;
    try {
      refuseWhileOffline("change");
      const { data: removed, error } = await supabase.from("notification_templates").delete().eq("id", deleteTemplateId).select("id");
      if (error) throw error;
      if (deletedNothing(removed)) { toastNotDeleted(); return; }
      queryClient.invalidateQueries({ queryKey: ["admin", "notification-templates"] });
      toast({ title: "Template deleted" });
    } catch (error) {
      showFailureToast({ title: "Couldn't delete the template", error, unchanged: "The template is still there." });
    } finally {
      setDeleteTemplateId(null);
    }
  };

  const filteredMembers = members.filter(
    (m) => (m.full_name || "").toLowerCase().includes(searchQuery.toLowerCase()) || m.email.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const toggleMember = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedIds.size === filteredMembers.length) setSelectedIds(new Set());
    else setSelectedIds(new Set(filteredMembers.map((m) => m.id)));
  };

  const recipientCount = recipientMode === "all" ? members.length : selectedIds.size;

  const applyTemplate = (template: Template) => {
    setTitle(template.title);
    setMessage(template.message);
    toast({ title: `Template "${template.label}" applied` });
  };

  const handleSend = async () => {
    if (!title.trim() || !message.trim()) { toast({ title: "Error", description: "Please fill in both title and message", variant: "destructive" }); return; }
    if (recipientMode === "selected" && selectedIds.size === 0) { toast({ title: "Error", description: "Please select at least one member", variant: "destructive" }); return; }
    setSending(true);
    const targetIds = recipientMode === "all" ? members.map((m) => m.id) : Array.from(selectedIds);
    // Sent in batches of 100: one that fails leaves the batches before it delivered.
    let sentCount = 0;
    try {
      refuseWhileOffline("notification");
      // sent_by marks a manual send; the database accepts only the signed-in admin here.
      const notifications = targetIds.map((user_id) => ({ user_id, title: title.trim(), message: message.trim(), sent_by: user?.id ?? null }));
      for (let i = 0; i < notifications.length; i += 100) {
        const batch = notifications.slice(i, i + 100);
        const { error } = await supabase.from("notifications").insert(batch);
        if (error) throw error;
        sentCount += batch.length;
      }
      setSent(true);
      toast({ title: `Notification sent to ${targetIds.length} member${targetIds.length > 1 ? "s" : ""}` });
      refetchHistory();
      setTimeout(() => { setTitle(""); setMessage(""); setSelectedIds(new Set()); setSent(false); }, 3000);
    } catch (error) {
      console.error("Error sending notifications:", error);
      if (sentCount > 0) {
        void refetchHistory();
        showFailureToast({
          title: "The notification stopped part-way",
          error,
          next: "Check the History tab before sending again, so nobody gets it twice.",
          also: `It reached ${sentCount} of ${targetIds.length} members.`,
        });
      } else {
        showFailureToast({ title: "Couldn't send the notification", error, unchanged: "Nothing was sent; your message is still in the form." });
      }
    } finally {
      setSending(false);
    }
  };

  const groupedHistory = history.reduce((acc, n) => {
    const key = `${n.title}|||${n.message}|||${n.created_at?.slice(0, 16)}|||${n.sent_by ?? ""}`;
    if (!acc[key]) acc[key] = { title: n.title, message: n.message, created_at: n.created_at, sentByName: n.sent_by_name, recipients: [], ids: [] };
    // The row keeps the recipient's account (user_id), so the name can open their page.
    acc[key].recipients.push({ id: n.user_id, name: n.user_name || n.user_email || "Unknown" });
    acc[key].ids.push(n.id);
    return acc;
  }, {} as Record<string, { title: string; message: string; created_at: string | null; sentByName: string | null; recipients: { id: string; name: string }[]; ids: string[] }>);

  const historyGroups = Object.values(groupedHistory).filter(
    (g) => !historySearch || g.title.toLowerCase().includes(historySearch.toLowerCase()) || g.message.toLowerCase().includes(historySearch.toLowerCase()) || g.recipients.some((r) => r.name.toLowerCase().includes(historySearch.toLowerCase()))
  );

  const templateCategories = [
    ...new Set([
      ...NOTIFICATION_TEMPLATE_CATEGORIES,
      ...templates.map((t) => t.category).filter(Boolean),
    ]),
  ];

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="SEND NOTIFICATION"
        subtitle="Send in-app notifications to one, multiple, or all members"
      />

      <Tabs value={tab} onValueChange={setTab} className="w-full">
        <AdminPageTabs
          aria-label="Send Notification"
          data-help="notify-tabs"
          value={tab}
          onValueChange={setTab}
          items={[
            { value: "compose", label: "Compose", icon: Send, help: "notify-tab-compose" },
            { value: "templates", label: "Templates", icon: FileText, help: "notify-tab-templates" },
            { value: "automations", label: "Auto Notifications", icon: Zap, help: "notify-tab-auto" },
            { value: "history", label: "History", icon: Clock, help: "notify-tab-history" },
          ]}
        />

        <TabsContent value="compose" className="mt-6">
          {/* Who it goes to comes from this list: on a failed read "All Members (0)" would be wrong. */}
          {loading && !loadFailed(membersQuery) && <AdminSlowLine className="mb-4" />}
          {loadFailed(membersQuery) ? (
            <AdminLoadFailed title="Couldn't load the members" queries={[membersQuery]} />
          ) : (
          <div className="space-y-6">
            {/* Compose - the full page width, the member selector below it */}
            <div className="space-y-5">
              <div className="bg-muted/30 p-4 sm:p-6 rounded-xl space-y-5">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-accent" />
                  <p className={FORM_LABEL_CLS}>Compose Notification</p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="notif-title" className={FORM_LABEL_CLS}>Title *</Label>
                  <Input
                    id="notif-title"
                    data-help="notify-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Schedule Change This Week"
                    maxLength={100}
                    className={FORM_INPUT_CLS}
                  />
                  <p className="text-xs text-muted-foreground/60">{title.length}/100</p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="notif-message" className={FORM_LABEL_CLS}>Message *</Label>
                  <Textarea
                    id="notif-message"
                    data-help="notify-message"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Write your notification message here..."
                    rows={10}
                    maxLength={500}
                    className={FORM_TEXTAREA_CLS}
                  />
                  <p className="text-xs text-muted-foreground/60">{message.length}/500</p>
                </div>

                <div className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Recipients</Label>
                  <div data-help="notify-recipients" className="flex gap-3">
                    <button
                      type="button"
                      data-help="notify-all-members"
                      onClick={() => setRecipientMode("all")}
                      className={cn(
                        "flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-semibold transition-colors",
                        recipientMode === "all"
                          ? "border-accent bg-accent/10 text-accent"
                          : "border-border bg-card text-muted-foreground hover:text-foreground hover:border-accent/50"
                      )}
                    >
                      <Users className="w-4 h-4" />
                      All Members ({loading ? "…" : members.length})
                    </button>
                    <button
                      type="button"
                      data-help="notify-select-members"
                      onClick={() => setRecipientMode("selected")}
                      className={cn(
                        "flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-semibold transition-colors",
                        recipientMode === "selected"
                          ? "border-accent bg-accent/10 text-accent"
                          : "border-border bg-card text-muted-foreground hover:text-foreground hover:border-accent/50"
                      )}
                    >
                      <User className="w-4 h-4" />
                      Select Members {selectedIds.size > 0 && `(${selectedIds.size})`}
                    </button>
                  </div>
                </div>

                <div className="pt-1">
                  {sent ? (
                    <div className="flex items-center justify-center gap-2 py-3 text-green-500 font-semibold text-sm">
                      <CheckCircle2 className="w-5 h-5" />
                      Notification Sent Successfully!
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-help="notify-send"
                      onClick={handleSend}
                      disabled={sending || !title.trim() || !message.trim() || recipientCount === 0}
                      className="w-full rounded-xl bg-accent px-4 py-3 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
                    >
                      <Send className="w-4 h-4" />
                      {sending ? "Sending..." : `Send to ${recipientCount} Member${recipientCount !== 1 ? "s" : ""}`}
                    </button>
                  )}
                </div>
              </div>

              {(title || message) && (
                <div data-help="notify-preview" className="bg-muted/30 p-5 rounded-xl space-y-3">
                  <p className={FORM_LABEL_CLS}>Preview</p>
                  <div className="bg-card p-4 rounded-xl border border-border">
                    <div className="flex items-start gap-3">
                      <div className="p-2 rounded-full bg-accent/10 mt-0.5 shrink-0">
                        <Bell className="w-4 h-4 text-accent" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-sm">{title || "Notification title"}</p>
                        <p className="text-sm text-muted-foreground mt-1 whitespace-pre-wrap">
                          {message || "Your message will appear here..."}
                        </p>
                        <p className="text-xs text-muted-foreground/60 mt-2">Just now</p>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {recipientMode === "selected" && (
              <div data-help="notify-member-panel" className="bg-muted/30 p-4 sm:p-6 rounded-xl space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-accent" />
                    <p className={FORM_LABEL_CLS}>Select Members</p>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {selectedIds.size} of {members.length} selected
                  </span>
                </div>

                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    data-help="notify-member-search"
                    placeholder="Search members..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className={cn(FORM_INPUT_CLS, "pl-9")}
                  />
                </div>

                <div data-help="notify-select-all" className="flex items-center gap-2 pb-2 border-b border-border">
                  <Checkbox
                    checked={filteredMembers.length > 0 && filteredMembers.every((m) => selectedIds.has(m.id))}
                    onCheckedChange={toggleAll}
                  />
                  <span className="text-sm font-semibold">
                    Select all {searchQuery ? "filtered" : ""} ({filteredMembers.length})
                  </span>
                </div>

                {loading ? (
                  <div className="space-y-2">
                    {[1, 2, 3, 4].map((i) => (
                      <div key={i} className="h-12 bg-muted rounded-xl animate-pulse" />
                    ))}
                    <AdminSlowLine />
                  </div>
                ) : (
                  <div
                    data-help="notify-member-list"
                    className="space-y-1 max-h-[480px] overflow-y-auto pr-1
                      [&::-webkit-scrollbar]:w-1.5
                      [&::-webkit-scrollbar-track]:bg-transparent
                      [&::-webkit-scrollbar-thumb]:bg-sage/40
                      [&::-webkit-scrollbar-thumb]:rounded-full
                      [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
                    style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}
                  >
                    {filteredMembers.map((member) => (
                      <label
                        key={member.id}
                        data-help="notify-member"
                        data-help-private
                        className={cn(
                          "flex items-center gap-3 p-3 rounded-xl cursor-pointer transition-colors border",
                          selectedIds.has(member.id)
                            ? "bg-accent/10 border-accent/30"
                            : "hover:bg-muted/50 border-transparent hover:border-border/50"
                        )}
                      >
                        <Checkbox
                          checked={selectedIds.has(member.id)}
                          onCheckedChange={() => toggleMember(member.id)}
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold truncate">{member.full_name || "Unnamed"}</p>
                          <p className="text-xs text-muted-foreground truncate">{member.email}</p>
                        </div>
                      </label>
                    ))}
                    {filteredMembers.length === 0 && (
                      <p className="text-center py-8 text-muted-foreground text-sm">No members found</p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          )}
        </TabsContent>

        <TabsContent value="templates" className="mt-6 space-y-6">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              Reusable quick-fill messages · {templates.length} template{templates.length !== 1 ? "s" : ""}
            </p>
            <button
              type="button"
              data-help="notify-add-template"
              onClick={openCreateTemplate}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2"
            >
              <span className="text-xl leading-none">+</span>Add Template
            </button>
          </div>

          {loadFailed(templatesQuery) ? (
            <AdminLoadFailed title="Couldn't load the templates" queries={[templatesQuery]} />
          ) : templatesLoading ? (
            <div className="space-y-3">
              {[1, 2].map((i) => <div key={i} className="h-24 bg-muted/30 rounded-xl animate-pulse" />)}
              <AdminSlowLine />
            </div>
          ) : templates.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground">
              <FileText className="w-12 h-12 mx-auto mb-3 opacity-20" />
              <p className="text-sm">No templates yet. Create your first one.</p>
            </div>
          ) : (
            templateCategories.map((category) => (
              <div key={category}>
                <p className={cn(FORM_LABEL_CLS, "mb-3")}>{category}</p>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {templates.filter((t) => t.category === category).map((template) => (
                    <div
                      key={template.id}
                      data-help="notify-template-card"
                      className="bg-muted/30 p-4 rounded-xl border border-transparent hover:border-border/50 transition-colors cursor-pointer group"
                      onClick={() => applyTemplate(template)}
                    >
                      <div className="flex items-start justify-between mb-2 gap-2">
                        <p className="font-semibold text-sm">{template.label}</p>
                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                          <button
                            type="button"
                            data-help="notify-template-use"
                            className="rounded-lg bg-accent/10 text-accent px-2 py-1 text-xs font-semibold hover:bg-accent/20"
                            onClick={(e) => { e.stopPropagation(); applyTemplate(template); }}
                          >
                            Use
                          </button>
                          <Tooltip delayDuration={0}>
                            <TooltipTrigger asChild>
                              <button
                                type="button"
                                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                                onClick={(e) => { e.stopPropagation(); openEditTemplate(template); }}
                                aria-label="Edit template"
                                data-help="notify-template-edit"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            </TooltipTrigger>
                            <TooltipContent side="top">Edit</TooltipContent>
                          </Tooltip>
                          <Tooltip delayDuration={0}>
                            <TooltipTrigger asChild>
                              <button
                                type="button"
                                className="rounded-lg p-1.5 text-destructive hover:bg-destructive/10"
                                onClick={(e) => { e.stopPropagation(); setDeleteTemplateId(template.id); }}
                                aria-label="Delete template"
                                data-help="notify-template-delete"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </TooltipTrigger>
                            <TooltipContent side="top">Delete</TooltipContent>
                          </Tooltip>
                        </div>
                      </div>
                      <p className="text-xs font-medium text-accent mb-1">{template.title}</p>
                      <p className="text-xs text-muted-foreground line-clamp-3">{template.message}</p>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </TabsContent>

        <TabsContent value="automations" className="mt-6 space-y-6">
          <div data-help="notify-auto-intro" className="bg-muted/30 p-5 rounded-xl border border-border/50">
            <div className="flex items-center gap-2 mb-1">
              <Zap className="w-4 h-4 text-accent" />
              <p className={FORM_LABEL_CLS}>Automatic Notifications</p>
            </div>
            <p className="text-sm text-muted-foreground">
              These notifications are sent automatically when specific events occur. Edit a message to change what members see in the app and in their push notifications; switch one off to stop sending it. The <strong>Staff alerts</strong> at the bottom go to the academy's staff, not to members.
            </p>
          </div>

          {/* The switches show the saved state only - on a failed read they would all read "on". */}
          {loadFailed(automationsQuery) ? (
            <AdminLoadFailed title="Couldn't load the automatic notifications" queries={[automationsQuery]} />
          ) : automationsLoading ? (
            <div className="space-y-3">
              {[1, 2].map((i) => <div key={i} className="h-32 bg-muted/30 rounded-xl animate-pulse" />)}
              <AdminSlowLine />
            </div>
          ) : AUTOMATION_GROUPS.map((group) => (
          <div key={group} className="space-y-3">
          <p className={FORM_LABEL_CLS}>{group}</p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {AUTOMATION_META.filter((meta) => meta.group === group).map((meta) => {
              const row = automationByKey.get(meta.key);
              const isEnabled = row ? row.enabled : true;
              return (
                <div
                  key={meta.key}
                  data-help="notify-auto-card"
                  className={cn(
                    "p-5 rounded-xl space-y-3 border transition-opacity",
                    isEnabled ? "bg-muted/30 border-border/50" : "bg-muted/10 border-transparent opacity-60"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <meta.icon className={cn("w-4 h-4 shrink-0", isEnabled ? meta.color : "text-muted-foreground")} />
                      <p className="font-semibold text-sm truncate">{meta.title}</p>
                    </div>
                    <Switch
                      data-help="notify-auto-switch"
                      checked={isEnabled}
                      onCheckedChange={(checked) => handleToggleAutomation(meta.key, checked)}
                      disabled={!row}
                    />
                  </div>

                  <p className="text-xs text-muted-foreground">{meta.trigger}</p>

                  <div data-help="notify-auto-text" className="bg-card p-3 rounded-xl border border-border space-y-1">
                    <p className="text-xs font-semibold text-foreground">
                      {row ? <TemplateText text={row.title} fields={meta.vars} /> : "—"}
                    </p>
                    <p className="text-xs text-muted-foreground whitespace-pre-wrap">
                      {row ? <TemplateText text={row.message} fields={meta.vars} /> : ""}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 text-[11px] text-muted-foreground/70">
                      {meta.vars.length > 0
                        ? `Filled in automatically: ${meta.vars.map((v) => TEMPLATE_FIELDS[v]?.label ?? v).join(", ")}`
                        : "Same text for everyone"}
                    </span>
                    <button
                      type="button"
                      data-help="notify-auto-edit"
                      onClick={() => row && openEditAutomation(row)}
                      disabled={!row}
                      className="rounded-lg bg-accent/10 text-accent px-2.5 py-1 text-xs font-semibold hover:bg-accent/20 transition-colors flex items-center gap-1 shrink-0 disabled:opacity-50"
                    >
                      <Pencil className="w-3 h-3" /> Edit
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          </div>
          ))}

          <div className="bg-muted/30 p-4 rounded-xl border border-border/50">
            <p className="text-xs text-muted-foreground">
              <strong>Note:</strong> The "Membership Expiring Soon" notification fires when a membership record is updated and the end date is within 7 days. For proactive daily checks, a scheduled job would be needed.
            </p>
          </div>
        </TabsContent>

        <TabsContent value="history" className="mt-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                data-help="notify-history-search"
                placeholder="Search history..."
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                className={cn(FORM_INPUT_CLS, "pl-9")}
              />
            </div>
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => refetchHistory()}
                  className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
                  aria-label="Refresh history"
                  data-help="notify-history-refresh"
                >
                  <RefreshCw className="w-4 h-4 text-foreground" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Refresh</TooltipContent>
            </Tooltip>
          </div>

          {loadFailed(historyQuery) ? (
            <AdminLoadFailed title="Couldn't load the sent notifications" queries={[historyQuery]} />
          ) : historyLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-24 bg-muted/30 rounded-xl animate-pulse" />
              ))}
              <AdminSlowLine />
            </div>
          ) : historyGroups.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground">
              <Bell className="w-12 h-12 mx-auto mb-3 opacity-20" />
              <p className="text-sm">No notifications sent yet</p>
            </div>
          ) : (
            <div data-help="notify-history-list" className="space-y-3">
              {historyGroups.map((group, idx) => (
                <div key={idx} data-help="notify-history-item" className="bg-muted/30 p-5 rounded-xl border border-transparent hover:border-border/50 transition-colors">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <Bell className="w-4 h-4 text-accent shrink-0" />
                        <p className="font-semibold text-sm truncate">{group.title}</p>
                      </div>
                      <p className="text-sm text-muted-foreground whitespace-pre-wrap line-clamp-2 mb-2">{group.message}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs bg-accent/10 text-accent px-2 py-0.5 rounded-lg font-medium">
                          {group.recipients.length} recipient{group.recipients.length > 1 ? "s" : ""}
                        </span>
                        {group.recipients.length <= 3 ? (
                          group.recipients.map((r, i) => (
                            <RecordLink key={i} to={recipientTarget(r.id)} data-help-private className="text-xs text-muted-foreground">{r.name}</RecordLink>
                          ))
                        ) : (
                          <span data-help-private className="text-xs text-muted-foreground">
                            {group.recipients.slice(0, 2).map((r, i) => (
                              <Fragment key={i}>
                                {i > 0 && ", "}
                                <RecordLink to={recipientTarget(r.id)}>{r.name}</RecordLink>
                              </Fragment>
                            ))}{" "}
                            +{group.recipients.length - 2} more
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-2 shrink-0">
                      <span className="text-xs text-muted-foreground/60">
                        {group.created_at
                          ? new Date(group.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
                          : "—"}
                      </span>
                      <span data-help="notify-history-sender" data-help-private className="text-xs text-muted-foreground">
                        {group.sentByName ? `Sent by ${group.sentByName}` : "—"}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={templateDialogOpen} onOpenChange={setTemplateDialogOpen}>
        <DialogContent className="max-w-lg rounded-3xl sm:rounded-3xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-black tracking-wider">
              <span className="text-muted-foreground/50">{editingTemplate ? "EDIT" : "NEW"}</span>{" "}
              <span className="text-foreground">TEMPLATE</span>
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Label *</Label>
                <Input
                  data-help="notify-template-label"
                  value={templateForm.label}
                  onChange={(e) => setTemplateForm((f) => ({ ...f, label: e.target.value }))}
                  placeholder="e.g. Welcome New Member"
                  maxLength={60}
                  className={FORM_INPUT_CLS}
                />
              </div>
              <div className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Category</Label>
                <Select
                  value={templateForm.category}
                  onValueChange={(category) => setTemplateForm((f) => ({ ...f, category }))}
                >
                  <SelectTrigger data-help="notify-template-category" className={FORM_SELECT_TRIGGER_CLS}>
                    <SelectValue placeholder="General" />
                  </SelectTrigger>
                  <SelectContent>
                    {templateCategories.map((category) => (
                      <SelectItem key={category} value={category}>
                        {category}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>Title *</Label>
              <Input
                data-help="notify-template-title"
                value={templateForm.title}
                onChange={(e) => setTemplateForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Notification title"
                maxLength={100}
                className={FORM_INPUT_CLS}
              />
            </div>

            <div className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>Message *</Label>
              <Textarea
                data-help="notify-template-message"
                value={templateForm.message}
                onChange={(e) => setTemplateForm((f) => ({ ...f, message: e.target.value }))}
                placeholder="Template message..."
                rows={5}
                maxLength={500}
                className={FORM_TEXTAREA_CLS}
              />
              <p className="text-xs text-muted-foreground/60">{templateForm.message.length}/500</p>
            </div>
          </div>

          <DialogFooter className="flex flex-row items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setTemplateDialogOpen(false)}
              className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              data-help="notify-template-save"
              onClick={handleSaveTemplate}
              disabled={templateSaving}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
            >
              {templateSaving ? "Saving..." : editingTemplate ? "Save Changes" : "Create Template"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editingAutomation} onOpenChange={(o) => { if (!o) setEditingAutomation(null); }}>
        <DialogContent className="max-w-lg rounded-3xl sm:rounded-3xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-black tracking-wider">
              <span className="text-muted-foreground/50">EDIT</span>{" "}
              <span className="text-foreground">AUTO NOTIFICATION</span>
            </DialogTitle>
          </DialogHeader>

          {(() => {
            const fields = fieldsOf(editingAutomation?.key);
            const unknown = unknownTemplateFields(`${automationForm.title} ${automationForm.message}`, fields);
            const storedTitle = fromFriendlyTemplate(automationForm.title, fields);
            const storedMessage = fromFriendlyTemplate(automationForm.message, fields);
            const hinted = fields.filter((f) => TEMPLATE_FIELDS[f]?.hint);
            return (
              <div className="space-y-4 py-1">
                {fields.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs text-muted-foreground">
                      Click to add a detail that is filled in for each member. It goes where your cursor is.
                    </p>
                    <div data-help="notify-auto-fields" className="flex flex-wrap items-center gap-1.5">
                      {fields.map((f) => (
                        <button
                          key={f}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => insertAutomationField(f)}
                          className="rounded-lg bg-accent/10 px-2 py-1 text-xs font-semibold text-accent hover:bg-accent/20 transition-colors"
                        >
                          + {TEMPLATE_FIELDS[f]?.label ?? f}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Title *</Label>
                  <Input
                    ref={automationTitleRef}
                    data-help="notify-auto-title"
                    value={automationForm.title}
                    onFocus={() => setAutomationActiveField("title")}
                    onChange={(e) => setAutomationForm((f) => ({ ...f, title: e.target.value }))}
                    maxLength={100}
                    className={FORM_INPUT_CLS}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Message *</Label>
                  <Textarea
                    ref={automationMessageRef}
                    data-help="notify-auto-message"
                    value={automationForm.message}
                    onFocus={() => setAutomationActiveField("message")}
                    onChange={(e) => setAutomationForm((f) => ({ ...f, message: e.target.value }))}
                    rows={5}
                    maxLength={500}
                    className={FORM_TEXTAREA_CLS}
                  />
                  <p className="text-xs text-muted-foreground/60">{automationForm.message.length}/500</p>
                  {unknown.length > 0 && (
                    <p className="text-xs text-gym-amber">
                      {unknown.map((u) => `[${u}]`).join(", ")} is not a detail this notification can fill in, so it will be sent exactly as written.
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Preview</Label>
                  <div data-help="notify-auto-preview" className="rounded-xl border border-border bg-card p-3 space-y-1">
                    <p className="text-sm font-semibold text-foreground">{previewTemplate(storedTitle, fields) || "—"}</p>
                    <p className="text-sm text-muted-foreground whitespace-pre-wrap">{previewTemplate(storedMessage, fields)}</p>
                  </div>
                  <p className="text-xs text-muted-foreground/60">
                    With example details. Members see their own class, date and name.
                  </p>
                  {hinted.length > 0 && (
                    <ul className="space-y-0.5 text-xs text-muted-foreground/70">
                      {hinted.map((f) => (
                        <li key={f}>
                          <span className="font-semibold text-accent">{TEMPLATE_FIELDS[f].label}</span>: {TEMPLATE_FIELDS[f].hint}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            );
          })()}

          <DialogFooter className="flex flex-row items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingAutomation(null)}
              className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              data-help="notify-auto-save"
              onClick={handleSaveAutomation}
              disabled={automationSaving}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
            >
              {automationSaving ? "Saving..." : "Save Changes"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTemplateId} onOpenChange={() => setDeleteTemplateId(null)}>
        <AlertDialogContent className="rounded-3xl sm:rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl font-black tracking-wider">
              <span className="text-muted-foreground/50">DELETE</span>{" "}
              <span className="text-foreground">TEMPLATE</span>
            </AlertDialogTitle>
            <AlertDialogDescription>
              This template will be removed. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors h-auto">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              data-help="notify-template-delete-confirm"
              onClick={confirmDeleteTemplate}
              className="rounded-xl bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90 transition-colors h-auto flex items-center gap-2"
            >
              <Trash2 className="w-4 h-4" /> Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
