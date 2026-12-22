import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { HEVY_FAILING } from '../src/reports/hevy-failing';
import { isStaleOnHome, type SourceName } from '../src/sources/source-state';
import { UsersService } from '../src/users/users.service';
import { renphoCsv, renphoRow } from './fixtures/renpho-csv';

const PASSWORD = 'correct horse battery';
const WEB = { Origin: 'http://localhost:5173' };
const HOUR = 3_600_000;
const hoursAgo = (hours: number) => new Date(Date.now() - hours * HOUR);
const never = { lastDataAt: null, lastRunAt: null, lastErrorAt: null, state: 'never' };
const NOTHING = [
  { source: 'health', ...never },
  { source: 'hevy', ...never, lastWorkoutAt: null },
  { source: 'renpho', ...never, lastMeasuredAt: null },
];

describe('GET /sources', () => {
  let app: INestApplication;
  let db: DataSource;
  let userId: string;
  let agent: ReturnType<typeof request.agent>;
  let other: ReturnType<typeof request.agent>;

  const login = async (email: string, ip: string) => {
    const session = request.agent(app.getHttpServer());
    await session.post('/auth/login').set({ ...WEB, 'X-Real-IP': ip }).send({ email, password: PASSWORD });
    return session;
  };
  const upload = () =>
    agent.post('/renpho/csv').set(WEB).attach(
      'file',
      // The latest weigh-in comes first, so the answer cannot be "the last row of the file".
      Buffer.from(renphoCsv([renphoRow({ date: '2026.03.11', time: '21:00:00' }), renphoRow()])),
      'export.csv',
    );
  const sources = async (who = agent) => (await who.get('/sources')).body;
  const addWorkout = (externalId: string, startedAt: string, { origin = 'hevy', deleted = false, owner = userId } = {}) =>
    db.query(
      `INSERT INTO workouts (user_id, origin, external_id, activity_type, started_at, ended_at, local_day, deleted_at)
       VALUES ($1, $2, $3, 'strength', $4, $4::timestamptz + interval '1 hour', $4::date, CASE WHEN $5 THEN now() END)`,
      [owner, origin, externalId, startedAt, deleted],
    );

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
    db = app.get(DataSource);
    await db.query('DELETE FROM user_sessions');
    await db.query('DELETE FROM users');
    userId = (await app.get(UsersService).create('user@example.com', PASSWORD)).id;
    await app.get(UsersService).create('other@example.com', PASSWORD);
    agent = await login('user@example.com', '198.51.100.220');
    other = await login('other@example.com', '198.51.100.221');
  });

  beforeEach(async () => {
    for (const table of ['renpho_measurements', 'workouts', 'raw_payloads', 'source_status']) await db.query(`DELETE FROM ${table}`);
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers 401 without a session', async () => {
    expect((await request(app.getHttpServer()).get('/sources')).status).toBe(401);
  });

  it('answers the three sources as never for a user without rows', async () => {
    const res = await agent.get('/sources');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(NOTHING);
  });

  it('answers each source with its dates and state, without the error code', async () => {
    const [data, run, failed] = [hoursAgo(40), hoursAgo(2), hoursAgo(1)];
    await db.query(`INSERT INTO source_status (user_id, source, last_data_at) VALUES ($1, 'health', $2)`, [userId, data]);
    await db.query(
      `INSERT INTO source_status (user_id, source, last_run_at, last_error, last_error_at)
       VALUES ($1, 'hevy', $2, 'HEVY_UNAVAILABLE', $3)`,
      [userId, run, failed],
    );
    expect(await sources()).toEqual([
      { source: 'health', lastDataAt: data.toISOString(), lastRunAt: null, lastErrorAt: null, state: 'behind' },
      { source: 'hevy', lastDataAt: null, lastRunAt: run.toISOString(), lastErrorAt: failed.toISOString(), state: 'error', lastWorkoutAt: null },
      NOTHING[2],
    ]);
  });

  it('judges the scale by its upload and tells its latest weigh-in, only to its owner', async () => {
    expect((await upload()).status).toBe(200);
    expect((await sources())[2]).toMatchObject({ state: 'ok', lastMeasuredAt: '2026-03-12T03:00:00.000Z' });

    const uploadedAt = hoursAgo(46 * 24);
    await db.query(`UPDATE source_status SET last_data_at = $1 WHERE source = 'renpho'`, [uploadedAt]);
    expect((await sources())[2]).toEqual({
      source: 'renpho',
      lastDataAt: uploadedAt.toISOString(),
      lastRunAt: null,
      lastErrorAt: null,
      state: 'behind',
      lastMeasuredAt: '2026-03-12T03:00:00.000Z',
    });
    expect(await sources(other)).toEqual(NOTHING);
  });

  it('tells the latest Hevy workout, not the last one stored, without changing the sync date or the state', async () => {
    const run = hoursAgo(2);
    await db.query(`INSERT INTO source_status (user_id, source, last_data_at, last_run_at) VALUES ($1, 'hevy', $2, $2)`, [
      userId,
      run,
    ]);
    await addWorkout('newest', '2026-03-10T18:00:00.000Z');
    await addWorkout('backfilled', '2026-01-05T18:00:00.000Z');
    expect((await sources())[1]).toEqual({
      source: 'hevy',
      lastDataAt: run.toISOString(),
      lastRunAt: run.toISOString(),
      lastErrorAt: null,
      state: 'ok',
      lastWorkoutAt: '2026-03-10T18:00:00.000Z',
    });
  });

  it('leaves out of the latest workout the deleted ones, the Apple Health ones and those of another user', async () => {
    const [{ id: otherId }] = await db.query(`SELECT id FROM users WHERE email = 'other@example.com'`);
    await addWorkout('mine', '2026-03-01T18:00:00.000Z');
    await addWorkout('deleted', '2026-03-02T18:00:00.000Z', { deleted: true });
    await addWorkout('health', '2026-03-03T18:00:00.000Z', { origin: 'apple_health' });
    await addWorkout('theirs', '2026-03-04T18:00:00.000Z', { owner: otherId });
    expect((await sources())[1].lastWorkoutAt).toBe('2026-03-01T18:00:00.000Z');
    expect((await sources(other))[1].lastWorkoutAt).toBe('2026-03-04T18:00:00.000Z');
  });

  // The rule /home had in SQL, against the function that replaced it.
  it('has the same answer as the SQL rule of /home, at and around each limit and with null dates', async () => {
    const now = new Date('2026-12-22T05:30:00Z');
    const ago = (hours: number) => new Date(now.getTime() - hours * HOUR);
    const dates = [null, ago(1), ago(24), ago(24.02), ago(36), ago(36.02), ago(2000)];
    const names: SourceName[] = ['health', 'hevy', 'renpho'];
    let stale = 0;
    for (const source of names) {
      for (const lastDataAt of dates) {
        for (const lastRunAt of dates) {
          for (const lastError of [null, 'INTERNAL']) {
            const [before] = await db.query(
              `SELECT coalesce((source = 'health' AND last_data_at < $2::timestamptz - interval '36 hours')
                            OR (source = 'hevy' AND ${HEVY_FAILING}), false) AS stale
                 FROM (SELECT $1::text AS source, $3::timestamptz AS last_data_at,
                              $4::timestamptz AS last_run_at, $5::text AS last_error) s`,
              [source, now, lastDataAt, lastRunAt, lastError],
            );
            const row = { source, lastDataAt, lastRunAt, lastError, lastErrorAt: null };
            expect({ row, stale: isStaleOnHome(row, now) }).toEqual({ row, stale: before.stale });
            stale += Number(before.stale);
          }
        }
      }
    }
    expect(stale).toBeGreaterThan(0);
  });
});
