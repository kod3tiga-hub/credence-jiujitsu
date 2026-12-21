/**
 * News & Events in the member and coach portals: the pure rules behind the
 * dashboard ribbon, the carousel's links and the athlete lists.
 */
import type { SpecialClassSession } from "@/services/specialClasses/specialClassQueries";
import type { PortalAnnouncement, PortalAthlete, PortalDivision } from "@/services/news/newsPortalQueries";
import { portalNewsPath } from "@/lib/newsPublic";

/** The member Book page's deep link and the coach class page - the same paths the shells own. */
const MEMBER_SESSION_PATH = (date: string, scheduleId: string) => `/user/book-class?date=${date}&session=${scheduleId}`;
const COACH_SESSION_PATH = (date: string, scheduleId: string) => `/user/coach/class?date=${date}&session=${scheduleId}`;

/** Where a special class opens in the portal: Book for a member, the class page for a coach (who does not book). */
export function specialSessionHref(session: Pick<SpecialClassSession, "sessionDate" | "scheduleId">, isCoach: boolean): string {
  return isCoach
    ? COACH_SESSION_PATH(session.sessionDate, session.scheduleId)
    : MEMBER_SESSION_PATH(session.sessionDate, session.scheduleId);
}

// Ribbon

/** At most this many announcements stacked at the top of a dashboard. */
export const RIBBON_MAX = 3;

/** Dismissed ribbon items are remembered per account on this device. */
export const ribbonStorageKey = (userId: string) => `credence.portal-ribbon-dismissed.v1.${userId}`;

/** What localStorage held, or nothing (missing, corrupt or not a list). */
export function parseDismissed(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

/**
 * The ribbon's rows: live announcements the viewer has not dismissed, in the bar's order (the
 * database's), at most three.
 */
export function ribbonItems(items: PortalAnnouncement[], dismissed: readonly string[]): PortalAnnouncement[] {
  const gone = new Set(dismissed);
  return items.filter((item) => !gone.has(item.id)).slice(0, RIBBON_MAX);
}

/** Dismissals of items still live - the stored list never grows without end. */
export const keepDismissed = (items: PortalAnnouncement[], dismissed: readonly string[]) => {
  const live = new Set(items.map((item) => item.id));
  return dismissed.filter((id) => live.has(id));
};

/** Red for an Important item and the old "Urgent" label - the public bar's rule. */
export const ribbonIsUrgent = (item: Pick<PortalAnnouncement, "is_important" | "bar_label">) =>
  !!item.is_important || item.bar_label?.trim().toLowerCase() === "urgent";

/**
 * Where a ribbon row opens: its portal page; a special class's announcement opens the session
 * (when it is still on the timetable); an announcement has no page (null).
 */
export function ribbonHref(
  item: Pick<PortalAnnouncement, "slug" | "special_class_id">,
  specials: Pick<SpecialClassSession, "id" | "sessionDate" | "scheduleId">[],
  isCoach: boolean,
): string | null {
  if (item.special_class_id) {
    const session = specials.find((s) => s.id === item.special_class_id);
    return session ? specialSessionHref(session, isCoach) : null;
  }
  return item.slug ? portalNewsPath(item.slug) : null;
}

// Athletes

export const COMPETITION_RESULT_LABEL: Record<string, string> = {
  gold: "Gold",
  silver: "Silver",
  bronze: "Bronze",
  participated: "Participated",
};

/** The medal colour beside a confirmed result (rank, not status). */
export const RESULT_COLOR: Record<string, string> = {
  gold: "#e8c35a",
  silver: "#c9ccd1",
  bronze: "#c98a54",
  participated: "#a6a6a6",
};

/**
 * The line under an athlete's name. Others only ever see confirmed entries with confirmed results;
 * the viewer's own (and their children's) show where they stand.
 */
export function athleteLine(a: Pick<PortalAthlete, "is_mine" | "status" | "result" | "result_status">): string {
  const result = a.result ? COMPETITION_RESULT_LABEL[a.result] ?? "" : "";
  if (a.is_mine && a.status !== "confirmed") {
    return a.status === "declined" ? "Not confirmed by the academy" : "Waiting for confirmation";
  }
  if (!result) return "";
  return a.result_status === "confirmed" ? result : `${result} · waiting for confirmation`;
}

/** Confirmed athletes the viewer may not see by name, counted: "+2 members", "+1 kids athlete". */
export function hiddenAthletesLine(d: Pick<PortalDivision, "hidden_members" | "hidden_children">): string {
  const parts: string[] = [];
  if (d.hidden_members > 0) parts.push(`+${d.hidden_members} ${d.hidden_members === 1 ? "member" : "members"}`);
  if (d.hidden_children > 0) parts.push(`+${d.hidden_children} kids ${d.hidden_children === 1 ? "athlete" : "athletes"}`);
  return parts.join(" · ");
}

/** Only divisions with someone in them are listed - an empty division tells a member nothing. */
export const divisionsWithAthletes = (divisions: PortalDivision[]) =>
  divisions.filter((d) => d.athletes.length > 0 || d.hidden_members > 0 || d.hidden_children > 0);

/**
 * *I'm competing*: the button on a portal competition page opens the dialog
 * (`ImCompetingDialog`). Off, the button is not shown, so it never does nothing.
 */
export const IM_COMPETING_READY = true;
