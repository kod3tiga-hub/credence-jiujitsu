/**
 * Written patterns, never a model.
 *
 * Everything is read in Jakarta time: "today" comes in as a Jakarta `YYYY-MM-DD`
 * (`todayJakartaYmd`), and the arithmetic runs on day numbers (days since 1 Jan 1970, UTC), so the
 * browser's time zone never moves a date. A week runs Monday–Sunday. Anything ambiguous is
 * **asked with buttons, never guessed**: the reading then carries a `choice`, and the answer comes
 * back in `choices`.
 *
 * Reading runs in two steps, because a date with no year leans on the question (one about the
 * future the nearest ahead): `scanAskDates` finds the dates and times and leaves the other words
 * (`rest`) to read the intent from; `resolve(tense)` then turns the period into dates. `readPeriod`
 * does both, for a caller that already knows the tense.
 */

/** Which way a date with no year leans: the question is about the past, the future, or neither. */
export type AskTense = "past" | "future" | null;

/** A question Ask asks back, with one button per option. */
export interface AskChoice {
  id: string;
  question: string;
  /** `detail`: a second line under the label (a member's age and package). */
  options: { label: string; value: string; detail?: string }[];
}

/** A period read from a question: Jakarta dates, both ends included. */
export interface AskPeriod {
  from: string;
  to: string;
  /** How it was typed, in words for the reading line ("next week"); null for a plain date or range. */
  said: string | null;
  /** Show the year even when it is this year (the year was chosen for the admin). */
  forceYear: boolean;
}

/** A time of day: an hour, an hour that may be morning or evening, or a part of the day. */
export type AskTime =
  | { hour: number; minute: number; eitherHalf?: true }
  | { part: string; fromHour: number; toHour: number };

/** A length with no direction ("2 minggu"); only Members inactive will use one. */
export interface AskDuration {
  count: number;
  unit: "day" | "week" | "month" | "year";
}

export interface PeriodReading {
  period: AskPeriod | null;
  /** The period waits on the admin's answer to `choice`. */
  pending: boolean;
  /** The date does not exist (31 Nov) or the range ends before it starts. */
  invalid: boolean;
  /** The first question still unanswered, if any. */
  choice: AskChoice | null;
  times: AskTime[];
  durations: AskDuration[];
  /** The words that are not a date or a time, for reading the intent. */
  rest: string[];
  notes: string[];
}

export interface DateScan {
  rest: string[];
  /** Words that were read as a period, at least one. */
  hasPeriod: boolean;
  times: AskTime[];
  durations: AskDuration[];
  resolve: (tense: AskTense) => PeriodReading;
}

interface ReadContext {
  /** Today in Jakarta, `YYYY-MM-DD`. */
  today: string;
  /** Answers to Ask's own questions, by `AskChoice.id`. */
  choices?: Record<string, string>;
}

const DAY_MS = 86_400_000;
const dayOf = (y: number, m: number, d: number) => Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
const partsOf = (n: number) => {
  const t = new Date(n * DAY_MS);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), dow: t.getUTCDay() };
};
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const isDate = (y: number, m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m);
const mondayOf = (n: number) => n - ((partsOf(n).dow + 6) % 7);
const shiftMonth = (y: number, m: number, k: number) => {
  const t = y * 12 + (m - 1) + k;
  return { y: Math.floor(t / 12), m: (((t % 12) + 12) % 12) + 1 };
};
const monthSpan = (y: number, m: number): Span => ({ from: dayOf(y, m, 1), to: dayOf(y, m, daysIn(y, m)) });
const addMonthsTo = (n: number, k: number) => {
  const p = partsOf(n);
  const s = shiftMonth(p.y, p.m, k);
  return dayOf(s.y, s.m, Math.min(p.d, daysIn(s.y, s.m)));
};
const pad = (n: number) => String(n).padStart(2, "0");
const dayFromYmd = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return dayOf(y, m, d);
};
const ymdFromDay = (n: number) => {
  const p = partsOf(n);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
};

