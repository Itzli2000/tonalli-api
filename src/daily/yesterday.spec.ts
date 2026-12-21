import { yesterdayInMexicoCity } from './yesterday';

describe('yesterdayInMexicoCity', () => {
  it('at 23:30 in Mexico City, already the next day in UTC, is still the local yesterday', () => {
    expect(yesterdayInMexicoCity(new Date('2026-12-21T05:30:00Z'))).toBe('2026-12-19');
  });

  it('moves at local midnight', () => {
    expect(yesterdayInMexicoCity(new Date('2026-12-21T06:00:00Z'))).toBe('2026-12-20');
  });

  it('crosses months and years', () => {
    expect(yesterdayInMexicoCity(new Date('2027-01-01T18:00:00Z'))).toBe('2026-12-31');
  });
});
