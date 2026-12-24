/**
 * Report downloads - one document model, two writers (Excel and PDF).
 *
 * A page describes WHAT it exports as a `ReportDocument`: a title, the period, the filters that
 * were applied, headline numbers, plain-language insights and one or more tables whose columns are
 * declared explicitly (label + type). The writers decide HOW it looks:
 *
 *  - Excel (.xlsx, exceljs): a Summary sheet (header, KPIs vs the previous period, insights,
 *    contents) and one sheet per table, with real typed cells - rupiah and counts are numbers the
 *    admin can SUM, dates are dates, phone numbers stay text so the leading 0 survives - plus a
 *    frozen header, an autofilter and a SUBTOTAL row that follows the filter.
 *  - PDF (jspdf + autotable): a running header (the studio logo, name and report title) and a "Page
 *    X of Y" footer on every page, a KPI grid, the insights, then each table with right-aligned,
 *    formatted numbers and a total row.
 *
 * Every file names who made it (*Prepared by*): `downloadReport` fills `preparedBy` from
 * `setReportPreparedBy()`, which the admin layout sets to the signed-in staff name, so a page never
 * has to pass it.
 *
 * Both libraries are imported on demand, so nothing loads until a file is actually requested.
 *
 * Value conventions per column type (what a caller puts in a row):
 *  - `idr`, `int`, `decimal` - a number (`null` = empty)
 *  - `pct` - a percentage 0–100 (45.5 means 45.5 %)
 *  - `date` - "YYYY-MM-DD", or an ISO timestamp (read as its Asia/Jakarta calendar day)
 *  - `datetime` - an ISO timestamp, shown in Asia/Jakarta (WIB)
 *  - `phone`, `text` - anything; written as text
 */

// Model

export type ReportColumnType = "text" | "int" | "decimal" | "idr" | "pct" | "date" | "datetime" | "phone";

export interface ReportColumn {
  key: string;
  label: string;
  type?: ReportColumnType;
  /** Excel column width in characters (auto-sized when omitted). */
  width?: number;
  /** Adds a total row: `sum` for counts and money, `avg` for rates. */
  total?: "sum" | "avg";
}

export type ReportRow = Record<string, unknown>;

export interface ReportTable {
  title: string;
  columns: ReportColumn[];
  rows: ReportRow[];
  /** Shown instead of an empty table. */
  emptyText?: string;
  /** One line under the table title (e.g. what the table counts). */
  note?: string;
}

export interface ReportKpi {
  label: string;
  value: number | string | null;
  type?: ReportColumnType;
  /** The same figure for the comparison period; omit when there is none. */
  previous?: number | null;
  /** A short line under the value (e.g. "12 transactions"). */
  hint?: string;
}

export interface ReportPeriod {
  from: string | null;
  to: string | null;
}

export interface ReportDocument {
  /** e.g. "Revenue Report" */
  title: string;
  period: ReportPeriod;
  /** Wording for the period line when the document has no calendar period (e.g. "Recurring weekly template"). */
  periodLabel?: string;
  comparedWith?: ReportPeriod | null;
  /** Only the filters that narrow the data (leave out "All …"). */
  filters?: { label: string; value: string }[];
  kpis?: ReportKpi[];
  insights?: string[];
  tables: ReportTable[];
  /** Who made the file. Left out, `downloadReport` uses the signed-in staff name (`setReportPreparedBy`). */
  preparedBy?: string | null;
}

export type ReportFileFormat = "xlsx" | "pdf";

/** The menu every report's `ExportButton` offers: `<ExportButton formats={REPORT_FILE_FORMATS} … />`. */
export const REPORT_FILE_FORMATS: readonly ReportFileFormat[] = ["xlsx", "pdf"];

export const REPORT_BRAND = "Credence Jiu Jitsu";

let signedInAuthor: string | null = null;

/** The name every downloaded report is *Prepared by*; set by `AdminLayout` from the signed-in account. */
export function setReportPreparedBy(name: string | null | undefined) {
  signedInAuthor = name?.trim() || null;
}

// Value formatting (shared by both writers)

