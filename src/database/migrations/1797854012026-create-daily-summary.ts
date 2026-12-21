import type { MigrationInterface, QueryRunner } from 'typeorm';

// Tech spec 8.6: one row per day, always rebuilt from the clean tables, so it can be emptied at any
// time. stage_id arrives with the stages table (M7).
export class CreateDailySummary1797854012026 implements MigrationInterface {
  name = 'CreateDailySummary1797854012026';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE daily_summary (
        user_id           uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        day               date NOT NULL,
        weight_kg         numeric(5,2),
        body_fat_pct      numeric(4,1),
        lean_mass_kg      numeric(5,2),
        active_kcal       numeric(7,1),
        basal_kcal        numeric(7,1),
        total_kcal        numeric(7,1),
        steps             int,
        exercise_min      int,
        sleep_min         int,
        resting_hr        numeric(5,1),
        hrv_sdnn          numeric(5,1),
        vo2max            numeric(4,1),
        workouts          int NOT NULL DEFAULT 0,
        strength_sessions int NOT NULL DEFAULT 0,
        has_watch_data    boolean NOT NULL DEFAULT false,
        rebuilt_at        timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, day)
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE daily_summary');
  }
}
