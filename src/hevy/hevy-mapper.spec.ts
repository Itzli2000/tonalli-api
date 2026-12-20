import { mapTemplate, mapWorkout } from './hevy-mapper';
import type { HevyExerciseTemplate, HevyWorkout } from './hevy.types';

// Made-up workout in the shape of Hevy's OpenAPI. Empty fields are omitted, as Hevy does.
const workout: HevyWorkout = {
  id: 'made-up-workout-1',
  title: 'Pierna',
  start_time: '2026-12-20T01:00:00Z',
  end_time: '2026-12-20T02:10:00Z',
  created_at: '2026-12-20T02:11:00Z',
  updated_at: '2026-12-20T02:11:00Z',
  exercises: [
    {
      index: 1,
      title: 'Leg Press',
      exercise_template_id: 'TPL-B',
      notes: 'Asiento en 4',
      sets: [{ index: 0, type: 'failure', weight_kg: 120, reps: 8, rpe: 9.5 }],
    },
    {
      index: 0,
      title: 'Squat',
      exercise_template_id: 'TPL-A',
      sets: [
        { index: 1, type: 'normal', weight_kg: 80, reps: 5 },
        { index: 0, type: 'warmup', weight_kg: 40, reps: 10 },
        { index: 2, type: 'dropset', weight_kg: 60, reps: 8 },
        { index: 3, type: 'normal', duration_seconds: 60, distance_meters: null },
      ],
    },
  ],
};

describe('mapWorkout', () => {
  it('maps a workout to activity_type strength, source_name Hevy, its title and times', () => {
    const { workout: row } = mapWorkout(workout);
    expect(row).toEqual({
      externalId: 'made-up-workout-1',
      activityType: 'strength',
      sourceName: 'Hevy',
      title: 'Pierna',
      startedAt: new Date('2026-12-20T01:00:00Z'),
      endedAt: new Date('2026-12-20T02:10:00Z'),
      // 01:00 UTC is 19:00 of the day before in Mexico City.
      localDay: '2026-12-19',
    });
  });

  it('keeps exercise and set order from index', () => {
    const { exercises } = mapWorkout(workout);
    expect(exercises.map((e) => [e.position, e.templateId])).toEqual([
      [0, 'TPL-A'],
      [1, 'TPL-B'],
    ]);
    expect(exercises[0].sets.map((s) => s.position)).toEqual([0, 1, 2, 3]);
  });

  it('maps set types normal, warmup, dropset and failure', () => {
    const { exercises } = mapWorkout(workout);
    expect(exercises[0].sets.map((s) => s.setType)).toEqual(['warmup', 'normal', 'dropset', 'normal']);
    expect(exercises[1].sets[0].setType).toBe('failure');
  });

  it('keeps null weight, reps, distance and duration as null', () => {
    const timed = mapWorkout(workout).exercises[0].sets[3];
    expect(timed).toEqual({
      position: 3,
      setType: 'normal',
      weightKg: null,
      reps: null,
      durationS: 60,
      distanceM: null,
      rpe: null,
    });
  });

  it('treats absent rpe, notes and secondary_muscle_groups like null or an empty list', () => {
    const { exercises } = mapWorkout(workout);
    expect(exercises[0].notes).toBeNull();
    expect(exercises[1].notes).toBe('Asiento en 4');
    expect(exercises[1].sets[0].rpe).toBe(9.5);

    const template: HevyExerciseTemplate = {
      id: 'TPL-A',
      title: 'Squat (Barbell)',
      type: 'weight_reps',
      primary_muscle_group: 'quadriceps',
    };
    expect(mapTemplate(template)).toEqual({
      id: 'TPL-A',
      title: 'Squat (Barbell)',
      type: 'weight_reps',
      primaryMuscle: 'quadriceps',
      secondaryMuscles: [],
      equipment: null,
      isCustom: false,
    });
  });
});