const JAKARTA = "Asia/Jakarta";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const NUMERIC_TYPES: ReadonlySet<ReportColumnType> = new Set(["int", "decimal", "idr", "pct"]);
export const isNumericColumn = (type: ReportColumnType | undefined) => !!type && NUMERIC_TYPES.has(type);

const toNumber = (value: unknown): number | null => {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
};

/** Wall-clock parts of an instant in Asia/Jakarta. */
const jakartaParts = (date: Date) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: JAKARTA,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute") };
};

type DateParts = { year: number; month: number; day: number; hour: number; minute: number };

/** Reads a date or timestamp into Jakarta wall-clock parts. "YYYY-MM-DD" is taken as is. */
export const readDateParts = (value: unknown): DateParts | null => {
  if (value == null || value === "") return null;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-").map(Number);
    return { year, month, day, hour: 0, minute: 0 };
  }
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return null;
  return jakartaParts(date);
};

const pad2 = (n: number) => String(n).padStart(2, "0");

/** "12 Sep 2026" */
export const formatReportDate = (value: unknown): string => {
  const p = readDateParts(value);
  return p ? `${p.day} ${MONTHS[p.month - 1]} ${p.year}` : "";
};

/** "12 Sep 2026, 14:30" (WIB) */
export const formatReportDateTime = (value: unknown): string => {
  const p = readDateParts(value);
  return p ? `${p.day} ${MONTHS[p.month - 1]} ${p.year}, ${pad2(p.hour)}:${pad2(p.minute)}` : "";
};

