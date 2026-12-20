import { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { mapTemplate, mapWorkout } from '../src/hevy/hevy-mapper';
import type { HevyWorkout } from '../src/hevy/hevy.types';
import { UsersService } from '../src/users/users.service';
import { WorkoutsRepository } from '../src/workouts/workouts.repository';

// Made-up data in the shape of Hevy's OpenAPI.
const TEMPLATES = [
  { id: 'TPL-A', title: 'Squat (Barbell)', type: 'weight_reps', primary_muscle_group: 'quadriceps' },
  { id: 'TPL-B', title: 'Plank', type: 'duration', primary_muscle_group: 'abdominals', secondary_muscle_groups: ['obliques'] },
];

function workoutWith(sets: HevyWorkout['exercises'][number]['sets']): HevyWorkout {
  return {
    id: 'made-up-workout-1',
    title: 'Pierna',
    start_time: '2026-12-20T01:00:00Z',
    end_time: '2026-12-20T02:00:00Z',
    created_at: '2026-12-20T02:00:00Z',
    updated_at: '2026-12-20T02:00:00Z',
    exercises: [{ index: 0, title: 'Squat', exercise_template_id: 'TPL-A', sets }],
  };
}

describe('WorkoutsRepository', () => {
  let app: INestApplicationContext;
  let db: DataSource;
  let repo: WorkoutsRepository;
  let userId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await moduleRef.init();
    db = app.get(DataSource);
    repo = app.get(WorkoutsRepository);
  });

  beforeEach(async () => {
    // Deleting users cascades to workouts, their exercises and sets, and raw_payloads.
    await db.query('DELETE FROM user_sessions');
    await db.query('DELETE FROM users');
    await db.query('DELETE FROM exercise_templates');
    userId = (await app.get(UsersService).create('user@example.com', 'correct horse battery')).id;
    await repo.upsertTemplates(TEMPLATES.map(mapTemplate));
  });

  afterAll(async () => {
    await app.close();
  });

  it('syncing the same workout twice with different sets leaves only the second version', async () => {
    const first = workoutWith([
      { index: 0, type: 'warmup', weight_kg: 40, reps: 10 },
      { index: 1, type: 'normal', weight_kg: 80, reps: 5 },
      { index: 2, type: 'normal', weight_kg: 80, reps: 5 },
    ]);
    const edited = workoutWith([{ index: 0, type: 'normal', weight_kg: 85, reps: 3 }]);

    await repo.upsertHevyWorkout(userId, mapWorkout(first), null);
    await repo.upsertHevyWorkout(userId, mapWorkout(edited), null);

    const workouts = await db.query('SELECT id FROM workouts WHERE user_id = $1', [userId]);
    expect(workouts).toHaveLength(1);
    const sets = await db.query(
      `SELECT s.weight_kg::float AS weight, s.reps
         FROM workout_sets s JOIN workout_exercises e ON e.id = s.workout_exercise_id
        WHERE e.workout_id = $1`,
      [workouts[0].id],
    );
    expect(sets).toEqual([{ weight: 85, reps: 3 }]);
  });

  it('storing the same raw body twice answers duplicate true', async () => {
    const body = { page: 1, page_count: 1, workouts: [workoutWith([])] };
    const first = await repo.storeRaw(userId, 'hevy', 'workout', body);
    const second = await repo.storeRaw(userId, 'hevy', 'workout', body);

    expect(first.duplicate).toBe(false);
    expect(second).toEqual({ id: first.id, duplicate: true });
    const [row] = await db.query('SELECT source, kind, length(content_sha256) AS len FROM raw_payloads');
    expect(row).toEqual({ source: 'hevy', kind: 'workout', len: 64 });
  });

  it('keeps the raw payload id on the workout', async () => {
    const raw = await repo.storeRaw(userId, 'hevy', 'workout', { workouts: [] });
    await repo.upsertHevyWorkout(userId, mapWorkout(workoutWith([])), raw.id);
    const [row] = await db.query('SELECT raw_payload_id, local_day::text FROM workouts');
    expect(row).toEqual({ raw_payload_id: raw.id, local_day: '2026-12-19' });
  });

  it('a deleted workout leaves effective_workouts, keeps its row, and comes back if updated again', async () => {
    const rows = mapWorkout(workoutWith([{ index: 0, type: 'normal', weight_kg: 80, reps: 5 }]));
    await repo.upsertHevyWorkout(userId, rows, null);

    await repo.markHevyWorkoutDeleted(userId, 'made-up-workout-1', new Date('2026-12-21T00:00:00Z'));
    expect(await db.query('SELECT id FROM effective_workouts')).toHaveLength(0);
    expect(await db.query('SELECT id FROM workouts WHERE deleted_at IS NOT NULL')).toHaveLength(1);

    await repo.upsertHevyWorkout(userId, rows, null);
    expect(await db.query('SELECT id FROM effective_workouts')).toHaveLength(1);
  });

  it('upserting a template twice updates it instead of failing', async () => {
    await repo.upsertTemplates([mapTemplate({ ...TEMPLATES[0], title: 'Squat (Bar)' })]);
    const [row] = await db.query(`SELECT title FROM exercise_templates WHERE id = 'TPL-A'`);
    expect(row.title).toBe('Squat (Bar)');
  });
});
