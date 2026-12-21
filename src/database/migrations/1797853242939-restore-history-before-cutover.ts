import type { MigrationInterface, QueryRunner } from 'typeorm';

// Data only. Before the cutover rule, Health Auto Export's 7-day resend replaced history days and
// added a second copy of their workouts. The history batches are still in raw_payloads, so the days
// are written again from there. The date is a literal: a migration must not change with the code.
export class RestoreHistoryBeforeCutover1797853242939 implements MigrationInterface {
  name = 'RestoreHistoryBeforeCutover1797853242939';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE daily_metric_values d
         SET value = r.value, origin = 'xml_watch', raw_payload_id = p.id, updated_at = now()
        FROM raw_payloads p, jsonb_to_recordset(p.body->'dailyValues') AS r(day date, metric text, value numeric)
       WHERE p.source = 'health_history' AND p.processed_at IS NOT NULL
         AND d.user_id = p.user_id AND d.day = r.day AND d.metric = r.metric
         AND d.origin = 'hae_aggregate' AND d.day < '2026-12-18'
    `);
    await queryRunner.query(`
      UPDATE sleep_nights n
         SET sleep_start = r."sleepStart", sleep_end = r."sleepEnd", asleep_min = r."asleepMin",
             core_min = r."coreMin", deep_min = r."deepMin", rem_min = r."remMin", awake_min = r."awakeMin",
             origin = 'xml_watch', raw_payload_id = p.id
        FROM raw_payloads p, jsonb_to_recordset(p.body->'sleepNights') AS r("wakeDay" date,
             "sleepStart" timestamptz, "sleepEnd" timestamptz, "asleepMin" int, "coreMin" int,
             "deepMin" int, "remMin" int, "awakeMin" int)
       WHERE p.source = 'health_history' AND p.processed_at IS NOT NULL
         AND n.user_id = p.user_id AND n.wake_day = r."wakeDay"
         AND n.origin = 'hae_aggregate' AND n.wake_day < '2026-12-18'
    `);
    // Only a copy whose twin from the history exists: same activity, same start.
    await queryRunner.query(`
      DELETE FROM workouts h
       USING workouts x
       WHERE h.origin = 'apple_health' AND h.external_id NOT LIKE 'xml:%' AND h.local_day < '2026-12-18'
         AND x.origin = 'apple_health' AND x.external_id LIKE 'xml:%'
         AND x.user_id = h.user_id AND x.activity_type = h.activity_type
         AND abs(extract(epoch FROM x.started_at - h.started_at)) < 2
    `);
  }

  // Nothing to undo: the replaced values are still in raw_payloads.
  public async down(): Promise<void> {}
}
