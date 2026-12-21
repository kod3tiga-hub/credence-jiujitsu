import type { ActivityActor, ActivityKind } from "@/lib/activityLog";
import { beltBase, beltName, isBeltColor } from "@/lib/beltUtils";
import { TEMPLATE_FIELDS, toFriendlyTemplate } from "@/lib/automationTemplates";
import { sessionDayLabel, type RecordTarget } from "@/lib/recordLinks";

export interface LogEntry {
  id: string;
  action: string;
  /** The action in words when it is not in ACTION_DISPLAY_LABELS (booking events). */
  action_label?: string;
  /** The tab it belongs to (activity_logs.category, or the record's own kind). */
  kind: ActivityKind;
  /** Who did it: the By column. */
  actor: ActivityActor;
  entity_type?: string | null;
  user_id: string | null;
  details: unknown;
  ip_address?: string | null;
  created_at: string;
  source: "activity_logs" | "memberships" | "promotions" | "registrations" | "booking_events" | "merch_orders";
  message: string;
  changesText: string;
  beforeText: string;
  afterText: string;
  changeRows: Array<{ field: string; before: string; after: string }>;
  user_name?: string;
  /** Whose page the User name opens; null = plain text. */
  subject?: LogSubject | null;
  /** The record the opened entry links to - an invoice, a merch order, a session. */
  record?: LogRecord | null;
  payment_proof_url?: string | null;
}

/**
 * Who an entry's User column names, for its link: an account - a coach, staff or a
 * member, told apart at render time by `accountRecordTarget` - or a record named directly (a
 * coach profile, a child member, who has no account).
 */
export type LogSubject = { type: "account"; id: string } | RecordTarget;

/** The record an opened entry links to, with the words the link shows ("Invoice INV-0012"). */
export interface LogRecord {
  target: RecordTarget;
  label: string;
}

/** The page an entry's User name opens: an account by what it is (coach, staff, member), else the record it names. */
export function subjectTarget(
  subject: LogSubject | null | undefined,
  accountTarget: (accountId: string) => RecordTarget | null,
): RecordTarget | null {
  if (!subject) return null;
  return subject.type === "account" ? accountTarget(subject.id) : subject;
}

/** Schedule entries about a slot or class that is gone: no session to open (plain text). */
const GONE_SCHEDULE_ACTIONS = new Set(["schedule_slot_removed", "one_time_class_removed", "special_class_removed"]);

const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);

/**
 * The links of an `activity_logs` entry, from what the database wrote into it:
 * - **User**: the coach a coach entry is about (`details.coach_id`), else the account (`user_id`),
 *   else the child member it names (`entity_id` of a `members` entry, or `details.member_id`).
 * - **Record**: the invoice of a payment entry; the session (date + slot) of a schedule entry,
 *   unless the slot or class was removed.
 */
export function activityEntryLinks(log: {
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  user_id: string | null;
  details: unknown;
}): { subject: LogSubject | null; record: LogRecord | null } {
  const details = parseDetailsObject(log.details);
  const coachId = text(details?.coach_id);
  const childId = log.entity_type === "members" ? log.entity_id : text(details?.member_id);
  const subject: LogSubject | null = coachId
    ? { type: "coach", id: coachId }
    : log.user_id
      ? { type: "account", id: log.user_id }
      : childId
        ? { type: "member", id: childId }
        : null;

  let record: LogRecord | null = null;
  if (log.entity_type === "payment_invoices" && log.entity_id) {
    const number = text(details?.invoice_number);
    record = { target: { type: "invoice", id: log.entity_id }, label: number ? `Invoice ${number}` : "Invoice" };
  } else {
    const scheduleId = text(details?.schedule_id);
    const date = text(details?.session_date);
    if (scheduleId && date && !GONE_SCHEDULE_ACTIONS.has(log.action)) {
      const label = ["Session", text(details?.subject), sessionDayLabel(date)].filter(Boolean).join(" · ");
      record = { target: { type: "session", date, scheduleId }, label };
    }
  }
  return { subject, record };
}

