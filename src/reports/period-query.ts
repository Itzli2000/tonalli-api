import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../common/api-error';
import { PERIOD_KEYS, type PeriodQuery } from '../rules/period';

export const DEFAULT_PERIOD: PeriodQuery = { key: '90d', compare: false };

/**
 * Reads `period` and `compare` from the query of a route; 90 days without comparison by default.
 * Anything malformed is an error, not the default. A route without `compare: true` refuses the parameter.
 */
export function parsePeriodQuery(query: Record<string, unknown>, options: { compare?: boolean } = {}): PeriodQuery {
  const { period = '90d', compare, from, to } = query;
  const key = PERIOD_KEYS.find((known) => known === period);
  if (key === undefined) throw invalidPeriod(`period must be one of ${PERIOD_KEYS.join(', ')}`);
  if (from !== undefined || to !== undefined) throw invalidPeriod(`from and to do not go with period=${key}`);
  if (compare === undefined) return { key, compare: false };
  if (!options.compare) throw invalidPeriod('this route does not take compare');
  if (compare !== 'previous' && compare !== 'none') throw invalidPeriod('compare must be previous or none');
  return { key, compare: compare === 'previous' };
}

function invalidPeriod(message: string): ApiError {
  return new ApiError('INVALID_PERIOD', HttpStatus.BAD_REQUEST, message);
}
