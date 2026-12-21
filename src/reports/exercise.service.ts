import { HttpStatus, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ApiError } from '../common/api-error';
import { toLocalDay } from '../common/local-day';
import { epley } from '../rules/one-rep-max';
import { bestSet, type TrainingSet, volumeKg, workingSets } from '../rules/sets';
import { exercisePoints } from '../rules/exercise-points';
import { exerciseRange, type PeriodQuery } from '../rules/period';
import { round } from '../rules/weekly';
import { DEFAULT_PERIOD } from './period-query';
import type { ExerciseDto, ExerciseRecordsDto, ExerciseSessionDto } from './exercise.dto';

interface SessionRow {
  workoutId: string;
  day: string;
  sets: TrainingSet[];
}

/** A set that can be a record: not a warm-up, with a weight that was lifted. */
interface Lift extends TrainingSet {
  weightKg: number;
  reps: number;
}

/** Ejercicio: the records of one exercise and its sessions of the period, today included. */
@Injectable()
export class ExerciseService {
  constructor(private readonly db: DataSource) {}

  async exercise(userId: string, templateId: string, query: PeriodQuery = DEFAULT_PERIOD, now = new Date()): Promise<ExerciseDto> {
    // Postgres refuses this character in a text, so it would be a 500.
    if (templateId.includes('\0')) throw exerciseNotFound();
    const [[template], rows] = await Promise.all([
      this.db.query<Pick<ExerciseDto, 'templateId' | 'title' | 'primaryMuscle' | 'secondaryMuscles'>[]>(
        `SELECT id AS "templateId", title, primary_muscle AS "primaryMuscle", secondary_muscles AS "secondaryMuscles"
           FROM exercise_templates WHERE id = $1 AND type = 'weight_reps'`,
        [templateId],
      ),
      // One row per workout, even if the exercise comes twice in it. The view leaves out merged and
      // deleted workouts, and an orphan copy comes from Health, so it has no exercises.
      this.db.query<SessionRow[]>(
        `SELECT w.id AS "workoutId", w.local_day::text AS day,
                coalesce(json_agg(json_build_object(
                  'setType', s.set_type, 'weightKg', s.weight_kg::float8, 'reps', s.reps,
                  'durationS', s.duration_s, 'distanceM', s.distance_m::float8
                )) FILTER (WHERE s.id IS NOT NULL), '[]') AS sets
           FROM effective_workouts w
           JOIN workout_exercises e ON e.workout_id = w.id
           LEFT JOIN workout_sets s ON s.workout_exercise_id = e.id
          WHERE w.user_id = $1 AND e.template_id = $2
          GROUP BY w.id, w.local_day, w.started_at
          ORDER BY w.started_at, w.id`,
        [userId, templateId],
      ),
    ]);
    if (!template || !rows.length) throw exerciseNotFound();

    const firstDay = rows[0].day;
    const range = exerciseRange(query, toLocalDay(now), firstDay);
    const { sessions, records } = progress(rows);
    // Records and isRecord come from the whole history: the period only chooses what is drawn.
    const shown = sessions.filter(({ day }) => day >= range.from && day <= range.to);
    return {
      ...template,
      range,
      period: { key: query.key, range, firstDay },
      lastDay: rows[rows.length - 1].day,
      records,
      sessions: shown,
      points: exercisePoints(shown, range),
    };
  }
}

/**
 * The whole history, oldest first. Weights are rounded before two sessions are compared, so two figures that
 * look equal are never a record. Only a higher one replaces a record: each keeps its first day.
 */
function progress(rows: SessionRow[]): { sessions: ExerciseSessionDto[]; records: ExerciseRecordsDto } {
  let heaviest: ExerciseRecordsDto['heaviest'] = null;
  let oneRepMax: ExerciseRecordsDto['oneRepMax'] = null;
  const bests: (Lift & { day: string })[] = [];
  const sessions: ExerciseSessionDto[] = [];
  for (const { workoutId, day, sets } of rows) {
    const lifted = workingSets(sets).filter(isLift);
    const heaviestKg = highest(lifted.map(({ weightKg }) => weightKg));
    const oneRepMaxKg = highest(lifted.flatMap(({ weightKg, reps }) => epley(weightKg, reps) ?? []));
    const volume = volumeKg(sets);
    const isRecord = oneRepMax !== null && oneRepMaxKg !== null && oneRepMaxKg > oneRepMax.kg;

    if (heaviestKg !== null && (heaviest === null || heaviestKg > heaviest.weightKg)) heaviest = { weightKg: heaviestKg, day };
    if (oneRepMaxKg !== null && (oneRepMax === null || isRecord)) oneRepMax = { kg: oneRepMaxKg, day };
    // Within a session the exact weight decides, as in the detail of the workout, so both screens say the same set.
    const best = bestSet(lifted);
    if (best) bests.push({ ...best, weightKg: round(best.weightKg, 1), day });
    sessions.push({ workoutId, day, oneRepMaxKg, heaviestKg, volumeKg: volume === null ? null : round(volume, 1), isRecord });
  }
  const best = bestSet(bests);
  return {
    sessions,
    records: { heaviest, oneRepMax, bestSet: best && { weightKg: best.weightKg, reps: best.reps, day: best.day } },
  };
}

function isLift(set: TrainingSet): set is Lift {
  return set.weightKg !== null && set.reps !== null && set.reps > 0;
}

function highest(kilos: number[]): number | null {
  return kilos.length ? round(Math.max(...kilos), 1) : null;
}

/** The same answer for an unknown exercise, one the user never did and one without a lifted weight. */
function exerciseNotFound(): ApiError {
  return new ApiError('NOT_FOUND', HttpStatus.NOT_FOUND, 'No such exercise');
}
