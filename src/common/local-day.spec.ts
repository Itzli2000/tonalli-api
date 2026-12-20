import { toLocalDay } from './local-day';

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
