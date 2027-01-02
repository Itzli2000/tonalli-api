import type { MigrationInterface, QueryRunner } from 'typeorm';

// The scale's CSV also has the weight, body fat and lean mass that Health delivers later (rule 9).
export class ScaleBodyMetrics1798800000000 implements MigrationInterface {
  name = 'ScaleBodyMetrics1798800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE renpho_measurements
        DROP CONSTRAINT renpho_measurements_metric_check,
        ADD CONSTRAINT renpho_measurements_metric_check CHECK (metric IN
          ('visceral_fat','body_water_pct','muscle_mass_kg','bone_mass_kg',
           'protein_pct','bmr_kcal','metabolic_age',
           'weight_kg','body_fat_pct','lean_mass_kg'))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // The old CHECK refuses these rows. The raw files still have them.
    await queryRunner.query(`DELETE FROM renpho_measurements WHERE metric IN ('weight_kg','body_fat_pct','lean_mass_kg')`);
    await queryRunner.query(`
      ALTER TABLE renpho_measurements
        DROP CONSTRAINT renpho_measurements_metric_check,
        ADD CONSTRAINT renpho_measurements_metric_check CHECK (metric IN
          ('visceral_fat','body_water_pct','muscle_mass_kg','bone_mass_kg',
           'protein_pct','bmr_kcal','metabolic_age'))
    `);
  }
}
