import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import type { SetRow } from '../src/hevy/hevy-mapper';
import { WorkoutsService } from '../src/reports/workouts.service';
import { UsersService } from '../src/users/users.service';
import { WorkoutsRepository } from '../src/workouts/workouts.repository';
import { healthWorkout, hevyWorkout, template } from './fixtures/workouts';

const EMAIL = 'user@example.com';
const PASSWORD = 'correct horse battery';
const WEB = { Origin: 'http://localhost:5173' };
const NOT_FOUND = { status: 404, body: { error: 'NOT_FOUND', message: expect.any(String) } };

describe('GET /workouts', () => {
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

  const hevy = (...args: Parameters<typeof hevyWorkout>) => workouts.upsertHevyWorkout(userId, hevyWorkout(...args), null);
  const health = (...args: Parameters<typeof healthWorkout>) =>
    workouts.upsertHealthWorkouts(userId, [healthWorkout(...args)], null);
  const list = (after?: string) => app.get(WorkoutsService).list(userId, after);
  const items = async () => (await list()).items;
  /** `count` watch workouts, one per hour. */
  const many = (count: number, user = userId) =>
    workouts.upsertHealthWorkouts(
      user,
      Array.from({ length: count }, (_, i) => healthWorkout(`w${i}`, new Date(Date.UTC(2026, 10, 1, i)).toISOString())),
      null,
    );
  const idOf = async (externalId: string): Promise<string> =>
    (await db.query('SELECT id FROM workouts WHERE external_id = $1', [externalId]))[0].id;

  it('answers 401 without a session', async () => {
    expect((await request(app.getHttpServer()).get('/workouts')).status).toBe(401);
  });

  it('answers over HTTP: an empty list, the next page, and 404 for an `after` that is not of the user', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/auth/login').set({ ...WEB, 'X-Real-IP': '198.51.100.205' }).send({ email: EMAIL, password: PASSWORD });
    expect(await agent.get('/workouts')).toMatchObject({ status: 200, body: { items: [], nextAfter: null } });

    await many(21);
    const { nextAfter } = (await agent.get('/workouts')).body;
    expect((await agent.get('/workouts').query({ after: nextAfter })).body.items).toHaveLength(1);

    const other = (await app.get(UsersService).create('other@example.com', PASSWORD)).id;
    await workouts.upsertHealthWorkouts(other, [healthWorkout('theirs', '2026-12-10T14:00:00Z')], null);
    const unknown = '00000000-0000-4000-8000-000000000000';
    for (const after of [await idOf('theirs'), unknown, 'not-an-id', '']) {
      expect(await agent.get('/workouts').query({ after })).toMatchObject(NOT_FOUND);
    }
    expect(await agent.get(`/workouts?after=${nextAfter}&after=${nextAfter}`)).toMatchObject(NOT_FOUND);
  });

  describe('pages', () => {
    it('gives 45 workouts in 20, 20 and 5, newest first, with none repeated or missing', async () => {
      await many(45);
      // Rows 19 to 22, around the end of the first page, start at the same instant.
      await db.query(`UPDATE workouts SET started_at = '2026-11-02T01:00:00Z' WHERE external_id IN ('w23', 'w24', 'w25', 'w26')`);
      const first = await list();
      const second = await list(first.nextAfter!);
      const third = await list(second.nextAfter!);
      expect([first, second, third].map((page) => page.items.length)).toEqual([20, 20, 5]);
      expect(third.nextAfter).toBeNull();
      const ids = [first, second, third].flatMap((page) => page.items.map(({ id }) => id));
      expect(new Set(ids).size).toBe(45);
      expect([ids[0], ids[44]]).toEqual([await idOf('w44'), await idOf('w0')]);
    });

    it('has no next page with exactly 20', async () => {
      await many(20);
      expect(await list()).toMatchObject({ items: { length: 20 }, nextAfter: null });
    });

    it('goes on from a workout that was deleted in the meantime', async () => {
      await many(3);
      await hevy('gone', '2026-12-10T14:00:00Z');
      await workouts.markHevyWorkoutDeleted(userId, 'gone', new Date());
      expect((await list(await idOf('gone'))).items).toHaveLength(3);
    });
  });

  describe('source', () => {
    it.each([
      ['without a copy', [], 'hevy', null],
      ['with a copy that has a heart rate', [{ avgHr: 110, activeKcal: 210.4 }], 'hevy_and_watch', 210],
      ['with a copy without a heart rate', [{ activeKcal: 90 }], 'hevy', 90],
      ['with two copies, in one row', [{ activeKcal: 90 }, { avgHr: 110 }], 'hevy_and_watch', 90],
    ])('a Hevy workout %s', async (_name, copies, source, activeKcal) => {
      await hevy('a', '2026-12-10T14:00:00Z');
      for (const [i, copy] of copies.entries()) await health(`copy-${i}`, '2026-12-10T14:00:30Z', { sourceName: 'Hevy', ...copy });
      await workouts.mergeHealthCopies(userId);
      expect(await items()).toEqual([
        {
          id: await idOf('a'), source, activityType: 'strength', title: 'Session a', day: '2026-12-10',
          durationMin: 60, sets: 0, activeKcal,
        },
      ]);
    });

    it('a workout of the watch has no title and no sets', async () => {
      await health('walk', '2026-12-10T14:00:00Z', { activityType: 'walking', activeKcal: 140, avgHr: 100, endedAt: new Date('2026-12-10T14:32:40Z') });
      expect(await items()).toEqual([
        {
          id: await idOf('walk'), source: 'watch', activityType: 'walking', title: null, day: '2026-12-10',
          durationMin: 33, sets: null, activeKcal: 140,
        },
      ]);
    });
  });

  it('leaves out orphan copies and deleted workouts, but not a watch strength one that overlaps Hevy', async () => {
    await hevy('a', '2026-12-10T14:00:00Z');
    await health('watch', '2026-12-10T14:05:00Z');
    await hevy('deleted', '2026-12-11T14:00:00Z');
    await health('orphan', '2026-12-11T14:00:30Z', { sourceName: 'Hevy' });
    await workouts.markHevyWorkoutDeleted(userId, 'deleted', new Date());
    await workouts.mergeHealthCopies(userId);
    expect((await items()).map(({ id }) => id)).toEqual([await idOf('watch'), await idOf('a')]);
  });

  it('never lists another user', async () => {
    const other = (await app.get(UsersService).create('other@example.com', PASSWORD)).id;
    await many(2, other);
    await health('mine', '2026-12-10T14:00:00Z');
    expect((await items()).map(({ id }) => id)).toEqual([await idOf('mine')]);
  });

  it('counts the sets of every exercise without the warm-ups', async () => {
    await workouts.upsertTemplates([template('press', 'chest'), template('row', 'lats')]);
    const sets = (...types: SetRow['setType'][]) => types.map((setType) => ({ setType }));
    await hevy('a', '2026-12-10T14:00:00Z', [
      { templateId: 'press', sets: sets('warmup', 'normal', 'dropset') },
      { templateId: 'row', sets: sets('normal', 'failure') },
    ]);
    expect((await items())[0].sets).toBe(4);
  });

  it('includes today, and a session at 23:30 in Mexico City has that day', async () => {
    const now = new Date();
    await health('today', now.toISOString());
    await health('late', '2026-06-18T05:30:00Z');
    expect((await items()).map(({ day }) => day)).toEqual([healthDay(now), '2026-06-17']);
  });
});

function healthDay(at: Date): string {
  return at.toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' });
}
