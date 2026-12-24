/**
 * How Ask reads a question: written patterns, never a model. A question is read into an **intent**
 * (which written reply it asks for) and its **period**.
 *
 * The dates are read first (askDates.ts) and the intent from the words left over, so "minggu depan"
 * never reads as anything but a period. The intent then says which way a date with no year leans:
 * packages ending is about the future.
 *
 * Indonesian and English are read side by side. The patterns live here, not in the synonym list
 * (askSynonyms.ts): that list widens a Guide search word by word, while an intent needs two ideas
 * together ("payment" and "waiting"), in either language.
 */
import { lengthPeriods, periodLine, scanAskDates, timeLine, type AskChoice, type AskPeriod, type AskTense, type DateScan } from "@/components/admin/ask/askDates";
import { addMonths, addYears, differenceInCalendarMonths, endOfMonth, endOfYear, isSameMonth, startOfMonth, startOfYear } from "date-fns";
import { addDays, formatYmd, parseYmd } from "@/lib/format";
import { rangeDays } from "@/lib/reportPeriod";

/** The intents Ask can read so far: one per Quick answer (quickAnswers.ts). */
export type AskIntent = "payments_waiting" | "packages_ending" | "package_requests" | "guardian_links" | "unpaid_invoices" | "unfinished_registrations"
  | "checked_in_today"
  | "sessions_running"
  | "bookings_today"
  | "merch_orders"
  | "new_members"
  | "revenue"
  | "members_inactive"
  | "members_total"
  | "members_active"
  | "attendance_rate"
  | "revenue_per_member"
  | "average_age";

/** Where the money came from, when a revenue question names it (the ledger's `?source=`). */
export type AskRevenueSource = "membership" | "merch";

export interface AskReading {
  intent: AskIntent | null;
  /** What Ask understood, without the period: `Packages ending`, or `Packages ended`. */
  label: string;
  /** The reading line: the label and the resolved dates, `Packages ending · next week (19–25 Oct)`. */
  line: string;
  /** The period the answer counts over; null for an intent with no period. */
  period: AskPeriod | null;
  /** Read, but not answerable yet: a question waits for the admin (`choice`), or the date does not exist. */
  held: boolean;
  /** The question Ask asks back, with buttons. */
  choice: AskChoice | null;
  /** What Ask did with words it does not use, said plainly. */
  notes: string[];
  /** Revenue from one source only ("pendapatan merch"); absent = every source. */
  source?: AskRevenueSource;
  /** The question asks for a chart or a comparison: the reply also points to Reports. */
  wantsReports?: boolean;
  /** What the next message may carry over when it adds only a slot; absent without an intent. */
  carry?: AskCarry;
  /** A pronoun Ask will not guess ("dia"): the reply asks for the name instead (`held`, no intent). */
  pronoun?: string;
}

/** "How do I / where is …" asks for a Guide, unless it also asks how many (`berapa`). */
const HOW_TO =
  /\b(cara|caranya|gimana|gmn|bagaimana|bgmn|dimana|where|langkah|how to|how do i|how can i|how do you)\b/;
const HOW_MANY = /\b(berapa|how many|how much|siapa|who)\b/;

/** A payment already decided ("sudah diverifikasi", "verified payments") is not waiting. */
const SETTLED = /\b(sudah|udah|sdh|telah|verified|approved|confirmed|completed)\b/;
const STILL_WAITING = /\b(belum|blm|not|unverified|menunggu|nunggu|waiting|pending)\b/;

/** "Sudah habis" / "expired": packages that have ended, unless they are only about to ("mau habis"). */
const ALREADY_ENDED = /\b(sudah|udah|sdh|telah|expired|ended)\b/;
const ABOUT_TO = /\b(mau|akan|hampir|bakal|will|about|soon)\b/;
const PACKAGE = /\b(paket|packages?|memberships?|langganan|plans?)\b/;

/** Packages ending read over a period wholly in the past. */
const ENDED_LABEL = "Packages ended";

