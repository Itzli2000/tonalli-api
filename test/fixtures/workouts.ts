import { toLocalDay } from '../../src/common/local-day';
import type { HealthWorkoutRow } from '../../src/health-data/health-rows';
import type { SetRow, TemplateRow, WorkoutRows } from '../../src/hevy/hevy-mapper';

// Made-up workouts and exercises. All of them last one hour.
const HOUR_MS = 3_600_000;

export function hevyWorkout(
  externalId: string,
  startedAt: string,
  exercises: { templateId: string; sets: Partial<SetRow>[] }[] = [],
): WorkoutRows {
  const start = new Date(startedAt);
  return {
    workout: {
      externalId, activityType: 'strength', sourceName: 'Hevy', title: `Session ${externalId}`,
      startedAt: start, endedAt: new Date(start.getTime() + HOUR_MS), localDay: toLocalDay(start),
    },
    exercises: exercises.map(({ templateId, sets }, position) => ({
      position, templateId, notes: null,
      sets: sets.map((set, i) => ({
        position: i, setType: 'normal', weightKg: null, reps: null, durationS: null, distanceM: null, rpe: null, ...set,
      })),
    })),
  };
}

/** A workout recorded with the watch; with `sourceName: 'Hevy'`, Health's copy of a Hevy one. */
export function healthWorkout(
  externalId: string,
  startedAt: string,
  overrides: Partial<HealthWorkoutRow> = {},
): HealthWorkoutRow {
  const start = new Date(startedAt);
  return {
    externalId, activityType: 'strength', sourceName: 'Watch', startedAt: start,
    endedAt: new Date(start.getTime() + HOUR_MS), activeKcal: null, avgHr: null, maxHr: null, ...overrides,
  };
}

export function template(id: string, primaryMuscle: string, overrides: Partial<TemplateRow> = {}): TemplateRow {
  return {
    id, title: `Made-up ${id}`, type: 'weight_reps', primaryMuscle, secondaryMuscles: [], equipment: null, isCustom: false,
    ...overrides,
  };
}
