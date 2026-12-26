import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { type ActivityKind, activityKind } from '../rules/activity-kind';
import { compareCounts, comparisonOf, type DayCounts, perWeek, type RowsComparison, scopeOf, type Scope, startOf, type WeekCounts } from '../rules/comparison';
import type { MuscleGroup } from '../rules/muscle-groups';
import { coveredRange, type DayRange, type PeriodQuery, wholeWeeks } from '../rules/period';
import { round } from '../rules/weekly';
import { NOT_ORPHAN_COPY } from '../workouts/orphan-copies';
import { HEVY_FAILING } from './hevy-failing';
import { DEFAULT_PERIOD } from './period-query';
import { periodDto, rangeRead, screenPeriod } from './screen-period';
import { MUSCLE_GROUPS, TRAINING_COUNTS } from './training-weeks';
import type { HevyStateDto, MuscleSetsDto, TrainingDto, TrainingMonthDto } from './training.dto';

/**
 * The months of the card in 7d, 30d and 90d, and in all (P8). In ytd, those of the year. In custom,
 * those its two dates touch, between the two.
 */
const MONTHS = 6;
const MONTHS_IN_ALL = 12;
const WORKOUT_KEYS: ActivityKind[] = ['strength', 'cardio', 'other'];

/** The sets of each week, or of each day in a period by days. */
type Sets = (WeekCounts<'all' | MuscleGroup> | DayCounts<'all' | MuscleGroup>)[];

/** The two cards of Entrenos, their comparison and the state of Hevy. */
@Injectable()
export class TrainingService {
  constructor(private readonly db: DataSource) {}

  async training(userId: string, query: PeriodQuery = DEFAULT_PERIOD, now = new Date()): Promise<TrainingDto> {
    const resolved = await screenPeriod(this.db, userId, 'training', query, now);
    const { yesterday, asOf, period } = resolved;
    const range = coveredRange(period);
    const scope = query.compare ? scopeOf(period) : null;
    const read = rangeRead(range, scope);
    const counts = TRAINING_COUNTS[period.unit ?? 'week'];
    const [months, sets, workouts, hevy] = await Promise.all([
      this.months(userId, yesterday, monthsOf(query, yesterday)),
      read ? counts.sets(this.db, userId, read) : [],
      read && scope ? counts.workouts(this.db, userId, read) : [],
      this.hevy(userId, now),
    ]);
    const muscles = musclesOf(sets, range);
    const workoutsComparison = scope && compareCounts(workouts, WORKOUT_KEYS, scope);
    const setsComparison = scope && compareSets(sets, muscles, scope);
    return {
      asOf,
      period: periodDto(resolved, range),
      comparison: scope && comparisonOf(scope, [workoutsComparison!, setsComparison!]),
      months,
      muscles,
      workoutsComparison,
      setsComparison,
      hevy,
    };
  }

  /**
   * Strength comes from daily_summary, as in Inicio, so both screens agree. The table has every day
   * since the first one with data: a month without rows is from before it, and its counts are null.
   */
  private async months(userId: string, yesterday: string, { last, count }: Months): Promise<TrainingMonthDto[]> {
    const [months, workouts] = await Promise.all([
      this.db.query<{ month: string; strength: number | null }[]>(
        `SELECT to_char(m.month, 'YYYY-MM') AS month, sum(s.strength_sessions)::int AS strength
           FROM (SELECT date_trunc('month', $4::date::timestamp) - n * interval '1 month' AS month
                   FROM generate_series(0, $3::int - 1) n) m
           LEFT JOIN daily_summary s
             ON s.user_id = $1 AND s.day >= m.month AND s.day < m.month + interval '1 month' AND s.day <= $2::date
          GROUP BY m.month
          ORDER BY m.month`,
        [userId, yesterday, count, last],
      ),
      this.db.query<{ month: string; activityType: string; count: number }[]>(
        `SELECT to_char(local_day, 'YYYY-MM') AS month, activity_type AS "activityType", count(*)::int AS count
           FROM effective_workouts
          WHERE user_id = $1 AND ${NOT_ORPHAN_COPY}
            AND local_day >= date_trunc('month', $4::date) - ($3::int - 1) * interval '1 month' AND local_day <= $2::date
          GROUP BY 1, 2`,
        [userId, yesterday, count, last],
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

/** The card shows `count` whole months, ending in the month of `last`; never a day after yesterday. */
interface Months {
  last: string;
  count: number;
}

function monthsOf({ key, from, to }: PeriodQuery, yesterday: string): Months {
  if (key === 'custom' && from !== undefined && to !== undefined) {
    const touched = monthIndex(to) - monthIndex(from) + 1;
    return { last: to, count: Math.min(Math.max(touched, MONTHS), MONTHS_IN_ALL) };
  }
  if (key === 'ytd') return { last: yesterday, count: Number(yesterday.slice(5, 7)) };
  return { last: yesterday, count: key === 'all' ? MONTHS_IN_ALL : MONTHS };
}

/** Months since year 0, so two of them subtract. */
function monthIndex(day: string): number {
  return Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7));
}

/**
 * Sets per week of the period: divided by its weeks from the first Hevy workout on, or by its days in a
 * period by days. null without any of them.
 */
function musclesOf(sets: Sets, range: DayRange | null): MuscleSetsDto | null {
  const counted = range === null ? [] : sets.filter((item) => startOf(item) >= range.from);
  if (counted.length === 0) return null;
  const groups = MUSCLE_GROUPS.map((group) => ({
    group,
    setsPerWeek: round(perWeek(counted, group), 1),
  }))
    .filter(({ group, setsPerWeek }) => group !== 'other' || setsPerWeek > 0)
    .sort((a, b) => b.setsPerWeek - a.setsPerWeek);
  const length = counted.length;
  return 'day' in counted[0] ? { weeks: wholeWeeks(length), days: length, groups } : { weeks: length, groups };
}

/** all first, then the groups in the order of muscles; other only when a side is above 0. */
function compareSets(sets: Sets, muscles: MuscleSetsDto | null, scope: Scope): RowsComparison<'all' | MuscleGroup> {
  const order = muscles?.groups.map(({ group }) => group) ?? [];
  const groups = [...order, ...MUSCLE_GROUPS.filter((group) => !order.includes(group))];
  const compared = compareCounts(sets, ['all', ...groups], scope);
  return { ...compared, rows: compared.rows.filter((row) => row.key !== 'other' || row.before > 0 || row.now > 0) };
}