export const FIELD_LABELS: Record<string, string> = {
  // Member Detail → Edit Profile (member_profile_updated) uses the form's own labels.
  date_of_birth: "Date of Birth",
  joined_at: "Member Since",
  belt_rank: "Belt Rank",
  declared_belt: "Declared Belt",
  first_time_bjj: "First Time BJJ",
  plan_id: "Plan ID",
  plan_name: "Plan",
  status: "Status",
  start_date: "Start Date",
  end_date: "End Date",
  // Coach entries: the names coach_profile_field_label uses.
  active: "Active",
  profile_image: "Photo",
  photo_url: "Photo",
  hero_image_url: "Hero Photo",
  photo_framing: "Photo Framing",
  belt_degree: "Belt Degree",
  full_bio: "Full Bio",
  since_year: "Training Since",
  lineage_chain: "Lineage",
  slug: "Page Address",
  // Invoice entries: the status in invoiceStatusMeta's words.
  invoice_status: "Status",
  reason: "Reason",
  // Schedule & Classes entries: the names schedule_log_field_label uses.
  gi_no_gi: "Gi / No-Gi",
  duration_minutes: "Duration (min)",
  image_url: "Image",
  header_image_url: "Header Image",
  // Website entries: the names website_log_field_label uses. A page
  // section's own fields read as paths ("Items › 2 › Title") through the capitalisation below.
  shown: "Shown on Site",
  review_link: "Review Link",
  is_enabled: "Section Shown",
  // Settings and Auto Notifications: the names settings_log_label uses.
  allow_registrations: "Registration Open",
  class_capacity_limits: "Capacity Limits",
  show_ask: "Show Ask",
  show_help_tools: "Show Help Tools",
  maintenance_mode: "Maintenance Mode",
  admin_whatsapp_number: "Admin WhatsApp Number",
  whatsapp_number: "WhatsApp Number",
  system_go_live_date: "Go-live Date",
  signup_welcome: "Sign-up Welcome",
  allow_same_day_booking: "Same-day Booking",
  schedule_time_slots: "Schedule Time Slots",
  instagram_url: "Instagram",
  facebook_url: "Facebook",
  youtube_url: "YouTube",
  transfer_expiry_days: "Days to Pay by Transfer",
  desk_expiry_days: "Days to Collect a Desk Order",
  max_unpaid_orders: "Unpaid Orders Allowed",
  low_stock_threshold: "Low Stock At",
  enabled: "Switched On",
};

export const formatValue = (value: unknown): string => {
  if (value === null || value === undefined) return "-";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return "[unreadable]";
  }
};

export const formatFieldLabel = (key: string) =>
  FIELD_LABELS[key] || key.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());

export const formatFieldValue = (key: string, value: unknown): string => {
  if (value === null || value === undefined || value === "") return "-";
  if (typeof value === "boolean") return value ? "Yes" : "No";

  if (typeof value === "string") {
    const normalized = value.trim();

    if ((key === "payment_method" || key === "status" || key === "gender") && normalized) {
      return normalized.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
    }

    if ((key === "belt_rank" || key === "declared_belt") && normalized) {
      if (normalized === "no_belt") return "No Belt";
      const belt = normalized.toLowerCase();
      if (isBeltColor(belt)) return beltName(belt); // "grey_white" → "Grey/White"
      return normalized.charAt(0).toUpperCase() + normalized.slice(1);
    }

    if ((key.endsWith("_date") || key === "date_of_birth" || key === "joined_at") && normalized) {
      const parsed = new Date(normalized);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" });
      }
    }

    return normalized;
  }

  if (typeof value === "number" && key === "amount") {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(value);
  }

  return formatValue(value);
};

export const getObjectRecord = (value: unknown): Record<string, unknown> | null => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
};

const formatFieldBlock = (obj: Record<string, unknown> | null, keys: string[]) => {
  if (!obj || keys.length === 0) return "-";
  const lines = keys
    .filter((key) => key in obj)
    .map((key) => `${formatFieldLabel(key)}: ${formatFieldValue(key, obj[key])}`);
  return lines.length > 0 ? lines.join("\n") : "-";
};

