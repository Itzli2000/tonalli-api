import { addDays } from '../common/local-day';
import {
  changeOf,
  type Compared,
  comparedRanges,
  comparisonOf,
  compareCounts,
  compareDays,
  DAY_METRICS,
  type DayCounts,
  type RowsComparison,
  type Scope,
  scopeOf,
  type WeekCounts,
} from './comparison';
import { type DayRange, type PeriodKey, resolvePeriod } from './period';
import type { DayValue } from './weekly';

// Made-up numbers. Every range starts on a Monday, and 2026-06-14 is a Sunday.
const LAST_SUNDAY = '2026-06-14';
const range = (from: string, to: string): DayRange => ({ from, to });
const weekOf = (monday: string): DayRange => range(monday, addDays(monday, 6));

/** Two ranges of whole weeks, one after the other, that end on 2026-06-14. */
function twoRanges(beforeWeeks: number, nowWeeks: number): { before: DayRange; now: DayRange } {
  const now = range(addDays(LAST_SUNDAY, 1 - nowWeeks * 7), LAST_SUNDAY);
  return { before: range(addDays(now.from, -beforeWeeks * 7), addDays(now.from, -1)), now };
}

/** `perWeek` days with the same value in each of the first `weeks` weeks of a range. */
function fill(from: string, weeks: number, perWeek: number, value: number): DayValue[] {
  return Array.from({ length: weeks * 7 }, (_, i) => ({ day: addDays(from, i), value: i % 7 < perWeek ? value : null }));
}

const average = (sides: { before: DayRange | null; now: DayRange | null }): Scope => ({ kind: 'average', ...sides });
const firstLast = (within: DayRange | null): Scope => ({ kind: 'first_last', within });
const EMPTY = { status: 'no_data_to_compare', before: null, now: null, change: null };

describe('DAY_METRICS', () => {
  it('has the decimals of each metric and the days its weeks need', () => {
    expect(DAY_METRICS).toEqual({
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
    });
  });
});

describe('scopeOf', () => {
  const period = (key: PeriodKey, asOf = '2026-06-16') => resolvePeriod({ key, compare: true }, asOf, '2025-10-15');

  it.each<PeriodKey>(['90d'])('%s compares the average of the weeks before with this one', (key) => {
    const { previous, weeks } = period(key);
    expect(scopeOf(period(key))).toEqual({ kind: 'average', before: previous, now: weeks });
  });

  it.each<PeriodKey>(['7d', '30d'])('%s compares the average of the days before with these', (key) => {
    const { previous, days } = period(key);
    expect(scopeOf(period(key))).toEqual({ kind: 'average', unit: 'day', before: previous, now: days });
  });

  it.each<PeriodKey>(['ytd', 'all'])('%s compares its first week with its last one', (key) => {
    expect(scopeOf(period(key))).toEqual({ kind: 'first_last', within: period(key).weeks });
  });

  it('has nothing to look in when the year has no complete week', () => {
    expect(scopeOf(period('ytd', '2026-01-02'))).toEqual({ kind: 'first_last', within: null });
  });
});

describe('changeOf', () => {
  it('is the difference, without the noise of the floating point', () => {
    expect(changeOf(92.3, 90.9, 1)).toBe(-1.4);
    expect(changeOf(8000, 8250, 0)).toBe(250);
    expect(changeOf(90.9, 90.9, 1)).toBe(0);
  });
});

