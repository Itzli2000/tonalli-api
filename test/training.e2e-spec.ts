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
import { DEFAULT_PERIOD } from '../src/reports/period-query';
import { setWeeks, workoutWeeks } from '../src/reports/training-weeks';
import { TrainingService } from '../src/reports/training.service';
import type { PeriodKey, PeriodQuery } from '../src/rules/period';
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
  const training = (query: PeriodQuery = DEFAULT_PERIOD, now = NOW) => app.get(TrainingService).training(userId, query, now);
  const compared = (key: PeriodKey) => training({ key, compare: true });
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

    // P11: not training is a value. Until M7 this was null.
    it('reads 13 weeks at most, and counts 13 weeks without sets as 0', async () => {
      await hevy('too-old', '2026-09-20T18:00:00Z', 'press', sets(26)); // the Sunday before the window
      expect(await muscles()).toEqual({
        weeks: 13,
        groups: ['legs', 'back', 'chest', 'shoulders', 'arms', 'core'].map((group) => ({ group, setsPerWeek: 0 })),
      });
      await hevy('oldest', '2026-09-21T18:00:00Z', 'press', sets(26));
      expect(await muscles()).toMatchObject({ weeks: 13, groups: expect.arrayContaining([{ group: 'chest', setsPerWeek: 2 }]) });
    });

    it('counts a week of rest as 0 sets in 7d', async () => {
      await hevy('last-week', '2026-12-08T14:00:00Z', 'press', sets(3));
      expect((await training({ key: '7d', compare: false })).muscles).toMatchObject({ weeks: 1, groups: expect.arrayContaining([{ group: 'chest', setsPerWeek: 0 }]) });
    });

    it('is null while the only Hevy workout is in the current week or was deleted', async () => {
      await hevy('this-week', '2026-12-21T14:00:00Z', 'press', sets(3));
      expect(await muscles()).toBeNull();
      await hevy('deleted', '2026-12-14T14:00:00Z', 'press', sets(3));
      await workouts.markHevyWorkoutDeleted(userId, 'deleted', NOW);
      expect(await muscles()).toBeNull();
    });
  });

  describe('by period', () => {
    beforeEach(() =>
      workouts.upsertTemplates([
        template('bench', 'chest', { secondaryMuscles: ['triceps', 'shoulders'] }),
        template('squat', 'quadriceps', { secondaryMuscles: ['glutes'] }),
        template('mixed', 'full_body'),
      ]),
    );

    it('without parameters answers the 90 days, and no comparison', async () => {
      await health(healthWorkout('first', '2026-08-12T18:00:00Z'));
      await refresh();
      expect(await training()).toMatchObject({
        period: { key: '90d', range: { from: '2026-09-21', to: '2026-12-20' }, firstDay: '2026-08-12' },
        comparison: null,
        workoutsComparison: null,
        setsComparison: null,
      });
    });

    it('answers 200 with nulls for a user without data, in every period', async () => {
      for (const key of ['7d', '30d', '90d', 'ytd', 'all'] as const) {
        const res = await compared(key);
        expect(res).toMatchObject({ period: { key, firstDay: null }, muscles: null });
        expect(res.workoutsComparison).toMatchObject({ status: 'no_data_to_compare', rows: [] });
        expect(res.setsComparison).toMatchObject({ status: 'no_data_to_compare', rows: [] });
      }
    });

    it('divides the workouts by the complete weeks of the history, not by those of the range', async () => {
      // The history starts on a Wednesday: that week has 5 days in daily_summary and does not count.
      await health(
        healthWorkout('partial-week', '2026-08-12T18:00:00Z'),
        ...['08-18', '08-25', '09-01'].map((day) => healthWorkout(`before-${day}`, `2026-${day}T18:00:00Z`)),
        ...['09-22', '10-06', '11-03', '12-15'].map((day) => healthWorkout(`now-${day}`, `2026-${day}T18:00:00Z`)),
        healthWorkout('walk', '2026-12-16T18:00:00Z', { activityType: 'walking' }),
      );
      await refresh();
      const { comparison, workoutsComparison } = await compared('90d');
      const ranges = { beforeRange: { from: '2026-06-22', to: '2026-09-20' }, nowRange: { from: '2026-09-21', to: '2026-12-20' } };
      expect(comparison).toEqual({ kind: 'average', ...ranges });
      expect(workoutsComparison).toEqual({
        status: 'ok',
        ...ranges,
        rows: [
          { key: 'strength', before: 0.6, now: 0.3, change: -0.3 },
          { key: 'cardio', before: 0, now: 0.1, change: 0.1 },
          { key: 'other', before: 0, now: 0, change: 0 },
        ],
      });
    });

    it('workoutWeeks() leaves out a week without its 7 days, and orphan copies', async () => {
      await health(
        healthWorkout('partial-week', '2026-08-12T18:00:00Z'),
        healthWorkout('a', '2026-08-18T18:00:00Z'),
        healthWorkout('orphan-copy', '2026-08-19T18:00:00Z', { sourceName: 'Hevy', activityType: 'other' }),
      );
      await refresh();
      expect(await workoutWeeks(db, userId, { from: '2026-08-10', to: '2026-08-23' })).toEqual([
        { weekStart: '2026-08-17', counts: { strength: 1, cardio: 0, other: 0 } },
      ]);
    });

    it('setWeeks() counts a set once in all, and once per group: 1 or 0.5', async () => {
      await hevy('a', '2026-12-15T14:00:00Z', 'bench', sets(1));
      await hevy('b', '2026-12-16T14:00:00Z', 'mixed', [...sets(1), ...sets(1, 'warmup')]);
      expect(await setWeeks(db, userId, { from: '2026-12-07', to: '2026-12-20' })).toEqual([
        { weekStart: '2026-12-14', counts: { all: 2, legs: 0, back: 0, chest: 1, shoulders: 0.5, arms: 0.5, core: 0, other: 1 } },
      ]);
    });

    it('compares the sets, with all first and the groups in the order of muscles', async () => {
      await hevy('before', '2026-12-08T14:00:00Z', 'bench', sets(3));
      await hevy('now', '2026-12-15T14:00:00Z', 'bench', sets(2));
      await hevy('now-mixed', '2026-12-16T14:00:00Z', 'mixed', sets(1));
      await refresh();
      const { muscles, setsComparison } = await compared('7d');
      expect(muscles?.groups.map(({ group }) => group)).toEqual(['chest', 'shoulders', 'arms', 'other', 'legs', 'back', 'core']);
      expect(setsComparison).toEqual({
        status: 'ok',
        beforeRange: { from: '2026-12-07', to: '2026-12-13' },
        nowRange: { from: '2026-12-14', to: '2026-12-20' },
        rows: [
          { key: 'all', before: 3, now: 3, change: 0 },
          { key: 'chest', before: 3, now: 2, change: -1 },
          { key: 'shoulders', before: 1.5, now: 1, change: -0.5 },
          { key: 'arms', before: 1.5, now: 1, change: -0.5 },
          { key: 'other', before: 0, now: 1, change: 1 },
          ...['legs', 'back', 'core'].map((key) => ({ key, before: 0, now: 0, change: 0 })),
        ],
      });
    });

    it('leaves other out of the rows only when both sides are 0', async () => {
      await hevy('before', '2026-12-08T14:00:00Z', 'bench', sets(3));
      await refresh();
      const { muscles, setsComparison } = await compared('7d');
      // This week has no sets, so muscles keeps the order of the groups, and so do the rows.
      expect(muscles?.groups.every(({ setsPerWeek }) => setsPerWeek === 0)).toBe(true);
      expect(setsComparison?.rows.map(({ key }) => key)).toEqual(['all', 'legs', 'back', 'chest', 'shoulders', 'arms', 'core']);
      await hevy('before-mixed', '2026-12-09T14:00:00Z', 'mixed', sets(1));
      expect((await compared('7d')).setsComparison?.rows.at(-1)).toEqual({ key: 'other', before: 1, now: 0, change: -1 });
    });

    it.each(['7d', '30d', '90d'] as const)('in %s the sets of muscles are the Ahora of the comparison', async (key) => {
      await hevy('first', '2026-06-02T14:00:00Z', 'bench', sets(1));
      await hevy('a', '2026-10-20T14:00:00Z', 'squat', sets(4));
      await hevy('b', '2026-11-24T14:00:00Z', 'bench', sets(5));
      await hevy('c', '2026-12-15T14:00:00Z', 'mixed', sets(2));
      await hevy('d', '2026-12-16T14:00:00Z', 'squat', sets(3));
      await refresh();
      const { muscles, setsComparison } = await compared(key);
      expect(setsComparison?.status).toBe('ok');
      for (const { group, setsPerWeek } of muscles!.groups) {
        expect(setsComparison?.rows.find((row) => row.key === group)?.now).toBe(setsPerWeek);
      }
    });

    it('in ytd compares the first week with data with the last one', async () => {
      await health(
        healthWorkout('partial-week', '2026-03-04T18:00:00Z'),
        healthWorkout('first', '2026-03-10T18:00:00Z'),
        healthWorkout('last-a', '2026-12-15T18:00:00Z'),
        healthWorkout('last-b', '2026-12-16T18:00:00Z'),
      );
      await refresh();
      const { period, comparison, workoutsComparison, setsComparison } = await compared('ytd');
      const ranges = { beforeRange: { from: '2026-03-09', to: '2026-03-15' }, nowRange: { from: '2026-12-14', to: '2026-12-20' } };
      expect(period).toEqual({ key: 'ytd', range: { from: '2026-01-05', to: '2026-12-20' }, firstDay: '2026-03-04' });
      expect(comparison).toEqual({ kind: 'first_last', ...ranges });
      expect(workoutsComparison).toMatchObject({ status: 'ok', ...ranges, rows: expect.arrayContaining([{ key: 'strength', before: 1, now: 2, change: 1 }]) });
      expect(setsComparison).toMatchObject({ status: 'no_data_to_compare', rows: [] });
    });

    it('has 6 months in 7d, 30d and 90d, the months of the year in ytd and 12 in all', async () => {
      await health(healthWorkout('first', '2025-11-12T18:00:00Z'));
      await refresh();
      for (const key of ['7d', '30d', '90d'] as const) {
        expect((await training({ key, compare: false })).months.map(({ month }) => month)).toEqual([
          '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12',
        ]);
      }
      const march = new Date('2026-03-10T18:00:00Z');
      await app.get(DailyRepository).rebuildAll(userId, march);
      expect((await training({ key: 'ytd', compare: false }, march)).months.map(({ month }) => month)).toEqual(['2026-01', '2026-02', '2026-03']);
      const all = (await training({ key: 'all', compare: false })).months;
      expect(all).toHaveLength(12);
      expect([all[0].month, all[11].month]).toEqual(['2026-01', '2026-12']);
    });

    it('in custom has the months its two dates touch, at least 6 and the last 12 at most', async () => {
      await health(healthWorkout('first', '2024-11-12T18:00:00Z'));
      await refresh();
      const months = async (from: string, to: string) =>
        (await training({ key: 'custom', compare: false, from, to })).months.map(({ month }) => month);
      // Three months touched: the 6 that end in the month of to.
      expect(await months('2026-03-31', '2026-05-01')).toEqual(['2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05']);
      // Nine months, from a last day to a first one.
      expect(await months('2026-01-31', '2026-09-01')).toEqual([
        '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09',
      ]);
      // Eight months across a new year.
      expect(await months('2025-11-15', '2026-06-15')).toEqual([
        '2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06',
      ]);
      // Twelve months across a new year.
      expect(await months('2025-06-01', '2026-05-31')).toHaveLength(12);
      // Thirteen months touched: the last 12.
      const long = await months('2025-01-31', '2026-01-01');
      expect([long.length, long[0], long[11]]).toEqual([12, '2025-02', '2026-01']);
    });

    it('in custom counts the whole months, also after to', async () => {
      await health(healthWorkout('first-month', '2025-12-01T18:00:00Z', { activityType: 'running' }));
      await health(healthWorkout('before', '2026-05-02T18:00:00Z', { activityType: 'running' }));
      await health(healthWorkout('after', '2026-05-25T18:00:00Z', { activityType: 'running' }));
      await refresh();
      const { months } = await training({ key: 'custom', compare: false, from: '2026-05-10', to: '2026-05-20' });
      expect(months[0]).toEqual({ month: '2025-12', strength: 0, cardio: 1, other: 0, total: 1 });
      expect(months.at(-1)).toEqual({ month: '2026-05', strength: 0, cardio: 2, other: 0, total: 2 });
    });

    it('answers 400 INVALID_PERIOD for a bad period, and takes compare', async () => {
      const agent = request.agent(app.getHttpServer());
      await agent.post('/auth/login').set({ ...WEB, 'X-Real-IP': '198.51.100.207' }).send({ email: EMAIL, password: PASSWORD });
      const bad = await agent.get('/training?period=x');
      expect(bad.status).toBe(400);
      expect(bad.body.error).toBe('INVALID_PERIOD');
      const res = await agent.get('/training?period=7d&compare=previous');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ period: { key: '7d' }, comparison: { kind: 'average' }, setsComparison: { status: 'no_data_to_compare' } });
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
