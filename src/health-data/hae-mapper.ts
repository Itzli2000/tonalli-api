import { toLocalDay } from '../common/local-day';
import { InvalidHealthPayloadError, parseHaeDate } from './hae-date';
import { normalizeActivityType, toKcal } from './hae-units';
import type { BodyMeasurementRow, DailyMetric, HealthRows } from './health-rows';

// The metrics Tonalli uses (M5 plan, Global Constraints). Anything else is ignored by name.
const DAILY: Record<string, { metric: DailyMetric; energy?: true }> = {
  step_count: { metric: 'steps' },
  active_energy: { metric: 'active_kcal', energy: true },
  basal_energy_burned: { metric: 'basal_kcal', energy: true },
  apple_exercise_time: { metric: 'exercise_min' },
  resting_heart_rate: { metric: 'resting_hr' },
  heart_rate_variability: { metric: 'hrv_sdnn' },
  vo2_max: { metric: 'vo2max' },
};
const BODY: Record<string, BodyMeasurementRow['metric']> = {
  weight_body_mass: 'weight_kg',
  body_fat_percentage: 'body_fat_pct',
  lean_body_mass: 'lean_mass_kg',
};

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);

function list(value: unknown, what: string): Json[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every(isObject)) throw new InvalidHealthPayloadError(`${what} is not a list of objects`);
  return value;
}
function number(value: unknown, what: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new InvalidHealthPayloadError(`${what} is not a number`);
  return value;
}
/** `{ qty, units }` fields of a workout, which may be missing or null. */
const quantity = (value: unknown): { qty: number; units?: string } | null =>
  isObject(value) && typeof value.qty === 'number' ? { qty: value.qty, units: typeof value.units === 'string' ? value.units : undefined } : null;
const minutes = (hours: unknown, what: string): number => Math.round(number(hours, what) * 60);

/**
 * Maps one Health Auto Export body (JSON v2) to rows. Pure: no database, no clock. A body
 * carries `data.metrics` or `data.workouts` (each automation exports one type); a missing key
 * is empty. Throws InvalidHealthPayloadError when a field it uses has the wrong shape.
 */
export function mapHaeBody(body: unknown): HealthRows {
  if (!isObject(body) || !isObject(body.data)) throw new InvalidHealthPayloadError('missing data object');
  const rows: HealthRows = { dailyValues: [], bodyMeasurements: [], sleepNights: [], workouts: [], ignored: [] };

  for (const metric of list(body.data.metrics, 'data.metrics')) {
    const name = String(metric.name);
    const units = String(metric.units);
    const points = list(metric.data, `${name}.data`);
    const daily = DAILY[name];

    if (daily) {
      if (daily.energy && toKcal(1, units) === null) {
        rows.ignored.push(`${name} (${units})`);
        continue;
      }
      for (const point of points) {
        const qty = number(point.qty, `${name}.qty`);
        const value = daily.energy ? (toKcal(qty, units) as number) : qty;
        rows.dailyValues.push({ day: toLocalDay(parseHaeDate(point.date)), metric: daily.metric, value });
      }
    } else if (BODY[name]) {
      for (const point of points) {
        rows.bodyMeasurements.push({
          metric: BODY[name],
          measuredAt: parseHaeDate(point.date),
          value: number(point.qty, `${name}.qty`),
          sourceName: String(point.source ?? 'unknown'),
        });
      }
    } else if (name === 'sleep_analysis') {
      // In hours; the night counts for the day you wake up (rule 11), which is the point's date.
      for (const point of points) {
        rows.sleepNights.push({
          wakeDay: toLocalDay(parseHaeDate(point.date)),
          sleepStart: parseHaeDate(point.sleepStart),
          sleepEnd: parseHaeDate(point.sleepEnd),
          asleepMin: minutes(point.totalSleep, 'sleep.totalSleep'),
          coreMin: minutes(point.core, 'sleep.core'),
          deepMin: minutes(point.deep, 'sleep.deep'),
          remMin: minutes(point.rem, 'sleep.rem'),
          awakeMin: minutes(point.awake, 'sleep.awake'),
        });
      }
    } else {
      rows.ignored.push(name);
    }
  }

  for (const workout of list(body.data.workouts, 'data.workouts')) {
    if (typeof workout.id !== 'string') throw new InvalidHealthPayloadError('workout without id');
    const [activity] = list(workout.activities, 'workout.activities');
    const energy = quantity(workout.activeEnergyBurned);
    rows.workouts.push({
      externalId: workout.id,
      // `name` is localized ("Elíptica"); the activity type is not.
      activityType: normalizeActivityType(typeof activity?.activityType === 'string' ? activity.activityType : 'other'),
      sourceName: isObject(workout.source) ? String(workout.source.name) : 'unknown',
      startedAt: parseHaeDate(workout.start),
      endedAt: parseHaeDate(workout.end),
      activeKcal: energy ? toKcal(energy.qty, energy.units ?? 'kcal') : null,
      avgHr: quantity(workout.avgHeartRate)?.qty ?? null,
      maxHr: quantity(workout.maxHeartRate)?.qty ?? null,
    });
  }
  return rows;
}

/**
 * Which automation sent a body, for `raw_payloads.kind`: workouts, scale samples or the daily
 * aggregate. Looks only at shape, never throws: a malformed body is still stored raw first.
 */
export function haeKind(body: unknown): 'workout' | 'samples' | 'aggregated' {
  const data = isObject(body) && isObject(body.data) ? body.data : {};
  if (Array.isArray(data.workouts) && data.workouts.length) return 'workout';
  const metrics = Array.isArray(data.metrics) ? data.metrics : [];
  return metrics.some((m) => isObject(m) && typeof m.name === 'string' && m.name in BODY) ? 'samples' : 'aggregated';
}
