import type { ReportColumn, ReportKpi, ReportTable } from "@/lib/reportExport";
import type { FollowUpRow, RenewalStats } from "./memberFollowUp";
import type { MemberTableRow } from "./membersReportSelectors";
import type { BreakdownSummary } from "./memberBreakdown";
import type { ProgramRow } from "./programInterest";
import type { GiSizeSummary } from "@/lib/giSizing";

// Tables

export const memberDirectoryTable = (rows: MemberTableRow[], phoneOf: (id: string) => string | null): ReportTable => ({
  title: "Members",
  note: "check-ins counted in the selected period",
  columns: [
    { key: "name", label: "Member" },
    { key: "type", label: "Type" },
    { key: "phone", label: "Phone", type: "phone" },
    { key: "email", label: "Email" },
    { key: "belt", label: "Belt" },
    { key: "status", label: "Membership" },
    { key: "plan", label: "Package" },
    { key: "joined", label: "Member since", type: "date" },
    { key: "endDate", label: "Active until", type: "date" },
    { key: "attendance", label: "Check-ins", type: "int", total: "sum" },
    { key: "lastPaid", label: "Last payment", type: "date" },
    { key: "lastAmount", label: "Last amount", type: "idr" },
  ],
  rows: rows.map((r) => ({
    name: r.name,
    type: r.memberType === "child" ? "Child" : "Adult",
    phone: phoneOf(r.id),
    email: r.email,
    belt: r.beltLabel,
    status: r.statusLabel,
    plan: r.planName,
    joined: r.joinedDate,
    endDate: r.endDate,
    attendance: r.attendance,
    lastPaid: r.lastPaymentDate,
    lastAmount: r.lastPaymentAmount,
  })),
});

type SimpleMemberRow = {
  name: string;
  email: string | null;
  phone: string | null;
  guardianName?: string | null;
  belt: string;
};

const contactColumns: ReportColumn[] = [
  { key: "name", label: "Member" },
  { key: "contact", label: "Contact person" },
  { key: "phone", label: "Phone", type: "phone" },
  { key: "email", label: "Email" },
  { key: "belt", label: "Belt" },
];
const contact = (r: SimpleMemberRow) => ({
  name: r.name,
  contact: r.guardianName ? `${r.guardianName} (guardian)` : "",
  phone: r.phone,
  email: r.email,
  belt: r.belt,
});

export const newMembersTable = (
  rows: (SimpleMemberRow & { joinedDate: string | null; latestStatus: string; endDate: string | null })[],
): ReportTable => ({
  title: "New Members",
  note: "joined in the selected period",
  emptyText: "Nobody joined in this period.",
  columns: [
    ...contactColumns,
    { key: "joined", label: "Member since", type: "date" },
    { key: "status", label: "Membership" },
    { key: "endDate", label: "Active until", type: "date" },
  ],
  rows: rows.map((r) => ({ ...contact(r), joined: r.joinedDate, status: r.latestStatus, endDate: r.endDate })),
});

export const endingSoonTable = (
  rows: (SimpleMemberRow & { endDate: string; daysLeft: number })[],
  windowDays: number | null,
  /** The period when it is not a window (from Ask): "Oct 01, 2026 - Oct 31, 2026". */
  rangeLabel = "",
): ReportTable => ({
  title: "Ending Soon",
  note: windowDays
    ? `active memberships ending in the next ${windowDays} days — offer a renewal`
    : `memberships ending ${rangeLabel} — offer a renewal`,
  emptyText: windowDays ? `No memberships end in the next ${windowDays} days.` : `No memberships end ${rangeLabel}.`,
  columns: [
    ...contactColumns,
    { key: "endDate", label: "Ends on", type: "date" },
    { key: "daysLeft", label: "Days left", type: "int" },
  ],
  rows: rows.map((r) => ({ ...contact(r), endDate: r.endDate, daysLeft: r.daysLeft })),
});

export const inactiveTable = (
  rows: (SimpleMemberRow & { endDate: string | null; statusLabel: string; inactiveSinceDays: number | null })[],
): ReportTable => ({
  title: "Inactive or Expired",
  emptyText: "Every member has an active membership.",
  columns: [
    ...contactColumns,
    { key: "status", label: "Membership" },
    { key: "endDate", label: "Last end date", type: "date" },
    { key: "days", label: "Days since", type: "int" },
  ],
  rows: rows.map((r) => ({ ...contact(r), status: r.statusLabel, endDate: r.endDate, days: r.inactiveSinceDays })),
});

export const growthTable = (rows: { period: string; cumulativeAllTime: number; activeMembers: number }[]): ReportTable => ({
  title: "Member Growth",
  columns: [
    { key: "period", label: "Period" },
    { key: "cumulativeAllTime", label: "Members joined (total)", type: "int" },
    { key: "activeMembers", label: "Members with a membership", type: "int" },
  ],
  rows,
});

export const beltTable = (rows: { name: string; value: number }[]): ReportTable => ({
  title: "Belts",
  note: "all members",
  columns: [
    { key: "name", label: "Belt" },
    { key: "value", label: "Members", type: "int", total: "sum" },
  ],
  rows: rows.filter((r) => r.value > 0),
});

