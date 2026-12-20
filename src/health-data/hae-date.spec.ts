import { toLocalDay } from '../common/local-day';
import { InvalidHealthPayloadError, parseHaeDate } from './hae-date';

describe('parseHaeDate', () => {
  it('reads the narrow no-break space (U+202F) and a normal space before am/pm', () => {
    expect(parseHaeDate('2026-12-12 7:05:00\u202fam -0600').toISOString()).toBe('2026-12-12T13:05:00.000Z');
    expect(parseHaeDate('2026-12-12 7:05:00 am -0600').toISOString()).toBe('2026-12-12T13:05:00.000Z');
  });

  it('12 am is midnight and 12 pm is noon', () => {
    expect(parseHaeDate('2026-12-12 12:30:00 am -0600').toISOString()).toBe('2026-12-12T06:30:00.000Z');
    expect(parseHaeDate('2026-12-12 12:30:00 pm -0600').toISOString()).toBe('2026-12-12T18:30:00.000Z');
  });

  it('one second before and at midnight are different local days', () => {
    expect(toLocalDay(parseHaeDate('2026-12-11 11:59:59\u202fpm -0600'))).toBe('2026-12-11');
    expect(toLocalDay(parseHaeDate('2026-12-12 12:00:00\u202fam -0600'))).toBe('2026-12-12');
  });

  it('also reads a 24-hour clock, in case the iPhone is set to it', () => {
    expect(parseHaeDate('2026-12-12 19:05:00 -0600').toISOString()).toBe('2026-12-13T01:05:00.000Z');
  });

  it('throws InvalidHealthPayloadError on anything else', () => {
    for (const text of ['', '2026-12-12', '2026-12-12T07:05:00Z', '2026-12-12 13:05:00 pm -0600', 42]) {
      expect(() => parseHaeDate(text)).toThrow(InvalidHealthPayloadError);
    }
  });
});
