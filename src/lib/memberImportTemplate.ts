// The Excel template for Import Legacy Members → Studio Sheet.
//
// Its headers are the studio's Google Form wording, so a filled-in template and a form export read
// the same way. Add a column here when the importer learns a new field.
//
// The workbook: "Members" first (the importer reads only the first sheet, so the admin fills that
// one), then "How to fill", "Example" (sample families, never imported) and a hidden "Lists" sheet
// that feeds the dropdowns.

import type * as ExcelJSTypes from "exceljs";
import { loadExcelJs, saveBlob } from "@/lib/reportExport";
import type { SheetField } from "@/lib/memberImportSheet";
import { MEDICAL_NONE, PROFILE_TEXT_MAX, programOptions, WEIGHT_KG_RANGE, HEIGHT_CM_RANGE } from "@/lib/memberProfileFields";

type ExcelModule = typeof ExcelJSTypes;
type ClassOption = { id: string; name: string };

type ColumnKind = "text" | "phone" | "date" | "number" | "whole" | "gender" | "belt" | "program";

export interface TemplateColumn {
  header: string;
  field: SheetField;
  /** What the "Required" column of the instructions says. */
  required: "Yes" | "Kids" | "No";
  help: string;
  kind: ColumnKind;
  width: number;
}

export const MEMBER_IMPORT_TEMPLATE_COLUMNS: TemplateColumn[] = [
  { header: "Joined Date (Timestamp)", field: "joined_at", required: "No", kind: "date", width: 16,
    help: "The date they started training (DD/MM/YYYY). Empty = the date chosen in the import window." },
  { header: "Email", field: "email", required: "Kids", kind: "text", width: 28,
    help: "Their sign-in email. For a kid, write the PARENT's email — that is how the kid is linked to the parent. An adult may leave it empty (a record without a sign-in)." },
  { header: "Full Name (for kids: write kid's name)", field: "full_name", required: "Yes", kind: "text", width: 28,
    help: "The person who trains. On a kid's row, the kid's name." },
  { header: "Parent/Guardian Name (if under 18; write \"N/A\" for adults)", field: "guardian_name", required: "Kids", kind: "text", width: 28,
    help: "Only for a kid whose parent has no row of their own — the parent's account is made from this name, the email and the phone." },
  { header: "Mobile Phone (WhatsApp) 62......", field: "phone", required: "No", kind: "phone", width: 20,
    help: "WhatsApp number, e.g. 6281234567890 or 081234567890. On a kid's row, the parent's number." },
  { header: "Date of Birth", field: "date_of_birth", required: "Kids", kind: "date", width: 14,
    help: "DD/MM/YYYY. Under 18 = a kid (added under the parent); 18 or older = their own account." },
  { header: "Gender", field: "gender", required: "No", kind: "gender", width: 10, help: "Male or Female." },
  { header: "Weight (kg)", field: "weight_kg", required: "No", kind: "number", width: 11,
    help: `A number between ${WEIGHT_KG_RANGE.min} and ${WEIGHT_KG_RANGE.max}, e.g. 67.5.` },
  { header: "Height (cm)", field: "height_cm", required: "No", kind: "number", width: 11,
    help: `A number between ${HEIGHT_CM_RANGE.min} and ${HEIGHT_CM_RANGE.max}, e.g. 172.` },
  { header: "Institution (school/workplace) you attend", field: "institution", required: "No", kind: "text", width: 24,
    help: `School or workplace, up to ${PROFILE_TEXT_MAX.institution} characters.` },
  { header: "Area of residence (eg. Kelapa Gading, Cempaka Putih, etc.)", field: "residence_area", required: "No", kind: "text", width: 22,
    help: `Area they live in. A known area (Kelapa Gading, Sunter, Bekasi, …) is matched to the list; anything else is kept as written.` },
  { header: "Previous Jiu Jitsu Academy/Gym (if any)", field: "previous_academy", required: "No", kind: "text", width: 22,
    help: "Leave empty (or write None) if they never trained elsewhere." },
  { header: "Belt Level", field: "belt_level", required: "No", kind: "belt", width: 15,
    help: "Pick from the list. No Experience = a first-timer on white. Kids under 16 use White, Grey, Yellow, Orange or Green; from 16, White, Blue, Purple, Brown or Black." },
  { header: "Belt Stripes", field: "belt_stripes", required: "No", kind: "whole", width: 11,
    help: "0 to 4. Empty = 0." },
  { header: "How did you hear about us? (google search/ instagram/ name of friend)", field: "referral_source", required: "No", kind: "text", width: 24,
    help: "Matched to a channel by its words: Instagram, TikTok, Google, Friend or family (teman, keluarga), Event, School or workplace. Anything else, such as a friend's name, is saved under Other with the answer kept." },
  { header: "Which class are you registering for?", field: "program", required: "No", kind: "program", width: 24,
    help: "Pick from the list — the classes in Class Manager, Visit (Drop-in) or Private Class." },
  { header: "Emergency Contact Name", field: "emergency_contact_name", required: "No", kind: "text", width: 22,
    help: "Up to 100 characters." },
  { header: "Emergency Contact Number", field: "emergency_contact_phone", required: "No", kind: "phone", width: 20,
    help: "Phone number of the emergency contact." },
  { header: "Medical Conditions / Allergies (if none, write \"None\")", field: "medical_notes", required: "No", kind: "text", width: 28,
    help: `Write ${MEDICAL_NONE} if there are none. Only admins and the person's coaches can read it.` },
  { header: "Anything we should know to help your child feel comfortable in class?", field: "support_notes", required: "No", kind: "text", width: 30,
    help: "Kids only — a confidential note for the coaches." },
];