describe('compareDays, average against average', () => {
  // The worked examples of design 6.2.
  it.each<[string, keyof typeof DAY_METRICS, number, [number, number], [number, number], string]>([
    ['weight, 90 d, 5 of 13 weeks', 'weight', 13, [5, 1], [13, 1], 'ok'],
    ['body fat, 90 d, 3 of 13 weeks', 'bodyFat', 13, [3, 1], [13, 1], 'no_data_to_compare'],
    ['sleep, 30 d, 2 of 4 weeks with 4 nights', 'sleepMin', 4, [2, 4], [4, 7], 'ok'],
    ['steps, 7 d, 3 days', 'steps', 1, [1, 3], [1, 7], 'no_data_to_compare'],
    ['weight, 7 d, one weigh-in', 'weight', 1, [1, 1], [1, 6], 'ok'],
  ])('%s', (_, metric, weeks, [beforeWeeks, beforeDays], [nowWeeks, nowDays], status) => {
    const { before, now } = twoRanges(weeks, weeks);
    const days = [...fill(before.from, beforeWeeks, beforeDays, 400), ...fill(now.from, nowWeeks, nowDays, 410)];
    const figures = status === 'ok' ? { status, before: 400, now: 410, change: 10 } : EMPTY;
    expect(compareDays(days, metric, average({ before, now }))).toEqual({ ...figures, beforeRange: before, nowRange: now });
  });

  it.each([
    [1, 1],
    [2, 1],
    [3, 2],
    [4, 2],
    [5, 3],
    [6, 3],
    [7, 4],
    [13, 4],
  ])('a range of %i weeks needs %i with data, on both sides', (weeks, needed) => {
    const { before, now } = twoRanges(weeks, weeks);
    const status = (inBefore: number, inNow: number) =>
      compareDays([...fill(before.from, inBefore, 1, 90), ...fill(now.from, inNow, 1, 90)], 'weight', average({ before, now })).status;
    expect(status(needed, needed)).toBe('ok');
    expect(status(needed - 1, weeks)).toBe('no_data_to_compare');
    expect(status(weeks, needed - 1)).toBe('no_data_to_compare');
  });

  it('asks each side for the weeks of its own length', () => {
    const { before, now } = twoRanges(3, 20);
    const status = (inBefore: number, inNow: number) =>
      compareDays([...fill(before.from, inBefore, 1, 90), ...fill(now.from, inNow, 1, 90)], 'weight', average({ before, now })).status;
    expect(status(2, 5)).toBe('ok');
    expect(status(2, 4)).toBe('ok');
    expect(status(2, 3)).toBe('no_data_to_compare');
    expect(status(1, 5)).toBe('no_data_to_compare');
  });

  it('has nothing to compare when a side has no complete week, and keeps the range of the other', () => {
    const { before, now } = twoRanges(1, 1);
    const days = [...fill(before.from, 1, 7, 90), ...fill(now.from, 1, 7, 90)];
    expect(compareDays(days, 'weight', average({ before: null, now }))).toEqual({ ...EMPTY, beforeRange: null, nowRange: now });
    expect(compareDays(days, 'weight', average({ before, now: null }))).toEqual({ ...EMPTY, beforeRange: before, nowRange: null });
  });

  it('averages also the days of a week that is too short to count', () => {
    const { before, now } = twoRanges(2, 2);
    // Two full days of 8000 would move the average of 7 days of 5000 to 5667.
    const days = [...fill(before.from, 1, 7, 5000), ...fill(addDays(before.from, 7), 1, 2, 8000), ...fill(now.from, 2, 7, 6000)];
    expect(compareDays(days, 'steps', average({ before, now }))).toMatchObject({ status: 'ok', before: 5667, now: 6000, change: 333 });
  });

  it('averages by days, not by weeks', () => {
    const { before, now } = twoRanges(2, 2);
    const days = [...fill(before.from, 1, 1, 90), ...fill(addDays(before.from, 7), 1, 3, 86), ...fill(now.from, 2, 1, 85)];
    expect(compareDays(days, 'weight', average({ before, now })).before).toBe(87);
  });

  it('takes the change from the two rounded figures', () => {
    const { before, now } = twoRanges(1, 1);
    const compare = (first: number, second: number) =>
      compareDays([...fill(before.from, 1, 1, first), ...fill(now.from, 1, 1, second)], 'weight', average({ before, now }));
    expect(compare(92.34, 90.86)).toMatchObject({ before: 92.3, now: 90.9, change: -1.4 });
    // toBe tells 0 from -0, which the exact difference would give here.
    expect(compare(90.34, 90.32).change).toBe(0);
  });

  it('counts 0 as a value, and ignores the days outside the ranges', () => {
    const { before, now } = twoRanges(1, 1);
    const outside = [
      { day: addDays(before.from, -1), value: 9000 },
      { day: addDays(now.to, 1), value: 9000 },
    ];
    const days = [...outside, ...fill(before.from, 1, 7, 0), ...fill(now.from, 1, 7, 100)];
    expect(compareDays(days, 'steps', average({ before, now }))).toMatchObject({ status: 'ok', before: 0, now: 100, change: 100 });
  });
});

