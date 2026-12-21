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
});
