import { DataSource } from 'typeorm';
import { ScaleBodyMetrics1798800000000 } from '../src/database/migrations/1798800000000-scale-body-metrics';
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

  it('the scale keeps weight, body fat and lean mass, and the way back removes only those', async () => {
    const migration = new ScaleBodyMetrics1798800000000();
    const runner = db.createQueryRunner();
    await runner.startTransaction();
    try {
      const [{ id }] = await runner.query(`INSERT INTO users (email, password_hash) VALUES ('schema@example.com', 'x') RETURNING id`);
      const insert = (metrics: string[]) =>
        runner.query(
          `INSERT INTO renpho_measurements (user_id, measured_at, metric, value) SELECT $1, '2026-03-10T13:00:00Z', unnest($2::text[]), 50`,
          [id, metrics],
        );
      const stored = async () =>
        (await runner.query('SELECT metric FROM renpho_measurements WHERE user_id = $1 ORDER BY metric', [id])).map((r: { metric: string }) => r.metric);
      const refused = async (metric: string) => {
        await runner.query('SAVEPOINT refused');
        await expect(insert([metric])).rejects.toThrow('renpho_measurements_metric_check');
        await runner.query('ROLLBACK TO SAVEPOINT refused');
      };
      await insert(['muscle_mass_kg', 'weight_kg', 'body_fat_pct', 'lean_mass_kg']);
      await refused('invented');

      await migration.down(runner);
      expect(await stored()).toEqual(['muscle_mass_kg']);
      await refused('weight_kg');

      await migration.up(runner);
      await insert(['weight_kg', 'body_fat_pct', 'lean_mass_kg']);
      expect(await stored()).toHaveLength(4);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });
});
