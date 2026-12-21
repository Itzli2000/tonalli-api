import { addDays } from '../common/local-day';
import { average, DayValue } from './weekly';

const WINDOW_DAYS = 7;
export const MIN_DAYS_WITH_DATA = 4;

/**
 * For each day received, the average of the 7 days that end on it; null with fewer than 4 days with
 * data. For a full first window, pass also the 6 days before the first one to show.
 */
export function movingAverage7(days: DayValue[]): DayValue[] {
  const byDay = new Map(days.map(({ day, value }) => [day, value]));
  return days.map(({ day }) => {
    const values: number[] = [];
    for (let back = 0; back < WINDOW_DAYS; back++) {
      const value = byDay.get(addDays(day, -back)) ?? null;
      if (value !== null) values.push(value);
    }
    return { day, value: values.length < MIN_DAYS_WITH_DATA ? null : average(values) };
  });
}
