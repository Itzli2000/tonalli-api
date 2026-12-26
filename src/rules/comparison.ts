import { addDays } from '../common/local-day';
import { coveredRange, dayCount, type DayRange, type Period, weekCount, wholeWeeks } from './period';
import { average, type DayValue, mondayOf, round } from './weekly';

/**
 * What is compared: the average of two ranges, of whole weeks or, with `unit`, of days; or the first and
 * the last week with data of one.
 */
export type Scope =
  | { kind: 'average'; unit?: 'day'; before: DayRange | null; now: DayRange | null }
  | { kind: 'first_last'; within: DayRange | null };

export interface Compared {
  status: 'ok' | 'no_data_to_compare';
  beforeRange: DayRange | null;
  nowRange: DayRange | null;
}

/** The three figures are null without enough data on both sides. */
export interface MetricComparison extends Compared {
  before: number | null;
  now: number | null;
  change: number | null;
}

/** `rows` is empty without enough data on both sides. */
export interface RowsComparison<K extends string> extends Compared {
  rows: { key: K; before: number; now: number; change: number }[];
}

/** The workouts or sets of a week. Only the weeks that have data come, and 0 is data. */
export interface WeekCounts<K extends string> {
  /** Its Monday. */
  weekStart: string;
  counts: Record<K, number>;
}

/** The workouts or sets of a day, in a period by days. Only the days that can have data come, and 0 is data. */
export interface DayCounts<K extends string> {
  day: string;
  counts: Record<K, number>;
}

/** How each daily metric is shown, and how many days with a value make a week have data. */
export const DAY_METRICS = {
  weight: { decimals: 1, minDays: 1 },
  bodyFat: { decimals: 1, minDays: 1 },
  muscleMass: { decimals: 1, minDays: 1 },
  fatMass: { decimals: 1, minDays: 1 },
  visceralFat: { decimals: 1, minDays: 1 },
  steps: { decimals: 0, minDays: 4 },
  totalKcal: { decimals: 0, minDays: 4 },
  sleepMin: { decimals: 0, minDays: 4 },
  vo2max: { decimals: 1, minDays: 1 },
  restingHr: { decimals: 0, minDays: 4 },
  hrvSdnn: { decimals: 0, minDays: 4 },
} as const satisfies Record<string, { decimals: 0 | 1; minDays: 1 | 4 }>;

const COUNT_DECIMALS = 1;
/** Never more weeks with data than these are asked for, however long the range is. */
const MAX_WEEKS_NEEDED = 4;

export function scopeOf(period: Period): Scope {
  const { key, unit, weeks, previous } = period;
  if (key === 'ytd' || key === 'all') return { kind: 'first_last', within: weeks };
  return { kind: 'average', ...(unit && { unit }), before: previous, now: coveredRange(period) };
}

/**
 * A daily metric before and now. Weeks, or the number of days in a period by days, only decide whether
 * there is enough data: the average is by days, and uses every day with data of the range.
 */
export function compareDays(days: DayValue[], metric: keyof typeof DAY_METRICS, scope: Scope): MetricComparison {
  const { decimals, minDays } = DAY_METRICS[metric];
  const daysByWeek = new Map<string, number>();
  for (const { day, value } of days) {
    if (value !== null) daysByWeek.set(mondayOf(day), (daysByWeek.get(mondayOf(day)) ?? 0) + 1);
  }
  const weeksWithData = [...daysByWeek].filter(([, count]) => count >= minDays).map(([weekStart]) => weekStart);
  const valuesIn = (range: DayRange) => days.flatMap(({ day, value }) => (value !== null && isIn(day, range) ? [value] : []));
  return compareSides<Omit<MetricComparison, keyof Compared>>(
    sidesOf(scope, weeksWithData),
    isByDays(scope)
      ? (range) => valuesIn(range).length >= daysNeeded(dayCount(range), minDays)
      : (range) => hasEnoughWeeks(weeksWithData, range),
    // With enough data, neither side is empty.
    (before, now) => figures(average(valuesIn(before))!, average(valuesIn(now))!, decimals),
    { before: null, now: null, change: null },
  );
}

/**
 * Counts per week before and now, one row per key: the total divided by the weeks that have data, or by
 * the days that can have it in a period by days, which must be at least half of the range.
 */
export function compareCounts<K extends string>(counted: (WeekCounts<K> | DayCounts<K>)[], keys: K[], scope: Scope): RowsComparison<K> {
  const starts = counted.map(startOf);
  const countsIn = (range: DayRange) => counted.filter((item) => isIn(startOf(item), range));
  return compareSides(
    sidesOf(scope, starts),
    isByDays(scope) ? (range) => countsIn(range).length >= dayCount(range) / 2 : (range) => hasEnoughWeeks(starts, range),
    (before, now) => ({
      rows: keys.map((key) => ({ key, ...figures(perWeek(countsIn(before), key), perWeek(countsIn(now), key), COUNT_DECIMALS) })),
    }),
    { rows: [] },
  );
}

