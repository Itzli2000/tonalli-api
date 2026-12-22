import { INestApplication, Logger } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { spawnSync } from 'node:child_process';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { HevyClient } from '../src/hevy/hevy.client';
import { HevyConnectionsService } from '../src/hevy/hevy-connections.service';
import { HevySyncService } from '../src/hevy/hevy-sync.service';
import type { HevyWorkout, HevyWorkoutEvent } from '../src/hevy/hevy.types';
import { describeReplay } from '../src/replay/raw-replay-text';
import { RawReplayModule } from '../src/replay/raw-replay.module';
import { RawReplayService } from '../src/replay/raw-replay.service';
import { UsersService } from '../src/users/users.service';
import { WorkoutsRepository } from '../src/workouts/workouts.repository';
import { renphoCsv, renphoRow } from './fixtures/renpho-csv';
import { TEST_INGEST_TOKEN } from './setup-env';

const PASSWORD = 'correct horse battery';
const WEB = { Origin: 'http://localhost:5173' };

// Made-up bodies around the cutover day, 2026-12-18.
const steps = (...days: [string, number][]) => ({
  data: { metrics: [{ name: 'step_count', units: 'count', data: days.map(([day, qty]) => ({ date: `${day} 00:00:00 -0600`, qty })) }] },
});
const night = (day: string, hours: number) => ({
  data: {
    metrics: [
      {
        name: 'sleep_analysis',
        units: 'hr',
        data: [
          {
            date: `${day} 00:00:00 -0600`, sleepStart: `${day} 00:30:00 -0600`, sleepEnd: `${day} 07:30:00 -0600`,
            totalSleep: hours, core: 4, deep: 1, rem: 1, awake: 0.5,
          },
        ],
      },
    ],
  },
});
const weighIn = (at: string, qty: number) => ({
  data: { metrics: [{ name: 'weight_body_mass', units: 'kg', data: [{ date: at, qty, source: 'Made-up Scale' }] }] },
});
const healthWorkout = (id: string, day: string, hour: string, app: string, activityType: string) => ({
  id, start: `${day} ${hour}:00:20 -0600`, end: `${day} ${hour}:50:00 -0600`, source: { name: app }, activities: [{ activityType }],
});
const history = (values: [string, number][], weighIns: [string, number][] = []) => ({
  month: '2026-12',
  dailyValues: values.map(([day, value]) => ({ day, metric: 'steps', value })),
  bodyMeasurements: weighIns.map(([measuredAt, value]) => ({ metric: 'weight_kg', measuredAt, value, sourceName: 'Made-up Import' })),
  sleepNights: values.map(([day]) => ({
    wakeDay: day, sleepStart: `${day}T06:00:00Z`, sleepEnd: `${day}T13:00:00Z`, asleepMin: 400, coreMin: 240, deepMin: 60, remMin: 100, awakeMin: 20,
  })),
  workouts: [
    {
      externalId: 'xml:made-up', activityType: 'walking', sourceName: 'Made-up Watch', startedAt: '2026-12-17T15:00:20Z',
      endedAt: '2026-12-17T15:50:00Z', activeKcal: 100, avgHr: 100, maxHr: null,
    },
  ],
});
const lift = (id: string, day: string, reps = 5, templateId = 'TPL-1'): HevyWorkout => ({
  id, title: `Workout ${id}`, start_time: `${day}T14:00:00Z`, end_time: `${day}T15:00:00Z`,
  created_at: `${day}T15:00:00Z`, updated_at: `${day}T15:00:00Z`,
  exercises: [{ index: 0, title: 'x', exercise_template_id: templateId, sets: [{ index: 0, type: 'normal', weight_kg: 60, reps }] }],
});
const template = (id: string) => ({ id, title: `Exercise ${id}`, type: 'weight_reps', primary_muscle_group: 'chest' });

