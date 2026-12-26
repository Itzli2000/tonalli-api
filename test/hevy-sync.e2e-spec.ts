import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { toLocalDay } from '../src/common/local-day';
import { DailyRepository } from '../src/daily/daily.repository';
import { HevyClient } from '../src/hevy/hevy.client';
import { HevyUnauthorizedError, HevyUnavailableError } from '../src/hevy/hevy.errors';
import type { HevyExerciseTemplate, HevyWorkout, HevyWorkoutEvent } from '../src/hevy/hevy.types';
import { UsersService } from '../src/users/users.service';
import { WorkoutsRepository } from '../src/workouts/workouts.repository';
import { deleteUsers, loginAs } from './support/app';

const EMAIL = 'user@example.com';
const PASSWORD = 'correct horse battery';
const KEY = 'made-up-hevy-key-sync-1234';
const WEB = { Origin: 'http://localhost:5173' };

// Made-up Hevy data in the shape of its OpenAPI.
const template = (id: string): HevyExerciseTemplate => ({
  id,
  title: `Exercise ${id}`,
  type: 'weight_reps',
  primary_muscle_group: 'chest',
});
const workout = (id: string, templateId = 'TPL-1', reps = 5, day = '2026-12-10'): HevyWorkout => ({
  id,
  title: `Workout ${id}`,
  start_time: `${day}T14:00:00Z`,
  end_time: `${day}T15:00:00Z`,
  created_at: `${day}T15:00:00Z`,
  updated_at: `${day}T15:00:00Z`,
  exercises: [{ index: 0, title: 'x', exercise_template_id: templateId, sets: [{ index: 0, type: 'normal', weight_kg: 60, reps }] }],
});
const page = <K extends string, T>(key: K, items: T[][], n: number) => ({
  page: n,
  page_count: items.length,
  [key]: items[n - 1] ?? [],
});

/** A scripted Hevy: pages come from `script`; `failOn` throws on one call. */
const script = {
  templates: [[template('TPL-1'), template('TPL-2')]] as HevyExerciseTemplate[][],
  workouts: [] as HevyWorkout[][],
  events: [] as HevyWorkoutEvent[][],
  extraTemplates: {} as Record<string, HevyExerciseTemplate>,
  failOn: null as null | { call: string; error: Error },
  calls: [] as string[],
};
function record(call: string) {
  script.calls.push(call);
  if (script.failOn?.call === call) throw script.failOn.error;
}
const fakeHevy = {
  forKey: () => ({
    userInfo: async () => ({ id: 'hevy-user-1', username: 'made_up_lifter' }),
    templatesPage: async (n: number) => (record(`templates:${n}`), page('exercise_templates', script.templates, n)),
    workoutsPage: async (n: number) => (record(`workouts:${n}`), page('workouts', script.workouts, n)),
    eventsPage: async (since: Date, n: number) => (record(`events:${n}`), page('events', script.events, n)),
    template: async (id: string) => (record(`template:${id}`), script.extraTemplates[id]),
  }),
};

