/**
 * Backup & Restore rules.
 *
 * A backup file copies every table below. Only the **restorable** group - settings and content -
 * can be put back from the page, through the server function `admin_restore_tables`, which works
 * in one transaction, never deletes a row and never notifies anyone. The **backup-only** group -
 * people and money - is in the file for the admin's own copy; it comes back only from a database
 * snapshot. Anything else in a file (a hand-edited or foreign file) is ignored.
 */

export type BackupTableGroup = "restorable" | "backup_only";

export const BACKUP_TABLES = [
  { name: "users", label: "Users & Profiles", group: "backup_only" },
  { name: "classes", label: "Classes", group: "restorable" },
  { name: "class_schedule", label: "Class Schedule", group: "restorable" },
  { name: "bookings", label: "Bookings", group: "backup_only" },
  { name: "payment_invoices", label: "Invoices", group: "backup_only" },
  { name: "payment_history", label: "Payment History", group: "backup_only" },
  { name: "membership_plans", label: "Membership Plans", group: "restorable" },
  { name: "user_memberships", label: "User Memberships", group: "backup_only" },
  { name: "coaches", label: "Coaches", group: "backup_only" },
  { name: "locations", label: "Locations", group: "restorable" },
  { name: "page_content", label: "Page Content", group: "restorable" },
  { name: "testimonials", label: "Testimonials", group: "restorable" },
  { name: "gallery", label: "Gallery", group: "restorable" },
  { name: "faqs", label: "FAQs", group: "restorable" },
  { name: "site_settings", label: "Site Settings", group: "restorable" },
  { name: "automation_settings", label: "Notification Wording", group: "restorable" },
  { name: "belt_promotions", label: "Belt Promotions", group: "backup_only" },
  { name: "contact_submissions", label: "Contact Submissions", group: "backup_only" },
  { name: "partnership_inquiries", label: "Partnership Inquiries", group: "backup_only" },
  // News & Events: backup-only - an item can tag people and point at a special class or a
  // competition, and entries are people's records, so they come back only from a database snapshot.
  // Announcements are items (there is no `announcements` table); an older file's copy is left out.
  { name: "news_items", label: "News & Events", group: "backup_only" },
  { name: "news_item_tags", label: "News & Events Tags", group: "backup_only" },
  { name: "news_draft_log", label: "Suggested Drafts Log", group: "backup_only" },
  { name: "competitions", label: "Competitions", group: "backup_only" },
  { name: "competition_divisions", label: "Competition Divisions", group: "backup_only" },
  { name: "competition_entries", label: "Competition Entries", group: "backup_only" },
  // Signed waivers: people's legal records, never put back from a file. The signature
  // images stay in the private bucket; the file holds their paths.
  { name: "waiver_versions", label: "Waiver Versions", group: "backup_only" },
  { name: "waiver_signatures", label: "Signed Waivers", group: "backup_only" },
] as const satisfies readonly { name: string; label: string; group: BackupTableGroup }[];

export type BackupTableName = (typeof BACKUP_TABLES)[number]["name"];

/** Tables `admin_restore_tables` accepts - keep equal to its `c_order` list. */
export const RESTORABLE_TABLES: readonly BackupTableName[] = BACKUP_TABLES
  .filter((t) => t.group === "restorable")
  .map((t) => t.name);

/** What the admin types to confirm a restore. */
export const RESTORE_CONFIRM_WORD = "RESTORE";

const TABLE_INFO = new Map<string, (typeof BACKUP_TABLES)[number]>(BACKUP_TABLES.map((t) => [t.name, t]));

export const isBackupTable = (name: string): name is BackupTableName => TABLE_INFO.has(name);

export const isRestorableTable = (name: string): name is BackupTableName =>
  TABLE_INFO.get(name)?.group === "restorable";

export const backupTableLabel = (name: string): string => TABLE_INFO.get(name)?.label ?? name;

export type BackupRow = Record<string, unknown>;

export type ParsedBackup = {
  createdAt: string | null;
  tables: Record<string, BackupRow[]>;
};

export type ParseBackupResult =
  | { success: true; backup: ParsedBackup; error?: never }
  | { success: false; error: string };

export function parseBackupFile(text: string): ParseBackupResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { success: false, error: "The file is not valid JSON." };
  }
  const tables = (raw as { tables?: unknown } | null)?.tables;
  if (!tables || typeof tables !== "object" || Array.isArray(tables)) {
    return { success: false, error: "Invalid backup file format." };
  }
  const timestamp = (raw as { timestamp?: unknown }).timestamp;
  const parsed: Record<string, BackupRow[]> = {};
  for (const [name, rows] of Object.entries(tables as Record<string, unknown>)) {
    if (Array.isArray(rows)) parsed[name] = rows.filter((r): r is BackupRow => !!r && typeof r === "object");
  }
  return {
    success: true,
    backup: { createdAt: typeof timestamp === "string" ? timestamp : null, tables: parsed },
  };
}

export type RestorePlanRow = {
  name: BackupTableName;
  label: string;
  rows: BackupRow[];
  fileCount: number;
  /** The table's row count now, or null when it could not be read (shown as "-"). */
  currentCount: number | null;
};

