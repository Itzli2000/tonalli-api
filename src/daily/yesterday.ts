import { addDays, toLocalDay } from '../common/local-day';

/** The last complete day (YYYY-MM-DD) in Mexico City: the current one is still changing (rule 3).
 * daily_summary also has the row of today, so whoever reads whole days stops here. */
export function yesterdayInMexicoCity(now: Date): string {
  return addDays(toLocalDay(now), -1);
}
