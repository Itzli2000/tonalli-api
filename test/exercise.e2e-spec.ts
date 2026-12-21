import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { addDays } from '../src/common/local-day';
import type { SetRow } from '../src/hevy/hevy-mapper';
import { ExerciseService } from '../src/reports/exercise.service';
import { DEFAULT_PERIOD } from '../src/reports/period-query';
import type { PeriodQuery } from '../src/rules/period';
import { UsersService } from '../src/users/users.service';
import { WorkoutsRepository } from '../src/workouts/workouts.repository';
import { healthWorkout, hevyWorkout, template } from './fixtures/workouts';

const EMAIL = 'user@example.com';
const PASSWORD = 'correct horse battery';
const WEB = { Origin: 'http://localhost:5173' };

// Made-up values. "Now" is 2026-12-23 23:30 in Mexico City, already the 24th in UTC, so the 90 days
// start on 2026-09-25.
const NOW = new Date('2026-12-24T05:30:00Z');

const lift = (weightKg: number, reps: number): Partial<SetRow> => ({ weightKg, reps });
const warmup = (weightKg: number, reps: number): Partial<SetRow> => ({ setType: 'warmup', weightKg, reps });

describe('GET /exercises/:templateId', () => {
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
    await workouts.upsertTemplates([
      template('press', 'chest', { secondaryMuscles: ['triceps'] }),
      template('row', 'lats'),
      template('hold', 'abdominals', { type: 'duration' }),
    ]);
  });

  afterAll(async () => {
    await app.close();
  });

  /** A session of the press at 08:00 of that day, or at an exact instant. Its id is the day. */
  const press = (day: string, sets: Partial<SetRow>[], user = userId) =>
    workouts.upsertHevyWorkout(
      user, hevyWorkout(day, day.includes('T') ? day : `${day}T14:00:00Z`, [{ templateId: 'press', sets }]), null,
    );
  const progress = (query: PeriodQuery = DEFAULT_PERIOD) => app.get(ExerciseService).exercise(userId, 'press', query, NOW);
  const login = async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/auth/login').set({ ...WEB, 'X-Real-IP': '198.51.100.208' }).send({ email: EMAIL, password: PASSWORD });
    return agent;
  };

  it('gives the exercise, its records and its sessions, oldest first', async () => {
    await press('2026-12-10', [warmup(20, 10), lift(40, 9), lift(42.5, 5)]);
    await press('2026-12-03', [lift(45, 1), lift(35, 10)]);
    const [{ id: first }, { id: second }] = await db.query('SELECT id FROM workouts ORDER BY started_at');
    expect(await progress()).toEqual({
      templateId: 'press', title: 'Made-up press', primaryMuscle: 'chest', secondaryMuscles: ['triceps'],
      range: { from: '2026-09-25', to: '2026-12-23' },
      period: { key: '90d', range: { from: '2026-09-25', to: '2026-12-23' }, firstDay: '2026-12-03' },
      lastDay: '2026-12-10',
      records: {
        heaviest: { weightKg: 45, day: '2026-12-03' },
        oneRepMax: { kg: 52, day: '2026-12-10' },
        bestSet: { weightKg: 40, reps: 9, day: '2026-12-10' },
      },
      sessions: [
        { workoutId: first, day: '2026-12-03', oneRepMaxKg: 46.7, heaviestKg: 45, volumeKg: 395, isRecord: false },
        { workoutId: second, day: '2026-12-10', oneRepMaxKg: 52, heaviestKg: 42.5, volumeKg: 772.5, isRecord: true },
      ],
      points: [
        { from: '2026-12-03', to: '2026-12-03', unit: 'session', oneRepMaxKg: 46.7, heaviestKg: 45, volumeKg: 395, isRecord: false },
        { from: '2026-12-10', to: '2026-12-10', unit: 'session', oneRepMaxKg: 52, heaviestKg: 42.5, volumeKg: 772.5, isRecord: true },
      ],
    });
  });

  it('marks a session above every earlier one, and records keep the first day they were reached', async () => {
    // 1RM of 70, 75, 75, 74 and 80.
    const weights = [52.5, 56.25, 56.25, 55.5, 60];
    for (const [i, weight] of weights.entries()) await press(`2026-12-0${i + 1}`, [lift(weight, 10)]);
    await press('2026-12-06', [lift(60, 10)]);
    const { sessions, records } = await progress();
    expect(sessions.map((s) => s.oneRepMaxKg)).toEqual([70, 75, 75, 74, 80, 80]);
    expect(sessions.map((s) => s.isRecord)).toEqual([false, true, false, false, true, false]);
    expect(records).toEqual({
      heaviest: { weightKg: 60, day: '2026-12-05' },
      oneRepMax: { kg: 80, day: '2026-12-05' },
      bestSet: { weightKg: 60, reps: 10, day: '2026-12-05' },
    });
  });

  it('compares the kilos as they are shown: two equal figures are not a record', async () => {
    await press('2026-12-01', [lift(22.68, 10)]); // 1RM 30.24
    await press('2026-12-02', [lift(22.7, 10)]); // 1RM 30.27
    const { sessions, records } = await progress();
    expect(sessions).toMatchObject([
      { oneRepMaxKg: 30.2, heaviestKg: 22.7, volumeKg: 226.8, isRecord: false },
      { oneRepMaxKg: 30.3, heaviestKg: 22.7, volumeKg: 227, isRecord: true },
    ]);
    expect(records.heaviest).toEqual({ weightKg: 22.7, day: '2026-12-01' });
    expect(records.bestSet).toEqual({ weightKg: 22.7, reps: 10, day: '2026-12-01' });

    await press('2026-12-03', [warmup(22.68, 3), lift(22.72, 10)]); // 1RM 30.29, also 30.3; 295.24 kg
    expect((await progress()).sessions[2]).toMatchObject({ oneRepMaxKg: 30.3, volumeKg: 295.2, isRecord: false });
  });

  it('picks the best set of a session with the exact weight, as the detail of the workout', async () => {
    // 127.04 against 126.98 kg. Rounded first, they would be 127.2 against 127.4.
    await press('2026-12-01', [lift(15.88, 8), lift(9.07, 14)]);
    expect((await progress()).records.bestSet).toEqual({ weightKg: 15.9, reps: 8, day: '2026-12-01' });
  });

  it('never takes a record from a warm-up, but adds its kilos', async () => {
    await press('2026-12-01', [warmup(100, 10), lift(40, 9)]);
    await press('2026-12-02', [warmup(100, 10)]);
    const { sessions, records } = await progress();
    expect(sessions).toMatchObject([
      { oneRepMaxKg: 52, heaviestKg: 40, volumeKg: 1360 },
      { oneRepMaxKg: null, heaviestKg: null, volumeKg: 1000, isRecord: false },
    ]);
    expect(records).toMatchObject({ heaviest: { weightKg: 40 }, oneRepMax: { kg: 52 }, bestSet: { weightKg: 40 } });
  });

  it('has no 1RM with more than 15 repetitions, and the first session with one is not a record', async () => {
    await press('2026-12-01', [lift(30, 16), lift(25, 20)]);
    expect(await progress()).toMatchObject({
      records: { heaviest: { weightKg: 30 }, oneRepMax: null, bestSet: { weightKg: 25, reps: 20 } },
      sessions: [{ oneRepMaxKg: null, heaviestKg: 30, volumeKg: 980, isRecord: false }],
    });
    await press('2026-12-02', [lift(30, 15)]);
    expect((await progress()).sessions[1]).toMatchObject({ oneRepMaxKg: 45, isRecord: false });
  });

  it('has nulls for sets without weight or without repetitions done', async () => {
    await press('2026-12-01', [{ reps: 12 }, { weightKg: 20 }]);
    await press('2026-12-02', []);
    const { sessions, records } = await progress();
    const nothing = { oneRepMaxKg: null, heaviestKg: null, volumeKg: null, isRecord: false };
    expect(sessions).toMatchObject([nothing, nothing]);
    expect(records).toEqual({ heaviest: null, oneRepMax: null, bestSet: null });

    await press('2026-12-03', [lift(80, 0)]); // a failed attempt
    expect((await progress()).records.heaviest).toBeNull();
  });

  it('gives one session when the exercise comes twice in a workout', async () => {
    const exercises = [
      { templateId: 'press', sets: [lift(40, 9)] },
      { templateId: 'row', sets: [lift(90, 10)] },
      { templateId: 'press', sets: [lift(45, 6)] },
    ];
    await workouts.upsertHevyWorkout(userId, hevyWorkout('a', '2026-12-10T14:00:00Z', exercises), null);
    expect((await progress()).sessions).toMatchObject([{ oneRepMaxKg: 54, heaviestKg: 45, volumeKg: 630 }]);
  });

  it('reads the records from the whole history and the sessions from the 90 days', async () => {
    await press('2026-09-24', [lift(60, 10)]);
    const { sessions, records, lastDay } = await progress();
    expect(sessions).toEqual([]);
    expect(lastDay).toBe('2026-09-24');
    expect(records.oneRepMax).toEqual({ kg: 80, day: '2026-09-24' });

    await press('2026-09-25', [lift(45, 10)]);
    await press('2026-12-01', [lift(52.5, 10)]); // above the 90 days, below the history
    expect((await progress()).sessions).toMatchObject([
      { day: '2026-09-25', isRecord: false },
      { day: '2026-12-01', isRecord: false },
    ]);
  });

  it('includes a session of today at 23:15 in Mexico City', async () => {
    await press('2026-12-24T05:15:00Z', [lift(40, 9)]);
    expect(await progress()).toMatchObject({
      lastDay: '2026-12-23', records: { heaviest: { day: '2026-12-23' } }, sessions: [{ day: '2026-12-23' }],
    });
  });

  it('leaves out deleted workouts, the copies in Health and the sessions of another user', async () => {
    await press('2026-12-01', [lift(40, 9)]);
    await press('2026-12-02', [lift(80, 9)]);
    await workouts.markHevyWorkoutDeleted(userId, '2026-12-02', new Date());
    const copy = (day: string) => healthWorkout(`copy ${day}`, `${day}T14:00:00Z`, { sourceName: 'Hevy' });
    await workouts.upsertHealthWorkouts(userId, [copy('2026-12-01'), copy('2026-12-02')], null);
    await workouts.mergeHealthCopies(userId);
    const other = (await app.get(UsersService).create('other@example.com', PASSWORD)).id;
    await press('2026-12-03', [lift(90, 9)], other);
    expect(await progress()).toMatchObject({
      lastDay: '2026-12-01', records: { heaviest: { weightKg: 40 } }, sessions: [{ day: '2026-12-01' }],
    });
    expect((await progress()).sessions).toHaveLength(1);
  });

  it('answers 200 over HTTP, and 404 for an exercise that does not open', async () => {
    await press('2026-12-01', [lift(40, 9)]);
    expect((await request(app.getHttpServer()).get('/exercises/press')).status).toBe(401);
    const agent = request.agent(app.getHttpServer());
    await agent.post('/auth/login').set({ ...WEB, 'X-Real-IP': '198.51.100.207' }).send({ email: EMAIL, password: PASSWORD });
    expect(await agent.get('/exercises/press')).toMatchObject({ status: 200, body: { templateId: 'press' } });

    const other = (await app.get(UsersService).create('other@example.com', PASSWORD)).id;
    const row = [{ templateId: 'row', sets: [lift(40, 9)] }];
    await workouts.upsertHevyWorkout(other, hevyWorkout('theirs', '2026-12-01T14:00:00Z', row), null);
    const hold = [{ templateId: 'hold', sets: [{ durationS: 40 }] }];
    await workouts.upsertHevyWorkout(userId, hevyWorkout('hold', '2026-12-01T14:00:00Z', hold), null);
    for (const id of ['row', 'hold', 'unknown', '%00']) {
      expect(await agent.get(`/exercises/${id}`)).toMatchObject({ status: 404, body: { error: 'NOT_FOUND' } });
    }

    await workouts.markHevyWorkoutDeleted(userId, '2026-12-01', new Date());
    expect((await agent.get('/exercises/press')).status).toBe(404);
  });

  describe('by period', () => {
    it('changes the range and the sessions, but never the records or the last day', async () => {
      await press('2025-06-02', [lift(70, 10)]); // the record, outside every period but all
      await press('2026-01-05', [lift(40, 10)]);
      await press('2026-12-01', [lift(50, 10)]);
      await press('2026-12-20', [lift(55, 10)]);
      const days = async (query: PeriodQuery) => {
        const { range, sessions, records, lastDay } = await progress(query);
        expect({ records, lastDay }).toEqual({ records: expect.objectContaining({ oneRepMax: { kg: 93.3, day: '2025-06-02' } }), lastDay: '2026-12-20' });
        return { range, days: sessions.map(({ day }) => day) };
      };
      expect(await days({ key: '7d', compare: false })).toEqual({ range: { from: '2026-12-17', to: '2026-12-23' }, days: ['2026-12-20'] });
      expect(await days({ key: 'ytd', compare: false })).toEqual({
        range: { from: '2026-01-01', to: '2026-12-23' },
        days: ['2026-01-05', '2026-12-01', '2026-12-20'],
      });
      expect(await days({ key: 'all', compare: false })).toEqual({
        range: { from: '2025-06-02', to: '2026-12-23' },
        days: ['2025-06-02', '2026-01-05', '2026-12-01', '2026-12-20'],
      });
      expect((await progress({ key: 'all', compare: false })).period).toEqual({
        key: 'all', range: { from: '2025-06-02', to: '2026-12-23' }, firstDay: '2025-06-02',
      });
    });

    it('a session that beats an older one of the period is not a record when the history has a higher one', async () => {
      await press('2026-12-01', [lift(60, 10)]);
      await press('2026-12-18', [lift(45, 10)]);
      await press('2026-12-20', [lift(50, 10)]);
      const { sessions } = await progress({ key: '7d', compare: false });
      expect(sessions.map(({ day, isRecord }) => [day, isRecord])).toEqual([['2026-12-18', false], ['2026-12-20', false]]);
    });

    it('includes a session of today in every period', async () => {
      await press('2026-12-24T05:15:00Z', [lift(40, 9)]);
      for (const key of ['7d', '30d', '90d', 'ytd', 'all'] as const) {
        expect((await progress({ key, compare: false })).sessions.map(({ day }) => day)).toEqual(['2026-12-23']);
      }
    });

    it('groups more than 40 sessions of the period by week', async () => {
      // 2026-10-05 is a record: a higher 1RM than every earlier session.
      for (let i = 0; i < 41; i++) await press(addDays('2026-09-25', 2 * i), [lift(i === 5 ? 50 : 40, 9)]);
      const { sessions, points } = await progress();
      expect(sessions).toHaveLength(41);
      expect(points.every(({ unit }) => unit === 'week')).toBe(true);
      expect(points[0]).toEqual({
        from: '2026-09-25', to: '2026-09-27', unit: 'week', oneRepMaxKg: 52, heaviestKg: 40, volumeKg: 360, isRecord: false,
      });
      expect(points.map(({ isRecord }) => isRecord).slice(0, 4)).toEqual([false, false, true, false]);
    });

    it('reads the period over HTTP, and refuses compare and a malformed period', async () => {
      await press('2026-12-20', [lift(40, 9)]);
      await press('2026-12-01', [lift(40, 9)]);
      const agent = await login();
      const res = await agent.get('/exercises/press').query({ period: '7d' });
      expect(res.status).toBe(200);
      expect(res.body.period.key).toBe('7d');
      expect(res.body.sessions).toHaveLength(1);
      for (const query of ['compare=previous', 'compare=none', 'period=2w', 'period=7d&to=2026-12-23']) {
        const bad = await agent.get(`/exercises/press?${query}`);
        expect(bad.status).toBe(400);
        expect(bad.body.error).toBe('INVALID_PERIOD');
      }
    });

    it('custom draws the sessions of its two dates', async () => {
      await press('2026-11-03', [lift(40, 9)]);
      await press('2026-11-10', [lift(42.5, 9)]);
      await press('2026-12-20', [lift(45, 9)]);
      const result = await progress({ key: 'custom', compare: false, from: '2026-11-04', to: '2026-12-16' });
      expect(result.range).toEqual({ from: '2026-11-04', to: '2026-12-16' });
      expect(result.period).toEqual({ key: 'custom', range: { from: '2026-11-04', to: '2026-12-16' }, firstDay: '2026-11-03' });
      expect(result.sessions.map(({ day }) => day)).toEqual(['2026-11-10']);
      expect(result.lastDay).toBe('2026-12-20');
    });
  });
});