export type RestorePlan = {
  /** Restorable tables in the file, in page order - the ones the admin may tick. */
  tables: RestorePlanRow[];
  /** Backup-only tables in the file: kept in the file, never restored from the page. */
  backupOnly: BackupTableName[];
  /** Table names in the file that are not backup tables at all. */
  ignored: string[];
};

const pageOrder = (name: string) => BACKUP_TABLES.findIndex((t) => t.name === name);

export function planRestore(
  fileTables: Record<string, BackupRow[]>,
  currentCounts: Record<string, number | null>,
): RestorePlan {
  const tables: RestorePlanRow[] = [];
  const backupOnly: BackupTableName[] = [];
  const ignored: string[] = [];

  for (const [name, rows] of Object.entries(fileTables)) {
    if (!isBackupTable(name)) {
      ignored.push(name);
      continue;
    }
    if (!isRestorableTable(name)) {
      backupOnly.push(name);
      continue;
    }
    // An empty table has nothing to put back (a restore never removes rows).
    if (rows.length === 0) continue;
    tables.push({
      name,
      label: backupTableLabel(name),
      rows,
      fileCount: rows.length,
      currentCount: currentCounts[name] ?? null,
    });
  }

  tables.sort((a, b) => pageOrder(a.name) - pageOrder(b.name));
  backupOnly.sort((a, b) => pageOrder(a) - pageOrder(b));
  return { tables, backupOnly, ignored };
}

/**
 * The links a restore needs, checked before the confirm button turns on (the server checks
 * again and refuses the whole restore). A slot needs its class - in the database now or in the
 * ticked Classes rows - and its coach, which a restore cannot bring back.
 */
export function checkRestoreLinks(
  ticked: readonly RestorePlanRow[],
  existing: { classIds: ReadonlySet<string>; coachIds: ReadonlySet<string> },
  fileHasClasses: boolean,
): string[] {
  const slots = ticked.find((t) => t.name === "class_schedule");
  if (!slots) return [];

  const classIds = new Set(existing.classIds);
  for (const row of ticked.find((t) => t.name === "classes")?.rows ?? []) {
    if (typeof row.id === "string") classIds.add(row.id);
  }

  const problems: string[] = [];
  const noClass = slots.rows.filter((r) => typeof r.class_id === "string" && !classIds.has(r.class_id)).length;
  if (noClass > 0) {
    problems.push(
      `${noClass} ${noClass === 1 ? "slot belongs" : "slots belong"} to a class that no longer exists — ` +
        (fileHasClasses ? "tick Classes too." : "this file has no Classes to put back."),
    );
  }
  const noCoach = slots.rows.filter(
    (r) => typeof r.coach_id === "string" && !existing.coachIds.has(r.coach_id),
  ).length;
  if (noCoach > 0) {
    problems.push(
      `${noCoach} ${noCoach === 1 ? "slot names" : "slots name"} a coach that no longer exists — ` +
        "Class Schedule cannot be put back from this file.",
    );
  }
  return problems;
}

/** Why `admin_restore_tables` skipped a row, in words for the admin. */
export const RESTORE_SKIP_REASONS = {
  booked: "Members are booked on this slot. Change it in Schedule Manager, where members are told.",
  special_classes: "Moving this slot to another day would remove its upcoming special classes.",
  newer_row_same_name: "A newer one with the same name exists, so the newer one is kept.",
  special_class_gone: "Its special class no longer exists.",
  no_id: "The row in the file has no id.",
} as const;

export type RestoreSkipReason = keyof typeof RESTORE_SKIP_REASONS;

export const restoreSkipLabel = (reason: string): string =>
  (RESTORE_SKIP_REASONS as Record<string, string>)[reason] ?? reason;

export type RestoreTableResult = {
  inserted: number;
  updated: number;
  unchanged: number;
  skipped: { id: string | null; reason: string }[];
};

/** What `admin_restore_tables` returns: one entry per restored table. */
export type RestoreResult = Record<string, RestoreTableResult>;

/** A short name for a file row, so a skipped row can be recognised ("Adults Gi · Mon 18:00"). */
export function describeBackupRow(
  table: string,
  row: BackupRow | undefined,
  classNames: ReadonlyMap<string, string>,
): string {
  if (!row) return "A row";
  const text = (key: string) => (typeof row[key] === "string" && row[key] ? (row[key] as string) : null);
  if (table === "class_schedule") {
    const className = (typeof row.class_id === "string" && classNames.get(row.class_id)) || "A class";
    const day = typeof row.day_of_week === "number" ? DAY_NAMES[row.day_of_week] : null;
    const when = text("specific_date") ?? day;
    const time = text("start_time")?.slice(0, 5);
    return [className, [when, time].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
  }
  if (table === "page_content") return [text("page_slug"), text("section_key")].filter(Boolean).join(" / ") || "A section";
  return text("name") ?? text("title") ?? text("question") ?? text("setting_key") ?? text("key") ?? "A row";
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
