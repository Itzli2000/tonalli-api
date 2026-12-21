import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { DailyRepository } from '../src/daily/daily.repository';
import { mapWorkout } from '../src/hevy/hevy-mapper';
import { UsersService } from '../src/users/users.service';
import { WorkoutsRepository } from '../src/workouts/workouts.repository';
import { aggregatedBody, samplesBody, workoutsBody } from './fixtures/hae-bodies';
import { TEST_INGEST_TOKEN } from './setup-env';

describe('POST /ingest/health-auto-export', () => {
  let app: INestApplication;
  let db: DataSource;
  let userId: string;

  const send = (body: unknown) =>
    request(app.getHttpServer())
      .post('/ingest/health-auto-export')
      .set('Authorization', `Bearer ${TEST_INGEST_TOKEN}`)
      .send(body as object);
  const count = async (table: string) => Number((await db.query(`SELECT count(*) FROM ${table}`))[0].count);
  const healthStatus = async () =>
    (await db.query(`SELECT last_data_at, last_error FROM source_status WHERE source = 'health'`))[0];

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
    userId = (await app.get(UsersService).create('user@example.com', 'correct horse battery')).id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('stores the daily aggregate: raw first, then clean rows and the source status', async () => {
    const res = await send(aggregatedBody);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ stored: true, duplicate: false });
    expect(await count('daily_metric_values')).toBe(7);
    expect(await count('sleep_nights')).toBe(1);
    const [raw] = await db.query('SELECT source, kind, processed_at, error FROM raw_payloads');
    expect(raw).toMatchObject({ source: 'health_auto_export', kind: 'aggregated', error: null });
    expect(raw.processed_at).not.toBeNull();
    const status = await healthStatus();
    expect(status.last_data_at).not.toBeNull();
    expect(status.last_error).toBeNull();
  });

  it('the same body twice is stored once and answers duplicate', async () => {
    await send(aggregatedBody);
    const again = await send(aggregatedBody);
    expect(again.status).toBe(200);
    expect(again.body).toEqual({ stored: false, duplicate: true });
    expect(await count('raw_payloads')).toBe(1);
    expect(await count('daily_metric_values')).toBe(7);
  });

  it('a body received before but never cleaned is cleaned when it arrives again', async () => {
    await app.get(WorkoutsRepository).storeRaw(userId, 'health_auto_export', 'aggregated', aggregatedBody);
    const res = await send(aggregatedBody);
    expect(res.body).toEqual({ stored: true, duplicate: false });
    expect(await count('daily_metric_values')).toBe(7);
  });

  it('rebuilds the daily table with what arrived', async () => {
    await send(aggregatedBody);
    const [row] = await db.query(`SELECT steps, sleep_min IS NOT NULL AS slept FROM daily_summary WHERE day = '2026-12-19'`);
    expect(row).toEqual({ steps: 9876, slept: true });
  });

  it('a failed rebuild does not fail the ingestion: the data is already stored', async () => {
    const rebuild = jest.spyOn(app.get(DailyRepository), 'rebuildAll').mockRejectedValueOnce(new Error('made-up failure'));
    const res = await send(aggregatedBody);
    rebuild.mockRestore();
    expect(res.status).toBe(200);
    expect((await db.query('SELECT processed_at FROM raw_payloads'))[0].processed_at).not.toBeNull();
    expect(await count('daily_summary')).toBe(0);
  });

  it('stores weigh-ins as samples', async () => {
    await send(samplesBody);
    expect((await db.query('SELECT kind FROM raw_payloads'))[0].kind).toBe('samples');
    expect(await count('body_measurements')).toBe(4);
  });

  it("stores workouts and merges Health's copy into its Hevy workout", async () => {
    await app.get(WorkoutsRepository).upsertHevyWorkout(
      userId,
      mapWorkout({
        id: 'hevy-1',
        title: 'Pierna',
        start_time: '2026-12-19T13:00:00Z',
        end_time: '2026-12-19T14:05:00Z',
        created_at: '2026-12-19T14:05:00Z',
        updated_at: '2026-12-19T14:05:00Z',
        exercises: [],
      }),
      null,
    );
    const res = await send(workoutsBody);
    expect(res.status).toBe(200);
    const rows = await db.query(
      `SELECT activity_type, merged_into_id IS NOT NULL AS merged FROM workouts WHERE origin = 'apple_health' ORDER BY started_at`,
    );
    expect(rows).toEqual([
      { activity_type: 'strength', merged: true },
      { activity_type: 'cardio_dance', merged: false },
    ]);
  });

  // Health Auto Export resends the last 7 days with its own ids; the history already has those workouts.
  it('leaves out workouts from before the cutover', async () => {
    const [strength, dance] = workoutsBody.data.workouts;
    const start = strength.start.replace('2026-12-19', '2026-12-17');
    const end = strength.end.replace('2026-12-19', '2026-12-17');
    await send({ data: { workouts: [{ ...strength, start, end }, dance] } });
    expect(await db.query(`SELECT activity_type, local_day::text AS day FROM workouts`)).toEqual([
      { activity_type: 'cardio_dance', day: '2026-12-19' },
    ]);
  });

  // The user picks the window in the app (7 days, 30...), so consecutive runs overlap by any amount.
  it('windows of different sizes that overlap keep one row per day, weigh-in and workout', async () => {
    const onDay = <T>(body: T, day: string): T =>
      JSON.parse(JSON.stringify(body).replace(/2026-12-1[89]/g, day)) as T;
    const window = (days: string[], steps: number) => {
      const parts = days.map((day) => ({ day, daily: onDay(aggregatedBody, day), body: onDay(samplesBody, day), workouts: onDay(workoutsBody, day) }));
      return [
        { data: { metrics: parts.flatMap((p) => p.daily.data.metrics.map((m) => (m.name === 'step_count' ? { ...m, data: [{ ...m.data[0], qty: steps }] } : m))) } },
        { data: { metrics: parts.flatMap((p) => p.body.data.metrics) } },
        { data: { workouts: parts.flatMap((p) => p.workouts.data.workouts.map((w) => ({ ...w, id: `${w.id}-${p.day}` }))) } },
      ];
    };
    const small = window(['2026-12-20', '2026-12-21'], 5000);
    const large = window(['2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22'], 6000);
    for (const body of [...small, ...large, ...small.slice(1)]) expect((await send(body)).status).toBe(200);

    expect(await count('daily_metric_values')).toBe(4 * 7);
    expect(await count('sleep_nights')).toBe(4);
    expect(await count('body_measurements')).toBe(4 * 4);
    expect(await count('workouts')).toBe(4 * 2);
    // The newest run also corrects the days it repeats.
    expect(await db.query(`SELECT DISTINCT value::int AS steps FROM daily_metric_values WHERE metric = 'steps'`)).toEqual([{ steps: 6000 }]);
  });

  it('a malformed body answers 422 and keeps the raw row with its error', async () => {
    const res = await send({ data: { metrics: [{ name: 'step_count', units: 'count', data: 'x' }] } });
    expect(res.status).toBe(422);
    expect(res.body.error).toBe('INVALID_PAYLOAD');
    const [raw] = await db.query('SELECT error, processed_at FROM raw_payloads');
    expect(raw.error).toMatch(/step_count\.data/);
    expect(raw.processed_at).toBeNull();
    expect(await count('daily_metric_values')).toBe(0);
    expect((await healthStatus()).last_error).toBe('INVALID_PAYLOAD');
  });

  it('answers 500 INGEST_USER_UNRESOLVED and stores nothing when there is not exactly one user', async () => {
    await app.get(UsersService).create('second@example.com', 'correct horse battery');
    const res = await send(aggregatedBody);
    expect(res.status).toBe(500);
    expect(res.body.error).toBe('INGEST_USER_UNRESOLVED');
    expect(await count('raw_payloads')).toBe(0);
  });
});
