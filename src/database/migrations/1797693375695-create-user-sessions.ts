import type { MigrationInterface, QueryRunner } from 'typeorm';

// connect-pg-simple's official schema, renamed to user_sessions. Each row is one
// signed-in browser; deleting a row signs that browser out.
export class CreateUserSessions1797693375695 implements MigrationInterface {
  name = 'CreateUserSessions1797693375695';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE user_sessions (
        sid    varchar PRIMARY KEY,
        sess   json NOT NULL,
        expire timestamp(6) NOT NULL
      )
    `);
    await queryRunner.query('CREATE INDEX user_sessions_expire_idx ON user_sessions (expire)');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE user_sessions');
  }
}