interface IntentRule {
  key: AskIntent;
  label: string;
  /** Which way a date with no year leans; null = the answer has no period. */
  tense: AskTense;
  /**
   * None: a period is not used. Today: always today, said in the reading line. Range: any
   * period Ask reads (packages ending). Past: any period, counted up to today, this month by default.
   * Since: a stretch ending today, from the period's first day (members not training).
   */
  period: "none" | "today" | "range" | "past" | "since";
  /** How a `today` answer names its moment in the reading line: `today (Thu 15 Oct)`. */
  said?: string;
  /**
   * One word is the whole intent ("check in", "booking"), so it is a Quick answer only when the
   * question also asks how many or names a day; alone, the word is a Guide search.
   */
  needsCount?: boolean;
  test: (s: string) => boolean;
}

/** "Check in", in either language ("cek-in" and "checked in" are one word by now, askTokens). */
const CHECKED_IN = /\b(checkin|hadir|attended|attendance)\b/;
/** The question asks for a number (`needsCount`). */
const COUNTED = /\b(berapa|jumlah|total|banyak|how many|count|siapa|who)\b/;
/** "absen" is attendance or absent, so it is asked. */
const ABSEN = /\babsen\b/;
/** A chart or a comparison: Reports draws and compares, a Quick answer gives one number. */
const COMPARE =
  /\b(grafik|chart|charts|diagram|tren|trend|trends|bandingkan|dibandingkan|dibanding|banding|perbandingan|compare|compared|comparison|vs|versus|pertumbuhan|growth)\b/;

/** Adding or creating someone is a task for a Guide, not a count ("tambah member baru"). */
const TASK = /\b(tambah\w*|menambah\w*|add\w*|buat|bikin|create|daftarkan|mendaftarkan|input|import\w*)\b/;

/** Money taken in, in either language. */
const REVENUE = /\b(pendapatan|penghasilan|pemasukan|omzet|omset|revenue|income|earnings?|uang masuk|duit masuk|penjualan|sales)\b/;
const MERCH = /\b(merch\w*|shop|toko)\b/;

/** Revenue's label and source: "pendapatan merch" is merch only, "pendapatan paket" membership only. */
function revenueSource(s: string): { label: string; source?: AskRevenueSource } {
  if (MERCH.test(s)) return { label: "Merch revenue", source: "merch" };
  if (PACKAGE.test(s) || /\b(iuran)\b/.test(s)) return { label: "Membership revenue", source: "membership" };
  return { label: "Revenue" };
}

/** A member word, for the head counts. */
const MEMBER_WORD = /\b(member|members|anggota|murid|siswa|students?)\b/;
/** A question that asks for every member and nothing narrower. */
const HEAD_COUNT =
  /^(ada )?(berapa|how many|total|jumlah|semua)( banyak)?( total| jumlah)? (member|members|anggota|murid|siswa|students?)( (kita|sekarang|saat ini|yang ada|do we have|are there|now|in total|total))?$/;

