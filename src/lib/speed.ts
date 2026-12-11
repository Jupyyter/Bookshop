// How fast deliveries and returns happen. By default in real time, like a real shop: a parcel takes
// working days (see lib/courier.ts), and every text that says how long something takes or when it
// happens is in days.
//
// For trying the shop out, DELIVERY_SPEEDUP in .env.local makes the same plans that many times
// faster: with DELIVERY_SPEEDUP=1800 a delivery of two days arrives in about two minutes, so a whole
// order, return and refund can be followed while you wait (next.config.ts passes the value to the
// browser too). `npm run orders:hurry` does the same for orders already under way.

export const SPEEDUP = Math.max(1, Number(process.env.DELIVERY_SPEEDUP) || 1);
export const DEMO_SPEED = SPEEDUP > 1;

function minutesText(minutes: number): string {
  const rounded = Math.max(1, Math.round(minutes));
  if (minutes < 1.25) return "about a minute";
  if (rounded >= 90) {
    const hours = Math.round(minutes / 60);
    return `${hours} ${hours === 1 ? "hour" : "hours"}`;
  }
  return `${rounded} minutes`;
}

// A number of working days, said as it happens here: "2 to 3 working days", "the next working day",
// or, sped up, "2 to 4 minutes".
export function duration(fromDays: number, toDays = fromDays): string {
  if (!DEMO_SPEED) {
    if (toDays <= 1) return "the next working day";
    return fromDays === toDays ? `${toDays} working days` : `${fromDays} to ${toDays} working days`;
  }
  // Sped up: a working day counts as a whole day of the clock.
  const [from, to] = [(fromDays * 24 * 60) / SPEEDUP, (toDays * 24 * 60) / SPEEDUP];
  const [a, b] = [Math.max(1, Math.round(from)), Math.max(1, Math.round(to))];
  if (a === b || to < 1.25) return minutesText(to);
  return `${a} to ${b} minutes`;
}

// "in 2 to 3 working days", "the next working day", "in about a minute".
export const within = (text: string) => (text.startsWith("the ") ? text : `in ${text}`);
