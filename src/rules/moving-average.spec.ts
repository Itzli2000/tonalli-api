import { movingAverage7 } from './moving-average';

const days = (values: (number | null)[]) =>
  values.map((value, i) => ({ day: `2026-03-${String(i + 1).padStart(2, '0')}`, value }));
const last = (values: (number | null)[]) => movingAverage7(days(values)).at(-1)?.value;

describe('movingAverage7', () => {
  it('is null with 3 values in the window and their average with 4', () => {
    expect(last([null, null, null, null, 10, 20, 30])).toBeNull();
    expect(last([null, null, null, 10, 20, 30, 40])).toBe(25);
  });

  it('counts 0 as a value', () => {
    expect(last([0, 10, 20, 30])).toBe(15);
  });

  it('leaves out what is older than 7 days', () => {
    expect(last([1000, 10, 10, 10, 10, 10, 10, 10])).toBe(10);
  });

  it('counts days by the calendar, not by position, when some are missing from the list', () => {
    const spread = ['2026-03-01', '2026-03-02', '2026-03-03', '2026-03-10'].map((day) => ({ day, value: 10 }));
    expect(movingAverage7(spread).at(-1)).toEqual({ day: '2026-03-10', value: null });
  });

  it('returns one point per day received', () => {
    expect(movingAverage7(days([1, null, 3])).map((p) => p.day)).toEqual(['2026-03-01', '2026-03-02', '2026-03-03']);
  });
});
