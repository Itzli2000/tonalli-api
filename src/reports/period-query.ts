import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../common/api-error';
import { addDays } from '../common/local-day';
import { yesterdayInMexicoCity } from '../daily/yesterday';
import { PERIOD_KEYS, type PeriodQuery } from '../rules/period';

export const DEFAULT_PERIOD: PeriodQuery = { key: '90d', compare: false };

/** The longest period of dates of your choice, both days counted (design 5.2). */
const MAX_CUSTOM_DAYS = 1830;

/**
 * Reads `period`, `from`, `to` and `compare` from the query of a route; 90 days without comparison by
 * default. Anything malformed is an error, not the default. A route without `compare: true` refuses
 * the parameter. `now` decides yesterday, the last day `to` can be.
 */
export function parsePeriodQuery(query: Record<string, unknown>, options: { compare?: boolean; now?: Date } = {}): PeriodQuery {
  const { period = '90d', compare, from, to } = query;
  const key = PERIOD_KEYS.find((known) => known === period);
  if (key === undefined) throw invalidPeriod(`period must be one of ${PERIOD_KEYS.join(', ')}`);
  const dates = key === 'custom' ? customDates(from, to, yesterdayInMexicoCity(options.now ?? new Date())) : {};
  if (key !== 'custom' && (from !== undefined || to !== undefined)) throw invalidPeriod(`from and to do not go with period=${key}`);
  if (compare === undefined) return { key, compare: false, ...dates };
  if (!options.compare) throw invalidPeriod('this route does not take compare');
  if (compare !== 'previous' && compare !== 'none') throw invalidPeriod('compare must be previous or none');
  return { key, compare: compare === 'previous', ...dates };
}

/** Two real days, in order, up to yesterday, and at most 1,830 days. */
function customDates(from: unknown, to: unknown, asOf: string): { from: string; to: string } {
  if (!isDay(from) || !isDay(to)) throw invalidPeriod('period=custom needs from and to, as YYYY-MM-DD');
  if (from > to) throw invalidPeriod('from must not be after to');
  if (to > asOf) throw invalidPeriod('to must not be after yesterday');
  if (addDays(from, MAX_CUSTOM_DAYS - 1) < to) throw invalidPeriod(`a period has at most ${MAX_CUSTOM_DAYS} days`);
  return { from, to };
}

/** YYYY-MM-DD of a day that exists: February 30 would move to March. */
function isDay(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && addDays(value, 0) === value;
}

function invalidPeriod(message: string): ApiError {
  return new ApiError('INVALID_PERIOD', HttpStatus.BAD_REQUEST, message);
}
