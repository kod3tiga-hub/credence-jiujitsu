import { todayJakartaYmd } from "@/lib/format";

/**
 * Birth-date settings for `ThemedDatePicker`: the Year list runs
 * from 1940 to this year, no future date, and an empty field opens about 26 years back for an
 * adult (2000 in 2026) or 8 for a child (2018) - not on today, forty years of scrolling away.
 * Spread it: `<ThemedDatePicker {...birthDatePickerProps("child")} … />`.
 */
export const BIRTH_YEAR_FROM = 1940;

export function birthDatePickerProps(kind: "adult" | "child" = "adult") {
  const today = todayJakartaYmd();
  const year = Number(today.slice(0, 4)) - (kind === "child" ? 8 : 26);
  return { fromYear: BIRTH_YEAR_FROM, maxDate: today, openTo: `${year}-01-01` };
}
