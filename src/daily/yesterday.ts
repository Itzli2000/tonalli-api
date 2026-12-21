import { addDays, toLocalDay } from '../common/local-day';

/** The last complete day (YYYY-MM-DD) in Mexico City: the current one is still changing (rule 3). */
export function yesterdayInMexicoCity(now: Date): string {
  return addDays(toLocalDay(now), -1);
}
