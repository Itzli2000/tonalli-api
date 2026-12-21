import { HttpStatus, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { DataSource } from 'typeorm';
import { ApiError } from '../common/api-error';
import { NOT_ORPHAN_COPY } from '../workouts/orphan-copies';
import type { WorkoutPageDto, WorkoutRowDto } from './workouts.dto';

const PAGE_SIZE = 20;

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
              round(extract(epoch FROM p.ended_at - p.started_at) / 60)::int AS "durationMin",
              CASE WHEN p.origin = 'hevy' THEN coalesce(s.sets, 0) END AS sets,
              round(coalesce(p.active_kcal, c.active_kcal))::int AS "activeKcal"
         FROM page p LEFT JOIN copies c USING (id) LEFT JOIN sets s USING (id)
        ORDER BY p.started_at DESC, p.id DESC`,
      [userId, after ?? null, PAGE_SIZE + 1],
    );
    const items = rows.slice(0, PAGE_SIZE);
    return { items, nextAfter: rows.length > PAGE_SIZE ? items[PAGE_SIZE - 1].id : null };
  }

  /** A workout deleted since the last page is still a good cursor: its row, and its place, stay. */
  private async checkCursor(userId: string, id: string): Promise<void> {
    const found: unknown[] = isUUID(id)
      ? await this.db.query('SELECT 1 FROM workouts WHERE id = $1 AND user_id = $2', [id, userId])
      : [];
    if (!found.length) throw workoutNotFound();
  }
}

/** The same answer for an unknown id, a malformed one and a workout of another user. */
function workoutNotFound(): ApiError {
  return new ApiError('NOT_FOUND', HttpStatus.NOT_FOUND, 'No such workout');
}