/** A registration-answer breakdown (memberBreakdown.ts): one row per group, totals summed. */
export const breakdownTable = (summary: BreakdownSummary, opts: { title: string; columnLabel: string; scopeNote: string }): ReportTable => {
  const withPrevious = summary.total.previous != null;
  return {
    title: opts.title,
    note: `${opts.scopeNote} — paid = at least one accepted payment, active = a usable membership today`,
    emptyText: "No members in this scope.",
    columns: [
      { key: "label", label: opts.columnLabel },
      { key: "members", label: "Members", type: "int", total: "sum" },
      ...(withPrevious ? [{ key: "previous", label: "Previous period", type: "int", total: "sum" } as ReportColumn] : []),
      { key: "share", label: "Share", type: "pct" },
      { key: "paid", label: "Paid", type: "int", total: "sum" },
      { key: "paidRate", label: "Paid %", type: "pct" },
      { key: "activeNow", label: "Active now", type: "int", total: "sum" },
      { key: "activeRate", label: "Active %", type: "pct" },
      { key: "revenue", label: "Paid to date", type: "idr", total: "sum" },
    ],
    rows: summary.rows.map((r) => ({ ...r })),
  };
};

/** SIGNED UP FOR vs TRAINS IN (programInterest.ts). */
export const programInterestTable = (rows: ProgramRow[]): ReportTable => ({
  title: "Signed Up For vs Trains In",
  note: "all members — the class chosen at registration against the classes they book (all time, cancelled excluded)",
  emptyText: "No members yet.",
  columns: [
    { key: "label", label: "Registered for" },
    { key: "members", label: "Members", type: "int", total: "sum" },
    { key: "bookedAny", label: "Booked a class", type: "int", total: "sum" },
    { key: "bookedAnyRate", label: "Booked a class %", type: "pct" },
    { key: "bookedChosen", label: "Booked that class", type: "int" },
    { key: "bookedChosenRate", label: "Booked that class %", type: "pct" },
    { key: "mostlyIn", label: "Mostly trains in" },
  ],
  rows: rows.map((r) => ({
    ...r,
    mostlyIn: !r.mostlyIn ? "" : r.mostlyIn.classId === r.key ? "The same class" : `${r.mostlyIn.label} (${r.mostlyIn.members})`,
  })),
});

/** GI SIZES (giSizing.ts) - every size of the guide, for a stock order. */
export const giSizesTable = (summary: GiSizeSummary): ReportTable => ({
  title: "Gi Sizes",
  note: [
    "adults, from height and weight against the gi size guide",
    summary.unmeasured > 0 ? `${summary.unmeasured} without height or weight` : null,
    summary.kids > 0 ? `${summary.kids} kids not counted (no kids' sizes in the guide)` : null,
  ].filter(Boolean).join(" · "),
  emptyText: "The gi size guide is empty.",
  columns: [
    { key: "size", label: "Size" },
    { key: "activeNow", label: "Active now", type: "int", total: "sum" },
    { key: "members", label: "All members", type: "int", total: "sum" },
  ],
  rows: summary.sizes.map((s) => ({ ...s })),
});

/** PACKAGE REQUESTS on Reports → Overview: packages chosen but not invoiced yet, oldest first. */
export const packageRequestsTable = (
  rows: { member: string; child: string | null; phone: string | null; asked: string; source: string; date: string; days: number }[],
): ReportTable => ({
  title: "Package Requests",
  note: "chosen at sign-up or in the portal, no invoice yet — create the invoice or decline",
  emptyText: "No package requests are waiting.",
  columns: [
    { key: "member", label: "Account" },
    { key: "child", label: "For child" },
    { key: "phone", label: "Phone", type: "phone" },
    { key: "asked", label: "Asked for" },
    { key: "source", label: "From" },
    { key: "date", label: "Asked on", type: "date" },
    { key: "days", label: "Days waiting", type: "int" },
  ],
  rows,
});

/** One Follow up list (Reports → Overview) as a sheet: who to contact and why. */
export const followUpTable = (title: string, note: string, rows: FollowUpRow[], dateLabel: string): ReportTable => ({
  title,
  note,
  emptyText: "Nobody to contact on this list.",
  columns: [
    { key: "name", label: "Member" },
    { key: "contact", label: "Contact person" },
    { key: "phone", label: "Phone", type: "phone" },
    { key: "planName", label: "Package" },
    { key: "date", label: dateLabel, type: "date" },
    { key: "detail", label: "Why" },
  ],
  rows: rows.map((r) => ({ ...r, contact: r.contactName ? `${r.contactName} (guardian)` : "" })),
});

// Headline figures

export function memberKpiList(cur: {
  total: number;
  newMembers: number;
  activeNow: number;
  inactive: number;
  endingSoon: number;
  endingWindow: number;
  renewal: RenewalStats | null;
  checkIns: number;
}, prev: {
  newMembers: number;
  active: number;
  renewal: RenewalStats | null;
  checkIns: number;
} | null): ReportKpi[] {
  const list: ReportKpi[] = [
    { label: "Members (all time)", value: cur.total, type: "int" },
    { label: "New members", value: cur.newMembers, type: "int", previous: prev?.newMembers },
    { label: "Active members", value: cur.activeNow, type: "int", previous: prev?.active },
    { label: "Inactive / expired", value: cur.inactive, type: "int" },
    { label: `Ending in ${cur.endingWindow} days`, value: cur.endingSoon, type: "int" },
    { label: "Check-ins", value: cur.checkIns, type: "int", previous: prev?.checkIns },
  ];
  if (cur.renewal?.rate != null) {
    list.push(
      { label: "Renewal rate", value: cur.renewal.rate, type: "pct", previous: prev?.renewal?.rate ?? null, hint: `${cur.renewal.renewed} of ${cur.renewal.ended} renewed` },
      { label: "Members lost", value: cur.renewal.lost, type: "int", previous: prev?.renewal?.lost ?? null },
    );
  }
  return list;
}
