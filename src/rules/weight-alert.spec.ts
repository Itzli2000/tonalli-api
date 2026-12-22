import { addDays } from '../common/local-day';
import { weightAlert } from './weight-alert';
import type { DayValue } from './weekly';

// Made-up values. The last day is Sunday 2026-12-20, so its week (from the 14th) is complete.
const AS_OF = '2026-12-20';
const LIMIT = 70;
const ABOVE = 71;
const UNDER = 69;

/** One weigh-in on each Monday, the last one in the week of `AS_OF`; null is a week without weigh-ins. */
const weeks = (...values: (number | null)[]): DayValue[] =>
  values.map((value, i) => ({ day: addDays('2026-12-14', -7 * (values.length - 1 - i)), value }));

describe('weightAlert', () => {
  it('warns after 3 weeks above the limit, since the Monday of the first one', () => {
    expect(weightAlert(weeks(UNDER, ABOVE, ABOVE, ABOVE), LIMIT, 3, AS_OF)).toEqual({
      weeksAbove: 3, limitKg: LIMIT, since: '2026-11-30',
    });
  });

  it('says nothing after 2', () => {
    expect(weightAlert(weeks(UNDER, ABOVE, ABOVE), LIMIT, 3, AS_OF)).toBeNull();
  });

  it('counts the whole streak when it is longer than needed', () => {
    expect(weightAlert(weeks(ABOVE, ABOVE, ABOVE, ABOVE), LIMIT, 2, AS_OF)).toMatchObject({ weeksAbove: 4, since: '2026-11-23' });
  });

  it('neither counts nor breaks on a week without weigh-ins', () => {
    expect(weightAlert(weeks(ABOVE, null, ABOVE, ABOVE), LIMIT, 3, AS_OF)).toMatchObject({ weeksAbove: 3, since: '2026-11-23' });
  });

  it('keeps the streak while the latest weeks have no weigh-ins', () => {
    expect(weightAlert(weeks(ABOVE, ABOVE, ABOVE, null, null), LIMIT, 3, AS_OF)).toMatchObject({ weeksAbove: 3, since: '2026-11-16' });
  });

  it.each([UNDER, LIMIT])('ends the streak on a week at %s', (value) => {
    expect(weightAlert(weeks(ABOVE, value, ABOVE, ABOVE), LIMIT, 3, AS_OF)).toBeNull();
  });

  it.each([
    [80.04, false],
    [80.06, true],
  ])('compares the average as Cuerpo shows it: %s is above 80: %s', (value, isAbove) => {
    expect(weightAlert(weeks(value, value), 80, 2, AS_OF) !== null).toBe(isAbove);
  });

  it('averages the weigh-ins of each week', () => {
    const days = [...weeks(ABOVE, ABOVE), { day: '2026-12-15', value: 68 }];
    expect(weightAlert(days, LIMIT, 2, AS_OF)).toBeNull();
  });

  it('never counts the current week', () => {
    const current = { day: '2026-12-21', value: ABOVE };
    expect(weightAlert([...weeks(ABOVE, ABOVE), current], LIMIT, 3, '2026-12-22')).toBeNull();
    expect(weightAlert([...weeks(ABOVE, ABOVE), { ...current, value: UNDER }], LIMIT, 2, '2026-12-22')).toMatchObject({
      weeksAbove: 2,
    });
  });

  it('needs as many weeks as the settings say, from 2 to 8', () => {
    const eight = weeks(...Array<number>(8).fill(ABOVE));
    expect(weightAlert(eight, LIMIT, 8, AS_OF)).toMatchObject({ weeksAbove: 8 });
    expect(weightAlert(eight.slice(1), LIMIT, 8, AS_OF)).toBeNull();
    expect(weightAlert(eight.slice(6), LIMIT, 2, AS_OF)).toMatchObject({ weeksAbove: 2 });
    expect(weightAlert(eight.slice(7), LIMIT, 2, AS_OF)).toBeNull();
  });

  it('is null without a limit or without weigh-ins', () => {
    expect(weightAlert(weeks(ABOVE, ABOVE, ABOVE), null, 3, AS_OF)).toBeNull();
    expect(weightAlert([], LIMIT, 3, AS_OF)).toBeNull();
  });
});
