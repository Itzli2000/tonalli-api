import { toLocalDay } from '../common/local-day';
import type { RawSource, WorkoutsRepository } from '../workouts/workouts.repository';
import { HEALTH_CUTOVER } from './cutover';
import { mapHaeBody } from './hae-mapper';
import type { HealthOrigin, HealthRows } from './health-rows';
import type { HealthRepository } from './health.repository';
import { mapHistoryBatch } from './history-mapper';

export type HealthSource = Extract<RawSource, 'health_auto_export' | 'health_history'>;

// Raw to clean for Apple Health. The live ingestion and `raw:replay` both go through here, so a
// rule cannot change in one and not in the other.

/** Pure. Throws InvalidHealthPayloadError when the body does not have the expected shape. */
export const mapHealthBody = (source: HealthSource, body: unknown): HealthRows =>
  source === 'health_history' ? mapHistoryBatch(body) : mapHaeBody(body);

/** Upserts what a body turned into. Returns how many workouts it wrote: some are left out. */
export async function writeHealthRows(
  to: { health: HealthRepository; workouts: WorkoutsRepository },
  userId: string,
  source: HealthSource,
  rows: HealthRows,
  rawId: string,
): Promise<number> {
  const origin: HealthOrigin = source === 'health_history' ? 'xml_watch' : 'hae_aggregate';
  await to.health.upsertDailyValues(userId, origin, rows.dailyValues, rawId);
  await to.health.upsertSleepNights(userId, origin, rows.sleepNights, rawId);
  await to.health.upsertBodyMeasurements(userId, rows.bodyMeasurements, rawId);
  // The two sources give the same workout different ids, so an upsert cannot match them.
  const workouts = origin === 'xml_watch' ? rows.workouts : rows.workouts.filter((w) => toLocalDay(w.startedAt) >= HEALTH_CUTOVER);
  await to.workouts.upsertHealthWorkouts(userId, workouts, rawId);
  return workouts.length;
}
