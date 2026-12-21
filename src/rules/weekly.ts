import { addDays } from '../common/local-day';

/** A day (YYYY-MM-DD) and its value; null means no data, 0 is a value. */
export interface DayValue {
  day: string;
  value: number | null;
}

export interface Week {
  /** Its Monday. */
  weekStart: string;
  value: number | null;
  /** Days with data. */
  count: number;
  /** Fewer than 3 days with data: a single odd value weighs too much. */
  lowConfidence: boolean;
  /** Whether its Sunday has passed. */
  complete: boolean;
}

const MIN_CONFIDENT_DAYS = 3;

function mondayOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 is Sunday
  return addDays(day, -((weekday + 6) % 7));
}

/**
 * One average per week, Monday to Sunday, from the week of the first day received to the week of
 * `lastDay`. A week without data stays in the list as null, so a chart can show the gap.
 */
export function weeklyAverages(days: DayValue[], lastDay: string): Week[] {
  const valuesByWeek = new Map<string, number[]>();
  let first: string | null = null;
  for (const { day, value } of days) {
    if (day > lastDay) continue;
    const monday = mondayOf(day);
    if (first === null || monday < first) first = monday;
    if (value !== null) valuesByWeek.set(monday, [...(valuesByWeek.get(monday) ?? []), value]);
  }
  if (first === null) return [];

  const weeks: Week[] = [];
  for (let weekStart = first; weekStart <= lastDay; weekStart = addDays(weekStart, 7)) {
    const values = valuesByWeek.get(weekStart) ?? [];
    weeks.push({
      weekStart,
      value: average(values),
      count: values.length,
      lowConfidence: values.length < MIN_CONFIDENT_DAYS,
      complete: addDays(weekStart, 6) <= lastDay,
    });
  }
  return weeks;
}

/** From the lowest to the highest complete week; null with fewer than 2, which is not a range yet. */
export function usualRange(weeks: Pick<Week, 'value' | 'complete'>[]): { low: number; high: number } | null {
  const values = weeks.flatMap((w) => (w.complete && w.value !== null ? [w.value] : []));
  return values.length < 2 ? null : { low: Math.min(...values), high: Math.max(...values) };
}

/** Divides by the values there are; null without any. */
export function average(values: number[]): number | null {
  return values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null;
}
