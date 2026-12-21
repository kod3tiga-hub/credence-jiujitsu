/**
 * What leaves the browser when Gemini reads a question: the question with
 * every name the member directory knows replaced by a code (`[MEMBER_1]`), and phone numbers and email
 * addresses removed. The codes are turned back into names only here, in the admin's browser, and live
 * only as long as the Ask box is open (one masker per opening).
 *
 * A word is a name when it is a word of a directory name (a member, a child member, a staff or coach
 * account), or one letter off one for words of 5 letters or more ("santosoo"), unless it is one of
 * Ask's own words, a date word or a class word. Neighbouring name words are one code ("budi santoso").
 * A misspelled name further off than that is not caught.
 */
import { askTokens, scanAskDates } from "@/components/admin/ask/askDates";
import { NOT_A_NAME, type AskMember } from "@/components/admin/ask/askMembers";

/** Ask's own words that also appear in people's names ("Bintang", "Putra"…) are rare; these never are names. */
const ASK_WORDS = new Set([
  "paket", "package", "packages", "booking", "book", "booked", "dibooking", "kelas", "class", "classes", "sesi", "session", "sessions",
  "latihan", "training", "bayar", "dibayar", "pembayaran", "payment", "payments", "tagihan", "invoice", "invoices", "bukti", "proof",
  "transfer", "lunas", "sabuk", "belt", "belts", "promosi", "keluarga", "family", "wali", "guardian", "ortu", "anak", "child", "kids",
  "notifikasi", "notif", "notification", "notifications", "list", "daftar", "pendaftaran", "registrasi", "laporan", "report", "reports",
  "download", "unduh", "aktivitas", "activity", "kegiatan", "checkin", "check", "cek", "in", "hadir", "kehadiran", "attendance",
  "pendapatan", "revenue", "omzet", "merch", "toko", "shop", "pesanan", "order", "orders", "umur", "usia", "rata", "kenapa", "mengapa",
  "knp", "why", "kok", "gak", "gk", "nggak", "ngga", "enggak", "gabisa", "gbs", "dapat", "dapet", "terima", "muncul", "hilang",
  "jam", "pukul", "pagi", "siang", "sore", "malam", "hari", "minggu", "bulan", "tahun", "depan", "lalu", "kemarin", "kmrn", "besok",
  "today", "tomorrow", "yesterday", "week", "month", "year", "last", "next", "this", "gi", "nogi", "bjj", "jiujitsu", "openmat",
  "adults", "adult", "dewasa", "beginner", "pemula", "toddler", "teens", "girls", "member", "members", "siapa", "brp", "berapa",
]);

const PHONE = /\+?\d[\d\s\-.()]{6,}\d/g;
const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
const WORD = /[\p{L}']+/gu;
const CODE = /\[?MEMBER_(\d+)\]?/g;

const lower = (w: string) => w.toLowerCase();
const nameWords = (name: string) => (name.toLowerCase().match(/[\p{L}']+/gu) ?? []).filter((w) => w.length >= 2);

/** One letter added, dropped or changed. */
function oneOff(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

export interface AskMasker {
  /** The question as Gemini may see it: names as codes, no phone or email. */
  mask(text: string): string;
  /** Codes back into the name words they stand for (the directory's spelling). */
  unmask(text: string): string;
  /** The name words one code stands for; null for a code this masker never gave (Gemini made it up). */
  nameFor(code: string): string | null;
}

/**
 * A masker over `people` (members, child members, staff and coaches). `keep` adds words that are never
 * a name here, such as the timetable's class words.
 */
export function createAskMasker(people: AskMember[], opts: { keep?: Iterable<string>; today: string }): AskMasker {
  const words = new Set(people.flatMap((p) => nameWords(p.name)));
  const longWords = [...words].filter((w) => w.length >= 5);
  const keep = new Set([...ASK_WORDS, ...NOT_A_NAME, ...(opts.keep ?? [])].map(lower));
  const codes = new Map<string, string>();
  const byCode = new Map<string, string>();

  /** The directory's spelling of `w`, or null when it is no name. */
  const nameOf = (w: string, dateWords: Set<string>): string | null => {
    const l = lower(w).replace(/'s$/, "");
    if (l.length < 2 || keep.has(l) || dateWords.has(l)) return null;
    if (words.has(l)) return l;
    if (l.length >= 5) return longWords.find((n) => oneOff(l, n)) ?? null;
    return null;
  };
  const codeFor = (name: string) => {
    let code = codes.get(name);
    if (!code) {
      code = `[MEMBER_${codes.size + 1}]`;
      codes.set(name, code);
      byCode.set(code, name);
    }
    return code;
  };

  return {
    mask(text) {
      const stripped = text.replace(EMAIL, " ").replace(PHONE, (m) => ((m.match(/\d/g)?.length ?? 0) >= 9 ? " " : m));
      // The words the date reader takes ("minggu", "jumat", "oktober") are not names.
      const tokens = askTokens(stripped);
      const rest = new Set(scanAskDates(stripped, { today: opts.today }).rest);
      const dateWords = new Set(tokens.filter((t) => !rest.has(t)));
      const spans: { start: number; end: number; names: string[] }[] = [];
      for (const m of stripped.matchAll(WORD)) {
        const name = nameOf(m[0], dateWords);
        if (!name) continue;
        const start = m.index ?? 0;
        const last = spans.at(-1);
        // Only spaces between two name words: one person.
        if (last && /^\s+$/.test(stripped.slice(last.end, start))) {
          last.end = start + m[0].length;
          last.names.push(name);
        } else spans.push({ start, end: start + m[0].length, names: [name] });
      }
      // Codes are given in reading order, then written from the end so the positions hold.
      const coded = spans.map((span) => ({ ...span, code: codeFor(span.names.join(" ")) }));
      let out = stripped;
      for (const span of coded.reverse()) out = `${out.slice(0, span.start)}${span.code}${out.slice(span.end)}`;
      return out.replace(/\s{2,}/g, " ").trim();
    },
    unmask(text) {
      return text.replace(CODE, (m, n: string) => byCode.get(`[MEMBER_${n}]`) ?? m);
    },
    nameFor(code) {
      const n = /MEMBER_(\d+)/.exec(code)?.[1];
      return n ? byCode.get(`[MEMBER_${n}]`) ?? null : null;
    },
  };
}
