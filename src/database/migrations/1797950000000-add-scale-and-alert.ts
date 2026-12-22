import type { MigrationInterface, QueryRunner } from 'typeorm';

// M8 design 5.5, tech spec 8.3 and 8.6: the metrics only the Renpho CSV has, the weeks of the weight
// alert, and the three columns of daily_summary they feed.
export class AddScaleAndAlert1797950000000 implements MigrationInterface {
  name = 'AddScaleAndAlert1797950000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE renpho_measurements (
        user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        measured_at    timestamptz NOT NULL,
        metric         text NOT NULL CHECK (metric IN
                       ('visceral_fat','body_water_pct','muscle_mass_kg','bone_mass_kg',
                        'protein_pct','bmr_kcal','metabolic_age')),
        value          numeric(7,2) NOT NULL,
        raw_payload_id uuid REFERENCES raw_payloads(id) ON DELETE SET NULL,
        PRIMARY KEY (user_id, measured_at, metric)
      )
    `);
    await queryRunner.query(
      'ALTER TABLE user_settings ADD COLUMN alert_weeks int NOT NULL DEFAULT 3 CHECK (alert_weeks BETWEEN 2 AND 8)',
    );
    await queryRunner.query(`
      ALTER TABLE daily_summary
        ADD COLUMN muscle_mass_kg numeric(5,2),
        ADD COLUMN fat_mass_kg    numeric(5,2),
        ADD COLUMN visceral_fat   numeric(4,1)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE daily_summary DROP COLUMN visceral_fat, DROP COLUMN fat_mass_kg, DROP COLUMN muscle_mass_kg');
    await queryRunner.query('ALTER TABLE user_settings DROP COLUMN alert_weeks');
    await queryRunner.query('DROP TABLE renpho_measurements');
  }
}
