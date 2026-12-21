import { usualRange, weeklyAverages } from './weekly';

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

  it('goes from the lowest to the highest complete week', () => {
    expect(usualRange([week(80), week(null), week(78), week(79), week(70, false)])).toEqual({ low: 78, high: 80 });
  });

  it('needs at least 2 complete weeks with data', () => {
    expect(usualRange([week(80), week(null), week(78, false)])).toBeNull();
  });
});
