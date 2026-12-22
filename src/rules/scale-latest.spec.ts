import { addDays } from '../common/local-day';
import { latestWithChange } from './scale-latest';

// Made-up values.
const LATEST = '2026-12-10';
const before = (days: number, value: number | null) => ({ day: addDays(LATEST, -days), value });
const latest = (value: number) => ({ day: LATEST, value });

describe('latestWithChange', () => {
  const previousOf = (...days: number[]) =>
    latestWithChange([latest(50), ...days.map((n) => before(n, 40 + n))], 1).previousDay;

  it('compares with the day 30 days before', () => {
    expect(latestWithChange([before(40, 52), before(30, 51.2), before(20, 53), latest(50)], 1)).toEqual({
      value: 50, day: LATEST, change: -1.2, previousDay: addDays(LATEST, -30),
    });
  });

  it('takes the day closest to 30 days before', () => {
    expect(previousOf(33, 28)).toBe(addDays(LATEST, -28));
  });

  it('on a tie takes the more recent day, in any order', () => {
    expect(previousOf(31, 29)).toBe(addDays(LATEST, -29));
    expect(previousOf(29, 31)).toBe(addDays(LATEST, -29));
  });

  it('looks only between 15 and 45 days before', () => {
    expect([previousOf(15), previousOf(45)]).toEqual([addDays(LATEST, -15), addDays(LATEST, -45)]);
    expect([previousOf(14), previousOf(46)]).toEqual([null, null]);
  });

  it('has no change with only a day 10 days before', () => {
    expect(latestWithChange([before(10, 51), latest(50)], 1)).toEqual({ value: 50, day: LATEST, change: null, previousDay: null });
  });

  it('gives 0, never -0, when both are shown with the same figure', () => {
    const { change } = latestWithChange([before(30, 50.04), latest(49.96)], 1);
    expect(Object.is(change, 0)).toBe(true);
  });

  it('rounds both figures before the change', () => {
    expect(latestWithChange([before(30, 1600.4), latest(1601.6)], 0)).toMatchObject({ value: 1602, change: 2 });
    expect(latestWithChange([before(30, 50.04), latest(50.16)], 1)).toMatchObject({ value: 50.2, change: 0.2 });
  });

  it('skips days without a value, both as latest and as previous', () => {
    expect(latestWithChange([before(31, 51), before(30, null), before(1, 50), latest(0), before(-1, null)], 1)).toMatchObject({
      value: 0, day: LATEST, change: -51, previousDay: addDays(LATEST, -31),
    });
  });

  it('is all null without any value', () => {
    const empty = { value: null, day: null, change: null, previousDay: null };
    expect(latestWithChange([], 1)).toEqual(empty);
    expect(latestWithChange([before(1, null)], 1)).toEqual(empty);
  });
});