const MON3 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DOW3 = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DOW_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const MONTHS: Record<string, number> = {
  januari: 1, jan: 1, january: 1, februari: 2, pebruari: 2, feb: 2, february: 2, maret: 3, mar: 3, march: 3,
  april: 4, apr: 4, mei: 5, may: 5, juni: 6, jun: 6, june: 6, juli: 7, jul: 7, july: 7,
  agustus: 8, agu: 8, agt: 8, ags: 8, agst: 8, aug: 8, august: 8, september: 9, sep: 9, sept: 9,
  oktober: 10, okt: 10, oct: 10, october: 10, november: 11, nov: 11, nop: 11, desember: 12, des: 12, dec: 12, december: 12,
};
const WEEKDAYS: Record<string, number> = {
  minggu: 0, ahad: 0, senin: 1, selasa: 2, rabu: 3, kamis: 4, jumat: 5, sabtu: 6,
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
};
type Unit = AskDuration["unit"];
const UNITS: Record<string, Unit> = {
  hari: "day", day: "day", days: "day", minggu: "week", pekan: "week", week: "week", weeks: "week",
  bulan: "month", month: "month", months: "month", tahun: "year", year: "year", years: "year",
};
const ONE_UNIT: Record<string, Unit> = { sehari: "day", seminggu: "week", sepekan: "week", sebulan: "month", setahun: "year" };
const REL: Record<string, number> = {
  lalu: -1, kemarin: -1, kmrn: -1, sebelumnya: -1, last: -1, previous: -1,
  depan: 1, next: 1, mendatang: 1, berikutnya: 1, besok: 1, coming: 1, ini: 0, this: 0, current: 0,
};
const rel = (word: string): number | undefined => (word in REL ? REL[word] : undefined);
/** Parts of the day: [name, from hour, to hour). */
const DAY_PARTS: Record<string, [string, number, number]> = {
  pagi: ["morning", 5, 11], morning: ["morning", 5, 11], siang: ["midday", 11, 15], afternoon: ["afternoon", 12, 17],
  sore: ["late afternoon", 15, 18], malam: ["evening", 18, 24], evening: ["evening", 17, 21], night: ["night", 18, 24],
};
type MonthPart = "start" | "middle" | "end";
const MONTH_PARTS: Record<string, MonthPart> = {
  awal: "start", permulaan: "start", early: "start", start: "start", beginning: "start",
  tengah: "middle", pertengahan: "middle", mid: "middle", middle: "middle", akhir: "end", end: "end", late: "end",
};
const PART_WORD: Record<MonthPart, string> = { start: "start of", middle: "middle of", end: "end of" };

/**
 * The words of a question, lower-case, with the spellings that vary written one way ("check in" /
 * "cek-in" → `checkin`, "orang tua" → `ortu`, `s/d` → `sampai`, an ISO date → `17/10/2026`) and `-nya`
 * dropped ("paketnya"). A date like `17/10` or a time like `18:00` stays one word; a dash is its own.
 */
