/**
 * Time-of-day values ("HH:MM", 24-hour) for the admin time picker.
 *
 * `parseTimeOfDay` reads what an admin types - "18:00", "18.00", "1800", "930", "18" -
 * and returns the canonical "HH:MM", or null when it is not a time.
 */

export function parseTimeOfDay(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;

  let hours: number;
  let minutes: number;

  const separated = /^(\d{1,2})\s*[:.]\s*(\d{1,2})$/.exec(text);
  if (separated) {
    hours = Number(separated[1]);
    minutes = Number(separated[2]);
    if (separated[2].length === 1) minutes *= 10; // "18:3" = 18:30
  } else if (/^\d{1,4}$/.test(text)) {
    if (text.length <= 2) {
      hours = Number(text);
      minutes = 0;
    } else {
      hours = Number(text.slice(0, text.length - 2));
      minutes = Number(text.slice(-2));
    }
  } else {
    return null;
  }

  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/** "18:00:00" or "18:00" → "18:00"; anything else → "". */
export function toTimeOfDay(value: string | null | undefined): string {
  if (!value) return "";
  return parseTimeOfDay(value.slice(0, 5)) ?? "";
}

/** The minutes a picker offers: every `step` minutes, plus `keep` when it is off the step. */
export function minuteOptions(step: number, keep?: number): number[] {
  const safeStep = step >= 1 && step <= 30 ? Math.floor(step) : 5;
  const options: number[] = [];
  for (let m = 0; m < 60; m += safeStep) options.push(m);
  if (keep !== undefined && keep >= 0 && keep < 60 && !options.includes(keep)) {
    options.push(keep);
    options.sort((a, b) => a - b);
  }
  return options;
}
