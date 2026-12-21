import { toLocalDay } from '../common/local-day';

/** The last complete day (YYYY-MM-DD) in Mexico City: the current one is still changing (rule 3). */
export function yesterdayInMexicoCity(now: Date): string {
  const day = new Date(`${toLocalDay(now)}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}
