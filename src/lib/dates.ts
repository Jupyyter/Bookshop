import { SHOP_TIME_ZONE } from "@/lib/site";
import { DEMO_SPEED } from "@/lib/speed";

// Dates are stored in UTC and shown in the reader's time zone: the visitor's own on the pages
// (lib/time-zone.ts reads it), the buyer's in the emails about their order. Without one, the shop's.

const formats = {
  // "2 Dec, 14:05"
  dateTime: { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" },
  // "2 December 2026"
  date: { day: "numeric", month: "long", year: "numeric" },
  // "Wednesday 2 December"
  day: { weekday: "long", day: "numeric", month: "long" },
  // "06:41"
  time: { hour: "2-digit", minute: "2-digit" },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

// Making a formatter is slow compared with using one, so each (format, zone) pair is made once.
const cache = new Map<string, Intl.DateTimeFormat>();
function formatter(kind: keyof typeof formats, timeZone: string | null | undefined) {
  const zone = timeZone || SHOP_TIME_ZONE;
  const key = `${kind}|${zone}`;
  let result = cache.get(key);
  if (!result) {
    result = new Intl.DateTimeFormat("en-GB", { ...formats[kind], timeZone: zone });
    cache.set(key, result);
  }
  return result;
}

export function formatDateTime(date: Date, timeZone?: string | null) {
  return formatter("dateTime", timeZone).format(date);
}

export function formatDate(date: Date, timeZone?: string | null) {
  return formatter("date", timeZone).format(date);
}

// "Wednesday 2 December": for delivery estimates, where the day of the week is what people plan by.
export function formatDay(date: Date, timeZone?: string | null) {
  return formatter("day", timeZone).format(date).replace(",", "");
}

// When a delivery step happens, for a sentence: "by Friday 4 December" / "on Friday 4 December". At
// the demo speed, where a delivery takes minutes (lib/speed.ts), the time of day instead: "at about
// 06:41" / "at 06:41".
export function when(date: Date, kind: "by" | "on", timeZone?: string | null) {
  if (DEMO_SPEED) return `${kind === "by" ? "at about" : "at"} ${formatter("time", timeZone).format(date)}`;
  return `${kind} ${formatDay(date, timeZone)}`;
}

// Is this a time zone the date functions understand? ("Europe/Paris" yes, "Mars/Olympus" no.)
export function isTimeZone(value: string | null | undefined): value is string {
  if (!value || value.length > 64 || !/^[A-Za-z][A-Za-z0-9_+\-/]*$/.test(value)) return false;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
