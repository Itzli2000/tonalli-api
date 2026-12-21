import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { firstDay } from '../src/reports/first-day';
import { UsersService } from '../src/users/users.service';
import { historyBatch } from './fixtures/history-batch';
import { TEST_INGEST_TOKEN } from './setup-env';

describe('POST /ingest/health-history', () => {
  let app: INestApplication;
  let db: DataSource;

  const send = (body: unknown, token = TEST_INGEST_TOKEN) =>
    request(app.getHttpServer()).post('/ingest/health-history').set('Authorization', `Bearer ${token}`).send(body as object);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
    db = app.get(DataSource);
  });

  beforeEach(async () => {
    await db.query('DELETE FROM user_sessions');
    await db.query('DELETE FROM users');
    await app.get(UsersService).create('user@example.com', 'correct horse battery');
  });

  afterAll(async () => {
    await app.close();
  });

  it('stores a batch as history: origin xml_watch, raw kind day_batch', async () => {
    const res = await send(historyBatch);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ stored: true, duplicate: false });
    expect(await db.query(`SELECT DISTINCT origin FROM daily_metric_values`)).toEqual([{ origin: 'xml_watch' }]);
    expect(await db.query(`SELECT origin FROM sleep_nights`)).toEqual([{ origin: 'xml_watch' }]);
    expect(await db.query(`SELECT source, kind FROM raw_payloads`)).toEqual([{ source: 'health_history', kind: 'day_batch' }]);
    expect(Number((await db.query(`SELECT count(*) FROM workouts WHERE origin = 'apple_health'`))[0].count)).toBe(1);
  });

  it('the same batch twice answers duplicate', async () => {
    await send(historyBatch);
    expect((await send(historyBatch)).body).toEqual({ stored: false, duplicate: true });
  });

  it('replaces a day before the cutover that Health Auto Export had filled', async () => {
    const [{ id: userId }] = await db.query('SELECT id FROM users');
    await db.query(
      `INSERT INTO daily_metric_values (user_id, day, metric, value, origin) VALUES ($1, '2025-09-03', 'steps', 8100, 'hae_aggregate')`,
      [userId],
    );
    await send(historyBatch);
    expect(await db.query(`SELECT value::float AS value, origin FROM daily_metric_values WHERE metric = 'steps'`)).toEqual([
      { value: 8000, origin: 'xml_watch' },
    ]);
  });

  it('a day outside the month answers 422 and keeps the raw row', async () => {
    const res = await send({ ...historyBatch, dailyValues: [{ day: '2025-10-01', metric: 'steps', value: 1 }] });
    expect(res.status).toBe(422);
    expect(res.body.error).toBe('INVALID_PAYLOAD');
    expect((await db.query('SELECT error FROM raw_payloads'))[0].error).toMatch(/outside 2025-09/);
  });

  it('stores a month with only weigh-ins, before the watch, and the body screen starts there', async () => {
    const weighInsOnly = {
      month: '2025-08',
      dailyValues: [],
      bodyMeasurements: [{ metric: 'weight_kg', measuredAt: '2025-08-29T13:00:00.000Z', value: 82, sourceName: 'Made-up Scale' }],
      sleepNights: [],
      workouts: [],
    };

    expect((await send(weighInsOnly)).body).toEqual({ stored: true, duplicate: false });
    await send(historyBatch);

    const [{ id: userId }] = await db.query('SELECT id FROM users');
    expect(await firstDay(db, userId, 'body', '2026-12-17')).toBe('2025-08-29');
    expect(await firstDay(db, userId, 'activity', '2026-12-17')).toBe('2025-09-03');
  });

  it('answers 401 without the ingestion token', async () => {
    expect((await send(historyBatch, 'wrong')).status).toBe(401);
  });
});
