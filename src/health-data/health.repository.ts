import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { toLocalDay } from '../common/local-day';
import type { Db } from '../database/db';
import { HEALTH_CUTOVER } from './cutover';
import type { BodyMeasurementRow, DailyValueRow, HealthOrigin, SleepNightRow } from './health-rows';

/**
 * Writes the clean Health tables with plain SQL, one statement per call. Every write is an
 * upsert by a natural key, so receiving the same data again changes nothing (rule 10).
 *
 * One row per day, and the day decides which source it belongs to (cutover.ts). The owner always
 * writes; the other source only fills a day the owner does not have, or updates its own row.
 */
const OWNER_WINS = (table: string, day: string) =>
  `${table}.origin = EXCLUDED.origin
   OR EXCLUDED.origin = CASE WHEN EXCLUDED.${day} < '${HEALTH_CUTOVER}' THEN 'xml_watch' ELSE 'hae_aggregate' END`;

@Injectable()
export class HealthRepository {
  constructor(@Inject(DataSource) private readonly db: Db) {}

  async upsertDailyValues(userId: string, origin: HealthOrigin, rows: DailyValueRow[], rawPayloadId: string | null): Promise<void> {
    if (!rows.length) return;
    await this.db.query(
      `INSERT INTO daily_metric_values (user_id, day, metric, value, origin, raw_payload_id)
       SELECT $1, day, metric, value, $2, $3
         FROM jsonb_to_recordset($4::jsonb) AS r(day date, metric text, value numeric)
       ON CONFLICT (user_id, day, metric) DO UPDATE SET
         value = EXCLUDED.value, origin = EXCLUDED.origin,
         raw_payload_id = EXCLUDED.raw_payload_id, updated_at = now()
       WHERE ${OWNER_WINS('daily_metric_values', 'day')}`,
      [userId, origin, rawPayloadId, JSON.stringify(rows)],
    );
  }

  /** Every weigh-in is kept (rule 1 picks the morning one later, in M6). */
  async upsertBodyMeasurements(userId: string, rows: BodyMeasurementRow[], rawPayloadId: string | null): Promise<void> {
    if (!rows.length) return;
    const withDay = rows.map((row) => ({ ...row, localDay: toLocalDay(row.measuredAt) }));
    await this.db.query(
      `INSERT INTO body_measurements (user_id, metric, measured_at, local_day, value, source_name, raw_payload_id)
       SELECT $1, metric, "measuredAt", "localDay", value, "sourceName", $2
         FROM jsonb_to_recordset($3::jsonb) AS r(metric text, "measuredAt" timestamptz, "localDay" date,
              value numeric, "sourceName" text)
       ON CONFLICT (user_id, metric, measured_at) DO UPDATE SET
         value = EXCLUDED.value, source_name = EXCLUDED.source_name, raw_payload_id = EXCLUDED.raw_payload_id`,
      [userId, rawPayloadId, JSON.stringify(withDay)],
    );
  }

  async upsertSleepNights(userId: string, origin: HealthOrigin, rows: SleepNightRow[], rawPayloadId: string | null): Promise<void> {
    if (!rows.length) return;
    await this.db.query(
      `INSERT INTO sleep_nights (user_id, wake_day, sleep_start, sleep_end, asleep_min,
                                 core_min, deep_min, rem_min, awake_min, origin, raw_payload_id)
       SELECT $1, "wakeDay", "sleepStart", "sleepEnd", "asleepMin", "coreMin", "deepMin", "remMin", "awakeMin", $2, $3
         FROM jsonb_to_recordset($4::jsonb) AS r("wakeDay" date, "sleepStart" timestamptz, "sleepEnd" timestamptz,
              "asleepMin" int, "coreMin" int, "deepMin" int, "remMin" int, "awakeMin" int)
       ON CONFLICT (user_id, wake_day) DO UPDATE SET
         sleep_start = EXCLUDED.sleep_start, sleep_end = EXCLUDED.sleep_end, asleep_min = EXCLUDED.asleep_min,
         core_min = EXCLUDED.core_min, deep_min = EXCLUDED.deep_min, rem_min = EXCLUDED.rem_min,
         awake_min = EXCLUDED.awake_min, origin = EXCLUDED.origin, raw_payload_id = EXCLUDED.raw_payload_id
       WHERE ${OWNER_WINS('sleep_nights', 'wake_day')}`,
      [userId, origin, rawPayloadId, JSON.stringify(rows)],
    );
  }
}
