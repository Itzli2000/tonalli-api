import { HttpStatus, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { DataSource } from 'typeorm';
import { ApiError } from '../common/api-error';
import { bestSet, type TrainingSet, volumeKg, workingSets } from '../rules/sets';
import { round } from '../rules/weekly';
import { NOT_ORPHAN_COPY } from '../workouts/orphan-copies';
import type { WorkoutDetailDto, WorkoutExerciseDto, WorkoutPageDto, WorkoutRowDto } from './workouts.dto';

interface ExerciseRow {
  position: number;
  templateId: string;
  title: string;
  /** Hevy's: 'weight_reps', 'duration', … */
  type: string;
  sets: TrainingSet[];
}

const PAGE_SIZE = 20;
const DURATION_MIN = 'round(extract(epoch FROM ended_at - started_at) / 60)::int';

/** The sessions of Entrenos. Today is included: a finished session is complete. */
@Injectable()
export class WorkoutsService {
  constructor(private readonly db: DataSource) {}

  /** One page of 20, newest first, from the row after the workout `after`. */
  async list(userId: string, after?: string): Promise<WorkoutPageDto> {
    if (after !== undefined) await this.checkCursor(userId, after);
    // The page is cut first, so the sets and the copies are only read for its rows. The id breaks
    // the tie of two workouts that start at once. One row more than the page tells if there is another.
    const rows = await this.db.query<WorkoutRowDto[]>(
      `WITH page AS (
         SELECT * FROM effective_workouts
          WHERE user_id = $1 AND ${NOT_ORPHAN_COPY}
            AND ($2::uuid IS NULL OR (started_at, id) < (SELECT started_at, id FROM workouts WHERE id = $2))
          ORDER BY started_at DESC, id DESC
          LIMIT $3
       ), copies AS (
         -- Health's copies of Hevy workouts, one row per workout even if it has two.
         SELECT merged_into_id AS id, max(active_kcal) AS active_kcal, count(avg_hr) > 0 AS has_heart_rate
           FROM workouts WHERE merged_into_id IN (SELECT id FROM page)
          GROUP BY merged_into_id
       ), sets AS (
         SELECT e.workout_id AS id, count(*)::int AS sets
           FROM workout_exercises e JOIN workout_sets s ON s.workout_exercise_id = e.id
          WHERE e.workout_id IN (SELECT id FROM page) AND s.set_type <> 'warmup'
          GROUP BY e.workout_id
       )
       SELECT p.id,
              CASE WHEN p.origin <> 'hevy' THEN 'watch' WHEN c.has_heart_rate THEN 'hevy_and_watch' ELSE 'hevy' END AS source,
              p.activity_type AS "activityType", p.title, p.local_day::text AS day,
              ${DURATION_MIN} AS "durationMin",
              CASE WHEN p.origin = 'hevy' THEN coalesce(s.sets, 0) END AS sets,
              round(coalesce(p.active_kcal, c.active_kcal))::int AS "activeKcal"
         FROM page p LEFT JOIN copies c USING (id) LEFT JOIN sets s USING (id)
        ORDER BY p.started_at DESC, p.id DESC`,
      [userId, after ?? null, PAGE_SIZE + 1],
    );
    const items = rows.slice(0, PAGE_SIZE);
    return { items, nextAfter: rows.length > PAGE_SIZE ? items[PAGE_SIZE - 1].id : null };
  }

  /** One session of the list with its exercises. A watch workout has none. */
  async detail(userId: string, id: string): Promise<WorkoutDetailDto> {
    if (!isUUID(id)) throw workoutNotFound();
    const [[workout], rows] = await Promise.all([
      this.db.query<(Pick<WorkoutDetailDto, 'id' | 'title' | 'day' | 'durationMin'> & { origin: string })[]>(
        `SELECT id, origin, title, local_day::text AS day, ${DURATION_MIN} AS "durationMin"
           FROM effective_workouts WHERE id = $1 AND user_id = $2 AND ${NOT_ORPHAN_COPY}`,
        [id, userId],
      ),
      // One row per exercise, with its sets as JSON.
      this.db.query<ExerciseRow[]>(
        `SELECT e.position, e.template_id AS "templateId", t.title, t.type,
                coalesce(json_agg(json_build_object(
                  'setType', s.set_type, 'weightKg', s.weight_kg::float8, 'reps', s.reps,
                  'durationS', s.duration_s, 'distanceM', s.distance_m::float8
                ) ORDER BY s.position) FILTER (WHERE s.id IS NOT NULL), '[]') AS sets
           FROM workout_exercises e
           JOIN exercise_templates t ON t.id = e.template_id
           LEFT JOIN workout_sets s ON s.workout_exercise_id = e.id
          WHERE e.workout_id = $1
          GROUP BY e.id, t.id
          ORDER BY e.position`,
        [id],
      ),
    ]);
    if (!workout) throw workoutNotFound();

    const { origin, ...head } = workout;
    const exercises = rows.map(exercise);
    const volumes = exercises.flatMap(({ volumeKg }) => volumeKg ?? []);
    return {
      ...head,
      sets: origin === 'hevy' ? exercises.reduce((sum, { sets }) => sum + sets, 0) : null,
      // The sum of the kilos as shown, so the screen always adds up.
      volumeKg: volumes.length ? round(volumes.reduce((sum, kg) => sum + kg, 0), 1) : null,
      exercises,
    };
  }

  /** A workout deleted since the last page is still a good cursor: its row, and its place, stay. */
  private async checkCursor(userId: string, id: string): Promise<void> {
    const found: unknown[] = isUUID(id)
      ? await this.db.query('SELECT 1 FROM workouts WHERE id = $1 AND user_id = $2', [id, userId])
      : [];
    if (!found.length) throw workoutNotFound();
  }
}

function exercise({ position, templateId, title, type, sets }: ExerciseRow): WorkoutExerciseDto {
  const best = bestSet(sets);
  const volume = volumeKg(sets);
  return {
    position,
    templateId,
    title,
    sets: workingSets(sets).length,
    best: best && { weightKg: best.weightKg, reps: best.reps, durationS: best.durationS, distanceM: best.distanceM },
    volumeKg: volume === null ? null : round(volume, 1),
    hasDetail: type === 'weight_reps',
  };
}

/** The same answer for an unknown id, a malformed one and a workout of another user. */
function workoutNotFound(): ApiError {
  return new ApiError('NOT_FOUND', HttpStatus.NOT_FOUND, 'No such workout');
}
