import { DataSource } from 'typeorm';
import { typeOrmOptions } from '../src/database/typeorm-options';

describe('database schema', () => {
  let db: DataSource;

  beforeAll(async () => {
    db = new DataSource(typeOrmOptions(process.env.DATABASE_URL!));
    await db.initialize();
  });
  afterAll(() => db.destroy());

  // Deleting a raw payload looks up every row that references it: without an index, DELETE /data
  // scans the whole table once for each raw row.
  it('has an index on every foreign key to raw_payloads', async () => {
    const keys: { key: string; indexed: boolean }[] = await db.query(`
      SELECT c.conrelid::regclass || '.' || a.attname AS key,
             EXISTS (SELECT 1 FROM pg_index i
                      WHERE i.indrelid = c.conrelid AND i.indkey[0] = c.conkey[1]
                        AND i.indisvalid AND i.indpred IS NULL) AS indexed
        FROM pg_constraint c
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
       WHERE c.contype = 'f' AND c.confrelid = 'raw_payloads'::regclass
    `);

    expect(keys.length).toBeGreaterThan(0);
    expect(keys.filter(({ indexed }) => !indexed).map(({ key }) => key)).toEqual([]);
  });
});
