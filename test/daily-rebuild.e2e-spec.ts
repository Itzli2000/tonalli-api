import { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { DailyRepository } from '../src/daily/daily.repository';
import type { BodyMeasurementRow, DailyMetric } from '../src/health-data/health-rows';
import { HealthRepository } from '../src/health-data/health.repository';
import { UsersService } from '../src/users/users.service';

// Made-up values. "Now" is 2026-12-21 23:30 in Mexico City, already the 22nd in UTC: yesterday is the 20th.
const NOW = new Date('2026-12-22T05:30:00Z');
const DAY = '2026-12-20';
const EMPTY = {
  weight_kg: null, body_fat_pct: null, lean_mass_kg: null, active_kcal: null, basal_kcal: null, total_kcal: null,
  steps: null, exercise_min: null, has_watch_data: false,
};

describe('rebuildDays', () => {
  let app: INestApplicationContext;
  let db: DataSource;
  let health: HealthRepository;
  let daily: DailyRepository;
  let userId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await moduleRef.init();
    db = app.get(DataSource);
    health = app.get(HealthRepository);
    daily = app.get(DailyRepository);
  });

  beforeEach(async () => {
    await db.query('DELETE FROM user_sessions');
    await db.query('DELETE FROM users');
    userId = (await app.get(UsersService).create('user@example.com', 'correct horse battery')).id;
  });

  afterAll(async () => {
    await app.close();
  });

  const rebuild = (from = DAY, to = DAY) => daily.rebuildDays(userId, from, to, NOW);
  const values = (day: string, metrics: Partial<Record<DailyMetric, number>>) =>
    health.upsertDailyValues(
      userId,
      'hae_aggregate',
      Object.entries(metrics).map(([metric, value]) => ({ day, metric: metric as DailyMetric, value })),
      null,
    );
  /** `local` is a Mexico City wall time on DAY. */
  const measure = (metric: BodyMeasurementRow['metric'], local: string, value: number) =>
    health.upsertBodyMeasurements(userId, [{ metric, measuredAt: new Date(`${DAY}T${local}-06:00`), value, sourceName: 'Scale' }], null);
  const rows = () =>
    db.query(
      `SELECT day::text, weight_kg::float, body_fat_pct::float, lean_mass_kg::float, active_kcal::float, basal_kcal::float,
              total_kcal::float, steps, exercise_min, has_watch_data
         FROM daily_summary WHERE user_id = $1 ORDER BY day`,
      [userId],
    );

  it('takes the first measurement before noon for each body metric (rule 1)', async () => {
    await measure('weight_kg', '13:00:00', 82);
    await measure('weight_kg', '09:00:00', 81);
    await measure('weight_kg', '07:10:00', 80.5);
    await measure('body_fat_pct', '07:10:00', 24.3);
    await measure('lean_mass_kg', '07:10:00', 60.9);
    await rebuild();
    expect(await rows()).toEqual([{ ...EMPTY, day: DAY, weight_kg: 80.5, body_fat_pct: 24.3, lean_mass_kg: 60.9 }]);
  });

  it.each(['12:00:00', '13:00:00'])('a day with only a %s weigh-in has no weight', async (time) => {
    await measure('weight_kg', time, 82);
    await rebuild();
    expect(await rows()).toEqual([{ ...EMPTY, day: DAY }]);
  });

  it('fills the activity and adds up the total energy', async () => {
    await values(DAY, { steps: 9000.4, active_kcal: 500.25, basal_kcal: 1700.5, exercise_min: 45, hrv_sdnn: 40 });
    await rebuild();
    expect(await rows()).toEqual([
      { ...EMPTY, day: DAY, steps: 9000, active_kcal: 500.3, basal_kcal: 1700.5, total_kcal: 2200.8, exercise_min: 45, has_watch_data: true },
    ]);
  });

  it.each([{ active_kcal: 500 }, { basal_kcal: 1700 }])('has no total when only %j arrived', async (metrics) => {
    await values(DAY, metrics);
    await rebuild();
    expect(await rows()).toEqual([{ ...EMPTY, day: DAY, ...metrics }]);
  });

  it('keeps 0 as a value, different from no data', async () => {
    await values(DAY, { exercise_min: 0 });
    await rebuild();
    expect(await rows()).toEqual([{ ...EMPTY, day: DAY, exercise_min: 0 }]);
  });

  // The iPhone counts steps too; only the watch measures the heart.
  it('steps alone do not mean the watch was worn', async () => {
    await values(DAY, { steps: 3000 });
    await rebuild();
    expect(await rows()).toEqual([{ ...EMPTY, day: DAY, steps: 3000 }]);
  });

  it('writes one row per day, empty when there is no data, and never today', async () => {
    await values('2026-12-18', { steps: 1000 });
    await values('2026-12-21', { steps: 500 });
    expect(await rebuild('2026-12-18', '2026-12-25')).toBe(3);
    expect(await rows()).toEqual([
      { ...EMPTY, day: '2026-12-18', steps: 1000 },
      { ...EMPTY, day: '2026-12-19' },
      { ...EMPTY, day: '2026-12-20' },
    ]);
    expect(await rebuild('2026-12-21', '2026-12-21')).toBe(0);
  });

  it('replaces the days it rebuilds and leaves the others alone', async () => {
    await values('2026-12-19', { steps: 1000 });
    await values(DAY, { steps: 2000 });
    await rebuild('2026-12-19', DAY);
    await values('2026-12-19', { steps: 1111 });
    await values(DAY, { steps: 2222 });
    expect(await rebuild()).toBe(1);
    expect((await rows()).map((r: { steps: number }) => r.steps)).toEqual([1000, 2222]);
  });

  it('does not mix users', async () => {
    await values(DAY, { steps: 2000 });
    const other = (await app.get(UsersService).create('other@example.com', 'correct horse battery')).id;
    await daily.rebuildDays(other, DAY, DAY, NOW);
    expect(await rows()).toEqual([]);
    expect(await db.query('SELECT steps FROM daily_summary WHERE user_id = $1', [other])).toEqual([{ steps: null }]);
  });

  // Health Auto Export sends its three automations within two seconds.
  it('several rebuilds of the same days at once do not collide', async () => {
    await values(DAY, { steps: 2000 });
    await Promise.all(Array.from({ length: 6 }, () => rebuild('2026-12-10', DAY)));
    expect(await rows()).toHaveLength(11);
  });
});
