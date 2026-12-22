import { addDays } from '../common/local-day';
import { type DayRange, type Period, weekCount } from './period';
import { average, type DayValue, mondayOf, round } from './weekly';

/** What is compared: the average of two ranges of whole weeks, or the first and the last week with data of one. */
export type Scope =
  | { kind: 'average'; before: DayRange | null; now: DayRange | null }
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

export function scopeOf({ key, weeks, previous }: Period): Scope {
  if (key === 'ytd' || key === 'all') return { kind: 'first_last', within: weeks };
  return { kind: 'average', before: previous, now: weeks };
}

/**
 * A daily metric before and now. Weeks only decide whether there is enough data: the average is by
 * days, and uses every day with data of the range.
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
    weeksWithData,
    scope,
    (before, now) => figures(valuesIn(before), valuesIn(now), decimals),
    { before: null, now: null, change: null },
  );
}

/** Counts per week before and now, one row per key: the total divided by the weeks that have data. */
export function compareCounts<K extends string>(weeks: WeekCounts<K>[], keys: K[], scope: Scope): RowsComparison<K> {
  const valuesIn = (range: DayRange, key: K) =>
    weeks.flatMap(({ weekStart, counts }) => (isIn(weekStart, range) ? [counts[key]] : []));
  return compareSides(
    weeks.map(({ weekStart }) => weekStart),
    scope,
    (before, now) => ({ rows: keys.map((key) => ({ key, ...figures(valuesIn(before, key), valuesIn(now, key), COUNT_DECIMALS) })) }),
    { rows: [] },
  );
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

/** The two averages, rounded, and the change between them. Neither list is empty: both sides have weeks with data. */
function figures(beforeValues: number[], nowValues: number[], decimals: number): { before: number; now: number; change: number } {
  const before = round(average(beforeValues)!, decimals);
  const now = round(average(nowValues)!, decimals);
  return { before, now, change: changeOf(before, now, decimals) };
}

/** Adds the status and the ranges to `compare`, or to `empty` when a side does not have enough data. */
function compareSides<T>(weeksWithData: string[], scope: Scope, compare: (before: DayRange, now: DayRange) => T, empty: T): T & Compared {
  const { before, now } = scope.kind === 'average' ? scope : firstAndLast(weeksWithData, scope.within);
  if (!hasEnough(weeksWithData, before) || !hasEnough(weeksWithData, now)) {
    return { ...empty, status: 'no_data_to_compare', beforeRange: before, nowRange: now };
  }
  return { ...compare(before, now), status: 'ok', beforeRange: before, nowRange: now };
}

/** Half of the weeks of the range, rounded up, and never more than 4. */
function hasEnough(weeksWithData: string[], range: DayRange | null): range is DayRange {
  if (range === null) return false;
  const needed = Math.min(MAX_WEEKS_NEEDED, Math.ceil(weekCount(range) / 2));
  return weeksWithData.filter((weekStart) => isIn(weekStart, range)).length >= needed;
}

/** Both null unless there are two different weeks. */
function firstAndLast(weeksWithData: string[], within: DayRange | null): { before: DayRange | null; now: DayRange | null } {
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
