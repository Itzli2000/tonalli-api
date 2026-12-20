import { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { HealthRepository } from '../src/health-data/health.repository';
import type { SleepNightRow } from '../src/health-data/health-rows';
import { UsersService } from '../src/users/users.service';

// Made-up values; only the shapes are real.
const night = (asleepMin: number): SleepNightRow => ({
  wakeDay: '2026-12-11',
  sleepStart: new Date('2026-12-11T05:10:00Z'),
  sleepEnd: new Date('2026-12-11T12:40:00Z'),
  asleepMin,
  coreMin: 200,
  deepMin: 60,
  remMin: 90,
  awakeMin: 20,
});

describe('HealthRepository', () => {
  let app: INestApplicationContext;
  let db: DataSource;
  let repo: HealthRepository;
  let userId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await moduleRef.init();
    db = app.get(DataSource);
    repo = app.get(HealthRepository);
  });

  beforeEach(async () => {
    // Deleting users cascades to every health table.
    await db.query('DELETE FROM user_sessions');
    await db.query('DELETE FROM users');
    userId = (await app.get(UsersService).create('user@example.com', 'correct horse battery')).id;
  });

  afterAll(async () => {
    await app.close();
  });

  const dailySteps = async () =>
    db.query(`SELECT value::float AS value, origin FROM daily_metric_values WHERE user_id = $1 AND metric = 'steps'`, [
      userId,
    ]);
  const steps = (value: number) => [{ day: '2026-12-11', metric: 'steps' as const, value }];

  it('a Health Auto Export day overwrites the history for the same day', async () => {
    await repo.upsertDailyValues(userId, 'xml_watch', steps(1000), null);
    await repo.upsertDailyValues(userId, 'hae_aggregate', steps(1010), null);
    expect(await dailySteps()).toEqual([{ value: 1010, origin: 'hae_aggregate' }]);
  });

  it('the history never overwrites a day Health Auto Export already sent', async () => {
    await repo.upsertDailyValues(userId, 'hae_aggregate', steps(1010), null);
    await repo.upsertDailyValues(userId, 'xml_watch', steps(1000), null);
    expect(await dailySteps()).toEqual([{ value: 1010, origin: 'hae_aggregate' }]);
  });

  it('rerunning the history replaces its own days, so a fixed rule can be recomputed', async () => {
    await repo.upsertDailyValues(userId, 'xml_watch', steps(1000), null);
    await repo.upsertDailyValues(userId, 'xml_watch', steps(1005), null);
    expect(await dailySteps()).toEqual([{ value: 1005, origin: 'xml_watch' }]);
  });

  it('sleep follows the same rule: the history never overwrites a Health Auto Export night', async () => {
    await repo.upsertSleepNights(userId, 'xml_watch', [night(340)], null);
    await repo.upsertSleepNights(userId, 'hae_aggregate', [night(355)], null);
    await repo.upsertSleepNights(userId, 'xml_watch', [night(340)], null);
    const rows = await db.query('SELECT asleep_min, origin FROM sleep_nights WHERE user_id = $1', [userId]);
    expect(rows).toEqual([{ asleep_min: 355, origin: 'hae_aggregate' }]);
  });

  it('keeps every weigh-in of a day, and the same weigh-in twice only once', async () => {
    const morning = { metric: 'weight_kg' as const, measuredAt: new Date('2026-12-11T12:05:00Z'), value: 80.1, sourceName: 'Scale' };
    const night = { ...morning, measuredAt: new Date('2026-12-12T03:30:00Z'), value: 80.9 };
    await repo.upsertBodyMeasurements(userId, [morning, night], null);
    await repo.upsertBodyMeasurements(userId, [morning], null);
    const rows = await db.query(
      `SELECT local_day::text AS day, value::float AS value FROM body_measurements WHERE user_id = $1 ORDER BY measured_at`,
      [userId],
    );
    // 03:30 UTC on the 12th is 21:30 on the 11th in Mexico City: both count for the 11th.
    expect(rows).toEqual([
      { day: '2026-12-11', value: 80.1 },
      { day: '2026-12-11', value: 80.9 },
    ]);
  });
});
