/**
 * Questions about **one member**: a name plus a card
 * word ("paket budi", "budi sudah bayar", "keluarga budi", "sabuk budi") opens that member's detail
 * page on the matching card, where the red box flashes once. Ask itself never answers about a person:
 * no package, payment or family appears in the box, only the way to the card.
 *
 * The name is read against the **member directory** (`buildAskMemberDirectory`, fetched by
 * askMemberDirectory.ts): the words of the question that are not a card word, a date (the
 * period is dropped) or a common word are compared with each member's name, word by word. The
 * members whose names hold the most of those words are the match. One goes straight there; several
 * are asked with buttons, each carrying name, age, package + valid-until and, for a child
 * member, the guardian, never email or phone. Staff and coaches are never in the directory.
 */
import { scanAskDates } from "@/components/admin/ask/askDates";
import { PERSON_PRONOUNS } from "@/components/admin/ask/askReading";
import { getAgeOnDate } from "@/lib/agePolicy";
import { bookingDateLabel } from "@/lib/format";
import { toGuardianLinkStatus } from "@/lib/guardianLinkStatus";
import {
  displayMembership,
  getMembershipLifecycleStatus,
  membershipStatusLabel,
  type MembershipLifecycleStatus,
} from "@/lib/membershipStatus";

/** A card of the member detail page (`MemberDetail.tsx`): its tab, and the `data-help` part that flashes. */
export interface AskMemberCard {
  key: "memberships" | "payments" | "attendance" | "family" | "belt";
  /** As the page names it: the tab's label, or Belt. */
  label: string;
  /** The page's `?tab=`; the belt sits on the profile, above the tabs. */
  tab: string | null;
  part: string;
  words: RegExp;
}

/**
 * Card words. The card whose word comes first in the question wins, so "sudah bayar paket budi" opens
 * Payments and "paket latihan budi" Memberships. Tokens are askTokens' ("paketnya" → `paket`,
 * "orang tua" → `ortu`, "check in" → `checkin`).
 */
const CARDS: AskMemberCard[] = [
  {
    key: "family",
    label: "Family",
    tab: "family",
    part: "member-detail-family",
    words: /^(keluarga|family|wali|guardians?|ortu|parents?|anak|children|child|kids?|saudara|siblings?)$/,
  },
  { key: "belt", label: "Belt", tab: null, part: "member-detail-belt", words: /^(sabuk|belts?|rank|stripes?|strip|promosi|promotions?)$/ },
  {
    key: "payments",
    label: "Payments",
    tab: "payments",
    part: "member-detail-payments",
    words: /^(bayar|dibayar|membayar|pembayaran|payments?|paid|pay|lunas|transfer|bukti|tagihan|invoices?)$/,
  },
  {
    key: "attendance",
    label: "Attendance",
    tab: "attendance",
    part: "member-detail-attendance",
    words: /^(booking\w*|dibooking|reservasi|absen|absensi|attendance|hadir|kehadiran|checkin|latihan|training|sesi|sessions?)$/,
  },
  {
    key: "memberships",
    label: "Memberships",
    tab: "memberships",
    part: "member-detail-memberships",
    words: /^(paket|packages?|memberships?|langganan|plans?|iuran)$/,
  },
];

/**
 * Words that are never part of a name, so they are not looked up: question words, a title before a
 * name, and the words of the Quick answers ("paket habis", "member baru").
 */
export const NOT_A_NAME = new Set([
  "apa", "apakah", "ada", "berapa", "siapa", "kapan", "kenapa", "mengapa", "gimana", "bagaimana", "cara", "caranya", "dimana",
  "sudah", "udah", "sdh", "telah", "belum", "blm", "masih", "akan", "mau", "bisa", "tidak", "tdk", "gak", "ga", "nggak", "bukan",
  "yang", "yg", "dan", "atau", "di", "ke", "dari", "untuk", "utk", "buat", "dengan", "punya", "milik", "si", "sang", "ini", "itu",
  "kalau", "kalo", "lagi", "juga", "dong", "deh", "sih", "ya", "aja", "saja", "nya", "cek", "lihat", "liat", "tolong", "coba",
  "pak", "bu", "ibu", "bapak", "kak", "mas", "mbak", "om", "tante", "dek", "adik", "coach",
  "member", "members", "anggota", "murid", "siswa", "baru", "lama", "habis", "abis", "berakhir", "selesai", "aktif",
  "menunggu", "nunggu", "verifikasi", "pending", "request", "minta", "hari", "tanggal", "jam",
  "what", "whats", "is", "are", "was", "the", "a", "an", "of", "for", "has", "have", "had", "did", "does", "do", "yet", "already",
  "how", "who", "when", "why", "where", "show", "me", "please", "check", "see", "and", "or", "to", "in", "on", "with", "new", "status",
]);

