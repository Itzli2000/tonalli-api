import type { MigrationInterface, QueryRunner } from 'typeorm';

// M7 design 8.4. Both days belong to the stage and a null end reaches forever, so the constraint
// allows one open stage per user and nothing after it.
export class CreateStages1797883293303 implements MigrationInterface {
  name = 'CreateStages1797883293303';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Lets the constraint compare user_id with = in the same gist index as the dates.
    await queryRunner.query('CREATE EXTENSION IF NOT EXISTS btree_gist');
    await queryRunner.query(`
      CREATE TABLE stages (
        id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name       text NOT NULL,
        kind       text NOT NULL CHECK (kind IN ('deficit','transition','maintenance','other')),
        starts_on  date NOT NULL,
        ends_on    date,
        note       text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CHECK (ends_on IS NULL OR ends_on >= starts_on),
        CONSTRAINT stages_no_overlap
          EXCLUDE USING gist (user_id WITH =, daterange(starts_on, ends_on, '[]') WITH &&)
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE stages');
  }
}