/** Intents in reading order: the first whose pattern fits wins, so a narrower one comes first. */
const INTENTS: IntentRule[] = [
  // A rate, a ratio and an average are read before the counts whose words they share
  // ("attendance" is Checked in, "pendapatan" is Revenue, "member" is a head count).
  {
    key: "attendance_rate",
    label: "Attendance rate",
    tense: "past",
    period: "past",
    test: (s) =>
      /\b(rate|tingkat|persen|persentase|presentase|rasio|ratio)\b/.test(s) &&
      /\b(hadir|kehadiran|attendance|attended|datang|checkin)\b/.test(s),
  },
  {
    key: "revenue_per_member",
    label: "Revenue per active member",
    tense: "past",
    period: "past",
    test: (s) => REVENUE.test(s) && /\b(per|tiap|setiap)\b/.test(s) && MEMBER_WORD.test(s),
  },
  {
    key: "average_age",
    label: "Average member age",
    tense: "past",
    period: "past",
    test: (s) => /\b(umur|usia|age|ages)\b/.test(s) && /\b(rata|rerata|average|avg|mean)\b/.test(s),
  },
  // Before merch orders: "pendapatan merch" is money taken, not orders waiting.
  {
    key: "revenue",
    label: "Revenue",
    tense: "past",
    period: "past",
    test: (s) => REVENUE.test(s),
  },
  // Before Checked in: "member yang tidak hadir 30 hari" is about members who stopped coming.
  {
    key: "members_inactive",
    label: "Members not training",
    tense: "past",
    period: "since",
    // A package that is not active ("paket tidak aktif") is about packages, not training.
    test: (s) =>
      !PACKAGE.test(s) &&
      (/\b(inactive|nonaktif)\b/.test(s) ||
        (/\b(tidak|tdk|gak|ga|nggak|ngga|enggak|belum|blm|jarang|not|no|never)\b/.test(s) &&
          /\b(latihan|datang|dateng|hadir|aktif|checkin|training|trained|train|come|came|attend\w*|active)\b/.test(s) &&
          /\b(member|members|anggota|murid|siswa|lama|lately|recently)\b/.test(s))),
  },
  // Before payments: "bukti bayar merch" is a merch order's proof, not a package payment's.
  {
    key: "merch_orders",
    label: "Merch orders waiting on the academy",
    tense: null,
    period: "none",
    // "Order" / "pesanan" alone is merch unless the question is about a package, a booking or a class.
    test: (s) =>
      MERCH.test(s) ||
      (/\b(orders?|pesanan)\b/.test(s) && !/\b(paket|packages?|booking\w*|kelas|class\w*|sesi|sessions?)\b/.test(s)),
  },
  {
    key: "payments_waiting",
    label: "Payments waiting for verification",
    tense: null,
    period: "none",
    test: (s) =>
      // An invoice waiting for verification is a payment waiting (its proof is in).
      /\b(bayar|pembayaran|payments?|bukti|proofs?|transfer|tagihan|invoices?)\b/.test(s) &&
      /\b(verif\w*|diverifikasi|konfirmasi|dikonfirmasi|menunggu|nunggu|waiting|pending|dicek|review\w*|approv\w*|acc)\b/.test(s) &&
      !(SETTLED.test(s) && !STILL_WAITING.test(s)),
  },
  {
    key: "guardian_links",
    label: "Guardian links waiting for verification",
    tense: null,
    period: "none",
    test: (s) =>
      /\b(wali|guardians?|ortu|parents?)\b/.test(s) &&
      /\b(verif\w*|diverifikasi|konfirmasi|dikonfirmasi|menunggu|nunggu|waiting|pending|dicek|links?|tautan)\b/.test(s) &&
      !(SETTLED.test(s) && !STILL_WAITING.test(s)),
  },
  {
    key: "package_requests",
    label: "Package requests",
    tense: null,
    period: "none",
    test: (s) => PACKAGE.test(s) && /\b(request\w*|permintaan|pengajuan|minta|diminta|ajukan|diajukan|mengajukan)\b/.test(s),
  },
  {
    key: "unpaid_invoices",
    label: "Unpaid invoices",
    tense: null,
    period: "none",
    // "Tagihan" alone is the open bills; "nunggak" says it without the word.
    test: (s) =>
      /\b(tagihan|invoices?|nunggak|tunggakan|menunggak|unpaid|outstanding)\b/.test(s) &&
      !(/\b(sudah|udah|sdh|telah|lunas|paid|settled)\b/.test(s) && !/\b(belum|blm|unpaid|not)\b/.test(s)),
  },
  {
    key: "unfinished_registrations",
    label: "Unfinished registrations",
    tense: null,
    period: "none",
    test: (s) =>
      /\b(daftar|mendaftar|pendaftaran|registrasi|registrations?|registered|signups?|sign ups?)\b/.test(s) &&
      /\b(belum|blm|unfinished|incomplete|nyangkut|setengah|half|abandoned|berhenti|stopped)\b/.test(s),
  },
  // Today on Bookings: narrowest first, so "booking yang sudah check in" is Checked in.
  {
    key: "checked_in_today",
    label: "Checked in",
    tense: null,
    period: "today",
    said: "today",
    needsCount: true,
    test: (s) => CHECKED_IN.test(s),
  },
  {
    key: "sessions_running",
    label: "Sessions running",
    tense: null,
    period: "today",
    said: "now",
    test: (s) =>
      /\b(kelas|sesi|sessions?|class|classes|latihan|training)\b/.test(s) &&
      /\b(berjalan|jalan|running|berlangsung|ongoing|progress|live|sedang|lagi|now|sekarang)\b/.test(s),
  },
  {
    key: "bookings_today",
    label: "Bookings",
    tense: null,
    period: "today",
    said: "today",
    needsCount: true,
    test: (s) => /\b(booking\w*|dibooking|reservasi)\b/.test(s),
  },
  {
    key: "new_members",
    label: "New members",
    tense: "past",
    period: "past",
    test: (s) =>
      !TASK.test(s) &&
      /\b(new members?|(member|members|anggota|murid|siswa) baru|pendaftar\w*|bergabung|gabung|joined|join)\b/.test(s),
  },
  {
    key: "packages_ending",
    label: "Packages ending",
    tense: "future",
    period: "range",
    test: (s) =>
      PACKAGE.test(s) &&
      /\b(habis|abis|berakhir|selesai|expir\w*|ending|ends?|ended|kadaluarsa|kedaluwarsa|jatuh tempo)\b/.test(s),
  },
  // The Reports growth chart's two head counts, last so that every narrower
  // question is read first: "berapa member yang paketnya habis" stays Packages ending.
  {
    key: "members_active",
    label: "Active members",
    tense: null,
    period: "today",
    said: "today",
    // "Member aktif", "active members"; "tidak aktif" / "inactive" was read above as Members not training.
    test: (s) => MEMBER_WORD.test(s) && /\b(aktif|active)\b/.test(s) && !/\b(tidak|tdk|gak|ga|nggak|belum|not|non)\b/.test(s),
  },
  {
    key: "members_total",
    label: "Total members",
    tense: null,
    period: "today",
    said: "today",
    // "Total member", "jumlah anggota", "berapa member kita", "how many members do we have" - and nothing
    // narrower: "berapa member yang ikut kids" is not every member, so it is left to the Guides.
    test: (s) => HEAD_COUNT.test(s.trim()),
  },
];