export function askTokens(text: string): string[] {
  const s = ` ${text.toLowerCase()} `
    .replace(/(\d{4})-(\d{1,2})-(\d{1,2})/g, (_, y, m, d) => `${d}/${m}/${y}`)
    .replace(/[–—]/g, "-")
    .replace(/\bs\s*[/.]\s*d\b\.?/g, " sampai ")
    .replace(/\bjum'?at\b/g, "jumat")
    .replace(/\b(checked|check|cek)[- ]?in\b|\bcheckin\b/g, "checkin")
    .replace(/\bno[- ]?gi\b/g, "nogi")
    .replace(/\bopen[- ]?mat\b/g, "openmat")
    .replace(/\borang ?tua\b/g, "ortu")
    .replace(/\bsign[- ]?up\b/g, "signup")
    .replace(/\bdi mana\b/g, "dimana")
    .replace(/\btgl\.?/g, "tanggal");
  const raw = s.match(/\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?|\d{1,2}:\d{2}|\d+(?:st|nd|rd|th)?|[\p{L}']+|-/gu) ?? [];
  // "paketnya" → "paket"; short words like "punya" stay.
  return raw.map((t) => (/^[a-z]{4,}nya$/.test(t) ? t.slice(0, -3) : t));
}

// The reading line is English, like the admin panel.

function fmtDay(n: number, thisYear: number, forceYear = false) {
  const p = partsOf(n);
  return `${DOW3[p.dow]} ${p.d} ${MON3[p.m - 1]}${forceYear || p.y !== thisYear ? ` ${p.y}` : ""}`;
}
function fmtSpan(from: number, to: number, thisYear: number, forceYear = false) {
  if (from === to) return fmtDay(from, thisYear, forceYear);
  const a = partsOf(from);
  const b = partsOf(to);
  const yr = forceYear || a.y !== thisYear || b.y !== thisYear;
  if (a.y !== b.y) return `${a.d} ${MON3[a.m - 1]} ${a.y} – ${b.d} ${MON3[b.m - 1]} ${b.y}`;
  if (a.m === b.m) return `${a.d}–${b.d} ${MON3[a.m - 1]}${yr ? ` ${a.y}` : ""}`;
  return `${a.d} ${MON3[a.m - 1]} – ${b.d} ${MON3[b.m - 1]}${yr ? ` ${a.y}` : ""}`;
}

/** A period as the reading line shows it, always with its dates: `next week (19–25 Oct)`, `1–15 Nov`. */
export function periodLine(period: AskPeriod, today: string): string {
  const thisYear = Number(today.slice(0, 4));
  const dates = fmtSpan(dayFromYmd(period.from), dayFromYmd(period.to), thisYear, period.forceYear);
  return period.said ? `${period.said} (${dates})` : dates;
}

// Period expressions, resolved once the question's tense is known

interface Span {
  from: number;
  to: number;
}
type Expr =
  | { k: "fixed"; from: number; to: number; said: string }
  | { k: "at"; y: number | null; m: number; said?: string; at: (year: number) => Span | null }
  | { k: "cands"; why: "weekday" | "month"; said: string | null; list: Span[]; note?: string }
  | { k: "minggu?" }
  | { k: "dated"; dow: number; e: Expr }
  | { k: "since"; e: Expr }
  | { k: "range"; a: Expr; b: Expr };

type Resolved =
  | (Span & { said: string | null; forceYear?: boolean })
  | { pending: true }
  | { invalid: true }
  | null;

const isSpan = (r: Resolved): r is Span & { said: string | null; forceYear?: boolean } => !!r && "from" in r;

/** Reads the dates and times in a question; `resolve(tense)` turns the period into dates. */
export function scanAskDates(text: string, ctx: ReadContext): DateScan {
  const T = dayFromYmd(ctx.today);
  const TY = partsOf(T).y;
  const choices = ctx.choices ?? {};
  const toks = askTokens(text);
  const w = (i: number) => toks[i] ?? "";
  const isNum = (i: number) => /^\d+(st|nd|rd|th)?$/.test(w(i));
  const num = (i: number) => parseInt(w(i), 10);
  const isYear = (i: number) => /^\d{4}$/.test(w(i)) && +w(i) >= 1990 && +w(i) <= 2100;
  const yearOf = (s: string | undefined) => (s == null ? null : s.length === 2 ? 2000 + +s : +s);
  const monthAt = (i: number) => {
    const m = MONTHS[w(i)];
    if (!m) return 0;
    // "may" and "mar" are also ordinary words: a month only beside a number.
    if ((w(i) === "may" || w(i) === "mar") && !isNum(i - 1) && !isNum(i + 1)) return 0;
    return m;
  };

  const scanChoices: AskChoice[] = [];
  let datePending = false;

  const fixed = (from: number, to: number, said: string): Expr => ({ k: "fixed", from, to, said });
  const dmE = (d: number, m: number, y: number | null): Expr => ({
    k: "at",
    y,
    m,
    at: (Y) => (isDate(Y, m, d) ? { from: dayOf(Y, m, d), to: dayOf(Y, m, d) } : null),
  });
  const monE = (m: number, y: number | null): Expr => ({
    k: "at",
    y,
    m,
    said: MONTH_NAMES[m - 1] + (y ? ` ${y}` : ""),
    at: (Y) => monthSpan(Y, m),
  });
  const partSpan = (Y: number, m: number, part: MonthPart): Span => {
    const last = daysIn(Y, m);
    if (part === "start") return { from: dayOf(Y, m, 1), to: dayOf(Y, m, 10) };
    if (part === "middle") return { from: dayOf(Y, m, 11), to: dayOf(Y, m, 20) };
    return { from: dayOf(Y, m, 21), to: dayOf(Y, m, last) };
  };
  const offWord = (off: number, unit: string) =>
    off === 0 ? `this ${unit}` : off === 1 ? `next ${unit}` : off === -1 ? `last ${unit}` : off < 0 ? `${-off} ${unit}s ago` : `in ${off} ${unit}s`;
  const weekE = (off: number) => {
    const mon = mondayOf(T) + 7 * off;
    return fixed(mon, mon + 6, offWord(off, "week"));
  };
  const monthE = (off: number) => {
    const p = partsOf(T);
    const s = shiftMonth(p.y, p.m, off);
    const sp = monthSpan(s.y, s.m);
    return fixed(sp.from, sp.to, offWord(off, "month"));
  };
  const yearE = (off: number) => {
    const y = TY + off;
    return fixed(dayOf(y, 1, 1), dayOf(y, 12, 31), off === 0 ? "this year" : off === 1 ? "next year" : off === -1 ? "last year" : `${y}`);
  };
  const unitE = (unit: Unit, off: number) =>
    unit === "week" ? weekE(off) : unit === "month" ? monthE(off) : unit === "year" ? yearE(off)
      : fixed(T + off, T + off, off === 0 ? "today" : off < 0 ? `${-off} days ago` : `in ${off} days`);
  const plural = (k: number, unit: string) => `${k} ${unit}${k === 1 ? "" : "s"}`;
  // "the last 3 months": the stretch ending today. "the next 7 days": today through 7 days ahead,
  // the Ending Soon report's window (buildExpiringSoonRows).
  const rollBack = (k: number, unit: Unit) => {
    const from = unit === "day" ? T - (k - 1) : unit === "week" ? T - (7 * k - 1) : addMonthsTo(T, unit === "month" ? -k : -12 * k) + 1;
    return fixed(from, T, `last ${plural(k, unit)}`);
  };
  const rollFwd = (k: number, unit: Unit) => {
    const to = unit === "day" ? T + k : unit === "week" ? T + 7 * k : addMonthsTo(T, unit === "month" ? k : 12 * k);
    return fixed(T, to, `next ${plural(k, unit)}`);
  };
  const weekdayIn = (off: number, dow: number) => mondayOf(T) + 7 * off + ((dow + 6) % 7);
  const weekdayAny = (dow: number, note?: string): Expr => ({
    k: "cands",
    why: "weekday",
    said: DOW_NAMES[dow],
    list: [-1, 0, 1].map((o) => weekdayIn(o, dow)).map((n) => ({ from: n, to: n })),
    note,
  });

  // "3 hari", "2 minggu", "seminggu": a count of units.
  function count(i: number): { len: number; k: number; unit: Unit } | null {
    if (ONE_UNIT[w(i)]) return { len: 1, k: 1, unit: ONE_UNIT[w(i)] };
    if (isNum(i) && UNITS[w(i + 1)] && num(i) > 0 && num(i) < 400) return { len: 2, k: num(i), unit: UNITS[w(i + 1)] };
    return null;
  }

  // One date: 17/10, 17-10-2026, 17.10.26, 17 okt, 17 Oktober 2026, Oct 17, tanggal 17.
  function absDate(i: number): [number, Expr] | null {
    const a = w(i);
    let m: RegExpExecArray | null;
    if ((m = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$/.exec(a))) {
      if (!m[3] && a.includes("-") && monthAt(i + 1)) return null; // "1-15 okt" is a range
      return [1, dmE(+m[1], +m[2], yearOf(m[3]))];
    }
    if ((m = /^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/.exec(a))) return [1, dmE(+m[1], +m[2], yearOf(m[3]))];
    if ((m = /^(\d{1,2})\.(\d{1,2})$/.exec(a)) && +m[2] >= 1 && +m[2] <= 12) {
      // "25.12" is a date (no hour 25); "17.10" only once the admin said it is a date (time() asks).
      const couldBeTime = +m[1] <= 23 && m[2].length === 2;
      if (couldBeTime && choices[`dotted:${a}`] !== "date") return null;
      return [1, dmE(+m[1], +m[2], null)];
    }
    if (isNum(i) && num(i) >= 1 && num(i) <= 31 && monthAt(i + 1)) {
      return isYear(i + 2) ? [3, dmE(num(i), monthAt(i + 1), +w(i + 2))] : [2, dmE(num(i), monthAt(i + 1), null)];
    }
    if (monthAt(i) && isNum(i + 1) && num(i + 1) >= 1 && num(i + 1) <= 31) {
      return isYear(i + 2) ? [3, dmE(num(i + 1), monthAt(i), +w(i + 2))] : [2, dmE(num(i + 1), monthAt(i), null)];
    }
    if (a === "tanggal" && isNum(i + 1) && num(i + 1) <= 31) {
      const inner = absDate(i + 1);
      if (inner) return [1 + inner[0], inner[1]];
      const d = num(i + 1);
      const p = partsOf(T);
      const list = [-2, -1, 0, 1, 2]
        .map((o) => shiftMonth(p.y, p.m, o))
        .filter((s) => isDate(s.y, s.m, d))
        .map((s) => ({ from: dayOf(s.y, s.m, d), to: dayOf(s.y, s.m, d) }));
      return [2, { k: "cands", why: "month", said: null, list }];
    }
    return null;
  }

  const timeAhead = (k: number) =>
    /^(jam|pukul|pk|pagi|siang|sore|malam|morning|evening|night|afternoon)$/.test(w(k)) ||
    /^\d{1,2}[:.]\d{2}$/.test(w(k)) ||
    (isNum(k) && /^(am|pm)$/.test(w(k + 1)));

  // One point in time: a day, a week, a month or a year.
  function point(i: number): [number, Expr] | null {
    const a = w(i);
    const b = w(i + 1);
    const c = w(i + 2);
    if (a === "hari" && b === "ini") return [2, fixed(T, T, "today")];
    if (a === "today") return [1, fixed(T, T, "today")];
    if (a === "kemarin" && b === "lusa") return [2, fixed(T - 2, T - 2, "2 days ago")];
    if (a === "kemarin" || a === "yesterday") return [1, fixed(T - 1, T - 1, "yesterday")];
    if (a === "day" && b === "after" && c === "tomorrow") return [3, fixed(T + 2, T + 2, "the day after tomorrow")];
    if (a === "besok" || a === "esok" || a === "tomorrow") return [1, fixed(T + 1, T + 1, "tomorrow")];
    if (a === "lusa") return [1, fixed(T + 2, T + 2, "the day after tomorrow")];

    // last 7 days / next 2 weeks / in 3 days / dalam 7 hari
    if (/^(last|past|next|in|dalam|within)$/.test(a)) {
      const q = count(i + 1);
      if (q) return [1 + q.len, a === "last" || a === "past" ? rollBack(q.k, q.unit) : a === "in" ? unitE(q.unit, q.k) : rollFwd(q.k, q.unit)];
    }
    const q = count(i);
    if (q) {
      const x = w(i + q.len);
      const y = w(i + q.len + 1);
      if (/^(terakhir|belakangan|kebelakang)$/.test(x)) return [q.len + 1, rollBack(q.k, q.unit)];
      if (x === "ke" && y === "belakang") return [q.len + 2, rollBack(q.k, q.unit)];
      if (x === "ke" && y === "depan") return [q.len + 2, rollFwd(q.k, q.unit)];
      if (/^(kedepan|mendatang)$/.test(x)) return [q.len + 1, rollFwd(q.k, q.unit)];
      if (x === "lagi") return [q.len + 1, unitE(q.unit, q.k)];
      if (/^(lalu|kemarin|sebelumnya|ago)$/.test(x)) return [q.len + 1, unitE(q.unit, -q.k)];
      if (x === "yang" && y === "lalu") return [q.len + 2, unitE(q.unit, -q.k)];
    }

    // minggu ini / lalu / depan, bulan lalu, tahun ini, this week, next month …
    if (/^(minggu|pekan)$/.test(a) && rel(b) !== undefined) return [2, weekE(rel(b))];
    if (a === "bulan" && rel(b) !== undefined) return [2, monthE(rel(b))];
    if (a === "tahun" && rel(b) !== undefined) return [2, yearE(rel(b))];
    if (rel(a) !== undefined && /^(week|month|year)$/.test(b)) return [2, unitE(b as Unit, rel(a))];

    // awal / akhir bulan, akhir bulan lalu, end of next month, awal oktober, end of October 2026
    if (MONTH_PARTS[a]) {
      const part = MONTH_PARTS[a];
      let j = i + 1;
      while (w(j) === "of" || w(j) === "the") j++;
      let off = 0;
      if (rel(w(j)) !== undefined && w(j + 1) === "month") {
        off = rel(w(j));
        j++;
      }
      if (w(j) === "bulan" && monthAt(j + 1)) j++;
      else if (w(j) === "bulan" || w(j) === "month") {
        const explicit =
          rel(w(j + 1)) !== undefined && w(j) === "bulan" ? rel(w(j + 1)) : j > i + 1 && rel(w(j - 1)) !== undefined ? rel(w(j - 1)) : undefined;
        if (rel(w(j + 1)) !== undefined && w(j) === "bulan") {
          off = rel(w(j + 1));
          j++;
        }
        const p = partsOf(T);
        if (explicit === undefined) {
          // "akhir bulan" alone: this month's or the next / last one's, by the question's tense.
          const list = [-1, 0, 1].map((o) => {
            const s = shiftMonth(p.y, p.m, o);
            return partSpan(s.y, s.m, part);
          });
          return [j + 1 - i, { k: "cands", why: "month", said: `${PART_WORD[part]} the month`, list }];
        }
        const s = shiftMonth(p.y, p.m, off);
        const sp = partSpan(s.y, s.m, part);
        return [j + 1 - i, fixed(sp.from, sp.to, `${PART_WORD[part]} ${off === 1 ? "next" : off === -1 ? "last" : "this"} month`)];
      }
      const mo = monthAt(j);
      if (mo) {
        const y = isYear(j + 1) ? +w(j + 1) : null;
        return [j + (y ? 2 : 1) - i, { k: "at", y, m: mo, said: `${PART_WORD[part]} ${MONTH_NAMES[mo - 1]}`, at: (Y) => partSpan(Y, mo, part) }];
      }
    }

    // Weekdays: kamis, hari minggu, kamis depan, next Thursday, minggu 19 okt
    let j = i;
    let hari = false;
    let pre: number | undefined;
    if (a === "hari" && WEEKDAYS[b] !== undefined) {
      j = i + 1;
      hari = true;
    }
    if (/^(this|next|last)$/.test(w(j)) && WEEKDAYS[w(j + 1)] !== undefined) {
      pre = rel(w(j));
      j++;
    }
    const dow = WEEKDAYS[w(j)];
    if (dow !== undefined) {
      const isMinggu = w(j) === "minggu";
      let k = j + 1;
      const dt = absDate(k);
      if (dt) return [k + dt[0] - i, { k: "dated", dow, e: dt[1] }];
      let recent = false;
      if (pre === undefined && rel(w(k)) !== undefined && w(k) !== "besok") {
        pre = rel(w(k));
        recent = w(k) === "kemarin" || w(k) === "kmrn";
        k++;
      }
      if (isMinggu && !hari && pre === undefined) {
        // "minggu" beside a time is Sunday; alone it is asked.
        if (timeAhead(k)) return [k - i, weekdayAny(0)];
        return [k - i, { k: "minggu?" }];
      }
      const name = DOW_NAMES[dow];
      // "kamis kemarin": the most recent Thursday before today. "kamis lalu / depan / ini": the Thursday
      // of last / next / this Monday–Sunday week.
      if (recent) {
        let n = T - 1;
        while (partsOf(n).dow !== dow) n--;
        return [k - i, fixed(n, n, `last ${name}`)];
      }
      if (pre !== undefined) {
        const n = weekdayIn(pre, dow);
        return [k - i, fixed(n, n, `${pre === 0 ? "this" : pre === 1 ? "next" : "last"} ${name}`)];
      }
      return [k - i, weekdayAny(dow)];
    }

    const dt = absDate(i);
    if (dt) return dt;
    if (a === "bulan" && monthAt(i + 1)) {
      const mo = monthAt(i + 1);
      return isYear(i + 2) ? [3, monE(mo, +w(i + 2))] : [2, monE(mo, null)];
    }
    const mo = monthAt(i);
    if (mo && isYear(i + 1)) return [2, monE(mo, +w(i + 1))];
    if (mo && !isNum(i + 1)) return [1, monE(mo, null)];
    if (a === "tahun" && isYear(i + 1)) {
      const y = +w(i + 1);
      return [2, fixed(dayOf(y, 1, 1), dayOf(y, 12, 31), `${y}`)];
    }
    if (isYear(i)) {
      const y = +w(i);
      return [1, fixed(dayOf(y, 1, 1), dayOf(y, 12, 31), `${y}`)];
    }
    return null;
  }

  // A free range: 1–15 okt, 1 sampai 15 oktober, dari 1 sep s/d 15 okt, sejak agustus, antara … dan …
  function range(i: number): [number, Expr] | null {
    let j = i;
    let lead: string | null = null;
    if (/^(dari|from|between|antara|mulai|sejak|since|semenjak)$/.test(w(j))) {
      lead = w(j);
      j++;
    }
    let m: RegExpExecArray | null;
    if ((m = /^(\d{1,2})-(\d{1,2})$/.exec(w(j))) && monthAt(j + 1)) {
      const mo = monthAt(j + 1);
      const y = isYear(j + 2) ? +w(j + 2) : null;
      return [j - i + (y ? 3 : 2), { k: "range", a: dmE(+m[1], mo, y), b: dmE(+m[2], mo, y) }];
    }
    if (isNum(j) && w(j + 1) === "-" && isNum(j + 2) && monthAt(j + 3)) {
      const mo = monthAt(j + 3);
      const y = isYear(j + 4) ? +w(j + 4) : null;
      return [j - i + (y ? 5 : 4), { k: "range", a: dmE(num(j), mo, y), b: dmE(num(j + 2), mo, y) }];
    }
    const p1 = point(j);
    const bare = !p1 && isNum(j) && num(j) >= 1 && num(j) <= 31 ? num(j) : null;
    if (!p1 && bare == null) return null;
    const k = j + (p1 ? p1[0] : 1);
    const separated =
      /^(sampai|hingga|sampe|-|to|until|till|through)$/.test(w(k)) || (/^(dan|and)$/.test(w(k)) && /^(between|antara)$/.test(lead ?? ""));
    if (separated) {
      const p2 = point(k + 1);
      if (p2) {
        let a = p1 ? p1[1] : null;
        // "1 sampai 15 oktober": the 1st takes October.
        if (!a && p2[1].k === "at") a = dmE(bare, p2[1].m, p2[1].y);
        if (a) return [k + 1 + p2[0] - i, { k: "range", a, b: p2[1] }];
      }
    }
    if (p1 && lead && /^(sejak|since|semenjak|dari|from|mulai)$/.test(lead)) return [k - i, { k: "since", e: p1[1] }];
    return null;
  }

  // A time: jam 6 sore, 18.00, 18:00, 6pm, pagi / siang / sore / malam.
  function time(i: number): [number, AskTime | null] | null {
    let j = i;
    let prefixed = false;
    if (/^(jam|pukul|pk)$/.test(w(j))) {
      j++;
      prefixed = true;
    }
    let h: number | null = null;
    let mi = 0;
    let m: RegExpExecArray | null;
    if ((m = /^(\d{1,2})([:.])(\d{2})$/.exec(w(j)))) {
      const a = +m[1];
      const b = +m[3];
      const timeOK = a <= 23 && b <= 59;
      const dateOK = a >= 1 && a <= 31 && b >= 1 && b <= 12;
      if (!timeOK) return null;
      if (m[2] === "." && dateOK && !prefixed) {
        // "17.10": 17 October or 17:10? Asked, never guessed.
        const id = `dotted:${w(j)}`;
        const c = choices[id];
        if (c === "date") return null;
        if (c !== "time") {
          scanChoices.push({
            id,
            question: `Is “${w(j)}” a date or a time?`,
            options: [
              { label: `${a} ${MON3[b - 1]} (a date)`, value: "date" },
              { label: `${pad(a)}:${pad(b)} (a time)`, value: "time" },
            ],
          });
          datePending = true;
          return [1, null];
        }
      }
      h = a;
      mi = b;
      j++;
    } else if (isNum(j) && num(j) <= 24 && (prefixed || /^(am|pm|pagi|siang|sore|malam)$/.test(w(j + 1)))) {
      h = num(j);
      j++;
    }
    if (h == null) {
      const part = DAY_PARTS[w(i)];
      if (part && !(w(i) === "night" && w(i - 1) === "last")) return [1, { part: part[0], fromHour: part[1], toHour: part[2] }];
      return null;
    }
    const q = w(j);
    if (/^(am|pm)$/.test(q)) {
      if (q === "pm" && h < 12) h += 12;
      if (q === "am" && h === 12) h = 0;
      j++;
    } else if (/^(pagi|siang|sore|malam)$/.test(q)) {
      if (q === "siang" && h <= 5) h += 12;
      if (q === "sore" && h < 12) h += 12;
      if (q === "malam" && h >= 6 && h <= 11) h += 12;
      if (q === "malam" && h === 12) h = 0;
      j++;
    } else if (h >= 1 && h <= 11) {
      return [j - i, { hour: h, minute: mi, eitherHalf: true }]; // "jam 6": 06:00 or 18:00
    }
    return [j - i, { hour: h, minute: mi }];
  }

  // Times and periods, left to right; what is left is the question.
  const used = toks.map(() => false);
  const periods: { expr: Expr; words: string }[] = [];
  const times: AskTime[] = [];
  const durations: AskDuration[] = [];
  const take = (i: number, n: number) => {
    for (let x = i; x < i + n; x++) used[x] = true;
    return toks.slice(i, i + n).join(" ");
  };
  for (let i = 0; i < toks.length; ) {
    const t = time(i);
    if (t) {
      take(i, t[0]);
      if (t[1]) times.push(t[1]);
      i += t[0];
      continue;
    }
    const p = range(i) ?? point(i);
    if (p) {
      periods.push({ expr: p[1], words: take(i, p[0]) });
      i += p[0];
      continue;
    }
    const q = count(i);
    if (q) {
      take(i, q.len);
      durations.push({ count: q.k, unit: q.unit });
      i += q.len;
      continue;
    }
    i++;
  }
  const rest = toks.filter((t, i) => !used[i] && t !== "-");

  function resolve(tense: AskTense): PeriodReading {
    const asked: AskChoice[] = [...scanChoices];
    const notes: string[] = [];
    const ask = (choice: AskChoice): string | undefined => {
      if (!(choice.id in choices) && !asked.some((c) => c.id === choice.id)) asked.push(choice);
      return choices[choice.id];
    };
    let lean = tense;

    function pick(list: Span[], said: string | null, why: "year" | "weekday" | "month"): Resolved {
      const back = [...list].reverse().find((x) => x.from <= T);
      const ahead = list.find((x) => x.to >= T);
      const forceYear = why === "year";
      if (lean === "past" && back) return { ...back, said, forceYear };
      if (lean === "future" && ahead) return { ...ahead, said, forceYear };
      const opts = [back, ahead].filter(Boolean).filter((x, i, arr) => arr.findIndex((y) => y.from === x.from) === i);
      if (opts.length === 1) return { ...opts[0], said, forceYear };
      const c = ask({
        id: `pick:${why}`,
        question: why === "year" ? "Which year?" : why === "weekday" ? "Which one: the last or the next?" : "Which month?",
        options: opts.map((o) => ({ label: fmtSpan(o.from, o.to, TY, forceYear), value: String(o.from) })),
      });
      const hit = opts.find((o) => String(o.from) === c);
      return hit ? { ...hit, said, forceYear } : { pending: true };
    }

    function res(e: Expr): Resolved {
      if (e.k === "fixed") return { from: e.from, to: e.to, said: e.said };
      if (e.k === "at") {
        if (e.y != null) {
          const sp = e.at(e.y);
          return sp ? { ...sp, said: e.said ?? null } : { invalid: true };
        }
        const list = [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((o) => e.at(TY + o)).filter(Boolean);
        return list.length ? pick(list, e.said ?? null, "year") : { invalid: true };
      }
      if (e.k === "cands") {
        if (e.note) notes.push(e.note);
        return pick(e.list, e.said, e.why);
      }
      if (e.k === "minggu?") {
        // "minggu" alone: Sunday, or a week.
        const c = ask({
          id: "minggu",
          question: "“Minggu”: Sunday, or this week?",
          options: [
            { label: "Sunday", value: "sunday" },
            { label: "This week", value: "week" },
          ],
        });
        if (c === "sunday") return res(weekdayAny(0));
        if (c === "week") return res(weekE(0));
        return { pending: true };
      }
      if (e.k === "dated") {
        if (e.e.k === "at" && e.e.y == null && lean) {
          // A year on the question's side of today where the date falls on that weekday. With no
          // side to lean on, the year is asked like any other.
          const inner = e.e;
          const fits = [-1, 0, 1]
            .map((o) => inner.at(TY + o))
            .filter((x) => x && partsOf(x.from).dow === e.dow)
            .filter((x) => (lean === "past" ? x.from <= T : lean === "future" ? x.to >= T : true));
          if (fits.length) return pick(fits, null, "year");
        }
        const r = res(e.e);
        if (!isSpan(r)) return r;
        const real = partsOf(r.from).dow;
        if (real === e.dow) return r;
        // "minggu 19 okt", but 19 Oct is a Monday: asked.
        let near = r.from;
        for (let d = 1; d <= 3; d++) {
          if (partsOf(r.from - d).dow === e.dow) {
            near = r.from - d;
            break;
          }
          if (partsOf(r.from + d).dow === e.dow) {
            near = r.from + d;
            break;
          }
        }
        const c = ask({
          id: "weekday-date",
          question: `${fmtDay(r.from, TY)} is a ${DOW_NAMES[real]}, not a ${DOW_NAMES[e.dow]}. Which did you mean?`,
          options: [
            { label: fmtDay(r.from, TY), value: "date" },
            { label: fmtDay(near, TY), value: "weekday" },
          ],
        });
        if (c === "date") return r;
        if (c === "weekday") return { ...r, from: near, to: near };
        return { pending: true };
      }
      if (e.k === "since") {
        const keep = lean;
        lean = "past";
        const r = res(e.e);
        lean = keep;
        if (!isSpan(r)) return r;
        const from = fmtDay(r.from, TY, r.forceYear).replace(/^\w+ /, "");
        return { from: r.from, to: r.from > T ? r.to : T, said: `since ${r.said ?? from}` };
      }
      // A range.
      const { a, b } = e;
      if (a.k === "at" && b.k === "at") {
        const span = (Y: number | null): Span | null => {
          const by = b.y ?? a.y ?? Y;
          let t = b.at(by);
          let ay = a.y ?? by;
          let sa = a.at(ay);
          if (a.y == null && (!sa || (t && sa.from > t.to))) {
            ay = by - 1;
            sa = a.at(ay);
          }
          if (b.y == null && a.y != null && sa && t && t.to < sa.from) t = b.at(by + 1);
          return sa && t ? { from: sa.from, to: t.to } : null;
        };
        if (a.y != null || b.y != null) {
          const sp = span(null);
          return sp ? { ...sp, said: null } : { invalid: true };
        }
        const list = [TY - 1, TY, TY + 1].map(span).filter(Boolean);
        return list.length ? pick(list, null, "year") : { invalid: true };
      }
      const ra = res(a);
      const rb = res(b);
      if (ra && "pending" in ra) return ra;
      if (rb && "pending" in rb) return rb;
      if (!isSpan(ra) || !isSpan(rb)) return { invalid: true };
      return { from: ra.from, to: rb.to, said: null };
    }

    let expr: Expr | null = periods[0]?.expr ?? null;
    if (periods.length > 1) {
      const c = ask({
        id: "period",
        question: "Which period?",
        options: periods.map((p, i) => ({ label: p.words, value: String(i) })),
      });
      expr = c != null ? periods[Number(c)]?.expr ?? null : null;
    }

    let resolved: Resolved = datePending && !periods.length ? { pending: true } : expr ? res(expr) : periods.length > 1 ? { pending: true } : null;
    let invalid = false;
    if (resolved && "invalid" in resolved) {
      invalid = true;
      notes.push("That date does not exist.");
      resolved = null;
    } else if (isSpan(resolved) && resolved.from > resolved.to) {
      invalid = true;
      notes.push("That range ends before it starts.");
      resolved = null;
    }
    const pending = !!resolved && "pending" in resolved;
    const period: AskPeriod | null = isSpan(resolved)
      ? { from: ymdFromDay(resolved.from), to: ymdFromDay(resolved.to), said: resolved.said, forceYear: !!resolved.forceYear }
      : null;
    const choice = asked.find((c) => !(c.id in choices)) ?? null;
    return { period, pending: pending || (!period && !!choice && !invalid), invalid, choice, times, durations, rest, notes };
  }

  return { rest, hasPeriod: periods.length > 0 || datePending, times, durations, resolve };
}

/** Reads the period of a question whose tense is already known. */
export function readPeriod(text: string, ctx: ReadContext & { tense: AskTense }): PeriodReading {
  return scanAskDates(text, ctx).resolve(ctx.tense);
}

/**
 * A length typed as a period ("habis 30 hari"): `within` that time (the next / last 30 days) or `at`
 * that distance (in 30 days / 30 days ago). Ask asks which; each is read like the typed phrase.
 */
export function lengthPeriods(length: AskDuration, today: string, direction: "ahead" | "back"): { within: AskPeriod; at: AskPeriod } {
  const units = `${length.count} ${length.unit}s`;
  const read = (phrase: string) => readPeriod(phrase, { today, tense: null }).period;
  return direction === "ahead"
    ? { within: read(`next ${units}`), at: read(`in ${units}`) }
    : { within: read(`last ${units}`), at: read(`${units} ago`) };
}

/** A time as a short phrase for a note: `18:00`, `evening (18:00–24:00)`. */
export function timeLine(t: AskTime): string {
  if ("part" in t) return `${t.part} (${pad(t.fromHour)}:00–${pad(t.toHour)}:00)`;
  return `${pad(t.hour)}:${pad(t.minute)}`;
}