describe('by days', () => {
  const NOW_TO = '2026-06-17'; // a Wednesday
  /** Two ranges of `length` days, one after the other. */
  const sides = (length: number) => {
    const now = range(addDays(NOW_TO, 1 - length), NOW_TO);
    return { before: range(addDays(now.from, -length), addDays(now.from, -1)), now };
  };
  const byDay = (length: number): Scope => ({ kind: 'average', unit: 'day', ...sides(length) });
  /** The first `count` days of a range, with this value. */
  const first = (count: number, { from }: DayRange, value: number): DayValue[] =>
    Array.from({ length: count }, (_, i) => ({ day: addDays(from, i), value }));

  it.each<[number, keyof typeof DAY_METRICS, number]>([
    [7, 'weight', 1],
    [7, 'steps', 4],
    [30, 'weight', 2],
    [30, 'steps', 8],
    [31, 'steps', 8],
    [21, 'steps', 8],
    [20, 'steps', 4],
    [14, 'weight', 1],
    [5, 'steps', 4],
    [3, 'steps', 3],
    [1, 'steps', 1],
    [1, 'weight', 1],
  ])('%i days of %s need %i with a value, on both sides', (length, metric, needed) => {
    const { before, now } = sides(length);
    const status = (inBefore: number, inNow: number) =>
      compareDays([...first(inBefore, before, 90), ...first(inNow, now, 90)], metric, byDay(length)).status;
    expect(status(needed, needed)).toBe('ok');
    expect(status(needed - 1, length)).toBe('no_data_to_compare');
    expect(status(length, needed - 1)).toBe('no_data_to_compare');
  });

  it('divides by the days with a value: 30 days without 2 of them, by 28', () => {
    const { before, now } = sides(30);
    const days = [...first(30, before, 5000), ...first(30, now, 6000).map((day, i) => (i === 4 || i === 17 ? { ...day, value: null } : day))];
    days[59] = { ...days[59], value: 8800 };
    // (27 x 6000 + 8800) / 28
    expect(compareDays(days, 'steps', byDay(30))).toEqual({ status: 'ok', before: 5000, now: 6100, change: 1100, beforeRange: before, nowRange: now });
  });

  describe('compareCounts', () => {
    const counts = ({ from }: DayRange, length: number, all: number[]): DayCounts<'all'>[] =>
      Array.from({ length }, (_, i) => ({ day: addDays(from, i), counts: { all: all[i] ?? 0 } }));

    it('is the total by the days there are, by 7', () => {
      const { before, now } = sides(30);
      const data = [...counts(before, 30, [4, 4, 4]), ...counts(now, 30, [10, 0, 10])];
      // 12 / 30 * 7 and 20 / 30 * 7
      expect(compareCounts(data, ['all'], byDay(30))).toMatchObject({ status: 'ok', rows: [{ key: 'all', before: 2.8, now: 4.7, change: 1.9 }] });
    });

    it('needs half of the days, and divides by those there are', () => {
      const { before, now } = sides(7);
      const compared = (covered: number) =>
        compareCounts([...counts({ from: addDays(now.from, -covered), to: before.to }, covered, [2]), ...counts(now, 7, [3])], ['all'], byDay(7));
      expect(compared(4)).toMatchObject({ status: 'ok', rows: [{ key: 'all', before: 3.5, now: 3, change: -0.5 }] });
      expect(compared(3)).toEqual({ status: 'no_data_to_compare', rows: [], beforeRange: before, nowRange: now });
    });
  });
});

