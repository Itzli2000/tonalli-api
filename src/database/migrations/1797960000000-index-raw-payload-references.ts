import type { MigrationInterface, QueryRunner } from 'typeorm';

// Postgres does not index a referencing column by itself. Without these, the ON DELETE SET NULL of
// each foreign key to raw_payloads scans its whole table once per deleted raw row (DELETE /data).
export class IndexRawPayloadReferences1797960000000 implements MigrationInterface {
  name = 'IndexRawPayloadReferences1797960000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('CREATE INDEX body_measurements_raw_payload_idx ON body_measurements (raw_payload_id)');
    await queryRunner.query('CREATE INDEX daily_metric_values_raw_payload_idx ON daily_metric_values (raw_payload_id)');
    await queryRunner.query('CREATE INDEX sleep_nights_raw_payload_idx ON sleep_nights (raw_payload_id)');
    await queryRunner.query('CREATE INDEX renpho_measurements_raw_payload_idx ON renpho_measurements (raw_payload_id)');
    await queryRunner.query('CREATE INDEX workouts_raw_payload_idx ON workouts (raw_payload_id)');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX workouts_raw_payload_idx');
    await queryRunner.query('DROP INDEX renpho_measurements_raw_payload_idx');
    await queryRunner.query('DROP INDEX sleep_nights_raw_payload_idx');
    await queryRunner.query('DROP INDEX daily_metric_values_raw_payload_idx');
    await queryRunner.query('DROP INDEX body_measurements_raw_payload_idx');
  }
}