/** The figure per week of a count, not rounded. The list is not empty, and is all of weeks or all of days. */
export function perWeek<K extends string>(counted: (WeekCounts<K> | DayCounts<K>)[], key: K): number {
  const total = counted.reduce((sum, { counts }) => sum + counts[key], 0);
  return ('day' in counted[0] ? total * 7 : total) / counted.length;
}

/** The day of a count, or the Monday of its week. */
export function startOf(item: WeekCounts<string> | DayCounts<string>): string {
  return 'day' in item ? item.day : item.weekStart;
}

/** Now minus before. Both come rounded, so the row adds up; the difference is rounded again to clean the floating point. */
export function changeOf(before: number, now: number, decimals: number): number {
  return round(now - before, decimals);
}

/** In first against last, each metric finds its own weeks: the earliest and the latest of those that compare. */
export function comparedRanges(all: Compared[]): { beforeRange: DayRange | null; nowRange: DayRange | null } {
  // With 'ok' the two ranges are always there.
  const ok = all.filter(({ status }) => status === 'ok');
  const inOrder = (ranges: DayRange[]) => ranges.sort((a, b) => a.from.localeCompare(b.from));
  return {
    beforeRange: inOrder(ok.map(({ beforeRange }) => beforeRange!)).at(0) ?? null,
    nowRange: inOrder(ok.map(({ nowRange }) => nowRange!)).at(-1) ?? null,
  };
}

/** The ranges of a whole screen: those of the scope in an average, and those of its metrics in first against last. */
export function comparisonOf(scope: Scope, all: Compared[]): { kind: Scope['kind']; beforeRange: DayRange | null; nowRange: DayRange | null } {
  if (scope.kind === 'average') return { kind: scope.kind, beforeRange: scope.before, nowRange: scope.now };
  return { kind: scope.kind, ...comparedRanges(all) };
}

/** The two averages, rounded, and the change between them. */
function figures(beforeAverage: number, nowAverage: number, decimals: number): { before: number; now: number; change: number } {
  const before = round(beforeAverage, decimals);
  const now = round(nowAverage, decimals);
  return { before, now, change: changeOf(before, now, decimals) };
}

/** Adds the status and the ranges to `compare`, or to `empty` when a side does not have enough data. */
function compareSides<T>(
  { before, now }: Sides,
  hasEnough: (range: DayRange) => boolean,
  compare: (before: DayRange, now: DayRange) => T,
  empty: T,
): T & Compared {
  if (before === null || now === null || !hasEnough(before) || !hasEnough(now)) {
    return { ...empty, status: 'no_data_to_compare', beforeRange: before, nowRange: now };
  }
  return { ...compare(before, now), status: 'ok', beforeRange: before, nowRange: now };
}

/** Half of the weeks of the range, rounded up, and never more than 4. */
function hasEnoughWeeks(weeksWithData: string[], range: DayRange): boolean {
  return weeksWithData.filter((weekStart) => isIn(weekStart, range)).length >= weeksNeeded(weekCount(range));
}

function weeksNeeded(weeks: number): number {
  return Math.min(MAX_WEEKS_NEEDED, Math.ceil(weeks / 2));
}

/** In a period by days: the days of the weeks it would need, one week at least, and never more than it has. */
function daysNeeded(days: number, minDays: number): number {
  return Math.min(days, minDays * Math.max(1, weeksNeeded(wholeWeeks(days))));
}

function isByDays(scope: Scope): boolean {
  return scope.kind === 'average' && scope.unit === 'day';
}

interface Sides {
  before: DayRange | null;
  now: DayRange | null;
}

function sidesOf(scope: Scope, weeksWithData: string[]): Sides {
  return scope.kind === 'average' ? scope : firstAndLast(weeksWithData, scope.within);
}

/** Both null unless there are two different weeks. */
function firstAndLast(weeksWithData: string[], within: DayRange | null): Sides {
  const inside = within === null ? [] : weeksWithData.filter((weekStart) => isIn(weekStart, within)).sort();
  if (inside.length < 2) return { before: null, now: null };
  return { before: weekFrom(inside[0]), now: weekFrom(inside[inside.length - 1]) };
}

function weekFrom(monday: string): DayRange {
  return { from: monday, to: addDays(monday, 6) };
}

function isIn(day: string, { from, to }: DayRange): boolean {
  return from <= day && day <= to;
}
