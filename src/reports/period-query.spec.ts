import { ApiError } from '../common/api-error';
import { parsePeriodQuery } from './period-query';

function errorOf(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

function expectInvalid(run: () => unknown): void {
  const error = errorOf(run);
  expect(error).toBeInstanceOf(ApiError);
  expect((error as ApiError).code).toBe('INVALID_PERIOD');
  expect((error as ApiError).getStatus()).toBe(400);
}

describe('parsePeriodQuery', () => {
  it('is 90 days without comparison by default', () => {
    expect(parsePeriodQuery({})).toEqual({ key: '90d', compare: false });
    expect(parsePeriodQuery({}, { compare: true })).toEqual({ key: '90d', compare: false });
  });

  it.each(['7d', '30d', '90d', 'ytd', 'all'])('reads period=%s', (period) => {
    expect(parsePeriodQuery({ period })).toEqual({ key: period, compare: false });
  });

  it('reads compare where it is allowed', () => {
    expect(parsePeriodQuery({ period: '30d', compare: 'previous' }, { compare: true })).toEqual({ key: '30d', compare: true });
    expect(parsePeriodQuery({ compare: 'none' }, { compare: true })).toEqual({ key: '90d', compare: false });
  });

  it.each<[string, Record<string, unknown>]>([
    ['an unknown period', { period: '8d' }],
    ['an empty period', { period: '' }],
    ['a repeated period', { period: ['7d', '7d'] }],
    ['an unknown compare', { compare: 'yes' }],
    ['an empty compare', { compare: '' }],
    ['a repeated compare', { compare: ['previous', 'previous'] }],
    ['from without dates of your choice', { period: '30d', from: '2026-04-01' }],
    ['to without dates of your choice', { period: '30d', to: '2026-05-20' }],
    ['from without a period', { from: '2026-04-01' }],
  ])('refuses %s', (_, query) => {
    expectInvalid(() => parsePeriodQuery(query, { compare: true }));
  });

  it.each(['previous', 'none'])('refuses compare=%s where there is no comparison', (compare) => {
    expectInvalid(() => parsePeriodQuery({ compare }));
    expectInvalid(() => parsePeriodQuery({ compare }, { compare: false }));
  });

  describe('custom', () => {
    // Today is 2026-06-17 in Mexico City, so the last day that can be asked for is the 16th.
    const now = new Date('2026-06-17T18:00:00Z');
    const parse = (query: Record<string, unknown>, compare = true) => parsePeriodQuery({ period: 'custom', ...query }, { compare, now });

    it('reads its two dates, with or without compare', () => {
      expect(parse({ from: '2026-04-01', to: '2026-05-20' })).toEqual({ key: 'custom', compare: false, from: '2026-04-01', to: '2026-05-20' });
      expect(parse({ from: '2026-04-01', to: '2026-05-20', compare: 'previous' })).toEqual({
        key: 'custom', compare: true, from: '2026-04-01', to: '2026-05-20',
      });
    });

    it('takes one day, yesterday, and up to 1,830 days', () => {
      expect(parse({ from: '2026-06-16', to: '2026-06-16' })).toMatchObject({ from: '2026-06-16', to: '2026-06-16' });
      expect(parse({ from: '2021-06-13', to: '2026-06-16' })).toMatchObject({ from: '2021-06-13' });
    });

    it.each<[string, Record<string, unknown>]>([
      ['without dates', {}],
      ['without to', { from: '2026-04-01' }],
      ['without from', { to: '2026-05-20' }],
      ['February 30', { from: '2026-02-30', to: '2026-05-20' }],
      ['month 13', { from: '2026-13-45', to: '2026-05-20' }],
      ['January 32', { from: '2026-01-01', to: '2026-01-32' }],
      ['a date without its zeros', { from: '2026-4-01', to: '2026-05-20' }],
      ['a repeated date', { from: ['2026-04-01', '2026-04-02'], to: '2026-05-20' }],
      ['from after to', { from: '2026-05-21', to: '2026-05-20' }],
      ['to today', { from: '2026-06-01', to: '2026-06-17' }],
      ['1,831 days', { from: '2021-06-12', to: '2026-06-16' }],
    ])('refuses %s', (_, query) => {
      expectInvalid(() => parse(query));
    });

    it('refuses compare where the route does not take it', () => {
      expectInvalid(() => parse({ from: '2026-04-01', to: '2026-05-20', compare: 'none' }, false));
      expect(parse({ from: '2026-04-01', to: '2026-05-20' }, false)).toMatchObject({ key: 'custom', compare: false });
    });
  });
});
