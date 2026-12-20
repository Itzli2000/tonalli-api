import type { MigrationInterface, QueryRunner } from 'typeorm';

// Tech spec 8.3: the clean Health tables. sleep_nights gains `origin` (M5 plan), so a night
// from the XML history never overwrites one from Health Auto Export, the same rule as
// daily_metric_values. renpho_measurements waits for M8.
export class CreateHealthTables1797805076912 implements MigrationInterface {
  name = 'CreateHealthTables1797805076912';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE daily_metric_values (
        user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        day            date NOT NULL,
        metric         text NOT NULL CHECK (metric IN
                       ('steps','active_kcal','basal_kcal','exercise_min','resting_hr','hrv_sdnn','vo2max')),
        value          numeric NOT NULL,
        origin         text NOT NULL CHECK (origin IN ('hae_aggregate','xml_watch')),
        raw_payload_id uuid REFERENCES raw_payloads(id) ON DELETE SET NULL,
        updated_at     timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, day, metric)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE body_measurements (
        user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        metric         text NOT NULL CHECK (metric IN ('weight_kg','body_fat_pct','lean_mass_kg')),
        measured_at    timestamptz NOT NULL,
        local_day      date NOT NULL,
        value          numeric(6,2) NOT NULL,
        source_name    text NOT NULL,
        raw_payload_id uuid REFERENCES raw_payloads(id) ON DELETE SET NULL,
        PRIMARY KEY (user_id, metric, measured_at)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE sleep_nights (
        user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        wake_day       date NOT NULL,
        sleep_start    timestamptz NOT NULL,
        sleep_end      timestamptz NOT NULL,
        asleep_min     int NOT NULL,
        core_min       int,
        deep_min       int,
        rem_min        int,
        awake_min      int,
        origin         text NOT NULL CHECK (origin IN ('hae_aggregate','xml_watch')),
        raw_payload_id uuid REFERENCES raw_payloads(id) ON DELETE SET NULL,
        PRIMARY KEY (user_id, wake_day)
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE sleep_nights');
    await queryRunner.query('DROP TABLE body_measurements');
    await queryRunner.query('DROP TABLE daily_metric_values');
  }
}
