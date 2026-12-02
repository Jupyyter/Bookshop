// How fast deliveries and returns happen. This is a demo shop: by default the delivery service's
// timetable (lib/courier.ts) runs 1,800 times faster than real life, so a parcel that would take
// two days arrives in about two minutes and you can watch the whole trip, and a return, while you
// wait. Every text that says how long something takes or when it happens follows the same speed.
//
// For real time, set DELIVERY_SPEEDUP=1 in .env.local (next.config.ts passes it to the browser too).

export const SPEEDUP = Math.max(1, Number(process.env.DELIVERY_SPEEDUP) || 1800);
export const DEMO_SPEED = SPEEDUP > 1;

// Milliseconds that `hours` of the timetable take here.
export const timetableMs = (hours: number) => (hours * 3_600_000) / SPEEDUP;

function minutesText(minutes: number): string {
  const rounded = Math.max(1, Math.round(minutes));
  if (minutes < 1.25) return "about a minute";
  if (rounded >= 90) {
    const hours = Math.round(minutes / 60);
    return `${hours} ${hours === 1 ? "hour" : "hours"}`;
  }
  return `${rounded} minutes`;
}

// "2 to 3 days" of the timetable, said as it happens here: "2 to 3 days", or "2 to 4 minutes".
export function duration(fromHours: number, toHours = fromHours): string {
  if (!DEMO_SPEED) {
    const [from, to] = [Math.round(fromHours / 24), Math.round(toHours / 24)];
    if (to <= 1) return "the next day";
    return from === to ? `${to} days` : `${from} to ${to} days`;
  }
  const [from, to] = [(fromHours * 60) / SPEEDUP, (toHours * 60) / SPEEDUP];
  const [a, b] = [Math.max(1, Math.round(from)), Math.max(1, Math.round(to))];
  if (a === b || to < 1.25) return minutesText(to);
  return `${a} to ${b} minutes`;
}

// "in 2 to 3 days", "the next day", "in about a minute".
export const within = (text: string) => (text.startsWith("the ") ? text : `in ${text}`);
