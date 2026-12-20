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