export const parseDetails = (details: unknown) => {
  let detailsObj: Record<string, unknown> | null = null;
  let detailsText = "";

  if (typeof details === "string") {
    detailsText = details;
    try {
      const parsed = JSON.parse(details);
      if (parsed && typeof parsed === "object") detailsObj = parsed as Record<string, unknown>;
    } catch {
      // keep plain text
    }
  } else if (details && typeof details === "object") {
    detailsObj = details as Record<string, unknown>;
    detailsText = formatValue(details);
  }

  const message =
    typeof detailsObj?.message === "string" && detailsObj.message.trim()
      ? String(detailsObj.message)
      : detailsText || "-";

  const beforeObj = getObjectRecord(detailsObj?.before ?? null);
  const afterObj = getObjectRecord(detailsObj?.after ?? null);

  let beforeText = "-";
  let afterText = "-";
  let changesText = "-";
  const changeRows: Array<{ field: string; before: string; after: string }> = [];

  if (beforeObj || afterObj) {
    const hiddenKeys = new Set(["payment_proof_url"]);
    const keySet = new Set<string>([
      ...Object.keys(beforeObj || {}),
      ...Object.keys(afterObj || {}),
    ]);

    const changedKeys = Array.from(keySet).filter((key) => {
      const beforeVal = beforeObj?.[key] ?? null;
      const afterVal = afterObj?.[key] ?? null;
      return JSON.stringify(beforeVal) !== JSON.stringify(afterVal);
    });

    const visibleChangedKeys = changedKeys.filter((key) => !hiddenKeys.has(key));
    const visibleAllKeys = Array.from(keySet).filter((key) => !hiddenKeys.has(key));
    const keysToShow = visibleChangedKeys.length > 0 ? visibleChangedKeys : visibleAllKeys;
    beforeText = formatFieldBlock(beforeObj, keysToShow);
    afterText = formatFieldBlock(afterObj, keysToShow);

    const changeLines = keysToShow.map((key) => {
      const from = formatFieldValue(key, beforeObj?.[key] ?? null);
      const to = formatFieldValue(key, afterObj?.[key] ?? null);
      changeRows.push({ field: formatFieldLabel(key), before: from, after: to });
      return `${formatFieldLabel(key)}: ${from} -> ${to}`;
    });
    changesText = changeLines.length > 0 ? changeLines.join("\n") : "-";
  } else {
    beforeText = formatValue(detailsObj?.before ?? null);
    afterText = formatValue(detailsObj?.after ?? null);
    changesText = "-";
  }

  return { message, beforeText, afterText, changesText, changeRows };
};

/**
 * An Auto Notifications entry with its {{class}} fields shown as [Class], the way the
 * Auto Notifications card shows them - an admin never sees {{…}}.
 */
export const friendlyTemplateDetails = (details: unknown): unknown => {
  const obj = parseDetailsObject(details);
  if (!obj) return details;
  const fields = Object.keys(TEMPLATE_FIELDS);
  const side = (value: unknown) => {
    const rec = getObjectRecord(value);
    if (!rec) return value;
    return Object.fromEntries(
      Object.entries(rec).map(([key, v]) => [key, typeof v === "string" && (key === "title" || key === "message") ? toFriendlyTemplate(v, fields) : v]),
    );
  };
  return { ...obj, before: side(obj.before), after: side(obj.after) };
};

