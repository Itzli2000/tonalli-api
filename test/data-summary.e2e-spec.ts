import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { UsersService } from '../src/users/users.service';

const PASSWORD = 'correct horse battery';
const WEB = { Origin: 'http://localhost:5173' };
const SCALE_METRICS = [
  'visceral_fat', 'body_water_pct', 'muscle_mass_kg', 'bone_mass_kg', 'protein_pct', 'bmr_kcal', 'metabolic_age',
];
const nothing = (source: string) => ({ source, count: 0, firstDay: null, lastDay: null });
const EMPTY = { firstDay: null, sources: [nothing('health'), nothing('hevy'), nothing('renpho')] };

describe('GET /data', () => {
  let app: INestApplication;
  let db: DataSource;
  let userId: string;
  let otherUserId: string;
  let agent: ReturnType<typeof request.agent>;

  const summary = async () => (await agent.get('/data').expect(200)).body;
  const source = async (name: 'health' | 'hevy' | 'renpho') =>
    (await summary()).sources.find((s: { source: string }) => s.source === name);

  const metric = (day: string, name = 'steps', owner = userId) =>
    db.query(
      `INSERT INTO daily_metric_values (user_id, day, metric, value, origin) VALUES ($1, $2, $3, 1000, 'hae_aggregate')`,
      [owner, day, name],
    );
  const body = (day: string, owner = userId) =>
    db.query(
      `INSERT INTO body_measurements (user_id, metric, measured_at, local_day, value, source_name)
       VALUES ($1, 'weight_kg', ($2::text || 'T18:00:00Z')::timestamptz, $2::date, 70, 'test')`,
      [owner, day],
    );
  const night = (day: string, owner = userId) =>
    db.query(
      `INSERT INTO sleep_nights (user_id, wake_day, sleep_start, sleep_end, asleep_min, origin)
       VALUES ($1, $2::date, ($2::text || 'T05:00:00Z')::timestamptz, ($2::text || 'T12:00:00Z')::timestamptz, 400, 'hae_aggregate')`,
      [owner, day],
    );
  const workout = (day: string, origin: 'hevy' | 'apple_health', { deleted = false, owner = userId } = {}) =>
    db.query(
      `INSERT INTO workouts (user_id, origin, external_id, activity_type, started_at, ended_at, local_day, deleted_at)
       VALUES ($1, $2, gen_random_uuid()::text, 'strength', ($3::text || 'T18:00:00Z')::timestamptz,
               ($3::text || 'T19:00:00Z')::timestamptz, $3::date, CASE WHEN $4::boolean THEN now() END)`,
      [owner, origin, day, deleted],
    );
  const weighIn = (measuredAt: string, metrics = ['muscle_mass_kg'], owner = userId) =>
    db.query(
      `INSERT INTO renpho_measurements (user_id, measured_at, metric, value)
       SELECT $1, $2, unnest($3::text[]), 50`,
      [owner, measuredAt, metrics],
    );

  const login = async (email: string, ip: string) => {
    const session = request.agent(app.getHttpServer());
    await session.post('/auth/login').set({ ...WEB, 'X-Real-IP': ip }).send({ email, password: PASSWORD }).expect(200);
    return session;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
    db = app.get(DataSource);
    await db.query('DELETE FROM user_sessions');
    await db.query('DELETE FROM users');
    userId = (await app.get(UsersService).create('user@example.com', PASSWORD)).id;
    otherUserId = (await app.get(UsersService).create('other@example.com', PASSWORD)).id;
    agent = await login('user@example.com', '198.51.100.230');
  });

  beforeEach(async () => {
    for (const table of [
      'daily_metric_values', 'body_measurements', 'sleep_nights', 'workouts',
      'renpho_measurements', 'daily_summary', 'hevy_connections',
    ]) {
      await db.query(`DELETE FROM ${table}`);
    }
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers the three sources in order, with the earliest first day of all', async () => {
    await metric('2026-03-02');
    await metric('2026-03-05');
    await workout('2026-03-01', 'hevy');
    await workout('2026-03-09', 'hevy');
    await weighIn('2026-03-03T13:00:00Z');
    await weighIn('2026-03-04T13:00:00Z');

    expect(await summary()).toEqual({
      firstDay: '2026-03-01',
      sources: [
        { source: 'health', count: 2, firstDay: '2026-03-02', lastDay: '2026-03-05' },
        { source: 'hevy', count: 2, firstDay: '2026-03-01', lastDay: '2026-03-09' },
        { source: 'renpho', count: 2, firstDay: '2026-03-03', lastDay: '2026-03-04' },
      ],
    });
  });

  it('a day in the three Health tables and with a Health workout counts once', async () => {
    await metric('2026-03-10');
    await metric('2026-03-10', 'active_kcal');
    await body('2026-03-10');
    await night('2026-03-10');
    await workout('2026-03-10', 'apple_health');

    expect(await source('health')).toEqual({ source: 'health', count: 1, firstDay: '2026-03-10', lastDay: '2026-03-10' });

    await night('2026-03-11');
    expect(await source('health')).toEqual({ source: 'health', count: 2, firstDay: '2026-03-10', lastDay: '2026-03-11' });
  });

  it('each Health table and a Health workout add their days', async () => {
    await metric('2026-03-01');
    await body('2026-03-02');
    await night('2026-03-03');
    await workout('2026-03-04', 'apple_health');

    expect(await source('health')).toEqual({ source: 'health', count: 4, firstDay: '2026-03-01', lastDay: '2026-03-04' });
  });

  it('a Hevy workout and a deleted Health workout add no day to Health', async () => {
    await workout('2026-03-10', 'hevy');
    await workout('2026-03-11', 'apple_health', { deleted: true });

    expect(await source('health')).toEqual(nothing('health'));
  });

  it('a day that only exists in daily_summary does not count', async () => {
    await db.query(`INSERT INTO daily_summary (user_id, day, weight_kg) VALUES ($1, '2026-03-10', 70)`, [userId]);

    expect(await summary()).toEqual(EMPTY);
  });

  it('a deleted Hevy workout does not count, nor does its day', async () => {
    await workout('2026-03-08', 'hevy');
    await workout('2026-03-09', 'hevy');
    await workout('2026-03-12', 'hevy', { deleted: true });
    await workout('2026-03-13', 'apple_health');

    expect(await source('hevy')).toEqual({ source: 'hevy', count: 2, firstDay: '2026-03-08', lastDay: '2026-03-09' });
  });

  it('a weigh-in counts once, whatever its metrics', async () => {
    await weighIn('2026-03-10T13:00:00Z', SCALE_METRICS);

    expect(await source('renpho')).toEqual({ source: 'renpho', count: 1, firstDay: '2026-03-10', lastDay: '2026-03-10' });
  });

  it('days are those of Mexico City', async () => {
    await weighIn('2026-03-11T05:30:00Z');

    expect(await source('renpho')).toMatchObject({ firstDay: '2026-03-10', lastDay: '2026-03-10' });
  });

  it('without data, also after DELETE /data, with the Hevy connection still there', async () => {
    expect(await summary()).toEqual(EMPTY);

    await db.query(
      `INSERT INTO hevy_connections (user_id, kind, secret_ciphertext, secret_last4, hevy_user_id, hevy_username)
       VALUES ($1, 'api_key', '\\x00', '0000', 'h', 'test')`,
      [userId],
    );
    await metric('2026-03-10');
    await workout('2026-03-10', 'hevy');
    await weighIn('2026-03-10T13:00:00Z');
    await agent.delete('/data').set(WEB).send({ confirm: 'BORRAR TODO' }).expect(204);

    expect(await summary()).toEqual(EMPTY);
    expect((await db.query('SELECT count(*) FROM hevy_connections'))[0].count).toBe('1');
  });

  it('counts only the rows of the user', async () => {
    await metric('2026-03-10', 'steps', otherUserId);
    await body('2026-03-11', otherUserId);
    await night('2026-03-12', otherUserId);
    await workout('2026-03-13', 'apple_health', { owner: otherUserId });
    await workout('2026-03-14', 'hevy', { owner: otherUserId });
    await weighIn('2026-03-15T13:00:00Z', ['muscle_mass_kg'], otherUserId);

    expect(await summary()).toEqual(EMPTY);
  });

  it('answers 401 without a session', async () => {
    const res = await request(app.getHttpServer()).get('/data');

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('UNAUTHENTICATED');
  });
});