describe('compareDays, first week against last week', () => {
  const within = range('2026-04-06', LAST_SUNDAY); // 10 weeks

  it('takes the first and the last week with data of the metric, wherever they are', () => {
    // It starts in the second week, and has nothing in the last two.
    const days = [...fill('2026-04-13', 1, 2, 92), ...fill('2026-04-20', 5, 7, 70), ...fill('2026-05-25', 1, 3, 90)];
    expect(compareDays(days, 'weight', firstLast(within))).toEqual({
      status: 'ok',
      before: 92,
      now: 90,
      change: -2,
      beforeRange: weekOf('2026-04-13'),
      nowRange: weekOf('2026-05-25'),
    });
  });

  it('does not depend on the order of the days', () => {
    const days = [...fill('2026-05-25', 1, 3, 90), ...fill('2026-04-13', 1, 2, 92)];
    expect(compareDays(days, 'weight', firstLast(within))).toMatchObject({ before: 92, now: 90 });
  });

  it('skips a week with fewer days than the metric needs', () => {
    const days = [...fill('2026-04-06', 1, 3, 9000), ...fill('2026-04-13', 1, 4, 5000), ...fill('2026-06-01', 1, 4, 6000), ...fill('2026-06-08', 1, 3, 9000)];
    expect(compareDays(days, 'steps', firstLast(within))).toMatchObject({
      before: 5000,
      now: 6000,
      beforeRange: weekOf('2026-04-13'),
      nowRange: weekOf('2026-06-01'),
    });
  });

  it('ignores the weeks outside the range', () => {
    const days = [...fill('2026-03-30', 1, 7, 99), ...fill('2026-04-06', 1, 7, 91), ...fill('2026-06-08', 1, 7, 90), ...fill('2026-06-15', 1, 7, 80)];
    expect(compareDays(days, 'weight', firstLast(within))).toMatchObject({ before: 91, now: 90 });
  });

  it('needs two different weeks', () => {
    const nothing = { ...EMPTY, beforeRange: null, nowRange: null };
    expect(compareDays(fill('2026-05-04', 1, 7, 90), 'weight', firstLast(within))).toEqual(nothing);
    expect(compareDays([], 'weight', firstLast(within))).toEqual(nothing);
    expect(compareDays(fill('2026-05-04', 3, 7, 90), 'weight', firstLast(null))).toEqual(nothing);
  });
});

