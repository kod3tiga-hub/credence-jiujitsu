// The "marked file" for Import Legacy Members → Studio Sheet.
//
// When an uploaded sheet has mistakes, the admin can download a copy of it with every mistake
// marked. It is built in the browser only when the admin asks for it and handed straight to the
// download - nothing is uploaded or stored.
//
// The workbook:
//  - "Marked file": the uploaded rows with Line · Import result · Full Name (in front, so names
//    stay on screen) · What to fix · Will be saved as, then every other column as uploaded.
//    Marked cells are coloured with a note; the template's dropdowns, date / number rules and
//    header notes are kept, so the admin fixes it like the template and uploads it again - the
//    import ignores the review columns (REVIEW_COLUMNS) and reads the moved Full Name by its header.
//  - "Mistakes": one row per mark, linked to its cell.
//  - "Summary": counts that add up, the colours, how to fix and re-upload.
//  - "Lists": hidden, feeds the dropdowns (as in the template).

import type * as ExcelJSTypes from "exceljs";
import { loadExcelJs, saveBlob } from "@/lib/reportExport";
import {
  columnForIssue, countLines, describeTotals, parseSheetDate,
  type CellIssue, type SheetColumn, type SheetField, type SheetLineResult, type SheetRow,
} from "@/lib/memberImportSheet";
import {
  addImportLists, applyTemplateColumnRules, DATE_FMT, HEADER_FILL, IMPORT_MENU_PATH, styleTemplateHeaderCell, templateColumnFor,
} from "@/lib/memberImportTemplate";

type ExcelModule = typeof ExcelJSTypes;

/** The columns added in front of the uploaded sheet; the import ignores them all. */
export const REVIEW_COLUMNS = ["Line", "Import result", "What to fix", "Will be saved as"] as const;

/** Rows past the last one that still get the dropdowns, so a row can be added. */
const SPARE_ROWS = 200;

export interface ImportReviewInput {
  fileName: string;
  /** The uploaded sheet's header, every column (rowsFromTable().header). */
  header: string[];
  /** The columns the importer reads (rowsFromTable().columns). */
  columns: SheetColumn[];
  rows: SheetRow[];
  /** What became of each line (buildFamilies().lines); a line not in it was skipped by the admin. */
  results: ReadonlyMap<number, SheetLineResult>;
  /** importTotals(families). */
  totals: { members: number; kids: number; parents: number };
  /** For the class dropdown (the live class list). */
  classes: ReadonlyArray<{ id: string; name: string }>;
  /** Whether the rows were checked against the members already in the system. */
  checkedExisting: boolean;
  checkedAt: Date;
}

/** A field with no column in the sheet (a mark that could not go on a cell). */
const FIELD_LABELS: Record<SheetField, string> = {
  email: "Email", full_name: "Full Name", phone: "Mobile Phone", date_of_birth: "Date of Birth", gender: "Gender",
  weight_kg: "Weight", height_cm: "Height", institution: "Institution", residence_area: "Area of residence",
  previous_academy: "Previous Academy", belt_level: "Belt Level", belt_stripes: "Belt Stripes",
  referral_source: "How did you hear about us", program: "Which class", emergency_contact_name: "Emergency Contact Name",
  emergency_contact_phone: "Emergency Contact Number", medical_notes: "Medical Conditions", guardian_name: "Parent/Guardian Name",
  support_notes: "Comfort note", joined_at: "Joined Date",
};

const COLOR = {
  white: "FFFFFFFF",
  headerLead: "FF3F3F46",
  errorFill: "FFFDE2E1", errorText: "FF9B1C1C", errorBorder: "FFDC2626",
  warnFill: "FFFEF3C7", warnText: "FF92400E", warnBorder: "FFF59E0B",
  noteFill: "FFF1F1F4", noteText: "FF52525B", noteBorder: "FFA1A1AA",
  okFill: "FFE7F3EA", okText: "FF1F5130",
  alreadyFill: "FFE0ECFF", alreadyText: "FF1E3A8A",
  skipFill: "FFF1F1F1", skipText: "FF6B6B6B",
  link: "FF1D4ED8",
} as const;

