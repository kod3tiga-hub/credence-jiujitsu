/**
 * The academy's opening hours and address, shared by the homepage Location section and
 * the Locations page: `locations.operating_hours` (JSON rows or "Label: hours" lines) to
 * rows with today and "Open Now" worked out, and the address, map embed and directions link.
 */

export type HoursRow = {
  label: string;
  hours: string;
};

export const parseOperatingHours = (value: unknown): HoursRow[] => {
  if (Array.isArray(value)) {
    const rows = value
      .map((entry: { label?: string; day?: string; hours?: string; time?: string; value?: string }) => ({
        label: (entry?.label || entry?.day || "").toString().trim(),
        hours: (entry?.hours || entry?.time || entry?.value || "").toString().trim(),
      }))
      .filter((entry) => entry.label && entry.hours);

    if (rows.length > 0) return rows;
  }

  if (typeof value === "string") {
    const raw = value.trim();
    if (!raw) return [];

    try {
      const parsed = JSON.parse(raw);
      return parseOperatingHours(parsed);
    } catch {
      const rows = raw
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [label, ...rest] = line.split(":");
          return {
            label: (label || "").trim(),
            hours: rest.join(":").trim(),
          };
        })
        .filter((entry) => entry.label && entry.hours);

      if (rows.length > 0) return rows;
    }
  }

  return [];
};

// Day-of-week tokens → JS getDay() index (0 = Sunday … 6 = Saturday).
const DAY_TOKENS: Record<string, number> = {
  sun: 0, sunday: 0,
  mon: 1, monday: 1,
  tue: 2, tues: 2, tuesday: 2,
  wed: 3, weds: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4,
  fri: 5, friday: 5,
  sat: 6, saturday: 6,
};

// Resolve an hours-row label ("Mon - Fri", "Saturday", "Weekdays", "Daily") to the
// set of day indexes it covers, so today can be auto-highlighted client-side.
export const parseDayIndexes = (label: string): number[] => {
  const text = (label || "").toLowerCase().trim();
  if (!text) return [];
  if (/every\s*day|daily|all\s*week/.test(text)) return [0, 1, 2, 3, 4, 5, 6];
  if (/weekday/.test(text)) return [1, 2, 3, 4, 5];
  if (/weekend/.test(text)) return [0, 6];

  const range = text.match(/([a-z]+)\s*(?:-|–|—|to)\s*([a-z]+)/);
  if (range) {
    const start = DAY_TOKENS[range[1]];
    const end = DAY_TOKENS[range[2]];
    if (start !== undefined && end !== undefined) {
      const days: number[] = [];
      let i = start;
      for (let count = 0; count < 7; count++) {
        days.push(i);
        if (i === end) break;
        i = (i + 1) % 7;
      }
      return days;
    }
  }

  const days = new Set<number>();
  for (const token of text.split(/[,/&]| and /)) {
    const word = token.match(/[a-z]+/)?.[0];
    if (word && DAY_TOKENS[word] !== undefined) days.add(DAY_TOKENS[word]);
  }
  return [...days];
};

// Parse an hours string ("06:00 - 22:00", "6am - 10pm") to decimal open/close hours.
// Returns null when closed / unparseable so the row simply isn't counted as "open".
export const parseHourRange = (value: string): { open: number; close: number } | null => {
  const text = (value || "").toLowerCase().trim();
  if (!text || /closed|tutup/.test(text)) return null;

  const matches = [...text.matchAll(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/g)];
  if (matches.length < 2) return null;

  const toDecimal = (m: RegExpMatchArray): number => {
    let h = parseInt(m[1], 10);
    const min = m[2] ? parseInt(m[2], 10) : 0;
    const ampm = m[3];
    if (ampm === "pm" && h < 12) h += 12;
    if (ampm === "am" && h === 12) h = 0;
    return h + min / 60;
  };

  return {
    open: toDecimal(matches[0]),
    close: toDecimal(matches[matches.length - 1]),
  };
};

export type HoursStatusRow = HoursRow & { range: { open: number; close: number } | null; isToday: boolean };

/** Rows with today marked, and whether the academy is open right now. */
export function openingHoursStatus(value: unknown, now = new Date()): { rows: HoursStatusRow[]; isOpen: boolean } {
  const dow = now.getDay();
  const nowDecimal = now.getHours() + now.getMinutes() / 60;
  const rows = parseOperatingHours(value).map((row) => ({
    ...row,
    range: parseHourRange(row.hours),
    isToday: parseDayIndexes(row.label).includes(dow),
  }));
  const isOpen = rows.some((row) => row.isToday && row.range && nowDecimal >= row.range.open && nowDecimal < row.range.close);
  return { rows, isOpen };
}

type LocationRow = {
  address?: string | null;
  city?: string | null;
  state?: string | null;
  postal_code?: string | null;
  country?: string | null;
  google_maps_url?: string | null;
} | null | undefined;

/** Address lines, the keyless map embed and the directions link for the main location. */
export function academyAddress(location: LocationRow) {
  const address = location?.address || "";
  // A street line that already names the city ("…, Kelapa Gading Barat, Jakarta Utara")
  // must not have it again after it ("…, Jakarta Utara, Jakarta Utara, 14240").
  const inAddress = (part: string) => address.toLowerCase().includes(part.toLowerCase());
  const cityLine = [location?.city, location?.state, location?.postal_code, location?.country]
    .filter((part): part is string => Boolean(part) && !inAddress(part))
    .join(", ");
  const fullAddress = [address, cityLine].filter(Boolean).join(", ");
  const localeTag = location?.city || location?.state || "";
  const mapsLink =
    location?.google_maps_url ||
    (fullAddress ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress)}` : "");
  // Keyless Google Maps embed (q + output=embed works without an API key).
  const mapQuery = fullAddress || localeTag;
  const mapEmbedSrc = mapQuery ? `https://www.google.com/maps?q=${encodeURIComponent(mapQuery)}&output=embed` : "";
  return { address, cityLine, fullAddress, localeTag, mapsLink, mapEmbedSrc };
}