export const parseDetailsObject = (details: unknown): Record<string, unknown> | null => {
  if (!details) return null;
  if (typeof details === "object" && !Array.isArray(details)) {
    return details as Record<string, unknown>;
  }
  if (typeof details === "string") {
    try {
      const parsed = JSON.parse(details);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
};

export const getPaymentProofUrlFromDetails = (details: unknown): string | null => {
  const detailsObj = parseDetailsObject(details);
  if (!detailsObj) return null;

  const direct =
    typeof detailsObj.payment_proof_url === "string" ? detailsObj.payment_proof_url : null;
  if (direct) return direct;

  const afterObj = getObjectRecord(detailsObj.after ?? null);
  return afterObj && typeof afterObj.payment_proof_url === "string"
    ? afterObj.payment_proof_url
    : null;
};

export const ACTION_DISPLAY_LABELS: Record<string, string> = {
  // Registration and renewal are one action; the older labels stay so existing log rows still
  // read correctly.
  membership_status_updated:  "Membership Status Update",
  membership_registered:      "Membership",
  membership_renewal:         "Membership Renewal",
  membership_updated_unified: "Membership Renewal",
  membership:                 "Membership",
  payment:                    "Payment",
  deleted_payment:            "Payment Deleted",
  promotion:                  "Promotion",
  member_promoted:            "Belt Promotion",
  member_promoted_bulk:       "Bulk Promotion",
  member_belt_corrected:      "Belt Correction",
  member_belt_verified:       "Belt Verified",
  member_profile_updated:     "Profile Update",
  member_added:               "Member Added",
  created_coach_account:      "Coach Created",
  deleted_coach:              "Coach Deleted",
  coach_checked_in:           "Coach Check-in",
  coach_checked_out:          "Coach Check-out",
  coach_activated:            "Coach Activated",
  coach_deactivated:          "Coach Deactivated",
  coach_profile_updated:      "Coach Profile Update",
  session_photos_added:       "Photos Added",
  session_photos_published:   "Photos to Gallery",
  session_photo_removed:      "Photo Removed",
  reset_member_password:      "Member Password Reset",
  bulk_import_members:        "Legacy Members Imported",
  // Invoice steps, written by trg_log_invoice_step.
  invoice_created:            "Invoice Created",
  invoice_proof_uploaded:     "Proof Uploaded",
  invoice_cancelled:          "Invoice Cancelled",
  payment_recorded:           "Payment Recorded",
  payment_verified:           "Payment Verified",
  payment_denied:             "Payment Declined",
  // Merch order steps (shop_order_events, read by the page as its own source).
  merch_placed:               "Merch Order Placed",
  merch_proof_submitted:      "Merch Proof Sent",
  merch_verified:             "Merch Payment Verified",
  merch_denied:               "Merch Payment Denied",
  merch_ready:                "Merch Ready for Pickup",
  merch_picked_up:            "Merch Picked Up",
  merch_cancelled:            "Merch Order Cancelled",
  merch_expired:              "Merch Order Expired",
  merch_extended:             "Merch Deadline Extended",
  merch_note:                 "Merch Note",
  // The record-backed row is the account created at step 2 of /register; the entry
  // complete_registration writes is the finished registration.
  // Schedule & Classes, written by the schedule tables' triggers and
  // save_special_class. The Schedule Manager's words: Cancel = one date, Deactivate = every week,
  // Delete = permanent.
  schedule_slot_added:        "Weekly Class Added",
  schedule_slot_updated:      "Weekly Class Changed",
  schedule_slot_deactivated:  "Weekly Class Deactivated",
  schedule_slot_activated:    "Weekly Class Activated",
  schedule_slot_removed:      "Weekly Class Deleted",
  session_updated:            "Date Changed",
  session_change_undone:      "Change Undone",
  session_cancelled:          "Date Cancelled",
  session_restored:           "Date Restored",
  session_reset:              "Date Reset",
  one_time_class_added:       "One-time Class Added",
  one_time_class_updated:     "One-time Class Changed",
  one_time_class_cancelled:   "One-time Class Cancelled",
  one_time_class_restored:    "One-time Class Restored",
  one_time_class_removed:     "One-time Class Deleted",
  special_class_created:      "Special Class Added",
  special_class_updated:      "Special Class Changed",
  special_class_cancelled:    "Special Class Cancelled",
  special_class_restored:     "Special Class Restored",
  special_class_removed:      "Special Class Removed",
  guest_coach_added:          "Guest Coach Added",
  guest_coach_renamed:        "Guest Coach Renamed",
  guest_coach_removed:        "Guest Coach Removed",
  class_added:                "Class Added",
  class_updated:              "Class Changed",
  class_activated:            "Class Activated",
  class_deactivated:          "Class Deactivated",
  class_deleted:              "Class Deleted",
  // Website, grouped per person and section within 15 minutes.
  website_section_updated:    "Page Edited",
  website_section_removed:    "Section Removed",
  website_order_changed:      "Order Changed",
  faq_added:                  "FAQ Added",
  faq_updated:                "FAQ Changed",
  faq_removed:                "FAQ Removed",
  testimonial_added:          "Testimonial Added",
  testimonial_updated:        "Testimonial Changed",
  testimonial_removed:        "Testimonial Removed",
  gallery_photo_added:        "Gallery Photo Added",
  gallery_photo_updated:      "Gallery Photo Changed",
  gallery_photo_removed:      "Gallery Photo Removed",
  // News & Events, on Website.
  news_item_created:          "News Item Drafted",
  news_item_updated:          "News Item Changed",
  news_item_published:        "News Item Published",
  news_item_scheduled:        "News Item Scheduled",
  news_item_hidden:           "News Item Hidden",
  news_item_unpublished:      "News Item Back to Draft",
  news_item_deleted:          "News Item Deleted",
  news_draft_dismissed:       "Suggested Draft Dismissed",
  competition_added:          "Competition Added",
  competition_submitted:      "Competition Added by Member",
  competition_updated:        "Competition Changed",
  competition_approved:       "Competition Approved",
  competition_merged:         "Competition Merged",
  competition_deleted:        "Competition Deleted",
  competition_division_added:     "Division Added",
  competition_division_submitted: "Division Added by Member",
  competition_division_updated:   "Division Changed",
  competition_division_approved:  "Division Approved",
  competition_division_merged:    "Division Merged",
  competition_division_deleted:   "Division Deleted",
  competition_entry_added:     "Athlete Added",
  competition_entry_confirmed: "Athlete Confirmed",
  competition_entry_declined:  "Athlete Declined",
  competition_entry_removed:   "Athlete Removed",
  competition_result_confirmed: "Result Confirmed",
  // Settings, Auto Notifications and notifications sent by hand, on Staff.
  settings_changed:           "Settings Changed",
  auto_notification_changed:  "Auto Notification Changed",
  auto_notification_switched_on:  "Auto Notification On",
  auto_notification_switched_off: "Auto Notification Off",
  notification_sent:          "Notification Sent",
  registration:               "Account Created",
  registration_completed:     "Registration Completed",
  // Written by sign_waiver / staff_sign_waiver.
  waiver_signed:              "Waiver Signed",
  waiver_signed_assisted:     "Waiver Signed at the Desk",
  // Written by staff_fill_training_details.
  training_details_filled_by_staff: "Ready-to-Train Details Filled In",
  membership_expired_notice:  "Membership Expired",
  membership_expired_notice_skipped: "Skipped — Already Renewed",
  login:                      "Sign In",
  logout:                     "Sign Out",
  booking:                    "Booking",
  create:                     "Create",
  update:                     "Update",
  delete:                     "Delete",
  created_managed_admin:             "Sub-Admin Created",
  updated_managed_admin_permissions: "Permissions Updated",
  activated_managed_admin:           "Sub-Admin Activated",
  deactivated_managed_admin:         "Sub-Admin Deactivated",
  reset_managed_admin_password:      "Password Reset",
  moderator_access_denied:           "Access Denied",
  database_backup:                   "Database Backup",
  database_restore_started:          "Restore Started",
  database_restore:                  "Database Restore",
};

export const getActionColor = (action: string) => {
  const colors: Record<string, string> = {
    login:                      "bg-blue-500/10 text-blue-500 border-blue-500/30",
    logout:                     "bg-slate-500/10 text-slate-400 border-slate-500/30",
    create:                     "bg-green-500/10 text-green-500 border-green-500/30",
    update:                     "bg-amber-500/10 text-amber-500 border-amber-500/30",
    delete:                     "bg-red-500/10 text-red-500 border-red-500/30",
    membership:                 "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
    membership_status_updated:  "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
    membership_registered:      "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
    membership_renewal:         "bg-teal-500/10 text-teal-400 border-teal-500/30",
    membership_updated_unified: "bg-teal-500/10 text-teal-400 border-teal-500/30",
    promotion:                  "bg-purple-500/10 text-purple-500 border-purple-500/30",
    member_promoted:            "bg-purple-500/10 text-purple-500 border-purple-500/30",
    member_promoted_bulk:       "bg-violet-500/10 text-violet-500 border-violet-500/30",
    member_belt_corrected:      "bg-amber-500/10 text-amber-500 border-amber-500/30",
    member_belt_verified:       "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
    member_profile_updated:     "bg-amber-500/10 text-amber-500 border-amber-500/30",
    member_added:               "bg-green-500/10 text-green-500 border-green-500/30",
    payment:                    "bg-cyan-500/10 text-cyan-500 border-cyan-500/30",
    invoice_created:            "bg-sky-500/10 text-sky-400 border-sky-500/30",
    invoice_proof_uploaded:     "bg-amber-500/10 text-amber-500 border-amber-500/30",
    invoice_cancelled:          "bg-slate-500/10 text-slate-400 border-slate-500/30",
    payment_verified:           "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
    payment_recorded:           "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
    payment_denied:             "bg-red-500/10 text-red-500 border-red-500/30",
    merch_placed:               "bg-sky-500/10 text-sky-400 border-sky-500/30",
    merch_proof_submitted:      "bg-amber-500/10 text-amber-500 border-amber-500/30",
    merch_verified:             "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
    merch_denied:               "bg-red-500/10 text-red-500 border-red-500/30",
    merch_ready:                "bg-cyan-500/10 text-cyan-500 border-cyan-500/30",
    merch_picked_up:            "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
    merch_cancelled:            "bg-slate-500/10 text-slate-400 border-slate-500/30",
    merch_expired:              "bg-slate-500/10 text-slate-400 border-slate-500/30",
    merch_extended:             "bg-violet-500/10 text-violet-500 border-violet-500/30",
    deleted_payment:            "bg-red-500/10 text-red-500 border-red-500/30",
    registration:               "bg-indigo-500/10 text-indigo-500 border-indigo-500/30",
    registration_completed:     "bg-green-500/10 text-green-500 border-green-500/30",
    waiver_signed:              "bg-green-500/10 text-green-500 border-green-500/30",
    waiver_signed_assisted:     "bg-green-500/10 text-green-500 border-green-500/30",
    training_details_filled_by_staff: "bg-green-500/10 text-green-500 border-green-500/30",
    membership_expired_notice:  "bg-red-500/10 text-red-500 border-red-500/30",
    membership_expired_notice_skipped: "bg-slate-500/10 text-slate-400 border-slate-500/30",
    coach_checked_in:           "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
    coach_checked_out:          "bg-teal-500/10 text-teal-400 border-teal-500/30",
    coach_activated:            "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
    coach_deactivated:          "bg-slate-500/10 text-slate-400 border-slate-500/30",
    coach_profile_updated:      "bg-amber-500/10 text-amber-500 border-amber-500/30",
    session_photos_added:       "bg-cyan-500/10 text-cyan-500 border-cyan-500/30",
    session_photos_published:   "bg-violet-500/10 text-violet-500 border-violet-500/30",
    session_photo_removed:      "bg-red-500/10 text-red-500 border-red-500/30",
    schedule_slot_added:        "bg-green-500/10 text-green-500 border-green-500/30",
    schedule_slot_updated:      "bg-amber-500/10 text-amber-500 border-amber-500/30",
    schedule_slot_deactivated:  "bg-slate-500/10 text-slate-400 border-slate-500/30",
    schedule_slot_activated:    "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
    schedule_slot_removed:      "bg-red-500/10 text-red-500 border-red-500/30",
    session_updated:            "bg-amber-500/10 text-amber-500 border-amber-500/30",
    session_change_undone:      "bg-violet-500/10 text-violet-500 border-violet-500/30",
    session_cancelled:          "bg-red-500/10 text-red-500 border-red-500/30",
    session_restored:           "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
    session_reset:              "bg-sky-500/10 text-sky-400 border-sky-500/30",
    one_time_class_added:       "bg-green-500/10 text-green-500 border-green-500/30",
    one_time_class_updated:     "bg-amber-500/10 text-amber-500 border-amber-500/30",
    one_time_class_cancelled:   "bg-red-500/10 text-red-500 border-red-500/30",
    one_time_class_restored:    "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
    one_time_class_removed:     "bg-red-500/10 text-red-500 border-red-500/30",
    special_class_created:      "bg-orange-500/10 text-orange-500 border-orange-500/30",
    special_class_updated:      "bg-amber-500/10 text-amber-500 border-amber-500/30",
    special_class_cancelled:    "bg-red-500/10 text-red-500 border-red-500/30",
    special_class_restored:     "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
    special_class_removed:      "bg-red-500/10 text-red-500 border-red-500/30",
    guest_coach_added:          "bg-cyan-500/10 text-cyan-500 border-cyan-500/30",
    guest_coach_renamed:        "bg-amber-500/10 text-amber-500 border-amber-500/30",
    guest_coach_removed:        "bg-slate-500/10 text-slate-400 border-slate-500/30",
    class_added:                "bg-green-500/10 text-green-500 border-green-500/30",
    class_updated:              "bg-amber-500/10 text-amber-500 border-amber-500/30",
    class_activated:            "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
    class_deactivated:          "bg-slate-500/10 text-slate-400 border-slate-500/30",
    class_deleted:              "bg-red-500/10 text-red-500 border-red-500/30",
    booking:                    "bg-orange-500/10 text-orange-500 border-orange-500/30",
    website_section_updated:    "bg-amber-500/10 text-amber-500 border-amber-500/30",
    website_section_removed:    "bg-red-500/10 text-red-500 border-red-500/30",
    website_order_changed:      "bg-violet-500/10 text-violet-500 border-violet-500/30",
    faq_added:                  "bg-green-500/10 text-green-500 border-green-500/30",
    faq_updated:                "bg-amber-500/10 text-amber-500 border-amber-500/30",
    faq_removed:                "bg-red-500/10 text-red-500 border-red-500/30",
    testimonial_added:          "bg-green-500/10 text-green-500 border-green-500/30",
    testimonial_updated:        "bg-amber-500/10 text-amber-500 border-amber-500/30",
    testimonial_removed:        "bg-red-500/10 text-red-500 border-red-500/30",
    gallery_photo_added:        "bg-green-500/10 text-green-500 border-green-500/30",
    gallery_photo_updated:      "bg-amber-500/10 text-amber-500 border-amber-500/30",
    gallery_photo_removed:      "bg-red-500/10 text-red-500 border-red-500/30",
    news_item_created:          "bg-zinc-500/10 text-zinc-400 border-zinc-500/30",
    news_item_updated:          "bg-amber-500/10 text-amber-500 border-amber-500/30",
    news_item_published:        "bg-green-500/10 text-green-500 border-green-500/30",
    news_item_scheduled:        "bg-sky-500/10 text-sky-500 border-sky-500/30",
    news_item_hidden:           "bg-slate-500/10 text-slate-400 border-slate-500/30",
    news_item_unpublished:      "bg-slate-500/10 text-slate-400 border-slate-500/30",
    news_item_deleted:          "bg-red-500/10 text-red-500 border-red-500/30",
    news_draft_dismissed:       "bg-slate-500/10 text-slate-400 border-slate-500/30",
    competition_added:          "bg-green-500/10 text-green-500 border-green-500/30",
    competition_submitted:      "bg-sky-500/10 text-sky-500 border-sky-500/30",
    competition_updated:        "bg-amber-500/10 text-amber-500 border-amber-500/30",
    competition_approved:       "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
    competition_merged:         "bg-violet-500/10 text-violet-500 border-violet-500/30",
    competition_deleted:        "bg-red-500/10 text-red-500 border-red-500/30",
    competition_division_added:     "bg-green-500/10 text-green-500 border-green-500/30",
    competition_division_submitted: "bg-sky-500/10 text-sky-500 border-sky-500/30",
    competition_division_updated:   "bg-amber-500/10 text-amber-500 border-amber-500/30",
    competition_division_approved:  "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
    competition_division_merged:    "bg-violet-500/10 text-violet-500 border-violet-500/30",
    competition_division_deleted:   "bg-red-500/10 text-red-500 border-red-500/30",
    competition_entry_added:     "bg-green-500/10 text-green-500 border-green-500/30",
    competition_entry_confirmed: "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
    competition_entry_declined:  "bg-red-500/10 text-red-500 border-red-500/30",
    competition_entry_removed:   "bg-red-500/10 text-red-500 border-red-500/30",
    competition_result_confirmed: "bg-amber-500/10 text-amber-500 border-amber-500/30",
    settings_changed:         "bg-amber-500/10 text-amber-500 border-amber-500/30",
    auto_notification_changed:  "bg-amber-500/10 text-amber-500 border-amber-500/30",
    auto_notification_switched_on:  "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
    auto_notification_switched_off: "bg-slate-500/10 text-slate-400 border-slate-500/30",
    notification_sent:          "bg-cyan-500/10 text-cyan-500 border-cyan-500/30",
    created_managed_admin:            "bg-green-500/10 text-green-500 border-green-500/30",
    updated_managed_admin_permissions: "bg-amber-500/10 text-amber-500 border-amber-500/30",
    activated_managed_admin:           "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
    deactivated_managed_admin:         "bg-slate-500/10 text-slate-400 border-slate-500/30",
    reset_managed_admin_password:      "bg-orange-500/10 text-orange-500 border-orange-500/30",
    moderator_access_denied:           "bg-red-500/10 text-red-500 border-red-500/30",
    database_backup:                   "bg-cyan-500/10 text-cyan-500 border-cyan-500/30",
    database_restore_started:          "bg-orange-500/10 text-orange-500 border-orange-500/30",
    database_restore:                  "bg-red-500/10 text-red-500 border-red-500/30",
  };
  return colors[action] ?? "bg-zinc-500/10 text-zinc-400 border-zinc-500/30";
};

/** A bar belt (Grey/White …) takes its plain colour's styling. */
const plainBelt = (belt: string): string => {
  const b = belt.toLowerCase();
  return isBeltColor(b) ? beltBase(b) : b;
};

export const getBeltStatColor = (belt: string): string => {
  const b = plainBelt(belt);
  if (b === "white")  return "text-zinc-300";
  if (b === "blue")   return "text-blue-400";
  if (b === "purple") return "text-purple-400";
  if (b === "brown")  return "text-amber-600";
  if (b === "black")  return "text-zinc-500";
  return "text-foreground";
};

export const getBeltActionColor = (belt: string): string => {
  const b = plainBelt(belt);
  if (b === "white")  return "bg-zinc-100/10 text-zinc-300 border-zinc-400/30";
  if (b === "blue")   return "bg-blue-500/10 text-blue-400 border-blue-400/30";
  if (b === "purple") return "bg-purple-500/10 text-purple-400 border-purple-400/30";
  if (b === "brown")  return "bg-amber-600/10 text-amber-600 border-amber-600/30";
  if (b === "black")  return "bg-zinc-700/20 text-zinc-400 border-zinc-600/30";
  return "bg-zinc-500/10 text-zinc-400 border-zinc-500/30";
};

/** An action in words, for the badge, the action filter and the numbers row. */
export const actionLabel = (log: Pick<LogEntry, "action" | "action_label">): string =>
  log.action_label ?? ACTION_DISPLAY_LABELS[log.action] ?? log.action.replace(/_/g, " ");

export const getSourceLabel = (source: string): string => {
  const labels: Record<string, string> = {
    activity_logs:  "Log Entry",
    booking_events: "Booking Event",
    merch_orders:   "Merch Order",
    memberships:   "Membership Record",
    promotions:    "Belt Record",
    registrations: "Registration",
  };
  return labels[source] ?? source;
};