const LEVEL = {
  error: { fill: COLOR.errorFill, text: COLOR.errorText, border: COLOR.errorBorder, mark: "✖", word: "Mistake — row left out" },
  warning: { fill: COLOR.warnFill, text: COLOR.warnText, border: COLOR.warnBorder, mark: "⚠", word: "Fixed automatically" },
  note: { fill: COLOR.noteFill, text: COLOR.noteText, border: COLOR.noteBorder, mark: "•", word: "Note — check it" },
} as const;
const LEVEL_ORDER: Record<CellIssue["level"], number> = { error: 0, warning: 1, note: 2 };

const fill = (argb: string): ExcelJSTypes.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const box = (argb: string): Partial<ExcelJSTypes.Borders> => {
  const side = { style: "thin" as const, color: { argb } };
  return { top: side, left: side, bottom: side, right: side };
};

/** The Import result column: Ready, Left out, Already imported, Skipped. */
export function importResultLabel(result: SheetLineResult | undefined): string {
  if (!result) return "Skipped by the admin";
  if (result.status === "left_out") return "Left out — not imported";
  if (result.status === "already") return "Already imported — skipped";
  return result.issues.some((i) => i.level === "warning") ? "Ready · fixed automatically" : "Ready";
}

const NUMBER_FIELDS = new Set<SheetField>(["weight_kg", "height_cm", "belt_stripes"]);
const DATE_FIELDS = new Set<SheetField>(["date_of_birth", "joined_at"]);
const PHONE_FIELDS = new Set<SheetField>(["phone", "emergency_contact_phone"]);
const NUMERIC = /^\s*-?\d+(?:[.,]\d+)?\s*$/;

/** A cell as the template would hold it: a real date, a number, or text (phones stay text). */
function typedValue(text: string, field: SheetField | null): ExcelJSTypes.CellValue {
  if (!text) return null;
  if (field && DATE_FIELDS.has(field)) {
    const ymd = parseSheetDate(text);
    if (ymd) {
      const [y, m, d] = ymd.split("-").map(Number);
      return new Date(Date.UTC(y, m - 1, d));
    }
  }
  if (field && NUMBER_FIELDS.has(field) && NUMERIC.test(text)) return Number(text.replace(",", "."));
  return text;
}

