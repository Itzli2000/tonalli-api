import { InvalidHealthPayloadError } from './hae-date';
import type { BodyMeasurementRow, DailyMetric, HealthRows } from './health-rows';
import { isObject, list, number, type Json } from './json-checks';

const DAILY_METRICS: DailyMetric[] = ['steps', 'active_kcal', 'basal_kcal', 'exercise_min', 'resting_hr', 'hrv_sdnn', 'vo2max'];
const BODY_METRICS: BodyMeasurementRow['metric'][] = ['weight_kg', 'body_fat_pct', 'lean_mass_kg'];
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

function text(value: unknown, what: string): string {
  if (typeof value !== 'string') throw new InvalidHealthPayloadError(`${what} is not text`);
  return value;
}
function oneOf<T extends string>(value: unknown, allowed: T[], what: string): T {
  if (!allowed.includes(value as T)) throw new InvalidHealthPayloadError(`${what} is not one of ${allowed.join(', ')}`);
  return value as T;
}
function instant(value: unknown, what: string): Date {
  if (typeof value !== 'string' || !ISO_INSTANT.test(value)) throw new InvalidHealthPayloadError(`${what} is not an ISO instant`);
  return new Date(value);
}
function minutes(value: unknown, what: string, nullable = false): number | null {
  if (nullable && value === null) return null;
  if (!Number.isInteger(value)) throw new InvalidHealthPayloadError(`${what} is not whole minutes`);
  return value as number;
}
const nullableNumber = (value: unknown, what: string) => (value === null ? null : number(value, what));
function required(batch: Json, key: string): Json[] {
  if (!Array.isArray(batch[key])) throw new InvalidHealthPayloadError(`${key} is missing`);
  return list(batch[key], key);
}

/**
 * Maps one month of history, already summarized by the local script (ADR-0005), to rows.
 * Every day must fall inside `month`, so a batch is one month and only that month.
 */
export function mapHistoryBatch(body: unknown): HealthRows {
  if (!isObject(body)) throw new InvalidHealthPayloadError('the batch is not an object');
  const month = text(body.month, 'month');
  if (!/^\d{4}-\d{2}$/.test(month)) throw new InvalidHealthPayloadError('month is not YYYY-MM');
  const inMonth = (value: unknown, what: string): string => {
    const day = text(value, what);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !day.startsWith(`${month}-`)) {
      throw new InvalidHealthPayloadError(`${what} ${day} is outside ${month}`);
    }
    return day;
  };

  return {
    dailyValues: required(body, 'dailyValues').map((row) => ({
      day: inMonth(row.day, 'dailyValues.day'),
      metric: oneOf(row.metric, DAILY_METRICS, 'dailyValues.metric'),
      value: number(row.value, 'dailyValues.value'),
    })),
    bodyMeasurements: required(body, 'bodyMeasurements').map((row) => ({
      metric: oneOf(row.metric, BODY_METRICS, 'bodyMeasurements.metric'),
      measuredAt: instant(row.measuredAt, 'bodyMeasurements.measuredAt'),
      value: number(row.value, 'bodyMeasurements.value'),
      sourceName: text(row.sourceName, 'bodyMeasurements.sourceName'),
    })),
    sleepNights: required(body, 'sleepNights').map((row) => ({
      wakeDay: inMonth(row.wakeDay, 'sleepNights.wakeDay'),
      sleepStart: instant(row.sleepStart, 'sleepNights.sleepStart'),
      sleepEnd: instant(row.sleepEnd, 'sleepNights.sleepEnd'),
      asleepMin: minutes(row.asleepMin, 'sleepNights.asleepMin') as number,
      coreMin: minutes(row.coreMin, 'sleepNights.coreMin', true),
      deepMin: minutes(row.deepMin, 'sleepNights.deepMin', true),
      remMin: minutes(row.remMin, 'sleepNights.remMin', true),
      awakeMin: minutes(row.awakeMin, 'sleepNights.awakeMin', true),
    })),
    workouts: required(body, 'workouts').map((row) => ({
      externalId: text(row.externalId, 'workouts.externalId'),
      activityType: text(row.activityType, 'workouts.activityType'),
      sourceName: text(row.sourceName, 'workouts.sourceName'),
      startedAt: instant(row.startedAt, 'workouts.startedAt'),
      endedAt: instant(row.endedAt, 'workouts.endedAt'),
      activeKcal: nullableNumber(row.activeKcal, 'workouts.activeKcal'),
      avgHr: nullableNumber(row.avgHr, 'workouts.avgHr'),
      maxHr: nullableNumber(row.maxHr, 'workouts.maxHr'),
    })),
    ignored: [],
  };
}
