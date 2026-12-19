import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateUsers1797692042432 implements MigrationInterface {
  name = 'CreateUsers1797692042432';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // citext compares text ignoring case, so User@Example.com and user@example.com are the same email.
    await queryRunner.query('CREATE EXTENSION IF NOT EXISTS citext');
    await queryRunner.query(`
      CREATE TABLE users (
        id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email         citext NOT NULL UNIQUE,
        password_hash text NOT NULL,
        created_at    timestamptz NOT NULL DEFAULT now()
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE users');
  }
}