/** The marked workbook. Pure apart from the exceljs module it is given. */
export function buildImportReviewWorkbook(ExcelJS: ExcelModule, input: ImportReviewInput): ExcelJSTypes.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Credence Jiu Jitsu";
  wb.created = input.checkedAt;

  const marked = wb.addWorksheet("Marked file");
  const mistakes = wb.addWorksheet("Mistakes");
  const summary = wb.addWorksheet("Summary");
  const lists = addImportLists(wb, input.classes);

  const width = Math.max(input.header.length, ...input.rows.map((r) => r.cells.length));
  const fieldAt = new Map(input.columns.map((c) => [c.index, c.field]));
  const headerLabel = (index: number) => input.header[index] || `Column ${index + 1}`;

  // Layout: Line, Import result, [Full Name], What to fix, Will be saved as, then the rest.
  const nameIndex = input.columns.find((c) => c.field === "full_name")?.index ?? null;
  type Slot = { kind: "line" | "result" | "fix" | "saved" } | { kind: "sheet"; index: number };
  const slots: Slot[] = [
    { kind: "line" }, { kind: "result" },
    ...(nameIndex !== null ? [{ kind: "sheet" as const, index: nameIndex }] : []),
    { kind: "fix" }, { kind: "saved" },
    ...Array.from({ length: width }, (_, i) => i).filter((i) => i !== nameIndex).map((index) => ({ kind: "sheet" as const, index })),
  ];
  const frozen = nameIndex !== null ? 3 : 2;
  /** Excel column number (1-based) of each uploaded column. */
  const colOf = new Map<number, number>();
  slots.forEach((s, i) => { if (s.kind === "sheet") colOf.set(s.index, i + 1); });
  const lastRow = input.rows.length + 1 + SPARE_ROWS;

  // Header
  const head = marked.getRow(1);
  head.height = 48;
  const LEAD_HEADERS: Record<string, [string, string]> = {
    line: ["Line", "The row number in the file you uploaded."],
    result: ["Import result", "Ready, Left out (fix the red cells), Already imported (skipped) or Skipped by the admin."],
    fix: ["What to fix", "Every mark on this row: ✖ a mistake, ⚠ fixed automatically, • a note to check (it does not stop the row by itself)."],
    saved: ["Will be saved as", "What the import saves for this row — read it to check the row means what you intended."],
  };
  slots.forEach((slot, i) => {
    const cell = head.getCell(i + 1);
    if (slot.kind === "sheet") {
      const field = fieldAt.get(slot.index);
      const col = field ? templateColumnFor(field) : undefined;
      if (col) styleTemplateHeaderCell(cell, col, headerLabel(slot.index));
      else {
        cell.value = input.header[slot.index] ?? "";
        cell.font = { bold: true, color: { argb: COLOR.white } };
        cell.fill = fill(HEADER_FILL);
        cell.alignment = { vertical: "middle", wrapText: true };
      }
      if (col) applyTemplateColumnRules(marked, i + 1, col, lists, lastRow);
      marked.getColumn(i + 1).width = col?.width ?? 18;
    } else {
      const [label, note] = LEAD_HEADERS[slot.kind];
      cell.value = label;
      cell.note = note;
      cell.font = { bold: true, color: { argb: COLOR.white } };
      cell.fill = fill(COLOR.headerLead);
      cell.alignment = { vertical: "middle", wrapText: true };
    }
  });
  const leadWidth = { line: 6, result: 20, fix: 44, saved: 44 } as const;
  slots.forEach((slot, i) => { if (slot.kind !== "sheet") marked.getColumn(i + 1).width = leadWidth[slot.kind]; });
  if (nameIndex !== null) marked.getColumn(3).width = 24;

  type MistakeRow = { line: number; name: string; column: string; position: number; value: string; issue: CellIssue; ref: string | null };
  const mistakeRows: MistakeRow[] = [];

  // Rows
  input.rows.forEach((row, i) => {
    const excelRow = marked.getRow(i + 2);
    const result = input.results.get(row.line);

    for (let c = 0; c < width; c++) {
      const field = fieldAt.get(c) ?? null;
      const cell = excelRow.getCell(colOf.get(c)!);
      cell.value = typedValue(row.cells[c] ?? "", field);
      if (cell.value instanceof Date) cell.numFmt = DATE_FMT;
      else if (field && PHONE_FIELDS.has(field)) cell.numFmt = "@";
    }

    // Marks: on their cell, and listed in What to fix - column order, mistakes first.
    const placed = (result?.issues ?? []).map((issue) => {
      const index = columnForIssue(row, input.columns, issue.field);
      return { issue, index, position: index === null ? Number.MAX_SAFE_INTEGER : colOf.get(index)! };
    }).sort((a, b) => LEVEL_ORDER[a.issue.level] - LEVEL_ORDER[b.issue.level] || a.position - b.position);

    const fixLines: string[] = [];
    for (const { issue, index, position } of placed) {
      const style = LEVEL[issue.level];
      const label = index === null ? FIELD_LABELS[issue.field] : headerLabel(index);
      fixLines.push(`${style.mark} ${label}: ${issue.message}`);
      let ref: string | null = null;
      if (index !== null) {
        const cell = excelRow.getCell(colOf.get(index)!);
        ref = cell.address;
        // The first (worst) mark on a cell sets its colour; every mark goes in its note.
        if (!cell.note) {
          cell.fill = fill(style.fill);
          cell.font = { color: { argb: style.text }, bold: issue.level === "error" };
          cell.border = box(style.border);
        }
        const previous = typeof cell.note === "string" ? `${cell.note}\n` : "";
        cell.note = `${previous}${style.mark} ${style.word}: ${issue.message}`;
      }
      mistakeRows.push({
        line: row.line, name: result?.name ?? "", column: label, position,
        value: index === null ? "" : row.cells[index] ?? "", issue, ref,
      });
    }

    const lineCell = excelRow.getCell(1);
    lineCell.value = row.line;
    const resultCell = excelRow.getCell(2);
    resultCell.value = importResultLabel(result);
    const fixCell = excelRow.getCell(frozen + 1);
    fixCell.value = fixLines.join("\n") || null;
    const savedCell = excelRow.getCell(frozen + 2);
    savedCell.value = result ? result.savedAs.join("\n") || null : "Not imported — you skipped this row in the import window";

    const tone = !result ? { fill: COLOR.skipFill, text: COLOR.skipText }
      : result.status === "left_out" ? { fill: COLOR.errorFill, text: COLOR.errorText }
        : result.status === "already" ? { fill: COLOR.alreadyFill, text: COLOR.alreadyText }
          : result.issues.some((x) => x.level === "warning") ? { fill: COLOR.warnFill, text: COLOR.warnText }
            : { fill: COLOR.okFill, text: COLOR.okText };
    for (const cell of [lineCell, resultCell, fixCell, savedCell]) {
      cell.fill = fill(tone.fill);
      cell.font = { color: { argb: tone.text }, bold: cell === resultCell, italic: !result };
    }
    excelRow.alignment = { vertical: "top", wrapText: true };
    lineCell.alignment = { horizontal: "center", vertical: "top" };
  });

  marked.views = [{ state: "frozen", xSplit: frozen, ySplit: 1 }];
  marked.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: slots.length } };

  // Mistakes: one row per mark, by line, mistakes first, in column order
  mistakes.columns = [
    { header: "Line", key: "line", width: 7 },
    { header: "Name", key: "name", width: 30 },
    { header: "Column", key: "column", width: 34 },
    { header: "Value in the file", key: "value", width: 26 },
    { header: "Result", key: "result", width: 30 },
    { header: "What is wrong", key: "message", width: 80 },
  ];
  mistakeRows.sort((a, b) => a.line - b.line || LEVEL_ORDER[a.issue.level] - LEVEL_ORDER[b.issue.level] || a.position - b.position);
  for (const m of mistakeRows) {
    const style = LEVEL[m.issue.level];
    const row = mistakes.addRow({
      line: m.line,
      name: m.name,
      column: m.ref ? { text: m.column, hyperlink: `#'Marked file'!${m.ref}` } : m.column,
      value: m.value,
      result: style.word,
      message: m.issue.message,
    });
    row.getCell("result").fill = fill(style.fill);
    row.getCell("result").font = { bold: true, color: { argb: style.text } };
    if (m.ref) row.getCell("column").font = { color: { argb: COLOR.link }, underline: true };
    row.alignment = { vertical: "top", wrapText: true };
  }
  if (mistakeRows.length === 0) mistakes.addRow({ name: "No mistakes — every row can be imported as it is." });
  const mHead = mistakes.getRow(1);
  mHead.font = { bold: true, color: { argb: COLOR.white } };
  mHead.fill = fill(COLOR.headerLead);
  mistakes.views = [{ state: "frozen", ySplit: 1 }];
  mistakes.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 6 } };

  // Summary
  const counts = countLines(input.results.values(), input.rows.filter((r) => !input.results.has(r.line)).length);
  const importable = counts.ready + counts.fixed;
  const checkedAt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  }).format(input.checkedAt);
  summary.columns = [{ key: "a", width: 36 }, { key: "b", width: 16 }, { key: "c", width: 90 }];
  const rowsOf = (n: number) => `${n} ${n === 1 ? "row" : "rows"}`;
  const lines: [string, string | number, string][] = [
    ["Import check", input.fileName, ""],
    ["Checked at", `${checkedAt} WIB`, ""],
    ["Checked against members already in the system", input.checkedExisting ? "Yes" : "No",
      input.checkedExisting ? "" : "They could not be read — a row imported before may show as Ready. The import itself still refuses it."],
    ["", "", ""],
    ["Rows in the file", input.rows.length, ""],
    ["Ready to import", counts.ready, ""],
    ["Fixed automatically (still imported)", counts.fixed, "Only changes that lose nothing — an empty Joined Date takes the date chosen in the import window."],
    ["Left out (fix and upload again)", counts.leftOut, "Rows with a red cell. Nothing from them is imported."],
    ["Already imported — skipped", counts.already, "Rows already in the system (same email and name, or the same parent's email and kid name). Not imported again."],
    ["Skipped by the admin", counts.skipped, "Rows someone clicked Skip on in the import window. Not imported."],
    ["", "", ""],
    ["Would be imported", `${rowsOf(importable)} →`, describeTotals(input.totals)],
    ["", "", ""],
    ["Red cell", "", "A mistake. That row is not imported until it is fixed."],
    ["Amber cell", "", "Fixed automatically, losing nothing. The row is imported."],
    ["Grey cell", "", "A note to check. It does not stop the row by itself — e.g. the belt is checked once the date of birth is fixed, or a member already in the system has a different joined date there. Every cell a fix depends on is marked red at once, so fixing the red cells does not uncover a new mistake."],
    ["Notes", "", "Hover over a marked cell, or read What to fix. Will be saved as says what the import will store."],
    ["", "", ""],
    ["How to fix", "", `Correct the red cells on the Marked file sheet (the dropdowns work as in the template), save, and upload this same file again in ${IMPORT_MENU_PATH}. The Line, Import result, What to fix and Will be saved as columns are ignored, and Full Name may stay where it is.`],
    ["Uploading again is safe", "", "Rows that were already imported are recognised and skipped — they are not added twice. Changes made to those rows are not applied: edit that member in the admin panel instead."],
  ];
  lines.forEach(([a, b, c]) => summary.addRow({ a, b, c }));
  summary.getRow(1).font = { bold: true, size: 14 };
  for (const [r, style] of [[14, LEVEL.error], [15, LEVEL.warning], [16, LEVEL.note]] as const) {
    summary.getCell(`A${r}`).fill = fill(style.fill);
    summary.getCell(`A${r}`).font = { bold: true, color: { argb: style.text } };
  }
  summary.eachRow((row) => { row.alignment = { vertical: "top", wrapText: true }; });
  for (const r of [5, 6, 7, 8, 9, 10, 12, 19, 20]) summary.getCell(`A${r}`).font = { bold: true };
  summary.getColumn("b").alignment = { horizontal: "left", vertical: "top" };

  return wb;
}

/** "studio sheet.xlsx" → "studio sheet-checked-2026-10-07.xlsx". */
export function importReviewFileName(uploaded: string, checkedOn: string): string {
  // A marked file uploaded again keeps one "-checked-<date>", not a chain of them.
  const base = uploaded.replace(/\.(xlsx|csv)$/i, "").replace(/-checked-\d{4}-\d{2}-\d{2}$/, "").trim() || "member-import";
  return `${base}-checked-${checkedOn}.xlsx`;
}

/**
 * Builds the marked file and downloads it. Nothing is kept: the workbook lives only for
 * this call and the download link is released straight after (saveBlob).
 */
export async function downloadImportReview(input: ImportReviewInput, checkedOn: string) {
  const ExcelJS = await loadExcelJs();
  const buffer = await buildImportReviewWorkbook(ExcelJS, input).xlsx.writeBuffer();
  saveBlob(
    new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    importReviewFileName(input.fileName, checkedOn),
  );
}