/** Where the admin finds the import - one wording for the template and the marked file. */
export const IMPORT_MENU_PATH = "Members → Import Legacy Members → Studio Sheet";

const GENDER_OPTIONS = ["Male", "Female"];
const BELT_LEVEL_OPTIONS = ["No Experience", "White", "Grey", "Yellow", "Orange", "Green", "Blue", "Purple", "Brown", "Black"];

/** Rows the dropdowns and formats cover (header excluded). */
export const TEMPLATE_ROWS = 1000;
export const DATE_FMT = "dd/mm/yyyy";

const utcDate = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));

/** Sample families, in column order: an adult, a parent who trains + her kid, a kid whose parent does not train. */
export function exampleRows(classes: ReadonlyArray<ClassOption>): unknown[][] {
  const programs = programOptions(classes).map((o) => o.label);
  const pick = (re: RegExp, fallback: string) => classes.find((c) => re.test(c.name))?.name ?? fallback;
  const adultClass = pick(/all|adult|beginner/i, programs[0]);
  const kidsClass = pick(/kid|toddler|teen|girl/i, programs[0]);
  const byField = (values: Partial<Record<SheetField, unknown>>) =>
    MEMBER_IMPORT_TEMPLATE_COLUMNS.map((c) => values[c.field] ?? "");
  return [
    byField({
      joined_at: utcDate(2022, 1, 15), email: "budi@example.com", full_name: "Budi Santoso", guardian_name: "N/A",
      phone: "6281234567890", date_of_birth: utcDate(1995, 4, 12), gender: "Male", weight_kg: 72, height_cm: 175,
      institution: "PT Maju Jaya", residence_area: "Kelapa Gading", belt_level: "Blue", belt_stripes: 2,
      referral_source: "Instagram", program: adultClass, emergency_contact_name: "Rina Santoso",
      emergency_contact_phone: "6281298765432", medical_notes: MEDICAL_NONE,
    }),
    byField({
      joined_at: utcDate(2023, 6, 1), email: "siti@example.com", full_name: "Siti Aminah", guardian_name: "N/A",
      phone: "6281299998888", date_of_birth: utcDate(1990, 9, 3), gender: "Female", residence_area: "Cempaka Putih",
      previous_academy: "Jakarta BJJ", belt_level: "White", belt_stripes: 1, referral_source: "Google search",
      program: adultClass, emergency_contact_name: "Agus Pratama", emergency_contact_phone: "6281277776666",
      medical_notes: "Asthma",
    }),
    byField({
      joined_at: utcDate(2023, 6, 1), email: "siti@example.com", full_name: "Raka Pratama", guardian_name: "Siti Aminah",
      phone: "6281299998888", date_of_birth: utcDate(2016, 2, 20), gender: "Male", weight_kg: 28, height_cm: 128,
      institution: "SD Harapan", residence_area: "Cempaka Putih", belt_level: "No Experience",
      referral_source: "Siti Aminah", program: kidsClass, emergency_contact_name: "Siti Aminah",
      emergency_contact_phone: "6281299998888", medical_notes: MEDICAL_NONE,
      support_notes: "Shy at first — pair him with a familiar partner.",
    }),
    byField({
      joined_at: utcDate(2024, 3, 10), email: "andi.wijaya@example.com", full_name: "Nadia Putri", guardian_name: "Andi Wijaya",
      phone: "6281311112222", date_of_birth: utcDate(2018, 11, 5), gender: "Female", belt_level: "Grey", belt_stripes: 1,
      referral_source: "Friend", program: kidsClass, emergency_contact_name: "Andi Wijaya",
      emergency_contact_phone: "6281311112222", medical_notes: "Peanut allergy",
    }),
  ];
}

