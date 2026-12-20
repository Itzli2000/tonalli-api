import type { MigrationInterface, QueryRunner } from 'typeorm';

// One Hevy credential per user, encrypted with SecretBox (ADR-0006). `kind` only allows
// 'api_key' today; an OAuth connection would add a value and its token columns.
export class CreateHevyConnections1797729695381 implements MigrationInterface {
  name = 'CreateHevyConnections1797729695381';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE hevy_connections (
        user_id           uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        kind              text NOT NULL CHECK (kind IN ('api_key')),
        secret_ciphertext bytea NOT NULL,
        secret_last4      char(4) NOT NULL,
        hevy_user_id      text NOT NULL,
        hevy_username     text NOT NULL,
        created_at        timestamptz NOT NULL DEFAULT now(),
        updated_at        timestamptz NOT NULL DEFAULT now()
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE hevy_connections');
  }
}
