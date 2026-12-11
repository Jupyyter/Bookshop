// Calendar arithmetic for the delivery planner (lib/courier.ts): which days are working days, and
// what moment "Tuesday at 10:30" is in a given place. No database or server code in here.
//
// A day is a whole number: days since 1 January 1970 on the local calendar of a place, so adding
// working days is plain arithmetic. A place's clock is its offset from UTC in minutes, asked for a
// given moment, so summer time is handled where the time zone is known.

export type Clock = (at: Date) => number;

// A real time zone ("Europe/Bucharest"): the offset comes from the browser's or server's own
// time zone data, summer time included.
export function zoneClock(timeZone: string): Clock {
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  return (at) => {
    const parts = Object.fromEntries(format.formatToParts(at).map((part) => [part.type, part.value]));
    const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
    return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60_000);
  };
}

// A place known only by its position: the sun's time, one hour per 15 degrees of longitude. Off by
// an hour here and there (Spain keeps Central European time), which is close enough to deliver
// during the day.
export function longitudeClock(longitude: number): Clock {
  const offset = Math.round(longitude / 15) * 60;
  return () => offset;
}

const DAY_MS = 86_400_000;

export function dayOf(at: Date, clock: Clock): number {
  return Math.floor((at.getTime() + clock(at) * 60_000) / DAY_MS);
}

// Hours since local midnight, with the minutes as a fraction: 14:30 is 14.5.
export function hourOf(at: Date, clock: Clock): number {
  const local = at.getTime() + clock(at) * 60_000;
  return (local - Math.floor(local / DAY_MS) * DAY_MS) / 3_600_000;
}

// The moment it is `hours` o'clock (14.5 for 14:30) on that local day.
export function momentAt(day: number, hours: number, clock: Clock): Date {
  const local = day * DAY_MS + Math.round(hours * 3_600_000);
  const guess = new Date(local - clock(new Date(local)) * 60_000);
  return new Date(local - clock(guess) * 60_000); // asked again, in case summer time starts that night
}

// 1 January 1970 was a Thursday. Saturday and Sunday are the days off.
export function isWorkingDay(day: number): boolean {
  const weekday = (((day + 4) % 7) + 7) % 7; // 0 = Sunday … 6 = Saturday
  return weekday !== 0 && weekday !== 6;
}

// `count` working days after `day` (0: the day itself if it is a working day, else the next one).
export function addWorkingDays(day: number, count: number): number {
  let result = day;
  while (!isWorkingDay(result)) result += 1;
  for (let left = count; left > 0; left -= 1) {
    result += 1;
    while (!isWorkingDay(result)) result += 1;
  }
  return result;
}

// The last working day before `day`.
export function previousWorkingDay(day: number): number {
  let result = day - 1;
  while (!isWorkingDay(result)) result -= 1;
  return result;
}