export const HEADER_FILL = "FF8CB097"; // the brand sage
export const REQUIRED_FILL = "FF5E7F68";

/** The template column for a field (its header, help, rules). */
export function templateColumnFor(field: SheetField): TemplateColumn | undefined {
  return MEMBER_IMPORT_TEMPLATE_COLUMNS.find((c) => c.field === field);
}

/** A header cell as the template draws it: sage, darker when required, with the help as a note. */
export function styleTemplateHeaderCell(cell: ExcelJSTypes.Cell, col: TemplateColumn, label = col.header) {
  cell.value = label;
  cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: col.required === "No" ? HEADER_FILL : REQUIRED_FILL } };
  cell.alignment = { vertical: "middle", wrapText: true };
  cell.note = `${col.required === "Yes" ? "Required. " : col.required === "Kids" ? "Required for kids. " : ""}${col.help}`;
}

function styleHeader(ws: ExcelJSTypes.Worksheet) {
  const row = ws.getRow(1);
  row.height = 48;
  MEMBER_IMPORT_TEMPLATE_COLUMNS.forEach((col, i) => styleTemplateHeaderCell(row.getCell(i + 1), col));
  ws.views = [{ state: "frozen", ySplit: 1 }];
}

export type ImportLists = { gender: string; belt: string; program: string };

/** The hidden "Lists" sheet the dropdowns read. */
export function addImportLists(wb: ExcelJSTypes.Workbook, classes: ReadonlyArray<ClassOption>): ImportLists {
  const listSheet = wb.addWorksheet("Lists", { state: "hidden" });
  const programs = programOptions(classes).map((o) => o.label);
  const fillList = (col: number, title: string, values: string[]) => {
    listSheet.getCell(1, col).value = title;
    values.forEach((v, i) => { listSheet.getCell(i + 2, col).value = v; });
    const letter = listSheet.getColumn(col).letter;
    return `Lists!$${letter}$2:$${letter}$${values.length + 1}`;
  };
  return {
    gender: fillList(1, "Gender", GENDER_OPTIONS),
    belt: fillList(2, "Belt Level", BELT_LEVEL_OPTIONS),
    program: fillList(3, "Which class", programs),
  };
}

/**
 * One column's format and dropdown / validation on rows 2…lastRow - the template's rules,
 * at any position (the marked file shifts the columns right).
 */