/** An intent's label, without a question: the rows of **Waiting on the academy**. */
export const intentLabel = (key: AskIntent) => INTENTS.find((intent) => intent.key === key)?.label ?? key;

const NOTHING: AskReading = { intent: null, label: "", line: "", period: null, held: false, choice: null, notes: [] };

const shift = (ymd: string, days: number) => formatYmd(addDays(parseYmd(ymd), days));

/**
 * Words that only lead into a follow-up ("kalau minggu depan?", "how about next week?"): a message of
 * these and a slot asks the last question again with that slot.
 */
const FOLLOW_UP_WORDS = new Set([
  "kalau", "kalo", "klo", "kl", "gimana", "gmn", "bagaimana", "bgmn", "terus", "trus", "trs", "lalu", "dan", "lagi",
  "juga", "yang", "yg", "untuk", "utk", "buat", "berapa", "jumlah", "coba", "cek", "lihat", "liat", "sih", "ya",
  "dong", "deh", "aja", "saja", "nah", "oke", "ok", "jadi", "apa", "then", "and", "how", "what", "about", "for",
  "the", "on", "in", "of", "also", "again", "many", "much", "is", "it's", "show", "me", "please", "so",
]);

/**
 * A message of only follow-up words and a period or a time ("kalau jumat?", "kalau jam 7?"): it asks
 * the last Why check again for that slot. A pronoun is not a follow-up word, so "kalau dia
 * jumat?" is not one and is asked who.
 */
export function isSlotFollowUp(text: string, today: string): boolean {
  const scan = scanAskDates(text, { today });
  return (scan.hasPeriod || scan.times.length > 0) && scan.rest.every((w) => FOLLOW_UP_WORDS.has(w));
}

/**
 * Pronouns are never guessed. A person ("dia", "her") is asked for in any question Ask
 * would answer; a thing ("itu") only in a follow-up, since "berapa paket yang habis itu" says it all.
 * The English "that" is left out: "packages that end" uses it as a joining word.
 */