/** A scripted Hevy. */
const script = { workouts: [] as HevyWorkout[], events: [] as HevyWorkoutEvent[], calls: 0 };
const answer = <T>(body: T) => {
  script.calls++;
  return Promise.resolve(body);
};
const fakeHevy = {
  forKey: () => ({
    templatesPage: () => answer({ page: 1, page_count: 1, exercise_templates: [template('TPL-1')] }),
    workoutsPage: () => answer({ page: 1, page_count: 1, workouts: script.workouts }),
    eventsPage: () => answer({ page: 1, page_count: 1, events: script.events }),
    template: (id: string) => answer(template(id)),
  }),
};

describe('raw:replay', () => {
  let app: INestApplication;
  let db: DataSource;
  let replay: RawReplayService;
  let userId: string;
  let cookie: string[];

  const post = (path: string, body: object) =>
    request(app.getHttpServer()).post(path).set('Authorization', `Bearer ${TEST_INGEST_TOKEN}`).send(body);
  const hae = (body: object) => post('/ingest/health-auto-export', body).expect(200);
  const historyBatch = (body: object) => post('/ingest/health-history', body).expect(200);
  const upload = (file: string) =>
    request(app.getHttpServer()).post('/renpho/csv').set(WEB).set('Cookie', cookie).attach('file', Buffer.from(file), 'a.csv');
  const sync = async (events: HevyWorkoutEvent[] = []) => {
    script.events = events;
    await app.get(HevySyncService).run(userId);
  };
  const stepsOf = async (day: string): Promise<number | undefined> =>
    (await db.query(`SELECT value::int FROM daily_metric_values WHERE metric = 'steps' AND day = $1`, [day]))[0]?.value;

  /**
   * Everything the user has, without what a rebuild renews on purpose: `updated_at`, `rebuilt_at`
   * and the ids of exercises and sets, which each write of a Hevy workout inserts again.
   */
  const clean = async (workoutIds = true) => ({
    daily: await db.query('SELECT day::text, metric, value, origin, raw_payload_id FROM daily_metric_values ORDER BY day, metric'),
    nights: await db.query('SELECT * FROM sleep_nights ORDER BY wake_day'),
    body: await db.query('SELECT * FROM body_measurements ORDER BY measured_at, metric'),
    scale: await db.query('SELECT * FROM renpho_measurements ORDER BY measured_at, metric'),
    workouts: await db.query(
      `SELECT ${workoutIds ? 'w.id,' : ''} w.origin, w.external_id, w.activity_type, w.title, w.source_name, w.started_at, w.ended_at,
              w.local_day::text, w.active_kcal, w.avg_hr, w.max_hr, w.deleted_at, w.raw_payload_id, m.external_id AS merged_into
         FROM workouts w LEFT JOIN workouts m ON m.id = w.merged_into_id ORDER BY w.origin, w.external_id`,
    ),
    sets: await db.query(
      `SELECT w.external_id, e.position, e.template_id, e.notes, s.position AS set, s.set_type, s.weight_kg, s.reps
         FROM workout_sets s JOIN workout_exercises e ON e.id = s.workout_exercise_id JOIN workouts w ON w.id = e.workout_id
        ORDER BY 1, 2, 5`,
    ),
    templates: await db.query('SELECT * FROM exercise_templates ORDER BY id'),
    summary: (await db.query('SELECT * FROM daily_summary ORDER BY day')).map((row: object) => ({ ...row, rebuilt_at: null })),
  });
  /** What a replay must never write. */
  const untouched = async () => ({
    raw: await db.query('SELECT * FROM raw_payloads ORDER BY id'),
    status: await db.query('SELECT * FROM source_status ORDER BY source'),
  });
  const wipeClean = async () => {
    for (const table of ['daily_metric_values', 'sleep_nights', 'body_measurements', 'renpho_measurements', 'workouts', 'daily_summary']) {
      await db.query(`DELETE FROM ${table}`);
    }
  };

  /** A history where the order of arrival decides: see each comment. */
  const liveHistory = async () => {
    // Before the cutover: Health Auto Export first, then the history takes the day it owns, then a resend.
    await hae(steps(['2026-12-16', 1600], ['2026-12-17', 1700]));
    await hae(night('2026-12-17', 5));
    await hae(weighIn('2026-12-15 07:00:00 -0600', 70.1));
    // The history also brings the cutover day, which it does not own, and the instant of that weigh-in.
    await historyBatch(history([['2026-12-17', 1717], ['2026-12-18', 1818]], [['2026-12-15T13:00:00Z', 70.2], ['2026-12-16T13:00:00Z', 70.3]]));
    await hae(steps(['2026-12-17', 1799], ['2026-12-18', 1800], ['2026-12-19', 900]));
    await hae(steps(['2026-12-18', 1801], ['2026-12-19', 1900]));
    await hae(weighIn('2026-12-16 07:00:00 -0600', 70.4));
    // Health's copies arrive before their Hevy workouts. The walk of the 17th is already in the history.
    await hae({
      data: {
        workouts: [
          healthWorkout('copy-w1', '2026-12-19', '08', 'Hevy', 'traditional_strength_training'),
          healthWorkout('copy-w2', '2026-12-18', '08', 'Hevy', 'traditional_strength_training'),
          healthWorkout('walk', '2026-12-17', '09', 'Made-up Watch', 'walking'),
        ],
      },
    });
    script.workouts = [lift('w1', '2026-12-16'), lift('w2', '2026-12-18'), lift('w3', '2026-12-16'), lift('w4', '2026-12-16')];
    await sync();
    // w1 moves to the day of its copy, w5 uses an exercise the catalog did not have, two are deleted.
    await sync([
      { type: 'updated', workout: lift('w1', '2026-12-19', 12) },
      { type: 'updated', workout: lift('w5', '2026-12-17', 8, 'TPL-NEW') },
      { type: 'deleted', id: 'w2', deleted_at: '2026-12-19T10:00:00Z' },
      { type: 'deleted', id: 'w3' },
    ]);
    // Two exports of the scale that overlap, the second one with a corrected value.
    await upload(renphoCsv([renphoRow({ date: '2026.12.18', muscle_mass_kg: '50.2' }), renphoRow({ time: '07:31:00' })])).expect(200);
    await upload(renphoCsv([renphoRow({ date: '2026.12.18', muscle_mass_kg: '50.6' }), renphoRow({ time: '07:32:00' })])).expect(200);
    // Two bodies that could not be read.
    await post('/ingest/health-auto-export', { data: { metrics: 'secret-value' } }).expect(422);
    await upload('nothing').expect(422);
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(HevyClient).useValue(fakeHevy)
      .compile();
    app = moduleRef.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
    db = app.get(DataSource);
    replay = new RawReplayService(db);
    await db.query('DELETE FROM user_sessions');
    await db.query('DELETE FROM users');
    userId = (await app.get(UsersService).create('user@example.com', PASSWORD)).id;
    const login = await request(app.getHttpServer()).post('/auth/login').set({ ...WEB, 'X-Real-IP': '198.51.100.230' })
      .send({ email: 'user@example.com', password: PASSWORD }).expect(200);
    cookie = login.get('Set-Cookie') as string[];
  });

  beforeEach(async () => {
    jest.spyOn(app.get(HevyConnectionsService), 'getApiKey').mockResolvedValue('made-up-key');
    await wipeClean();
    for (const table of ['raw_payloads', 'source_status', 'exercise_templates']) await db.query(`DELETE FROM ${table}`);
    Object.assign(script, { workouts: [], events: [], calls: 0 });
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await app.close();
  });

  describe('over unchanged rules', () => {
    it('leaves the clean tables, the daily table, the raw rows and the sources as they were, and can be repeated', async () => {
      await liveHistory();
      const before = { ...(await clean()), ...(await untouched()) };
      // The scenario is the one its comments describe.
      expect(await Promise.all(['16', '17', '18', '19'].map((d) => stepsOf(`2026-12-${d}`)))).toEqual([1600, 1717, 1801, 1900]);
      expect(before.body.map((row: { value: string }) => row.value)).toEqual(['70.20', '70.40']);
      expect(before.workouts.map((w: Record<string, unknown>) => [w.external_id, w.deleted_at !== null, w.merged_into])).toEqual([
        ['copy-w1', false, 'w1'], ['copy-w2', false, null], ['xml:made-up', false, null],
        ['w1', false, null], ['w2', true, null], ['w3', true, null], ['w4', false, null], ['w5', false, null],
      ]);
      const callsBefore = script.calls;

      await replay.run(userId, { dryRun: false });
      expect({ ...(await clean()), ...(await untouched()) }).toEqual(before);
      await replay.run(userId, { dryRun: false });
      expect({ ...(await clean()), ...(await untouched()) }).toEqual(before);
      expect(script.calls).toBe(callsBefore);
    });

    it('makes the same tables again from empty ones', async () => {
      await liveHistory();
      const before = await clean(false);
      await wipeClean();

      await replay.run(userId, { dryRun: false });

      expect(await clean(false)).toEqual(before);
    });

    it('follows the order in which the bodies were cleaned, not the one in which they arrived', async () => {
      // Arrived, but the API stopped before cleaning it; it was sent again after a newer one.
      await app.get(WorkoutsRepository).storeRaw(userId, 'health_auto_export', 'aggregated', steps(['2026-12-19', 300]));
      await hae(steps(['2026-12-19', 400]));
      await hae(steps(['2026-12-19', 300]));
      expect(await stepsOf('2026-12-19')).toBe(300);

      await replay.run(userId, { dryRun: false });

      expect(await stepsOf('2026-12-19')).toBe(300);
    });

    it('reads a scale file with the clock of its upload', async () => {
      await upload(renphoCsv([renphoRow(), renphoRow({ date: '2026.12.18' })])).expect(200);
      // As if it had been uploaded in March, when a weigh-in of December was a scale with the wrong clock.
      await db.query(`UPDATE raw_payloads SET received_at = '2026-03-11T00:00:00Z', processed_at = '2026-03-11T00:00:00Z'`);
      await db.query('DELETE FROM renpho_measurements');

      await replay.run(userId, { dryRun: false });

      expect(await db.query('SELECT DISTINCT measured_at FROM renpho_measurements')).toEqual([{ measured_at: new Date('2026-03-10T13:30:00Z') }]);
    });
  });

  describe('after a rule is fixed', () => {
    /** What a wrong rule would have left. */
    const spoil = async () => {
      await db.query('UPDATE daily_metric_values SET value = 1');
      await db.query('UPDATE sleep_nights SET asleep_min = 1');
      await db.query('UPDATE body_measurements SET value = 1');
      await db.query('UPDATE renpho_measurements SET value = 1');
      await db.query(`UPDATE workouts SET activity_type = 'wrong', merged_into_id = NULL, local_day = '2026-12-18'`);
      await db.query('UPDATE workout_sets SET reps = 1');
      await db.query(`UPDATE exercise_templates SET primary_muscle = 'wrong' WHERE id = 'TPL-1'`);
      await db.query('UPDATE daily_summary SET steps = 1, workouts = 9');
    };

    it('writes every clean table again and rebuilds the daily table', async () => {
      await liveHistory();
      const before = await clean();
      await spoil();

      const result = await replay.run(userId, { dryRun: false });

      expect(await clean()).toEqual(before);
      expect(result.days).toBe(before.summary.length);
    });

    it('a dry run counts the same and saves nothing', async () => {
      await liveHistory();
      await spoil();
      const before = { ...(await clean()), ...(await untouched()) };

      const dry = await replay.run(userId, { dryRun: true });

      expect({ ...(await clean()), ...(await untouched()) }).toEqual(before);
      expect(dry).toEqual(await replay.run(userId, { dryRun: false }));
    });

    it('cleans a body that could not be read when it arrived, in its place, and leaves its raw row alone', async () => {
      const { id } = await app.get(WorkoutsRepository).storeRaw(
        userId, 'health_auto_export', 'aggregated', steps(['2026-12-18', 100], ['2026-12-19', 100]),
      );
      await db.query(`UPDATE raw_payloads SET error = 'a rule that is fixed now' WHERE id = $1`, [id]);
      await hae(steps(['2026-12-19', 200]));
      const before = await untouched();

      await replay.run(userId, { dryRun: false });
      await replay.run(userId, { dryRun: false });

      expect([await stepsOf('2026-12-18'), await stepsOf('2026-12-19')]).toEqual([100, 200]);
      expect(await untouched()).toEqual(before);
    });

    it('does not delete a clean row that nothing produces any more', async () => {
      await hae(steps(['2026-12-19', 200]));
      await db.query(
        `INSERT INTO daily_metric_values (user_id, day, metric, value, origin) VALUES ($1, '2026-12-18', 'steps', 5, 'hae_aggregate')`,
        [userId],
      );

      await replay.run(userId, { dryRun: false });

      expect(await stepsOf('2026-12-18')).toBe(5);
    });
  });

  describe('a raw row that cannot be cleaned', () => {
    const store = (kind: 'workout' | 'event', body: object) => app.get(WorkoutsRepository).storeRaw(userId, 'hevy', kind, body);

    it('is reported by its id and leaves nothing behind, and the rest goes on', async () => {
      script.workouts = [lift('w1', '2026-12-18')];
      await sync();
      const good = lift('half', '2026-12-18');
      const badSet = lift('refused', '2026-12-18');
      badSet.exercises[0].sets[0].type = 'secret-type' as never;
      const shape = await store('workout', { workouts: [good, { id: 'secret-id' }] });
      const refused = await store('event', { events: [{ type: 'updated', workout: good }, { type: 'updated', workout: badSet }] });
      const unknown = await store('workout', { workouts: [good, lift('w9', '2026-12-18', 5, 'TPL-GONE')] });
      await hae(steps(['2026-12-19', 200]));
      await db.query('DELETE FROM daily_metric_values');
      const calls = script.calls;

      const result = await replay.run(userId, { dryRun: false });

      expect(result.failures).toEqual([
        { rawId: shape.id, source: 'hevy', kind: 'workout', reason: 'TypeError', failedBefore: false },
        { rawId: refused.id, source: 'hevy', kind: 'event', reason: 'database error 23514', failedBefore: false },
        { rawId: unknown.id, source: 'hevy', kind: 'workout', reason: 'MissingTemplateError', failedBefore: false },
      ]);
      expect(await db.query('SELECT external_id FROM workouts')).toEqual([{ external_id: 'w1' }]);
      expect(await stepsOf('2026-12-19')).toBe(200);
      expect(script.calls).toBe(calls);
    });

    it('says which ones already failed when they arrived, and shows counts only', async () => {
      await liveHistory();
      const result = await replay.run(userId, { dryRun: true });
      const text = describeReplay(result, { dryRun: true }).join('\n');

      expect(result.failures).toMatchObject([
        { source: 'health_auto_export', reason: 'InvalidHealthPayloadError', failedBefore: true },
        { source: 'renpho_csv', reason: 'InvalidRenphoCsvError', failedBefore: true },
      ]);
      expect(text).toContain('health_auto_export aggregated: 5 raw rows, 1 failed; 7 daily values, 1 nights, 0 body values, 0 workouts');
      expect(text).toContain('health_history day_batch: 1 raw rows, 0 failed; 2 daily values, 2 nights, 2 body values, 1 workouts');
      expect(text).toContain('hevy event: 1 raw rows, 0 failed; 2 workouts, 2 deletions');
      expect(text).toContain('renpho_csv csv: 3 raw rows, 1 failed; 4 weigh-ins');
      expect(text).toContain('Dry run: nothing was saved');
      expect(text).not.toMatch(/secret|Workout|Exercise|TPL|Made-up|70\.|1801|50\.6/);
    });
  });

  describe('stopped halfway', () => {
    it('leaves everything as it was, and the next run finishes', async () => {
      await liveHistory();
      const right = await clean();
      await db.query('UPDATE daily_metric_values SET value = 1');
      await db.query('UPDATE workout_sets SET reps = 1');
      const before = { ...(await clean()), ...(await untouched()) };
      // The last step fails, with everything else already written.
      await db.query(`CREATE FUNCTION test_refuse_day() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE 'refused'; END $$`);
      await db.query('CREATE TRIGGER test_refuse BEFORE INSERT ON daily_summary FOR EACH ROW EXECUTE FUNCTION test_refuse_day()');
      try {
        await expect(replay.run(userId, { dryRun: false })).rejects.toThrow('refused');
      } finally {
        await db.query('DROP TRIGGER test_refuse ON daily_summary');
        await db.query('DROP FUNCTION test_refuse_day');
      }
      expect({ ...(await clean()), ...(await untouched()) }).toEqual(before);

      await replay.run(userId, { dryRun: false });
      expect(await clean()).toEqual(right);
    });

    it('an error that is not about the raw row stops the run instead of being reported', async () => {
      await hae(steps(['2026-12-19', 200]));
      await db.query('UPDATE daily_metric_values SET value = 1');
      await db.query(`CREATE FUNCTION test_cancel() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE 'cancelled' USING ERRCODE = '57014'; END $$`);
      await db.query('CREATE TRIGGER test_cancel BEFORE UPDATE ON daily_metric_values FOR EACH ROW EXECUTE FUNCTION test_cancel()');
      try {
        await expect(replay.run(userId, { dryRun: false })).rejects.toThrow('cancelled');
      } finally {
        await db.query('DROP TRIGGER test_cancel ON daily_metric_values');
        await db.query('DROP FUNCTION test_cancel');
      }
      expect(await stepsOf('2026-12-19')).toBe(1);
    });
  });

  describe('next to the live API', () => {
    const waiting = async () =>
      Number(
        (await db.query(`SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`))[0].count,
      );
    const until = async (condition: () => Promise<boolean>) => {
      for (let i = 0; i < 200; i++) {
        if (await condition()) return;
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      throw new Error('it never happened');
    };

    /** Runs `during` while a replay is stopped at its first raw row, a weigh-in someone else holds. */
    const whileReplaying = async (during: () => Promise<void>) => {
      const holder = db.createQueryRunner();
      await holder.connect();
      await holder.startTransaction();
      await holder.query('SELECT 1 FROM body_measurements FOR UPDATE');
      const running = replay.run(userId, { dryRun: false });
      try {
        await until(async () => (await waiting()) === 1);
        await during();
      } finally {
        await holder.commitTransaction();
        await holder.release();
      }
      return running;
    };

    it('a body that arrives during a replay waits for it and wins', async () => {
      await hae(weighIn('2026-12-19 07:00:00 -0600', 70));
      await hae(steps(['2026-12-19', 100]));
      let live: Promise<unknown> = Promise.resolve();
      let answered = false;

      await whileReplaying(async () => {
        live = hae(steps(['2026-12-19', 200])).then(() => {
          answered = true;
        });
        await until(async () => answered || (await waiting()) === 2);
      });
      await live;

      expect(await stepsOf('2026-12-19')).toBe(200);
      expect((await db.query(`SELECT steps FROM daily_summary WHERE day = '2026-12-19'`))[0].steps).toBe(200);
    });

    it('a Hevy sync during a replay is refused and keeps its cursor, and works afterwards', async () => {
      await hae(weighIn('2026-12-19 07:00:00 -0600', 70));
      script.workouts = [lift('w1', '2026-12-18')];
      await sync();
      const before = await untouched();

      await whileReplaying(async () => {
        await expect(sync()).rejects.toMatchObject({ code: 'SYNC_IN_PROGRESS' });
      });

      expect(await untouched()).toEqual(before);
      await sync([{ type: 'deleted', id: 'w1' }]);
      expect(await db.query('SELECT 1 FROM effective_workouts')).toEqual([]);
    });

    it('does not start while a Hevy sync is running', async () => {
      await hae(steps(['2026-12-19', 200]));
      await db.query('UPDATE daily_metric_values SET value = 1');
      const holder = db.createQueryRunner();
      await holder.connect();
      try {
        await holder.query(`SELECT pg_advisory_lock(hashtext('hevy-sync:' || $1))`, [userId]);
        await expect(replay.run(userId, { dryRun: false })).rejects.toMatchObject({ code: 'SYNC_IN_PROGRESS' });
        expect(await stepsOf('2026-12-19')).toBe(1);
      } finally {
        await holder.query(`SELECT pg_advisory_unlock(hashtext('hevy-sync:' || $1))`, [userId]);
        await holder.release();
      }
      expect((await db.query(`SELECT count(*) FROM pg_locks WHERE locktype = 'advisory'`))[0].count).toBe('0');
    });
  });

  describe('the command, through npm', () => {
    const npm = (...args: string[]) => {
      // Jest's own copy of process.env, with the values of setup-env.ts: a child does not get it by itself.
      const options = { encoding: 'utf8', env: process.env } as const;
      const { status, stdout, stderr } = spawnSync('npm', ['run', '--silent', 'raw:replay', ...args], options);
      return { status, stdout, stderr };
    };

    it('does not save when npm keeps --dry-run for itself', async () => {
      await hae(steps(['2026-12-19', 200]));
      await db.query('UPDATE daily_metric_values SET value = 1');

      const { status, stdout, stderr } = npm('--dry-run', '--', '--all');

      expect(await stepsOf('2026-12-19')).toBe(1);
      expect(status).toBe(1);
      expect(stdout).toBe('');
      expect(stderr).toMatch(/npm kept[^]*Usage: raw:replay --all \[--dry-run\]/);
    }, 30_000);

    it('ends with 0 when a body fails as when it arrived, and with 2 when one fails for a new reason', async () => {
      await hae(steps(['2026-12-19', 200]));
      await post('/ingest/health-auto-export', { data: { metrics: 'secret-value' } }).expect(422);
      expect(npm('--', '--all', '--dry-run')).toMatchObject({ status: 0, stdout: expect.stringMatching(/^Dry run: nothing will be saved\n/) });

      await app.get(WorkoutsRepository).storeRaw(userId, 'hevy', 'workout', {});
      await db.query('UPDATE daily_metric_values SET value = 1');

      expect(npm('--', '--all')).toMatchObject({ status: 2, stdout: expect.stringMatching(/^This run saves\n[^]*\nSaved\n$/) });
      expect(await stepsOf('2026-12-19')).toBe(200);
    }, 30_000);
  });

  it('runs without the Hevy client and without the scheduler, so it cannot call Hevy or start a sync', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const command = await Test.createTestingModule({ imports: [RawReplayModule] }).compile();
    try {
      expect(command.get(RawReplayService)).toBeInstanceOf(RawReplayService);
      expect(() => command.get(HevyClient, { strict: false })).toThrow();
      expect(() => command.get(SchedulerRegistry, { strict: false })).toThrow();
    } finally {
      await command.close();
    }
  });
});