const ID_INT = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const ID_DEC = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** "Rp 1.500.000" - plain spaces (the PDF's base font has no narrow no-break space). */
export const formatRupiah = (n: number) => `Rp ${ID_INT.format(Math.round(n))}`.replace(/^Rp -/, "-Rp ");

/** The text a cell shows in the PDF (and the width estimate for Excel). */
export function formatReportValue(value: unknown, type: ReportColumnType = "text"): string {
  switch (type) {
    case "int": {
      const n = toNumber(value);
      return n == null ? "" : ID_INT.format(Math.round(n));
    }
    case "decimal": {
      const n = toNumber(value);
      return n == null ? "" : ID_DEC.format(n);
    }
    case "idr": {
      const n = toNumber(value);
      return n == null ? "" : formatRupiah(n);
    }
    case "pct": {
      const n = toNumber(value);
      return n == null ? "" : `${ID_DEC.format(n)}%`;
    }
    case "date":
      return formatReportDate(value);
    case "datetime":
      return formatReportDateTime(value);
    default:
      return value == null ? "" : String(value);
  }
}

/** "1 Sep - 30 Sep 2026", "2 Oct 2026", "1 Dec 2025 - 31 Jan 2026" */
export function formatReportPeriod(period: ReportPeriod | null | undefined): string {
  if (!period || (!period.from && !period.to)) return "All time";
  if (!period.from) return `Up to ${formatReportDate(period.to)}`;
  if (!period.to) return `From ${formatReportDate(period.from)}`;
  if (period.from === period.to) return formatReportDate(period.from);
  const a = readDateParts(period.from);
  const b = readDateParts(period.to);
  if (a && b && a.year === b.year) {
    return `${a.day} ${MONTHS[a.month - 1]} – ${b.day} ${MONTHS[b.month - 1]} ${b.year}`;
  }
  return `${formatReportDate(period.from)} – ${formatReportDate(period.to)}`;
}

/** Change from `previous` to `current` in percent, or null when there is no base to compare to. */
export function reportChangePct(current: number | null | undefined, previous: number | null | undefined): number | null {
  if (current == null || previous == null || !Number.isFinite(current) || !Number.isFinite(previous)) return null;
  if (previous === 0) return current === 0 ? 0 : null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

/** "+12,5%" / "-3,0%" / "0,0%" - the sign is always written. */
export const formatChangePct = (pct: number) => `${pct > 0 ? "+" : pct < 0 ? "-" : ""}${ID_DEC.format(Math.abs(pct))}%`;

/** "2 Oct 2026, 14:30 WIB" */
export const generatedStamp = (now: Date = new Date()) => `${formatReportDateTime(now)} WIB`;

/** File names: lowercase, dash-separated, no characters a filesystem dislikes. */
export function reportFileName(slug: string, period: ReportPeriod, format: ReportFileFormat): string {
  const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const range = period.from && period.to
    ? period.from === period.to ? period.from : `${period.from}_to_${period.to}`
    : period.to ? `to_${period.to}` : "all-time";
  return `credence-${clean(slug)}-${range}.${format}`;
}

/** The totals of one table, keyed by column, for columns that ask for one. */
export function computeTotals(table: ReportTable): Record<string, number> | null {
  const totalled = table.columns.filter((c) => c.total);
  if (totalled.length === 0 || table.rows.length === 0) return null;
  const out: Record<string, number> = {};
  for (const col of totalled) {
    const values = table.rows.map((r) => toNumber(r[col.key])).filter((n): n is number => n != null);
    const sum = values.reduce((s, n) => s + n, 0);
    out[col.key] = col.total === "avg" ? (values.length ? sum / values.length : 0) : sum;
  }
  return out;
}

// Excel

const EXCEL_NUMFMT: Partial<Record<ReportColumnType, string>> = {
  int: "#,##0",
  decimal: "#,##0.0",
  idr: '"Rp" #,##0',
  pct: "0.0%",
  date: "d mmm yyyy",
  datetime: "d mmm yyyy hh:mm",
};
const CHANGE_NUMFMT = "+0.0%;-0.0%;0.0%";

/** Text that Excel would run as a formula is prefixed with an apostrophe. */
const neutraliseFormula = (text: string) => (/^[=+\-@\t\r]/.test(text) ? `'${text}` : text);

/** What goes into an Excel cell for this column type. Dates become UTC-anchored wall-clock Dates. */
export function toExcelValue(value: unknown, type: ReportColumnType = "text"): string | number | Date | null {
  if (value == null || value === "") return null;
  switch (type) {
    case "int":
    case "decimal":
    case "idr":
      return toNumber(value);
    case "pct": {
      const n = toNumber(value);
      return n == null ? null : n / 100;
    }
    case "date":
    case "datetime": {
      const p = readDateParts(value);
      if (!p) return null;
      return type === "date"
        ? new Date(Date.UTC(p.year, p.month - 1, p.day))
        : new Date(Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute));
    }
    default:
      return neutraliseFormula(String(value));
  }
}

const sheetNameFor = (title: string, used: Set<string>) => {
  const base = title.replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) || "Sheet";
  let name = base;
  let i = 2;
  while (used.has(name.toLowerCase()) || name.toLowerCase() === "summary") {
    const suffix = ` (${i++})`;
    name = `${base.slice(0, 31 - suffix.length)}${suffix}`;
  }
  used.add(name.toLowerCase());
  return name;
};

