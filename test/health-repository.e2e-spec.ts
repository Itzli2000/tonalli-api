import { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { HealthRepository } from '../src/health-data/health.repository';
import type { SleepNightRow } from '../src/health-data/health-rows';
import { UsersService } from '../src/users/users.service';

// Made-up values; only the shapes are real.
const night = (wakeDay: string, asleepMin: number): SleepNightRow => ({
  wakeDay,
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
  const steps = (day: string, value: number) => [{ day, metric: 'steps' as const, value }];
  const LAST_XML_DAY = '2026-12-17';
  const FIRST_HAE_DAY = '2026-12-18';

  // Each case writes both origins in both orders: the winner depends on the day, never on who arrives last.
  it.each([
    { day: LAST_XML_DAY, order: ['xml_watch', 'hae_aggregate'], winner: 'xml_watch' },
    { day: LAST_XML_DAY, order: ['hae_aggregate', 'xml_watch'], winner: 'xml_watch' },
    { day: FIRST_HAE_DAY, order: ['xml_watch', 'hae_aggregate'], winner: 'hae_aggregate' },
    { day: FIRST_HAE_DAY, order: ['hae_aggregate', 'xml_watch'], winner: 'hae_aggregate' },
  ] as const)('$day written by $order: $winner wins, for metrics and sleep', async ({ day, order, winner }) => {
    const value = { xml_watch: 340, hae_aggregate: 355 };
    for (const origin of order) {
      await repo.upsertDailyValues(userId, origin, steps(day, value[origin]), null);
      await repo.upsertSleepNights(userId, origin, [night(day, value[origin])], null);
    }
    expect(await dailySteps()).toEqual([{ value: value[winner], origin: winner }]);
    expect(await db.query('SELECT asleep_min, origin FROM sleep_nights WHERE user_id = $1', [userId])).toEqual([
      { asleep_min: value[winner], origin: winner },
    ]);
  });

  it('Health Auto Export fills a day before the cutover that the history does not have', async () => {
    await repo.upsertDailyValues(userId, 'hae_aggregate', steps(LAST_XML_DAY, 1010), null);
    expect(await dailySteps()).toEqual([{ value: 1010, origin: 'hae_aggregate' }]);
  });

  it.each([
    { origin: 'xml_watch', day: LAST_XML_DAY },
    { origin: 'hae_aggregate', day: FIRST_HAE_DAY },
    // Not its day, but nobody else has it: a gap it filled can still be corrected.
    { origin: 'hae_aggregate', day: LAST_XML_DAY },
  ] as const)('$origin replaces its own value for $day, so a correction is kept', async ({ origin, day }) => {
    await repo.upsertDailyValues(userId, origin, steps(day, 1000), null);
    await repo.upsertDailyValues(userId, origin, steps(day, 1005), null);
    expect(await dailySteps()).toEqual([{ value: 1005, origin }]);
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