/** A question that may be about one member: its card and the words that may be a name. */
export interface AskMemberQuestion {
  card: AskMemberCard;
  /** The words that may be part of a name, lower-case, in the order typed. */
  nameTerms: string[];
  /** A pronoun where the name should be ("keluarga dia"): Ask asks for the name, never guesses. */
  pronoun?: string;
}

/** Reads the card word and the possible name out of a question; null when it names no card, or nothing else. */
export function askMemberQuestion(text: string, today: string): AskMemberQuestion | null {
  // Dates and periods are not names ("booking budi minggu ini" opens the card as it is).
  const words = scanAskDates(text, { today }).rest;
  const cardOf = (w: string) => CARDS.find((c) => c.words.test(w));
  const cardWord = words.find(cardOf);
  if (!cardWord) return null;
  const card = cardOf(cardWord);
  const pronoun = words.find((w) => PERSON_PRONOUNS.has(w));
  if (pronoun) return { card, nameTerms: [], pronoun };
  const nameTerms = words.filter((w) => /^\p{L}[\p{L}']*$/u.test(w) && !NOT_A_NAME.has(w) && !cardOf(w));
  return nameTerms.length ? { card, nameTerms } : null;
}

/** The package shown beside a member's name, as Members List shows it (`displayMembership`). */
export interface AskMemberMembership {
  name: string;
  status: MembershipLifecycleStatus;
  endDate: string | null;
}

/** One person Ask may name: a member account or a child member. Never an email or a phone. */
export interface AskMember {
  /** The detail page's id: the account's for a member, `members.id` for a child member. */
  id: string;
  name: string;
  child: boolean;
  dateOfBirth: string | null;
  /** Null: no package. Undefined: not known, because the viewer may not read packages (a moderator). */
  membership?: AskMemberMembership | null;
  /** A child member's guardian (verified first, else the one waiting); null for a member account. */
  guardian: string | null;
  /**
   * A staff or coach account: never in the directory, named only by the not-in-Members-List Why
   * check (askWhyCheck.ts), which is about them.
   */
  nonMember?: "staff" | "coach";
}

/** A button to one member's card. */
export interface AskMemberChoice {
  id: string;
  name: string;
  /** Age, package + valid-until, and a child member's guardian. */
  details: string[];
  /** The detail page on the card's tab. */
  url: string;
  /** The card's `data-help` part, which flashes once the page opens. */
  part: string;
}

/** Ask's reply about one member: the card and the members it may be. One choice opens straight there. */
export interface AskMemberReply {
  card: Pick<AskMemberCard, "key" | "label" | "part">;
  /** The reading line: `Budi Santoso · Memberships`, or `Which “budi”? · Memberships`. */
  label: string;
  choices: AskMemberChoice[];
  /** Matches left out of `choices`: another word of the name narrows them. */
  more: number;
}

/** Enough buttons to scan; a longer list needs another word of the name. */
const MAX_CHOICES = 8;

const nameWords = (name: string) => name.toLowerCase().match(/[\p{L}']+/gu) ?? [];

/** The package and how long it runs, in Members List's status words (`membershipStatusLabel`). */
function packageDetail(m: AskMemberMembership | null, today: string): string {
  if (!m) return membershipStatusLabel("no_membership");
  const status = membershipStatusLabel(m.status);
  // A spent trial or daily pass is Expired before its end date: no date is said for it.
  if (!m.endDate || (m.status !== "active" && m.endDate >= today)) return `${m.name} · ${status}`;
  return `${m.name} · ${status} ${m.status === "active" ? "until" : "on"} ${bookingDateLabel(m.endDate)}`;
}

/** What a choice says about a member: age, package + valid-until, and a child member's guardian. */
export function askMemberDetails(m: AskMember, today: string): string[] {
  const age = getAgeOnDate(m.dateOfBirth, today);
  const details = age === null ? [] : [`${age} years`];
  if (m.nonMember) return [...details, m.nonMember === "staff" ? "Staff account" : "Coach account"];
  if (m.membership !== undefined) details.push(packageDetail(m.membership, today));
  if (m.child && m.guardian) details.push(`Guardian: ${m.guardian}`);
  return details;
}

function choiceFor(m: AskMember, card: AskMemberCard, today: string): AskMemberChoice {
  const details = askMemberDetails(m, today);
  return { id: m.id, name: m.name, details, url: `/admin/members/${m.id}${card.tab ? `?tab=${card.tab}` : ""}`, part: card.part };
}

/** The members whose names hold the most of `terms` (none when no name holds one), by name. */
export function membersNamed(terms: string[], directory: AskMember[]): AskMember[] {
  let best = 0;
  let matches: AskMember[] = [];
  for (const m of directory) {
    const own = new Set(nameWords(m.name));
    const score = terms.filter((w) => own.has(w)).length;
    if (score === 0 || score < best) continue;
    if (score > best) {
      best = score;
      matches = [];
    }
    matches.push(m);
  }
  return matches.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

/**
 * The members a question names: those whose names hold the most of its name words. Null when none
 * does, so the question is read as a Quick answer or a Guide search instead.
 */
export function matchAskMember(question: AskMemberQuestion, directory: AskMember[], today: string): AskMemberReply | null {
  const { card, nameTerms } = question;
  const matches = membersNamed(nameTerms, directory);
  if (!matches.length) return null;
  const choices = matches.slice(0, MAX_CHOICES).map((m) => choiceFor(m, card, today));
  const label = choices.length === 1 ? `${choices[0].name} · ${card.label}` : `Which “${nameTerms.join(" ")}”? · ${card.label}`;
  return { card: { key: card.key, label: card.label, part: card.part }, label, choices, more: matches.length - choices.length };
}

/** The rows the directory is built from, as askMemberDirectory.ts reads them. */
export interface AskMemberDirectoryRows {
  users: { id: string; full_name: string | null; date_of_birth: string | null }[];
  /** Staff and coach accounts (`fetchNonMemberAccountIds()`): never named. */
  nonMemberIds: Set<string>;
  /** Child members (`members.member_type = 'child'`). */
  children: { id: string; full_name: string | null; date_of_birth: string | null }[];
  /** Every package, newest first; null when the viewer may not read packages (a moderator). */
  memberships: {
    user_id: string | null;
    member_id: string | null;
    status: string | null;
    start_date: string | null;
    end_date: string | null;
    bookings_remaining: number | null;
    created_at: string | null;
    plan: { name: string | null; plan_type: string | null } | null;
  }[] | null;
  guardianLinks: { member_id: string; guardian_account_id: string; verification_status: string | null }[];
}

/**
 * Members List's people, as Ask names them: every account but staff and coaches, and every child
 * member, each with the package Members List shows and, for a child, the guardian.
 */
export function buildAskMemberDirectory(rows: AskMemberDirectoryRows, today: string): AskMember[] {
  // As Members List groups them: an account's packages by `user_id`, a child member's by `member_id`
  // (an adult's row may carry both).
  const byOwner = new Map<string, AskMemberDirectoryRows["memberships"]>();
  const add = (owner: string, m: AskMemberDirectoryRows["memberships"][number]) => byOwner.set(owner, [...(byOwner.get(owner) ?? []), m]);
  for (const m of rows.memberships ?? []) {
    if (m.user_id) add(`u:${m.user_id}`, m);
    if (m.member_id) add(`m:${m.member_id}`, m);
  }
  const membershipOf = (owner: string): AskMemberMembership | null | undefined => {
    if (!rows.memberships) return undefined;
    const shown = displayMembership(byOwner.get(owner) ?? [], today);
    if (!shown) return null;
    return {
      name: shown.plan?.name || "Package",
      status: getMembershipLifecycleStatus(shown, today),
      endDate: shown.end_date?.slice(0, 10) || null,
    };
  };

  const nameOf = new Map(rows.users.map((u) => [u.id, u.full_name || ""]));
  // The verified guardian first, else the one waiting; a rejected link names nobody.
  const LINK_ORDER = { verified: 0, pending: 1, rejected: 2 };
  const guardianOf = new Map<string, string>();
  [...rows.guardianLinks]
    .filter((l) => toGuardianLinkStatus(l.verification_status) !== "rejected" && nameOf.get(l.guardian_account_id))
    .sort((a, b) => LINK_ORDER[toGuardianLinkStatus(a.verification_status)] - LINK_ORDER[toGuardianLinkStatus(b.verification_status)])
    .forEach((l) => {
      if (!guardianOf.has(l.member_id)) guardianOf.set(l.member_id, nameOf.get(l.guardian_account_id)!);
    });

  const accounts: AskMember[] = rows.users
    .filter((u) => !rows.nonMemberIds.has(u.id) && u.full_name)
    .map((u) => ({ id: u.id, name: u.full_name!, child: false, dateOfBirth: u.date_of_birth, membership: membershipOf(`u:${u.id}`), guardian: null }));
  const children: AskMember[] = rows.children
    .filter((c) => c.full_name)
    .map((c) => ({
      id: c.id,
      name: c.full_name!,
      child: true,
      dateOfBirth: c.date_of_birth,
      membership: membershipOf(`m:${c.id}`),
      guardian: guardianOf.get(c.id) ?? null,
    }));
  return [...accounts, ...children];
}
