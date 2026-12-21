import { addDays } from '../common/local-day';
import { mondayOf } from './weekly';

export const PERIOD_KEYS = ['7d', '30d', '90d', 'ytd', 'all', 'custom'] as const;
export type PeriodKey = (typeof PERIOD_KEYS)[number];

/** Both days (YYYY-MM-DD) are in it. */
export interface DayRange {
  from: string;
  to: string;
}

export interface PeriodQuery {
  key: PeriodKey;
  compare: boolean;
  /** Only with custom, both days included. */
  from?: string;
  to?: string;
}

export interface Period {
  key: PeriodKey;
  /** What the daily charts cover. */
  days: DayRange;
  /** The complete weeks, Monday to Sunday; null without any. */
  weeks: DayRange | null;
  /**
   * As many weeks, just before `weeks`; null without weeks, and in `ytd` and `all`, which compare their
   * first week with their last one.
   */
  previous: DayRange | null;
}

const WEEK_DAYS = 7;
const DAY_MS = 86_400_000;
/** The days and the weeks of the options that always last the same. */
const FIXED = { '7d': { days: 7, weeks: 1 }, '30d': { days: 30, weeks: 4 }, '90d': { days: 90, weeks: 13 } } as const;

/**
 * The ranges of a period. `asOf` is yesterday, and `firstDay` the first day with data of the screen,
 * never after `asOf`. Without data, `all` covers the same as `90d`.
 */
export function resolvePeriod(query: PeriodQuery, asOf: string, firstDay: string | null): Period {
  const { key } = query;
  const days = daysUntil(query, asOf, firstDay);
  if (key === 'ytd') return { key, days, weeks: completeWeeks(days), previous: null };
  if (key === 'custom') {
    // The complete weeks inside the dates, against as many weeks before (design C1).
    const weeks = completeWeeks(days);
    return { key, days, weeks, previous: weeks && weeksBefore(weeks) };
  }
  if (key === 'all') {
    const weeks = firstDay === null ? lastWeeks(FIXED['90d'].weeks, asOf) : completeWeeks({ from: mondayOf(firstDay), to: asOf });
    return { key, days, weeks, previous: null };
  }
  const weeks = lastWeeks(FIXED[key].weeks, asOf);
  return { key, days, weeks, previous: weeksBefore(weeks) };
}

/** The days of Ejercicio, which include today. `firstDay` is the one of its first session. */
export function exerciseRange(query: PeriodQuery, today: string, firstDay: string | null): DayRange {
  return daysUntil(query, today, firstDay);
}

/** From the first Monday of the range to its last Sunday; null when no whole week fits. */
export function completeWeeks(range: DayRange): DayRange | null {
  const from = mondayOf(addDays(range.from, WEEK_DAYS - 1));
  const to = lastSunday(range.to);
  return from < to ? { from, to } : null;
}

/** How many weeks a range of whole weeks has; 0 for null. */
export function weekCount(range: DayRange | null): number {
  if (range === null) return 0;
  const days = (Date.parse(range.to) - Date.parse(range.from)) / DAY_MS + 1;
  return days / WEEK_DAYS;
}

/** The last Sunday that is not after `asOf`. The week that ends on it is the last complete one. */
export function lastSunday(asOf: string): string {
  return addDays(mondayOf(addDays(asOf, 1)), -1);
}

function lastWeeks(count: number, asOf: string): DayRange {
  const to = lastSunday(asOf);
  return { from: addDays(to, 1 - count * WEEK_DAYS), to };
}

/** As many weeks as `weeks` has, ending the day before it starts. */
function weeksBefore(weeks: DayRange): DayRange {
  return { from: addDays(weeks.from, -weekCount(weeks) * WEEK_DAYS), to: addDays(weeks.from, -1) };
}

function daysUntil({ key, from, to }: PeriodQuery, lastDay: string, firstDay: string | null): DayRange {
  if (key === 'custom') {
    if (from === undefined || to === undefined) throw new Error('custom needs from and to');
    return { from, to };
  }
  if (key === 'ytd') return { from: `${lastDay.slice(0, 4)}-01-01`, to: lastDay };
  if (key === 'all' && firstDay !== null) return { from: firstDay, to: lastDay };
  return { from: addDays(lastDay, 1 - FIXED[key === 'all' ? '90d' : key].days), to: lastDay };
}

/**
 * The complete weeks of a stage: from its first Monday to its last Sunday, and never after the last
 * complete week. An open stage reaches that week. null when no whole week fits, or it has not started.
 */
export function stageWeeks({ startsOn, endsOn }: { startsOn: string; endsOn: string | null }, asOf: string): DayRange | null {
  const to = endsOn !== null && endsOn < asOf ? endsOn : asOf;
  return startsOn > to ? null : completeWeeks({ from: startsOn, to });
}
