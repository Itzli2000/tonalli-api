import type { MigrationInterface, QueryRunner } from 'typeorm';

// Tech spec 8.2 (raw), 8.4 (workouts) and 8.5 (source status), plus exercise_templates.type
// (Hevy's 'weight_reps', 'duration', …). Hevy is the first writer; Apple Health and Renpho
// will reuse raw_payloads, workouts and source_status.
export class CreateWorkoutTables1797769457413 implements MigrationInterface {
  name = 'CreateWorkoutTables1797769457413';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE raw_payloads (
        id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        source         text NOT NULL CHECK (source IN ('health_auto_export','health_history','hevy','renpho_csv')),
        kind           text NOT NULL,
        content_sha256 char(64) NOT NULL,
        body           jsonb,
        body_text      text,
        received_at    timestamptz NOT NULL DEFAULT now(),
        processed_at   timestamptz,
        error          text,
        UNIQUE (user_id, source, content_sha256),
        CHECK ((body IS NULL) <> (body_text IS NULL))
      )
    `);
    await queryRunner.query(`
      CREATE TABLE workouts (
        id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        origin         text NOT NULL CHECK (origin IN ('apple_health','hevy')),
        external_id    text NOT NULL,
        activity_type  text NOT NULL,
        title          text,
        source_name    text,
        started_at     timestamptz NOT NULL,
        ended_at       timestamptz NOT NULL,
        local_day      date NOT NULL,
        active_kcal    numeric(7,1),
        avg_hr         numeric(5,1),
        max_hr         numeric(5,1),
        merged_into_id uuid REFERENCES workouts(id) ON DELETE SET NULL,
        deleted_at     timestamptz,
        raw_payload_id uuid REFERENCES raw_payloads(id) ON DELETE SET NULL,
        UNIQUE (user_id, origin, external_id)
      )
    `);
    await queryRunner.query('CREATE INDEX workouts_user_day_idx ON workouts (user_id, local_day)');
    await queryRunner.query(`
      CREATE TABLE exercise_templates (
        id                text PRIMARY KEY,
        title             text NOT NULL,
        type              text NOT NULL,
        primary_muscle    text NOT NULL,
        secondary_muscles text[] NOT NULL DEFAULT '{}',
        equipment         text,
        is_custom         boolean NOT NULL DEFAULT false
      )
    `);
    await queryRunner.query(`
      CREATE TABLE workout_exercises (
        id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workout_id  uuid NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
        position    int NOT NULL,
        template_id text NOT NULL REFERENCES exercise_templates(id),
        notes       text,
        UNIQUE (workout_id, position)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE workout_sets (
        id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workout_exercise_id uuid NOT NULL REFERENCES workout_exercises(id) ON DELETE CASCADE,
        position            int NOT NULL,
        set_type            text NOT NULL CHECK (set_type IN ('normal','warmup','dropset','failure')),
        weight_kg           numeric(6,2),
        reps                int,
        duration_s          int,
        distance_m          numeric(8,1),
        rpe                 numeric(3,1),
        UNIQUE (workout_exercise_id, position)
      )
    `);
    // What the app counts as a workout: no merged copies, no deleted ones.
    await queryRunner.query(`
      CREATE VIEW effective_workouts AS
        SELECT * FROM workouts WHERE merged_into_id IS NULL AND deleted_at IS NULL
    `);
    await queryRunner.query(`
      CREATE TABLE source_status (
        user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        source        text NOT NULL CHECK (source IN ('health','hevy','renpho')),
        last_data_at  timestamptz,
        last_run_at   timestamptz,
        last_error    text,
        last_error_at timestamptz,
        cursor        timestamptz,
        PRIMARY KEY (user_id, source)
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE source_status');
    await queryRunner.query('DROP VIEW effective_workouts');
    await queryRunner.query('DROP TABLE workout_sets');
    await queryRunner.query('DROP TABLE workout_exercises');
    await queryRunner.query('DROP TABLE exercise_templates');
    await queryRunner.query('DROP TABLE workouts');
    await queryRunner.query('DROP TABLE raw_payloads');
  }
}
