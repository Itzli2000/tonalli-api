import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { DailyRepository } from '../src/daily/daily.repository';
import { HevyClient } from '../src/hevy/hevy.client';
import { HevyConnectionsService } from '../src/hevy/hevy-connections.service';
import { HevySyncService } from '../src/hevy/hevy-sync.service';
import { UsersService } from '../src/users/users.service';

const PASSWORD = 'correct horse battery';
const WEB = { Origin: 'http://localhost:5173' };
const CONFIRM = { confirm: 'BORRAR TODO' };

// Each entry counts one user's rows; $1 is the user. The first block is what design 7 deletes.
const DELETED = {
  raw_payloads: 'SELECT count(*) FROM raw_payloads WHERE user_id = $1',
  body_measurements: 'SELECT count(*) FROM body_measurements WHERE user_id = $1',
  daily_metric_values: 'SELECT count(*) FROM daily_metric_values WHERE user_id = $1',
  sleep_nights: 'SELECT count(*) FROM sleep_nights WHERE user_id = $1',
  renpho_measurements: 'SELECT count(*) FROM renpho_measurements WHERE user_id = $1',
  workouts: 'SELECT count(*) FROM workouts WHERE user_id = $1',
  workout_exercises: `SELECT count(*) FROM workout_exercises e JOIN workouts w ON w.id = e.workout_id WHERE w.user_id = $1`,
  workout_sets: `SELECT count(*) FROM workout_sets s JOIN workout_exercises e ON e.id = s.workout_exercise_id
                   JOIN workouts w ON w.id = e.workout_id WHERE w.user_id = $1`,
  daily_summary: 'SELECT count(*) FROM daily_summary WHERE user_id = $1',
  source_status: 'SELECT count(*) FROM source_status WHERE user_id = $1',
};
const KEPT = {
  users: 'SELECT count(*) FROM users WHERE id = $1',
  user_sessions: `SELECT count(*) FROM user_sessions WHERE sess->'passport'->>'user' = $1::text`,
  user_settings: 'SELECT count(*) FROM user_settings WHERE user_id = $1',
  stages: 'SELECT count(*) FROM stages WHERE user_id = $1',
  hevy_connections: 'SELECT count(*) FROM hevy_connections WHERE user_id = $1',
};

