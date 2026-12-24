export type ReportRangePreset =
  | "all"
  | "day"
  | "yesterday"
  | "last_7_days"
  | "week"
  | "last_week"
  | "month"
  | "last_month"
  | "year"
  | "custom";

export type ReportDateRange = {
  from: string | null;
  to: string | null;
};