export const PERSON_PRONOUNS = new Set(["dia", "beliau", "doi", "he", "she", "him", "her", "his"]);
const THING_PRONOUNS = new Set(["itu", "tersebut", "it"]);

/** Ask asks back for the name (or the thing) a pronoun stands for: there is no answer without it. */
export const pronounReading = (word: string): AskReading => {
  const person = PERSON_PRONOUNS.has(word);
  return {
    ...NOTHING,
    held: true,
    pronoun: word,
    label: person ? `Who do you mean by “${word}”?` : `What do you mean by “${word}”?`,
    notes: [
      person
        ? `Ask doesn’t guess who “${word}” is. Type their name instead.`
        : `Ask doesn’t guess what “${word}” stands for. Type the whole question instead.`,
    ],
  };
};

/** What a follow-up takes from the last question Ask read: its intent and the words that said it. */
export interface AskCarry {
  intent: AskIntent;
  /** The last question's words other than its dates ("paket habis"), read again with the follow-up's slot. */
  words: string[];
}

/**
 * Reads a question asked on `today` (Jakarta, `YYYY-MM-DD`). `choices` holds the admin's answers to
 * the questions Ask asked back, by `AskChoice.id`. `carry` is the last question's (`AskReading.carry`):
 * a message that adds only a slot ("kalau minggu depan?") asks that question again with it.
 */
export function readAskQuestion(
  text: string,
  ctx: { today: string; choices?: Record<string, string>; carry?: AskCarry | null },
): AskReading {
  const scan = scanAskDates(text, ctx);
  const onlySlots = scan.rest.every((w) => FOLLOW_UP_WORDS.has(w) || PERSON_PRONOUNS.has(w) || THING_PRONOUNS.has(w));
  // A slot carries a period over. A time alone does not yet: no Quick answer uses one, and carrying
  // it would answer the last question for its default period without saying so.
  const hasSlot = scan.hasPeriod || scan.durations.length > 0;
  // "kalau dia sabtu?" asks for the name, although the last question is known. A pronoun is a
  // follow-up only after a question, or beside a slot: "dia" or "apa itu" alone stays a Guide search.
  const person = scan.rest.find((w) => PERSON_PRONOUNS.has(w));
  const thing = ctx.carry ? scan.rest.find((w) => THING_PRONOUNS.has(w)) : undefined;
  const pronoun = person ?? thing;
  if (onlySlots && pronoun && (ctx.carry || hasSlot)) return pronounReading(pronoun);
  const carried = onlySlots && hasSlot && ctx.carry ? ctx.carry : null;
  const reading = readWords(carried ? [...carried.words, ...scan.rest] : scan.rest, scan, ctx, carried?.intent);
  if (!reading.intent) return reading;
  // "Paket dia habis minggu depan" is about one person: counting everyone's would answer another question.
  if (person) return pronounReading(person);
  if (!carried) return { ...reading, carry: { intent: reading.intent, words: scan.rest } };
  // The reply says what it carried over; a follow-up of a follow-up keeps the first question.
  return { ...reading, carry: carried, notes: [`Carried over from your last question: ${reading.label}.`, ...reading.notes] };
}

/** A button under a reply: `label` is shown, `text` is asked as the next message. */
export interface AskFollowUp {
  label: string;
  text: string;
}

const dmy = (ymd: string) => `${Number(ymd.slice(8))}/${Number(ymd.slice(5, 7))}/${ymd.slice(0, 4)}`;
const ymdOf = (d: Date) => formatYmd(d);

/**
 * The period before and after a reading's, for the buttons under its reply. Whole years step whole
 * years, whole months whole months ("this month so far" → all of September), a Monday–Sunday week a
 * week, anything else (one day included) its own length. A period cut at today ("… so far") steps as
 * the whole year, month or week it was cut from. A count behind today (new members, revenue) offers
 * no period that has not started, and its Next stops at today; members not training, today's and
 * no-period answers have nothing to step.
 */