describe('DELETE /data', () => {
  let app: INestApplication;
  let db: DataSource;
  let userId: string;
  let otherUserId: string;
  let agent: ReturnType<typeof request.agent>;

  const remove = (body: object = CONFIRM) => agent.delete('/data').set(WEB).send(body);

  const counts = async (queries: Record<string, string>, owner: string) => {
    const result: Record<string, number> = {};
    for (const [table, query] of Object.entries(queries)) {
      result[table] = Number((await db.query(query, [owner]))[0].count);
    }
    return result;
  };
  const templates = async () => Number((await db.query('SELECT count(*) FROM exercise_templates'))[0].count);
  const all = (queries: Record<string, string>, value: number) =>
    Object.fromEntries(Object.keys(queries).map((table) => [table, value]));

  /** One made-up row in every table that hangs from a user. */
  const seed = async (owner: string) => {
    const [{ id: raw }] = await db.query(
      `INSERT INTO raw_payloads (user_id, source, kind, content_sha256, body)
       VALUES ($1, 'hevy', 'workout', repeat('a', 64), '{}') RETURNING id`,
      [owner],
    );
    await db.query(
      `INSERT INTO body_measurements (user_id, metric, measured_at, local_day, value, source_name, raw_payload_id)
       VALUES ($1, 'weight_kg', '2026-03-10T13:00:00Z', '2026-03-10', 70, 'test', $2)`,
      [owner, raw],
    );
    await db.query(
      `INSERT INTO daily_metric_values (user_id, day, metric, value, origin) VALUES ($1, '2026-03-10', 'steps', 1000, 'hae_aggregate')`,
      [owner],
    );
    await db.query(
      `INSERT INTO sleep_nights (user_id, wake_day, sleep_start, sleep_end, asleep_min, origin)
       VALUES ($1, '2026-03-10', '2026-03-10T05:00:00Z', '2026-03-10T12:00:00Z', 400, 'hae_aggregate')`,
      [owner],
    );
    await db.query(
      `INSERT INTO renpho_measurements (user_id, measured_at, metric, value) VALUES ($1, '2026-03-10T13:00:00Z', 'muscle_mass_kg', 50)`,
      [owner],
    );
    const [{ id: workout }] = await db.query(
      `INSERT INTO workouts (user_id, origin, external_id, activity_type, started_at, ended_at, local_day, raw_payload_id)
       VALUES ($1, 'hevy', 'w1', 'strength', '2026-03-10T14:00:00Z', '2026-03-10T15:00:00Z', '2026-03-10', $2) RETURNING id`,
      [owner, raw],
    );
    const [{ id: exercise }] = await db.query(
      `INSERT INTO workout_exercises (workout_id, position, template_id) VALUES ($1, 0, 'T1') RETURNING id`,
      [workout],
    );
    await db.query(`INSERT INTO workout_sets (workout_exercise_id, position, set_type, reps) VALUES ($1, 0, 'normal', 8)`, [exercise]);
    await db.query(`INSERT INTO daily_summary (user_id, day, weight_kg) VALUES ($1, '2026-03-10', 70)`, [owner]);
    await db.query(`INSERT INTO source_status (user_id, source, cursor) VALUES ($1, 'hevy', now())`, [owner]);
    await db.query('INSERT INTO user_settings (user_id) VALUES ($1)', [owner]);
    await db.query(`INSERT INTO stages (user_id, name, kind, starts_on) VALUES ($1, 'Test stage', 'other', '2026-03-01')`, [owner]);
    await db.query(
      `INSERT INTO hevy_connections (user_id, kind, secret_ciphertext, secret_last4, hevy_user_id, hevy_username)
       VALUES ($1, 'api_key', '\\x00', '0000', 'h', 'test')`,
      [owner],
    );
  };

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
    await db.query(
      `INSERT INTO exercise_templates (id, title, type, primary_muscle) VALUES ('T1', 'Test press', 'weight_reps', 'chest')
       ON CONFLICT (id) DO NOTHING`,
    );
    await db.query('DELETE FROM user_sessions');
    await db.query('DELETE FROM users');
    userId = (await app.get(UsersService).create('user@example.com', PASSWORD)).id;
    otherUserId = (await app.get(UsersService).create('other@example.com', PASSWORD)).id;
    agent = await login('user@example.com', '198.51.100.220');
    await login('other@example.com', '198.51.100.221');
  });

  beforeEach(async () => {
    // Users and sessions stay: logging in before every test would hit the login limit.
    // The exercises and sets go with their workouts.
    const tables = Object.keys(DELETED).filter((table) => table !== 'workout_exercises' && table !== 'workout_sets');
    for (const table of [...tables, 'user_settings', 'stages', 'hevy_connections']) {
      await db.query(`DELETE FROM ${table}`);
    }
    await seed(userId);
    await seed(otherUserId);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('deletes the health data of the signed-in user and nothing else', async () => {
    const templatesBefore = await templates();
    expect(await counts(DELETED, userId)).toEqual(all(DELETED, 1));

    const res = await remove();

    expect(res.status).toBe(204);
    expect(await counts(DELETED, userId)).toEqual(all(DELETED, 0));
    expect(await counts(KEPT, userId)).toEqual(all(KEPT, 1));
    expect(await counts(DELETED, otherUserId)).toEqual(all(DELETED, 1));
    expect(await counts(KEPT, otherUserId)).toEqual(all(KEPT, 1));
    expect(await templates()).toBe(templatesBefore);
  });

  it('logs the row counts, and no content', async () => {
    const log = jest.spyOn(Logger.prototype, 'log');

    await remove().expect(204);

    expect(log.mock.calls.map(([message]) => message)).toContain(
      'health data deleted: body_measurements 1, daily_metric_values 1, sleep_nights 1, renpho_measurements 1, ' +
        'workouts 1, daily_summary 1, source_status 1, raw_payloads 1',
    );
  });

  it('keeps the session, leaves nothing to rebuild, and can be repeated', async () => {
    await remove().expect(204);

    await agent.get('/auth/me').expect(200);
    expect(await app.get(DailyRepository).rebuildAll(userId)).toBe(0);
    expect((await counts(DELETED, userId)).daily_summary).toBe(0);
    await remove().expect(204);
  });

  it('waits for a rebuild that holds the lock of the user', async () => {
    const rebuild = db.createQueryRunner();
    await rebuild.connect();
    await rebuild.startTransaction();
    await rebuild.query(`SELECT pg_advisory_xact_lock(hashtext('daily-rebuild:' || $1))`, [userId]);
    let finished = false;
    const deletion = remove().then((res) => {
      finished = true;
      return res;
    });
    try {
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(finished).toBe(false);
      expect(await counts(DELETED, userId)).toEqual(all(DELETED, 1));
    } finally {
      await rebuild.commitTransaction();
      await rebuild.release();
    }
    expect((await deletion).status).toBe(204);
    expect(await counts(DELETED, userId)).toEqual(all(DELETED, 0));
  });

  it('answers 409 and deletes nothing while a Hevy sync holds its lock', async () => {
    const sync = db.createQueryRunner();
    await sync.connect();
    await sync.query(`SELECT pg_advisory_lock(hashtext('hevy-sync:' || $1))`, [userId]);
    try {
      const res = await remove();

      expect(res.status).toBe(409);
      expect(res.body).toEqual({ error: 'SYNC_IN_PROGRESS', message: 'A Hevy sync is already running' });
      expect(await counts(DELETED, userId)).toEqual(all(DELETED, 1));
    } finally {
      await sync.query(`SELECT pg_advisory_unlock(hashtext('hevy-sync:' || $1))`, [userId]);
      await sync.release();
    }
  });

  it('leaves no lock behind, so the next sync runs and brings the history again', async () => {
    jest.spyOn(app.get(HevyConnectionsService), 'getApiKey').mockResolvedValue('made-up-key');
    jest.spyOn(app.get(HevyClient), 'forKey').mockReturnValue({
      templatesPage: async () => ({ page: 1, page_count: 1, exercise_templates: [] }),
      workoutsPage: async () => ({ page: 1, page_count: 1, workouts: [] }),
    } as unknown as ReturnType<HevyClient['forKey']>);

    await remove().expect(204);

    expect((await db.query(`SELECT count(*) FROM pg_locks WHERE locktype = 'advisory'`))[0].count).toBe('0');
    expect((await app.get(HevySyncService).run(userId)).mode).toBe('backfill');
  });

  it('deletes nothing when one of the deletes fails', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    // raw_payloads is the last one, so everything before it must be rolled back.
    await db.query(`CREATE FUNCTION test_refuse_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE 'refused'; END $$`);
    await db.query('CREATE TRIGGER test_refuse BEFORE DELETE ON raw_payloads FOR EACH ROW EXECUTE FUNCTION test_refuse_delete()');
    try {
      await remove().expect(500);
    } finally {
      await db.query('DROP TRIGGER test_refuse ON raw_payloads');
      await db.query('DROP FUNCTION test_refuse_delete');
    }
    expect(await counts(DELETED, userId)).toEqual(all(DELETED, 1));
  });

  it.each<[string, object]>([
    ['the wrong text', { confirm: 'borrar todo' }],
    ['an extra field', { ...CONFIRM, userId: 'someone' }],
    ['no body', {}],
  ])('answers 400 and deletes nothing with %s', async (_, body) => {
    const res = await remove(body);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('CONFIRMATION_REQUIRED');
    expect(await counts(DELETED, userId)).toEqual(all(DELETED, 1));
  });

  it('answers 401 without a session', async () => {
    const res = await request(app.getHttpServer()).delete('/data').set(WEB).send(CONFIRM);

    expect(res.status).toBe(401);
    expect(await counts(DELETED, userId)).toEqual(all(DELETED, 1));
  });

  it('answers 403 from another origin', async () => {
    const res = await agent.delete('/data').set({ Origin: 'https://evil.example' }).send(CONFIRM);

    expect(res.status).toBe(403);
    expect(res.body.error).toBe('FORBIDDEN_ORIGIN');
    expect(await counts(DELETED, userId)).toEqual(all(DELETED, 1));
  });
});
