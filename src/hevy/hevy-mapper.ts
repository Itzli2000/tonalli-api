import { toLocalDay } from '../common/local-day';
import type { HevyExerciseTemplate, HevySetType, HevyWorkout } from './hevy.types';

// Pure functions: Hevy's shapes in, the rows of tech spec 8.4 out. No database, no clock.

export interface SetRow {
  position: number;
  setType: HevySetType;
  weightKg: number | null;
  reps: number | null;
  durationS: number | null;
  distanceM: number | null;
  rpe: number | null;
}

export interface ExerciseRow {
  position: number;
  templateId: string;
  notes: string | null;
  sets: SetRow[];
}

export interface WorkoutRows {
  workout: {
    externalId: string;
    activityType: 'strength';
    sourceName: 'Hevy';
    title: string;
    startedAt: Date;
    endedAt: Date;
    localDay: string;
  };
  exercises: ExerciseRow[];
}

export interface TemplateRow {
  id: string;
  title: string;
  type: string;
  primaryMuscle: string;
  secondaryMuscles: string[];
  equipment: string | null;
  isCustom: boolean;
}

const byIndex = (a: { index: number }, b: { index: number }) => a.index - b.index;

export function mapWorkout(w: HevyWorkout): WorkoutRows {
  const startedAt = new Date(w.start_time);
  return {
    workout: {
      externalId: w.id,
      activityType: 'strength',
      sourceName: 'Hevy',
      title: w.title,
      startedAt,
      endedAt: new Date(w.end_time),
      localDay: toLocalDay(startedAt),
    },
    exercises: [...w.exercises].sort(byIndex).map((e) => ({
      position: e.index,
      templateId: e.exercise_template_id,
      notes: e.notes ?? null,
      sets: [...e.sets].sort(byIndex).map((s) => ({
        position: s.index,
        setType: s.type,
        weightKg: s.weight_kg ?? null,
        reps: s.reps ?? null,
        durationS: s.duration_seconds ?? null,
        distanceM: s.distance_meters ?? null,
        rpe: s.rpe ?? null,
      })),
    })),
  };
}

export function mapTemplate(t: HevyExerciseTemplate): TemplateRow {
  return {
    id: t.id,
    title: t.title,
    type: t.type,
    primaryMuscle: t.primary_muscle_group,
    secondaryMuscles: t.secondary_muscle_groups ?? [],
    equipment: t.equipment ?? null,
    isCustom: t.is_custom ?? false,
  };
}
