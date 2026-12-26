import { byDays, completeWeeks, type DayRange, exerciseRange, lastDayOf, lastSunday, type Period, type PeriodKey, resolvePeriod, stageWeeks, weekCount } from './period';

const resolve = (key: PeriodKey, asOf: string, firstDay: string | null = '2025-10-15'): Period =>
  resolvePeriod({ key, compare: false }, asOf, firstDay);
const exercise = (key: PeriodKey, today: string, firstDay: string | null = '2025-10-15'): DayRange =>
  exerciseRange({ key, compare: false }, today, firstDay);
const range = (from: string, to: string): DayRange => ({ from, to });

describe('lastSunday', () => {
  it.each([
    ['a Tuesday', '2026-06-16', '2026-06-14'],
    ['a Sunday, itself', '2026-06-14', '2026-06-14'],
    ['a Saturday', '2026-06-13', '2026-06-07'],
  ])('of %s', (_, asOf, expected) => {
    expect(lastSunday(asOf)).toBe(expected);
  });
});

describe('completeWeeks', () => {
  it('is the same range when it goes from a Monday to a Sunday', () => {
    expect(completeWeeks(range('2026-06-01', '2026-06-14'))).toEqual(range('2026-06-01', '2026-06-14'));
  });

  it('leaves out the days before the first Monday and after the last Sunday', () => {
    expect(completeWeeks(range('2026-04-01', '2026-05-20'))).toEqual(range('2026-04-06', '2026-05-17'));
  });

  it.each([
    ['six days from a Monday', '2026-06-01', '2026-06-06'],
    ['six days up to a Sunday', '2026-06-02', '2026-06-07'],
    ['twelve days around two cut weeks', '2026-06-02', '2026-06-13'],
    ['one day', '2026-06-03', '2026-06-03'],
  ])('is null for %s', (_, from, to) => {
    expect(completeWeeks(range(from, to))).toBeNull();
  });
});

describe('weekCount', () => {
  it('counts the weeks of a range, and 0 without one', () => {
    expect(weekCount(range('2026-06-08', '2026-06-14'))).toBe(1);
    expect(weekCount(range('2026-03-16', '2026-06-14'))).toBe(13);
    expect(weekCount(null)).toBe(0);
  });
});

describe('resolvePeriod', () => {
  // The table of design 5.2: today is Wednesday 2026-06-17.
  it.each<[PeriodKey, DayRange, DayRange, DayRange | null]>([
    ['90d', range('2026-03-19', '2026-06-16'), range('2026-03-16', '2026-06-14'), range('2025-12-15', '2026-03-15')],
    ['ytd', range('2026-01-01', '2026-06-16'), range('2026-01-05', '2026-06-14'), null],
  ])('%s on a Wednesday', (key, days, weeks, previous) => {
    expect(resolve(key, '2026-06-16')).toEqual({ key, days, weeks, previous });
  });

  it('on a Sunday, does not count the week in progress', () => {
    expect(resolve('90d', '2026-06-13').weeks?.to).toBe('2026-06-07');
  });

  it('on a Monday, counts the week that ended yesterday', () => {
    expect(resolve('90d', '2026-06-14').weeks?.to).toBe('2026-06-14');
  });

  describe('by days', () => {
    const byDay = (key: PeriodKey, days: DayRange, previous: DayRange) => ({ key, unit: 'day', days, weeks: null, previous });

    it.each<[string, PeriodKey, string, DayRange, DayRange]>([
      ['on a Wednesday', '7d', '2026-06-16', range('2026-06-11', '2026-06-17'), range('2026-06-04', '2026-06-10')],
      ['on a Wednesday', '30d', '2026-06-16', range('2026-05-19', '2026-06-17'), range('2026-04-19', '2026-05-18')],
      ['on January 2', '7d', '2026-01-01', range('2025-12-27', '2026-01-02'), range('2025-12-20', '2025-12-26')],
      ['on March 1 after a leap day', '30d', '2028-02-29', range('2028-02-01', '2028-03-01'), range('2028-01-02', '2028-01-31')],
    ])('%s, %s ends today and compares as many days before', (_, key, asOf, days, previous) => {
      expect(resolve(key, asOf)).toEqual(byDay(key, days, previous));
    });

    it('does not depend on the first day with data', () => {
      expect(resolve('7d', '2026-06-16', null)).toEqual(resolve('7d', '2026-06-16', '2026-06-15'));
    });
  });

  describe('ytd', () => {
    it('has no complete week on the first days of January', () => {
      expect(resolve('ytd', '2026-01-01')).toEqual({ key: 'ytd', days: range('2026-01-01', '2026-01-01'), weeks: null, previous: null });
      expect(resolve('ytd', '2026-01-10').weeks).toBeNull();
    });

    it('starts on the first Monday of the year', () => {
      expect(resolve('ytd', '2026-01-11').weeks).toEqual(range('2026-01-05', '2026-01-11'));
    });

    it('on January 1, is still the year of yesterday', () => {
      expect(resolve('ytd', '2025-12-31')).toMatchObject({
        days: range('2025-01-01', '2025-12-31'),
        weeks: range('2025-01-06', '2025-12-28'),
      });
    });
  });

  describe('all', () => {
    it('starts on the first day with data, and its weeks on the Monday of that day', () => {
      expect(resolve('all', '2026-06-16', '2025-10-15')).toEqual({
        key: 'all',
        days: range('2025-10-15', '2026-06-16'),
        weeks: range('2025-10-13', '2026-06-14'),
        previous: null,
      });
    });

    it('has no complete week when the data starts in the current one', () => {
      expect(resolve('all', '2026-06-16', '2026-06-15')).toMatchObject({ days: range('2026-06-15', '2026-06-16'), weeks: null });
    });

    it('without data, covers the same as 90d but has no previous period', () => {
      const { days, weeks } = resolve('90d', '2026-06-16');
      expect(resolve('all', '2026-06-16', null)).toEqual({ key: 'all', days, weeks, previous: null });
    });
  });
});

