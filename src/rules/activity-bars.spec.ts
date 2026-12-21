import { addDays } from '../common/local-day';
import { activityBars, goalCount } from './activity-bars';

const FIRST = '2026-03-01';
const days = (values: (number | null)[]) => values.map((value, i) => ({ day: addDays(FIRST, i), value }));
const ninety = (value: (index: number) => number | null) => days(Array.from({ length: 90 }, (_, i) => value(i)));

describe('activityBars', () => {
  it('groups 90 days into 9 weeks and leaves the last 27 days one by one', () => {
    const bars = activityBars(ninety((i) => i));
    expect(bars).toHaveLength(36);
    expect(bars[0]).toEqual({ from: FIRST, to: addDays(FIRST, 6), value: 3 });
    expect(bars[8]).toEqual({ from: addDays(FIRST, 56), to: addDays(FIRST, 62), value: 59 });
    expect(bars[9]).toEqual({ from: addDays(FIRST, 63), to: addDays(FIRST, 63), value: 63 });
    expect(bars[35]).toEqual({ from: addDays(FIRST, 89), to: addDays(FIRST, 89), value: 89 });
  });

  it('averages a week only with 4 or more days with data, and divides by those days', () => {
    expect(activityBars(ninety((i) => (i < 3 ? 70 : null)))[0].value).toBeNull();
    expect(activityBars(ninety((i) => (i < 4 ? 70 : null)))[0].value).toBe(70);
  });

  it('counts 0 as a value and keeps a day without data as null', () => {
    const bars = activityBars(ninety((i) => (i === 89 ? null : 0)));
    expect(bars[0].value).toBe(0);
    expect(bars[34].value).toBe(0);
    expect(bars[35].value).toBeNull();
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
