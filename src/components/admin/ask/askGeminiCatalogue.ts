/**
 * The catalogue Gemini chooses from: one entry per answer Ask already has -
 * every Quick answer, the four Why checks, a member's card, a report download, a member's day, a Guide search. Gemini never writes a
 * figure; it picks an entry and fills its slots, and `askQuestionFor` turns that choice into the plain
 * question Ask's written patterns read (askReading.ts, askWhyCheck.ts, askMembers.ts). So every reply,
 * every question Ask asks back and every period rule stays the patterns' own, and a choice the
 * patterns cannot read is never answered.
 *
 * Pure data: the Edge Function `ask-read` reads it too.
 */
import type { AskIntent } from "@/components/admin/ask/askReading";

export type AskGeminiSlotType = "string" | "boolean";

export interface AskGeminiSlot {
  type: AskGeminiSlotType;
  description: string;
  enum?: string[];
}

export interface AskGeminiEntry {
  /** The function name Gemini calls. */
  name: string;
  description: string;
  slots: Record<string, AskGeminiSlot>;
  required?: string[];
}

export type AskGeminiEntryName =
  | AskIntent
  | "why_cant_book"
  | "why_cant_check_in"
  | "why_not_in_members_list"
  | "why_no_notifications"
  | "member_card"
  | "guide"
  | "report_download"
  | "member_day";

const PERIOD: AskGeminiSlot = {
  type: "string",
  description:
    "The period the question names, rewritten in standard Indonesian words, keeping the admin's meaning: " +
    "'hari ini', 'kemarin', 'besok', 'minggu ini', 'minggu lalu', 'minggu depan', 'bulan ini', 'bulan lalu', 'bulan depan', " +
    "'tahun ini', 'tahun lalu', 'oktober', 'oktober 2026', '7 november', 'kamis lalu', '30 hari terakhir', 'sejak 1 september'. " +
    "Casual or English spellings are rewritten ('kmrn' → 'kemarin', 'last month' → 'bulan lalu', 'next week' → 'minggu depan'). " +
    "A date the admin typed stays as d/m/yyyy. Leave it empty when the question names no period; never invent one.",
};
const MEMBER: AskGeminiSlot = {
  type: "string",
  description: "The person the question is about: the code exactly as it appears in the question, such as [MEMBER_1]. Never a name.",
};
const CLASS: AskGeminiSlot = {
  type: "string",
  description:
    "The class name as the admin wrote it ('kids bjj', 'no gi', 'open mat'); empty when none is named. Never a day or a time of day ('sore', 'pagi' go in time).",
};
const DAY: AskGeminiSlot = {
  type: "string",
  description: "The day of the session in standard Indonesian ('hari ini', 'besok', 'kamis', 'jumat depan', '7/11/2026'); empty when none is named.",
};
const TIME: AskGeminiSlot = {
  type: "string",
  description:
    "The start time as HH:MM in 24 hours ('19:00'), the hour as typed ('jam 7'), or a part of the day ('pagi', 'siang', 'sore', 'malam'); empty when none is named.",
};
/** Each Reports tab and the word Ask's report-download pattern reads for it (askReportDownload.ts). */
const REPORT_TABS = { overview: "bulanan", classes: "kelas", members: "member", revenue: "pendapatan", coach: "coach" } as const;
type AskReportTab = keyof typeof REPORT_TABS;

const CHART: AskGeminiSlot = { type: "boolean", description: "True when the admin asks for a chart, a trend or a comparison." };