export function askFollowUps(reading: AskReading, today: string): AskFollowUp[] {
  const rule = INTENTS.find((intent) => intent.key === reading.intent);
  const { period } = reading;
  if (!rule || !period || reading.held || (rule.period !== "range" && rule.period !== "past")) return [];
  const from = parseYmd(period.from);
  const to = parseYmd(period.to);
  const cut = !!period.said?.endsWith("so far");
  const days = rangeDays(period.from, period.to);
  let previous: [string, string];
  let next: [string, string];
  if (from.getMonth() === 0 && from.getDate() === 1 && (period.to.endsWith("-12-31") || (cut && from.getFullYear() === to.getFullYear()))) {
    const years = to.getFullYear() - from.getFullYear() + 1;
    previous = [ymdOf(addYears(from, -years)), ymdOf(endOfYear(addYears(from, -1)))];
    next = [ymdOf(startOfYear(addYears(to, 1))), ymdOf(endOfYear(addYears(to, years)))];
  } else if (from.getDate() === 1 && days > 1 && (period.to === ymdOf(endOfMonth(to)) || (cut && isSameMonth(from, to)))) {
    const months = differenceInCalendarMonths(to, from) + 1;
    previous = [ymdOf(addMonths(from, -months)), ymdOf(endOfMonth(addMonths(from, -1)))];
    next = [ymdOf(startOfMonth(addMonths(to, 1))), ymdOf(endOfMonth(addMonths(to, months)))];
  } else if (from.getDay() === 1 && days > 1 && (days === 7 || (cut && days < 7))) {
    previous = [shift(period.from, -7), shift(period.from, -1)];
    next = [shift(period.from, 7), shift(period.from, 13)];
  } else {
    previous = [shift(period.from, -days), shift(period.from, -1)];
    next = [shift(period.to, 1), shift(period.to, days)];
  }
  const button = (word: string, [a, b]: [string, string]): AskFollowUp => ({
    label: `${word}: ${periodLine({ from: a, to: b, said: null, forceYear: false }, today)}`,
    text: a === b ? dmy(a) : `${dmy(a)} - ${dmy(b)}`,
  });
  const buttons = [button("Previous", previous)];
  if (rule.period === "range") buttons.push(button("Next", next));
  // Behind today: only a period that has started, counted up to today as the answer will be.
  else if (next[0] <= today) buttons.push(button("Next", [next[0], next[1] < today ? next[1] : today]));
  return buttons;
}

/** Reads the intent from `words` (a question's words without its dates) and its period from `scan`. */
function readWords(words: string[], scan: DateScan, ctx: { today: string; choices?: Record<string, string> }, carried?: AskIntent): AskReading {
  const { today } = ctx;
  const s = ` ${words.join(" ")} `;
  if (!carried && HOW_TO.test(s) && !HOW_MANY.test(s)) return NOTHING;
  let rule = carried
    ? INTENTS.find((intent) => intent.key === carried)
    : INTENTS.find((intent) => intent.test(s) && (!intent.needsCount || scan.hasPeriod || COUNTED.test(s)));
  if (!rule && ABSEN.test(s)) {
    // Checked in, or absent? Absent is not a Quick answer, so it is left to the Guides.
    const picked = ctx.choices?.absen;
    if (picked === "absent") return NOTHING;
    rule = INTENTS.find((intent) => intent.key === "checked_in_today");
    if (picked !== "checked_in") {
      return {
        ...NOTHING,
        intent: rule.key,
        label: "Checked in or absent",
        held: true,
        choice: {
          id: "absen",
          question: "“Absen”: checked in, or absent?",
          options: [
            { label: "Checked in", value: "checked_in" },
            { label: "Absent", value: "absent" },
          ],
        },
      };
    }
  }
  if (!rule) return NOTHING;

  const notes: string[] = [];
  if (scan.times.length) notes.push(`The time (${scan.times.map(timeLine).join(", ")}) is not used by this question.`);
  const lengthSaid = scan.durations.map((d) => `${d.count} ${d.unit}${d.count === 1 ? "" : "s"}`).join(", ");
  const lengthUnused = () => notes.push(`“${lengthSaid}” is not used by this question.`);

  if (rule.period === "today") {
    // Always today: another day is not used, and said so. "Hari ini" itself needs no note.
    if (scan.durations.length) lengthUnused();
    if (scan.hasPeriod) {
      const read = scan.resolve(null).period;
      if (!read || read.from !== today || read.to !== today) notes.push(`${rule.label} counts today only, so the period is not used.`);
    }
    const period: AskPeriod = { from: today, to: today, said: rule.said ?? "today", forceYear: false };
    return { ...NOTHING, intent: rule.key, label: rule.label, line: `${rule.label} · ${periodLine(period, today)}`, period, notes };
  }

  if (rule.period === "none") {
    // Answered without the period, and said so. Nothing is asked about it.
    if (scan.durations.length) lengthUnused();
    if (scan.hasPeriod) notes.push(`${rule.label} has no period, so the period is not used.`);
    return { ...NOTHING, intent: rule.key, label: rule.label, line: rule.label, notes };
  }

  // Over a period. A chart or a comparison belongs to Reports: the Quick answer keeps its
  // number and offers Reports beside it. Two periods compared are asked like any two periods.
  const c: PeriodContext = { today, choices: ctx.choices, notes, lengthSaid, lengthUnused };
  const reading =
    rule.period === "past" ? readPastPeriod(rule, s, scan, c) : rule.period === "since" ? readNotTraining(rule, scan, c) : readEnding(rule, s, scan, c);
  return COMPARE.test(s) ? { ...reading, wantsReports: true } : reading;
}

