import type { DAY_METRICS } from './comparison';
import type { DayValue } from './weekly';

/** The totals that grow until the day is over. The rest is measured once, so the value of today is as good as any other. */
const GROWING = ['steps', 'activeKcal', 'basalKcal', 'totalKcal'] as const;

export type DayMetric = keyof typeof DAY_METRICS | (typeof GROWING)[number];

/**
 * The days that count in the averages, moving averages and comparisons of a metric: today has no value
 * yet in a total that grows. What is drawn or listed does not go through here, and shows today as it is.
 */
export function countedDays(days: DayValue[], metric: DayMetric, today: string): DayValue[] {
  if (!(GROWING as readonly string[]).includes(metric)) return days;
  return days.map((item) => (item.day === today ? { ...item, value: null } : item));
}

/** The days that count in a goal: today enters a total that grows only once it has reached the goal. */
export function goalDays(days: DayValue[], metric: DayMetric, goal: number, today: string): DayValue[] {
  const reached = days.some(({ day, value }) => day === today && value !== null && value >= goal);
  return reached ? days : countedDays(days, metric, today);
}
