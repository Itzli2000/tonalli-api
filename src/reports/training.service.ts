import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { addDays } from '../common/local-day';
import { yesterdayInMexicoCity } from '../daily/yesterday';
import { activityKind } from '../rules/activity-kind';
import { type MuscleGroup, setShares } from '../rules/muscle-groups';
import { mondayOf, round } from '../rules/weekly';
import { NOT_ORPHAN_COPY } from '../workouts/orphan-copies';
import { HEVY_FAILING } from './hevy-failing';
import type { HevyStateDto, MuscleSetsDto, TrainingDto, TrainingMonthDto } from './training.dto';

const MONTHS = 6;
const MUSCLE_WEEKS = 13;
const ALWAYS_SHOWN: MuscleGroup[] = ['legs', 'back', 'chest', 'shoulders', 'arms', 'core'];

/** The two cards of Entrenos and the state of Hevy. */
@Injectable()
export class TrainingService {
  constructor(private readonly db: DataSource) {}

  async training(userId: string, now = new Date()): Promise<TrainingDto> {
    const asOf = yesterdayInMexicoCity(now);
    const [months, muscles, hevy] = await Promise.all([
      this.months(userId, asOf),
      this.muscles(userId, asOf),
      this.hevy(userId, now),
    ]);
    return { asOf, months, muscles, hevy };
  }

  /**
   * Strength comes from daily_summary, as in Inicio, so both screens agree. The table has every day
   * since the first one with data: a month without rows is from before it, and its counts are null.
   */
  private async months(userId: string, asOf: string): Promise<TrainingMonthDto[]> {
    const [months, workouts] = await Promise.all([
      this.db.query<{ month: string; strength: number | null }[]>(
        `SELECT to_char(m.month, 'YYYY-MM') AS month, sum(s.strength_sessions)::int AS strength
           FROM (SELECT date_trunc('month', $2::date::timestamp) - n * interval '1 month' AS month
                   FROM generate_series(0, $3::int - 1) n) m
           LEFT JOIN daily_summary s
             ON s.user_id = $1 AND s.day >= m.month AND s.day < m.month + interval '1 month' AND s.day <= $2::date
          GROUP BY m.month
          ORDER BY m.month`,
        [userId, asOf, MONTHS],
      ),
      this.db.query<{ month: string; activityType: string; count: number }[]>(
        `SELECT to_char(local_day, 'YYYY-MM') AS month, activity_type AS "activityType", count(*)::int AS count
           FROM effective_workouts
          WHERE user_id = $1 AND ${NOT_ORPHAN_COPY}
            AND local_day > $2::date - $3::int * interval '1 month' AND local_day <= $2::date
          GROUP BY 1, 2`,
        [userId, asOf, MONTHS],
      ),
    ]);
    return months.map(({ month, strength }) => {
      if (strength === null) return { month, strength, cardio: null, other: null, total: null };
      const count = (kind: 'cardio' | 'other') =>
        workouts
          .filter((w) => w.month === month && activityKind(w.activityType) === kind)
          .reduce((sum, w) => sum + w.count, 0);
      const cardio = count('cardio');
      const other = count('other');
      return { month, strength, cardio, other, total: strength + cardio + other };
    });
  }

  /** Sets per week in the last 13 complete weeks, or since the week of the first Hevy workout if it is later. */
  private async muscles(userId: string, asOf: string): Promise<MuscleSetsDto | null> {
    const to = addDays(mondayOf(addDays(asOf, 1)), -1);
    const from = addDays(to, 1 - MUSCLE_WEEKS * 7);
    const [[{ last, weeksSinceFirst }], rows] = await Promise.all([
      this.db.query<{ last: string | null; weeksSinceFirst: number }[]>(
        // From the Monday of the first workout, so the difference is always whole weeks.
        `SELECT max(local_day)::text AS last,
                ($2::date + 1 - date_trunc('week', min(local_day)::timestamp)::date) / 7 AS "weeksSinceFirst"
           FROM effective_workouts WHERE user_id = $1 AND origin = 'hevy' AND local_day <= $2`,
        [userId, to],
      ),
      this.db.query<{ primary: string; secondary: string[]; sets: number }[]>(
        `SELECT t.primary_muscle AS primary, t.secondary_muscles AS secondary, count(*)::int AS sets
           FROM effective_workouts w
           JOIN workout_exercises e ON e.workout_id = w.id
           JOIN exercise_templates t ON t.id = e.template_id
           JOIN workout_sets s ON s.workout_exercise_id = e.id
          WHERE w.user_id = $1 AND w.local_day BETWEEN $2 AND $3 AND s.set_type IN ('normal', 'failure')
          GROUP BY 1, 2`,
        [userId, from, to],
      ),
    ]);
    if (last === null || last < from) return null;

    const weeks = Math.min(MUSCLE_WEEKS, weeksSinceFirst);
    const setsByGroup = new Map<MuscleGroup, number>(ALWAYS_SHOWN.map((group) => [group, 0]));
    for (const { primary, secondary, sets } of rows) {
      for (const [group, share] of setShares(primary, secondary)) {
        setsByGroup.set(group, (setsByGroup.get(group) ?? 0) + sets * share);
      }
    }
    const groups = [...setsByGroup]
      .map(([group, sets]) => ({ group, setsPerWeek: round(sets / weeks, 1) }))
      .filter(({ group, setsPerWeek }) => group !== 'other' || setsPerWeek > 0)
      .sort((a, b) => b.setsPerWeek - a.setsPerWeek);
    return { weeks, groups };
  }

  private async hevy(userId: string, now: Date): Promise<HevyStateDto> {
    const [state]: HevyStateDto[] = await this.db.query(
      `SELECT EXISTS (SELECT 1 FROM hevy_connections WHERE user_id = $1) AS connected,
              max(last_run_at) AS "lastRunAt", coalesce(bool_or(${HEVY_FAILING}), false) AS failing
         FROM source_status WHERE user_id = $1 AND source = 'hevy'`,
      [userId, now],
    );
    return state;
  }
}
