import { addDays, fromMexicoCityLocal, toLocalDay } from './local-day';

describe('toLocalDay', () => {
  it('puts 2026-12-20T05:30:00Z on 2026-12-19 (still the evening before in Mexico City)', () => {
    expect(toLocalDay(new Date('2026-12-20T05:30:00Z'))).toBe('2026-12-19');
  });

  it('puts 2026-12-20T06:00:00Z on 2026-12-20 (midnight in Mexico City, UTC-6 all year)', () => {
    expect(toLocalDay(new Date('2026-12-20T06:00:00Z'))).toBe('2026-12-20');
  });

  it('does not move summer dates: Mexico City has no daylight saving time since 2022', () => {
    expect(toLocalDay(new Date('2026-07-01T05:59:00Z'))).toBe('2026-06-30');
  });
});

describe('addDays', () => {
  it('crosses months, years and leap days in both directions', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });
});

describe('fromMexicoCityLocal', () => {
  it('turns 23:30 local into 05:30 UTC of the next day (UTC-6)', () => {
    expect(fromMexicoCityLocal('2026-03-10', '23:30:00').toISOString()).toBe('2026-03-11T05:30:00.000Z');
  });

  it('uses the offset of that day: -5 in summer 2022, before daylight saving time ended', () => {
    expect(fromMexicoCityLocal('2022-10-29', '12:00:00').toISOString()).toBe('2022-10-29T17:00:00.000Z');
    expect(fromMexicoCityLocal('2022-10-31', '12:00:00').toISOString()).toBe('2022-10-31T18:00:00.000Z');
  });

  it('takes the offset of the resulting instant: 04:00 on the morning daylight saving time ended is -6', () => {
    expect(fromMexicoCityLocal('2022-10-30', '04:00:00').toISOString()).toBe('2022-10-30T10:00:00.000Z');
  });

  it('round-trips with toLocalDay: a 23:30 weigh-in stays on its own day', () => {
    expect(toLocalDay(fromMexicoCityLocal('2026-03-10', '23:30:00'))).toBe('2026-03-10');
  });
});
