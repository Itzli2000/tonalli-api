import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { WorkoutsService } from '../src/reports/workouts.service';
import { UsersService } from '../src/users/users.service';
import { WorkoutsRepository } from '../src/workouts/workouts.repository';
import { healthWorkout, hevyWorkout, template } from './fixtures/workouts';

const EMAIL = 'user@example.com';
const PASSWORD = 'correct horse battery';
const WEB = { Origin: 'http://localhost:5173' };
const AT = '2026-12-10T14:00:00Z';

type Exercises = Parameters<typeof hevyWorkout>[2];

describe('GET /workouts/:id', () => {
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
      template('press', 'chest'),
      template('row', 'lats'),
      template('hold', 'abdominals', { type: 'duration' }),
      template('push-up', 'chest', { type: 'reps_only' }),
    ]);
  });

  afterAll(async () => {
    await app.close();
  });

  const hevy = (id: string, exercises?: Exercises, user = userId) =>
    workouts.upsertHevyWorkout(user, hevyWorkout(id, AT, exercises), null);
  const idOf = async (externalId: string): Promise<string> =>
    (await db.query('SELECT id FROM workouts WHERE external_id = $1', [externalId]))[0].id;
  const detail = async (externalId: string) => app.get(WorkoutsService).detail(userId, await idOf(externalId));
  const best = (values: object) => ({ weightKg: null, reps: null, durationS: null, distanceM: null, ...values });

  it('gives the exercises in order, with their sets, best set and kilos', async () => {
    await hevy('a', [
      {
        templateId: 'press',
        sets: [{ setType: 'warmup', weightKg: 20, reps: 10 }, { weightKg: 40, reps: 9 }, { weightKg: 42.5, reps: 6, setType: 'failure' }],
      },
      { templateId: 'row', sets: [{ weightKg: 30, reps: 10 }] },
      { templateId: 'press', sets: [{ weightKg: 35, reps: 8 }] },
    ]);
    expect(await detail('a')).toEqual({
      id: await idOf('a'), title: 'Session a', day: '2026-12-10', durationMin: 60, sets: 4, volumeKg: 1395,
      exercises: [
        { position: 0, templateId: 'press', title: 'Made-up press', sets: 2, best: best({ weightKg: 40, reps: 9 }), volumeKg: 815, hasDetail: true },
        { position: 1, templateId: 'row', title: 'Made-up row', sets: 1, best: best({ weightKg: 30, reps: 10 }), volumeKg: 300, hasDetail: true },
        { position: 2, templateId: 'press', title: 'Made-up press', sets: 1, best: best({ weightKg: 35, reps: 8 }), volumeKg: 280, hasDetail: true },
      ],
    });
  });

  it('has no kilos and no detail for exercises of time or only repetitions', async () => {
    await hevy('a', [
      { templateId: 'hold', sets: [{ durationS: 40 }, { durationS: 55 }] },
      { templateId: 'push-up', sets: [{ reps: 12 }] },
    ]);
    const { volumeKg, exercises } = await detail('a');
    expect(volumeKg).toBeNull();
    expect(exercises).toMatchObject([
      { sets: 2, best: best({ durationS: 55 }), volumeKg: null, hasDetail: false },
      { sets: 1, best: best({ reps: 12 }), volumeKg: null, hasDetail: false },
    ]);
  });

  it('adds the kilos as they are shown, with one decimal at most', async () => {
    const odd = { sets: [{ weightKg: 22.68, reps: 3 }] }; // 68.04
    await hevy('a', [{ templateId: 'press', ...odd }, { templateId: 'row', ...odd }, { templateId: 'hold', sets: [{ durationS: 40 }] }]);
    const { volumeKg, exercises } = await detail('a');
    expect(exercises.map((e) => e.volumeKg)).toEqual([68, 68, null]);
    expect(volumeKg).toBe(136);
  });

  it('keeps an exercise with only warm-ups or without sets', async () => {
    await hevy('a', [{ templateId: 'press', sets: [{ setType: 'warmup', weightKg: 20, reps: 10 }] }, { templateId: 'row', sets: [] }]);
    expect((await detail('a')).exercises).toMatchObject([
      { sets: 0, best: null, volumeKg: 200 },
      { sets: 0, best: null, volumeKg: null },
    ]);
  });

  it('a watch workout has no exercises, and null sets as in the list', async () => {
    await workouts.upsertHealthWorkouts(userId, [healthWorkout('walk', AT, { activityType: 'walking' })], null);
    expect(await detail('walk')).toEqual({
      id: await idOf('walk'), title: null, day: '2026-12-10', durationMin: 60, sets: null, volumeKg: null, exercises: [],
    });
  });

  it('answers 200 over HTTP, and 404 for every id that is not in the list of the user', async () => {
    const path = async (id: string) => `/workouts/${await idOf(id)}`;
    await hevy('mine');
    expect((await request(app.getHttpServer()).get(await path('mine'))).status).toBe(401);
    const agent = request.agent(app.getHttpServer());
    await agent.post('/auth/login').set({ ...WEB, 'X-Real-IP': '198.51.100.206' }).send({ email: EMAIL, password: PASSWORD });
    expect((await agent.get(await path('mine'))).status).toBe(200);

    const other = (await app.get(UsersService).create('other@example.com', PASSWORD)).id;
    await hevy('theirs', [], other);
    await workouts.upsertHealthWorkouts(userId, [healthWorkout('merged', AT, { sourceName: 'Hevy' })], null);
    await workouts.mergeHealthCopies(userId);
    await workouts.upsertHealthWorkouts(userId, [healthWorkout('orphan', '2026-12-12T14:00:00Z', { sourceName: 'Hevy' })], null);
    await hevy('deleted');
    await workouts.markHevyWorkoutDeleted(userId, 'deleted', new Date());
    const paths = await Promise.all(['theirs', 'merged', 'orphan', 'deleted'].map(path));
    for (const url of [...paths, '/workouts/00000000-0000-4000-8000-000000000000', '/workouts/not-an-id']) {
      expect(await agent.get(url)).toMatchObject({ status: 404, body: { error: 'NOT_FOUND' } });
    }
  });
});