/** A Quick answer's entry: its description, and whether it reads a period. */
const QUICK: Record<AskIntent, { description: string; period?: boolean; extra?: Record<string, AskGeminiSlot> }> = {
  payments_waiting: { description: "How many payments (transfer proofs) are waiting for the academy to verify." },
  packages_ending: {
    description: "How many members' packages (memberships) end, or already ended, within a period. Default: the next 7 days.",
    period: true,
    extra: { ended: { type: "boolean", description: "True when the admin asks about packages that already ended / expired." } },
  },
  package_requests: { description: "How many package requests from members are waiting for the academy." },
  guardian_links: { description: "How many guardian (parent) links to child members are waiting for verification." },
  unpaid_invoices: { description: "How many invoices (tagihan) are still unpaid." },
  unfinished_registrations: { description: "How many sign-ups were started but not finished." },
  checked_in_today: { description: "How many people checked in to class today (attendance today)." },
  sessions_running: { description: "How many class sessions are running right now." },
  bookings_today: { description: "How many class bookings there are for today." },
  merch_orders: { description: "How many merch (shop) orders are waiting for the academy." },
  new_members: { description: "How many new members joined within a period. Default: this month so far.", period: true, extra: { chart: CHART } },
  revenue: {
    description: "How much money came in (revenue, income, pemasukan) within a period. Default: this month so far.",
    period: true,
    extra: {
      source: { type: "string", enum: ["all", "membership", "merch"], description: "Which money: every source, packages only, or merch only." },
      chart: CHART,
    },
  },
  members_inactive: {
    description: "How many members have not trained (no check-in) for a while. Default: 30 days. The period is how long, or since when.",
    period: true,
  },
  members_total: { description: "How many members the academy has in total." },
  members_active: { description: "How many members have an active package now." },
  attendance_rate: { description: "The attendance rate (percent of bookings attended) within a period.", period: true, extra: { chart: CHART } },
  revenue_per_member: { description: "Revenue divided by active members within a period.", period: true },
  average_age: { description: "The average age of the members." },
};

const CARDS = ["memberships", "payments", "attendance", "family", "belt"] as const;
type AskCard = (typeof CARDS)[number];
/** The word that opens each card in askMembers.ts. */
const CARD_WORD: Record<AskCard, string> = {
  memberships: "paket",
  payments: "pembayaran",
  attendance: "booking",
  family: "keluarga",
  belt: "sabuk",
};

export const ASK_GEMINI_CATALOGUE: AskGeminiEntry[] = [
  ...(Object.entries(QUICK) as [AskIntent, (typeof QUICK)[AskIntent]][]).map(([name, q]) => ({
    name,
    description: `A number the system counts: ${q.description}`,
    slots: { ...(q.period && { period: PERIOD }), ...q.extra },
  })),
  {
    name: "why_cant_book",
    description: "Why one member cannot book a class session. Runs the academy's booking rules for that member.",
    slots: { member: MEMBER, class: CLASS, day: DAY, time: TIME },
    required: ["member"],
  },
  {
    name: "why_cant_check_in",
    description: "Why one member cannot check in to a class session.",
    slots: { member: MEMBER, class: CLASS, day: DAY, time: TIME },
    required: ["member"],
  },
  {
    name: "why_not_in_members_list",
    description: "Why one person does not appear in the Members List.",
    slots: { member: MEMBER },
    required: ["member"],
  },
  {
    name: "why_no_notifications",
    description: "Why one member does not receive notifications.",
    slots: { member: MEMBER },
    required: ["member"],
  },
  {
    name: "member_card",
    description:
      "Open one member's page at a card: their packages, payments, attendance/bookings, family (guardian, children) or belt. " +
      "Use it when the admin wants to see something about one member that no other entry counts.",
    slots: { member: MEMBER, card: { type: "string", enum: [...CARDS], description: "Which card of the member's page." } },
    required: ["member", "card"],
  },
  {
    name: "report_download",
    description:
      "Download a report file (Excel or PDF) for a period: the same file the Reports page downloads. Use it when the admin asks to " +
      "download, unduh or export a report (laporan, rekap). Default period: this month so far.",
    slots: {
      tab: {
        type: "string",
        enum: Object.keys(REPORT_TABS),
        description:
          "Which report: overview (the monthly summary of money, members and training), classes (class sessions, bookings, attendance), " +
          "members, revenue (money, payments), coach. Leave it empty when the admin names none.",
      },
      period: PERIOD,
    },
  },
  {
    name: "member_day",
    description:
      "What happened for one member on one day, in time order: bookings made or cancelled, check-ins, invoices and payments, " +
      "a package starting or ending, a belt promotion. Use it when the admin asks for a member's activity on a day " +
      "('aktivitas', 'kegiatan', 'ngapain aja'). Default day: today.",
    slots: { member: MEMBER, day: DAY },
    required: ["member"],
  },
  {
    name: "guide",
    description:
      "A how-to: the admin asks how to do something in the admin panel or where something is ('cara tambah member', " +
      "'where do I change the schedule'). Fill the search words.",
    slots: {
      words: {
        type: "string",
        description: "2–5 search words in Indonesian or English naming the task and the page ('tambah member', 'ubah jadwal kelas').",
      },
    },
    required: ["words"],
  },
];

