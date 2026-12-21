import { loadExcelJs } from "@/lib/reportExport";
import { FailureWithCause } from "@/lib/failureMessage";

/** What staff read when exceljs cannot open the file. */
export const UNREADABLE_SHEET = "This file couldn't be read as a spreadsheet. Open it in Excel, save it again as .xlsx, then choose it again.";

/**
 * An uploaded spreadsheet → a table of cell values (the first sheet; the first row is the
 * header). .xlsx through exceljs (the chunk report exports already load on demand), .csv
 * through a small RFC-4180 tokenizer. Excel date cells stay `Date`s; the rest are text or
 * numbers - memberImportSheet.ts reads them.
 */
export async function readSheetFile(file: File): Promise<unknown[][]> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv") || file.type === "text/csv") return tokenizeCsv(await file.text());
  if (!name.endsWith(".xlsx")) throw new Error("Upload an Excel (.xlsx) or CSV file.");

  const ExcelJS = await loadExcelJs();
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(asXlsxInput(await stripCellNotes(new Uint8Array(await file.arrayBuffer()))));
  } catch (error) {
    // exceljs's own text ("Cannot read properties of undefined…") means nothing to staff.
    throw new FailureWithCause(UNREADABLE_SHEET, error);
  }
  const sheet = workbook.worksheets[0];
  if (!sheet) return [];
  const table: unknown[][] = [];
  const width = sheet.columnCount;
  sheet.eachRow({ includeEmpty: true }, (row) => {
    const cells: unknown[] = [];
    for (let c = 1; c <= width; c++) cells.push(cellValue(row.getCell(c).value));
    table.push(cells);
  });
  return table;
}

/** exceljs types `load()`'s input as its own `Buffer`, which no longer fits plain bytes since
 *  TypeScript 5.9; at run time it reads a Uint8Array as is. */
export type XlsxInput = Parameters<import("exceljs").Xlsx["load"]>[0];
export const asXlsxInput = (bytes: Uint8Array) => bytes as unknown as XlsxInput;

const NOTE_RELATIONSHIP = /<Relationship\b[^>]*\/relationships\/(comments|vmlDrawing)"[^>]*\/>/g;

/**
 * An .xlsx with each worksheet's links to its cell notes (comments + their VML drawing) removed.
 * The import template carries a note on every header cell, and an editor that re-saves it (Excel
 * for the web and others) stores the notes under paths exceljs 4.4 cannot follow -
 * `/xl/comments/comment1.xml`, `/xl/drawings/commentsDrawing1.vml` - so its loader crashes with
 * "Cannot read properties of undefined (reading 'comments')". Only cell values are imported, so the
 * notes are simply dropped. A file with no such link is returned as it was.
 */
export async function stripCellNotes(data: Uint8Array): Promise<Uint8Array> {
  const { unzipSync, zipSync, strFromU8, strToU8 } = await import("fflate");
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data);
  } catch {
    return data; // Not a zip - let exceljs report it.
  }
  let changed = false;
  for (const name of Object.keys(files)) {
    if (!/^xl\/worksheets\/_rels\/[^/]+\.rels$/.test(name)) continue;
    const xml = strFromU8(files[name]);
    const stripped = xml.replace(NOTE_RELATIONSHIP, "");
    if (stripped !== xml) {
      files[name] = strToU8(stripped);
      changed = true;
    }
  }
  return changed ? zipSync(files) : data;
}

/** exceljs cell values: rich text, hyperlinks and formulas carry their text/result inside. */
function cellValue(v: unknown): unknown {
  if (v == null) return "";
  if (v instanceof Date || typeof v === "number" || typeof v === "string" || typeof v === "boolean") return v;
  if (typeof v === "object") {
    const o = v as { richText?: { text: string }[]; text?: unknown; result?: unknown; hyperlink?: string };
    if (Array.isArray(o.richText)) return o.richText.map((r) => r.text).join("");
    if (o.result !== undefined) return cellValue(o.result);
    if (o.text !== undefined) return cellValue(o.text);
    if (o.hyperlink) return String(o.hyperlink).replace(/^mailto:/i, "");
  }
  return String(v);
}

/** Quoted fields, escaped quotes, CR/LF. */
export function tokenizeCsv(text: string): string[][] {
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field); field = "";
    } else if (ch === "\r") {
      // \n ends the row
    } else if (ch === "\n") {
      row.push(field); field = ""; rows.push(row); row = [];
    } else {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}
