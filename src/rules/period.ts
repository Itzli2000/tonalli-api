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
  /** 'day' when it goes by days (`byDays`); a period by weeks has none. */
  unit?: 'day';
  /** What the daily charts cover. */
  days: DayRange;
  /** The complete weeks, Monday to Sunday; null without any, and in a period by days. */
  weeks: DayRange | null;
  /**
   * By days, as many days just before `days`. By weeks, as many weeks just before `weeks`; null without
   * weeks, and in `ytd` and `all`, which compare their first week with their last one.
   */
  previous: DayRange | null;
}

const WEEK_DAYS = 7;
const DAY_MS = 86_400_000;
/** The options that always last the same. */
const FIXED = { '7d': { days: 7 }, '30d': { days: 30 }, '90d': { days: 90, weeks: 13 } } as const;

/** The longest period of two dates that goes by days. */
const MAX_DAYS_BY_DAY = 31;

/**
 * Whether a period goes by days, and not by complete weeks: `7d`, `30d`, and two dates of up to 31 days.
 * Every screen and the report decide it here.
 */
export function byDays({ key, from, to }: PeriodQuery): boolean {
  if (key === 'custom') return from !== undefined && to !== undefined && dayCount({ from, to }) <= MAX_DAYS_BY_DAY;
  return key === '7d' || key === '30d';
}

/** The last day a period reads: today in `7d` and `30d`, and `asOf`, which is yesterday, in the rest. */
export function lastDayOf(query: PeriodQuery, asOf: string): string {
  return query.key !== 'custom' && byDays(query) ? addDays(asOf, 1) : asOf;
}

/**
 * The ranges of a period. `asOf` is yesterday, and `firstDay` the first day with data of the screen,
 * never after the last day of the period. Without data, `all` covers the same as `90d`.
 */
export function resolvePeriod(query: PeriodQuery, asOf: string, firstDay: string | null): Period {
  const { key } = query;
  const days = daysUntil(query, lastDayOf(query, asOf), firstDay);
  if (byDays(query)) return { key, unit: 'day', days, weeks: null, previous: daysBefore(days) };
  if (key === 'ytd') return { key, days, weeks: completeWeeks(days), previous: null };
  if (key === 'custom') {
    // The complete weeks inside the dates, against as many weeks before (design C1).
    const weeks = completeWeeks(days);
    return { key, days, weeks, previous: weeks && daysBefore(weeks) };
  }
  if (key === 'all') {
    const weeks = firstDay === null ? lastWeeks(FIXED['90d'].weeks, asOf) : completeWeeks({ from: mondayOf(firstDay), to: asOf });
    return { key, days, weeks, previous: null };
  }
  const weeks = lastWeeks(FIXED['90d'].weeks, asOf);
  return { key, days, weeks, previous: daysBefore(weeks) };
}

/** What Cuerpo and Entrenos cover, and what "Ahora" is in every comparison of averages: the days, or the complete weeks. */
export function coveredRange({ unit, days, weeks }: Period): DayRange | null {
  return unit === 'day' ? days : weeks;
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
  return range === null ? 0 : dayCount(range) / WEEK_DAYS;
}

export function dayCount({ from, to }: DayRange): number {
  return (Date.parse(to) - Date.parse(from)) / DAY_MS + 1;
}

/** The whole weeks that fit in some days. */
export function wholeWeeks(days: number): number {
  return Math.floor(days / WEEK_DAYS);
}

/** The last Sunday that is not after `asOf`. The week that ends on it is the last complete one. */
export function lastSunday(asOf: string): string {
  return addDays(mondayOf(addDays(asOf, 1)), -1);
}

function lastWeeks(count: number, asOf: string): DayRange {
  const to = lastSunday(asOf);
  return { from: addDays(to, 1 - count * WEEK_DAYS), to };
}

/** As many days as the range has, ending the day before it starts. */
function daysBefore(range: DayRange): DayRange {
  return { from: addDays(range.from, -dayCount(range)), to: addDays(range.from, -1) };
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
