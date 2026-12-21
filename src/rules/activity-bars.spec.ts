import { addDays } from '../common/local-day';
import { activityBars, goalCount } from './activity-bars';

const FIRST = '2026-03-01';
const days = (values: (number | null)[]) => values.map((value, i) => ({ day: addDays(FIRST, i), value }));
const ninety = (value: (index: number) => number | null) => days(Array.from({ length: 90 }, (_, i) => value(i)));

describe('activityBars, the 90 days of today', () => {
  it('groups 90 days into 9 weeks and leaves the last 27 days one by one', () => {
    const bars = activityBars(ninety((i) => i), true);
    expect(bars).toHaveLength(36);
    expect(bars[0]).toEqual({ from: FIRST, to: addDays(FIRST, 6), value: 3, unit: 'week' });
    expect(bars[8]).toEqual({ from: addDays(FIRST, 56), to: addDays(FIRST, 62), value: 59, unit: 'week' });
    expect(bars[9]).toEqual({ from: addDays(FIRST, 63), to: addDays(FIRST, 63), value: 63, unit: 'day' });
    expect(bars[35]).toEqual({ from: addDays(FIRST, 89), to: addDays(FIRST, 89), value: 89, unit: 'day' });
  });

  it('averages a week only with 4 or more days with data, and divides by those days', () => {
    expect(activityBars(ninety((i) => (i < 3 ? 70 : null)), true)[0].value).toBeNull();
    expect(activityBars(ninety((i) => (i < 4 ? 70 : null)), true)[0].value).toBe(70);
  });

  it('counts 0 as a value and keeps a day without data as null', () => {
    const bars = activityBars(ninety((i) => (i === 89 ? null : 0)), true);
    expect(bars[0].value).toBe(0);
    expect(bars[34].value).toBe(0);
    expect(bars[35].value).toBeNull();
  });
});

describe('activityBars, any other period', () => {
  const all = (length: number) => days(Array.from({ length }, (_, i) => i));

  it.each([7, 30, 31])('draws %i days one by one', (length) => {
    const bars = activityBars(all(length), false);
    expect(bars).toHaveLength(length);
    expect(bars[0]).toEqual({ from: FIRST, to: FIRST, value: 0, unit: 'day' });
    expect(bars.every(({ from, to, unit }) => from === to && unit === 'day')).toBe(true);
  });

  it('draws 32 days by week, counted back from the last day, so only the first one is short', () => {
    const bars = activityBars(all(32), false);
    expect(bars).toHaveLength(5);
    expect(bars[0]).toEqual({ from: FIRST, to: addDays(FIRST, 3), value: 1.5, unit: 'week' });
    expect(bars[1]).toEqual({ from: addDays(FIRST, 4), to: addDays(FIRST, 10), value: 7, unit: 'week' });
    expect(bars[4]).toEqual({ from: addDays(FIRST, 25), to: addDays(FIRST, 31), value: 28, unit: 'week' });
  });

  it('draws 90 days of any other period by week', () => {
    const bars = activityBars(all(90), false);
    expect(bars).toHaveLength(13);
    expect(bars[0]).toMatchObject({ from: FIRST, to: addDays(FIRST, 5), unit: 'week' });
  });

  it('draws up to 26 weeks by week, and one day more by month', () => {
    const weekly = activityBars(all(182), false);
    expect(weekly).toHaveLength(26);
    expect(weekly.every(({ unit }) => unit === 'week')).toBe(true);
    expect(activityBars(all(183), false)[0].unit).toBe('month');
  });

  it('cuts the first and the last month by the period', () => {
    // From 2026-01-20 to 2026-08-07.
    const bars = activityBars(Array.from({ length: 200 }, (_, i) => ({ day: addDays('2026-01-20', i), value: i })), false);
    expect(bars).toHaveLength(8);
    expect(bars[0]).toEqual({ from: '2026-01-20', to: '2026-01-31', value: 5.5, unit: 'month' });
    expect(bars[1]).toMatchObject({ from: '2026-02-01', to: '2026-02-28' });
    expect(bars[7]).toEqual({ from: '2026-08-01', to: '2026-08-07', value: 196, unit: 'month' });
  });

  it('keeps apart the same month of two years', () => {
    const bars = activityBars(all(400), false);
    expect(bars).toHaveLength(14);
    expect([bars[0], bars[12]]).toMatchObject([{ from: '2026-03-01', to: '2026-03-31' }, { from: '2027-03-01', to: '2027-03-31' }]);
  });

  it('needs data in half of the days of each bar, rounded up', () => {
    const withData = (length: number, count: number, from = 0) =>
      activityBars(days(Array.from({ length }, (_, i) => (i >= from && i < from + count ? 70 : null))), false);
    // 32 days: a first week of 4 days, and then whole weeks.
    expect(withData(32, 1)[0].value).toBeNull();
    expect(withData(32, 2)[0].value).toBe(70);
    expect(withData(32, 3, 4)[1].value).toBeNull();
    expect(withData(32, 4, 4)[1].value).toBe(70);
    // 200 days: March has 31.
    expect(withData(200, 15)[0].value).toBeNull();
    expect(withData(200, 16)[0].value).toBe(70);
  });
});

describe('goalCount', () => {
  it('counts the days that reach the goal, the goal itself included, over the days with data', () => {
    expect(goalCount(days([99, 100, 101, null, 0]), 100)).toEqual({ reached: 2, withData: 4 });
  });

  it('is 0 of 0 without data', () => {
    expect(goalCount(days([null]), 100)).toEqual({ reached: 0, withData: 0 });
  });
});
