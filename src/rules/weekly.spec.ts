import { usualDayRange, usualRange, weeklyAverages } from './weekly';

// 2026-03-02 is a Monday. Made-up numbers.
const day = (date: string, value: number | null) => ({ day: date, value });

describe('weeklyAverages', () => {
  it('averages from Monday to Sunday, dividing by the days with data', () => {
    const days = [day('2026-03-02', 80), day('2026-03-04', null), day('2026-03-05', 81), day('2026-03-08', 82), day('2026-03-09', 90)];
    const [first, second] = weeklyAverages(days, '2026-03-15');
    expect(first).toEqual({ weekStart: '2026-03-02', value: 81, count: 3, lowConfidence: false, complete: true });
    expect(second).toMatchObject({ weekStart: '2026-03-09', value: 90 });
  });

  it('marks a week with fewer than 3 values as low confidence', () => {
    const [week] = weeklyAverages([day('2026-03-02', 80), day('2026-03-03', 81)], '2026-03-08');
    expect(week).toMatchObject({ value: 80.5, count: 2, lowConfidence: true });
  });

  it('keeps a week without data as null, even when none of its days came', () => {
    const weeks = weeklyAverages([day('2026-03-02', 80), day('2026-03-16', 79)], '2026-03-22');
    expect(weeks.map((w) => [w.weekStart, w.value, w.count])).toEqual([
      ['2026-03-02', 80, 1],
      ['2026-03-09', null, 0],
      ['2026-03-16', 79, 1],
    ]);
  });

  it('a week is complete only once its Sunday has passed', () => {
    const days = [day('2026-03-02', 80)];
    expect(weeklyAverages(days, '2026-03-07')[0].complete).toBe(false);
    expect(weeklyAverages(days, '2026-03-08')[0].complete).toBe(true);
  });

  it('ignores days after the last one', () => {
    expect(weeklyAverages([day('2026-03-02', 80), day('2026-03-04', 90)], '2026-03-03')).toMatchObject([{ value: 80, count: 1 }]);
  });

  it('has no weeks without days', () => {
    expect(weeklyAverages([], '2026-03-08')).toEqual([]);
  });
});

describe('usualRange', () => {
  const week = (value: number | null, complete = true) => ({ value, complete });

  it('is the middle half of the weeks, in any order', () => {
    expect(usualRange([80, 81, 82, 83, 84].map((v) => week(v)))).toEqual({ low: 81, high: 83 });
    expect(usualRange([83, 80, 84, 82, 81].map((v) => week(v)))).toEqual({ low: 81, high: 83 });
  });

  it('interpolates between two weeks, with one decimal', () => {
    expect(usualRange([80, 81, 82, 83].map((v) => week(v)))).toEqual({ low: 80.8, high: 82.3 });
  });

  it('ignores weeks without data and the incomplete one', () => {
    const weeks = [week(80), week(null), week(81), week(82), week(83), week(84), week(70, false)];
    expect(usualRange(weeks)).toEqual({ low: 81, high: 83 });
  });

  it('needs at least 4 complete weeks with data', () => {
    expect(usualRange([week(80), week(81), week(82), week(null), week(83, false)])).toBeNull();
  });

  it('is a single value when every week is equal', () => {
    expect(usualRange([80.1, 80.1, 80.1, 80.1].map((v) => week(v)))).toEqual({ low: 80.1, high: 80.1 });
  });
});

describe('usualDayRange', () => {
  const days = (...values: (number | null)[]) => values.map((value, i) => day(`2026-03-${String(i + 1).padStart(2, '0')}`, value));

  it('is the middle half of the days with data, in any order, with one decimal', () => {
    expect(usualDayRange(days(84, 80, null, 82, 81, 83, 88, 85, 86, null, 87))).toEqual({ low: 82, high: 86 });
    expect(usualDayRange(days(80, 81, 82, 83, 84, 85, 86, 87))).toEqual({ low: 81.8, high: 85.3 });
  });

  it('needs 8 days with data, so a period of 7 has none', () => {
    expect(usualDayRange(days(80, 81, 82, null, 83, 84, 85, 86))).toBeNull();
  });
});