/** What every period reader shares: today, the admin's answers, the notes so far, and the typed length. */
interface PeriodContext {
  today: string;
  choices?: Record<string, string>;
  notes: string[];
  /** The lengths typed ("30 days"), for a note or a question. */
  lengthSaid: string;
  lengthUnused: () => void;
}

/** A question Ask read but holds: it asks back (`choice`), or the date does not exist. */
const heldReading = (key: AskIntent, label: string, choice: AskChoice | null, notes: string[]): AskReading => ({
  ...NOTHING,
  intent: key,
  label,
  held: true,
  choice,
  notes,
});

/**
 * A bare length typed instead of a period ("habis 30 hari", "member baru 30 hari"): within that time,
 * or that day? Asked; once answered, that period. More than one length is not used.
 */
function readLength(scan: DateScan, c: PeriodContext, direction: "ahead" | "back"): { period: AskPeriod | null; choice: AskChoice | null } {
  if (scan.durations.length !== 1) {
    if (scan.durations.length) c.lengthUnused();
    return { period: null, choice: null };
  }
  const lengths = lengthPeriods(scan.durations[0], c.today, direction);
  const picked = c.choices?.length;
  if (picked === "within" || picked === "at") return { period: lengths[picked], choice: null };
  return {
    period: null,
    choice: {
      id: "length",
      question: `“${c.lengthSaid}”: within that time, or that day?`,
      options: [
        { label: periodLine(lengths.within, c.today), value: "within" },
        { label: periodLine(lengths.at, c.today), value: "at" },
      ],
    },
  };
}

/**
 * Packages ending over any period, the next 7 days by default. "Sudah habis" / a period wholly
 * past reads as Packages ended; a bare length is asked: within that time, or that day.
 */
