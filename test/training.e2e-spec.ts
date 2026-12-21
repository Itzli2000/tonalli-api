import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { DailyRepository } from '../src/daily/daily.repository';
import type { HealthWorkoutRow } from '../src/health-data/health-rows';
import type { SetRow } from '../src/hevy/hevy-mapper';
import { HomeService } from '../src/reports/home.service';
import { TrainingService } from '../src/reports/training.service';
import { UsersService } from '../src/users/users.service';
import { WorkoutsRepository } from '../src/workouts/workouts.repository';
import { healthWorkout, hevyWorkout, template } from './fixtures/workouts';

const EMAIL = 'user@example.com';
const PASSWORD = 'correct horse battery';
const WEB = { Origin: 'http://localhost:5173' };

// Made-up values. "Now" is Wednesday 2026-12-23 23:30 in Mexico City, so the last day is Tuesday the
// 22nd and the last complete week goes from the 14th to the 20th.
const NOW = new Date('2026-12-24T05:30:00Z');

const NO_WORKOUTS = { strength: 0, cardio: 0, other: 0, total: 0 };
const NO_DATA = { strength: null, cardio: null, other: null, total: null };

describe('GET /training', () => {
  let app: INestApplication;
  let db: DataSource;
  let workouts: WorkoutsRepository;
  let userId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    db = app.get(DataSource);
    workouts = app.get(WorkoutsRepository);
  });

  beforeEach(async () => {
    await db.query('DELETE FROM user_sessions');
    await db.query('DELETE FROM users');
    await db.query('DELETE FROM exercise_templates');
    userId = (await app.get(UsersService).create(EMAIL, PASSWORD)).id;
  });

  afterAll(async () => {
    await app.close();
  });

  /** A Hevy workout with these sets of one exercise. */
  const hevy = (id: string, startedAt: string, templateId?: string, sets: Partial<SetRow>[] = [], user = userId) =>
    workouts.upsertHevyWorkout(user, hevyWorkout(id, startedAt, templateId ? [{ templateId, sets }] : []), null);
  const health = (...rows: HealthWorkoutRow[]) => workouts.upsertHealthWorkouts(userId, rows, null);
  /** What an ingestion does after storing the workouts. */
  const refresh = async () => {
    await workouts.mergeHealthCopies(userId);
    await app.get(DailyRepository).rebuildAll(userId, NOW);
  };
  const training = () => app.get(TrainingService).training(userId, NOW);
  const currentMonth = async () => (await training()).months.at(-1);
  const sets = (count: number, setType: SetRow['setType'] = 'normal') => Array.from({ length: count }, () => ({ setType }));

  it('answers 401 without a session', async () => {
    expect((await request(app.getHttpServer()).get('/training')).status).toBe(401);
  });

  it('answers 200 with nulls for a user without data', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/auth/login').set({ ...WEB, 'X-Real-IP': '198.51.100.204' }).send({ email: EMAIL, password: PASSWORD });
    const res = await agent.get('/training');
    expect(res.status).toBe(200);
    expect(res.body.months).toHaveLength(6);
    for (const month of res.body.months) expect(month).toEqual({ month: expect.any(String), ...NO_DATA });
    expect(res.body).toMatchObject({ muscles: null, hevy: { connected: false, lastRunAt: null, failing: false } });
  });

  describe('months', () => {
    it('has null before the first day with data, and 0 in a month without workouts', async () => {
      await health(healthWorkout('run', '2026-09-30T18:00:00Z', { activityType: 'running' }));
      await health(healthWorkout('yoga', '2026-11-01T18:00:00Z', { activityType: 'yoga' }));
      await refresh();
      const { asOf, months } = await training();
      expect(asOf).toBe('2026-12-22');
      expect(months).toEqual([
        { month: '2026-07', ...NO_DATA },
        { month: '2026-08', ...NO_DATA },
        { month: '2026-09', strength: 0, cardio: 1, other: 0, total: 1 },
        { month: '2026-10', ...NO_WORKOUTS },
        { month: '2026-11', strength: 0, cardio: 0, other: 1, total: 1 },
        { month: '2026-12', ...NO_WORKOUTS },
      ]);
    });

    it('counts the same strength sessions as Inicio, also on a day with Hevy and the watch', async () => {
      await hevy('a', '2026-12-10T14:00:00Z');
      await health(
        healthWorkout('watch-same-day', '2026-12-10T14:05:00Z'),
        healthWorkout('watch-alone', '2026-12-12T14:00:00Z'),
        healthWorkout('walk', '2026-12-10T20:00:00Z', { activityType: 'walking' }),
      );
      await refresh();
      const month = await currentMonth();
      expect(month).toEqual({ month: '2026-12', strength: 2, cardio: 1, other: 0, total: 3 });
      expect(month?.strength).toBe((await app.get(HomeService).home(userId, NOW)).indicators.strength.value);
    });

    it('counts a merged copy once', async () => {
      await hevy('a', '2026-12-10T14:00:00Z');
      await health(healthWorkout('copy', '2026-12-10T14:00:30Z', { sourceName: 'Hevy' }));
      await refresh();
      expect(await currentMonth()).toMatchObject({ strength: 1, total: 1 });
    });

    it('counts an orphan copy in no row, whatever its type', async () => {
      await health(
        healthWorkout('orphan', '2026-12-10T14:00:00Z', { sourceName: 'Hevy' }),
        healthWorkout('orphan-other', '2026-12-11T14:00:00Z', { sourceName: 'Hevy', activityType: 'other' }),
      );
      await refresh();
      expect(await currentMonth()).toEqual({ month: '2026-12', ...NO_WORKOUTS });
    });

    it('never counts another user', async () => {
      const other = (await app.get(UsersService).create('other@example.com', PASSWORD)).id;
      await workouts.upsertTemplates([template('press', 'chest')]);
      await workouts.upsertHealthWorkouts(other, [healthWorkout('run', '2026-12-10T14:00:00Z', { activityType: 'running' })], null);
      await hevy('theirs', '2026-12-15T14:00:00Z', 'press', sets(3), other);
      await health(healthWorkout('yoga', '2026-12-10T14:00:00Z', { activityType: 'yoga' }));
      await refresh();
      expect(await currentMonth()).toEqual({ month: '2026-12', strength: 0, cardio: 0, other: 1, total: 1 });
      expect((await training()).muscles).toBeNull();
    });
  });

  it('a workout of today changes neither months nor muscles', async () => {
    await workouts.upsertTemplates([template('press', 'chest')]);
    await hevy('before', '2026-12-15T14:00:00Z', 'press', sets(3));
    await refresh();
    const before = await training();
    await hevy('today', '2026-12-23T14:00:00Z', 'press', sets(9));
    await health(healthWorkout('run-today', '2026-12-23T20:00:00Z', { activityType: 'running' }));
    await refresh();
    expect(await training()).toEqual(before);
  });

  describe('muscles', () => {
    const muscles = async () => (await training()).muscles;

    beforeEach(() =>
      workouts.upsertTemplates([
        template('press', 'chest'),
        template('squat', 'quadriceps', { secondaryMuscles: ['glutes', 'hamstrings', 'lower_back'] }),
        template('mixed', 'full_body'),
        template('row', 'lats', { secondaryMuscles: ['neck'] }),
      ]),
    );

    it('divides by the complete weeks since the first Hevy workout, with the six groups always', async () => {
      await hevy('first', '2026-12-02T14:00:00Z', 'press', [...sets(5), ...sets(1, 'failure'), ...sets(2, 'warmup'), ...sets(2, 'dropset')]);
      expect(await muscles()).toEqual({
        weeks: 3,
        groups: [
          { group: 'chest', setsPerWeek: 2 },
          ...['legs', 'back', 'shoulders', 'arms', 'core'].map((group) => ({ group, setsPerWeek: 0 })),
        ],
      });
    });

    it('counts a set once per group, puts the group with most sets first, and rounds', async () => {
      await hevy('first', '2026-12-02T14:00:00Z', 'press', sets(1));
      await hevy('second', '2026-12-14T14:00:00Z', 'squat', sets(4));
      expect((await muscles())?.groups.slice(0, 3)).toEqual([
        { group: 'legs', setsPerWeek: 1.3 },
        { group: 'back', setsPerWeek: 0.7 },
        { group: 'chest', setsPerWeek: 0.3 },
      ]);
    });

    it('adds other only when it has sets', async () => {
      await hevy('a', '2026-12-14T14:00:00Z', 'mixed', sets(2));
      expect((await muscles())?.groups).toHaveLength(7);
      expect((await muscles())?.groups[0]).toEqual({ group: 'other', setsPerWeek: 2 });
    });

    it('leaves out other when it is 0 as shown', async () => {
      await hevy('first', '2026-09-21T18:00:00Z');
      await hevy('a', '2026-12-14T14:00:00Z', 'row', sets(1)); // half a set in 13 weeks
      expect((await muscles())?.groups).toHaveLength(6);
    });

    it('leaves out the sets of deleted workouts and of other users', async () => {
      const other = (await app.get(UsersService).create('other@example.com', PASSWORD)).id;
      await hevy('mine', '2026-12-14T14:00:00Z', 'press', sets(1));
      await hevy('theirs', '2026-12-14T14:00:00Z', 'press', sets(3), other);
      await hevy('deleted', '2026-12-15T14:00:00Z', 'press', sets(5));
      await workouts.markHevyWorkoutDeleted(userId, 'deleted', NOW);
      expect((await muscles())?.groups[0]).toEqual({ group: 'chest', setsPerWeek: 1 });
    });

    it('reads 13 weeks at most', async () => {
      await hevy('too-old', '2026-09-20T18:00:00Z', 'press', sets(26)); // the Sunday before the window
      expect(await muscles()).toBeNull();
      await hevy('oldest', '2026-09-21T18:00:00Z', 'press', sets(26));
      expect(await muscles()).toMatchObject({ weeks: 13, groups: expect.arrayContaining([{ group: 'chest', setsPerWeek: 2 }]) });
    });

    it('is null while the only Hevy workout is in the current week or was deleted', async () => {
      await hevy('this-week', '2026-12-21T14:00:00Z', 'press', sets(3));
      expect(await muscles()).toBeNull();
      await hevy('deleted', '2026-12-14T14:00:00Z', 'press', sets(3));
      await workouts.markHevyWorkoutDeleted(userId, 'deleted', NOW);
      expect(await muscles()).toBeNull();
    });
  });

  describe('hevy', () => {
    const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);
    const status = (run: number | null, error: string | null) =>
      db.query(`INSERT INTO source_status (user_id, source, last_run_at, last_error) VALUES ($1, 'hevy', $2, $3)`, [
        userId, run === null ? null : hoursAgo(run), error,
      ]);

    it.each([
      [23, null, false],
      [25, null, true],
      [1, 'HEVY_UNAVAILABLE', true],
      [null, 'INVALID_HEVY_KEY', true],
    ])('last good run %s hours ago and error %s: failing %s, as in Inicio', async (run, error, failing) => {
      await db.query(
        `INSERT INTO hevy_connections (user_id, kind, secret_ciphertext, secret_last4, hevy_user_id, hevy_username)
         VALUES ($1, 'api_key', 'made-up', '0000', 'made-up', 'made-up')`,
        [userId],
      );
      await status(run, error);
      expect((await training()).hevy).toEqual({ connected: true, lastRunAt: run === null ? null : hoursAgo(run), failing });
      expect((await app.get(HomeService).home(userId, NOW)).staleSources).toHaveLength(failing ? 1 : 0);
    });
  });
});
