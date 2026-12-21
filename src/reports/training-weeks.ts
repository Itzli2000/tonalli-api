import type { DataSource } from 'typeorm';
import { addDays } from '../common/local-day';
import { type ActivityKind, activityKind } from '../rules/activity-kind';
import type { WeekCounts } from '../rules/comparison';
import { type MuscleGroup, setShares } from '../rules/muscle-groups';
import type { DayRange } from '../rules/period';
import { NOT_ORPHAN_COPY } from '../workouts/orphan-copies';

/** The six groups always shown, then other. */
export const MUSCLE_GROUPS: MuscleGroup[] = ['legs', 'back', 'chest', 'shoulders', 'arms', 'core', 'other'];

/** The Monday of a date column, as YYYY-MM-DD. */
const WEEK_OF = (column: string) => `date_trunc('week', ${column}::timestamp)::date::text`;

/**
 * Workouts per week of a range of whole weeks. A week has data only with its 7 days in daily_summary,
 * which has every day since the first one with data; 0 workouts is a value. Strength comes from
 * daily_summary, as in Inicio, and cardio and other from the workouts, as in the months.
 */
export async function workoutWeeks(db: DataSource, userId: string, { from, to }: DayRange): Promise<WeekCounts<ActivityKind>[]> {
  const [weeks, workouts] = await Promise.all([
    db.query<{ weekStart: string; strength: number }[]>(
      `SELECT ${WEEK_OF('day')} AS "weekStart", sum(strength_sessions)::int AS strength
         FROM daily_summary WHERE user_id = $1 AND day BETWEEN $2 AND $3
        GROUP BY 1 HAVING count(*) = 7
        ORDER BY 1`,
      [userId, from, to],
    ),
    db.query<{ weekStart: string; activityType: string; count: number }[]>(
      `SELECT ${WEEK_OF('local_day')} AS "weekStart", activity_type AS "activityType", count(*)::int AS count
         FROM effective_workouts
        WHERE user_id = $1 AND ${NOT_ORPHAN_COPY} AND local_day BETWEEN $2 AND $3
        GROUP BY 1, 2`,
      [userId, from, to],
    ),
  ]);
  const count = (weekStart: string, kind: ActivityKind) =>
    workouts
      .filter((w) => w.weekStart === weekStart && activityKind(w.activityType) === kind)
      .reduce((sum, w) => sum + w.count, 0);
  return weeks.map(({ weekStart, strength }) => ({
    weekStart,
    counts: { strength, cardio: count(weekStart, 'cardio'), other: count(weekStart, 'other') },
  }));
}

/**
 * `normal` and `failure` sets per week of a range of whole weeks, from the week of the first Hevy
 * workout on; 0 sets is a value. `all` counts each set once, and each group 1 or 0.5 (setShares).
 */
export async function setWeeks(db: DataSource, userId: string, { from, to }: DayRange): Promise<WeekCounts<'all' | MuscleGroup>[]> {
  const [[{ firstWeek }], rows] = await Promise.all([
    db.query<{ firstWeek: string | null }[]>(
      `SELECT ${WEEK_OF('min(local_day)')} AS "firstWeek"
         FROM effective_workouts WHERE user_id = $1 AND origin = 'hevy' AND local_day <= $2`,
      [userId, to],
    ),
    db.query<{ weekStart: string; primary: string; secondary: string[]; sets: number }[]>(
      `SELECT ${WEEK_OF('w.local_day')} AS "weekStart", t.primary_muscle AS primary, t.secondary_muscles AS secondary,
              count(*)::int AS sets
         FROM effective_workouts w
         JOIN workout_exercises e ON e.workout_id = w.id
         JOIN exercise_templates t ON t.id = e.template_id
         JOIN workout_sets s ON s.workout_exercise_id = e.id
        WHERE w.user_id = $1 AND w.local_day BETWEEN $2 AND $3 AND s.set_type IN ('normal', 'failure')
        GROUP BY 1, 2, 3`,
      [userId, from, to],
    ),
  ]);
  if (firstWeek === null) return [];

  const weeks = new Map<string, Record<'all' | MuscleGroup, number>>();
  for (let monday = firstWeek > from ? firstWeek : from; monday <= to; monday = addDays(monday, 7)) {
    weeks.set(monday, { all: 0, ...Object.fromEntries(MUSCLE_GROUPS.map((group) => [group, 0])) } as Record<'all' | MuscleGroup, number>);
  }
  for (const { weekStart, primary, secondary, sets } of rows) {
    const counts = weeks.get(weekStart)!;
    counts.all += sets;
    for (const [group, share] of setShares(primary, secondary)) counts[group] += sets * share;
  }
  return [...weeks].map(([weekStart, counts]) => ({ weekStart, counts }));
}
