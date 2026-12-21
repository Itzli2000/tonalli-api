import type { MigrationInterface, QueryRunner } from 'typeorm';

// Tech spec 8.1. weight_limit_kg is nullable: no limit until the user types one.
// alert_weeks waits for the weight alert (M8).
export class CreateUserSettings1797852841776 implements MigrationInterface {
  name = 'CreateUserSettings1797852841776';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE user_settings (
        user_id         uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        sleep_goal_min  int NOT NULL DEFAULT 420 CHECK (sleep_goal_min > 0),
        steps_goal      int NOT NULL DEFAULT 10000 CHECK (steps_goal > 0),
        weight_limit_kg numeric(5,2) CHECK (weight_limit_kg > 0),
        theme           text NOT NULL DEFAULT 'system' CHECK (theme IN ('system','light','dark')),
        updated_at      timestamptz NOT NULL DEFAULT now()
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE user_settings');
  }
}
