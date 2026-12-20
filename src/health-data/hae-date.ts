/** A Health body with a shape we do not understand. The ingestion answers 422 INVALID_PAYLOAD. */
export class InvalidHealthPayloadError extends Error {
  constructor(detail: string) {
    super(`Invalid Health payload: ${detail}`);
    this.name = 'InvalidHealthPayloadError';
  }
}

// `2026-12-12 7:05:00 am -0600`. Before am/pm Health Auto Export sends U+202F (narrow no-break
// space) or a normal space; without am/pm the hour is a 24-hour clock.
const HAE_DATE = /^(\d{4})-(\d{2})-(\d{2}) (\d{1,2}):(\d{2}):(\d{2})(?:[ \u202f](am|pm))? ([+-])(\d{2})(\d{2})$/i;

/** Parses a Health Auto Export date into the instant it names. Throws on any other format. */
export function parseHaeDate(text: unknown): Date {
  const match = typeof text === 'string' ? HAE_DATE.exec(text) : null;
  if (!match) throw new InvalidHealthPayloadError(`unreadable date ${JSON.stringify(text)}`);
  const [, year, month, day, hourText, minute, second, ampm, sign, offsetHours, offsetMinutes] = match;
  let hour = Number(hourText);
  if (ampm) {
    if (hour < 1 || hour > 12) throw new InvalidHealthPayloadError(`unreadable date ${JSON.stringify(text)}`);
    hour = (hour % 12) + (ampm.toLowerCase() === 'pm' ? 12 : 0);
  }
  const offsetMs = (sign === '-' ? -1 : 1) * (Number(offsetHours) * 60 + Number(offsetMinutes)) * 60_000;
  const wallClockAsUtc = Date.UTC(Number(year), Number(month) - 1, Number(day), hour, Number(minute), Number(second));
  return new Date(wallClockAsUtc - offsetMs);
}
