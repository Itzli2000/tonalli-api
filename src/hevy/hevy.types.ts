/**
 * Hevy API shapes as received (snake_case), from https://developers.hevy.com/openapi.json.
 * Checked with a real call on 2026-12-19: Hevy omits empty fields instead of sending null,
 * so every field that can be empty is optional here.
 */

/** One page of a Hevy list; the list's property name changes per endpoint. */
export type HevyPage<K extends string, T> = { page: number; page_count: number } & { [P in K]: T[] };

export type HevySetType = 'normal' | 'warmup' | 'dropset' | 'failure';

export interface HevySet {
  index: number;
  type: HevySetType;
  weight_kg?: number | null;
  reps?: number | null;
  distance_meters?: number | null;
  duration_seconds?: number | null;
  rpe?: number | null;
  custom_metric?: number | null;
}

export interface HevyExercise {
  index: number;
  title: string;
  exercise_template_id: string;
  notes?: string | null;
  superset_id?: number | null;
  sets: HevySet[];
}

export interface HevyWorkout {
  id: string;
  title: string;
  description?: string | null;
  routine_id?: string | null;
  /** ISO 8601. */
  start_time: string;
  end_time: string;
  created_at: string;
  updated_at: string;
  exercises: HevyExercise[];
}

export type HevyWorkoutEvent =
  | { type: 'updated'; workout: HevyWorkout }
  | { type: 'deleted'; id: string; deleted_at?: string };

export interface HevyExerciseTemplate {
  id: string;
  title: string;
  /** e.g. 'weight_reps', 'duration'. */
  type: string;
  primary_muscle_group: string;
  secondary_muscle_groups?: string[];
  equipment?: string;
  /** In the docs, but absent from real responses. */
  is_custom?: boolean;
}

export interface HevyUserInfo {
  id: string;
  username: string;
}
