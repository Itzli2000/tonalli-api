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
const MIN_RANGE_WEEKS = 4;
/** Two for each quarter: a day moves more than the average of a week. */
const MIN_RANGE_DAYS = 8;

export function mondayOf(day: string): string {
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

/**
 * The middle half of the complete weeks: from percentile 25 to 75, with one decimal. null with fewer
 * than 4 weeks with data, which have no quarters to leave out.
 */
export function usualRange(weeks: Pick<Week, 'value' | 'complete'>[]): { low: number; high: number } | null {
  return middleHalf(weeks.flatMap((w) => (w.complete && w.value !== null ? [w.value] : [])), MIN_RANGE_WEEKS);
}

/** The same for the days of a period by days. null with fewer than 8 with data, so 7 days never have one. */
export function usualDayRange(days: DayValue[]): { low: number; high: number } | null {
  return middleHalf(days.flatMap(({ value }) => value ?? []), MIN_RANGE_DAYS);
}

function middleHalf(unsorted: number[], min: number): { low: number; high: number } | null {
  if (unsorted.length < min) return null;
  const values = [...unsorted].sort((a, b) => a - b);
  return { low: round(percentile(values, 0.25), 1), high: round(percentile(values, 0.75), 1) };
}

/** Linear interpolation between the two nearest values, which must come sorted. */
function percentile(sorted: number[], fraction: number): number {
  const position = (sorted.length - 1) * fraction;
  const below = sorted[Math.floor(position)];
  const above = sorted[Math.ceil(position)];
  return below + (above - below) * (position % 1);
}

/** Divides by the values there are; null without any. */
export function average(values: number[]): number | null {
  return values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null;
}

export function round(value: number, decimals: number): number {
  return Number(value.toFixed(decimals));
}
