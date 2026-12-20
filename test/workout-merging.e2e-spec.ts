import { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import type { HealthWorkoutRow } from '../src/health-data/health-rows';
import { mapWorkout } from '../src/hevy/hevy-mapper';
import { UsersService } from '../src/users/users.service';
import { WorkoutsRepository } from '../src/workouts/workouts.repository';

// Made-up workouts; only the shapes are real. The Hevy one runs 14:00-15:00 UTC.
const hevyRows = () =>
  mapWorkout({
    id: 'hevy-1',
    title: 'Pierna',
    start_time: '2026-12-10T14:00:00Z',
    end_time: '2026-12-10T15:00:00Z',
    created_at: '2026-12-10T15:00:00Z',
    updated_at: '2026-12-10T15:00:00Z',
    exercises: [],
  });
const healthCopy = (overrides: Partial<HealthWorkoutRow> = {}): HealthWorkoutRow => ({
  externalId: 'health-1',
  activityType: 'strength',
  sourceName: 'Hevy',
  startedAt: new Date('2026-12-10T14:00:30Z'),
  endedAt: new Date('2026-12-10T15:00:10Z'),
  activeKcal: 250,
  avgHr: 110,
  maxHr: 150,
  ...overrides,
});

describe('Workout merging', () => {
  let app: INestApplicationContext;
  let db: DataSource;
  let repo: WorkoutsRepository;
  let userId: string;

  const mergedInto = async (externalId: string): Promise<string | null> =>
    (await db.query(`SELECT merged_into_id FROM workouts WHERE origin = 'apple_health' AND external_id = $1`, [externalId]))[0]
      .merged_into_id;
  const hevyId = async (): Promise<string> => (await db.query(`SELECT id FROM workouts WHERE origin = 'hevy'`))[0].id;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await moduleRef.init();
    db = app.get(DataSource);
    repo = app.get(WorkoutsRepository);
  });

  beforeEach(async () => {
    await db.query('DELETE FROM user_sessions');
    await db.query('DELETE FROM users');
    userId = (await app.get(UsersService).create('user@example.com', 'correct horse battery')).id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('stores raw payloads per source: the same body from two sources is two rows', async () => {
    const body = { data: { workouts: [] } };
    const hae = await repo.storeRaw(userId, 'health_auto_export', 'workout', body);
    const again = await repo.storeRaw(userId, 'health_auto_export', 'workout', body);
    const hevy = await repo.storeRaw(userId, 'hevy', 'workout', body);
    expect(again).toEqual({ id: hae.id, duplicate: true });
    expect(hevy.duplicate).toBe(false);
    const sources = await db.query('SELECT source FROM raw_payloads ORDER BY source');
    expect(sources.map((r: { source: string }) => r.source)).toEqual(['health_auto_export', 'hevy']);
  });

  it('upserting the same Health workout twice keeps one row with its local day and numbers', async () => {
    await repo.upsertHealthWorkouts(userId, [healthCopy()], null);
    await repo.upsertHealthWorkouts(userId, [healthCopy({ activeKcal: 260 })], null);
    const rows = await db.query(
      `SELECT activity_type, source_name, local_day::text AS day, active_kcal::float AS kcal, avg_hr::float AS avg
         FROM workouts WHERE origin = 'apple_health'`,
    );
    expect(rows).toEqual([{ activity_type: 'strength', source_name: 'Hevy', day: '2026-12-10', kcal: 260, avg: 110 }]);
  });

  it("merges Health's copy into the overlapping Hevy workout, whichever arrives first", async () => {
    await repo.upsertHealthWorkouts(userId, [healthCopy()], null);
    expect(await repo.mergeHealthCopies(userId)).toBe(0); // the Hevy one has not arrived yet
    await repo.upsertHevyWorkout(userId, hevyRows(), null);
    expect(await repo.mergeHealthCopies(userId)).toBe(1);
    expect(await mergedInto('health-1')).toBe(await hevyId());
    expect(await repo.mergeHealthCopies(userId)).toBe(0); // idempotent
    expect(await db.query('SELECT origin FROM effective_workouts')).toEqual([{ origin: 'hevy' }]);
  });

  it('unmerges the copy when the Hevy workout is deleted', async () => {
    await repo.upsertHevyWorkout(userId, hevyRows(), null);
    await repo.upsertHealthWorkouts(userId, [healthCopy()], null);
    await repo.mergeHealthCopies(userId);
    await repo.markHevyWorkoutDeleted(userId, 'hevy-1', new Date('2026-12-11T00:00:00Z'));
    await repo.mergeHealthCopies(userId);
    expect(await mergedInto('health-1')).toBeNull();
    expect(await db.query('SELECT origin FROM effective_workouts')).toEqual([{ origin: 'apple_health' }]);
  });

  it('never merges other overlapping Health workouts', async () => {
    await repo.upsertHevyWorkout(userId, hevyRows(), null);
    await repo.upsertHealthWorkouts(
      userId,
      [
        healthCopy({ externalId: 'walk', activityType: 'walking', sourceName: 'Apple Watch' }),
        healthCopy({ externalId: 'watch-strength', sourceName: 'Entrenamiento' }),
      ],
      null,
    );
    await repo.mergeHealthCopies(userId);
    expect(await mergedInto('walk')).toBeNull();
    expect(await mergedInto('watch-strength')).toBeNull();
  });
});