export function applyTemplateColumnRules(
  ws: ExcelJSTypes.Worksheet, columnNumber: number, col: TemplateColumn, lists: ImportLists, lastRow: number,
) {
  const column = ws.getColumn(columnNumber);
  const range = `${column.letter}2:${column.letter}${lastRow}`;
  const add = (v: ExcelJSTypes.DataValidation) =>
    (ws as unknown as { dataValidations: { add: (r: string, v: ExcelJSTypes.DataValidation) => void } }).dataValidations.add(range, v);
  const strict = { allowBlank: true, showErrorMessage: true, errorStyle: "stop", errorTitle: col.header };
  switch (col.kind) {
    case "phone":
      // Text, so Excel keeps the leading 0 / the full 62… number.
      column.numFmt = "@";
      break;
    case "date":
      column.numFmt = DATE_FMT;
      // A Date, not a number: exceljs reads a number here as JS milliseconds (1 = 1970).
      add({ type: "date", operator: "greaterThan", formulae: [utcDate(1900, 1, 1)], ...strict, error: "Enter a date (DD/MM/YYYY)." });
      break;
    case "number": {
      const range_ = col.field === "weight_kg" ? WEIGHT_KG_RANGE : HEIGHT_CM_RANGE;
      add({ type: "decimal", operator: "between", formulae: [range_.min, range_.max], ...strict, error: `Enter a number between ${range_.min} and ${range_.max}.` });
      break;
    }
    case "whole":
      add({ type: "whole", operator: "between", formulae: [0, 4], ...strict, error: "Enter 0, 1, 2, 3 or 4." });
      break;
    case "gender":
      add({ type: "list", formulae: [lists.gender], ...strict, error: "Choose Male or Female." });
      break;
    case "belt":
      add({ type: "list", formulae: [lists.belt], ...strict, error: "Choose a belt level from the list." });
      break;
    case "program":
      add({ type: "list", formulae: [lists.program], ...strict, error: "Choose a class from the list." });
      break;
    default:
      column.numFmt = "@";
  }
}

/** Column widths, formats and dropdowns on rows 2…TEMPLATE_ROWS+1. */
function shapeColumns(ws: ExcelJSTypes.Worksheet, lists: ImportLists) {
  MEMBER_IMPORT_TEMPLATE_COLUMNS.forEach((col, i) => {
    ws.getColumn(i + 1).width = col.width;
    applyTemplateColumnRules(ws, i + 1, col, lists, TEMPLATE_ROWS + 1);
  });
}

/** The template workbook. `classes` = the live class list (useClasses), for the class dropdown. */
export function buildMemberImportTemplate(ExcelJS: ExcelModule, classes: ReadonlyArray<ClassOption>): ExcelJSTypes.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Credence Jiu Jitsu";
  wb.created = new Date();

  const members = wb.addWorksheet("Members");
  const howTo = wb.addWorksheet("How to fill");
  const example = wb.addWorksheet("Example");
  // Lists (the dropdowns read these ranges)
  const lists = addImportLists(wb, classes);

  // Members: header only, ready to fill
  styleHeader(members);
  shapeColumns(members, lists);

  // Example: the same layout with sample families
  styleHeader(example);
  shapeColumns(example, lists);
  exampleRows(classes).forEach((values, r) => {
    values.forEach((v, c) => { if (v !== "") example.getCell(r + 2, c + 1).value = v as ExcelJSTypes.CellValue; });
  });

  // How to fill
  howTo.columns = [
    { header: "Column", key: "header", width: 44 },
    { header: "Required", key: "required", width: 16 },
    { header: "What to write", key: "help", width: 90 },
  ];
  howTo.getRow(1).font = { bold: true };
  const intro = [
    "Fill in the Members sheet — one row per person who trains. Keep the header row exactly as it is; do not rename, add or remove columns.",
    "Kids under 18: write the kid's name and the PARENT's email. A parent who trains has a row of their own with the same email; a parent who does not train is made from the Parent/Guardian Name column.",
    `Then open ${IMPORT_MENU_PATH} in the admin panel and upload this file (.xlsx). The Example sheet is never imported.`,
  ];
  MEMBER_IMPORT_TEMPLATE_COLUMNS.forEach((c) => howTo.addRow({
    header: c.header,
    required: c.required === "Yes" ? "Yes" : c.required === "Kids" ? "For kids" : "No",
    help: c.help,
  }));
  howTo.addRow({});
  intro.forEach((line) => howTo.addRow({ header: line }));
  howTo.eachRow((row) => { row.alignment = { vertical: "top", wrapText: true }; });

  return wb;
}

export const MEMBER_IMPORT_TEMPLATE_FILE = "credence-member-import-template.xlsx";

export async function downloadMemberImportTemplate(classes: ReadonlyArray<ClassOption>) {
  const ExcelJS = await loadExcelJs();
  const buffer = await buildMemberImportTemplate(ExcelJS, classes).xlsx.writeBuffer();
  saveBlob(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), MEMBER_IMPORT_TEMPLATE_FILE);
}