describe('Hevy sync', () => {
  let app: INestApplication;
  let db: DataSource;
  let agent: ReturnType<typeof request.agent>;
  let userId: string;
  let loginCount = 0;

  const sync = () => agent.post('/sync/hevy').set(WEB);
  const status = async () =>
    (await db.query(`SELECT cursor, last_run_at, last_error FROM source_status WHERE source = 'hevy'`))[0];
  const effectiveCount = async () => Number((await db.query('SELECT count(*) FROM effective_workouts'))[0].count);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(HevyClient)
      .useValue(fakeHevy)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    db = app.get(DataSource);
  });

  beforeEach(async () => {
    await deleteUsers(db);
    await db.query('DELETE FROM exercise_templates');
    userId = (await app.get(UsersService).create(EMAIL, PASSWORD)).id;
    // A new client IP per test: login allows 5 attempts per minute per client.
    agent = await loginAs(app, { email: EMAIL, password: PASSWORD, ip: `198.51.100.${++loginCount}` });
    await agent.put('/settings/hevy').set(WEB).send({ apiKey: KEY });
    script.workouts = [[workout('w1'), workout('w2')], [workout('w3')]];
    script.events = [];
    script.extraTemplates = {};
    script.failOn = null;
    script.calls = [];
  });

  afterAll(async () => {
    await app.close();
  });

  it('the first run backfills every template and workout page and sets the cursor', async () => {
    const before = Date.now();
    const res = await sync();

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ mode: 'backfill', workoutsUpserted: 3, workoutsDeleted: 0, pages: 3 });
    expect(await effectiveCount()).toBe(3);
    const row = await status();
    // Cursor = run start minus 5 minutes of overlap.
    expect(row.cursor.getTime()).toBeGreaterThanOrEqual(before - 5 * 60_000 - 1000);
    expect(row.cursor.getTime()).toBeLessThanOrEqual(Date.now() - 5 * 60_000);
    expect(row.last_error).toBeNull();
    expect(Number((await db.query('SELECT count(*) FROM raw_payloads'))[0].count)).toBe(3);
  });

  it("a sync merges Health's copy of a Hevy workout that arrived before it", async () => {
    await app.get(WorkoutsRepository).upsertHealthWorkouts(
      userId,
      [
        {
          externalId: 'health-copy-1',
          activityType: 'strength',
          sourceName: 'Hevy',
          startedAt: new Date('2026-12-10T14:00:20Z'),
          endedAt: new Date('2026-12-10T15:00:05Z'),
          activeKcal: null,
          avgHr: null,
          maxHr: null,
        },
      ],
      null,
    );
    await sync();
    const [row] = await db.query(`SELECT merged_into_id FROM workouts WHERE origin = 'apple_health'`);
    expect(row.merged_into_id).not.toBeNull();
  });

  it('running the backfill twice does not duplicate workouts', async () => {
    await sync();
    await db.query(`UPDATE source_status SET cursor = NULL`);
    await sync();
    expect(await effectiveCount()).toBe(3);
    expect(Number((await db.query('SELECT count(*) FROM raw_payloads'))[0].count)).toBe(3);
  });

  it('a later run reads events since the cursor, and an updated event replaces the workout', async () => {
    await sync();
    script.events = [[{ type: 'updated', workout: workout('w1', 'TPL-1', 12) }]];
    script.calls = [];

    const res = await sync();

    expect(res.body).toEqual({ mode: 'events', workoutsUpserted: 1, workoutsDeleted: 0, pages: 1 });
    expect(script.calls).toEqual(['events:1']);
    const reps = await db.query(
      `SELECT s.reps FROM workout_sets s JOIN workout_exercises e ON e.id = s.workout_exercise_id
         JOIN workouts w ON w.id = e.workout_id WHERE w.external_id = 'w1'`,
    );
    expect(reps).toEqual([{ reps: 12 }]);
  });

  it('a deleted event fills deleted_at', async () => {
    await sync();
    script.events = [[{ type: 'deleted', id: 'w2', deleted_at: '2026-12-11T10:00:00Z' }]];

    const res = await sync();

    expect(res.body.workoutsDeleted).toBe(1);
    expect(await effectiveCount()).toBe(2);
    const [row] = await db.query(`SELECT deleted_at FROM workouts WHERE external_id = 'w2'`);
    expect(row.deleted_at).toEqual(new Date('2026-12-11T10:00:00Z'));
  });

  describe('the daily table', () => {
    const workoutsOn = async (day: string) =>
      (await db.query('SELECT workouts FROM daily_summary WHERE day = $1', [day]))[0]?.workouts;

    it('is rebuilt after a sync, on both days when a workout moves to another date', async () => {
      await sync();
      expect(await workoutsOn('2026-12-10')).toBe(3);
      script.events = [[{ type: 'updated', workout: workout('w1', 'TPL-1', 5, '2026-12-12') }]];
      await sync();
      expect(await workoutsOn('2026-12-10')).toBe(2);
      expect(await workoutsOn('2026-12-12')).toBe(1);
    });

    // The first sync of a day may bring nothing, and the days since the last one still need their row.
    it('is completed up to today even when Hevy has nothing new', async () => {
      await sync();
      await db.query(`DELETE FROM daily_summary WHERE day >= '2026-12-10'`);
      await sync();
      expect(await workoutsOn('2026-12-10')).toBe(3);
      expect(await workoutsOn(toLocalDay(new Date()))).toBe(0);
    });

    it('gets the row of today when only that one is missing', async () => {
      await sync();
      const today = toLocalDay(new Date());
      await db.query('DELETE FROM daily_summary WHERE day = $1', [today]);
      await sync();
      expect(await workoutsOn(today)).toBe(0);
    });

    it('is left alone when nothing changed and it already reaches today', async () => {
      await sync();
      const rebuild = jest.spyOn(app.get(DailyRepository), 'rebuildAll');
      await sync();
      expect(rebuild).not.toHaveBeenCalled();
      rebuild.mockRestore();
    });
  });

  it('a 503 on page 3 leaves the cursor unchanged and records HEVY_UNAVAILABLE', async () => {
    await sync();
    const cursorBefore = (await status()).cursor;
    script.events = [[], [], []].map((_, i) => [{ type: 'updated' as const, workout: workout(`e${i}`) }]);
    script.failOn = { call: 'events:3', error: new HevyUnavailableError('/v1/workouts/events', 'status 503') };

    const res = await sync();

    expect(res.status).toBe(502);
    expect(res.body.error).toBe('HEVY_UNAVAILABLE');
    const row = await status();
    expect(row.cursor).toEqual(cursorBefore);
    expect(row.last_error).toBe('HEVY_UNAVAILABLE');
  });

  it('a 401 records INVALID_HEVY_KEY', async () => {
    script.failOn = { call: 'templates:1', error: new HevyUnauthorizedError('/v1/exercise_templates') };

    const res = await sync();

    expect(res.status).toBe(422);
    expect(res.body.error).toBe('INVALID_HEVY_KEY');
    expect((await status()).last_error).toBe('INVALID_HEVY_KEY');
    expect((await status()).cursor).toBeNull();
  });

  it('POST /sync/hevy answers 409 SYNC_IN_PROGRESS while the lock is held', async () => {
    const holder = db.createQueryRunner();
    await holder.connect();
    try {
      await holder.query(`SELECT pg_advisory_lock(hashtext('hevy-sync:' || $1))`, [userId]);
      const res = await sync();
      expect(res.status).toBe(409);
      expect(res.body.error).toBe('SYNC_IN_PROGRESS');
      expect(script.calls).toEqual([]);
    } finally {
      await holder.query(`SELECT pg_advisory_unlock(hashtext('hevy-sync:' || $1))`, [userId]);
      await holder.release();
    }
  });

  it('POST /sync/hevy answers 409 HEVY_NOT_CONFIGURED without a key', async () => {
    await agent.delete('/settings/hevy').set(WEB);
    const res = await sync();
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('HEVY_NOT_CONFIGURED');
  });

  it('a workout with an unknown template fetches the template first', async () => {
    script.workouts = [[workout('w9', 'TPL-NEW')]];
    script.extraTemplates = { 'TPL-NEW': template('TPL-NEW') };

    const res = await sync();

    expect(res.status).toBe(200);
    expect(script.calls).toContain('template:TPL-NEW');
    expect(await db.query(`SELECT id FROM exercise_templates WHERE id = 'TPL-NEW'`)).toHaveLength(1);
  });

  it('answers 401 without a session', async () => {
    const res = await request(app.getHttpServer()).post('/sync/hevy').set(WEB);
    expect(res.status).toBe(401);
  });
});