const columnLetter = (index: number) => {
  let n = index + 1;
  let s = "";
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

type ExcelModule = typeof import("exceljs");

const HEADER_FILL = { type: "pattern" as const, pattern: "solid" as const, fgColor: { argb: "FF1F2A24" } };
const HEADER_FONT = { bold: true, color: { argb: "FFFFFFFF" } };
const MUTED_FONT = { color: { argb: "FF6B6B6B" } };
/** Excel print footer: brand on the left, "Page X of Y" on the right (A4, `paperSize: 9`). */
const PRINT_FOOTER = `&L${REPORT_BRAND}&RPage &P of &N`;

/** Builds the workbook (pages call `downloadReport`). */
export function buildReportWorkbook(ExcelJS: ExcelModule, report: ReportDocument, now: Date = new Date()) {
  const wb = new ExcelJS.Workbook();
  wb.creator = report.preparedBy ?? REPORT_BRAND;
  wb.company = REPORT_BRAND;
  wb.created = now;
  const periodText = report.periodLabel ?? formatReportPeriod(report.period);

  // Summary sheet
  const summary = wb.addWorksheet("Summary", { views: [{ showGridLines: false }] });
  summary.columns = [{ width: 38 }, { width: 22 }, { width: 22 }, { width: 14 }];
  // Printed, the summary fits one page wide; every sheet carries the brand and page numbers.
  summary.pageSetup = { orientation: "portrait", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  summary.headerFooter = { oddFooter: PRINT_FOOTER };
  summary.addRow([REPORT_BRAND]).font = { bold: true, size: 11, color: { argb: "FF6B6B6B" } };
  summary.addRow([report.title]).font = { bold: true, size: 16 };
  summary.addRow([]);
  const meta: [string, string][] = [["Period", periodText]];
  if (report.comparedWith) meta.push(["Compared with", formatReportPeriod(report.comparedWith)]);
  for (const f of report.filters ?? []) meta.push([f.label, f.value]);
  if (report.preparedBy) meta.push(["Prepared by", report.preparedBy]);
  meta.push(["Generated", generatedStamp(now)]);
  for (const [label, value] of meta) {
    const row = summary.addRow([label, neutraliseFormula(value)]);
    row.getCell(1).font = MUTED_FONT;
  }

  if (report.kpis?.length) {
    summary.addRow([]);
    const hasPrevious = report.kpis.some((k) => k.previous != null);
    const head = summary.addRow(hasPrevious ? ["Key figures", "This period", "Previous period", "Change"] : ["Key figures", "Value"]);
    head.eachCell((cell) => { cell.fill = HEADER_FILL; cell.font = HEADER_FONT; });
    for (const kpi of report.kpis) {
      const type = kpi.type ?? (typeof kpi.value === "number" ? "int" : "text");
      const row = summary.addRow([kpi.label, toExcelValue(kpi.value, type)]);
      const fmt = EXCEL_NUMFMT[type];
      if (fmt) row.getCell(2).numFmt = fmt;
      if (hasPrevious && kpi.previous != null) {
        row.getCell(3).value = toExcelValue(kpi.previous, type);
        if (fmt) row.getCell(3).numFmt = fmt;
        const change = reportChangePct(toNumber(kpi.value), kpi.previous);
        if (change != null) {
          row.getCell(4).value = change / 100;
          row.getCell(4).numFmt = CHANGE_NUMFMT;
          row.getCell(4).font = { color: { argb: change > 0 ? "FF2E7D32" : change < 0 ? "FFC62828" : "FF6B6B6B" } };
        }
      }
      if (kpi.hint) row.getCell(hasPrevious ? 5 : 3).value = kpi.hint;
    }
  }

  if (report.insights?.length) {
    summary.addRow([]);
    summary.addRow(["Insights"]).font = { bold: true, size: 12 };
    for (const line of report.insights) {
      const row = summary.addRow([`• ${line}`]);
      summary.mergeCells(row.number, 1, row.number, 4);
      row.getCell(1).alignment = { wrapText: true, vertical: "top" };
      row.height = Math.max(15, Math.ceil(line.length / 95) * 15);
    }
  }

  // Table sheets
  const used = new Set<string>();
  const contents: { name: string; title: string; count: number }[] = [];

  for (const table of report.tables) {
    const name = sheetNameFor(table.title, used);
    contents.push({ name, title: table.title, count: table.rows.length });
    const ws = wb.addWorksheet(name);
    const cols = table.columns;

    ws.addRow([`${report.title} · ${table.title}`]).font = { bold: true, size: 13 };
    ws.addRow([table.note ? `${periodText} · ${table.note}` : periodText]).font = MUTED_FONT;
    const headerRowNumber = 3;
    const header = ws.addRow(cols.map((c) => c.label));
    header.eachCell((cell) => {
      cell.fill = HEADER_FILL;
      cell.font = HEADER_FONT;
      cell.alignment = { vertical: "middle", wrapText: true };
    });
    cols.forEach((c, i) => {
      if (isNumericColumn(c.type)) header.getCell(i + 1).alignment = { horizontal: "right", vertical: "middle", wrapText: true };
    });

    if (table.rows.length === 0) {
      ws.addRow([table.emptyText ?? "No data for this period."]).font = MUTED_FONT;
    }

    for (const r of table.rows) {
      const row = ws.addRow(cols.map((c) => toExcelValue(r[c.key], c.type)));
      cols.forEach((c, i) => {
        const fmt = c.type ? EXCEL_NUMFMT[c.type] : undefined;
        if (fmt) row.getCell(i + 1).numFmt = fmt;
      });
    }

    const firstData = headerRowNumber + 1;
    const lastData = headerRowNumber + table.rows.length;
    const totals = computeTotals(table);
    if (totals && table.rows.length > 0) {
      const values: (string | number | null)[] = cols.map(() => null);
      const labelIndex = cols.findIndex((c) => !c.total);
      if (labelIndex >= 0) values[labelIndex] = "Total";
      const totalRow = ws.addRow(values);
      cols.forEach((c, i) => {
        if (!c.total) return;
        const letter = columnLetter(i);
        const fn = c.total === "avg" ? 101 : 109; // SUBTOTAL ignores rows hidden by the filter
        const result = c.type === "pct" ? totals[c.key] / 100 : totals[c.key];
        totalRow.getCell(i + 1).value = { formula: `SUBTOTAL(${fn},${letter}${firstData}:${letter}${lastData})`, result };
        const fmt = c.type ? EXCEL_NUMFMT[c.type] : undefined;
        if (fmt) totalRow.getCell(i + 1).numFmt = fmt;
      });
      totalRow.font = { bold: true };
      totalRow.eachCell((cell) => { cell.border = { top: { style: "thin", color: { argb: "FF999999" } } }; });
    }

    (ws.columns ?? []).forEach((column, i) => {
      const c = cols[i];
      if (!c) return;
      if (c.width) { column.width = c.width; return; }
      const longest = table.rows.reduce((m, r) => Math.max(m, formatReportValue(r[c.key], c.type).length), 0);
      column.width = Math.min(60, Math.max(10, c.label.length + 2, longest + 2));
    });

    ws.views = [{ state: "frozen", ySplit: headerRowNumber }];
    if (table.rows.length > 0 && cols.length > 0) {
      ws.autoFilter = { from: { row: headerRowNumber, column: 1 }, to: { row: lastData, column: cols.length } };
    }
    ws.pageSetup = { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: `${headerRowNumber}:${headerRowNumber}` };
    ws.headerFooter = { oddFooter: PRINT_FOOTER };
  }

  if (contents.length > 0) {
    summary.addRow([]);
    summary.addRow(["Sheets in this file"]).font = { bold: true, size: 12 };
    for (const item of contents) {
      const row = summary.addRow([item.title, item.count]);
      row.getCell(1).value = { text: item.title, hyperlink: `#'${item.name.replace(/'/g, "''")}'!A1` };
      row.getCell(1).font = { color: { argb: "FF2E6B47" }, underline: true };
      row.getCell(2).numFmt = '#,##0 "rows"';
    }
  }

  return wb;
}

// PDF

const PDF_MARGIN_X = 36;
const PDF_TOP = 66; // below the running header
const PDF_BOTTOM = 40; // above the footer

const INK: [number, number, number] = [17, 17, 17];
const MUTED: [number, number, number] = [110, 110, 110];
const ACCENT: [number, number, number] = [46, 107, 71];
const UP: [number, number, number] = [46, 125, 50];
const DOWN: [number, number, number] = [198, 40, 40];

/** The logo tile at the left of the PDF header (the mark is white, so it sits on the brand's dark green). */
const PDF_LOGO_TILE = 32;
const PDF_LOGO_FILL: [number, number, number] = [31, 42, 36];

/**
 * Renders the PDF (pages call `downloadReport`). `logo` is the
 * studio mark as a PNG data URL (`loadReportLogo()`); without it the header is text only.
 */
export async function buildReportPdf(report: ReportDocument, now: Date = new Date(), logo: string | null = null) {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;

  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const contentW = pageW - PDF_MARGIN_X * 2;
  const periodText = report.periodLabel ?? formatReportPeriod(report.period);
  const stamp = generatedStamp(now);
  let y = PDF_TOP;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageH - PDF_BOTTOM) {
      doc.addPage();
      y = PDF_TOP;
    }
  };

  // Meta block (page 1)
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  const meta: string[] = [`Period: ${periodText}`];
  if (report.comparedWith) meta.push(`Compared with: ${formatReportPeriod(report.comparedWith)}`);
  for (const f of report.filters ?? []) meta.push(`${f.label}: ${f.value}`);
  if (report.preparedBy) meta.push(`Prepared by: ${report.preparedBy}`);
  doc.setTextColor(...MUTED);
  const metaText = doc.splitTextToSize(meta.join("   ·   "), contentW);
  doc.text(metaText, PDF_MARGIN_X, y);
  y += metaText.length * 12 + 8;

  // KPI grid
  if (report.kpis?.length) {
    const perRow = Math.min(4, report.kpis.length);
    const gap = 10;
    const boxW = (contentW - gap * (perRow - 1)) / perRow;
    const boxH = 54;
    report.kpis.forEach((kpi, i) => {
      const col = i % perRow;
      if (col === 0) {
        if (i > 0) y += boxH + gap;
        ensureSpace(boxH);
      }
      const x = PDF_MARGIN_X + col * (boxW + gap);
      doc.setDrawColor(220, 220, 220);
      doc.setFillColor(248, 248, 246);
      doc.roundedRect(x, y, boxW, boxH, 4, 4, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(...MUTED);
      doc.text(kpi.label.toUpperCase(), x + 8, y + 13, { maxWidth: boxW - 16 });
      doc.setFontSize(14);
      doc.setTextColor(...INK);
      const type = kpi.type ?? (typeof kpi.value === "number" ? "int" : "text");
      doc.text(formatReportValue(kpi.value, type) || "—", x + 8, y + 32, { maxWidth: boxW - 16 });
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      const change = kpi.previous != null ? reportChangePct(toNumber(kpi.value), kpi.previous) : null;
      if (change != null) {
        doc.setTextColor(...(change > 0 ? UP : change < 0 ? DOWN : MUTED));
        doc.text(`${formatChangePct(change)} vs ${formatReportValue(kpi.previous, type)}`, x + 8, y + 45, { maxWidth: boxW - 16 });
      } else if (kpi.hint) {
        doc.setTextColor(...MUTED);
        doc.text(kpi.hint, x + 8, y + 45, { maxWidth: boxW - 16 });
      }
    });
    y += boxH + 18;
  }

  // Insights
  if (report.insights?.length) {
    ensureSpace(40);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(...INK);
    doc.text("Key insights", PDF_MARGIN_X, y);
    y += 14;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    for (const line of report.insights) {
      const wrapped = doc.splitTextToSize(line, contentW - 14);
      ensureSpace(wrapped.length * 12);
      doc.setTextColor(...ACCENT);
      doc.text("•", PDF_MARGIN_X, y);
      doc.setTextColor(...INK);
      doc.text(wrapped, PDF_MARGIN_X + 12, y);
      y += wrapped.length * 12 + 3;
    }
    y += 10;
  }

  // Tables
  for (const table of report.tables) {
    ensureSpace(70); // the title plus a few rows - never strand a title at the bottom
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(...INK);
    doc.text(table.title, PDF_MARGIN_X, y);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    const countText = `${ID_INT.format(table.rows.length)} ${table.rows.length === 1 ? "row" : "rows"}${table.note ? ` · ${table.note}` : ""}`;
    doc.text(countText, pageW - PDF_MARGIN_X, y, { align: "right" });
    y += 8;

    if (table.rows.length === 0) {
      y += 12;
      doc.setFontSize(9);
      doc.text(table.emptyText ?? "No data for this period.", PDF_MARGIN_X, y);
      y += 24;
      continue;
    }

    const cols = table.columns;
    const totals = computeTotals(table);
    const foot = totals
      ? [cols.map((c, i) => {
          if (c.total) return formatReportValue(totals[c.key], c.type);
          return i === cols.findIndex((x) => !x.total) ? "Total" : "";
        })]
      : undefined;

    const columnStyles: Record<number, { halign?: "left" | "right"; cellWidth?: "auto" | "wrap" | number }> = {};
    cols.forEach((c, i) => {
      if (isNumericColumn(c.type)) columnStyles[i] = { halign: "right", cellWidth: "wrap" };
      else if (c.type === "date" || c.type === "datetime" || c.type === "phone") columnStyles[i] = { cellWidth: "wrap" };
    });

    autoTable(doc, {
      head: [cols.map((c) => c.label)],
      body: table.rows.map((r) => cols.map((c) => formatReportValue(r[c.key], c.type))),
      foot,
      showFoot: "lastPage",
      startY: y,
      margin: { left: PDF_MARGIN_X, right: PDF_MARGIN_X, top: PDF_TOP, bottom: PDF_BOTTOM },
      theme: "striped",
      styles: { font: "helvetica", fontSize: 8, cellPadding: 4, overflow: "linebreak", textColor: INK },
      headStyles: { fillColor: [31, 42, 36], textColor: [255, 255, 255], fontStyle: "bold" },
      footStyles: { fillColor: [236, 236, 232], textColor: INK, fontStyle: "bold" },
      alternateRowStyles: { fillColor: [248, 248, 246] },
      columnStyles,
      didParseCell: (data) => {
        if ((data.section === "head" || data.section === "foot") && isNumericColumn(cols[data.column.index]?.type)) {
          data.cell.styles.halign = "right";
        }
      },
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 26;
  }

  // Running header and footer on every page
  const pages = doc.getNumberOfPages();
  const textX = logo ? PDF_MARGIN_X + PDF_LOGO_TILE + 10 : PDF_MARGIN_X;
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    if (logo) {
      const pad = 5;
      doc.setFillColor(...PDF_LOGO_FILL);
      doc.roundedRect(PDF_MARGIN_X, 17, PDF_LOGO_TILE, PDF_LOGO_TILE, 4, 4, "F");
      doc.addImage(logo, "PNG", PDF_MARGIN_X + pad, 17 + pad, PDF_LOGO_TILE - pad * 2, PDF_LOGO_TILE - pad * 2, "report-logo");
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...ACCENT);
    doc.text(REPORT_BRAND.toUpperCase(), textX, 28);
    doc.setFontSize(15);
    doc.setTextColor(...INK);
    doc.text(report.title, textX, 46);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    doc.text(periodText, pageW - PDF_MARGIN_X, 46, { align: "right" });
    doc.setDrawColor(210, 210, 210);
    doc.line(PDF_MARGIN_X, 54, pageW - PDF_MARGIN_X, 54);

    doc.setFontSize(7.5);
    doc.text(`Generated ${stamp}`, PDF_MARGIN_X, pageH - 20);
    doc.text(`Page ${i} of ${pages}`, pageW - PDF_MARGIN_X, pageH - 20, { align: "right" });
  }

  return doc;
}

// Download

export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function loadExcelJs(): Promise<ExcelModule> {
  const mod = await import("exceljs");
  return ((mod as unknown as { default?: ExcelModule }).default ?? mod) as ExcelModule;
}

let logoDataUrl: Promise<string | null> | null = null;

/** The studio mark as a data URL for the PDF header, read once; `null` if it cannot be read (the header stays text). */
export function loadReportLogo(): Promise<string | null> {
  logoDataUrl ??= (async () => {
    try {
      const { default: url } = await import("@/assets/report-logo.png");
      const blob = await (await fetch(url)).blob();
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
    } catch {
      logoDataUrl = null; // try again on the next download
      return null;
    }
  })();
  return logoDataUrl;
}

/** Builds the report in the chosen format and downloads it. `fileName` should come from `reportFileName()`. */
export async function downloadReport(input: ReportDocument, format: ReportFileFormat, fileName: string) {
  const name = fileName.toLowerCase().endsWith(`.${format}`) ? fileName : `${fileName}.${format}`;
  const report: ReportDocument = { ...input, preparedBy: input.preparedBy ?? signedInAuthor };
  if (format === "pdf") {
    const doc = await buildReportPdf(report, new Date(), await loadReportLogo());
    doc.save(name);
    return;
  }
  const ExcelJS = await loadExcelJs();
  const wb = buildReportWorkbook(ExcelJS, report);
  const buffer = await wb.xlsx.writeBuffer();
  saveBlob(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), name);
}
