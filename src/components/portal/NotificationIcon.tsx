import type { NotificationKind, NotificationTag } from "@/services/portal/notificationKind";
import { TAG_TONE } from "@/components/portal/portalTheme";

/**
 * The round icon in front of a notification: the Notifications page, the bell dropdown and the
 * important-update pop-up. It takes its colour from the notification's tag, so a cancellation is
 * red like a denied payment; an untagged notification gets a grey bell, so every row has the same
 * shape and only the colour differs.
 */

const CALENDAR_X = [
  "M8 2v4",
  "M16 2v4",
  "M3 10h18",
  "M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z",
  "m10 14 4 4",
  "m14 14-4 4",
];

/** Lucide "package" - a shop order. */
const PACKAGE = [
  "M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z",
  "M12 22V12",
  "m3.3 7 8.7 5 8.7-5",
];

/** Lucide "user" - a guardian link; the variants add a clock, a check or a cross. */
const USER = ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"];

const KIND_ICON: Record<NotificationKind, string[]> = {
  booked: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M12 6v6l4 2"],
  cancelled: CALENDAR_X,
  bookingoff: CALENDAR_X,
  academyoff: CALENDAR_X,
  payok: ["M22 11.1V12a10 10 0 1 1-5.9-9.1", "M22 4 12 14l-3-3"],
  payno: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "m15 9-6 6M9 9l6 6"],
  special: ["M12 2 15 8.5l7 1-5 5 1.2 7L12 18l-6.2 3.5L7 14.5l-5-5 7-1z"],
  invoice: ["M4 2v20l3-2 3 2 3-2 3 2 3-2 1 .7V2l-1 .7-3-2-3 2-3-2-3 2-3-2z", "M8 8h8M8 12h8M8 16h5"],
  invoiceoff: ["M4 2v20l3-2 3 2 3-2 3 2 3-2 1 .7V2l-1 .7-3-2-3 2-3-2-3 2-3-2z", "m9 9 6 6M15 9l-6 6"],
  pickup: PACKAGE,
  ordercancelled: [...PACKAGE.slice(0, 1), "m9.5 9.5 5 5M14.5 9.5l-5 5"],
  orderexpired: [...PACKAGE.slice(0, 1), "M12 8v4l2.5 1.5"],
  guardianwait: [...USER, "M19 14a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", "M19 9.8V11l.8.6"],
  guardianok: [...USER, "m16 11 2 2 4-4"],
  guardianno: [...USER, "m17 8 5 5", "m22 8-5 5"],
  // Lucide "megaphone" - an important News & Events update.
  news: ["m3 11 18-5v12L3 14v-3z", "M11.6 16.8a3 3 0 1 1-5.8-1.6"],
};

const BELL = ["M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9", "M13.7 21a2 2 0 0 1-3.4 0"];

/** The icon's strokes: the tag's kind, or a bell for an untagged notification. */
export function notificationIconPaths(kind: NotificationKind | null | undefined): string[] {
  return kind ? KIND_ICON[kind] : BELL;
}

/** An untagged notification: grey ink on the neutral fill. */
const PLAIN = { color: "#a6a6a6", bg: TAG_TONE.plain.bg };

export function NotificationIcon({ tag, size = 36 }: { tag: Pick<NotificationTag, "kind" | "color" | "bg"> | null; size?: number }) {
  const { color, bg } = tag ?? PLAIN;
  const glyph = Math.round(size * 0.5);
  return (
    <span className="flex flex-none items-center justify-center rounded-full" style={{ width: size, height: size, background: bg }} aria-hidden>
      <svg width={glyph} height={glyph} viewBox="0 0 24 24" fill="none" style={{ stroke: color }} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {notificationIconPaths(tag?.kind).map((d) => <path key={d} d={d} />)}
      </svg>
    </span>
  );
}