/** What Gemini chose: an entry and its slots, as the Edge Function returns it. */
export interface AskGeminiChoice {
  entry: string;
  slots: Record<string, unknown>;
}

/** What Ask does with a choice: read a plain question, or search the Guides for words. */
export type AskGeminiPlan = { question: string } | { guideWords: string };

/** Slot text safe to put in a question: letters, digits, dates, times and codes only, kept short. */
function clean(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[^\p{L}\d\s/:.\-[\]_']/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

/**
 * The plain question for a choice, with the member code turned back into the name (`nameFor`), or null
 * when the choice cannot be read: an unknown entry, a missing member, a code Gemini made up.
 */
export function askQuestionFor(choice: AskGeminiChoice, nameFor: (code: string) => string | null): AskGeminiPlan | null {
  const { entry, slots } = choice;
  const s = (key: string) => clean(slots?.[key]);
  const period = s("period");
  const chart = slots?.chart === true ? " grafik" : "";
  const join = (...parts: string[]) => parts.filter(Boolean).join(" ");
  const member = () => {
    const code = s("member");
    return code ? nameFor(code) : null;
  };

  switch (entry as AskGeminiEntryName) {
    case "payments_waiting":
      return { question: "berapa pembayaran menunggu verifikasi" };
    case "packages_ending":
      return { question: join("berapa paket", slots?.ended === true ? "sudah habis" : "habis", period) };
    case "package_requests":
      return { question: "berapa request paket" };
    case "guardian_links":
      return { question: "berapa wali menunggu verifikasi" };
    case "unpaid_invoices":
      return { question: "berapa tagihan belum dibayar" };
    case "unfinished_registrations":
      return { question: "berapa pendaftaran belum selesai" };
    case "checked_in_today":
      return { question: "berapa check in hari ini" };
    case "sessions_running":
      return { question: "berapa kelas sedang berjalan" };
    case "bookings_today":
      return { question: "berapa booking hari ini" };
    case "merch_orders":
      return { question: "berapa pesanan merch" };
    case "new_members":
      return { question: join("berapa member baru", period) + chart };
    case "revenue": {
      const source = slots?.source === "merch" ? "merch" : slots?.source === "membership" ? "paket" : "";
      return { question: join("berapa pendapatan", source, period) + chart };
    }
    case "members_inactive":
      return { question: join("berapa member tidak latihan", period) };
    case "members_total":
      return { question: "berapa member" };
    case "members_active":
      return { question: "berapa member aktif" };
    case "attendance_rate":
      return { question: join("tingkat kehadiran", period) + chart };
    case "revenue_per_member":
      return { question: join("pendapatan per member", period) };
    case "average_age":
      return { question: "rata rata umur member" };
    case "why_cant_book":
    case "why_cant_check_in": {
      const name = member();
      if (!name) return null;
      const verb = entry === "why_cant_book" ? "booking" : "check in";
      const time = s("time");
      return {
        question: join("kenapa", name, "tidak bisa", verb, s("class") && `kelas ${s("class")}`, s("day"), time && (/^jam\b/.test(time) ? time : `jam ${time}`)),
      };
    }
    case "why_not_in_members_list": {
      const name = member();
      return name ? { question: `kenapa ${name} tidak ada di members list` } : null;
    }
    case "why_no_notifications": {
      const name = member();
      return name ? { question: `kenapa ${name} tidak dapat notifikasi` } : null;
    }
    case "member_card": {
      const name = member();
      const card = s("card") as AskCard;
      return name && CARDS.includes(card) ? { question: `${CARD_WORD[card]} ${name}` } : null;
    }
    case "report_download": {
      const tab = s("tab") as AskReportTab;
      return { question: join("download laporan", tab in REPORT_TABS ? REPORT_TABS[tab] : "", period) };
    }
    case "member_day": {
      const name = member();
      return name ? { question: join("aktivitas", name, s("day")) } : null;
    }
    case "guide": {
      const words = s("words");
      return words ? { guideWords: words } : null;
    }
    default:
      return null;
  }
}