describe('custom', () => {
  const custom = (from: string, to: string) => resolvePeriod({ key: 'custom', compare: true, from, to }, '2026-06-16', '2025-10-15');

  it('from Wednesday to Wednesday, takes the complete weeks inside, against as many before', () => {
    // The custom row of design 5.2.
    expect(custom('2026-04-01', '2026-05-20')).toEqual({
      key: 'custom',
      days: range('2026-04-01', '2026-05-20'),
      weeks: range('2026-04-06', '2026-05-17'),
      previous: range('2026-02-23', '2026-04-05'),
    });
  });

  it('with whole weeks, keeps them as they are', () => {
    expect(custom('2026-04-20', '2026-05-31')).toMatchObject({ weeks: range('2026-04-20', '2026-05-31'), previous: range('2026-03-09', '2026-04-19') });
  });

  it.each([
    ['one day', '2026-05-06', '2026-05-06', '2026-05-05', '2026-05-05'],
    ['six days', '2026-05-06', '2026-05-11', '2026-04-30', '2026-05-05'],
    ['31 days', '2026-05-01', '2026-05-31', '2026-03-31', '2026-04-30'],
  ])('with %s, goes by days: its two dates, against as many days before', (_, from, to, previousFrom, previousTo) => {
    expect(custom(from, to)).toEqual({ key: 'custom', unit: 'day', days: range(from, to), weeks: null, previous: range(previousFrom, previousTo) });
  });

  it('with 32 days, goes by weeks', () => {
    expect(custom('2026-05-01', '2026-06-01')).toEqual({
      key: 'custom',
      days: range('2026-05-01', '2026-06-01'),
      weeks: range('2026-05-04', '2026-05-31'),
      previous: range('2026-04-06', '2026-05-03'),
    });
  });

  it('needs its two dates', () => {
    expect(() => resolvePeriod({ key: 'custom', compare: false }, '2026-06-16', null)).toThrow('custom needs from and to');
  });
});

describe('byDays', () => {
  it.each<[PeriodKey, boolean]>([['7d', true], ['30d', true], ['90d', false], ['ytd', false], ['all', false]])('%s: %s', (key, expected) => {
    expect(byDays({ key, compare: false })).toBe(expected);
  });
});

describe('lastDayOf', () => {
  it('is today in 7d and 30d, and yesterday in the rest, dates of your choice included', () => {
    const last = (key: PeriodKey) => lastDayOf({ key, compare: false, from: '2026-06-01', to: '2026-06-05' }, '2026-06-16');
    expect([last('7d'), last('30d')]).toEqual(['2026-06-17', '2026-06-17']);
    expect([last('90d'), last('ytd'), last('all'), last('custom')]).toEqual(Array(4).fill('2026-06-16'));
  });
});

describe('exerciseRange', () => {
  it.each<[PeriodKey, string]>([
    ['7d', '2026-06-11'],
    ['30d', '2026-05-19'],
    ['90d', '2026-03-20'],
    ['ytd', '2026-01-01'],
    ['all', '2025-10-15'],
  ])('%s ends today', (key, from) => {
    expect(exercise(key, '2026-06-17')).toEqual(range(from, '2026-06-17'));
  });

  it('on January 1, ytd is the year of today', () => {
    expect(exercise('ytd', '2026-01-01')).toEqual(range('2026-01-01', '2026-01-01'));
  });

  it('custom is its two dates', () => {
    expect(exerciseRange({ key: 'custom', compare: false, from: '2026-04-01', to: '2026-05-20' }, '2026-06-17', null)).toEqual(
      range('2026-04-01', '2026-05-20'),
    );
  });

  it('without sessions, all covers the same as 90d', () => {
    expect(exercise('all', '2026-06-17', null)).toEqual(range('2026-03-20', '2026-06-17'));
  });
});

describe('stageWeeks', () => {
  // asOf is Tuesday 2026-12-22, so the last complete week ends on Sunday the 20th.
  const weeksOf = (startsOn: string, endsOn: string | null) => stageWeeks({ startsOn, endsOn }, '2026-12-22');

  it.each<[string, string, string | null, DayRange | null]>([
    ['an open stage reaches the last complete week', '2026-11-02', null, range('2026-11-02', '2026-12-20')],
    ['a stage that starts on a Wednesday starts the next Monday', '2026-11-04', '2026-11-29', range('2026-11-09', '2026-11-29')],
    ['a stage that ends on a Saturday ends the Sunday before', '2026-11-02', '2026-11-21', range('2026-11-02', '2026-11-15')],
    ['a stage whose end is after asOf stops at the last complete week', '2026-12-01', '2027-01-10', range('2026-12-07', '2026-12-20')],
    ['a stage of 6 days has no week', '2026-11-02', '2026-11-07', null],
    ['a stage of exactly one week has it', '2026-11-02', '2026-11-08', range('2026-11-02', '2026-11-08')],
    ['a stage that starts in the future has no week', '2026-12-28', null, null],
    ['an open stage that starts in the current week has no week yet', '2026-12-21', null, null],
  ])('%s', (_, startsOn, endsOn, expected) => {
    expect(weeksOf(startsOn, endsOn)).toEqual(expected);
  });
});