describe('compareCounts', () => {
  type Key = 'all' | 'legs';
  const weeks = (from: string, counts: Record<Key, number>[]): WeekCounts<Key>[] =>
    counts.map((week, i) => ({ weekStart: addDays(from, i * 7), counts: week }));
  const same = (count: number, all: number, legs: number) => Array.from({ length: count }, () => ({ all, legs }));

  it('divides by the weeks that exist, not by those of the range', () => {
    const { before, now } = twoRanges(13, 13);
    // 12 sessions in the 6 weeks since the history starts, against 39 in 13.
    const data = [...weeks(addDays(before.from, 49), same(6, 2, 1)), ...weeks(now.from, same(13, 3, 1))];
    expect(compareCounts(data, ['all'], average({ before, now }))).toEqual({
      status: 'ok',
      rows: [{ key: 'all', before: 2, now: 3, change: 1 }],
      beforeRange: before,
      nowRange: now,
    });
  });

  it('has one row per key, in the order received, with one decimal and 0 as a value', () => {
    const { before, now } = twoRanges(3, 3);
    const data = [
      ...weeks(before.from, [{ all: 4, legs: 0 }, { all: 3, legs: 0 }, { all: 3, legs: 0 }]),
      ...weeks(now.from, [{ all: 5, legs: 0.5 }, { all: 3, legs: 0 }, { all: 3, legs: 0 }]),
    ];
    // 10 / 3 and 11 / 3; the exact change, 0.333, would be 0.3.
    expect(compareCounts(data, ['legs', 'all'], average({ before, now })).rows).toEqual([
      { key: 'legs', before: 0, now: 0.2, change: 0.2 },
      { key: 'all', before: 3.3, now: 3.7, change: 0.4 },
    ]);
  });

  it('has no rows without enough weeks', () => {
    const { before, now } = twoRanges(13, 13);
    const data = [...weeks(addDays(before.from, 70), same(3, 2, 1)), ...weeks(now.from, same(13, 3, 1))];
    expect(compareCounts(data, ['all', 'legs'], average({ before, now }))).toEqual({
      status: 'no_data_to_compare',
      rows: [],
      beforeRange: before,
      nowRange: now,
    });
  });

  it('first against last: the counts of a single week, not an average', () => {
    const data = weeks('2026-05-04', [{ all: 9, legs: 9 }, { all: 2, legs: 1 }, { all: 7, legs: 7 }, { all: 5, legs: 0 }, { all: 9, legs: 9 }]);
    expect(compareCounts(data, ['all', 'legs'], firstLast(range('2026-05-11', '2026-05-31')))).toEqual<RowsComparison<Key>>({
      status: 'ok',
      rows: [
        { key: 'all', before: 2, now: 5, change: 3 },
        { key: 'legs', before: 1, now: 0, change: -1 },
      ],
      beforeRange: weekOf('2026-05-11'),
      nowRange: weekOf('2026-05-25'),
    });
  });

  it('first against last: has no rows and no dates with one week', () => {
    expect(compareCounts(weeks('2026-05-04', same(1, 2, 1)), ['all'], firstLast(range('2026-05-04', '2026-05-31')))).toEqual({
      status: 'no_data_to_compare',
      rows: [],
      beforeRange: null,
      nowRange: null,
    });
  });
});

describe('comparedRanges', () => {
  const compared = (before: string, now: string): Compared => ({ status: 'ok', beforeRange: weekOf(before), nowRange: weekOf(now) });
  const without: Compared = { status: 'no_data_to_compare', beforeRange: weekOf('2026-01-05'), nowRange: weekOf('2026-06-08') };

  it('goes from the earliest to the latest week of those that compare', () => {
    const all = [compared('2026-03-02', '2026-05-04'), without, compared('2026-02-02', '2026-04-06'), compared('2026-04-06', '2026-06-01')];
    expect(comparedRanges(all)).toEqual({ beforeRange: weekOf('2026-02-02'), nowRange: weekOf('2026-06-01') });
  });

  it('is empty when none compares', () => {
    expect(comparedRanges([without])).toEqual({ beforeRange: null, nowRange: null });
    expect(comparedRanges([])).toEqual({ beforeRange: null, nowRange: null });
  });
});

describe('comparisonOf', () => {
  const ok = (before: string, now: string): Compared => ({ status: 'ok', beforeRange: weekOf(before), nowRange: weekOf(now) });

  it('in an average, has the two ranges of the scope, whatever the metrics say', () => {
    const { before, now } = twoRanges(4, 4);
    expect(comparisonOf(average({ before, now }), [])).toEqual({ kind: 'average', beforeRange: before, nowRange: now });
    expect(comparisonOf(average({ before: null, now }), [])).toEqual({ kind: 'average', beforeRange: null, nowRange: now });
  });

  it('in first against last, goes from the earliest to the latest week of the metrics', () => {
    const all = [ok('2026-02-02', '2026-04-06'), ok('2026-03-02', '2026-06-01')];
    expect(comparisonOf(firstLast(range('2026-01-05', LAST_SUNDAY)), all)).toEqual({
      kind: 'first_last',
      beforeRange: weekOf('2026-02-02'),
      nowRange: weekOf('2026-06-01'),
    });
  });
});
