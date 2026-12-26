import type { DataSource } from 'typeorm';
import { addDays } from '../common/local-day';
import { type ActivityKind, activityKind } from '../rules/activity-kind';
import type { DayCounts, WeekCounts } from '../rules/comparison';
import { type MuscleGroup, setShares } from '../rules/muscle-groups';
import type { DayRange } from '../rules/period';
import { mondayOf } from '../rules/weekly';
import { NOT_ORPHAN_COPY } from '../workouts/orphan-copies';

/** The six groups always shown, then other. */
export const MUSCLE_GROUPS: MuscleGroup[] = ['legs', 'back', 'chest', 'shoulders', 'arms', 'core', 'other'];

type Unit = 'day' | 'week';
type SetKey = 'all' | MuscleGroup;

/** The day of a date column, or the Monday of its week, as YYYY-MM-DD. */
const START_OF: Record<Unit, (column: string) => string> = {
  day: (column) => `${column}::text`,
  week: (column) => `date_trunc('week', ${column}::timestamp)::date::text`,
};

/**
 * Workouts per week of a range of whole weeks. A week has data only with its 7 days in daily_summary,
 * which has every day since the first one with data; 0 workouts is a value. Strength comes from
 * daily_summary, as in Inicio, and cardio and other from the workouts, as in the months.
 */
export async function workoutWeeks(db: DataSource, userId: string, range: DayRange): Promise<WeekCounts<ActivityKind>[]> {
  const [weeks, countsOf] = await Promise.all([
    db.query<{ weekStart: string; strength: number }[]>(
      `SELECT ${START_OF.week('day')} AS "weekStart", sum(strength_sessions)::int AS strength
         FROM daily_summary WHERE user_id = $1 AND day BETWEEN $2 AND $3
        GROUP BY 1 HAVING count(*) = 7
        ORDER BY 1`,
      [userId, range.from, range.to],
    ),
    otherWorkouts(db, userId, range, 'week'),
  ]);
  return weeks.map(({ weekStart, strength }) => ({ weekStart, counts: { strength, ...countsOf(weekStart) } }));
}

/**
 * The same per day, from the first day of daily_summary on. A day without its row, such as today before
 * anything arrives, is a day without workouts.
 */
export async function workoutDays(db: DataSource, userId: string, range: DayRange): Promise<DayCounts<ActivityKind>[]> {
  const [days, countsOf] = await Promise.all([
    db.query<{ day: string; strength: number }[]>(
      `SELECT d.day::text, coalesce(s.strength_sessions, 0)::int AS strength
         FROM (SELECT generate_series($2::date, $3::date, interval '1 day')::date AS day) d
         LEFT JOIN daily_summary s ON s.user_id = $1 AND s.day = d.day
        WHERE d.day >= (SELECT min(day) FROM daily_summary WHERE user_id = $1)
        ORDER BY d.day`,
      [userId, range.from, range.to],
    ),
    otherWorkouts(db, userId, range, 'day'),
  ]);
  return days.map(({ day, strength }) => ({ day, counts: { strength, ...countsOf(day) } }));
}

/** The cardio and the other workouts that start on each day, or in each week. */
async function otherWorkouts(db: DataSource, userId: string, { from, to }: DayRange, unit: Unit) {
  const workouts = await db.query<{ start: string; activityType: string; count: number }[]>(
    `SELECT ${START_OF[unit]('local_day')} AS start, activity_type AS "activityType", count(*)::int AS count
       FROM effective_workouts
      WHERE user_id = $1 AND ${NOT_ORPHAN_COPY} AND local_day BETWEEN $2 AND $3
      GROUP BY 1, 2`,
    [userId, from, to],
  );
  const count = (start: string, kind: ActivityKind) =>
    workouts
      .filter((w) => w.start === start && activityKind(w.activityType) === kind)
      .reduce((sum, w) => sum + w.count, 0);
  return (start: string) => ({ cardio: count(start, 'cardio'), other: count(start, 'other') });
}

/**
 * `normal` and `failure` sets per week of a range of whole weeks, from the week of the first Hevy
 * workout on; 0 sets is a value. `all` counts each set once, and each group 1 or 0.5 (setShares).
 */
export async function setWeeks(db: DataSource, userId: string, range: DayRange): Promise<WeekCounts<SetKey>[]> {
  return (await setCounts(db, userId, range, 'week')).map(([weekStart, counts]) => ({ weekStart, counts }));
}

/** The same per day, from the day of the first Hevy workout on. */
export async function setDays(db: DataSource, userId: string, range: DayRange): Promise<DayCounts<SetKey>[]> {
  return (await setCounts(db, userId, range, 'day')).map(([day, counts]) => ({ day, counts }));
}

async function setCounts(db: DataSource, userId: string, { from, to }: DayRange, unit: Unit): Promise<[string, Record<SetKey, number>][]> {
  const [[{ firstDay }], rows] = await Promise.all([
    db.query<{ firstDay: string | null }[]>(
      `SELECT min(local_day)::text AS "firstDay"
         FROM effective_workouts WHERE user_id = $1 AND origin = 'hevy' AND local_day <= $2`,
      [userId, to],
    ),
    db.query<{ start: string; primary: string; secondary: string[]; sets: number }[]>(
      `SELECT ${START_OF[unit]('w.local_day')} AS start, t.primary_muscle AS primary, t.secondary_muscles AS secondary,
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
  if (firstDay === null) return [];

  const first = unit === 'week' ? mondayOf(firstDay) : firstDay;
  const byStart = new Map<string, Record<SetKey, number>>();
  for (let start = first > from ? first : from; start <= to; start = addDays(start, unit === 'week' ? 7 : 1)) {
    byStart.set(start, { all: 0, ...Object.fromEntries(MUSCLE_GROUPS.map((group) => [group, 0])) } as Record<SetKey, number>);
  }
  for (const { start, primary, secondary, sets } of rows) {
    const counts = byStart.get(start)!;
    counts.all += sets;
    for (const [group, share] of setShares(primary, secondary)) counts[group] += sets * share;
  }
  return [...byStart];
}

/** How a period reads its workouts and sets: per day when it goes by days, and per week in the rest. */
export const TRAINING_COUNTS = {
  day: { workouts: workoutDays, sets: setDays },
  week: { workouts: workoutWeeks, sets: setWeeks },
};
