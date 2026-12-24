import { recordPath } from "@/lib/recordLinks";
import { supabase } from "@/integrations/supabase/client";
import { VERIFY_BELT_LABEL } from "@/lib/beltVerification";
import { bookingDateLabel, ymdInJakarta } from "@/lib/format";

/**
 * Needs attention: the items on a member where **the academy** acts next. The database lists
 * them (`admin_member_attention`) with staff and coach accounts already left out; these helpers
 * place them on members and count them.
 *
 * Kinds: a guardian link waiting for verification, a package request waiting for review, a
 * payment waiting for verification, and a belt waiting for verification - the belt a
 * person chose at sign-up, until an admin verifies it. Member-side items (an unpaid invoice, an unfinished
 * registration) are never here - the member acts next on those.
 */

export const ATTENTION_KINDS = ["guardian_link", "package_request", "payment", "belt"] as const;
export type AttentionKind = (typeof ATTENTION_KINDS)[number];

export interface AttentionItem {
  kind: AttentionKind;
  /** The guardian link, package request or invoice id; for a belt, `users.id` or the child's `members.id`. */
  itemId: string;
  /** The member it is about (the child of a guardian link, a request's or invoice's beneficiary). */
  memberId: string | null;
  /** The accounts it also concerns (the guardian, the requester, the payer). */
  accountIds: string[];
  createdAt: string;
  summary: string;
}

/**
 * Refreshed by every write that resolves an item: a guardian decision (`useDecideGuardianLink`),
 * a package request approve / decline and a payment verify / deny - the last two through
 * `invalidatePaymentViews()`, which lists this key.
 */
export const MEMBER_ATTENTION_KEY = ["admin", "member-attention"] as const;

/**
 * Which Member Detail tab holds the item: the count chip goes on that tab. A belt has no
 * tab - Verify belt opens a dialog on the page.
 */
export const ATTENTION_TAB: Record<Exclude<AttentionKind, "belt">, "family" | "payments"> = {
  guardian_link: "family",
  package_request: "payments",
  payment: "payments",
};

const isKind = (kind: string): kind is AttentionKind => (ATTENTION_KINDS as readonly string[]).includes(kind);

/** Admin, or a moderator with the Members grant; anyone else gets the RPC's refusal. */
export async function fetchMemberAttention(): Promise<AttentionItem[]> {
  const { data, error } = await supabase.rpc("admin_member_attention");
  if (error) throw error;
  return (data ?? [])
    .filter((row) => isKind(row.kind))
    .map((row) => ({
      kind: row.kind as AttentionKind,
      itemId: row.item_id,
      memberId: row.member_id ?? null,
      accountIds: row.account_ids ?? [],
      createdAt: row.created_at,
      summary: row.summary,
    }));
}

/**
 * The items on one member: an item appears on every member it concerns - a guardian link
 * on the child and on the guardian, a child's package request on the child and the requesting
 * guardian. Pass whichever ids the page knows (`members.id`, the account id); either may be null.
 */
export function attentionForMember(
  items: readonly AttentionItem[],
  memberId: string | null | undefined,
  accountId: string | null | undefined,
): AttentionItem[] {
  return items.filter(
    (item) => (!!memberId && item.memberId === memberId) || (!!accountId && item.accountIds.includes(accountId)),
  );
}

/**
 * `?attention=` on Members List: `1` = Needs attention, `guardian_link` = the child members whose
 * guardian link waits for verification (Ask's Guardian links waiting),
 * `belt` = the people whose belt waits for verification.
 */
export type AttentionFilter = "all" | "yes" | "guardian_link" | "belt";

export const attentionFilterFromUrl = (value: string | null): AttentionFilter =>
  value === "1" ? "yes" : value === "guardian_link" ? "guardian_link" : value === "belt" ? "belt" : "all";

/**
 * The child members (`members.id`) with a guardian link waiting for verification: the rows Members
 * List shows under `?attention=guardian_link`, and the number Ask gives for it. A child with
 * two links waiting is one member. The link's guardian is not counted: they act, they are not waited on.
 */
export function membersWithGuardianLinkWaiting(items: readonly AttentionItem[]): Set<string> {
  return new Set(items.filter((item) => item.kind === "guardian_link" && item.memberId).map((item) => item.memberId as string));
}

/**
 * The rows (`users.id` of an account, `members.id` of a child) whose belt waits for verification -
 * what Members List shows under `?attention=belt` and marks with the amber chip.
 */
export function membersWithBeltWaiting(items: readonly AttentionItem[]): Set<string> {
  return new Set(items.filter((item) => item.kind === "belt").map((item) => item.itemId));
}

/** How many separate items there are - one guardian link shown on two members counts once. */
export function distinctAttentionCount(items: readonly AttentionItem[]): number {
  return new Set(items.map((item) => `${item.kind}:${item.itemId}`)).size;
}

/** Per Member Detail tab, how many of these items it holds (the tab-label count chip). */
export function attentionCountByTab(items: readonly AttentionItem[]): Record<"family" | "payments", number> {
  const counts = { family: 0, payments: 0 };
  const seen = new Set<string>();
  for (const item of items) {
    if (item.kind === "belt") continue;
    const key = `${item.kind}:${item.itemId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    counts[ATTENTION_TAB[item.kind]] += 1;
  }
  return counts;
}

/** How the Needs attention strip dates an item: a request is "requested", a proof "sent". */
const SINCE_WORD: Record<AttentionKind, string> = {
  guardian_link: "requested",
  package_request: "requested",
  payment: "sent",
  belt: "since",
};

/**
 * One line of the Member Detail strip: the database's summary and when it started,
 * e.g. "Guardian link for Rafi waiting for verification · requested Oct 12, 2026".
 * The date is the Jakarta calendar day.
 */
export function attentionLine(item: AttentionItem): string {
  const ymd = ymdInJakarta(item.createdAt);
  return ymd ? `${item.summary} · ${SINCE_WORD[item.kind]} ${bookingDateLabel(ymd)}` : item.summary;
}

/** The strip's button for an item: it opens where the item is decided. */
export const ATTENTION_ACTION_LABEL: Record<AttentionKind, string> = {
  guardian_link: "Review link",
  package_request: "Review request",
  payment: "Review payment",
  belt: VERIFY_BELT_LABEL,
};

/** The Payments page with one package request highlighted. The address is `recordPath`'s. */
export const packageRequestUrl = (requestId: string) => recordPath({ type: "package-request", id: requestId }) as string;

/** The items once each, oldest first - one line per item on the strip. */
export function distinctAttentionItems(items: readonly AttentionItem[]): AttentionItem[] {
  const seen = new Set<string>();
  return [...items]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .filter((item) => {
      const key = `${item.kind}:${item.itemId}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