function readEnding(rule: IntentRule, s: string, scan: DateScan, c: PeriodContext): AskReading {
  const { today, notes } = c;
  let already = ALREADY_ENDED.test(s) && !ABOUT_TO.test(s);
  const read = scan.resolve(already ? "past" : rule.tense);
  notes.push(...read.notes);
  const held = (choice: AskChoice | null) => heldReading(rule.key, already ? ENDED_LABEL : rule.label, choice, notes);
  if (read.pending || read.invalid) return held(read.choice);

  let period = read.period;
  if (!period) {
    const length = readLength(scan, c, already ? "back" : "ahead");
    if (length.choice) return held(length.choice);
    period = length.period;
  } else if (scan.durations.length) {
    c.lengthUnused();
  }

  if (!period) {
    // No period typed: the next 7 days, the Ending Soon report's own window; "sudah habis": the last 30.
    period = already
      ? { from: shift(today, -30), to: shift(today, -1), said: "last 30 days", forceYear: false }
      : { from: today, to: shift(today, 7), said: "next 7 days", forceYear: false };
  }
  // "Expired next week" is still to come: it reads as ending.
  if (already && period.from >= today) already = false;
  if (already && period.to >= today) {
    // "Sudah habis bulan ini": only the days before today, where a package can have ended.
    period = { ...period, to: shift(today, -1), said: period.said && `${period.said} so far` };
  }

  let label = rule.label;
  if (already || period.to < today) {
    label = ENDED_LABEL;
    if (!already) notes.push("The whole period is in the past, so this reads as Packages ended.");
  } else if (period.from < today) {
    notes.push("Part of this period is already past: packages that ended earlier in it are counted too.");
  }
  return { ...NOTHING, intent: rule.key, label, line: `${label} · ${periodLine(period, today)}`, period, notes };
}

/**
 * A count over a period behind today (new members, revenue): any period Ask reads, cut at today ("this
 * month so far"); this month when none is typed, the report pages' own default. A bare length
 * ("member baru 30 hari") is asked like any length: the last 30 days, or the day 30 days ago.
 */
function readPastPeriod(rule: IntentRule, s: string, scan: DateScan, c: PeriodContext): AskReading {
  const { today, notes } = c;
  const { label, source } = rule.key === "revenue" ? revenueSource(s) : { label: rule.label, source: undefined };
  const read = scan.resolve(rule.tense);
  notes.push(...read.notes);
  if (read.pending || read.invalid) return heldReading(rule.key, label, read.choice, notes);

  let period = read.period;
  if (!period) {
    const length = readLength(scan, c, "back");
    if (length.choice) return heldReading(rule.key, label, length.choice, notes);
    period = length.period;
  } else if (scan.durations.length) {
    c.lengthUnused();
  }

  if (!period) {
    period = { from: `${today.slice(0, 8)}01`, to: today, said: "this month so far", forceYear: false };
  } else if (period.from > today) {
    notes.push("This period has not started yet.");
  } else if (period.to > today) {
    period = { ...period, to: today, said: period.said && `${period.said} so far` };
    if (!period.said) notes.push("Counted up to today.");
  }
  return { ...NOTHING, intent: rule.key, label, line: `${label} · ${periodLine(period, today)}`, period, notes, ...(source && { source }) };
}

/** Members not training with no window typed: no check-in for 30 days. The Overview's own list opens on 14. */
const ASK_NOT_TRAINING_DAYS = 30;

/**
 * Members not training: no check-in from a day up to today, so any period is read from its first
 * day ("sejak 1 sep", "bulan lalu") and said as the days it covers: `no check-in for 45+ days
 * (1 Sep - 15 Oct)`. A bare length is not asked: "tidak latihan 2 minggu" can only mean the last two
 * weeks. The count is the Overview's Not training lately list at that window.
 */
function readNotTraining(rule: IntentRule, scan: DateScan, c: PeriodContext): AskReading {
  const { today, notes } = c;
  const read = scan.resolve(rule.tense);
  notes.push(...read.notes);
  if (read.pending || read.invalid) return heldReading(rule.key, rule.label, read.choice, notes);

  let typed = read.period;
  if (!typed && scan.durations.length === 1) typed = lengthPeriods(scan.durations[0], today, "back").within;
  else if (scan.durations.length) c.lengthUnused();

  let from = shift(today, -(ASK_NOT_TRAINING_DAYS - 1));
  if (typed && typed.from > today) {
    notes.push("Not training counts back from today, so the period is not used.");
  } else if (typed) {
    from = typed.from;
    if (typed.to < today) notes.push("Not training is counted up to today: no check-in from the period's first day until now.");
  }
  const period: AskPeriod = { from, to: today, said: `no check-in for ${rangeDays(from, today)}+ days`, forceYear: false };
  return { ...NOTHING, intent: rule.key, label: rule.label, line: `${rule.label} · ${periodLine(period, today)}`, period, notes };
}
