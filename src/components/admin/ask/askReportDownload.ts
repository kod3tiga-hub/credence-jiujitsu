/**
 * Ask's **report download**: "download laporan booking oktober", "unduh laporan member
 * bulan lalu", "export revenue report last month". The reply is a card with Excel / PDF buttons, and
 * the file is the one the Reports tab's own Download gives for that period (reportTabDocument.ts).
 *
 * Written patterns like the rest of Ask, so it also answers in mode sederhana; Gemini's
 * `report_download` entry turns its choice into the same words (askGeminiCatalogue.ts).
 */
import { lengthPeriods, periodLine, scanAskDates, type AskChoice, type AskPeriod } from "@/components/admin/ask/askDates";
import { reportRangeFor, reportRangeUrl, type ReportRange } from "@/components/admin/reports/reportTabDocument";
import { REPORT_TAB_LIST, type ReportTab } from "@/lib/reportTabs";

/** The file's title per tab, as the downloaded document names itself. */
export const REPORT_DOWNLOAD_TITLE: Record<ReportTab, string> = {
  overview: "Monthly Report",
  classes: "Class Report",
  members: "Members Report",
  revenue: "Revenue Report",
  coach: "Coach Report",
};

const DOWNLOAD = /\b(download|unduh|donlot|downlod|export|ekspor|eksport|excel|xlsx|pdf)\b/;
const REPORT = /\b(laporan|lap|report|reports|rekap|rekapan)\b/;
const HOW_TO = /\b(cara|caranya|gimana|gmn|bagaimana|bgmn|dimana|where|how to|how do i|how can i)\b/;

const TAB_WORD_PATTERNS: Record<ReportTab, RegExp> = {
  overview: /\b(overview|ringkasan|bulanan|monthly|summary|keseluruhan)\b/,
  classes: /\b(kelas|class|classes|sesi|sessions?|booking\w*|kehadiran|attendance)\b/,
  members: /\b(member|members|anggota|murid|siswa)\b/,
  revenue: /\b(pendapatan|revenue|keuangan|uang|income|pemasukan|pembayaran|payments?|omzet|omset|finance|financial)\b/,
  coach: /\b(coach|coaches|pelatih|instruktur|instructors?)\b/,
};
const TAB_WORDS = Object.entries(TAB_WORD_PATTERNS) as [ReportTab, RegExp][];

/** True when the question asks for a report file ("download / unduh / export … laporan …"), not how to get one. */
export function askReportQuestion(text: string): boolean {
  const s = ` ${text.toLowerCase().replace(/[^\p{L}\d\s]/gu, " ")} `;
  if (HOW_TO.test(s) || !DOWNLOAD.test(s)) return false;
  return REPORT.test(s) || TAB_WORDS.some(([, re]) => re.test(s));
}

export interface AskReportReply {
  /** The tab whose file this is; null while Ask asks which one. */
  tab: ReportTab | null;
  /** The reading line: `Class Report · October 2026 (1–31 Oct)`. */
  line: string;
  /** The Reports period the file covers; null while held. */
  range: ReportRange | null;
  /** Reports on that tab and period, where the same Download gives the same file. */
  url: string | null;
  notes: string[];
  /** Ask asks back (which report, which date); nothing is downloaded until answered. */
  choice: AskChoice | null;
  /** Read but not downloadable: the period has not started, or the date does not exist. */
  held: boolean;
}

const HELD: Omit<AskReportReply, "line" | "notes" | "choice"> = { tab: null, range: null, url: null, held: true };

/**
 * Reads a report download asked on `today`. Which report: the tab words in the question; none or more
 * than one is asked back (`choices.report_tab`). Which period: any period Ask reads, cut at today,
 * this month so far when none is typed - the Reports page's own default.
 */
export function readReportDownload(text: string, ctx: { today: string; choices?: Record<string, string> }): AskReportReply {
  const { today } = ctx;
  const scan = scanAskDates(text, { today, choices: ctx.choices });
  const s = ` ${scan.rest.join(" ")} `;
  const named = TAB_WORDS.filter(([, re]) => re.test(s)).map(([tab]) => tab);
  const picked = ctx.choices?.report_tab as ReportTab | undefined;
  const tab = picked && REPORT_TAB_LIST.some((t) => t.value === picked) ? picked : named.length === 1 ? named[0] : null;
  if (!tab) {
    const options = (named.length > 1 ? named : REPORT_TAB_LIST.map((t) => t.value)).map((value) => ({
      label: REPORT_DOWNLOAD_TITLE[value],
      value,
    }));
    return { ...HELD, line: "Report download", notes: [], choice: { id: "report_tab", question: "Which report?", options } };
  }

  const title = REPORT_DOWNLOAD_TITLE[tab];
  const read = scan.resolve("past");
  const notes = [...read.notes];
  if (read.pending || read.invalid) return { ...HELD, tab, line: title, notes, choice: read.choice };

  let period: AskPeriod | null = read.period;
  if (!period && scan.durations.length === 1) period = lengthPeriods(scan.durations[0], today, "back").within;
  else if (scan.durations.length > (period ? 0 : 1)) notes.push("Only one period is used.");
  if (!period) period = { from: `${today.slice(0, 8)}01`, to: today, said: "this month so far", forceYear: false };
  if (period.from > today) {
    return { ...HELD, tab, line: `${title} · ${periodLine(period, today)}`, notes: [...notes, "This period has not started yet, so there is no report for it."], choice: null };
  }
  if (period.to > today) period = { ...period, to: today, said: period.said && `${period.said} so far` };

  const range = reportRangeFor(period, today);
  return {
    tab,
    line: `${title} · ${periodLine(period, today)}`,
    range,
    url: reportRangeUrl(tab, range),
    notes,
    choice: null,
    held: false,
  };
}
