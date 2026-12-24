// Tech spec, rule 4: days are counted in Mexico City; the original UTC instant is stored too.
// 'en-CA' formats dates as YYYY-MM-DD, the same text Postgres uses for `date`.
const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Mexico_City',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The calendar day (YYYY-MM-DD) an instant falls on in America/Mexico_City. */
export function toLocalDay(at: Date): string {
  return formatter.format(at);
}

/** The day `count` days after a YYYY-MM-DD (before it, if negative). Computed in UTC, where every day lasts 24 h. */
export function addDays(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

/** YYYY-MM-DD of a day that exists: month 13 is no date, and new Date() would move February 30 to March. */
export function isRealDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

const partsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Mexico_City',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** Milliseconds Mexico City is ahead of UTC at an instant (negative: behind), as `Intl` knows it for that day. */
function offsetAt(instant: Date): number {
  const parts = Object.fromEntries(partsFormatter.formatToParts(instant).map((p) => [p.type, Number(p.value)]));
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** The instant of a local date (YYYY-MM-DD) and time (HH:MM:SS) in America/Mexico_City (rule 4, D10). */
export function fromMexicoCityLocal(day: string, time: string): Date {
  const asUtc = new Date(`${day}T${time}Z`).getTime();
  const guess = asUtc - offsetAt(new Date(asUtc));
  return new Date(asUtc - offsetAt(new Date(guess)));
}
